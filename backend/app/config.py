"""Load configuration from the environment (see `.env.example`)."""

import os
from datetime import timedelta


class Config:
    """Defaults suitable for local development; override in production."""

    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-insecure-change-me")
    DATABASE_URL = os.environ.get("DATABASE_URL")  # optional until DB features run

    # Comma-separated browser origins allowed to call the API with cookies (dev: Vite).
    _cors = os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:5175,http://127.0.0.1:5175,"
        "http://localhost:5000",
    )
    CORS_ORIGINS = [o.strip() for o in _cors.split(",") if o.strip()]

    # Used in Step 2 (flask-session); documented now so cookies behave consistently.
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    # In production behind HTTPS, set SESSION_COOKIE_SECURE=True (e.g. via env).
    SESSION_COOKIE_SECURE = os.environ.get("SESSION_COOKIE_SECURE", "").lower() in (
        "1",
        "true",
        "yes",
    )

    # Server-side session files (see Step 2 — flask-session).
    SESSION_TYPE = "filesystem"
    SESSION_USE_SIGNER = True
    PERMANENT_SESSION_LIFETIME = timedelta(days=7)
    SESSION_FILE_DIR = os.environ.get("SESSION_FILE_DIR")  # defaults to backend/flask_session in app factory


class DevelopmentConfig(Config):
    DEBUG = True


class ProductionConfig(Config):
    DEBUG = False


def get_config_class():
    env = os.environ.get("FLASK_ENV", "development")
    if env == "production":
        return ProductionConfig
    return DevelopmentConfig
