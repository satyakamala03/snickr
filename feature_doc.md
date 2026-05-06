# snickr — Feature & API Contract (Project 2)

**Status**: draft v1, locked at the API-contract level so frontend and backend can work in parallel. Anything marked TBD must be decided together before that endpoint is implemented.

**Submission**: May 8 Working window ≈ 9 dev-days plus 1 day for docs and demo prep.

---

## 1 Architecture

Browser

  React SPA (Vite, TS, Mantine, TanStack Query, React Router)

```
    │  fetch /api/\*   (cookies: include)

    ▼
```

Flask app (gunicorn)

  ├─ routes/   thin REST handlers

  ├─ db.py     psycopg2 connection pool

  └─ session   Flask server-side session, signed cookie

```
    │  CALL sp\_xxx(%s,...)   |   SELECT ... FROM ... WHERE %s

    ▼
```

PostgreSQL 15

  schema (Project 1, revised)    10 stored procedures for writes

Two repos or one monorepo, doesn't matter. Recommended single repo `snickr/` with `backend/` and `frontend/` siblings.

---

## 2 Stack lock-in


| Layer              | Choice                                                            | Notes                                                                                                    |
| ------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Frontend framework | React 18 TypeScript                                               | strict mode on                                                                                           |
| Build tool         | Vite 5                                                            | `vite.config.ts` proxies `/api` to `localhost:5000` in dev                                               |
| UI library         | Mantine v7                                                        | `@mantine/core`, `@mantine/hooks`, `@mantine/form`, `@mantine/notifications`                             |
| Routing            | React Router v6                                                   | data routers, loaders optional                                                                           |
| Server state       | TanStack Query v5                                                 | one `queryClient` in `main.tsx`                                                                          |
| Forms              | Mantine `useForm` (or react-hook-form zod)                        | pick one and stick to it                                                                                 |
| HTTP               | native `fetch` wrapped in `api.ts`                                | `credentials: 'include'`, throws on non-2xx                                                              |
| Backend framework  | Flask 3                                                           | `app/__init__.py` factory pattern                                                                        |
| DB driver          | psycopg2-binary                                                   | use a `psycopg2.pool.SimpleConnectionPool`                                                               |
| Session            | Flask server-side session via `flask-session` (filesystem in dev) | `SESSION_COOKIE_HTTPONLY=True`, `SAMESITE=Lax`, `SECURE` only in prod                                    |
| CSRF               | flask-wtf or hand-rolled token in cookie header                   | required because cookie auth                                                                             |
| Password           | `werkzeug.security.generate_password_hash`                        | v1 backend uses `**method='pbkdf2:sha256'**`; switching to bcrypt/scrypt is a doc + code change together |
| DB                 | PostgreSQL 15                                                     | dev: shared Neon free tier; demo: local                                                                  |
| Lint/format        | eslint prettier (FE), black ruff (BE)                             | non-negotiable, saves merge pain                                                                         |


If you swap anything, swap it in this section first so we have a single source of truth.

---

## 3 Schema revisions to Project 1

Locked-in changes in `init_db.sql` (do not change without updating this doc):

- `Channel.type` is `NOT NULL` with `CHECK (type IN ('public','private','direct'))`
- `Message.sent_time` is `NOT NULL` with `DEFAULT CURRENT_TIMESTAMP`
- `Message.content` is `NOT NULL` with `CHECK (length(trim(content)) > 0)` (non-empty after trim)
- `User.password_hash` stores **only** the password hash (v1: **PBKDF2-SHA256** via Werkzeug); never store plaintext passwords

UI / API convention:

- Channel lists in the app sort by **channel name** (`cname`) ascending (not by last activity) so users can scan predictably.

Anything not in this list should not change.

---

## 4 User stories (scope)

Required by spec:

1. As a visitor I can register an account.
2. As a user I can log in / log out.
3. As a user I can create a workspace; I become its first admin.
4. As a workspace member I can create a public channel.
5. As a workspace member I can create a private channel and invite members to it.
6. As any two users in the same workspace I can start a direct channel.
7. As a **workspace admin** I can invite other people (by email) to the workspace.
8. As any member of a public channel I can invite other workspace members to that channel.
9. As an invitee I can accept or reject pending invitations (workspace-level and channel-level).
10. As a channel member I can post a message to that channel.
11. As a channel member I can browse the message history.
12. As a user I can search messages I have access to by keyword.
13. As an admin I can promote another workspace member to admin.

Out of scope: realtime push (no websockets), file upload, threading, emoji reactions, mobile app, mobile-responsive polish beyond what Mantine gives for free.

**In scope for messages:** Markdown in `Message.content` (see §13). Frontend must render with a safe pipeline (e.g. sanitize or trusted subset); server stores and returns plain UTF-8 strings only.

---

## 5 URL plan

### 5.1 Frontend routes (React Router)

Default view after login is the workspace-name ascending


| Path                                | Page                                                 | Auth                    |
| ----------------------------------- | ---------------------------------------------------- | ----------------------- |
| `/`                                 | redirects to `/dashboard` if logged in else `/login` | —                       |
| `/auth`                             | Registration and login form                          | public                  |
| `/invite-to-wsid=:wsid-(inviteeid)` | Certain invitation, accept/reject buttons            | required                |
| `/w/:wsid/:cname`                   | Channel view: message list composer                  | required channel access |
| `/w/:wsid/admin-settings`           | Admin panel: promote, view all members               | required admin          |
| `/search`                           | search                                               |                         |
| `/me`                               | Profile: change nickname, password                   | required                |
| `*`                                 | 404 page                                             | —                       |


All `/w/...` URLs are bookmarkable. Hitting one without auth bounces to `/login?next=<encodedPath>`.

### 5.2 Backend API endpoints

All endpoints prefixed with `/api`. JSON in, JSON out. Errors are `{ "error": "human-readable", "code": "ERR_CODE" }` with appropriate HTTP status.

**Auth**


| Method | Path                 | Body                                     | Returns                                                 | Notes                                                             |
| ------ | -------------------- | ---------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- |
| POST   | `/api/auth/register` | `{email, username, nickname?, password}` | `{ uid, username, csrf_token }`                         | also logs in; `password` is hashed into `User.password_hash` only |
| POST   | `/api/auth/login`    | `{username_or_email, password}`          | `{ uid, username, csrf_token }`                         | sets session cookie                                               |
| POST   | `/api/auth/logout`   | —                                        | `{ ok: true }`                                          | clears session; requires session cookie + `X-CSRF-Token` (§7)     |
| GET    | `/api/auth/me`       | —                                        | `{ uid, username, nickname, email, csrf_token }` or 401 | FE on boot; refresh CSRF after reload                             |


**Auth — HTTP behavior (implementation detail, matches backend + `openapi.yaml`):**

- `**POST /api/auth/register`** returns `**201 Created**` on success.
- `**POST /api/auth/register**`, `**POST /api/auth/login**`, and `**GET /api/auth/me**` return `**503**` with `SERVICE_UNAVAILABLE` if the database pool is not configured (no `DATABASE_URL`).
- `**POST /api/auth/logout**`: CSRF runs in `**before_request**` **before** `@login_required`. No useful session → `**403`** `CSRF_FAILED` (including callers who sent **no** cookie — see `**openapi.yaml`**). Valid session but missing/wrong `**X-CSRF-Token**` → `**403**`. Valid cookie + valid CSRF + `**session['uid']**` → `**200**` `{ ok: true }`. If CSRF passes but `**uid**` is absent → `**401**` `UNAUTHORIZED` (unexpected for normal clients).

**Workspaces**


| Method | Path                                | Body / Query             | Returns                                 | Procedure                             |
| ------ | ----------------------------------- | ------------------------ | --------------------------------------- | ------------------------------------- |
| GET    | `/api/workspaces`                   | —                        | `[{wsid, wsname, role, joined_at}]`     | SELECT                                |
| POST   | `/api/workspaces`                   | `{wsname, description?}` | `{wsid}`                                | `sp_create_workspace`                 |
| GET    | `/api/workspaces/:wsid`             | —                        | `{wsid, wsname, description, role}`     | SELECT (auth gate: must be accepted)  |
| GET    | `/api/workspaces/:wsid/members`     | —                        | `[{uid, username, nickname, is_admin}]` | SELECT                                |
| POST   | `/api/workspaces/:wsid/invitations` | `{invitee_email}`        | `{ ok: true }`                          | `sp_invite_to_workspace` (admin only) |
| POST   | `/api/workspaces/:wsid/admins`      | `{target_uid}`           | `{ ok: true }`                          | `sp_promote_admin`                    |


**Workspaces — implementation notes (v1 backend):**

- `**joined_at`** on `GET /api/workspaces` is `**COALESCE(WorkspaceAccess.update_time, WorkspaceAccess.sent_time)**` for the caller’s **accepted** membership row.
- `**role`** is `**"admin"**` if the user appears in `**Admins**` for that workspace, else `**"member"**`.
- `**POST /api/workspaces**` returns `**201**` with `**{ wsid }**` on success.
- `**GET /api/workspaces/:wsid**` and `**GET .../members**`: if the caller has **no accepted membership**, respond `**404`** `NOT_FOUND` (same message whether the workspace id exists or not — avoids leaking membership).

Only **workspace admins** may call `POST /api/workspaces/:wsid/invitations`.

**Channels**


| Method | Path                                                | Body / Query                        | Returns                                        | Procedure                                                                             |
| ------ | --------------------------------------------------- | ----------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces/:wsid/channels`                    | —                                   | `[{cname, type, role}]` for channels I can see | SELECT                                                                                |
| POST   | `/api/workspaces/:wsid/channels`                    | See **Channel create bodies** below | `{cname, type}`                                | `sp_create_public_channel` / `sp_create_private_channel` / `sp_create_direct_channel` |
| GET    | `/api/workspaces/:wsid/channels/:cname`             | —                                   | `{cname, type, role}`                          | SELECT (auth gate: accepted member)                                                   |
| POST   | `/api/workspaces/:wsid/channels/:cname/invitations` | `{invitee_uid}`                     | `{ ok: true }`                                 | `sp_invite_to_channel`                                                                |


**Channel create bodies (locked)**

- **Public:** `{ "cname", "type": "public" }`
- **Private:** `{ "cname", "type": "private", "members": [<uid>, ...] }` — each listed user (and any semantics the SP defines for the creator) gets **pending** channel membership until they accept; creator is workspace **admin** per `sp_create_private_channel`.
- **Direct:** `{ "type": "direct", "other_uid": <int> }` — `cname` optional; if omitted, the server assigns a unique `cname` (implementation detail, must be stable for duplicates). Creates the `direct` channel and access rows per §6. **Do not** create a direct channel inside `sp_post_message`; creation is only through this `POST` (or a future explicit v2 helper), so posting logic stays one code path.

**Messages**


| Method | Path                                             | Body / Query            | Returns                                                   | Procedure         |
| ------ | ------------------------------------------------ | ----------------------- | --------------------------------------------------------- | ----------------- |
| GET    | `/api/workspaces/:wsid/channels/:cname/messages` | `?before_mid=&limit=50` | `[{mid, uid, username, content, sent_time}]` newest-first | SELECT            |
| POST   | `/api/workspaces/:wsid/channels/:cname/messages` | `{content}`             | `{mid, sent_time}`                                        | `sp_post_message` |


**Invitations (inbox)**


| Method | Path                         | Body / Query                                                                                              | Returns                                           | Procedure                     |
| ------ | ---------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------- |
| GET    | `/api/invitations`           | —                                                                                                         | `{workspace: [...], channel: [...]}` pending only | SELECT                        |
| POST   | `/api/invitations/workspace` | JSON object with keys `wsid`, `sent_time`, and `action` where `action` is the string `accept` or `reject` | `{ ok: true }`                                    | `sp_respond_workspace_invite` |
| POST   | `/api/invitations/channel`   | JSON object with keys `wsid`, `cname`, `sent_time`, and `action` (`accept` or `reject`)                   | `{ ok: true }`                                    | `sp_respond_channel_invite`   |


**Search**


| Method | Path                   | Query                | Returns                                                   | Procedure                         |
| ------ | ---------------------- | -------------------- | --------------------------------------------------------- | --------------------------------- |
| GET    | `/api/search/messages` | `?q=` (required), `wsid` (optional), `limit` (optional, default 50) | `[{mid, wsid, cname, uid, username, content, sent_time}]` | SELECT (access-controlled; see **Search scope** below) |


**Search scope**

- Query **`q`** is **required** (non-empty after trim); **`400`** if missing or whitespace-only.
- Query **`wsid`** is **optional**:
  - **Present:** search only in that workspace. Caller must have **accepted** `WorkspaceAccess` there; otherwise **`404`** `NOT_FOUND` (same pattern as workspace detail — no leak).
  - **Absent:** search across **every workspace** where the caller has **accepted** membership (“all workspaces” in the UI). Workspace membership is **never** read from the session cookie beyond **`session['uid']`**; the server resolves allowed workspaces from **`User`** + **`WorkspaceAccess`** (same joins as `GET /api/workspaces`).
- **`limit`** caps rows (server default **50**, max enforce as needed).

`q` uses `ILIKE '%q%'`. Each hit row includes **`wsid`** so the frontend can link to `/w/:wsid/:cname`. Index hint: `pg_trgm` is enabled in `init_db.sql`; a GIN index on `Message.content` is optional for larger datasets.

**Misc**


| Method | Path                | Body                     | Returns                                                            |
| ------ | ------------------- | ------------------------ | ------------------------------------------------------------------ |
| PATCH  | `/api/me`           | `{nickname?, password?}` | `{ ok: true }`                                                     |
| GET    | `/api/users/search` | `?q=`                    | `[{uid, username, nickname}]` (used by invite-by-username pickers) |


---

## 6 Stored procedures contract

Each procedure does its own authorization check and raises `EXCEPTION` on violation. The Flask layer translates those into HTTP 403/400. All procedures take `_caller_uid` as the first argument so the DB can see who is calling.

**Direct channels — posting while invite is pending (locked):** For `type = 'direct'`, until the invitee has **accepted** their `ChannelAccess` row, **only the DM initiator** (the user who called `sp_create_direct_channel`) may call `sp_post_message` for that channel. After acceptance, both accepted members follow the normal rule below.


| Name                          | Args                                             | Effect                                                                                                               | Auth check                                                                                                                                                                                                                                    |
| ----------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sp_create_workspace`         | `(_caller_uid, wsname, description)`             | INSERT `Workspace`; insert creator as accepted workspace member and admin per schema                                 | caller exists                                                                                                                                                                                                                                 |
| `sp_invite_to_workspace`      | `(_caller_uid, wsid, invitee_email)`             | INSERT `WorkspaceAccess` pending                                                                                     | **caller is workspace admin**                                                                                                                                                                                                                 |
| `sp_respond_workspace_invite` | `(_caller_uid, wsid, sent_time, action)`         | UPDATE row to accepted/rejected, set `update_time`                                                                   | caller's email matches the invite row                                                                                                                                                                                                         |
| `sp_create_public_channel`    | `(_caller_uid, wsid, cname)`                     | INSERT `Channel` + `ChannelAccess` self-accepted row for caller                                                      | caller is accepted workspace member                                                                                                                                                                                                           |
| `sp_create_private_channel`   | `(_caller_uid, wsid, cname, member_uids[])`      | INSERT `Channel`; caller (admin) accepted; **each** listed `member_uid` gets **pending** `ChannelAccess` from caller | caller is workspace **admin**                                                                                                                                                                                                                 |
| `sp_create_direct_channel`    | `(_caller_uid, wsid, other_uid, cname nullable)` | INSERT `Channel` `type='direct'`; caller **accepted**; `other_uid` row **pending** (inviter = caller)                | both UIDs are accepted workspace members; `other_uid != _caller_uid`                                                                                                                                                                          |
| `sp_invite_to_channel`        | `(_caller_uid, wsid, cname, invitee_uid)`        | INSERT `ChannelAccess` pending                                                                                       | caller is accepted channel member; invitee is workspace member                                                                                                                                                                                |
| `sp_respond_channel_invite`   | `(_caller_uid, wsid, cname, sent_time, action)`  | UPDATE `ChannelAccess` row                                                                                           | caller is the invitee                                                                                                                                                                                                                         |
| `sp_post_message`             | `(_caller_uid, wsid, cname, content)`            | INSERT `Message`                                                                                                     | caller may post: **default** — caller has **accepted** `ChannelAccess` for that channel. **Exception** — direct channel with pending other party: only the **initiator** (`_caller_uid` = inviter on the pending row) may post until resolved |
| `sp_promote_admin`            | `(_caller_uid, wsid, target_uid)`                | INSERT `Admins` (`ON CONFLICT DO NOTHING`)                                                                           | caller is admin; target is accepted workspace member                                                                                                                                                                                          |


After a direct-channel invitee **accepts**, both users are **accepted channel members** for posting and history (same rule as other channels).

Files: `db/procedures.sql` (idempotent, runs after `init_db.sql`) and a thin Python wrapper `**backend/app/procedures.py`** with one function per SP.

---

## 7 Auth & session model

- Login: server verifies password from the request against `User.password_hash`. On success writes `session['uid']`. Cookie is httpOnly, signed by Flask, lifetime 7 days.  
- Endpoints that require an authenticated user use `@login_required` (`401` without `session['uid']`). **Public (no login)** examples in v1: `/api/auth/register`, `/api/auth/login`, `/api/health`, `/api/docs`, `/api/openapi.yaml`.  
- CSRF: after login/register (and on each `GET /api/auth/me`), the JSON includes `**csrf_token`**. The client echoes it with header `**X-CSRF-Token**` on **every mutating request** (`POST`, `PUT`, `PATCH`, `DELETE`) under `/api/*`, except `**POST /api/auth/register`** and `**POST /api/auth/login**`. Server compares to `session['csrf_token']`.  
- **Middleware order:** CSRF runs **before** view-specific auth. See §5.2 note on `**POST /api/auth/logout`** when unauthenticated (`403` vs `401`).
- Logout clears the session.

The frontend on boot calls `GET /api/auth/me`. If 200, store user in context and skip login redirect; if **401** (or **503** if the API cannot reach the DB), route accordingly (login vs error).

---

## 8 Security checklist (must address in write-up)

1. **SQL injection**: all queries use psycopg2 parameter substitution `cur.execute("... %s ...", (val,))` or `cur.callproc('sp_...', (a,b))`. No f-string interpolation of user input into SQL, ever. Linter rule if possible.
2. **XSS**: React escapes plain text by default. **Markdown** (§13): the frontend must use a hardened renderer plus sanitization (e.g. DOMPurify on output, or a restricted Markdown subset). The server never renders HTML — only JSON.
3. **CSRF**: cookie-based session means CSRF is real. Token-in-header pattern as above.
4. **Auth bypass**: every read query also filters by the caller's accepted memberships. Don't trust the client to not request a workspace it isn't in.
5. **Password storage**: Werkzeug `**generate_password_hash(..., method='pbkdf2:sha256')`** into `User.password_hash`; verify with `**check_password_hash**`. Never log plaintext passwords.
6. **Session fixation**: on login/register success the backend `**session.clear()`** then sets `**uid**` and a fresh `**csrf_token**`; **flask-session** issues a new server-side session id so the browser cookie points at a new session store entry.
7. **Rate limiting**: skip for v1; mention as future work.

---

## 9 Concurrency / transactions

Each SP runs in its own implicit transaction (PostgreSQL default). Multi-statement SPs (e.g. `sp_create_workspace` does 3 inserts) are naturally atomic.

Read endpoints don't need explicit transactions (single SELECT, READ COMMITTED is fine).

The interesting case: two users accept the same channel invitation simultaneously, or two admins promote each other at the same moment. Both are handled by:

- composite primary keys (duplicate inserts fail with 23505  
- `SELECT ... FOR UPDATE` in the SPs that read-then-write  
- the FE catching unique-violation errors and showing a friendly "already done" message

Document in the write-up: "we use READ COMMITTED  row-level locks where needed; the schema's PK constraints are the last line of defense against double-writes."

---

## 10 Project structure

snickr/

├── README.md

├── feature_doc.md         (this file)

├── docs/                   write-up drafts, diagrams

├── db/

│   ├── init_db.sql         schema (existing)

│   ├── procedures.sql      stored procedures (new)

│   ├── sample_data.sql     test data (existing)

│   └── reset.sh            psql -f init_db.sql, procedures.sql, sample_data.sql

├── backend/

│   ├── pyproject.toml

│   ├── .env.example

│   └── app/

│       ├── **init**.py     create_app()

│       ├── config.py

│       ├── db.py           connection pool

│       ├── auth.py         login/register/logout  decorators

│       ├── routes/

│       │   ├── workspaces.py

│       │   ├── channels.py

│       │   ├── messages.py

│       │   ├── invitations.py

│       │   └── search.py

│       └── procedures.py   thin wrappers for each SP

└── frontend/

```
├── package.json

├── vite.config.ts

├── tsconfig.json

├── .env.example

├── index.html

└── src/

    ├── main.tsx

    ├── App.tsx

    ├── api.ts          fetch wrapper, types

    ├── auth/           context, hooks

    ├── pages/          one file per route

    ├── components/     shared UI

    └── hooks/          useWorkspaces(), useMessages(), etc.
```

---

## 11 Division of work

**Backend person** owns:

- `db/`, `backend/`  
- All stored procedures  their tests (a `test_procedures.sql` script with should-pass and should-fail assertions)  
- All `/api/`* endpoints  
- Auth, session, CSRF, password hashing  
- README section "How to run the backend"  
- Write-up sections: schema design, procedures, SQL injection, concurrency

**Frontend person** owns:

- `frontend/`  
- All pages, components, routing  
- API client (`api.ts`) — typed against the contract in section 5.2  
- Form validation, error toasts, loading states  
- README section "How to run the frontend"  
- Write-up sections: UI design, page tour with screenshots, XSS, UX decisions

**Both own** (must pair on these):

- This feature doc — any changes go through both  
- `init_db.sql`  sample data  
- The first end-to-end auth flow (register → login → see dashboard) to validate the contract works  
- The final integration session before demo  
- Write-up sections: architecture, security overview

---

## 12 Milestones

Today is 2026-04-29. Submission May 8 (10 days).


| Day            | Backend                                                                                                | Frontend                                     |
| -------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| Apr 29 (today) | review feature doc, finalize stack                                                                     | review feature doc, scaffold Vite app        |
| Apr 30         | `procedures.sql` for `sp_create_workspace`, `sp_post_message`, `sp_invite_to_workspace` auth endpoints | login register pages, `api.ts`, auth context |
| May 1          | workspace channel endpoints, all create-channel SPs                                                    | dashboard workspace home page                |
| May 2          | message endpoints paginated list query                                                                 | channel page (message list composer)         |
| May 3          | invitations endpoints respond SPs                                                                      | invitations inbox page, accept/reject        |
| May 4          | search endpoint admin endpoints                                                                        | search page, admin panel, member directory   |
| May 5          | end-to-end integration day, fix bugs together                                                          | same                                         |
| May 6          | write-up drafting (split per section 11)                                                               | same                                         |
| May 7          | polish, populate sample data, demo rehearsal                                                           | same                                         |
| May 8          | submission demo                                                                                        | submission demo                              |


Slip allowed: cut features 14-17 (nice-to-have) before cutting required features.

---

## 13 Locked product decisions (kickoff)

These are **final for v1**; implement procedures and routes to match. If anything here changes, update this section and notify frontend.

1. **Private channels:** Every non-admin user added via `members` gets `**pending`** `ChannelAccess` until they **accept** (or reject). No auto-accepted members except the creating admin flow defined in §6.
2. **Direct channels — creation (single backend rule):** The client creates a DM by calling `POST /api/workspaces/:wsid/channels` with `{ "type": "direct", "other_uid": ... }` (see §5.2). The server must **not** create a direct channel inside `sp_post_message` so message posting stays one behavioral path.
3. **Direct channels — invites:** The **other** user is `**pending`** until accept; see §6 for `ChannelAccess` rows.
4. **Direct channels — posting while pending:** Only the **DM initiator** may send messages until the invitee **accepts**. After both are accepted, normal “accepted member may post” applies.
5. **Search:** `GET /api/search/messages` accepts optional **`wsid`**. With **`wsid`**, results are limited to that workspace (caller must be an accepted member). Without **`wsid`**, results span **all workspaces** where the caller is an accepted member. Allowed workspaces are determined from the DB using **`session['uid']`** — **not** a cached workspace list in the session (see §5.2 **Search scope**).
6. **Workspace invitations:** Only **workspace admins** may invite by email (`sp_invite_to_workspace`).
7. **Invitation expiry / retract:** **No automatic expiry** in v1. **Admin retraction** of a pending workspace invite is **deferred to v2** (no API in v1); an admin may issue a **new** invite row (new `sent_time`) if they need to “re-send.”
8. **Markdown:** **In scope.** `Message.content` may contain Markdown. **Server:** store and return UTF-8 text only (same `content` column and constraints). **Client:** render with a safe Markdown pipeline and sanitization (see §8 XSS).

Lock these before writing the corresponding stored procedures; if a procedure would contradict this list, fix the procedure or update this section first.