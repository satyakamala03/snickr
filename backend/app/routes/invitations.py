"""Invitation inbox (workspace + channel pending) and invite responses."""

from __future__ import annotations

from datetime import datetime

from flask import Blueprint, jsonify, request, session

from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error
from app.procedures import (
    ChannelProcedureError,
    WorkspaceProcedureError,
    respond_channel_invite as sp_respond_channel_invite,
    respond_workspace_invite as sp_respond_workspace_invite,
)

bp = Blueprint("invitations", __name__, url_prefix="/api")


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _uid() -> int:
    return int(session["uid"])


def _parse_sent_time(raw) -> datetime | None:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw
    if not isinstance(raw, str) or not raw.strip():
        return None
    s = raw.strip().replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(s)
    except ValueError:
        return None


@bp.get("/invitations")
@login_required
def list_invitations():
    err = _require_db()
    if err:
        return err
    uid = _uid()
    include = (request.args.get("include") or "pending").strip().lower()
    if include not in ("pending", "all"):
        return json_error('include must be "pending" or "all"', "VALIDATION_ERROR", 400)

    pending_only = include == "pending"
    ws_status_sql = "AND wa.status = 'pending'" if pending_only else ""
    ch_status_sql = "AND ca.status = 'pending'" if pending_only else ""

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT
                    wa.wsid,
                    w.wsname,
                    iu.username,
                    wa.sent_time,
                    wa.status,
                    wa.update_time
                FROM WorkspaceAccess wa
                JOIN Workspace w ON w.wsid = wa.wsid
                JOIN "User" iu ON iu.uid = wa.inviter_uid
                JOIN "User" me ON me.uid = %s
                WHERE lower(trim(wa.invitee_email)) = lower(trim(me.email))
                  {ws_status_sql}
                ORDER BY wa.sent_time DESC
                """,
                (uid,),
            )
            w_rows = cur.fetchall()

            cur.execute(
                f"""
                SELECT
                    ca.wsid,
                    w.wsname,
                    ca.cname,
                    iu.username,
                    ca.sent_time,
                    ca.status,
                    ca.update_time
                FROM ChannelAccess ca
                JOIN Channel ch
                    ON ch.cname = ca.cname AND ch.wsid = ca.wsid
                JOIN Workspace w ON w.wsid = ca.wsid
                JOIN "User" iu ON iu.uid = ca.inviter_id
                WHERE ca.invitee_id = %s
                  AND ch.type <> 'direct'
                  {ch_status_sql}
                ORDER BY ca.sent_time DESC
                """,
                (uid,),
            )
            rows = cur.fetchall()

    workspace = [
        {
            "wsid": int(r[0]),
            "wsname": r[1],
            "inviter_username": r[2],
            "sent_time": r[3].isoformat() if r[3] else None,
            "status": r[4],
            "update_time": r[5].isoformat() if r[5] else None,
        }
        for r in w_rows
    ]

    channel = [
        {
            "wsid": int(r[0]),
            "wsname": r[1],
            "cname": r[2],
            "inviter_username": r[3],
            "sent_time": r[4].isoformat() if r[4] else None,
            "status": r[5],
            "update_time": r[6].isoformat() if r[6] else None,
        }
        for r in rows
    ]
    return jsonify({"workspace": workspace, "channel": channel}), 200


@bp.post("/invitations/channel")
@login_required
def respond_channel_invitation():
    err = _require_db()
    if err:
        return err
    uid = _uid()

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    wsid_raw = data.get("wsid")
    cname_raw = data.get("cname")
    action_raw = data.get("action")
    st_raw = data.get("sent_time")

    if not isinstance(wsid_raw, int) or isinstance(wsid_raw, bool):
        return json_error("wsid is required and must be an integer", "VALIDATION_ERROR", 400)
    if not isinstance(cname_raw, str) or not cname_raw.strip():
        return json_error("cname is required", "VALIDATION_ERROR", 400)
    if action_raw not in ("accept", "reject"):
        return json_error('action must be "accept" or "reject"', "VALIDATION_ERROR", 400)

    sent_time = _parse_sent_time(st_raw)
    if sent_time is None:
        return json_error("sent_time is required (ISO-8601 timestamp)", "VALIDATION_ERROR", 400)

    try:
        sp_respond_channel_invite(uid, int(wsid_raw), cname_raw.strip(), sent_time, str(action_raw))
    except ChannelProcedureError as e:
        return json_error(e.message, "INVITATION_FAILED", 400)

    return jsonify({"ok": True}), 200


@bp.post("/invitations/workspace")
@login_required
def respond_workspace_invitation():
    err = _require_db()
    if err:
        return err
    uid = _uid()

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    wsid_raw = data.get("wsid")
    action_raw = data.get("action")
    st_raw = data.get("sent_time")

    if not isinstance(wsid_raw, int) or isinstance(wsid_raw, bool):
        return json_error("wsid is required and must be an integer", "VALIDATION_ERROR", 400)
    if action_raw not in ("accept", "reject"):
        return json_error('action must be "accept" or "reject"', "VALIDATION_ERROR", 400)

    sent_time = _parse_sent_time(st_raw)
    if sent_time is None:
        return json_error("sent_time is required (ISO-8601 timestamp)", "VALIDATION_ERROR", 400)

    try:
        sp_respond_workspace_invite(uid, int(wsid_raw), sent_time, str(action_raw))
    except WorkspaceProcedureError as e:
        return json_error(e.message, "INVITATION_FAILED", 400)

    return jsonify({"ok": True}), 200
