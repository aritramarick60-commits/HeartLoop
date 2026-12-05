"""Base Django settings for HeartLoop."""
from datetime import timedelta
from pathlib import Path

import environ

# Build paths inside the project like this: BASE_DIR / 'subdir'.
# base.py lives in backend/config/settings/base.py, so 3 parents up is backend/.
BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    CORS_ALLOWED_ORIGINS=(list, ["http://localhost:3000", "http://127.0.0.1:3000"]),
    AGE_VERIFICATION_PROVIDER=(str, "sandbox"),
    RAZORPAY_SANDBOX=(bool, True),
)

# Load .env file if present
environ.Env.read_env(BASE_DIR / ".env")

SECRET_KEY = env(
    "DJANGO_SECRET_KEY",
    default="dev-only-insecure-key-replace-before-production-deployment-1234567890",
)
DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS")

# Application definition
INSTALLED_APPS = [
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party apps
    "channels",
    "rest_framework",
    "rest_framework_simplejwt",
    "corsheaders",
    # HeartLoop apps
    "apps.audit",
    "apps.accounts",
    "apps.verification",
    "apps.profiles",
    "apps.discovery",
    "apps.moderation",
    "apps.notifications",
    "apps.chat",
    "apps.calls",
    "apps.payments",
    "apps.group_calls",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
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
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# Database: use PostgreSQL when DATABASE_URL is configured; SQLite fallback in dev
DATABASES = {
    "default": env.db(
        "DATABASE_URL",
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
    )
}

# Custom User model (UUID primary key, email login, age-verification flags)
AUTH_USER_MODEL = "accounts.User"

# Strong password hashing: Argon2 first, PBKDF2 as fallback
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS
CORS_ALLOWED_ORIGINS = env("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = True

# Django REST Framework & Rate Limiting
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "apps.accounts.authentication.SessionAwareJWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_CLASSES": (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/minute",
        "user": "120/minute",
        "auth_register": "10/hour",
        "auth_login": "20/minute",
        "age_verify": "10/hour",
        "payments": "20/hour",
        "group_calls": "30/hour",
    },
    "DEFAULT_RENDERER_CLASSES": (
        "rest_framework.renderers.JSONRenderer",
    ),
}

# JWT Configuration (short-lived access tokens + rotating refresh tokens)
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": False,  # Handled explicitly via AuthSession table
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "sub",
}

# Security & Privacy (DPDP Act alignment)
FIELD_ENCRYPTION_KEY = env("FIELD_ENCRYPTION_KEY", default="")
PRIVACY_HASH_SALT = env("PRIVACY_HASH_SALT", default="heartloop-dev-privacy-salt")
AGE_VERIFICATION_PROVIDER = env("AGE_VERIFICATION_PROVIDER")
MIN_ADULT_AGE = 18
DPDP_POLICY_VERSION = "2026.1"

# S3-compatible media storage (optional in local dev; falls back cleanly when unset)
S3_BUCKET_NAME = env("S3_BUCKET_NAME", default="")
S3_ENDPOINT_URL = env("S3_ENDPOINT_URL", default="")
S3_ACCESS_KEY_ID = env("S3_ACCESS_KEY_ID", default="")
S3_SECRET_ACCESS_KEY = env("S3_SECRET_ACCESS_KEY", default="")
S3_REGION_NAME = env("S3_REGION_NAME", default="ap-south-1")
S3_PUBLIC_BASE_URL = env("S3_PUBLIC_BASE_URL", default="")

# Django Channels + Redis (uses InMemoryChannelLayer when REDIS_URL is unset in local dev/tests)
REDIS_URL = env("REDIS_URL", default="")
if REDIS_URL:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {"hosts": [REDIS_URL]},
        }
    }
else:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }

# WebRTC TURN configuration (optional; STUN default is always provided)
TURN_URLS = env.list("TURN_URLS", default=[])
TURN_USERNAME = env("TURN_USERNAME", default="")
TURN_CREDENTIAL = env("TURN_CREDENTIAL", default="")

# Razorpay payments (one-time ₹5 / 30-min Group Connect; zero auto-renewal)
RAZORPAY_SANDBOX = env("RAZORPAY_SANDBOX")
RAZORPAY_KEY_ID = env("RAZORPAY_KEY_ID", default="rzp_test_heartloop_sandbox")
RAZORPAY_KEY_SECRET = env("RAZORPAY_KEY_SECRET", default="heartloop_sandbox_secret_key")
RAZORPAY_WEBHOOK_SECRET = env("RAZORPAY_WEBHOOK_SECRET", default="heartloop_sandbox_webhook_secret")
