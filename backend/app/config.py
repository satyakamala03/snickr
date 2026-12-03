"""Load configuration from the environment (see `.env.example`).

Config is built fresh on every `get_config()` call (not baked into class
attributes at module-import time), so that `create_app()` always reflects the
current environment — needed because tests exercise both DB-backed and
DB-less app instances within a single process.
"""

import os
from datetime import timedelta


def get_config() -> dict:
    database_url = os.environ.get("DATABASE_URL")

    cors = os.environ.get(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174,"
        "http://localhost:5175,http://127.0.0.1:5175,"
        "http://localhost:5000",
    )

    sqlalchemy_uri = database_url
    if database_url and database_url.startswith("postgresql://"):
        sqlalchemy_uri = "postgresql+psycopg2://" + database_url[len("postgresql://"):]

    return {
        "DEBUG": os.environ.get("FLASK_ENV", "development") != "production",
        "SECRET_KEY": os.environ.get("SECRET_KEY", "dev-insecure-change-me"),
        "DATABASE_URL": database_url,
        "CORS_ORIGINS": [o.strip() for o in cors.split(",") if o.strip()],
        # Used by flask-session; documented here so cookies behave consistently.
        "SESSION_COOKIE_HTTPONLY": True,
        "SESSION_COOKIE_SAMESITE": "Lax",
        # In production behind HTTPS, set SESSION_COOKIE_SECURE=True (e.g. via env).
        "SESSION_COOKIE_SECURE": os.environ.get("SESSION_COOKIE_SECURE", "").lower()
        in ("1", "true", "yes"),
        # Server-side sessions (see app/factory.py for backend wiring).
        # "sqlalchemy" (Postgres, survives container restarts) when DATABASE_URL is
        # set, "filesystem" (container-local, lost on restart) otherwise.
        # Override with SESSION_BACKEND.
        "SESSION_BACKEND": os.environ.get("SESSION_BACKEND")
        or ("sqlalchemy" if database_url else "filesystem"),
        # NOTE: deprecated in Flask-Session 0.8.0 ("will be removed in the next
        # minor release") but still functional; kept because disabling it would
        # invalidate every currently-signed session cookie in the wild. Revisit
        # on the next bump.
        "SESSION_USE_SIGNER": True,
        "PERMANENT_SESSION_LIFETIME": timedelta(days=7),
        "SESSION_CLEANUP_N_REQUESTS": 100,
        # filesystem backend only.
        "SESSION_FILE_DIR": os.environ.get("SESSION_FILE_DIR"),
        # sqlalchemy backend only: session store lives in its own small pool,
        # separate from the app's psycopg2 pool (see app/db.py). pool_pre_ping
        # matters because Neon suspends idle compute and drops connections.
        "SESSION_SQLALCHEMY_TABLE": "flask_sessions",
        "SQLALCHEMY_ENGINE_OPTIONS": {
            "pool_size": 2,
            "max_overflow": 2,
            "pool_pre_ping": True,
            "pool_recycle": 300,
        },
        "SQLALCHEMY_TRACK_MODIFICATIONS": False,
        "SQLALCHEMY_DATABASE_URI": sqlalchemy_uri,
    }
