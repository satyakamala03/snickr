"""Search messages route: auth, validation, and DB gate (no PostgreSQL required)."""

from __future__ import annotations


def test_search_messages_requires_login(client):
    r = client.get("/api/search/messages?q=hi")
    assert r.status_code == 401
    assert r.get_json().get("code") == "UNAUTHORIZED"


def test_search_messages_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages?q=hello")
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_search_messages_q_missing_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_search_messages_q_blank_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages?q=%20%20")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_search_messages_invalid_limit_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages?q=x&limit=0")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_search_messages_invalid_wsid_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages?q=x&wsid=abc")
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_search_messages_no_csrf_on_get(client):
    """GET search is read-only; session alone should suffice (no CSRF header)."""
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.get("/api/search/messages?q=test")
    assert r.status_code == 503
