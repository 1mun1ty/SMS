"""
Django settings for the Student Monitoring System.

Reads configuration from environment variables (see .env.example).
"""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
)
environ.Env.read_env(BASE_DIR / ".env")

# ------------------------------------------------------------------
# Core
# ------------------------------------------------------------------
SECRET_KEY = env("DJANGO_SECRET_KEY", default="insecure-dev-key-change-me")
DEBUG = env.bool("DJANGO_DEBUG", default=True)
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])

AUTH_USER_MODEL = "accounts.User"

# ------------------------------------------------------------------
# Applications
# ------------------------------------------------------------------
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
    "drf_spectacular",
]

LOCAL_APPS = [
    "apps.accounts",
    "apps.students",
    "apps.teachers",
    "apps.face_auth",
    "apps.attendance",
    "apps.scheduling",
    "apps.monitoring",
    "apps.reports",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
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

# ------------------------------------------------------------------
# Database
# ------------------------------------------------------------------
# Set DB_ENGINE=postgres in .env to switch to PostgreSQL.
# Default is SQLite so the project runs with zero setup.
DB_ENGINE = env("DB_ENGINE", default="sqlite")

if DB_ENGINE == "postgres":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("DB_NAME", default="student_monitoring"),
            "USER": env("DB_USER", default="postgres"),
            "PASSWORD": env("DB_PASSWORD", default="postgres"),
            "HOST": env("DB_HOST", default="127.0.0.1"),
            "PORT": env("DB_PORT", default="5432"),
        }
    }
else:
    # Longer busy timeout reduces "database is locked" when the face-lecture daemon
    # finalizes while Live Monitor POSTs ticks (single-writer SQLite).
    _sqlite_timeout = env.float("SQLITE_BUSY_TIMEOUT", default=60.0)
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
            "OPTIONS": {
                "timeout": _sqlite_timeout,
            },
        }
    }

# ------------------------------------------------------------------
# Password validation
# ------------------------------------------------------------------
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ------------------------------------------------------------------
# I18N / TZ
# ------------------------------------------------------------------
LANGUAGE_CODE = "en-us"
# Match face-lecture bell windows to wall-clock (daemon uses localtime). Examples:
# Asia/Karachi, America/New_York
TIME_ZONE = env("DJANGO_TIME_ZONE", default="UTC")
USE_I18N = True
USE_TZ = True

# ------------------------------------------------------------------
# Static & Media
# ------------------------------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ------------------------------------------------------------------
# REST Framework
# ------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_RATES": {
        # Anonymous landing-page preview (ScopedRateThrottle scope name).
        "landing_preview_analyze": env("LANDING_PREVIEW_THROTTLE", default="90/min"),
    },
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(
        minutes=env.int("JWT_ACCESS_MINUTES", default=60)
    ),
    "REFRESH_TOKEN_LIFETIME": timedelta(
        days=env.int("JWT_REFRESH_DAYS", default=7)
    ),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Student Monitoring System API",
    "DESCRIPTION": "REST API for face/body detection based student monitoring.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# ------------------------------------------------------------------
# CORS
# ------------------------------------------------------------------
CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=["http://localhost:3000"],
)
CORS_ALLOW_CREDENTIALS = True

# ------------------------------------------------------------------
# ML Model configuration
# ------------------------------------------------------------------
ML_MODELS_DIR = BASE_DIR / "ml_models" / "weights"
ML_MODELS_DIR.mkdir(parents=True, exist_ok=True)

YOLO_MODEL = env("YOLO_MODEL", default="yolov8n.pt")
INSIGHTFACE_MODEL = env("INSIGHTFACE_MODEL", default="buffalo_l")
FACE_MATCH_THRESHOLD = env.float("FACE_MATCH_THRESHOLD", default=0.45)

# Face lecture: background thread ticks MJPEG/snapshot/RTSP cameras during class slots
# (no teacher browser required). Disable if you run multiple Gunicorn workers without
# coordination — use a single worker or turn this off and rely on the face attendance page.
FACE_LECTURE_AUTOTICK = env.bool("FACE_LECTURE_AUTOTICK", default=True)
FACE_LECTURE_AUTOTICK_INTERVAL = env.float("FACE_LECTURE_AUTOTICK_INTERVAL", default=4.0)
# IANA zone for bell-window matching when the autotick thread runs (defaults to TIME_ZONE).
# Set if your Django TIME_ZONE is UTC but classes follow local wall clock, e.g. Asia/Karachi.
FACE_LECTURE_SLOT_TIMEZONE = env("FACE_LECTURE_SLOT_TIMEZONE", default="")
# If autotick never starts under runserver (e.g. RUN_MAIN quirks), set true once for debugging.
FACE_LECTURE_AUTOTICK_FORCE_START = env.bool("FACE_LECTURE_AUTOTICK_FORCE_START", default=False)
# Teacher portal: browser Live Monitor POSTs tick_camera during class (server-pull cameras).
# When true, the background autotick daemon is NOT started (avoids double-counting). Use false +
# FACE_LECTURE_AUTOTICK true for fully hands-off server ticks without opening the portal.
FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS = env.bool(
    "FACE_LECTURE_LIVE_MONITOR_CLIENT_TICKS",
    default=False,
)

# Face-lecture "present" bar: wall clock for the denominator starts at the first successful
# tick (after ML), not at session row creation — avoids penalizing model warm-up.
FACE_ATTENDANCE_ANCHOR_ON_FIRST_TICK = env.bool(
    "FACE_ATTENDANCE_ANCHOR_ON_FIRST_TICK",
    default=True,
)
# If wall time between ticks exceeds this (seconds), the excess (minus buffer) is subtracted
# from the attendance window (model/browser idle).
FACE_ATTENDANCE_IDLE_GAP_START_SECONDS = env.float(
    "FACE_ATTENDANCE_IDLE_GAP_START_SECONDS",
    default=12.0,
)
FACE_ATTENDANCE_IDLE_GAP_BUFFER_SECONDS = env.float(
    "FACE_ATTENDANCE_IDLE_GAP_BUFFER_SECONDS",
    default=3.0,
)
FACE_ATTENDANCE_MAX_IDLE_EXCLUDED_PER_GAP = env.float(
    "FACE_ATTENDANCE_MAX_IDLE_EXCLUDED_PER_GAP",
    default=300.0,
)
# Master switch: set false to restore legacy behavior (clock from session.started_at, no idle).
FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK = env.bool(
    "FACE_ATTENDANCE_SMART_ATTENDANCE_CLOCK",
    default=True,
)
# SQLite: retry finalize when the DB is momentarily locked (Live Monitor + daemon).
FACE_FINALIZE_BUSY_RETRIES = env.int("FACE_FINALIZE_BUSY_RETRIES", default=12)
FACE_FINALIZE_BUSY_SLEEP_S = env.float("FACE_FINALIZE_BUSY_SLEEP_S", default=0.05)
# SQLite: retry face-lecture tick writes (browser + autotick daemon overlap).
FACE_TICK_SQLITE_RETRIES = env.int("FACE_TICK_SQLITE_RETRIES", default=16)
FACE_TICK_SQLITE_SLEEP_S = env.float("FACE_TICK_SQLITE_SLEEP_S", default=0.04)

# Keep MJPEG/snapshot/RTSP detection workers running without opening Live Monitor.
# Face roster attendance during class is still driven by FACE_LECTURE_AUTOTICK only.
CAMERA_BACKGROUND_WORKERS = env.bool("CAMERA_BACKGROUND_WORKERS", default=True)
CAMERA_BACKGROUND_WORKERS_INTERVAL = env.float(
    "CAMERA_BACKGROUND_WORKERS_INTERVAL",
    default=15.0,
)
CAMERA_BACKGROUND_WORKERS_FORCE_START = env.bool(
    "CAMERA_BACKGROUND_WORKERS_FORCE_START",
    default=False,
)

# ------------------------------------------------------------------
# Redis / Celery (optional)
# ------------------------------------------------------------------
REDIS_URL = env("REDIS_URL", default="redis://127.0.0.1:6379/0")
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL

# ------------------------------------------------------------------
# SQLite: WAL + busy_timeout on each new connection (face ticks + finalize overlap).
# ------------------------------------------------------------------
from django.db.backends.signals import connection_created


def _configure_sqlite_connection(sender, connection, **kwargs):
    if connection.vendor != "sqlite":
        return
    try:
        opts = connection.settings_dict.get("OPTIONS") or {}
        timeout_s = float(opts.get("timeout", 60.0))
        busy_ms = max(1000, int(timeout_s * 1000))
        with connection.cursor() as cursor:
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute(f"PRAGMA busy_timeout={busy_ms};")
    except Exception:
        pass


connection_created.connect(
    _configure_sqlite_connection,
    dispatch_uid="sms_sqlite_wal_busy",
)
