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

Smoke flow (cookie jar + **`X-CSRF-Token`** from login/register/me): **`POST /api/workspaces`** → **`GET /api/workspaces`** → **`GET /api/workspaces/<wsid>`** → **`GET /api/workspaces/<wsid>/members`**. New workspaces include **`GET .../<wsid>/channels`** entry **`general`** (public) automatically—no separate channel create needed.

**Legacy DB:** After updating **`db/procedures.sql`**, run **`SELECT sp_backfill_workspace_general_channels();`** once so older workspaces without **`general`** get the channel (returns number of workspaces patched).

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

---

## Backend (Steps 4–6): channels (public, private, direct)

Re-apply **`db/procedures.sql`** after pulling (`sp_create_public_channel`, `sp_create_private_channel`, `sp_create_direct_channel`).

**Endpoints**

| Method | Path | Notes |
|--------|------|--------|
| `GET` | `/api/workspaces/<wsid>/channels` | `[{ "cname", "type" }]` sorted for sidebar |
| `GET` | `/api/workspaces/<wsid>/channels/<cname>/members` | `[{ "uid", "username", "nickname", "is_owner" }]` via **`sp_list_channel_members`** |
| `POST` | `/api/workspaces/<wsid>/channels` | Body discriminates on **`type`** (`public` / `private` / `direct`) — see **`feature_doc.md`** §5.2 **Channel POST bodies** — requires **`X-CSRF-Token`** |

**Bodies (quick reference)**

- **Public:** `{ "cname": "announcements", "type": "public" }` (example name; **`general`** already exists from workspace creation—duplicate **`general`** → **`400`**)
- **Private:** `{ "cname": "secret", "type": "private", "members": [<uid>, …] }` — creator accepted immediately; listed ids **pending** until inbox accept.
- **Direct:** `{ "type": "direct", "other_uid": <uid> }` optional **`cname`**; otherwise server assigns `dm-w<wsid>-u<min>-u<max>`; **both** participants **accepted** immediately (§13). Same pair + workspace returns existing DM **`cname`** (idempotent).

Duplicate **`cname`** (case-insensitive, same workspace) → **`400`** `CHANNEL_CREATE_FAILED`.

```bash
BASE=http://127.0.0.1:5000
COOKIE=cookies.txt
# obtain TOKEN via register/login/me first — same pattern as Step 3

curl -sS -b "$COOKIE" "$BASE/api/workspaces/$WSID/channels" | jq .

curl -sS -b "$COOKIE" "$BASE/api/workspaces/$WSID/channels/general/members" | jq .

curl -sS -b "$COOKIE" -c "$COOKIE" -X POST "$BASE/api/workspaces/$WSID/channels" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $TOKEN" \
  -d '{"cname":"announcements","type":"public"}' | jq .

curl -sS -b "$COOKIE" -c "$COOKIE" -X POST "$BASE/api/workspaces/$WSID/channels" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $TOKEN" \
  -d "{\"type\":\"direct\",\"other_uid\":2}" | jq .
```

There is **no** **`GET .../channels/:cname`** — open messages via **`GET .../channels/:cname/messages`** (implemented).

### Messages smoke (`curl`)

Apply **`db/procedures.sql`** so **`sp_post_message`** exists. Use **`GET /api/auth/me`** (or login with **`-c`/`-b`**) for **`X-CSRF-Token`**.

```bash
BASE=http://127.0.0.1:5000
COOKIE=cookies.txt
# WSID and TOKEN from your session

curl -sS -b "$COOKIE" "$BASE/api/workspaces/$WSID/channels/general/messages?limit=20" | jq .

curl -sS -b "$COOKIE" -c "$COOKIE" -X POST "$BASE/api/workspaces/$WSID/channels/general/messages" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $TOKEN" \
  -d '{"content":"Hello from curl"}' | jq .

# Older page: set BEFORE to the smallest mid from the previous JSON array
curl -sS -b "$COOKIE" "$BASE/api/workspaces/$WSID/channels/general/messages?limit=20&before_mid=$BEFORE" | jq .
```

### Workspace invitations QA (manual `curl`)

Uses **`POST /api/workspaces/:wsid/invitations`** (`sp_invite_to_workspace`, **workspace admins only**), **`GET /api/invitations`** (`workspace` array), and **`POST /api/invitations/workspace`** (`sp_respond_workspace_invite`). Accepting a workspace invite does **not** enroll the user in public channels — they **`POST .../channels/:cname/join`** per channel (see **`feature_doc.md`**). **Duplicate pending** workspace invites and **re-send** (new `sent_time`) are allowed—pick the **`sent_time`** for the row you mean to answer.

**Automated E2E** (fresh users per run; exercises two pending rows then accept newest):

```bash
# From repo root; Flask must be running with DB + procedures loaded
bash backend/scripts/flow_workspace_invites_e2e.sh
# Optional: BASE=http://127.0.0.1:5001 bash backend/scripts/flow_workspace_invites_e2e.sh
```

After login, obtain **`X-CSRF-Token`** from **`GET /api/auth/me`** as in the channel section below.

**Minimal flow** (creator **`qa_admin`** is admin of a new workspace; **`qa_member`** is invited by email before joining):

```bash
export BASE=http://127.0.0.1:5000

curl -sS -c /tmp/ws_admin.cookies -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"qa_ws_admin@example.com","username":"qa_ws_admin","password":"pass123"}' | jq .

curl -sS -c /tmp/ws_member.cookies -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"qa_ws_member@example.com","username":"qa_ws_member","password":"pass123"}' | jq .

curl -sS -b /tmp/ws_admin.cookies -c /tmp/ws_admin.cookies -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username_or_email":"qa_ws_admin","password":"pass123"}' | jq .

curl -sS -b /tmp/ws_member.cookies -c /tmp/ws_member.cookies -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username_or_email":"qa_ws_member","password":"pass123"}' | jq .

CSRF_ADM=$(curl -sS -b /tmp/ws_admin.cookies "$BASE/api/auth/me" | jq -r .csrf_token)
CSRF_MEM=$(curl -sS -b /tmp/ws_member.cookies "$BASE/api/auth/me" | jq -r .csrf_token)

WS_JSON=$(curl -sS -b /tmp/ws_admin.cookies -X POST "$BASE/api/workspaces" \
  -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF_ADM" \
  -d '{"wsname":"Invite QA"}')
export WSID=$(echo "$WS_JSON" | jq -r .wsid)

curl -sS -b /tmp/ws_admin.cookies -X POST "$BASE/api/workspaces/$WSID/invitations" \
  -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF_ADM" \
  -d '{"invitee_email":"qa_ws_member@example.com"}' | jq .

curl -sS -b /tmp/ws_member.cookies "$BASE/api/invitations?include=pending" | jq .

ST=$(curl -sS -b /tmp/ws_member.cookies "$BASE/api/invitations?include=pending" \
  | jq -r --argjson w "$WSID" '.workspace[] | select(.wsid==$w) | .sent_time' | head -n1)

curl -sS -b /tmp/ws_member.cookies -X POST "$BASE/api/invitations/workspace" \
  -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF_MEM" \
  -d "{\"wsid\":$WSID,\"sent_time\":\"$ST\",\"action\":\"accept\"}" | jq .

curl -sS -b /tmp/ws_member.cookies "$BASE/api/workspaces" | jq .
```

### Channel invitations QA (manual `curl`)

Behavior matches **`feature_doc.md`** §5.2 / §6 and **`backend/openapi.yaml`**: pending **`ChannelAccess`** for **public** and **private** channels only; **direct** channels reject invites.

| Rule | Behavior |
|------|----------|
| **Public** | Any **accepted workspace member** may invite another accepted member. |
| **Private** | Only a **workspace admin** or the **channel creator** may invite. |
| **Duplicates** | At most **one pending** invite per **(invitee, channel)**; cannot invite someone who already has **accepted** membership. |
| **CSRF** | After login, **`GET /api/auth/me`** (or register with **`-c`/`-b`**) and send **`X-CSRF-Token`** on every **`POST`** below. Unauthenticated **`POST`** without a session token returns **`403`** `CSRF_FAILED` (CSRF runs before auth). |
| **Cookies** | Use **`-c`** on **login** so **`/me`** and invites use the **same** jar as the authenticated user. |

**Prerequisites**

1. Load procedures: `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/procedures.sql`
2. Flask running with a valid **`DATABASE_URL`**
3. Two users that are **accepted** members of the same workspace (**`WorkspaceAccess.status = 'accepted'`**), or use the **Workspace invitations QA** steps above to join via invite.

**Example: two testers** (replace passwords; use **fresh** usernames/emails if registers collide)

```bash
setopt interactivecomments   # zsh: safe to paste lines starting with #
export BASE=http://127.0.0.1:5000
export WSID=2                # your workspace

curl -sS -X POST "$BASE/api/auth/register" -H "Content-Type: application/json" \
  -d '{"email":"qa_u1@example.com","username":"qa_u1","password":"pass123"}' | jq .

curl -sS -X POST "$BASE/api/auth/register" -H "Content-Type: application/json" \
  -d '{"email":"qa_u2@example.com","username":"qa_u2","password":"pass123"}' | jq .

curl -sS -c /tmp/u1.cookies -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username_or_email":"qa_u1","password":"pass123"}' | jq .

curl -sS -c /tmp/u2.cookies -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username_or_email":"qa_u2","password":"pass123"}' | jq .

CSRF1=$(curl -sS -b /tmp/u1.cookies "$BASE/api/auth/me" | jq -r .csrf_token)
CSRF2=$(curl -sS -b /tmp/u2.cookies "$BASE/api/auth/me" | jq -r .csrf_token)
UID1=$(curl -sS -b /tmp/u1.cookies "$BASE/api/auth/me" | jq -r .uid)
UID2=$(curl -sS -b /tmp/u2.cookies "$BASE/api/auth/me" | jq -r .uid)
echo "UID1=$UID1 UID2=$UID2"
```

Ensure **`qa_u1`** and **`qa_u2`** have accepted **`WorkspaceAccess`** for **`$WSID`**; for **private** channel invites, **`qa_u1`** must be an **admin** or the **creator** of that channel.

**Happy path**

```bash
curl -i -sS -b /tmp/u1.cookies -X POST "$BASE/api/workspaces/$WSID/channels/team/invitations" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $CSRF1" \
  -d "{\"invitee_uid\": $UID2}"
# expect 200 {"ok":true}

curl -sS -b /tmp/u2.cookies "$BASE/api/invitations?include=pending" | jq .

ST=$(curl -sS -b /tmp/u2.cookies "$BASE/api/invitations?include=pending" \
  | jq -r --argjson w "$WSID" '.channel[] | select(.wsid==$w and .cname=="team") | .sent_time' | head -n1)

curl -i -sS -b /tmp/u2.cookies -X POST "$BASE/api/invitations/channel" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $CSRF2" \
  -d "{\"wsid\":$WSID,\"cname\":\"team\",\"sent_time\":\"$ST\",\"action\":\"accept\"}"
# expect 200 {"ok":true}

curl -sS -b /tmp/u2.cookies "$BASE/api/workspaces/$WSID/channels" | jq .
curl -sS -b /tmp/u2.cookies "$BASE/api/workspaces/$WSID/channels/team/members" | jq .
```

Use the **exact** **`sent_time`** string from the inbox JSON in the accept/reject body (`isoformat` from Postgres; no rounding).

**Reject path** — invite again (or use another channel/user), **before** accept:

```bash
ST=$(curl -sS -b /tmp/u2.cookies "$BASE/api/invitations?include=pending" \
  | jq -r '.channel[0].sent_time')
curl -i -sS -b /tmp/u2.cookies -X POST "$BASE/api/invitations/channel" \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: $CSRF2" \
  -d "{\"wsid\":$WSID,\"cname\":\"team\",\"sent_time\":\"$ST\",\"action\":\"reject\"}"
```

If there is **no** pending row, **`ST`** is empty and the API returns **`400`** validation on **`sent_time`** (expected).

**Negative checks (sanity)**

| Check | Expect |
|-------|--------|
| Invite same user again after **accept** | **`400`** — already a member |
| Invite on a **direct** channel **`cname`** | **`400`** — cannot invite to DM |
| **`invitee_uid`** = caller | **`400`** — invalid invitee |
| Second **pending** for same invitee+channel | **`400`** — duplicate pending |

**Automated smoke (no DB)**

```bash
cd backend
pip install -e ".[dev]"
pytest -v tests/
```

Full **HTTP + Postgres** flow remains manual or a future integration test with **`DATABASE_URL`**.
