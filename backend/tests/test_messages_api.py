"""Message routes: auth, CSRF, and DB gates (no PostgreSQL required)."""

from __future__ import annotations


def test_get_messages_requires_login(client):
    r = client.get("/api/workspaces/1/channels/general/messages")
    assert r.status_code == 401
    assert r.get_json().get("code") == "UNAUTHORIZED"


def test_post_messages_unauthenticated_is_csrf_rejected(client):
    r = client.post(
        "/api/workspaces/1/channels/general/messages",
        json={"content": "hi"},
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_get_messages_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/workspaces/1/channels/general/messages")
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_post_message_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.post(
        "/api/workspaces/1/channels/general/messages",
        json={"content": "hello"},
        headers={"X-CSRF-Token": "csrf-test", "Content-Type": "application/json"},
    )
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_post_message_csrf_required(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "expected"
    r = client.post(
        "/api/workspaces/1/channels/general/messages",
        json={"content": "hello"},
        headers={"Content-Type": "application/json"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_get_messages_invalid_limit(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/workspaces/1/channels/general/messages?limit=0")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_get_messages_invalid_before_mid(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/workspaces/1/channels/general/messages?before_mid=abc")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"
