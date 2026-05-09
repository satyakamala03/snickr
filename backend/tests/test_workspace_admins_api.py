"""Workspace admin promotion: CSRF and DB gates (no PostgreSQL required)."""

from __future__ import annotations


def test_post_promote_admin_unauthenticated_is_csrf_rejected(client):
    r = client.post(
        "/api/workspaces/1/admins",
        json={"target_uid": 2},
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_post_promote_admin_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.post(
        "/api/workspaces/1/admins",
        json={"target_uid": 2},
        headers={"X-CSRF-Token": "csrf-test", "Content-Type": "application/json"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"
