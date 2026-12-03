from __future__ import annotations


def test_health_returns_ok(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.get_json()
    assert data.get("ok") is True
    assert "db" in data


def test_session_backend_defaults_to_filesystem_without_database_url(app):
    assert app.config["SESSION_BACKEND"] == "filesystem"
    assert app.config["SESSION_TYPE"] == "filesystem"
