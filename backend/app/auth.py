"""Session auth helpers: login gate and CSRF for cookie-backed sessions."""

from __future__ import annotations

import os
import secrets
from functools import wraps

from flask import current_app, jsonify, request, session


def new_csrf_token() -> str:
    return secrets.token_urlsafe(32)


def login_required(view):
    """Require `session['uid']`; return 401 JSON otherwise."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        uid = session.get("uid")
        if uid is None:
            return jsonify({"error": "Authentication required", "code": "UNAUTHORIZED"}), 401
        return view(*args, **kwargs)

    return wrapped


def register_csrf_protection(app) -> None:
    """
    Non-safe methods on `/api/*` must send `X-CSRF-Token` matching `session['csrf_token']`.
    Exempt only login/register (anonymous callers have no token yet).
    """

    exempt_paths = frozenset({"/api/auth/register", "/api/auth/login"})

    @app.before_request
    def _enforce_csrf():
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return None
        if request.path in exempt_paths:
            return None
        if not request.path.startswith("/api/"):
            return None
        # Dev-only escape hatch when Vite proxy / multi-port setups cause stale CSRF in the SPA.
        # Set DISABLE_API_CSRF=1 in backend/.env — never enable in production.
        if os.environ.get("DISABLE_API_CSRF", "").lower() in ("1", "true", "yes"):
            return None

        expected = session.get("csrf_token")
        sent = request.headers.get("X-CSRF-Token")
        if not expected or not sent or not secrets.compare_digest(expected, sent):
            return (
                jsonify({"error": "CSRF validation failed", "code": "CSRF_FAILED"}),
                403,
            )
        return None


def establish_authenticated_session(uid: int) -> str:
    """
    Reset session payload, store uid + a fresh CSRF token, and rotate the
    server-side session id (mitigates fixation: a pre-login sid is never
    reused for an authenticated session).
    Returns the CSRF token string for JSON responses.
    """
    session.clear()
    session.permanent = True
    session["uid"] = uid
    token = new_csrf_token()
    session["csrf_token"] = token
    # regenerate() treats an empty session (clear() leaves only "_permanent") as
    # falsy and no-ops, so this must run after uid/csrf_token are set, not before.
    current_app.session_interface.regenerate(session)
    return token


def ensure_csrf_token() -> str:
    """Guarantee session has a CSRF token (e.g. after legacy session migration); returns token."""
    tok = session.get("csrf_token")
    if not tok:
        tok = new_csrf_token()
        session["csrf_token"] = tok
    return tok
