"""PostgreSQL connection pool (psycopg2)."""

from __future__ import annotations

from contextlib import contextmanager
from typing import TYPE_CHECKING

from psycopg2 import pool

if TYPE_CHECKING:
    from flask import Flask

_pool: pool.SimpleConnectionPool | None = None


def init_app(app: Flask) -> None:
    """Create a small pool if `DATABASE_URL` is set; otherwise DB calls stay disabled."""
    global _pool
    dsn = app.config.get("DATABASE_URL")
    if dsn:
        _pool = pool.SimpleConnectionPool(
            minconn=1,
            maxconn=10,
            dsn=dsn,
        )
        app.logger.info("Database pool initialized.")
    else:
        _pool = None
        app.logger.warning("DATABASE_URL not set; health check will report db as unavailable.")


def get_pool() -> pool.SimpleConnectionPool | None:
    return _pool


@contextmanager
def connection():
    """Yield a pooled connection with commit/rollback on success/failure."""
    p = get_pool()
    if p is None:
        raise RuntimeError("DATABASE_URL is not configured.")
    conn = p.getconn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        p.putconn(conn)


def ping_db() -> bool:
    """Return True if `SELECT 1` succeeds on a pooled connection."""
    p = get_pool()
    if p is None:
        return False
    conn = p.getconn()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        return False
    finally:
        p.putconn(conn)
