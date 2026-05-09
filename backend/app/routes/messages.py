"""Channel messages: paginated GET and POST (sp_post_message)."""

from __future__ import annotations

from flask import Blueprint, jsonify, request, session

from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error
from app.procedures import ChannelProcedureError, post_message as sp_post_message

bp = Blueprint("messages", __name__, url_prefix="/api/workspaces")

DEFAULT_MSG_LIMIT = 50
MAX_MSG_LIMIT = 100


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _uid() -> int:
    return int(session["uid"])


def _accepted_workspace_clause():
    return """
        JOIN WorkspaceAccess wa ON wa.wsid = w.wsid AND wa.status = 'accepted'
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        AND u.uid = %s
    """


def _verify_workspace_access(uid: int, wsid: int) -> bool:
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT 1 FROM Workspace w
                {_accepted_workspace_clause()}
                WHERE w.wsid = %s
                LIMIT 1
                """,
                (uid, wsid),
            )
            return cur.fetchone() is not None


def _resolve_visible_channel(uid: int, wsid: int, cname: str) -> str | None:
    """Canonical cname if channel exists and caller may read messages (same visibility as GET channels)."""
    key = str(cname).strip()
    if not key:
        return None
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT ch.cname, ch.type
                FROM Channel ch
                WHERE ch.wsid = %s
                  AND lower(trim(ch.cname)) = lower(trim(%s))
                LIMIT 1
                """,
                (wsid, key[:100] if len(key) > 100 else key),
            )
            row = cur.fetchone()
            if row is None:
                return None
            canon, ch_type = row[0], row[1]
            if ch_type == "public":
                return str(canon)
            cur.execute(
                """
                SELECT 1 FROM ChannelAccess ca
                WHERE ca.cname = %s
                  AND ca.wsid = %s
                  AND ca.invitee_id = %s
                  AND ca.status = 'accepted'
                LIMIT 1
                """,
                (canon, wsid, uid),
            )
            if cur.fetchone() is not None:
                return str(canon)
    return None


def _parse_limit(raw) -> tuple[int | None, bool]:
    """Returns (limit, invalid)."""
    if raw is None or raw == "":
        return DEFAULT_MSG_LIMIT, False
    try:
        n = int(raw)
    except (TypeError, ValueError):
        return None, True
    if n < 1 or n > MAX_MSG_LIMIT:
        return None, True
    return n, False


def _parse_before_mid(raw) -> tuple[int | None, bool]:
    """Returns (before_mid or None if omitted, invalid)."""
    if raw is None or raw == "":
        return None, False
    try:
        n = int(raw)
    except (TypeError, ValueError):
        return None, True
    if n < 1:
        return None, True
    return n, False


@bp.get("/<int:wsid>/channels/<string:cname>/messages")
@login_required
def list_messages(wsid: int, cname: str):
    lim, bad_lim = _parse_limit(request.args.get("limit"))
    if bad_lim or lim is None:
        return json_error(
            f"limit must be between 1 and {MAX_MSG_LIMIT}",
            "VALIDATION_ERROR",
            400,
        )
    before_mid, bad_bm = _parse_before_mid(request.args.get("before_mid"))
    if bad_bm:
        return json_error("before_mid must be a positive integer", "VALIDATION_ERROR", 400)

    err = _require_db()
    if err:
        return err
    uid = _uid()

    if not _verify_workspace_access(uid, wsid):
        return json_error("Workspace not found", "NOT_FOUND", 404)

    canon = _resolve_visible_channel(uid, wsid, cname)
    if canon is None:
        return json_error("Channel not found", "NOT_FOUND", 404)

    sql = """
                SELECT m.mid, m.uid, u.username, m.content, m.sent_time
                FROM Message m
                JOIN "User" u ON u.uid = m.uid
                WHERE m.wsid = %s
                  AND m.cname = %s
                  AND (
                    EXISTS (
                        SELECT 1 FROM Channel ch
                        WHERE ch.wsid = m.wsid
                          AND ch.cname = m.cname
                          AND ch.type = 'public'
                    )
                    OR EXISTS (
                        SELECT 1 FROM ChannelAccess ca
                        WHERE ca.cname = m.cname
                          AND ca.wsid = m.wsid
                          AND ca.invitee_id = %s
                          AND ca.status = 'accepted'
                    )
                  )
                """
    params: list = [wsid, canon, uid]
    if before_mid is not None:
        sql += " AND m.mid < %s"
        params.append(before_mid)
    sql += " ORDER BY m.mid DESC LIMIT %s"
    params.append(lim)

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, tuple(params))
            rows = cur.fetchall()

    out = [
        {
            "mid": int(r[0]),
            "uid": int(r[1]),
            "username": r[2],
            "content": r[3],
            "sent_time": r[4].isoformat() if r[4] else None,
        }
        for r in rows
    ]
    return jsonify(out), 200


@bp.post("/<int:wsid>/channels/<string:cname>/messages")
@login_required
def create_message(wsid: int, cname: str):
    err = _require_db()
    if err:
        return err
    uid = _uid()

    if not _verify_workspace_access(uid, wsid):
        return json_error("Workspace not found", "NOT_FOUND", 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    raw = data.get("content")
    if not isinstance(raw, str):
        return json_error("content is required and must be a string", "VALIDATION_ERROR", 400)
    content = raw.strip()
    if not content:
        return json_error("content cannot be empty", "VALIDATION_ERROR", 400)

    try:
        mid, sent_time = sp_post_message(uid, wsid, cname, content)
    except ChannelProcedureError as e:
        ml = (e.message or "").lower()
        if "not an accepted channel member" in ml:
            return json_error(e.message, "FORBIDDEN", 403)
        return json_error(e.message, "MESSAGE_POST_FAILED", 400)

    return (
        jsonify(
            {
                "mid": mid,
                "sent_time": sent_time.isoformat() if sent_time else None,
            }
        ),
        201,
    )
