"""Workspace member removal: CSRF and DB gates (no PostgreSQL required)."""

from __future__ import annotations


def test_delete_workspace_member_unauthenticated_is_csrf_rejected(client):
    r = client.delete("/api/workspaces/1/members/2")
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_delete_workspace_member_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.delete(
        "/api/workspaces/1/members/2",
        headers={"X-CSRF-Token": "csrf-test"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"
