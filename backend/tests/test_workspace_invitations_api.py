"""Workspace invitation routes: auth, CSRF, and DB gates (no PostgreSQL required)."""

from __future__ import annotations


def test_post_workspace_invite_unauthenticated_is_csrf_rejected(client):
    r = client.post(
        "/api/workspaces/1/invitations",
        json={"invitee_email": "x@example.com"},
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_post_workspace_invite_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.post(
        "/api/workspaces/1/invitations",
        json={"invitee_email": "x@example.com"},
        headers={"X-CSRF-Token": "csrf-test", "Content-Type": "application/json"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_respond_workspace_invite_csrf_required(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "expected"
    r = client.post(
        "/api/invitations/workspace",
        json={
            "wsid": 1,
            "sent_time": "2026-01-01T12:00:00",
            "action": "accept",
        },
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_respond_workspace_invite_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.post(
        "/api/invitations/workspace",
        json={
            "wsid": 1,
            "sent_time": "2026-01-01T12:00:00",
            "action": "accept",
        },
        headers={"X-CSRF-Token": "csrf-test", "Content-Type": "application/json"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"
