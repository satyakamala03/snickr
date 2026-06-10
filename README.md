# snickr

Team chat app: **React** (Vite) + **Flask** + **PostgreSQL**. Product scope, schema, and API contract are in `[feature_doc.md](feature_doc.md)`. Machine-readable API: `[backend/openapi.yaml](backend/openapi.yaml)` (Swagger UI at `**/api/docs`** when the backend is running).

## Prerequisites

- **Python 3** (see `backend/pyproject.toml` for supported range)
- **Node.js** and **npm** (for the frontend)
- **PostgreSQL** client (`psql`) and a database you can connect to with `DATABASE_URL`

## Repository layout


| Path                                                           | Purpose                                                                                            |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `db/`                                                          | `init_db.sql` (schema), `procedures.sql` (stored procedures), `sample_data.sql`, `reset.sh`        |
| `db/migration_add_removed_status_workspace_channel_access.sql` | One-time DDL if you upgrade an **existing** database that predates the `removed` membership status |
| `backend/`                                                     | Flask app under `backend/app/`, `wsgi.py`, tests under `backend/tests/`                            |
| `backend/openapi.yaml`                                         | OpenAPI 3 — keep in sync with routes and with `feature_doc.md` §5.2                                |
| `frontend/`                                                    | Vite + React SPA                                                                                   |
| `scripts/`                                                     | Optional shell helpers (e.g. API smoke curls)                                                      |
| `docs/`                                                        | Write-up drafts, diagrams                                                                          |


## Database setup

1. Set `**DATABASE_URL`** (same value you will put in `backend/.env`).
2. **Fresh database** — from the repo root:
  ```bash
   ./db/reset.sh
  ```
   This runs `init_db.sql`, then `procedures.sql`, then `sample_data.sql`.
3. **Existing database** that was created before the `removed` status on `WorkspaceAccess` / `ChannelAccess`: run the migration once (see `feature_doc.md` §3), then ensure `procedures.sql` is applied:
  ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migration_add_removed_status_workspace_channel_access.sql
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/procedures.sql
  ```

## Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e .
cp .env.example .env               # set SECRET_KEY and DATABASE_URL; adjust CORS if needed
flask --app wsgi:app run --debug
```

Useful URLs (default **[http://127.0.0.1:5000](http://127.0.0.1:5000)**):

- **Swagger:** [http://127.0.0.1:5000/api/docs](http://127.0.0.1:5000/api/docs)  
- **Health:** [http://127.0.0.1:5000/api/health](http://127.0.0.1:5000/api/health)

Sessions use **flask-session** (filesystem under `backend/flask_session/`, gitignored). For the browser SPA, `**CORS_ORIGINS`** must include the Vite origin (see `.env.example`).

### Auth and CSRF (short)

- **Register** or **login** sets a **session cookie** and returns `**csrf_token`** in the JSON body.
- `**GET /api/auth/me**` returns the current user and a `**csrf_token**` (use after reload).
- Every mutating `**POST` / `PUT` / `PATCH` / `DELETE**` under `**/api/***`, except `**/api/auth/register**` and `**/api/auth/login**`, must send header `**X-CSRF-Token**` with that token. Details: `feature_doc.md` §7.

## Frontend

```bash
cd frontend
npm install
npm run dev
VITE_USE_MOCK=false SNICKR_FE_PORT=5174 SNICKR_API_PORT=5002 npm run dev
```

Default dev server: **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. The Vite config proxies `**/api`** to **[http://127.0.0.1:5000](http://127.0.0.1:5000)**, so the SPA can call the API with same-origin paths. Optional env: copy `frontend/.env.example` to `.env.local` if you need overrides.

## Testing (backend)

```bash
cd backend
pip install -e ".[dev]"
pytest tests/
```

## API contract

When you add or change routes, update `**backend/openapi.yaml**` in the same change as the Python handlers, and align narrative behavior with `**feature_doc.md**` (especially §5.2, §6, §12).

## Docker (production, single origin)

Build from the **repo root** (requires Docker Desktop running):

```bash
docker build -t snickr .
```

Run against Neon (or any Postgres). Set **`CORS_ORIGINS`** to the URL you open in the browser (for local Docker test, `http://localhost:8080`):

```bash
docker run --rm -p 8080:8080 \
  -e PORT=8080 \
  -e FLASK_ENV=production \
  -e SECRET_KEY='replace-with-long-random-secret' \
  -e DATABASE_URL='postgresql://...?sslmode=require' \
  -e CORS_ORIGINS=http://localhost:8080 \
  -e SESSION_COOKIE_SECURE=0 \
  snickr
```

Use **`SESSION_COOKIE_SECURE=1`** when the public URL is **HTTPS**. Open `http://localhost:8080` (SPA + `/api` on one host).

Schema is **not** applied inside the image — run `./db/reset.sh` once against Neon before first deploy (see Database setup above).