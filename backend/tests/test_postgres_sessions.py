"""DB-backed session tests (sqlalchemy SESSION_BACKEND).

Skipped unless TEST_DATABASE_URL is set. NEVER point this at the production
Neon database — use a local Postgres or a Neon branch. These tests create and
drop rows in the `User` and `flask_sessions` tables of that database.
"""

from __future__ import annotations

import os

import psycopg2
import pytest

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL, reason="TEST_DATABASE_URL not set"
)


@pytest.fixture(autouse=True)
def _no_dotenv(monkeypatch):
    """Never let create_app() load backend/.env here — DATABASE_URL must come
    from TEST_DATABASE_URL only, not whatever real URL a dev has in .env."""
    monkeypatch.setattr("app.factory.load_dotenv", lambda *a, **k: None)


@pytest.fixture(autouse=True)
def _clean_tables():
    conn = psycopg2.connect(TEST_DATABASE_URL)
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute('DELETE FROM "User"')
    conn.close()
    yield
    conn = psycopg2.connect(TEST_DATABASE_URL)
    conn.autocommit = True
    with conn.cursor() as cur:
        cur.execute('DELETE FROM "User"')
        cur.execute(
            "SELECT to_regclass('flask_sessions')"
        )
        if cur.fetchone()[0] is not None:
            cur.execute("DELETE FROM flask_sessions")
    conn.close()


def _fresh_app():
    """Build a new app instance as if a new OS process (container) started.

    In production this always IS a fresh process (separate gunicorn worker),
    so the module-level session_store.db metadata starts empty. In-process,
    across repeated calls within one pytest run, Flask-Session re-declaring
    the `flask_sessions` table on the same metadata raises
    InvalidRequestError, so drop the stale table definition first.
    """
    from app.session_store import db as session_db

    table = session_db.metadata.tables.get("flask_sessions")
    if table is not None:
        session_db.metadata.remove(table)

    import app.db as db_module

    db_module._pool = None

    from app import create_app

    application = create_app()
    application.config.update(TESTING=True)
    return application


@pytest.fixture
def db_app(monkeypatch):
    """A fresh app instance wired to the sqlalchemy session backend."""
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", "test-fixed-secret-key-for-session-tests")
    monkeypatch.delenv("SESSION_BACKEND", raising=False)

    application = _fresh_app()
    assert application.config["SESSION_BACKEND"] == "sqlalchemy"
    return application


def _register(client, username="alice", email="alice@example.com", password="s3cret-pw"):
    return client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password},
    )


def test_register_persists_session_row_in_postgres(db_app):
    client = db_app.test_client()
    r = _register(client)
    assert r.status_code == 201

    conn = psycopg2.connect(TEST_DATABASE_URL)
    with conn.cursor() as cur:
        cur.execute("SELECT count(*) FROM flask_sessions")
        count = cur.fetchone()[0]
    conn.close()
    assert count == 1


def test_session_survives_fresh_app_instance(db_app, monkeypatch):
    """Regression test for the original bug: a new create_app() (simulating a
    new container after a Render spin-down/restart) must still recognize the
    session cookie from the first instance."""
    client1 = db_app.test_client()
    r = _register(client1)
    assert r.status_code == 201
    cookie = client1.get_cookie("session")
    assert cookie is not None

    app2 = _fresh_app()
    client2 = app2.test_client()
    client2.set_cookie("session", cookie.value)

    r = client2.get("/api/auth/me")
    assert r.status_code == 200
    assert r.get_json()["username"] == "alice"


def test_logout_invalidates_session_row(db_app):
    client = db_app.test_client()
    r = _register(client)
    assert r.status_code == 201
    cookie = client.get_cookie("session")

    csrf = r.get_json()["csrf_token"]
    r = client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf})
    assert r.status_code == 200

    client2 = db_app.test_client()
    client2.set_cookie("session", cookie.value)
    r = client2.get("/api/auth/me")
    assert r.status_code == 401


def test_session_id_rotates_on_register(db_app):
    client = db_app.test_client()
    # Touch the session before register to get a pre-auth sid.
    client.get("/api/health")
    pre_cookie = client.get_cookie("session")

    r = _register(client)
    assert r.status_code == 201
    post_cookie = client.get_cookie("session")

    assert pre_cookie is None or pre_cookie.value != post_cookie.value


def test_csrf_token_from_login_and_from_me_both_work(db_app):
    client = db_app.test_client()
    r = _register(client)
    csrf_from_login = r.get_json()["csrf_token"]

    r = client.patch(
        "/api/me",
        json={"nickname": "Allie"},
        headers={"X-CSRF-Token": csrf_from_login},
    )
    assert r.status_code in (200, 400, 503)  # not a 403; CSRF accepted

    r = client.get("/api/auth/me")
    csrf_from_me = r.get_json()["csrf_token"]
    assert csrf_from_me == csrf_from_login

    r = client.patch(
        "/api/me",
        json={"nickname": "Allie2"},
        headers={"X-CSRF-Token": csrf_from_me},
    )
    assert r.status_code in (200, 400, 503)
