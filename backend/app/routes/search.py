"""Message search (GET /api/search/messages)."""

from __future__ import annotations

from flask import Blueprint, jsonify, request, session

from app.access import (
    MESSAGE_VISIBLE_TO_USER_SQL,
    accepted_workspace_join_sql,
    verify_workspace_access,
)
from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error
from app.routes.messages import DEFAULT_MSG_LIMIT, MAX_MSG_LIMIT, _parse_limit

bp = Blueprint("search", __name__, url_prefix="/api/search")


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _uid() -> int:
    return int(session["uid"])


def _escape_ilike_pattern(fragment: str) -> str:
    """Escape ``%``, ``_``, and ``\\`` for ILIKE … ESCAPE '\\'."""
    return fragment.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _parse_optional_wsid(raw) -> tuple[int | None, bool]:
    """``(wsid or None if omitted, invalid)``."""
    if raw is None or raw == "":
        return None, False
    try:
        n = int(raw)
    except (TypeError, ValueError):
        return None, True
    if n < 1:
        return None, True
    return n, False


@bp.get("/messages")
@login_required
def search_messages():
    raw_q = request.args.get("q")
    if raw_q is None:
        return json_error("q is required", "VALIDATION_ERROR", 400)
    if not isinstance(raw_q, str):
        return json_error("q must be a string", "VALIDATION_ERROR", 400)
    q = raw_q.strip()
    if not q:
        return json_error("q cannot be empty", "VALIDATION_ERROR", 400)

    lim, bad_lim = _parse_limit(request.args.get("limit"))
    if bad_lim or lim is None:
        return json_error(
            f"limit must be between 1 and {MAX_MSG_LIMIT}",
            "VALIDATION_ERROR",
            400,
        )

    wsid, bad_wsid = _parse_optional_wsid(request.args.get("wsid"))
    if bad_wsid:
        return json_error("wsid must be a positive integer", "VALIDATION_ERROR", 400)

    err = _require_db()
    if err:
        return err
    uid = _uid()

    join_sql = accepted_workspace_join_sql()
    vis_sql = MESSAGE_VISIBLE_TO_USER_SQL
    ilike_param = f"%{_escape_ilike_pattern(q)}%"

    if wsid is not None:
        if not verify_workspace_access(uid, wsid):
            return json_error("Workspace not found", "NOT_FOUND", 404)
        sql = f"""
                SELECT m.mid, m.wsid, m.cname, m.uid, u.username, m.content, m.sent_time
                FROM Message m
                JOIN "User" u ON u.uid = m.uid
                WHERE m.wsid = %s
                  AND m.content ILIKE %s ESCAPE '\\'
                {vis_sql}
                ORDER BY m.sent_time DESC, m.mid DESC
                LIMIT %s
                """
        params = (wsid, ilike_param, uid, lim)
    else:
        sql = f"""
                SELECT m.mid, m.wsid, m.cname, m.uid, u.username, m.content, m.sent_time
                FROM Message m
                JOIN "User" u ON u.uid = m.uid
                WHERE m.wsid IN (
                    SELECT w.wsid FROM Workspace w
                    {join_sql}
                )
                  AND m.content ILIKE %s ESCAPE '\\'
                {vis_sql}
                ORDER BY m.sent_time DESC, m.mid DESC
                LIMIT %s
                """
        params = (uid, ilike_param, uid, lim)

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = cur.fetchall()

    out = [
        {
            "mid": int(r[0]),
            "wsid": int(r[1]),
            "cname": r[2],
            "uid": int(r[3]),
            "username": r[4],
            "content": r[5],
            "sent_time": r[6].isoformat() if r[6] else None,
        }
        for r in rows
    ]
    return jsonify(out), 200
