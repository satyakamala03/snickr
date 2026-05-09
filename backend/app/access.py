"""Shared workspace membership checks and message visibility SQL (§13 / list_messages)."""

from __future__ import annotations

from app.db import connection


def accepted_workspace_join_sql() -> str:
    """JOIN clause after ``FROM Workspace w``; ``%s`` is caller ``uid``."""
    return """
        JOIN WorkspaceAccess wa ON wa.wsid = w.wsid AND wa.status = 'accepted'
        JOIN "User" u ON lower(trim(u.email)) = lower(trim(wa.invitee_email))
        AND u.uid = %s
    """


def verify_workspace_access(uid: int, wsid: int) -> bool:
    join_sql = accepted_workspace_join_sql()
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT 1 FROM Workspace w
                {join_sql}
                WHERE w.wsid = %s
                LIMIT 1
                """,
                (uid, wsid),
            )
            return cur.fetchone() is not None


# Message row alias must be ``m`` (correlated wsid/cname). One ``%s`` = caller uid for ChannelAccess.
MESSAGE_VISIBLE_TO_USER_SQL = """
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
