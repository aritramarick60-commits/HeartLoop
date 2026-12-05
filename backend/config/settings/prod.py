"""Production settings for HeartLoop."""
from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403, F401

DEBUG = False

if SECRET_KEY.startswith("dev-only-"):  # noqa: F405
    raise ImproperlyConfigured("DJANGO_SECRET_KEY must be set in production.")

if not FIELD_ENCRYPTION_KEY:  # noqa: F405
    raise ImproperlyConfigured("FIELD_ENCRYPTION_KEY must be set in production.")

# Razorpay defaults to live mode in production; require real credentials when not in sandbox
RAZORPAY_SANDBOX = env.bool("RAZORPAY_SANDBOX", default=False)  # noqa: F405
_SANDBOX_RAZORPAY_DEFAULTS = {
    "rzp_test_heartloop_sandbox",
    "heartloop_sandbox_secret_key",
    "heartloop_sandbox_webhook_secret",
}
if not RAZORPAY_SANDBOX:
    if not RAZORPAY_KEY_ID or RAZORPAY_KEY_ID in _SANDBOX_RAZORPAY_DEFAULTS:  # noqa: F405
        raise ImproperlyConfigured(
            "RAZORPAY_KEY_ID must be set to a live key when RAZORPAY_SANDBOX is False."
        )
    if not RAZORPAY_KEY_SECRET or RAZORPAY_KEY_SECRET in _SANDBOX_RAZORPAY_DEFAULTS:  # noqa: F405
        raise ImproperlyConfigured(
            "RAZORPAY_KEY_SECRET must be set to a live secret when RAZORPAY_SANDBOX is False."
        )
    if not RAZORPAY_WEBHOOK_SECRET or RAZORPAY_WEBHOOK_SECRET in _SANDBOX_RAZORPAY_DEFAULTS:  # noqa: F405
        raise ImproperlyConfigured(
            "RAZORPAY_WEBHOOK_SECRET must be set to a live secret when RAZORPAY_SANDBOX is False."
        )

# Enforce HTTPS / encryption in transit & secure cookies
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", default=True)  # noqa: F405
SESSION_COOKIE_SECURE = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = True
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Lax"
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"

# Static files serving via WhiteNoise
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedStaticFilesStorage",
    },
}

# Tighter production DRF throttle rates (including payments & group calls)
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_THROTTLE_RATES": {
        **REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],  # noqa: F405
        "anon": "30/minute",
        "user": "100/minute",
        "auth_register": "5/hour",
        "auth_login": "10/minute",
        "age_verify": "5/hour",
        "payments": "15/hour",
        "group_calls": "20/hour",
    },
}

# Structured container logging
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": env("DJANGO_LOG_LEVEL", default="INFO"),  # noqa: F405
    },
}
