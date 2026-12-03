"""SQLAlchemy instance dedicated to server-side sessions (sqlalchemy SESSION_BACKEND).

Kept separate from app data access: all app queries go through the psycopg2
pool in app/db.py and stored procedures. This is session storage only.
"""

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
