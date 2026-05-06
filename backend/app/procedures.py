"""Thin wrappers around PostgreSQL routines (e.g. sp_*)."""

from __future__ import annotations

import psycopg2

from app.db import connection


class WorkspaceProcedureError(Exception):
    """Raised when sp_create_workspace rejects input or cannot complete."""

    def __init__(self, message: str):
        self.message = message
        super().__init__(message)


def create_workspace(caller_uid: int, wsname: str, description: str | None) -> int:
    """Run sp_create_workspace; return new wsid."""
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
