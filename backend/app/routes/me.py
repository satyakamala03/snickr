"""Profile updates (PATCH /api/me)."""

from __future__ import annotations

from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error

bp = Blueprint("me", __name__, url_prefix="/api")

NICKNAME_MAX_LEN = 100


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _require_json_dict():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, json_error("Expected JSON object body", "BAD_REQUEST", 400)
    return data, None


@bp.patch("/me")
@login_required
def patch_me():
    data, err = _require_json_dict()
    if err:
        return err

    has_nickname = "nickname" in data
    has_password = "password" in data

    if not has_nickname and not has_password:
        return json_error(
            "At least one of nickname or password is required",
            "VALIDATION_ERROR",
            400,
        )

    nickname_val = None
    update_nickname = False
    if has_nickname:
        raw = data["nickname"]
        if raw is None:
            nickname_val = None
            update_nickname = True
        elif isinstance(raw, str):
            stripped = raw.strip()
            if len(stripped) > NICKNAME_MAX_LEN:
                return json_error(
                    f"nickname must be at most {NICKNAME_MAX_LEN} characters",
                    "VALIDATION_ERROR",
                    400,
                )
            nickname_val = stripped if stripped else None
            update_nickname = True
        else:
            return json_error("nickname must be a string or null", "VALIDATION_ERROR", 400)

    new_password_plain = None
    if has_password:
        pw = data["password"]
        if not isinstance(pw, str) or not pw.strip():
            return json_error("password must be a non-empty string", "VALIDATION_ERROR", 400)
        cur_pw = data.get("current_password")
        if not isinstance(cur_pw, str) or not cur_pw.strip():
            return json_error(
                "current_password is required when changing password",
                "VALIDATION_ERROR",
                400,
            )
        new_password_plain = pw.strip()

    err_db = _require_db()
    if err_db:
        return err_db

    uid = int(session["uid"])

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                'SELECT password_hash FROM "User" WHERE uid = %s',
                (uid,),
            )
            row = cur.fetchone()

    if row is None:
        session.clear()
        return json_error("User no longer exists", "USER_NOT_FOUND", 401)

    stored_hash = row[0]

    if has_password and not check_password_hash(stored_hash, data["current_password"].strip()):
        return json_error("Invalid credentials", "INVALID_CREDENTIALS", 401)

    sets = []
    params = []

    if update_nickname:
        sets.append("nickname = %s")
        params.append(nickname_val)

    if has_password:
        sets.append("password_hash = %s")
        params.append(generate_password_hash(new_password_plain, method="pbkdf2:sha256"))

    sql = f'UPDATE "User" SET {", ".join(sets)} WHERE uid = %s'
    params.append(uid)

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, tuple(params))
            if cur.rowcount != 1:
                session.clear()
                return json_error("User no longer exists", "USER_NOT_FOUND", 401)

    return jsonify({"ok": True}), 200
