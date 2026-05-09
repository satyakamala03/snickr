"""Channel routes: list and create (public, private, direct)."""

from __future__ import annotations

from flask import Blueprint, jsonify, request, session

from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error
from app.procedures import (
    ChannelProcedureError,
    create_direct_channel as sp_create_direct_channel,
    create_private_channel as sp_create_private_channel,
    create_public_channel as sp_create_public_channel,
    invite_to_channel as sp_invite_to_channel,
    list_channel_members as sp_list_channel_members,
)

bp = Blueprint("channels", __name__, url_prefix="/api/workspaces")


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


@bp.get("/<int:wsid>/channels")
@login_required
def list_channels(wsid: int):
    err = _require_db()
    if err:
        return err
    uid = _uid()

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
            if cur.fetchone() is None:
                return json_error("Workspace not found", "NOT_FOUND", 404)

            cur.execute(
                """
                SELECT ch.cname, ch.type
                FROM Channel ch
                WHERE ch.wsid = %s
                  AND (
                    ch.type = 'public'
                    OR EXISTS (
                        SELECT 1 FROM ChannelAccess ca
                        WHERE ca.cname = ch.cname
                          AND ca.wsid = ch.wsid
                          AND ca.invitee_id = %s
                          AND ca.status = 'accepted'
                    )
                  )
                ORDER BY lower(trim(ch.cname)) ASC, ch.cname ASC
                """,
                (wsid, uid),
            )
            rows = cur.fetchall()

    out = [{"cname": r[0], "type": r[1]} for r in rows]
    return jsonify(out), 200


@bp.get("/<int:wsid>/channels/<string:cname>/members")
@login_required
def channel_members(wsid: int, cname: str):
    err = _require_db()
    if err:
        return err
    uid = _uid()

    if not _verify_workspace_access(uid, wsid):
        return json_error("Workspace not found", "NOT_FOUND", 404)

    try:
        rows = sp_list_channel_members(uid, wsid, cname)
    except ChannelProcedureError:
        return json_error("Channel not found", "NOT_FOUND", 404)

    out = [
        {
            "uid": int(r[0]),
            "username": r[1],
            "nickname": r[2],
            "is_owner": bool(r[3]),
        }
        for r in rows
    ]
    return jsonify(out), 200


@bp.post("/<int:wsid>/channels/<string:cname>/invitations")
@login_required
def invite_channel_member(wsid: int, cname: str):
    err = _require_db()
    if err:
        return err
    uid = _uid()

    if not _verify_workspace_access(uid, wsid):
        return json_error("Workspace not found", "NOT_FOUND", 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    invitee_raw = data.get("invitee_uid")
    if not isinstance(invitee_raw, int) or isinstance(invitee_raw, bool):
        return json_error("invitee_uid is required and must be an integer", "VALIDATION_ERROR", 400)

    try:
        sp_invite_to_channel(uid, wsid, cname, int(invitee_raw))
    except ChannelProcedureError as e:
        return json_error(e.message, "CHANNEL_INVITE_FAILED", 400)

    return jsonify({"ok": True}), 200


def _parse_member_uids(raw) -> tuple[list[int] | None, bool]:
    """Returns (uids, invalid_flag)."""
    if raw is None:
        return [], False
    if not isinstance(raw, list):
        return None, True
    out: list[int] = []
    for x in raw:
        if isinstance(x, bool) or not isinstance(x, int):
            return None, True
        out.append(int(x))
    return out, False


@bp.post("/<int:wsid>/channels")
@login_required
def create_channel(wsid: int):
    err = _require_db()
    if err:
        return err
    uid = _uid()

    if not _verify_workspace_access(uid, wsid):
        return json_error("Workspace not found", "NOT_FOUND", 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    ctype = data.get("type")
    if ctype not in ("public", "private", "direct"):
        return json_error("type must be public, private, or direct", "VALIDATION_ERROR", 400)

    try:
        if ctype == "public":
            cname_raw = data.get("cname", "")
            if not isinstance(cname_raw, str) or not cname_raw.strip():
                return json_error("cname is required for public channels", "VALIDATION_ERROR", 400)
            sp_create_public_channel(uid, wsid, cname_raw.strip())
            canon = _canonical_cname_after_insert(uid, wsid, cname_raw.strip())
            return jsonify({"cname": canon, "type": "public"}), 201

        if ctype == "private":
            cname_raw = data.get("cname", "")
            if not isinstance(cname_raw, str) or not cname_raw.strip():
                return json_error("cname is required for private channels", "VALIDATION_ERROR", 400)
            members, bad = _parse_member_uids(data.get("members"))
            if bad or members is None:
                return json_error("members must be an array of user ids", "VALIDATION_ERROR", 400)
            sp_create_private_channel(uid, wsid, cname_raw.strip(), members)
            canon = _canonical_cname_after_insert(uid, wsid, cname_raw.strip())
            return jsonify({"cname": canon, "type": "private"}), 201

        # direct
        other_raw = data.get("other_uid")
        if not isinstance(other_raw, int) or isinstance(other_raw, bool):
            return json_error("other_uid is required for direct channels", "VALIDATION_ERROR", 400)
        opt_name = data.get("cname")
        opt_str = None
        if isinstance(opt_name, str) and opt_name.strip():
            opt_str = opt_name.strip()
        final_cname = sp_create_direct_channel(uid, wsid, int(other_raw), opt_str)
        return jsonify({"cname": final_cname, "type": "direct"}), 201

    except ChannelProcedureError as e:
        return json_error(e.message, "CHANNEL_CREATE_FAILED", 400)


def _canonical_cname_after_insert(uid: int, wsid: int, normalized_input: str) -> str:
    """Return stored cname (matches DB casing after SP trim). Case-insensitive match."""
    key = normalized_input.strip()
    if not key:
        return key
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT cname FROM Channel
                WHERE wsid = %s AND lower(trim(cname)) = lower(trim(%s))
                LIMIT 1
                """,
                (wsid, key),
            )
            row = cur.fetchone()
    return str(row[0]) if row else key

