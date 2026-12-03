"""Pytest fixtures: isolated Flask app without DATABASE_URL for unit-style API checks."""

from __future__ import annotations

import pytest

import app.db as db_module


@pytest.fixture
def app(monkeypatch, tmp_path):
    """Fresh app with no DB pool; temp session dir."""
    # create_app() calls load_dotenv(backend/.env), which would otherwise
    # resurrect the real DATABASE_URL (a live Neon URL in local dev) right
    # after we delete it below — load_dotenv() only skips a key that's
    # already set, and "already set" is exactly what we're turning off.
    monkeypatch.setattr("app.factory.load_dotenv", lambda *a, **k: None)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("SESSION_FILE_DIR", str(tmp_path / "flask_session"))
    db_module._pool = None

    from app import create_app

    application = create_app()
    application.config.update(TESTING=True)

    yield application

    db_module._pool = None


@pytest.fixture
def client(app):
    return app.test_client()
