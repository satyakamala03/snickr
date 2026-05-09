"""PATCH /api/me — auth, CSRF, validation, and DB gate (no PostgreSQL required)."""

from __future__ import annotations


def _patch_me(client, json_body=None, headers=None):
    base = {"Content-Type": "application/json", "X-CSRF-Token": "csrf-test"}
    if headers:
        base.update(headers)
    return client.patch("/api/me", json=json_body, headers=base)


def test_patch_me_unauthenticated_is_csrf_rejected(client):
    r = _patch_me(client, {"nickname": "a"}, headers={"Content-Type": "application/json"})
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"


def test_patch_me_csrf_ok_but_not_logged_in_returns_401(client):
    with client.session_transaction() as sess:
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"nickname": "bob"})
    assert r.status_code == 401
    assert r.get_json().get("code") == "UNAUTHORIZED"


def test_patch_me_no_database_returns_503(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"nickname": "x"})
    assert r.status_code == 503
    assert r.get_json().get("code") == "SERVICE_UNAVAILABLE"


def test_patch_me_missing_body_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.patch(
        "/api/me",
        data="not-json",
        headers={
            "Content-Type": "application/json",
            "X-CSRF-Token": "csrf-test",
        },
    )
    assert r.status_code == 400
    assert r.get_json().get("code") == "BAD_REQUEST"


def test_patch_me_empty_object_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_password_without_current_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"password": "newpass"})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_password_with_blank_current_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"password": "newpass", "current_password": "   "})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_blank_password_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"password": "  ", "current_password": "old"})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_nickname_wrong_type_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"nickname": 123})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_nickname_too_long_returns_400(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = _patch_me(client, {"nickname": "x" * 101})
    assert r.status_code == 400
    assert r.get_json().get("code") == "VALIDATION_ERROR"


def test_patch_me_wrong_csrf_returns_403(client):
    with client.session_transaction() as sess:
        sess["uid"] = 42
        sess["csrf_token"] = "csrf-test"
    r = client.patch(
        "/api/me",
        json={"nickname": "a"},
        headers={"Content-Type": "application/json", "X-CSRF-Token": "wrong"},
    )
    assert r.status_code == 403
    assert r.get_json().get("code") == "CSRF_FAILED"
