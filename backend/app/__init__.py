"""Flask application factory."""

from pathlib import Path

from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS

from app.config import get_config_class
from app.db import init_app as init_db_pool
from app.json_errors import register_error_handlers
from app.routes.api import bp as api_bp


def create_app() -> Flask:
    """Application factory — register blueprints and extensions here."""
    backend_dir = Path(__file__).resolve().parent.parent
    load_dotenv(backend_dir / ".env")

    app = Flask(__name__, instance_relative_config=False)
    config_cls = get_config_class()
    app.config.from_object(config_cls)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    init_db_pool(app)
    register_error_handlers(app)

    app.register_blueprint(api_bp)

    return app
