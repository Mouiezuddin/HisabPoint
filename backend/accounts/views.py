"""Authentication views — HttpOnly cookies, 2FA, Email verification, Rate throttling."""
import hmac
import ipaddress
import logging
from typing import cast, Any
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.contrib.auth.tokens import default_token_generator
from django.middleware.csrf import get_token
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_encode, urlsafe_base64_decode
from django.core.mail import send_mail
from django.conf import settings

from rest_framework import status, generics
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.tokens import RefreshToken

from datetime import timedelta
from django.utils import timezone
from django.db import transaction
from django.db.models import Q
from django.contrib.auth.hashers import make_password, check_password

from .authentication import enforce_csrf
from .models import User, LoginAttempt
from .tokens import PreAuthToken
from customers.models import Customer
from ledger.models import Transaction
from businesses.models import BusinessProfile
from billing.models import Invoice, InvoiceItem
from suppliers.models import Supplier, SupplierTransaction
from .serializers import (
    RegisterSerializer,
    UserProfileSerializer,
    CustomTokenObtainPairSerializer,
    ChangePasswordSerializer,
)
from .totp import (
    generate_totp_secret,
    verify_totp_token,
    generate_recovery_codes,
    encrypt_totp_secret,
    decrypt_totp_secret,
    is_totp_secret_encrypted,
)
from businesses.services import get_or_create_business_profile

logger = logging.getLogger(__name__)

MAX_FAILED_LOGIN_ATTEMPTS = 5
LOCKOUT_DURATION_SECONDS = 30 * 60  # 30 minutes = 1800 seconds


def _parse_valid_ip(raw_ip: str) -> str | None:
    candidate = raw_ip.strip()
    if not candidate:
        return None
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        return None


def get_client_ip(request) -> str:
    """Extract client IP safely without trusting spoofable X-Forwarded-For entries."""
    trusted_proxies = max(0, int(getattr(settings, "TRUSTED_PROXY_COUNT", 0) or 0))
    if trusted_proxies > 0:
        x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if x_forwarded_for:
            ips = [ip for part in x_forwarded_for.split(",") if (ip := _parse_valid_ip(part))]
            if len(ips) >= trusted_proxies:
                return ips[-trusted_proxies]
    return _parse_valid_ip(request.META.get("REMOTE_ADDR", "") or "") or "unknown"


# ── Rate Throttling Classes ───────────────────────────────────────────────
class AuthRateThrottle(AnonRateThrottle):
    rate = "10/minute"
    scope = "auth"


class LoginRateThrottle(AnonRateThrottle):
    rate = "5/minute"
    scope = "login"


class LoginBurstRateThrottle(AnonRateThrottle):
    rate = "30/minute"
    scope = "login_burst"


class TwoFactorRateThrottle(AnonRateThrottle):
    rate = "5/minute"
    scope = "two_factor"


class PasswordResetRateThrottle(AnonRateThrottle):
    rate = "5/minute"
    scope = "password_reset"


class EmailVerificationRateThrottle(UserRateThrottle):
    rate = "3/minute"
    scope = "email_verify"


# ── Cookie Helper Functions ───────────────────────────────────────────────
def _get_cookie_security_params() -> tuple[bool, str]:
    secure = not settings.DEBUG
    configured_samesite = getattr(settings, "AUTH_COOKIE_SAMESITE", "Lax")
    samesite = configured_samesite if configured_samesite in {"Lax", "Strict", "None"} else "Lax"
    if samesite == "None" and not secure:
        samesite = "Lax"
    return secure, samesite


def set_jwt_cookies(response, access_token, refresh_token=None):
    """Attach access and refresh tokens as HttpOnly, Secure, SameSite cookies.
    SameSite=Lax prevents cross-site request forgery (CSRF) from arbitrary origins.
    """
    secure, samesite = _get_cookie_security_params()

    access_lifetime = settings.SIMPLE_JWT.get("ACCESS_TOKEN_LIFETIME")
    max_age_access = int(access_lifetime.total_seconds()) if access_lifetime else 900

    response.set_cookie(
        key="access_token",
        value=str(access_token),
        max_age=max_age_access,
        httponly=True,
        secure=secure,
        samesite=samesite,
        path="/",
    )

    if refresh_token:
        refresh_lifetime = settings.SIMPLE_JWT.get("REFRESH_TOKEN_LIFETIME")
        max_age_refresh = int(refresh_lifetime.total_seconds()) if refresh_lifetime else 604800
        response.set_cookie(
            key="refresh_token",
            value=str(refresh_token),
            max_age=max_age_refresh,
            httponly=True,
            secure=secure,
            samesite=samesite,
            path="/",
        )
    return response


def clear_jwt_cookies(response):
    """Remove authentication cookies."""
    _secure, samesite = _get_cookie_security_params()
    response.delete_cookie("access_token", path="/", samesite=samesite)
    response.delete_cookie("refresh_token", path="/", samesite=samesite)
    return response


# ── Authentication Views ──────────────────────────────────────────────────
class RegisterView(generics.CreateAPIView):
    """POST /api/auth/register/ — create account + business profile."""

    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [AuthRateThrottle]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        get_or_create_business_profile(user)
        get_token(request)

        refresh = cast(RefreshToken, RefreshToken.for_user(user))
        res = Response(
            {
                "message": "Account created successfully.",
                "user": UserProfileSerializer(user).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )
        return set_jwt_cookies(res, refresh.access_token, refresh)


class CustomTokenObtainPairView(TokenObtainPairView):
    """POST /api/auth/login/ — returns access + refresh tokens and sets HttpOnly cookies.
    Enforces rate-limiting: 5 consecutive failed attempts lock the account/IP for 30 minutes.
    """

    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [LoginBurstRateThrottle]

    def post(self, request, *args, **kwargs):
        raw_email = request.data.get("email", "")
        email = raw_email.strip().lower() if isinstance(raw_email, str) else ""
        ip = get_client_ip(request)
        # Composite identifier prevents malicious users from locking out legitimate accounts globally
        identifier = f"login:{email}:{ip}" if email else f"ip:{ip}"

        now = timezone.now()
        attempt = LoginAttempt.objects.filter(identifier=identifier).first()

        # Check if currently locked
        if attempt and attempt.locked_until:
            if attempt.locked_until > now:
                remaining_seconds = int((attempt.locked_until - now).total_seconds())
                remaining_minutes = max(1, (remaining_seconds + 59) // 60)
                return Response(
                    {
                        "message": f"Account temporarily locked due to 5 failed login attempts. Please try again in {remaining_minutes} minute{'s' if remaining_minutes != 1 else ''}.",
                        "locked": True,
                        "retry_after": remaining_seconds,
                        "remaining_attempts": 0,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": str(remaining_seconds)},
                )
            else:
                # Lockout period has elapsed, reset counter
                attempt.failed_count = 0
                attempt.locked_until = None
                attempt.save(update_fields=["failed_count", "locked_until", "updated_at"])

        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except Exception:
            # Increment failed attempt count
            if not attempt:
                attempt = LoginAttempt(identifier=identifier, failed_count=0)
            attempt.failed_count += 1

            if attempt.failed_count >= MAX_FAILED_LOGIN_ATTEMPTS:
                attempt.locked_until = now + timedelta(seconds=LOCKOUT_DURATION_SECONDS)
                attempt.save()
                return Response(
                    {
                        "message": "Too many failed login attempts. Your account has been locked for 30 minutes.",
                        "locked": True,
                        "retry_after": LOCKOUT_DURATION_SECONDS,
                        "remaining_attempts": 0,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                    headers={"Retry-After": str(LOCKOUT_DURATION_SECONDS)},
                )
            else:
                attempt.save()
                remaining_attempts = MAX_FAILED_LOGIN_ATTEMPTS - attempt.failed_count
                return Response(
                    {
                        "message": f"Invalid email or password. {remaining_attempts} attempt{'s' if remaining_attempts != 1 else ''} remaining before a 30-minute lockout.",
                        "locked": False,
                        "retry_after": 0,
                        "remaining_attempts": remaining_attempts,
                    },
                    status=status.HTTP_401_UNAUTHORIZED,
                )

        # Successful login: clear failed attempts
        if attempt:
            attempt.delete()

        user = serializer.user

        # If user has 2FA enabled, issue a temporary pre-auth challenge token
        # HP-SEC-01: Must use PreAuthToken so token cannot access standard API endpoints
        if user.is_2fa_enabled:
            pre_auth_token = PreAuthToken.for_user(user)
            return Response(
                {
                    "message": "2FA verification required.",
                    "2fa_required": True,
                    "pre_auth_token": str(pre_auth_token),
                },
                status=status.HTTP_200_OK,
            )

        refresh = serializer.validated_data.get("refresh")
        access = serializer.validated_data.get("access")
        get_token(request)

        response = Response(
            {
                "message": "Login successful.",
                "user": UserProfileSerializer(user).data,
                "access": access,
                "refresh": refresh,
            },
            status=status.HTTP_200_OK,
        )
        return set_jwt_cookies(response, access, refresh)


@api_view(["POST"])
@permission_classes([AllowAny])
def cookie_refresh_token_view(request):
    """POST /api/auth/token/refresh/ — refreshes and rotates tokens using cookie or payload."""
    cookie_refresh = request.COOKIES.get("refresh_token")
    used_cookie = bool(cookie_refresh)
    refresh_token = cookie_refresh if used_cookie else request.data.get("refresh")
    if not refresh_token:
        return Response(
            {"message": "Your session has expired. Please sign in again."},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    if used_cookie and getattr(settings, "AUTH_COOKIE_ENFORCE_CSRF", True):
        enforce_csrf(request)

    try:
        token = RefreshToken(refresh_token)
        user_id = token.get("user_id")
        user = User.objects.get(pk=user_id)
        if not user.is_active:
            raise TokenError("User account is inactive.")

        new_refresh = token
        if settings.SIMPLE_JWT.get("ROTATE_REFRESH_TOKENS", False):
            if settings.SIMPLE_JWT.get("BLACKLIST_AFTER_ROTATION", False):
                try:
                    token.blacklist()
                except AttributeError:
                    pass
            new_refresh = cast(RefreshToken, RefreshToken.for_user(user))

        new_access = str(new_refresh.access_token)
        res = Response({"access": new_access, "refresh": str(new_refresh)})
        return set_jwt_cookies(res, new_access, str(new_refresh))
    except Exception:
        res = Response(
            {"message": "Your session has expired. Please sign in again."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
        return clear_jwt_cookies(res)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """POST /api/auth/logout/ — blacklist refresh token and clear cookies."""
    refresh_token = request.COOKIES.get("refresh_token") or request.data.get("refresh")
    if refresh_token:
        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except Exception:
            pass

    response = Response({"message": "Logged out successfully."})
    return clear_jwt_cookies(response)


class ProfileView(generics.RetrieveUpdateAPIView):
    """GET/PATCH /api/auth/profile/ — view and update own profile."""

    queryset = User.objects.all()
    serializer_class = UserProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self) -> Any:
        return self.request.user


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def change_password_view(request):
    """POST /api/auth/change-password/"""
    serializer = ChangePasswordSerializer(data=request.data, context={"request": request})
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response({"message": "Password changed successfully."})


# ── Password Reset Views ──────────────────────────────────────────────────
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRateThrottle])
def password_reset_request_view(request):
    """POST /api/auth/password-reset/ — send reset email."""
    email = request.data.get("email", "").strip()
    if not email:
        return Response({"message": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user = User.objects.get(email=email)
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        reset_url = f"{settings.CORS_ALLOWED_ORIGINS[0]}/reset-password/{uid}/{token}/"
        send_mail(
            subject="Digital Ledger — Password Reset",
            message=(
                f"Hello {user.name},\n\n"
                f"Click the link below to reset your password:\n{reset_url}\n\n"
                "This link expires in 24 hours.\n\nIf you did not request this, ignore this email."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )
    except User.DoesNotExist:
        pass  # User enumeration protection

    return Response(
        {"message": "If that email is registered, a reset link has been sent."}
    )


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([PasswordResetRateThrottle])
def password_reset_confirm_view(request):
    """POST /api/auth/password-reset-confirm/ — set new password."""
    uid = request.data.get("uid", "")
    token = request.data.get("token", "")
    new_password = request.data.get("new_password", "")

    if not all([uid, token, new_password]):
        return Response(
            {"message": "uid, token, and new_password are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (TypeError, ValueError, User.DoesNotExist):
        return Response({"message": "Invalid reset link."}, status=status.HTTP_400_BAD_REQUEST)

    if not default_token_generator.check_token(user, token):
        return Response(
            {"message": "Reset link is invalid or has expired."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        validate_password(new_password, user=user)
    except ValidationError as e:
        return Response(
            {"message": e.messages[0], "errors": {"new_password": e.messages}},
            status=status.HTTP_400_BAD_REQUEST,
        )

    user.set_password(new_password)
    user.save()
    return Response({"message": "Password reset successful. Please log in."})


# ── Two-Factor Authentication (2FA) Views ──────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def setup_2fa_view(request):
    """POST /api/auth/2fa/setup/ — generate secret & otpauth URL."""
    user = cast(User, request.user)
    if user.is_2fa_enabled:
        return Response({"message": "2FA is already enabled."}, status=status.HTTP_400_BAD_REQUEST)

    secret = generate_totp_secret()
    user.totp_secret = encrypt_totp_secret(secret)
    user.save(update_fields=["totp_secret"])

    otpauth_url = f"otpauth://totp/HisabPoint:{user.email}?secret={secret}&issuer=HisabPoint"

    return Response({
        "secret": secret,
        "otpauth_url": otpauth_url,
        "message": "Scan QR code or enter secret in your authenticator app, then confirm with code."
    })


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([TwoFactorRateThrottle])
def confirm_2fa_view(request):
    """POST /api/auth/2fa/confirm/ — verify code and generate recovery codes."""
    user = cast(User, request.user)
    code = request.data.get("code", "").strip()

    if not user.totp_secret:
        return Response({"message": "Run 2FA setup first."}, status=status.HTTP_400_BAD_REQUEST)

    plain_secret = decrypt_totp_secret(user.totp_secret)
    if not plain_secret or not verify_totp_token(plain_secret, code):
        return Response({"message": "Invalid 2FA code."}, status=status.HTTP_400_BAD_REQUEST)

    # HP-SEC-03: Store both TOTP secret (encrypted) and recovery codes (hashed) securely
    plain_recovery_codes = generate_recovery_codes(8)
    user.is_2fa_enabled = True
    user.recovery_codes = [make_password(rc) for rc in plain_recovery_codes]
    update_fields = ["is_2fa_enabled", "recovery_codes"]
    if not is_totp_secret_encrypted(user.totp_secret):
        user.totp_secret = encrypt_totp_secret(plain_secret)
        update_fields.append("totp_secret")
    user.save(update_fields=update_fields)

    return Response({
        "message": "2FA enabled successfully.",
        "recovery_codes": plain_recovery_codes,
    })


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([TwoFactorRateThrottle])
def verify_2fa_view(request):
    """POST /api/auth/2fa/verify/ — verify 2FA challenge code during login."""
    pre_auth_token = request.data.get("pre_auth_token", "")
    code = request.data.get("code", "").strip().upper()

    if not pre_auth_token or not code:
        return Response({"message": "pre_auth_token and code are required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        # HP-SEC-01: Validate cryptographic PreAuthToken
        validated_token = PreAuthToken(pre_auth_token)
        user_id = validated_token["user_id"]
        user = User.objects.get(pk=user_id)
        if not user.is_active:
            return Response({"message": "Invalid or expired pre-auth token."}, status=status.HTTP_401_UNAUTHORIZED)
    except Exception:
        return Response({"message": "Invalid or expired pre-auth token."}, status=status.HTTP_401_UNAUTHORIZED)

    plain_secret = decrypt_totp_secret(user.totp_secret)
    is_valid = bool(plain_secret) and verify_totp_token(plain_secret, code)
    if is_valid and user.totp_secret and not is_totp_secret_encrypted(user.totp_secret):
        user.totp_secret = encrypt_totp_secret(plain_secret)
        user.save(update_fields=["totp_secret"])

    # HP-SEC-03: Check hashed recovery codes (with backward compatibility)
    if not is_valid and user.recovery_codes:
        for stored_code in list(user.recovery_codes):
            matches = (
                ("$" in stored_code and check_password(code, stored_code))
                or hmac.compare_digest(stored_code, code)
            )
            if matches:
                is_valid = True
                user.recovery_codes.remove(stored_code)
                user.save(update_fields=["recovery_codes"])
                break

    if not is_valid:
        return Response({"message": "Invalid 2FA code or recovery code."}, status=status.HTTP_400_BAD_REQUEST)

    get_token(request)
    refresh = cast(RefreshToken, RefreshToken.for_user(user))
    response = Response(
        {
            "message": "2FA verification successful.",
            "user": UserProfileSerializer(user).data,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        },
        status=status.HTTP_200_OK,
    )
    return set_jwt_cookies(response, refresh.access_token, refresh)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def disable_2fa_view(request):
    """POST /api/auth/2fa/disable/ — disable 2FA with current password."""
    user = cast(User, request.user)
    password = request.data.get("password", "")

    if not user.check_password(password):
        return Response({"message": "Current password is required to disable 2FA."}, status=status.HTTP_400_BAD_REQUEST)

    user.is_2fa_enabled = False
    user.totp_secret = ""
    user.recovery_codes = []
    user.save(update_fields=["is_2fa_enabled", "totp_secret", "recovery_codes"])

    return Response({"message": "2FA disabled successfully."})


# ── Email Verification Views ─────────────────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([EmailVerificationRateThrottle])
def send_email_verification_view(request):
    """POST /api/auth/email/send-verification/ — send email verification link."""
    user = cast(User, request.user)
    if user.is_email_verified:
        return Response({"message": "Email is already verified."}, status=status.HTTP_400_BAD_REQUEST)

    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    verify_url = f"{settings.CORS_ALLOWED_ORIGINS[0]}/verify-email/{uid}/{token}/"

    send_mail(
        subject="Digital Ledger — Verify Email Address",
        message=(
            f"Hello {user.name},\n\n"
            f"Please click the link below to verify your email address:\n{verify_url}\n\n"
            "This link expires in 24 hours."
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )

    return Response({"message": "Verification link sent to your email address."})


@api_view(["POST"])
@permission_classes([AllowAny])
def verify_email_view(request):
    """POST /api/auth/email/verify/ — complete email verification."""
    uid = request.data.get("uid", "")
    token = request.data.get("token", "")

    if not uid or not token:
        return Response({"message": "uid and token are required."}, status=status.HTTP_400_BAD_REQUEST)

    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (TypeError, ValueError, User.DoesNotExist):
        return Response({"message": "Invalid verification link."}, status=status.HTTP_400_BAD_REQUEST)

    if not default_token_generator.check_token(user, token):
        return Response({"message": "Verification link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)

    user.is_email_verified = True
    user.save(update_fields=["is_email_verified"])

    return Response({"message": "Email address verified successfully."})


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthRateThrottle])
def google_auth_view(request):
    """POST /api/auth/google/ — authenticate or register user via Google OAuth ID Token."""
    token = request.data.get("token")
    if not token:
        return Response(
            {"error": "Google ID token is required.", "message": "Google ID token is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        from google.oauth2 import id_token
        from google.auth.transport import requests as google_requests

        client_id = getattr(
            settings,
            "GOOGLE_CLIENT_ID",
            "936456474682-ilijsok5msld8s17jdiccrddshfuimu0.apps.googleusercontent.com",
        )
        id_info = id_token.verify_oauth2_token(token, google_requests.Request(), client_id)

        email = id_info.get("email")
        if not email:
            return Response(
                {
                    "error": "Google account does not have an email address associated.",
                    "message": "Google account does not have an email address associated.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not id_info.get("email_verified"):
            return Response(
                {
                    "error": "Google email address is not verified.",
                    "message": "Google email address must be verified before signing in.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        email = email.lower().strip()
        name = id_info.get("name") or email.split("@")[0]

        # Find or create user
        user = User.objects.filter(email=email).first()
        if not user:
            user = User.objects.create(
                email=email,
                name=name,
                is_email_verified=True,
                dpdp_consent_given=True,
                dpdp_consent_timestamp=timezone.now(),
            )
            user.set_unusable_password()
            user.save()
            get_or_create_business_profile(user)
        else:
            if not user.is_active:
                return Response(
                    {"error": "This account is inactive.", "message": "This account is inactive."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not user.is_email_verified:
                user.is_email_verified = True
                user.save(update_fields=["is_email_verified"])
            get_or_create_business_profile(user)

        # Enforce 2FA challenge on Google OAuth logins as well
        if user.is_2fa_enabled:
            pre_auth_token = PreAuthToken.for_user(user)
            return Response(
                {
                    "message": "2FA verification required.",
                    "2fa_required": True,
                    "pre_auth_token": str(pre_auth_token),
                },
                status=status.HTTP_200_OK,
            )

        get_token(request)
        refresh = cast(RefreshToken, RefreshToken.for_user(user))
        resp_data = {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserProfileSerializer(user).data,
            "message": "Google authentication successful.",
        }
        res = Response(resp_data, status=status.HTTP_200_OK)
        return set_jwt_cookies(res, refresh.access_token, refresh)

    except ValueError:
        err_msg = "Invalid or expired Google token."
        return Response({"error": err_msg, "message": err_msg}, status=status.HTTP_400_BAD_REQUEST)
    except Exception:
        logger.exception("Google authentication failed unexpectedly")
        err_msg = "Google authentication failed. Please try again."
        return Response({"error": err_msg, "message": err_msg}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


# ── DPDP Act 2023 Compliance Views ──────────────────────────────────────────
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def export_personal_data_view(request):
    """
    GET /api/auth/export-data/
    Right to Access Personal Data under Section 11 of India's DPDP Act 2023.
    Provides complete data portability in machine-readable JSON format.
    """
    user = cast(User, request.user)

    user_info = {
        "user_id": str(user.id),
        "name": user.name,
        "email": user.email,
        "phone": user.phone,
        "is_email_verified": user.is_email_verified,
        "is_2fa_enabled": user.is_2fa_enabled,
        "created_at": user.created_at.isoformat(),
        "dpdp_consent_given": getattr(user, "dpdp_consent_given", True),
        "dpdp_consent_timestamp": (
            user.dpdp_consent_timestamp.isoformat()
            if getattr(user, "dpdp_consent_timestamp", None)
            else None
        ),
    }

    bp = getattr(user, "business_profile", None)
    business_info = {
        "shop_name": bp.shop_name if bp else "",
        "owner_name": bp.owner_name if bp else "",
        "address": bp.address if bp else "",
        "phone": bp.phone if bp else "",
        "gstin": bp.gstin if bp else "",
    } if bp else {}

    customers_data = []
    for c in Customer.objects.filter(user=user).order_by("name"):
        customers_data.append({
            "id": str(c.id),
            "name": c.name,
            "phone": c.phone,
            "address": c.address,
            "notes": c.notes,
            "status": c.status,
            "created_at": c.created_at.isoformat(),
        })

    transactions_data = []
    for t in Transaction.objects.filter(customer__user=user).select_related("customer").order_by("-transaction_date", "-created_at"):
        transactions_data.append({
            "id": str(t.id),
            "customer_id": str(t.customer_id),
            "customer_name": t.customer.name,
            "type": t.type,
            "amount": str(t.amount),
            "quantity": t.quantity,
            "description": t.description,
            "transaction_date": t.transaction_date.isoformat(),
            "created_at": t.created_at.isoformat(),
        })

    invoices_data = []
    for inv in Invoice.objects.filter(user=user).prefetch_related("items").order_by("-invoice_date", "-created_at"):
        items = [
            {
                "name": item.name,
                "quantity": str(item.quantity),
                "unit": item.unit,
                "unit_price": str(item.unit_price),
                "amount": str(item.amount),
            }
            for item in inv.items.all()
        ]
        invoices_data.append({
            "invoice_number": inv.invoice_number,
            "customer_name": inv.customer_name,
            "customer_phone": inv.customer_phone,
            "invoice_date": inv.invoice_date.isoformat(),
            "payment_status": inv.payment_status,
            "payment_mode": inv.payment_mode,
            "subtotal": str(inv.subtotal),
            "discount_amount": str(inv.discount_amount),
            "tax_amount": str(inv.tax_amount),
            "total_amount": str(inv.total_amount),
            "paid_amount": str(inv.paid_amount),
            "items": items,
        })

    suppliers_data = []
    for s in Supplier.objects.filter(user=user).order_by("name"):
        suppliers_data.append({
            "id": str(s.id),
            "name": s.name,
            "company_name": s.company_name,
            "phone": s.phone,
            "gstin": s.gstin,
            "upi_id": s.upi_id,
            "address": s.address,
            "notes": s.notes,
            "status": s.status,
            "created_at": s.created_at.isoformat(),
        })

    supplier_transactions_data = []
    for st in SupplierTransaction.objects.filter(supplier__user=user).select_related("supplier").order_by("-transaction_date", "-created_at"):
        supplier_transactions_data.append({
            "id": str(st.id),
            "supplier_id": str(st.supplier_id),
            "supplier_name": st.supplier.name,
            "type": st.type,
            "amount": str(st.amount),
            "bill_number": st.bill_number,
            "description": st.description,
            "transaction_date": st.transaction_date.isoformat(),
            "created_at": st.created_at.isoformat(),
        })

    from notifications.models import Notification, NotificationPreference, PushSubscription

    notif_pref = NotificationPreference.objects.filter(user=user).first()
    notification_preferences_data = (
        {
            "push_enabled": notif_pref.push_enabled,
            "daily_summary_enabled": notif_pref.daily_summary_enabled,
            "daily_summary_hour": notif_pref.daily_summary_hour,
            "invoice_due_enabled": notif_pref.invoice_due_enabled,
            "due_alerts_enabled": notif_pref.due_alerts_enabled,
            "due_days_threshold": notif_pref.due_days_threshold,
            "show_amounts_in_push": notif_pref.show_amounts_in_push,
        }
        if notif_pref
        else None
    )
    active_push_devices_count = PushSubscription.objects.filter(user=user, is_active=True).count()
    notifications_data = [
        {
            "id": str(n.id),
            "kind": n.kind,
            "title": n.title,
            "body": n.body,
            "url": n.url,
            "is_read": n.is_read,
            "created_at": n.created_at.isoformat(),
        }
        for n in Notification.objects.filter(user=user).order_by("-created_at")[:500]
    ]

    export_payload = {
        "dpdp_metadata": {
            "title": "HisabPoint Personal Data Export",
            "statutory_compliance": "Digital Personal Data Protection Act, 2023 (DPDP Act) — Section 11",
            "data_fiduciary": "HisabPoint Technologies",
            "exported_at": timezone.now().isoformat(),
            "data_principal": user.email,
        },
        "account": user_info,
        "business_profile": business_info,
        "customers_count": len(customers_data),
        "customers": customers_data,
        "transactions_count": len(transactions_data),
        "ledger_transactions": transactions_data,
        "invoices_count": len(invoices_data),
        "invoices": invoices_data,
        "suppliers_count": len(suppliers_data),
        "suppliers": suppliers_data,
        "supplier_transactions_count": len(supplier_transactions_data),
        "supplier_transactions": supplier_transactions_data,
        "notification_preferences": notification_preferences_data,
        "active_push_devices_count": active_push_devices_count,
        "notifications_count": len(notifications_data),
        "notifications": notifications_data,
    }

    response = Response(export_payload, status=status.HTTP_200_OK)
    response["Content-Disposition"] = f'attachment; filename="hisabpoint_personal_data_{user.id}.json"'
    return response


@api_view(["POST", "DELETE"])
@permission_classes([IsAuthenticated])
def delete_account_view(request):
    """
    POST/DELETE /api/auth/profile/delete-account/
    Right to Erasure ('Right to be Forgotten') under Section 12(1)(b) & Section 8(7) of DPDP Act 2023.
    Permanently erases all user profile data, business details, customer directories,
    ledger transactions, invoices, and login history.
    """
    user = cast(User, request.user)
    password = request.data.get("password", "")
    confirmation = request.data.get("confirmation", "").strip().upper()

    # Password check if user has a set password
    if user.has_usable_password():
        if not password or not user.check_password(password):
            return Response(
                {"message": "Incorrect password. Account deletion aborted for security."},
                status=status.HTTP_400_BAD_REQUEST,
            )
    else:
        # OAuth user without password must type "DELETE"
        if confirmation != "DELETE":
            return Response(
                {"message": "Please type 'DELETE' to confirm irreversible account erasure."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    user_email = user.email

    with transaction.atomic():
        # 1. Unlink invoice-to-transaction foreign key to avoid circular protection
        Invoice.objects.filter(user=user).update(ledger_transaction=None)

        # 2. Delete invoice items
        InvoiceItem.objects.filter(invoice__user=user).delete()

        # 3. Delete invoices
        Invoice.objects.filter(user=user).delete()

        # 4. Break reversal foreign keys in transactions to avoid integrity errors
        Transaction.objects.filter(customer__user=user).update(reversal_of=None)

        # 5. Delete transactions
        Transaction.objects.filter(created_by=user).delete()
        Transaction.objects.filter(customer__user=user).delete()

        # 6. Delete customers
        Customer.objects.filter(user=user).delete()

        # 6b. Delete suppliers and supplier transactions (HP-SEC-08: DPDP complete erasure & prevent ProtectedError)
        SupplierTransaction.objects.filter(supplier__user=user).delete()
        SupplierTransaction.objects.filter(created_by=user).delete()
        Supplier.objects.filter(user=user).delete()

        # 7. Delete business profile
        BusinessProfile.objects.filter(user=user).delete()

        # 8. Delete login attempt tracking (both legacy email: and composite login:email:ip keys)
        LoginAttempt.objects.filter(
            Q(identifier__iexact=f"email:{user_email}")
            | Q(identifier__istartswith=f"login:{user_email}:")
        ).delete()

        # 9. Blacklist active refresh tokens if sent
        refresh_token = request.COOKIES.get("refresh_token") or request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass

        # 10. Delete the user
        user.delete()

    response = Response(
        {
            "message": f"Account '{user_email}' and all associated records have been permanently erased under DPDP Act provisions."
        },
        status=status.HTTP_200_OK,
    )
    return clear_jwt_cookies(response)

