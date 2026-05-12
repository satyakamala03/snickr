"""Thin wrappers around PostgreSQL routines (e.g. sp_*)."""

from __future__ import annotations

from datetime import datetime

import psycopg2

from app.db import connection


class WorkspaceProcedureError(Exception):
    """Raised when workspace-related SPs reject input or cannot complete."""

    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


class ChannelProcedureError(Exception):
    """Raised when channel SPs reject input or cannot complete (create / list members)."""

    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


def _raise_workspace_invite(exc: psycopg2.Error) -> None:
    msg = exc.diag.message_primary if exc.diag else str(exc)
    code = getattr(exc, "pgcode", None)
    ml = (msg or "").lower()
    if code == "P0001" or (
        "invitee email is required" in ml
        or "caller not found" in ml
        or "not a workspace admin" in ml
        or "cannot invite yourself" in ml
        or "user is already a workspace member" in ml
        or "invalid action" in ml
        or "workspace invitation not found or already handled" in ml
    ):
        raise WorkspaceProcedureError(msg or "invalid workspace invite request") from exc


def _raise_admin_promote(exc: psycopg2.Error) -> None:
    msg = exc.diag.message_primary if exc.diag else str(exc)
    code = getattr(exc, "pgcode", None)
    ml = (msg or "").lower()
    if code == "P0001" or (
        "caller not found" in ml
        or "not a workspace admin" in ml
        or "target is not an accepted workspace member" in ml
        or "target uid is required" in ml
    ):
        raise WorkspaceProcedureError(msg or "invalid admin promote request") from exc


def _raise_remove_workspace_member(exc: psycopg2.Error) -> None:
    msg = exc.diag.message_primary if exc.diag else str(exc)
    code = getattr(exc, "pgcode", None)
    ml = (msg or "").lower()
    if code == "P0001" or (
        "caller not found" in ml
        or "not a workspace admin" in ml
        or "cannot remove yourself" in ml
        or "cannot remove a workspace admin" in ml
        or "target is not an accepted workspace member" in ml
    ):
        raise WorkspaceProcedureError(msg or "invalid remove workspace member request") from exc


def create_workspace(caller_uid: int, wsname: str, description: str | None) -> int:
    """Run sp_create_workspace (Workspace + membership + admin + default ``general`` channel); return new wsid."""
    desc = None if description is None or not str(description).strip() else str(description).strip()
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_create_workspace(%s, %s, %s)",
                    (caller_uid, wsname.strip(), desc),
                )
                row = cur.fetchone()
                if not row:
                    raise WorkspaceProcedureError("workspace creation failed")
                return int(row[0])
    except WorkspaceProcedureError:
        raise
    except psycopg2.Error as e:
        msg = e.diag.message_primary if e.diag else str(e)
        code = getattr(e, "pgcode", None)
        if code == "P0001" or "workspace name" in (msg or "").lower() or "caller not found" in (
            msg or ""
        ).lower():
            raise WorkspaceProcedureError(msg or "invalid workspace request") from e
        raise


def invite_to_workspace(caller_uid: int, wsid: int, invitee_email: str) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_invite_to_workspace(%s::INT, %s::INT, %s::TEXT)",
                    (caller_uid, wsid, invitee_email),
                )
    except WorkspaceProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_workspace_invite(e)
        raise


def respond_workspace_invite(
    caller_uid: int, wsid: int, sent_time: datetime, action: str
) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_respond_workspace_invite(%s::INT, %s::INT, %s::TIMESTAMP, %s::TEXT)",
                    (caller_uid, wsid, sent_time, action),
                )
    except WorkspaceProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_workspace_invite(e)
        raise


def promote_admin(caller_uid: int, wsid: int, target_uid: int) -> None:
    """Run sp_promote_admin (INSERT Admins; ON CONFLICT DO NOTHING)."""
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_promote_admin(%s::INT, %s::INT, %s::INT)",
                    (caller_uid, wsid, target_uid),
                )
    except WorkspaceProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_admin_promote(e)
        raise


def remove_workspace_member(caller_uid: int, wsid: int, target_uid: int) -> None:
    """Run sp_remove_workspace_member (soft-remove workspace + channel access)."""
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_remove_workspace_member(%s::INT, %s::INT, %s::INT)",
                    (caller_uid, wsid, target_uid),
                )
    except WorkspaceProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_remove_workspace_member(e)
        raise


def _raise_channel_or_conflict(exc: psycopg2.Error) -> None:
    msg = exc.diag.message_primary if exc.diag else str(exc)
    code = getattr(exc, "pgcode", None)
    ml = (msg or "").lower()
    if code == "23505" or "unique" in ml:
        raise ChannelProcedureError("channel name already exists") from exc
    if code == "P0001" or (
        "not an accepted workspace member" in ml
        or "member is not an accepted workspace member" in ml
        or "other user is not an accepted workspace member" in ml
        or "channel name already exists" in ml
        or "channel name is required" in ml
        or "invalid other user" in ml
        or "channel not found" in ml
        or "not allowed to view channel members" in ml
        or "not an accepted channel member" in ml
        or "direct channel inactive until both participants have channel access" in ml
        or "direct channel inactive until all participants are workspace members" in ml
        or "only a workspace admin or the channel creator can invite to this private channel" in ml
        or "cannot invite to a direct channel" in ml
        or "invalid invitee" in ml
        or "invitee is not an accepted workspace member" in ml
        or "user is already a member of this channel" in ml
        or "duplicate pending channel invite" in ml
        or "invalid action" in ml
        or "channel invitation not found or already handled" in ml
        or "message content cannot be empty" in ml
        or "only public channels can be joined this way" in ml
    ):
        raise ChannelProcedureError(msg or "invalid channel request") from exc


def create_public_channel(caller_uid: int, wsid: int, cname: str) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_create_public_channel(%s::INT, %s::INT, %s::TEXT)",
                    (caller_uid, wsid, cname),
                )
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def create_private_channel(caller_uid: int, wsid: int, cname: str, member_uids: list[int]) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_create_private_channel(%s::INT, %s::INT, %s::TEXT, %s::INT[])",
                    (caller_uid, wsid, cname, member_uids),
                )
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def invite_to_channel(caller_uid: int, wsid: int, cname: str, invitee_uid: int) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_invite_to_channel(%s::INT, %s::INT, %s::TEXT, %s::INT)",
                    (caller_uid, wsid, cname, invitee_uid),
                )
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def join_public_channel(caller_uid: int, wsid: int, cname: str) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_join_public_channel(%s::INT, %s::INT, %s::TEXT)",
                    (caller_uid, wsid, cname),
                )
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def respond_channel_invite(
    caller_uid: int, wsid: int, cname: str, sent_time: datetime, action: str
) -> None:
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_respond_channel_invite(%s::INT, %s::INT, %s::TEXT, %s::TIMESTAMP, %s::TEXT)",
                    (caller_uid, wsid, cname, sent_time, action),
                )
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def list_channel_members(caller_uid: int, wsid: int, cname: str) -> list[tuple]:
    """Run sp_list_channel_members; return rows (uid, username, nickname, is_owner)."""
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT * FROM sp_list_channel_members(%s::INT, %s::INT, %s::TEXT)",
                    (caller_uid, wsid, cname),
                )
                return cur.fetchall()
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def post_message(caller_uid: int, wsid: int, cname: str, content: str) -> tuple[int, datetime]:
    """Run sp_post_message; return (mid, sent_time)."""
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT * FROM sp_post_message(%s::INT, %s::INT, %s::TEXT, %s::TEXT)",
                    (caller_uid, wsid, cname, content),
                )
                row = cur.fetchone()
                if not row or row[0] is None:
                    raise ChannelProcedureError("message post failed")
                mid = int(row[0])
                sent = row[1]
                if not isinstance(sent, datetime):
                    raise ChannelProcedureError("message post failed")
                return mid, sent
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise


def create_direct_channel(caller_uid: int, wsid: int, other_uid: int, cname: str | None) -> str:
    cname_arg = None if cname is None or not str(cname).strip() else str(cname).strip()
    try:
        with connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT sp_create_direct_channel(%s::INT, %s::INT, %s::INT, %s::TEXT)",
                    (caller_uid, wsid, other_uid, cname_arg),
                )
                row = cur.fetchone()
                if not row or row[0] is None:
                    raise ChannelProcedureError("direct channel creation failed")
                return str(row[0])
    except ChannelProcedureError:
        raise
    except psycopg2.Error as e:
        _raise_channel_or_conflict(e)
        raise
