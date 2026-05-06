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
| GET    | /api/workspaces/:wsid/channels/:cname/members         | —          | [{uid, username, nickname, is_owner}]              | sp_list_channel_members    |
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


| Layer              | Choice                                                            | Notes                                                                        |
| ------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Frontend framework | React 18 TypeScript                                               | strict mode on                                                               |
| Build tool         | Vite 5                                                            | `vite.config.ts` proxies `/api` to `localhost:5000` in dev                   |
| UI library         | Mantine v7                                                        | `@mantine/core`, `@mantine/hooks`, `@mantine/form`, `@mantine/notifications` |
| Routing            | React Router v6                                                   | data routers, loaders optional                                               |
| Server state       | TanStack Query v5                                                 | one `queryClient` in `main.tsx`                                              |
| Forms              | Mantine `useForm` (or react-hook-form zod)                        | pick one and stick to it                                                     |
| HTTP               | native `fetch` wrapped in `api.ts`                                | `credentials: 'include'`, throws on non-2xx                                  |
| Backend framework  | Flask 3                                                           | `app/__init__.py` factory pattern                                            |
| DB driver          | psycopg2-binary                                                   | use a `psycopg2.pool.SimpleConnectionPool`                                   |
| Session            | Flask server-side session via `flask-session` (filesystem in dev) | `SESSION_COOKIE_HTTPONLY=True`, `SAMESITE=Lax`, `SECURE` only in prod        |
| CSRF               | flask-wtf or hand-rolled token in cookie header                   | required because cookie auth                                                 |
| Password           | `bcrypt` via `werkzeug.security.generate_password_hash`           | `pbkdf2:sha256:600000` is fine                                               |
| DB                 | PostgreSQL 15                                                     | dev: shared Neon free tier; demo: local                                      |
| Lint/format        | eslint prettier (FE), black ruff (BE)                             | non-negotiable, saves merge pain                                             |


If you swap anything, swap it in this section first so we have a single source of truth.

---

## 3 Schema revisions to Project 1

Locked-in changes already in `init_db.sql`:

- `Channel.type` is a CHECK enum of `('public','private','direct')`  
- `Message.sent_time DEFAULT CURRENT_TIMESTAMP`  
- `Message.content` non-empty after trim

Proposed additions for Project 2 (decide before backend starts coding auth):

- `User.password` already exists. Confirm we store **only** the bcrypt hash, never the plaintext. Rename to `password_hash` if it makes the intent clearer.  
- —use sort by name instead of timestamp  easy for user to find the channel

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
7. As a workspace member I can invite other people (by email) to the workspace.  not allowed or should be conditional ( for simplicity we can keep this limited to only admins)
8. As any member of a public channel I can invite other workspace members to that channel.
9. As an invitee I can accept or reject pending invitations (workspace-level and channel-level).
10. As a channel member I can post a message to that channel.
11. As a channel member I can browse the message history.
12. As a user I can search messages I have access to by keyword.
13. As an admin I can promote another workspace member to admin.

Out of scope: realtime push (no websockets), file upload, threading, emoji reactions, mobile app, mobile-responsive polish beyond what Mantine gives for free.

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


| Method | Path                 | Body                                     | Returns                                     | Notes               |
| ------ | -------------------- | ---------------------------------------- | ------------------------------------------- | ------------------- |
| POST   | `/api/auth/register` | `{email, username, nickname?, password}` | `{ uid, username, nickname, email, csrf_token }`                         | INSERT User; auto-login        |
| POST   | `/api/auth/login`    | `{username_or_email, password}`          | `{ uid, username, nickname, email, csrf_token }`                         | SELECT + verify bcrypt; set session cookie |
| POST   | `/api/auth/logout`   | —                                        | `{ ok: true }`                              | clears session      |
| GET    | `/api/auth/me`       | —                                        | `{ uid, username, nickname, email }` or 401 | used by FE on boot  |


**Workspaces**


| Method | Path                                | Body / Query             | Returns                                 | Procedure                            |
| ------ | ----------------------------------- | ------------------------ | --------------------------------------- | ------------------------------------ |
| GET    | `/api/workspaces`                   | —                        | `[{wsid, wsname, description?, role, joined_at}]`     | SELECT joined+sorted by wsname asc                               |
| POST   | `/api/workspaces`                   | `{wsname, description?}` | `{wsid}`                                | `sp_create_workspace`                |
| GET    | `/api/workspaces/:wsid`             | —                        | `{wsid, wsname, description?, role}`     | SELECT (auth gate: must be accepted) |
| GET    | `/api/workspaces/:wsid/members`     | —                        | `[{uid, username, nickname, is_admin}]` | SELECT                               |
| POST   | `/api/workspaces/:wsid/invitations` | `{invitee_email}`        | `{ ok: true }`                          | `sp_invite_to_workspace`             |
| POST   | `/api/workspaces/:wsid/admins`      | `{target_uid}`           | `{ ok: true }`                          | `sp_promote_admin`                   |


**Channels**


| Method | Path                                                | Body / Query                     | Returns                                        | Procedure                                                                             |
| ------ | --------------------------------------------------- | -------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces/:wsid/channels`                    | —                                | `[{cname, type}]` for channels I can see | SELECT (only channels caller is accepted in)                                                                                |
| POST   | `/api/workspaces/:wsid/channels`                    | `{cname, type, members?: uid[]}` | `{cname, type}`                                | `sp_create_public_channel` / `sp_create_private_channel` / `sp_create_direct_channel` |                                               |
| POST   | `/api/workspaces/:wsid/channels/:cname/invitations` | `{invitee_uid}`                  | `{ ok: true }`                                 | `sp_invite_to_channel`                                                                |
| GET    | `/api/workspaces/:wsid/channels/:cname/members`         | —          | `[{uid, username, nickname, is_owner}]`             | sp_list_channel_members    |

**Messages**


| Method | Path                                             | Body / Query            | Returns                                                   | Procedure         |
| ------ | ------------------------------------------------ | ----------------------- | --------------------------------------------------------- | ----------------- |
| GET    | `/api/workspaces/:wsid/channels/:cname/messages` | `?before_mid=&limit=50` | `[{mid, uid, username, content, sent_time}]` newest-first | SELECT            |
| POST   | `/api/workspaces/:wsid/channels/:cname/messages` | `{content}`             | `{mid, sent_time}`                                        | `sp_post_message` |


**Invitations (inbox)**


| Method | Path                         | Body / Query                        | Returns                                           | Procedure                   |
| ------ | ---------------------------- | ----------------------------------- | ------------------------------------------------- | --------------------------- |
| GET    | `/api/invitations`           | ?include=pending|all (default: pending)                                   | { workspace: [{ wsid, wsname, inviter_username, sent_time, status, update_time? }], channel: [{ wsid, wsname, cname, inviter_username, sent_time, status, update_time? }] } | SELECT                      |
| POST   | `/api/invitations/workspace` | `{wsid, sent_time, action: "accept" | "reject"}`                                        | `{ ok: true }`              |
| POST   | `/api/invitations/channel`   | `{wsid, cname, sent_time, action}`  | `{ ok: true }`                                    | `sp_respond_channel_invite` |


**Search**


| Method | Path                   | Query                | Returns                                                   | Procedure                         |
| ------ | ---------------------- | -------------------- | --------------------------------------------------------- | --------------------------------- |
| GET    | `/api/search/messages` | `?q=&wsid=&limit=50` (wsid omitted = all accessible workspaces) | `[{mid, wsid, cname, uid, username, content, sent_time}]` | SELECT (uses access-control join) |


`q` uses `ILIKE '%q%'`. Index hint: `pg_trgm` already enabled in `init_db.sql`, so a GIN index on `Message.content` would make this fast if the dataset grew. For demo it's optional.  
When wsid = none, means search in all workspaces this user can access to, otherwise just search the certain workspace.

**Misc**


| Method | Path                | Body                     | Returns                                                            |
| ------ | ------------------- | ------------------------ | ------------------------------------------------------------------ |
| PATCH  | `/api/me`           | `{nickname?, password?}` | `{ ok: true }`                                                     |
| GET    | `/api/users/search` | `?q=`                    | `[{uid, username, nickname}]` (used by invite-by-username pickers) |


---

## 6 Stored procedures contract

Each procedure does its own authorization check and raises `EXCEPTION` on violation. The Flask layer translates those into HTTP 403/400. All procedures take `_caller_uid` as the first argument so the DB can see who is calling.


| Name                          | Args                                            | Effect                                                                          | Auth check                                                                              |
| ----------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `sp_create_workspace`         | `(_caller_uid, wsname, description)`            | INSERT Workspace WorkspaceAccess self-row Admins self-row                       | caller exists                                                                           |
| `sp_invite_to_workspace`      | `(_caller_uid, wsid, invitee_email)`            | INSERT WorkspaceAccess pending                                                  | caller is admin OR accepted member (per our spec interpretation)                        |
| `sp_respond_workspace_invite` | `(_caller_uid, wsid, sent_time, action)`        | UPDATE row to accepted/rejected, set updatetime                                 | caller's email matches the row                                                          |
| `sp_create_public_channel`    | `(_caller_uid, wsid, cname)`                    | INSERT Channel ChannelAccess self-row                                           | caller is accepted member of workspace                                                  |
| `sp_create_private_channel`   | `(_caller_uid, wsid, cname, member_uids[])`     | INSERT Channel ChannelAccess for each member as accepted (or pending — discuss) | caller is admin                                                                         |
| `sp_create_direct_channel`    | `(_caller_uid, wsid, other_uid)`                | INSERT Channel type='direct' 2 ChannelAccess accepted rows                      | both users are workspace members                                                        |
| `sp_invite_to_channel`        | `(_caller_uid, wsid, cname, invitee_uid)`       | INSERT ChannelAccess pending                                                    | caller is accepted member of channel; invitee is workspace member (FE may also enforce) |
| `sp_respond_channel_invite`   | `(_caller_uid, wsid, cname, sent_time, action)` | UPDATE ChannelAccess row                                                        | caller is the invitee                                                                   |
| `sp_post_message`             | `(_caller_uid, wsid, cname, content)`           | INSERT Message                                                                  | caller is accepted member of channel                                                    |
| `sp_promote_admin`            | `(_caller_uid, wsid, target_uid)`               | INSERT Admins (ON CONFLICT DO NOTHING)                                          | caller is admin; target is member                                                       |


Files: backend exposes `procedures.sql` (idempotent, runs after `init_db.sql`) and a thin Python wrapper module `backend/app/db/procedures.py` with one function per SP.

---

## 7 Auth & session model

- Login: server verifies bcrypt(plaintext, storedhash). On success writes `session['uid']`. Cookie is httpOnly, signed by Flask, lifetime 7 days.  
- Every API endpoint except `/api/auth/{register,login}` requires `session['uid']` set; an `@login_required` decorator handles this and returns 401 otherwise.  
- CSRF: generate a token at login, send to FE in JSON, FE stores in memory and echoes via `X-CSRF-Token` header on every non-GET. Server compares to `session['csrf_token']`. (Or use flask-wtf's `CSRFProtect`; same idea.)  
- Logout clears the session.

The frontend on boot calls `GET /api/auth/me`. If 200, store user in context and skip login redirect; if 401, route to `/login`.

---

## 8 Security checklist (must address in write-up)

1. **SQL injection**: all queries use psycopg2 parameter substitution `cur.execute("... %s ...", (val,))` or `cur.callproc('sp_...', (a,b))`. No f-string interpolation of user input into SQL, ever. Linter rule if possible.
2. **XSS**: React escapes by default. Markdown rendering (if added) passes through DOMPurify. Server never renders HTML — only JSON.
3. **CSRF**: cookie-based session means CSRF is real. Token-in-header pattern as above.
4. **Auth bypass**: every read query also filters by the caller's accepted memberships. Don't trust the client to not request a workspace it isn't in.
5. **Password storage**: bcrypt with werkzeug default rounds. Never logged.
6. **Session fixation**: regenerate session id on login.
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

├── featuredoc.md          (this file)

├── docs/                   write-up drafts, diagrams

├── db/

│   ├── initdb.sql         schema (existing)

│   ├── procedures.sql      stored procedures (new)

│   ├── sampledata.sql     test data (existing)

│   └── reset.sh            psql f initdb.sql  procedures.sql  sampledata.sql

├── backend/

│   ├── pyproject.toml

│   ├── .env.example

│   └── app/

│       ├── init.py     createapp()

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
| May 6          | write-up drafting (split per section 11                                                                | same                                         |
| May 7          | polish, populate sample data, demo rehearsal                                                           | same                                         |
| May 8          | submission demo                                                                                        | submission demo                              |


Slip allowed: cut features 14-17 (nice-to-have) before cutting required features.

---

## 13 Open questions to resolve in the kickoff meeting

- Private channel: do non-creator members get added as `accepted` immediately (admin-curated) or as `pending` (must accept)?  - decision: must accept 
- Direct channel: is it created on first message ("DM Bob" creates the channel implicitly) or is there a "Start DM" button on the workspace page?  - i think DM Bob can create channel implicitly but the other person must accept the invite even if it is a direct channe;
- Search: workspace-scoped only, or global across all my workspaces by default?  - workspace scope only for now
- Invitation expiry: do pending invitations older than X days get auto-rejected? (Project 1 query c.4 just lists them; the UI can do the same.)  - no expire so far. But admin can retract invite and send it again
- Markdown messages: in scope or out? - how difficult is this to implement?

Lock these before backend writes the corresponding procedure.  
