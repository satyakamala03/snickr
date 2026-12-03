# snickr

Team chat app: **React** (Vite) + **Flask** + **PostgreSQL**. Product scope, schema, and API contract are in `[feature_doc.md](feature_doc.md)`. Machine-readable API: `[backend/openapi.yaml](backend/openapi.yaml)` (Swagger UI at `/api/docs` when the backend is running).

## Live demo


|              |                                                                                  |
| ------------ | -------------------------------------------------------------------------------- |
| **App**      | [https://snickr.onrender.com](https://snickr.onrender.com)                       |
| **Health**   | [https://snickr.onrender.com/api/health](https://snickr.onrender.com/api/health) |
| **API docs** | [https://snickr.onrender.com/api/docs](https://snickr.onrender.com/api/docs)     |


Anyone with the link can **register** and use the app (workspaces, channels, DMs, invites, search). No invite-only gate on the public deployment.

**Cold start (Render free tier):** The service **spins down after ~15 minutes of idle traffic**. The first visit after that can take **30–60 seconds** while the container wakes up — refresh once if the page looks stuck. This is expected on the free plan; normal use after wake-up is fine. Sessions are stored in Postgres, not the container, so **you stay logged in across a spin-down** (and across restarts/redeploys).

**Stack:** Docker image (SPA + Flask API, single origin) on [Render](https://render.com), PostgreSQL on [Neon](https://neon.tech). Deploy config lives on the `deploy` branch.

## How to use the app

**No real email delivery.** Registration and workspace invites store an **email address in the database only** — there is no SMTP, inbox, or verification link. Use any placeholder you like (e.g. `you@example.com`, `catto@test.com`). Workspace invites appear in the in-app **Invitations** inbox when someone **logs in as a user whose registered email exactly matches** the address the admin typed.

### Try it yourself (one person)

1. Open [https://snickr.onrender.com](https://snickr.onrender.com). If the first load is slow, wait for the cold start (see above) and refresh.
2. **Register** — pick username, password, and a dummy email (not checked against a real mailbox).
3. **Create a workspace** from the dashboard (you become admin; a `#general` public channel is created).
4. Open `**#general`** — if you are not a member yet, click **Join** (public channels are listed but require an explicit join).
5. **Send messages** in the channel; use **Search** (top bar) to find text across channels you can access.
6. **Create channels** from the sidebar (+): public or private. **Start a DM** from the sidebar — pick another workspace member (after you have at least two members).
7. **Profile** — update nickname or password from the account menu.

### Two people — workspace invite (dummy email flow)

1. **User A** registers with email `alice@example.com` and creates a workspace.
2. **User B** registers in a separate browser (or incognito) with email `bob@example.com`.
3. **User A** opens the workspace → **Admin settings** → **Invite by email** → enters `bob@example.com` → send.
  *(Nothing is emailed — the invite is only stored in the DB.)*
4. **User B** clicks the **Invitations** icon in the left rail → accepts the workspace invite.
5. **User B** opens `#general` (or another public channel) → **Join** → chat.
  **User A** can also **invite User B to a private channel** from the channel’s invite button (by member, not by email).

### Tips


| Topic                    | Behavior                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Login                    | Username **or** registered email + password                                                    |
| Workspace invite         | Admin types invitee’s **registered** email; invitee sees it only after logging in as that user |
| Channel invite (private) | Pick a workspace member in the UI — no email field                                             |
| Public channels          | Visible in sidebar before join; click **Join** to post/read messages                           |
| API                      | Session cookie + `X-CSRF-Token` on mutating requests (handled by the SPA after login)          |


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

Sessions use **flask-session**: stored in **Postgres** (table `flask_sessions`, auto-created) when `DATABASE_URL` is set, falling back to the filesystem (`backend/flask_session/`, gitignored) otherwise. Override with `SESSION_BACKEND=filesystem`/`sqlalchemy`. Postgres-backed sessions survive container restarts and redeploys, and support multiple gunicorn workers/instances since session state no longer lives on local disk. For the browser SPA, `**CORS_ORIGINS`** must include the Vite origin (see `.env.example`).

### Auth and CSRF (short)

- **Register** or **login** sets a **session cookie** and returns `**csrf_token`** in the JSON body.
- `**GET /api/auth/me`** returns the current user and a `**csrf_token**` (use after reload).
- Every mutating `**POST` / `PUT` / `PATCH` / `DELETE**` under `**/api/***`, except `**/api/auth/register**` and `**/api/auth/login**`, must send header `**X-CSRF-Token**` with that token. Details: `feature_doc.md` §7.

## Frontend

```bash
cd frontend
npm install
npm run dev
VITE_USE_MOCK=false SNICKR_FE_PORT=5173 SNICKR_API_PORT=5000 npm run dev
```

Default dev server: **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. The Vite config proxies `**/api`** to **[http://127.0.0.1:5000](http://127.0.0.1:5000)**, so the SPA can call the API with same-origin paths. Optional env: copy `frontend/.env.example` to `.env.local` if you need overrides.

## Testing (backend)

```bash
cd backend
pip install -e ".[dev]"
pytest tests/
```

Runs DB-less by default. To also run the Postgres session tests (restart survival, logout invalidation, session-id rotation, CSRF-after-reload), point `TEST_DATABASE_URL` at a local or branch Postgres — **never the production Neon database**:

```bash
TEST_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/snickr_test" pytest tests/
```

## API contract

When you add or change routes, update `**backend/openapi.yaml**` in the same change as the Python handlers, and align narrative behavior with `**feature_doc.md**` (especially §5.2, §6, §12).

## Deploy (production)

Production uses a **multi-stage Docker image** at the repo root: build the Vite SPA, copy `dist` into `backend/static`, run **gunicorn** (Flask serves `/api/`* and the SPA on one host). Database schema is applied **outside** the image via `./db/reset.sh` against Neon (see Database setup).

### Render (current hosting)


| Setting           | Value                                                      |
| ----------------- | ---------------------------------------------------------- |
| Public URL        | [https://snickr.onrender.com](https://snickr.onrender.com) |
| Branch            | `deploy`                                                   |
| Runtime           | Docker (`Dockerfile` at repo root)                         |
| Health check path | `/api/health`                                              |


**Environment variables** (set in Render dashboard — not committed to git):


| Variable                | Production value                                                                 |
| ----------------------- | -------------------------------------------------------------------------------- |
| `FLASK_ENV`             | `production`                                                                     |
| `SECRET_KEY`            | long random string (`python3 -c "import secrets; print(secrets.token_hex(32))"`), stable across deploys |
| `DATABASE_URL`          | Neon connection string with `?sslmode=require`                                   |
| `SESSION_BACKEND`       | *(leave unset — defaults to `sqlalchemy` since `DATABASE_URL` is set)*            |
| `SESSION_COOKIE_SECURE` | `1`                                                                              |
| `CORS_ORIGINS`          | `https://snickr.onrender.com`                                                    |
| `PORT`                  | *(leave unset — Render injects it)*                                              |


No Secret Files or private Docker registry credential needed when building from this GitHub repo.

### Local Docker smoke test

Build from the **repo root** (requires Docker Desktop):

```bash
docker build -t snickr .
```

Run against Neon (or any Postgres). Use your real `DATABASE_URL`, not a placeholder:

```bash
docker run --rm -p 8080:8080 \
  -e PORT=8080 \
  -e FLASK_ENV=production \
  -e SECRET_KEY='replace-with-long-random-secret' \
  -e DATABASE_URL="$DATABASE_URL" \
  -e CORS_ORIGINS=http://localhost:8080 \
  -e SESSION_COOKIE_SECURE=0 \
  snickr
```

Use `**SESSION_COOKIE_SECURE=1**` when the public URL is **HTTPS**. Open `http://localhost:8080` (SPA + `/api` on one host).

Log in, then **stop and restart the container** (`docker stop`/`docker start`, or re-run `docker run`) and refresh — you should still be logged in, since the session lives in Postgres rather than the container.

