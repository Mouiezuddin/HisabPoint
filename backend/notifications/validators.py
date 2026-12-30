"""Validation helpers for Web Push subscriptions and notification payloads."""
import base64
import ipaddress
from urllib.parse import urlparse
from rest_framework import serializers

ALLOWED_PUSH_EXACT_HOSTS = frozenset(
    {
        "fcm.googleapis.com",
        "android.googleapis.com",
        "updates.push.services.mozilla.com",
        "push.services.mozilla.com",
        "web.push.apple.com",
    }
)

ALLOWED_PUSH_HOST_SUFFIXES = (
    ".push.services.mozilla.com",
    ".notify.windows.com",
    ".push.apple.com",
    ".push.samsungosp.com",
    ".push.opera.com",
)


def is_allowed_push_endpoint(endpoint: str) -> bool:
    """Validate that a push endpoint points strictly to an HTTPS public browser push service."""
    if not endpoint or len(endpoint) > 2048:
        return False

    try:
        parsed = urlparse(endpoint)
    except ValueError:
        return False

    if parsed.scheme != "https" or not parsed.hostname:
        return False

    host = parsed.hostname.lower().rstrip(".")

    # Reject raw IP literals and localhost targets (SSRF mitigation)
    if host == "localhost" or host.endswith(".local"):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass

    if host in ALLOWED_PUSH_EXACT_HOSTS:
        return True
    return any(host.endswith(suffix) for suffix in ALLOWED_PUSH_HOST_SUFFIXES)


def validate_push_endpoint(endpoint: str) -> str:
    cleaned = endpoint.strip()
    if not is_allowed_push_endpoint(cleaned):
        raise serializers.ValidationError(
            "Unsupported or insecure push subscription endpoint URL."
        )
    return cleaned


def validate_base64url_key(value: str, min_bytes: int, max_bytes: int, label: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise serializers.ValidationError(f"{label} is required.")
    padding = "=" * ((4 - len(cleaned) % 4) % 4)
    try:
        decoded = base64.urlsafe_b64decode(cleaned + padding)
    except Exception as exc:
        raise serializers.ValidationError(f"{label} must be valid base64url.") from exc

    if not (min_bytes <= len(decoded) <= max_bytes):
        raise serializers.ValidationError(f"{label} length is invalid.")
    return cleaned


def sanitize_notification_url(raw_url: str) -> str:
    """Allow only same-origin relative app paths."""
    if isinstance(raw_url, str) and raw_url.startswith("/") and not raw_url.startswith("//"):
        return raw_url[:255]
    return "/dashboard"
