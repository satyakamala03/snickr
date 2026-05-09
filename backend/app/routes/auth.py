"""Auth routes: register, login, logout, me."""

from __future__ import annotations

from flask import Blueprint, jsonify, request, session
from psycopg2 import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from app.auth import (
    ensure_csrf_token,
    establish_authenticated_session,
    login_required,
)
from app.db import connection, get_pool
from app.json_errors import json_error

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _require_json_dict():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, json_error("Expected JSON object body", "BAD_REQUEST", 400)
    return data, None


def _normalize_email(s: str) -> str:
    return (s or "").strip().lower()


def _normalize_username(s: str) -> str:
    return (s or "").strip()


@bp.post("/register")
def register():
    err_db = _require_db()
    if err_db:
        return err_db

    data, err = _require_json_dict()
    if err:
        return err

    email = _normalize_email(data.get("email", ""))
    username = _normalize_username(data.get("username", ""))
    nickname_raw = data.get("nickname")
    nickname = (
        _normalize_username(nickname_raw) if isinstance(nickname_raw, str) else nickname_raw
    )
    password = data.get("password", "")

    if not email or not username:
        return json_error("email and username are required", "VALIDATION_ERROR", 400)
    if not isinstance(password, str) or not password.strip():
        return json_error("password is required", "VALIDATION_ERROR", 400)

    pw_hash = generate_password_hash(password.strip(), method="pbkdf2:sha256")

    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO "User" (email, username, nickname, password_hash)
                    VALUES (%s, %s, %s, %s)
                    RETURNING uid, username
                    """,
                    (email, username, nickname if nickname else None, pw_hash),
                )
                uid, uname = cur.fetchone()
    except IntegrityError:
        return json_error("Email or username already taken", "DUPLICATE_USER", 409)

    csrf_token = establish_authenticated_session(int(uid))
    return jsonify({"uid": int(uid), "username": uname, "csrf_token": csrf_token}), 201


@bp.post("/login")
def login():
    err_db = _require_db()
    if err_db:
        return err_db

    data, err = _require_json_dict()
    if err:
        return err

    ident_raw = data.get("username_or_email", "")
    password = data.get("password", "")
    ident = ident_raw.strip() if isinstance(ident_raw, str) else ""

    if not ident:
        return json_error("username_or_email is required", "VALIDATION_ERROR", 400)
    if not isinstance(password, str) or not password.strip():
        return json_error("password is required", "VALIDATION_ERROR", 400)

    ident_email = ident.lower()

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT uid, username, password_hash
                FROM "User"
                WHERE username = %s OR email = %s
                LIMIT 1
                """,
                (ident, ident_email),
            )
            row = cur.fetchone()

    if row is None or not check_password_hash(row[2], password.strip()):
        return json_error("Invalid credentials", "INVALID_CREDENTIALS", 401)

    uid_int = int(row[0])
    csrf_token = establish_authenticated_session(uid_int)
    return jsonify({"uid": uid_int, "username": row[1], "csrf_token": csrf_token}), 200


@bp.post("/logout")
@login_required
def logout():
    session.clear()
    return jsonify({"ok": True}), 200


@bp.get("/me")
@login_required
def me():
    err_db = _require_db()
    if err_db:
        return err_db

    uid = int(session["uid"])
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT uid, username, nickname, email
                FROM "User"
                WHERE uid = %s
                """,
                (uid,),
            )
            row = cur.fetchone()

    if row is None:
        session.clear()
        return json_error("User no longer exists", "USER_NOT_FOUND", 401)

    csrf_token = ensure_csrf_token()
    uid_r, username, nickname, email = row
    return jsonify(
        {
            "uid": int(uid_r),
            "username": username,
            "nickname": nickname,
            "email": email,
            "csrf_token": csrf_token,
        }
    ), 200
