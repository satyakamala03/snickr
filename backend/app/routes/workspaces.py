"""Workspace routes: list, create, detail, members."""

from __future__ import annotations

from datetime import datetime

from flask import Blueprint, jsonify, request, session

from app.access import accepted_workspace_join_sql
from app.auth import login_required
from app.db import connection, get_pool
from app.json_errors import json_error
from app.procedures import (
    WorkspaceProcedureError,
    create_workspace as sp_create_workspace,
    invite_to_workspace as sp_invite_to_workspace,
    promote_admin as sp_promote_admin,
    remove_workspace_member as sp_remove_workspace_member,
)

bp = Blueprint("workspaces", __name__, url_prefix="/api/workspaces")


def _require_db():
    if get_pool() is None:
        return json_error("Database is not configured", "SERVICE_UNAVAILABLE", 503)
    return None


def _uid() -> int:
    return int(session["uid"])


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.isoformat(timespec="seconds")


@bp.get("")
@login_required
def list_workspaces():
    err = _require_db()
    if err:
        return err
    uid = _uid()
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT w.wsid, w.wsname, w.description,
                    CASE WHEN a.admin_id IS NOT NULL THEN 'admin' ELSE 'member' END AS role,
                    COALESCE(wa.update_time, wa.sent_time) AS joined_at
                FROM Workspace w
                {accepted_workspace_join_sql()}
                LEFT JOIN Admins a ON a.admin_id = u.uid AND a.wsid = w.wsid
                ORDER BY w.wsname ASC
                """,
                (uid,),
            )
            rows = cur.fetchall()
    out = [
        {
            "wsid": int(r[0]),
            "wsname": r[1],
            "description": r[2],
            "role": r[3],
            "joined_at": _iso(r[4]),
        }
        for r in rows
    ]
    return jsonify(out), 200


@bp.post("")
@login_required
def create_workspace_route():
    err = _require_db()
    if err:
        return err

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    wsname = data.get("wsname", "")
    if not isinstance(wsname, str) or not wsname.strip():
        return json_error("wsname is required", "VALIDATION_ERROR", 400)

    desc_raw = data.get("description")
    description = (
        desc_raw.strip()
        if isinstance(desc_raw, str) and desc_raw.strip()
        else None
    )

    try:
        wsid = sp_create_workspace(_uid(), wsname, description)
    except WorkspaceProcedureError as e:
        return json_error(e.message, "WORKSPACE_CREATE_FAILED", 400)

    return jsonify({"wsid": wsid}), 201


@bp.post("/<int:wsid>/invitations")
@login_required
def invite_to_workspace_route(wsid: int):
    err = _require_db()
    if err:
        return err

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    email_raw = data.get("invitee_email")
    if not isinstance(email_raw, str) or not email_raw.strip():
        return json_error("invitee_email is required", "VALIDATION_ERROR", 400)

    try:
        sp_invite_to_workspace(_uid(), wsid, email_raw.strip())
    except WorkspaceProcedureError as e:
        return json_error(e.message, "WORKSPACE_INVITE_FAILED", 400)

    return jsonify({"ok": True}), 200


@bp.post("/<int:wsid>/admins")
@login_required
def promote_workspace_admin_route(wsid: int):
    err = _require_db()
    if err:
        return err

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return json_error("Expected JSON object body", "BAD_REQUEST", 400)

    target_uid = data.get("target_uid")
    if type(target_uid) is not int or target_uid <= 0:
        return json_error("target_uid is required as a positive integer", "VALIDATION_ERROR", 400)

    try:
        sp_promote_admin(_uid(), wsid, target_uid)
    except WorkspaceProcedureError as e:
        return json_error(e.message, "ADMIN_PROMOTE_FAILED", 400)

    return jsonify({"ok": True}), 200


@bp.delete("/<int:wsid>/members/<int:uid>")
@login_required
def remove_workspace_member_route(wsid: int, uid: int):
    err = _require_db()
    if err:
        return err

    try:
        sp_remove_workspace_member(_uid(), wsid, uid)
    except WorkspaceProcedureError as e:
        msg = e.message or ""
        ml = msg.lower()
        if "cannot remove yourself" in ml:
            return json_error(msg, "VALIDATION_ERROR", 400)
        if "not a workspace admin" in ml:
            return json_error(msg, "FORBIDDEN", 403)
        if "cannot remove a workspace admin" in ml:
            return json_error(msg, "FORBIDDEN", 403)
        if "target is not an accepted workspace member" in ml:
            return json_error(msg, "NOT_FOUND", 404)
        return json_error(msg, "WORKSPACE_REMOVE_FAILED", 400)

    return jsonify({"ok": True}), 200


@bp.get("/<int:wsid>")
@login_required
def workspace_detail(wsid: int):
    err = _require_db()
    if err:
        return err
    uid = _uid()
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT w.wsid, w.wsname, w.description,
                    CASE WHEN a.admin_id IS NOT NULL THEN 'admin' ELSE 'member' END AS role
                FROM Workspace w
                {accepted_workspace_join_sql()}
                LEFT JOIN Admins a ON a.admin_id = u.uid AND a.wsid = w.wsid
                WHERE w.wsid = %s
                """,
                (uid, wsid),
            )
            row = cur.fetchone()
    if row is None:
        return json_error("Workspace not found", "NOT_FOUND", 404)

    return (
        jsonify(
            {
                "wsid": int(row[0]),
                "wsname": row[1],
                "description": row[2],
                "role": row[3],
            }
        ),
        200,
    )


@bp.get("/<int:wsid>/members")
@login_required
def workspace_members(wsid: int):
    err = _require_db()
    if err:
        return err
    uid = _uid()

    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT 1
                FROM Workspace w
                {accepted_workspace_join_sql()}
                WHERE w.wsid = %s
                LIMIT 1
                """,
                (uid, wsid),
            )
            if cur.fetchone() is None:
                return json_error("Workspace not found", "NOT_FOUND", 404)

            cur.execute(
                """
                SELECT DISTINCT ON (u.uid)
                    u.uid, u.username, u.nickname,
                    EXISTS (
                        SELECT 1 FROM Admins ad
                        WHERE ad.admin_id = u.uid AND ad.wsid = %s
                    ) AS is_admin
                FROM WorkspaceAccess wa
                JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
                WHERE wa.wsid = %s AND wa.status = 'accepted'
                ORDER BY u.uid ASC, u.username ASC
                """,
                (wsid, wsid),
            )
            rows = cur.fetchall()

    out = [
        {
            "uid": int(r[0]),
            "username": r[1],
            "nickname": r[2],
            "is_admin": bool(r[3]),
        }
        for r in rows
    ]
    return jsonify(out), 200
