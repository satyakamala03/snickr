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

**Cookies / CORS (dev):** The Vite app (e.g. `http://localhost:5173`) must be listed in `CORS_ORIGINS` so the browser may send `fetch(..., { credentials: 'include' })` to Flask. Sessions use **`flask-session`** (filesystem under `backend/flask_session/` — gitignored).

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

---

## Backend (Step 2): auth — how it works

**Pieces**

| File / module | Role |
|---------------|------|
| `app/routes/auth.py` | `POST /register`, `/login`, `/logout`, `GET /me` |
| `app/auth.py` | `@login_required`, CSRF `before_request`, session helpers |
| `config.py` | `PERMANENT_SESSION_LIFETIME` (7 days), `SESSION_TYPE=filesystem` |
| `__init__.py` | Initializes **Flask-Session**, registers CSRF hook + auth blueprint |

**End-to-end flow (simple)**

1. **Register or login** → Flask inserts/verifies the user, hashes password with **PBKDF2-SHA256** (`werkzeug.security`), then **`session.clear()`** and stores **`uid`** + **`csrf_token`** server-side (new session id via flask-session).
2. Browser keeps the **session cookie** (`HttpOnly`, `SameSite=Lax`; use **`Secure` in prod**).
3. **`GET /api/auth/me`** returns profile fields plus **`csrf_token`** so the SPA can refresh the token after a reload.
4. Every **mutating** `/api/*` call **`POST`/`PUT`/`PATCH`/`DELETE`** sends **`X-CSRF-Token`** matching the session — **`register`** and **`login`** are exempt.

**How to test**

| Goal | What to do |
|------|------------|
| Quick manual | With Flask running and **Postgres + `init_db.sql` applied**, use **`curl -c cookies.txt`** then **`-b cookies.txt`** (see below). Swagger is awkward for cookie + CSRF flows. |
| Verify CSRF | After login, call **`POST /api/auth/logout`** **without** `X-CSRF-Token` → expect **`403`** `CSRF_FAILED`. Repeat with the header → **`200`**. |
| Verify auth gate | **`GET /api/auth/me`** without cookies → **`401`**. |

**`curl` cookie jar (recommended)**

```bash
# 1) Register (writes session cookie + returns csrf_token)
RESP=$(curl -sS -c cookies.txt -b cookies.txt -X POST http://127.0.0.1:5000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com","username":"alice","password":"secret"}')
echo "$RESP" | jq .
TOKEN=$(echo "$RESP" | jq -r '.csrf_token')

# 2) Who am I?
curl -sS -b cookies.txt http://127.0.0.1:5000/api/auth/me | jq .

# 3) Log out (needs CSRF header)
curl -sS -b cookies.txt -c cookies.txt -X POST http://127.0.0.1:5000/api/auth/logout \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $TOKEN" | jq .
```

Use a **fresh email/username** on repeat runs, or **`DROP`/truncate users** in dev.

**When to push to GitHub**

Push your **`backend`** branch when:

- Register/login/logout/me behave as above against your real DB.
- **`backend/openapi.yaml`** and **`feature_doc.md`** §5.2/§7 match the responses (including **`csrf_token`**).
- You are OK sharing **`pip install -e .`** picking up **`Flask-Session`** (updated `pyproject.toml`).

Commit message example: `feat(backend): session auth, CSRF, auth routes`.

---

## Backend (Step 3): workspaces

Apply **`db/procedures.sql`** when it changes (after **`init_db.sql`**):

```bash
export DATABASE_URL='postgresql://...'
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f ../db/procedures.sql
```

Smoke flow (cookie jar + **`X-CSRF-Token`** from login/register/me): **`POST /api/workspaces`** → **`GET /api/workspaces`** → **`GET /api/workspaces/<wsid>`** → **`GET /api/workspaces/<wsid>/members`**.

**macOS note:** GNU **`head -n -1`** is not supported on BSD `head`. Split **`curl -w "\n%{http_code}"`** output with **`sed '$d'`** (body) and **`tail -n 1`** (status code):

```bash
BASE=http://127.0.0.1:5000
COOKIE=cookies.txt
# ... register or login, set TOKEN ...

RAW=$(curl -sS -w $'\n%{http_code}' -b "$COOKIE" -c "$COOKIE" -X POST "$BASE/api/workspaces" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $TOKEN" \
  -d '{"wsname":"Demo WS","description":"optional"}')
CODE=$(printf '%s\n' "$RAW" | tail -n 1)
BODY=$(printf '%s\n' "$RAW" | sed '$d')
echo "HTTP $CODE"
echo "$BODY" | jq .
WSID=$(echo "$BODY" | jq -r '.wsid')

curl -sS -b "$COOKIE" "$BASE/api/workspaces/$WSID/members" | jq .
```

If **`WSID`** is empty, **`/members`** will 404 — fix the **`BODY`**/`jq` step first, or read **`wsid`** from **`GET /api/workspaces`**.
