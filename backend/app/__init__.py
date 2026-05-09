"""snickr Flask application package.

Heavy dependencies (Flask extensions, blueprints) load only when :func:`create_app`
runs — not on ``import app.db`` (see pytest ``conftest``).
"""

from __future__ import annotations

__all__ = ["create_app"]


def create_app():
    """Application factory; delegates to :mod:`app.factory`."""
    from app.factory import create_app as _create_app

    return _create_app()
