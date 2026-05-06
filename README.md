# snickr

Team chat-style app (React + Flask + PostgreSQL). API and scope live in [`feature_doc.md`](feature_doc.md).

## Repository layout

| Path | Purpose |
|------|---------|
| `db/` | Schema (`init_db.sql`), stored procedures (`procedures.sql`), seeds, reset script |
| `backend/` | Flask app (`backend/app/`) |
| `backend/openapi.yaml` | OpenAPI 3 spec (keep in sync with `feature_doc.md` §5.2; Swagger UI at `/api/docs`) |
| `frontend/` | Vite + React (scaffold when ready) |
| `docs/` | Write-up drafts, diagrams |

## GitHub

1. Create an empty repository on GitHub (no README/license if this repo already has them).
2. From this folder:

```bash
git init
git branch -M main
git remote add origin <your-repo-url>
git add .
git commit -m "Initial project structure"
git push -u origin main
```

Environment templates: `backend/.env.example`, `frontend/.env.example` (when the frontend is scaffolded).

---

## Backend (Step 1): run and review

**What this step added (small picture):**

1. **`create_app()`** (`backend/app/__init__.py`) builds the Flask app: loads `.env`, applies **config**, turns on **CORS** for browser + cookies, wires the **DB pool** (if `DATABASE_URL` is set), registers **JSON error** handlers, mounts the **`/api` blueprint**.
2. **`config.py`** reads `SECRET_KEY`, `DATABASE_URL`, `CORS_ORIGINS`, and future session cookie flags from the environment.
3. **`db.py`** creates a **psycopg2 `SimpleConnectionPool`** when a DSN exists; `/api/health` runs `SELECT 1` to prove the pool works.
4. **`json_errors.py`** makes 404/405/etc. return `{ "error", "code" }` like the API contract.
5. **`openapi.yaml` + `/api/docs`** give the frontend a **Swagger UI**; the YAML is the source to extend as you add routes.

**Run locally**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e .
cp .env.example .env        # edit SECRET_KEY and optionally DATABASE_URL
flask --app wsgi:app run --debug
```

Then open **http://127.0.0.1:5000/api/docs** (Swagger) and **http://127.0.0.1:5000/api/health** (JSON).

**Cookies / CORS (dev):** The Vite app (e.g. `http://localhost:5173`) must be listed in `CORS_ORIGINS` so the browser may send `fetch(..., { credentials: 'include' })` to Flask. Session cookies themselves are wired in Step 2 (`flask-session`); `config.py` already documents `HttpOnly` / `SameSite` / `Secure` for when you add login.

**How to review your own work (5 minutes)**

| Check | What to look for |
|--------|-------------------|
| Config | `.env` keys match `.env.example`; app starts with or without `DATABASE_URL`. |
| Health | `GET /api/health` returns `{"ok": true, "db": true\|false}`; `db` is `true` only when DSN is valid and Postgres is reachable. |
| Errors | `GET /api/does-not-exist` returns JSON `error` + `code`, not an HTML stack trace page (in non-debug 500s you should see a generic message). |
| Docs | `/api/docs` loads; **Try it out** on `/api/health` works. After each new endpoint, add a path to `backend/openapi.yaml` so the contract stays obvious to frontend. |

**When to use `curl` vs Swagger**

| Tool | Use it for |
|------|------------|
| **Swagger UI** (`/api/docs`) | Quick manual checks, sharing request/response shapes with frontend, copying examples. |
| **`curl`** | Scripts, CI smoke tests, reproducing bugs without a browser, testing headers (e.g. future `X-CSRF-Token`). |

Examples:

```bash
curl -sS http://127.0.0.1:5000/api/health | jq
curl -sS http://127.0.0.1:5000/api/openapi.yaml | head
curl -i http://127.0.0.1:5000/api/missing-route
```

**OpenAPI maintenance rule:** Whenever you add or change an endpoint under `/api`, update **`backend/openapi.yaml`** in the same PR/commit as the Python route (same spirit as verifying §5.2 in `feature_doc.md`).
