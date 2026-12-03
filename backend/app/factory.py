"""Flask application factory — imported only when ``create_app()`` runs."""

from pathlib import Path

from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS
from flask_session import Session

from app.auth import register_csrf_protection
from app.config import get_config
from app.db import init_app as init_db_pool
from app.json_errors import register_error_handlers
from app.session_store import db as session_db
from app.routes.api import bp as api_bp
from app.routes.auth import bp as auth_bp
from app.routes.channels import bp as channels_bp
from app.routes.invitations import bp as invitations_bp
from app.routes.me import bp as me_bp
from app.routes.messages import bp as messages_bp
from app.routes.search import bp as search_bp
from app.routes.workspaces import bp as workspaces_bp
from app.spa import register_spa_routes


def create_app() -> Flask:
    """Application factory — register blueprints and extensions here."""
    backend_dir = Path(__file__).resolve().parent.parent
    load_dotenv(backend_dir / ".env")

    app = Flask(__name__, instance_relative_config=False)
    app.config.from_mapping(get_config())

    if app.config["SESSION_BACKEND"] == "sqlalchemy":
        app.config["SESSION_TYPE"] = "sqlalchemy"
        session_db.init_app(app)
        app.config["SESSION_SQLALCHEMY"] = session_db
    else:
        app.config["SESSION_TYPE"] = "filesystem"
        configured = app.config.get("SESSION_FILE_DIR")
        session_dir = Path(configured) if configured else (backend_dir / "flask_session")
        session_dir.mkdir(parents=True, exist_ok=True)
        app.config["SESSION_FILE_DIR"] = str(session_dir.resolve())

    sess = Session()
    sess.init_app(app)

    CORS(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    init_db_pool(app)
    register_error_handlers(app)
    register_csrf_protection(app)

    app.register_blueprint(api_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(me_bp)
    app.register_blueprint(workspaces_bp)
    app.register_blueprint(channels_bp)
    app.register_blueprint(messages_bp)
    app.register_blueprint(search_bp)
    app.register_blueprint(invitations_bp)

    static_dir = backend_dir / "static"
    if static_dir.is_dir():
        register_spa_routes(app, static_dir)

    return app
