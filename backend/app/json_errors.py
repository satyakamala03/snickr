"""JSON error responses matching `feature_doc.md` §5.2 (`error` + `code`)."""

from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException


def json_error(message: str, code: str, status: int):
    """Return a `(body, status)` tuple for consistent API errors."""
    return jsonify({"error": message, "code": code}), status


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(HTTPException)
    def handle_http_exception(exc: HTTPException):
        code = getattr(exc, "code", None) or 500
        err_code = exc.name.upper().replace(" ", "_") if exc.name else "HTTP_ERROR"
        if code == 404:
            err_code = "NOT_FOUND"
        elif code == 405:
            err_code = "METHOD_NOT_ALLOWED"
        msg = exc.description or str(exc)
        return jsonify({"error": msg, "code": err_code}), code

    @app.errorhandler(Exception)
    def handle_unexpected(exc: Exception):  # pragma: no cover - safety net
        if app.debug:
            return jsonify(
                {"error": str(exc), "code": "INTERNAL_ERROR"},
            ), 500
        return jsonify(
            {"error": "Internal server error", "code": "INTERNAL_ERROR"},
        ), 500
