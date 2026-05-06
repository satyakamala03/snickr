"""WSGI entrypoint: `flask --app wsgi:app run` (from `backend/`)."""

from app import create_app

app = create_app()
