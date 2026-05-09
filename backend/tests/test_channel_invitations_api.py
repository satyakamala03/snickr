"""Channel invitation routes: auth and DB gates (no PostgreSQL required)."""

from __future__ import annotations


def test_get_invitations_requires_login(client):
    r = client.get("/api/invitations")
    assert r.status_code == 401
    assert r.get_json().get("code") == "UNAUTHORIZED"


def test_post_invitations_channel_unauthenticated_is_csrf_rejected(client):
    """CSRF runs before @login_required — no session token → 403."""
    r = client.post(
        "/api/invitations/channel",
        json={
            "wsid": 1,
            "cname": "general",
            "sent_time": "2026-01-01T12:00:00",
            "action": "accept",
        },
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_get_invitations_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/invitations")
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_post_channel_invite_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.post(
        "/api/workspaces/1/channels/general/invitations",
        json={"invitee_uid": 99},
        headers={"X-CSRF-Token": "csrf-test", "Content-Type": "application/json"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_respond_channel_invite_csrf_required(client):
    """Logged in but missing CSRF → 403 before DB check."""
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "expected"
    r = client.post(
        "/api/invitations/channel",
        json={
            "wsid": 1,
            "cname": "general",
            "sent_time": "2026-01-01T12:00:00",
            "action": "accept",
        },
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"
