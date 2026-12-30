"""
Django settings — base configuration shared across environments.
"""
import os
from pathlib import Path
from datetime import timedelta
from decouple import config

BASE_DIR = Path(__file__).resolve().parent.parent.parent

SECRET_KEY = config("SECRET_KEY", default="unsafe-dev-secret-key-change-in-production")

DEBUG = config("DEBUG", default=True, cast=bool)

ALLOWED_HOSTS = config("ALLOWED_HOSTS", default="localhost,127.0.0.1").split(",")

# Application definition
DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]

THIRD_PARTY_APPS = [
    "rest_framework",
    "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
]

LOCAL_APPS = [
    "accounts",
    "businesses",
    "customers",
    "ledger",
    "reports",
    "billing",
    "common",
    "suppliers",
    "notifications",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Custom User model
AUTH_USER_MODEL = "accounts.User"

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Internationalisation
LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

# Static / Media
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Django REST Framework
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "accounts.authentication.CookieJWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "EXCEPTION_HANDLER": "common.exceptions.custom_exception_handler",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "100/day",
        "user": "2000/day",
        "auth": "10/minute",
        "login": "5/minute",
        "login_burst": "30/minute",
        "two_factor": "5/minute",
        "password_reset": "5/minute",
        "email_verify": "3/minute",
        "notifications_test": "5/minute",
        "notifications_cron": "30/hour",
    },
}

# JWT configuration
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=config("ACCESS_TOKEN_LIFETIME_MINUTES", default=15, cast=int)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=config("REFRESH_TOKEN_LIFETIME_DAYS", default=7, cast=int)),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "AUTH_TOKEN_CLASSES": ("rest_framework_simplejwt.tokens.AccessToken",),
}

# CORS
cors_origins_raw = config("CORS_ALLOWED_ORIGINS", default="http://localhost:5173")
if cors_origins_raw.strip() == "*":
    CORS_ALLOW_ALL_ORIGINS = True
else:
    origins = [o.strip() for o in cors_origins_raw.split(",") if o.strip() and o.strip() != "*"]
    if origins:
        CORS_ALLOWED_ORIGINS = origins
    else:
        CORS_ALLOW_ALL_ORIGINS = True

CORS_ALLOW_CREDENTIALS = True

# CSRF & Auth Cookie Security
_csrf_origins_raw = config("CSRF_TRUSTED_ORIGINS", default="").strip()
if _csrf_origins_raw:
    CSRF_TRUSTED_ORIGINS = [o.strip() for o in _csrf_origins_raw.split(",") if o.strip()]
elif "CORS_ALLOWED_ORIGINS" in globals():
    CSRF_TRUSTED_ORIGINS = [
        o for o in CORS_ALLOWED_ORIGINS if o.startswith(("http://", "https://"))
    ]

_cookie_samesite = config("AUTH_COOKIE_SAMESITE", default="Lax").strip().capitalize()
AUTH_COOKIE_SAMESITE = _cookie_samesite if _cookie_samesite in {"Lax", "Strict", "None"} else "Lax"
AUTH_COOKIE_ENFORCE_CSRF = config("AUTH_COOKIE_ENFORCE_CSRF", default=True, cast=bool)

# Number of trusted reverse proxies in front of Django (0 in local dev)
TRUSTED_PROXY_COUNT = config("TRUSTED_PROXY_COUNT", default=0, cast=int)

# Dedicated Fernet key for encrypting TOTP secrets at rest (optional; falls back to SECRET_KEY-derived key)
TOTP_ENCRYPTION_KEY = config("TOTP_ENCRYPTION_KEY", default="").strip()

# Email
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
DEFAULT_FROM_EMAIL = config("DEFAULT_FROM_EMAIL", default="noreply@ledger.local")

# Google OAuth
GOOGLE_CLIENT_ID = config(
    "GOOGLE_CLIENT_ID",
    default="936456474682-ilijsok5msld8s17jdiccrddshfuimu0.apps.googleusercontent.com",
)

# Web Push (VAPID) & Free Scheduled Cron Trigger
# Generate keys via: python manage.py generate_vapid_keys
VAPID_PUBLIC_KEY = config("VAPID_PUBLIC_KEY", default="").strip()
VAPID_PRIVATE_KEY = config("VAPID_PRIVATE_KEY", default="").strip()
VAPID_SUBJECT = config("VAPID_SUBJECT", default="mailto:support@hisabpoint.app").strip()
NOTIFICATION_CRON_SECRET = config("NOTIFICATION_CRON_SECRET", default="").strip()

# Sentry Error Monitoring & Tracing
SENTRY_DSN = config("SENTRY_DSN", default="")
if SENTRY_DSN:
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration()],
        send_default_pii=True,
        traces_sample_rate=1.0 if DEBUG else 0.2,
    )
