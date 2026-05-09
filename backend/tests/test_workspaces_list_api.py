"""GET /api/workspaces — auth and DB gate (no PostgreSQL required)."""

from __future__ import annotations


def test_list_workspaces_requires_login(client):
    r = client.get("/api/workspaces")
    assert r.status_code == 401
    assert r.get_json().get("code") == "UNAUTHORIZED"


def test_list_workspaces_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
    r = client.get("/api/workspaces")
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"
