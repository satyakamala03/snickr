"""Serve the built Vite SPA from ``backend/static`` (production Docker image)."""

from __future__ import annotations

from pathlib import Path

from flask import Flask, abort, send_from_directory


def register_spa_routes(app: Flask, static_dir: Path) -> None:
    """Register catch-all routes after API blueprints so ``/api/*`` stays on Flask handlers."""

    root = static_dir.resolve()

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_spa(path: str):
        if path == "api" or path.startswith("api/"):
            abort(404)
        target = root / path
        if path and target.is_file():
            return send_from_directory(root, path)
        return send_from_directory(root, "index.html")
