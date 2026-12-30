"""Comprehensive Security & Authentication Hardening Tests."""
from typing import Any, cast
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.test import RequestFactory, override_settings
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APITestCase, APIClient
from rest_framework import status

from accounts.totp import get_totp_token, generate_totp_secret, is_totp_secret_encrypted
from accounts.views import get_client_ip

User: Any = get_user_model()


@patch("accounts.views.LoginRateThrottle.allow_request", return_value=True)
@patch("accounts.views.LoginBurstRateThrottle.allow_request", return_value=True)
@patch("accounts.views.AuthRateThrottle.allow_request", return_value=True)
@patch("accounts.views.TwoFactorRateThrottle.allow_request", return_value=True)
@patch("accounts.views.PasswordResetRateThrottle.allow_request", return_value=True)
class AuthenticationSecurityTestCase(APITestCase):
    def setUp(self):
        self.password = "StrongPass123!"
        self.user = User.objects.create_user(
            email="secuser@test.com",
            name="Normal User",
            password=self.password,
        )
        self.admin = User.objects.create_user(
            email="secadmin@test.com",
            name="Admin User",
            password=self.password,
            is_staff=True,
        )

    # ── 1. HttpOnly Cookie & Session Tests ─────────────────────────
    def test_login_sets_httponly_cookies(self, *args: Any):
        client = cast(APIClient, self.client)
        res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("access_token", res.cookies)
        self.assertIn("refresh_token", res.cookies)
        self.assertTrue(res.cookies["access_token"]["httponly"])
        self.assertTrue(res.cookies["refresh_token"]["httponly"])

    def test_authenticated_request_via_httponly_cookie(self, *args: Any):
        client = cast(APIClient, self.client)
        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        access_cookie = login_res.cookies["access_token"].value

        # Clear authorization headers and rely on HttpOnly cookie
        client.cookies["access_token"] = access_cookie
        profile_res: Any = client.get("/api/auth/profile/")
        self.assertEqual(profile_res.status_code, status.HTTP_200_OK)
        self.assertEqual(profile_res.json()["email"], self.user.email)

    def test_logout_clears_cookies(self, *args: Any):
        client = cast(APIClient, self.client)
        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        client.cookies["access_token"] = login_res.cookies["access_token"].value
        client.cookies["refresh_token"] = login_res.cookies["refresh_token"].value

        logout_res: Any = client.post("/api/auth/logout/")
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        # Cookies should be cleared/expired
        self.assertEqual(logout_res.cookies["access_token"].value, "")

    # ── 2. Two-Factor Authentication (2FA) Tests ─────────────────
    def test_2fa_full_lifecycle(self, *args: Any):
        client = cast(APIClient, self.client)
        client.force_authenticate(user=self.user)

        # Step A: Setup 2FA
        setup_res: Any = client.post("/api/auth/2fa/setup/")
        self.assertEqual(setup_res.status_code, status.HTTP_200_OK)
        data = setup_res.json()
        secret = data["secret"]
        self.assertTrue(secret)

        # Step B: Confirm 2FA with valid TOTP token
        totp_code = get_totp_token(secret)
        confirm_res: Any = client.post("/api/auth/2fa/confirm/", {"code": totp_code})
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)
        recovery_codes = confirm_res.json()["recovery_codes"]
        self.assertEqual(len(recovery_codes), 8)

        self.user.refresh_from_db()
        self.assertTrue(self.user.is_2fa_enabled)
        self.assertTrue(is_totp_secret_encrypted(self.user.totp_secret))
        self.assertNotIn(secret, self.user.totp_secret)

        # Step C: Login challenge triggers 2FA challenge
        client.force_authenticate(user=None)
        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        login_data = login_res.json()
        self.assertTrue(login_data.get("2fa_required"))
        pre_auth_token = login_data["pre_auth_token"]

        # Step C2: Ensure pre_auth_token CANNOT access protected resources (HP-SEC-01 Verification)
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {pre_auth_token}")
        blocked_res: Any = client.get("/api/auth/profile/")
        self.assertEqual(blocked_res.status_code, status.HTTP_401_UNAUTHORIZED)
        client.credentials()  # Clear credentials

        # Step D: Complete 2FA verification challenge using OTP code
        current_otp = get_totp_token(secret)
        verify_res: Any = client.post(
            "/api/auth/2fa/verify/",
            {"pre_auth_token": pre_auth_token, "code": current_otp},
        )
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertIn("access_token", verify_res.cookies)

        # Step E: Disable 2FA with password
        client.force_authenticate(user=self.user)
        disable_res: Any = client.post(
            "/api/auth/2fa/disable/",
            {"password": self.password},
        )
        self.assertEqual(disable_res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_2fa_enabled)

    # ── 3. Email Verification Tests ────────────────────────────────
    def test_email_verification_flow(self, *args: Any):
        client = cast(APIClient, self.client)
        client.force_authenticate(user=self.user)
        self.assertFalse(self.user.is_email_verified)

        # Request verification token
        send_res: Any = client.post("/api/auth/email/send-verification/")
        self.assertEqual(send_res.status_code, status.HTTP_200_OK)

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)

        # Complete email verification
        client.force_authenticate(user=None)
        verify_res: Any = client.post(
            "/api/auth/email/verify/",
            {"uid": uid, "token": token},
        )
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_email_verified)

    # ── 4. Server-Side Admin RBAC & Direct API Tests ───────────────
    def test_normal_user_denied_admin_endpoints(self, *args: Any):
        client = cast(APIClient, self.client)
        client.force_authenticate(user=self.user)

        res_users: Any = client.get("/api/auth/admin/users/")
        self.assertEqual(res_users.status_code, status.HTTP_403_FORBIDDEN)

        res_stats: Any = client.get("/api/auth/admin/stats/")
        self.assertEqual(res_stats.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_user_allowed_admin_endpoints(self, *args: Any):
        client = cast(APIClient, self.client)
        client.force_authenticate(user=self.admin)

        res_users: Any = client.get("/api/auth/admin/users/")
        self.assertEqual(res_users.status_code, status.HTTP_200_OK)

        res_stats: Any = client.get("/api/auth/admin/stats/")
        self.assertEqual(res_stats.status_code, status.HTTP_200_OK)
        self.assertIn("total_users", res_stats.json())

    # ── 5. Additional Security Hardening Regressions ───────────────
    def test_cookie_auth_enforces_csrf_while_bearer_does_not(self, *args: Any):
        client = cast(APIClient, self.client)
        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        access_token = login_res.json()["access"]

        csrf_client = APIClient(enforce_csrf_checks=True)
        csrf_client.cookies["access_token"] = access_token
        csrf_fail: Any = csrf_client.post("/api/auth/logout/")
        self.assertEqual(csrf_fail.status_code, status.HTTP_403_FORBIDDEN)

        bearer_client = APIClient(enforce_csrf_checks=True)
        bearer_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
        bearer_ok: Any = bearer_client.post("/api/auth/logout/")
        self.assertEqual(bearer_ok.status_code, status.HTTP_200_OK)

    def test_refresh_token_rotates_and_blacklists_previous(self, *args: Any):
        client = cast(APIClient, self.client)
        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        old_refresh = login_res.json()["refresh"]

        refresh_res: Any = client.post("/api/auth/token/refresh/", {"refresh": old_refresh})
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        new_refresh = refresh_res.json()["refresh"]
        self.assertNotEqual(old_refresh, new_refresh)

        # Fresh client without rotated cookie must be rejected when reusing old_refresh
        reuse_client = APIClient()
        reuse_res: Any = reuse_client.post("/api/auth/token/refresh/", {"refresh": old_refresh})
        self.assertEqual(reuse_res.status_code, status.HTTP_401_UNAUTHORIZED)

        # Reusing old_refresh via cookie must also be rejected
        reuse_cookie_client = APIClient()
        reuse_cookie_client.cookies["refresh_token"] = old_refresh
        reuse_cookie_res: Any = reuse_cookie_client.post("/api/auth/token/refresh/")
        self.assertEqual(reuse_cookie_res.status_code, status.HTTP_401_UNAUTHORIZED)

        # Cookie-based refresh must enforce CSRF
        csrf_refresh_client = APIClient(enforce_csrf_checks=True)
        csrf_refresh_client.cookies["refresh_token"] = new_refresh
        csrf_refresh_res: Any = csrf_refresh_client.post("/api/auth/token/refresh/")
        self.assertEqual(csrf_refresh_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_google_auth_enforces_2fa_and_verified_email(self, *args: Any):
        client = cast(APIClient, self.client)
        # Unverified Google email must be rejected
        with patch(
            "google.oauth2.id_token.verify_oauth2_token",
            return_value={"email": self.user.email, "name": "Test", "email_verified": False},
        ):
            unverified_res: Any = client.post("/api/auth/google/", {"token": "fake-id-token"})
            self.assertEqual(unverified_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Enable 2FA on user via setup/confirm
        client.force_authenticate(user=self.user)
        setup_res: Any = client.post("/api/auth/2fa/setup/")
        secret = setup_res.json()["secret"]
        confirm_res: Any = client.post("/api/auth/2fa/confirm/", {"code": get_totp_token(secret)})
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)
        client.force_authenticate(user=None)

        # Google login must return 2fa_required and PreAuthToken (no full access token)
        with patch(
            "google.oauth2.id_token.verify_oauth2_token",
            return_value={"email": self.user.email, "name": "Test", "email_verified": True},
        ):
            res: Any = client.post("/api/auth/google/", {"token": "valid-id-token"})
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            data = res.json()
            self.assertTrue(data.get("2fa_required"))
            self.assertNotIn("access", data)
            self.assertNotIn("refresh", data)
            pre_auth_token = data["pre_auth_token"]

        client.credentials(HTTP_AUTHORIZATION=f"Bearer {pre_auth_token}")
        blocked: Any = client.get("/api/auth/profile/")
        self.assertEqual(blocked.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_google_auth_hides_internal_exception_details(self, *args: Any):
        client = cast(APIClient, self.client)
        with patch(
            "google.oauth2.id_token.verify_oauth2_token",
            side_effect=RuntimeError("internal-secret-db-detail"),
        ):
            res: Any = client.post("/api/auth/google/", {"token": "boom-token"})
            self.assertEqual(res.status_code, status.HTTP_500_INTERNAL_SERVER_ERROR)
            self.assertNotIn("internal-secret-db-detail", res.content.decode("utf-8"))

    def test_legacy_plaintext_totp_secret_migrates_on_verify(self, *args: Any):
        client = cast(APIClient, self.client)
        secret = generate_totp_secret()
        self.user.totp_secret = secret
        self.user.is_2fa_enabled = True
        self.user.save(update_fields=["totp_secret", "is_2fa_enabled"])

        login_res: Any = client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": self.password},
        )
        pre_auth_token = login_res.json()["pre_auth_token"]
        verify_res: Any = client.post(
            "/api/auth/2fa/verify/",
            {"pre_auth_token": pre_auth_token, "code": get_totp_token(secret)},
        )
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(is_totp_secret_encrypted(self.user.totp_secret))

    def test_get_client_ip_ignores_spoofed_xff_header(self, *args: Any):
        factory = RequestFactory()
        req = factory.post(
            "/api/auth/login/",
            HTTP_X_FORWARDED_FOR="1.1.1.1, 203.0.113.42",
            REMOTE_ADDR="10.0.0.1",
        )
        with override_settings(TRUSTED_PROXY_COUNT=0):
            self.assertEqual(get_client_ip(req), "10.0.0.1")
        with override_settings(TRUSTED_PROXY_COUNT=1):
            self.assertEqual(get_client_ip(req), "203.0.113.42")

    def test_production_settings_reject_unsafe_secret_key(self, *args: Any):
        import os
        import subprocess
        import sys

        env = os.environ.copy()
        env["SECRET_KEY"] = "unsafe-dev-secret-key-change-in-production"
        proc = subprocess.run(
            [sys.executable, "-c", "import config.settings.production"],
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("ImproperlyConfigured", proc.stderr)
