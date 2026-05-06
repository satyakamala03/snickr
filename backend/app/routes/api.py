"""Core `/api` routes: health check and API documentation (OpenAPI + Swagger UI)."""

from pathlib import Path

from flask import Blueprint, Response, current_app, jsonify, send_file

bp = Blueprint("api", __name__, url_prefix="/api")


@bp.get("/health")
def health():
    """Liveness and optional DB connectivity (no auth)."""
    from app.db import ping_db

    ok_db = ping_db()
    return jsonify(
        {
            "ok": True,
            "db": ok_db,
        }
    )


def _openapi_path() -> Path:
    # backend/openapi.yaml (parent of package `app` is backend/)
    return Path(current_app.root_path).resolve().parent / "openapi.yaml"


@bp.get("/openapi.yaml")
def openapi_yaml():
    """Machine-readable contract; Swagger UI loads this URL."""
    path = _openapi_path()
    if not path.is_file():
        return jsonify({"error": "OpenAPI file missing", "code": "OPENAPI_MISSING"}), 500
    return send_file(path, mimetype="application/yaml")


@bp.get("/docs")
def swagger_docs():
    """Human-readable API explorer for the frontend team."""
    html = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>snickr API docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>body { margin: 0; } #swagger-ui { max-width: 960px; margin: 0 auto; }</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: "/api/openapi.yaml",
      dom_id: "#swagger-ui",
      presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
      layout: "BaseLayout",
    });
  </script>
</body>
</html>"""
    return Response(html, mimetype="text/html")
