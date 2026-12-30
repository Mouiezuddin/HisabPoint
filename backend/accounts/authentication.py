"""Custom JWT Authentication class reading tokens from HttpOnly cookies."""
from django.conf import settings
from rest_framework import exceptions
from rest_framework.authentication import CSRFCheck
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken


def enforce_csrf(request) -> None:
    """Enforce Django CSRF validation for cookie-authenticated requests."""
    def dummy_get_response(_request):
        return None

    check = CSRFCheck(dummy_get_response)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise exceptions.PermissionDenied(f"CSRF Failed: {reason}")


class CookieJWTAuthentication(JWTAuthentication):
    """
    Extract JWT access token from Authorization Bearer header first,
    falling back to HttpOnly cookie with CSRF enforcement on unsafe methods.
    Enforces that temporary 2FA challenge tokens cannot access protected resources.
    """

    def get_user(self, validated_token):
        # Prevent 2FA pre-auth challenge tokens from accessing API endpoints
        token_type = validated_token.get("token_type")
        if token_type == "pre_auth" or validated_token.get("2fa_pending"):
            raise InvalidToken("Two-factor authentication required. This token cannot access API resources.")
        return super().get_user(validated_token)

    def authenticate(self, request):
        header = self.get_header(request)
        if header is not None:
            raw_token = self.get_raw_token(header)
            if raw_token is not None:
                validated_token = self.get_validated_token(raw_token)
                return self.get_user(validated_token), validated_token

        # Fallback to HttpOnly cookie (enforce CSRF to prevent cross-site request forgery)
        raw_cookie = request.COOKIES.get(getattr(settings, "SIMPLE_JWT_COOKIE_NAME", "access_token"))
        if raw_cookie:
            try:
                validated_token = self.get_validated_token(raw_cookie)
                user = self.get_user(validated_token)
            except Exception:
                return None
            if getattr(settings, "AUTH_COOKIE_ENFORCE_CSRF", True):
                enforce_csrf(request)
            return user, validated_token

        return None
