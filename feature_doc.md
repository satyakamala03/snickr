# snickr — Feature & API Contract (Project 2)

**Status**: v1 — API contract matches `backend/openapi.yaml`, `backend/app/routes/`, and `db/procedures.sql`. Anything marked TBD must be decided together before that endpoint is implemented.

**Submission**: Course deliverables per instructor (README, this doc, write-up, demo). Apply `db/init_db.sql` (or equivalent), `db/migration_add_removed_status_workspace_channel_access.sql` when upgrading an old DB, then `db/procedures.sql`.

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

  schema (Project 1, revised) — write paths via `db/procedures.sql` (`CREATE OR REPLACE FUNCTION sp_*`); reads use parameterized SQL in Flask routes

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
- `WorkspaceAccess.status` and `ChannelAccess.status` use `CHECK (status IN ('pending','accepted','rejected','removed'))` — **`removed`** supports workspace-member soft-delete. Existing reads that filter `status = 'accepted'` stay correct. New installs: `init_db.sql`. Existing DBs: `db/migration_add_removed_status_workspace_channel_access.sql` once.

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
6. As any two users in the same workspace I can start a **direct message** thread with immediate two-way chat (no DM invite step; see §12).
7. As a **workspace admin** I can invite other people (by email) to the workspace.
8. As any member of a public channel I can invite other workspace members to that channel.
9. As an invitee I can accept or reject pending invitations (**workspace** and **non-direct channel** invites—there is no DM-level invite flow; see §12).
10. As a channel member I can post a message to that channel.
11. As a channel member I can browse the message history.
12. As a user I can search messages I have access to by keyword, scoped to **one workspace** or **all my workspaces** (see §12).
13. As an admin I can promote another workspace member to admin.
14. As a **workspace admin** I can remove a **non-admin** member from the workspace (soft delete; see §5.2 `DELETE .../members/:uid` and §6 `sp_remove_workspace_member`).

Out of scope: realtime push (no websockets), file upload, threading, emoji reactions, mobile app, mobile-responsive polish beyond what Mantine gives for free.

**In scope for messages:** Markdown in `Message.content` (see §12). Frontend must render with a safe pipeline (e.g. sanitize or trusted subset); server stores and returns plain UTF-8 strings only.

---

## 5 URL plan

### 5.1 Frontend routes (React Router)

Default view after login is the workspace-name ascending


| Path                                | Page                                                           | Auth                    |
| ----------------------------------- | -------------------------------------------------------------- | ----------------------- |
| `/`                                 | redirects to `/dashboard` if logged in else `/login`           | —                       |
| `/auth`                             | Registration and login form                                    | public                  |
| `/invite-to-wsid=:wsid-(inviteeid)` | Certain invitation, accept/reject buttons                      | required                |
| `/w/:wsid/:cname`                   | Channel view: message list composer                            | required channel access |
| `/w/:wsid/admin-settings`           | Admin panel: promote, view all members                         | required admin          |
| `/search`                           | Message search (workspace dropdown **or** all workspaces; see §12) | required                |
| `/me`                               | Profile: change nickname, password                             | required                |
| `*`                                 | 404 page                                                       | —                       |


All `/w/...` URLs are bookmarkable. Hitting one without auth bounces to `/login?next=<encodedPath>`.

### 5.2 Backend API endpoints

All endpoints prefixed with `/api`. JSON in, JSON out. Errors are `{ "error": "human-readable", "code": "ERR_CODE" }` with appropriate HTTP status.

**Auth**


| Method | Path                 | Body                                     | Returns                                                 | Notes                                                                                                   |
| ------ | -------------------- | ---------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| POST   | `/api/auth/register` | `{email, username, nickname?, password}` | `{ uid, username, csrf_token }`                         | also logs in; `password` is hashed into `User.password_hash` only (PBKDF2-SHA256 via Werkzeug — see §2) |
| POST   | `/api/auth/login`    | `{username_or_email, password}`          | `{ uid, username, csrf_token }`                         | verifies hash with `check_password_hash`; sets session cookie                                           |
| POST   | `/api/auth/logout`   | —                                        | `{ ok: true }`                                          | clears session; requires session cookie + `X-CSRF-Token` (§7)                                           |
| GET    | `/api/auth/me`       | —                                        | `{ uid, username, nickname, email, csrf_token }` or 401 | FE on boot; refresh CSRF after reload                                                                   |


**Auth — HTTP behavior (implementation detail, matches backend + `openapi.yaml`):**

- `**POST /api/auth/register`** returns `**201 Created`** on success.
- `**POST /api/auth/register`**, `**POST /api/auth/login`**, and `**GET /api/auth/me**` return `**503**` with `SERVICE_UNAVAILABLE` if the database pool is not configured (no `DATABASE_URL`).
- `**POST /api/auth/logout**`: CSRF runs in `**before_request**` **before** `@login_required`. No useful session → `**403`** `CSRF_FAILED` (including callers who sent **no** cookie — see `**openapi.yaml`**). Valid session but missing/wrong `**X-CSRF-Token`** → `**403**`. Valid cookie + valid CSRF + `**session['uid']**` → `**200**` `{ ok: true }`. If CSRF passes but `**uid**` is absent → `**401**` `UNAUTHORIZED` (unexpected for normal clients).

**Note (team discussion):** Returning `**nickname`** and `**email`** from `**register`** / `**login`** as well would avoid an extra `**/me`** round-trip; current v1 backend omits them on those two responses—extend OpenAPI + handlers together if the frontend wants parity with that idea.

**Workspaces**


| Method | Path                                | Body / Query             | Returns                                           | Procedure                                                                                                                              |
| ------ | ----------------------------------- | ------------------------ | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces`                   | —                        | `[{wsid, wsname, description?, role, joined_at}]` | SELECT; sorted by `**wsname`** ascending. Each row includes `**description`** from `Workspace.description` (**JSON `null`** if unset). |
| POST   | `/api/workspaces`                   | `{wsname, description?}` | `{wsid}`                                          | `sp_create_workspace`                                                                                                                  |
| GET    | `/api/workspaces/:wsid`             | —                        | `{wsid, wsname, description?, role}`              | SELECT (auth gate: must be accepted)                                                                                                   |
| GET    | `/api/workspaces/:wsid/members`     | —                        | `[{uid, username, nickname, is_admin}]`           | SELECT                                                                                                                                 |
| POST   | `/api/workspaces/:wsid/invitations` | `{invitee_email}`        | `{ ok: true }`                                    | `sp_invite_to_workspace` (admin only)                                                                                                  |
| POST   | `/api/workspaces/:wsid/admins`      | `{target_uid}`           | `{ ok: true }`                                    | `sp_promote_admin`                                                                                                                     |
| DELETE | `/api/workspaces/:wsid/members/:uid` | —                        | `{ ok: true }`                                    | `sp_remove_workspace_member` (workspace **admin** only; CSRF). `uid` = member to remove. **403** `FORBIDDEN`: caller not admin, or target is admin. **400** `VALIDATION_ERROR`: cannot remove yourself. **404** `NOT_FOUND`: target not an accepted member (same body if wsid/uid invalid or already removed — no leak). |


**Workspaces — implementation notes (v1 backend):**

- `**joined_at`** on `GET /api/workspaces` is `**COALESCE(WorkspaceAccess.update_time, WorkspaceAccess.sent_time)`** for the caller’s **accepted** membership row.
- `**description`** on each list row matches `**GET /api/workspaces/:wsid`** (same column); omit on create via `**POST /api/workspaces**` → `**null**` in list responses.
- `**role`** is `**"admin"`** if the user appears in `**Admins`** for that workspace, else `**"member"`**.
- `**POST /api/workspaces`** returns `**201**` with `**{ wsid }**` on success. The procedure also creates default public channel `**general**` (creator has self-accepted `ChannelAccess`), so `**GET .../channels**` immediately lists it—do not POST-create `**general**` again (duplicate name → `**400**`).
- **Existing DBs** created before this behavior: run `**SELECT sp_backfill_workspace_general_channels();`** once (SQL migration / psql) so legacy workspaces get `**general`** + bootstrap access for the workspace’s earliest admin row (`Admins` ordered by `sent_time`). Idempotent: workspaces that already have `**general**` (case-insensitive name) are skipped.
- `**GET /api/workspaces/:wsid**` and `**GET .../members**`: if the caller has **no accepted membership**, respond `**404`** `NOT_FOUND` (same message whether the workspace id exists or not — avoids leaking membership).

Only **workspace admins** may call `POST /api/workspaces/:wsid/invitations` or `DELETE /api/workspaces/:wsid/members/:uid`.

**`DELETE /api/workspaces/:wsid/members/:uid` (admin remove member, soft delete):**

- Requires session + `X-CSRF-Token` (§7). Caller must be workspace **admin** (`Admins`).
- `:uid` must be a currently **accepted** workspace member; otherwise `404 NOT_FOUND` (same response whether the user never existed in the workspace or was already removed — no leak).
- Caller **cannot remove themselves**: `400 VALIDATION_ERROR`. Workspaces are not left admin-less by accident; if the last admin needs to leave, that flow is deferred to v2.
- Target **must not be a workspace admin**: `403 FORBIDDEN` (see §13 #10). All admins are peers — no admin can remove another admin in v1.
- On success: returns `200 { ok: true }`. The target user is **immediately** absent from every workspace-scoped read endpoint (members, channels, channel-members, messages, search) because all reads already filter `status = 'accepted'` — no frontend cache invalidation logic is required beyond the standard `reload()` after the call. See §13 #10 for the exact cascade.
- Re-inviting a removed user is allowed without any special path: an admin issues a new `POST /api/workspaces/:wsid/invitations` with their email. The new pending row is independent of the historical `'removed'` row. The old row is **not** revived — they accept the new one normally.

**Channels**


| Method | Path                                                | Body / Query                      | Returns                                  | Procedure                                                                               |
| ------ | --------------------------------------------------- | --------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces/:wsid/channels`                    | —                                 | `[{cname, type}]` for channels I can see | SELECT (`**public`** channels **or** channels with caller **accepted** `ChannelAccess`) |
| POST   | `/api/workspaces/:wsid/channels`                    | See **Channel POST bodies** below | `{cname, type}`                          | `sp_create_public_channel` / `sp_create_private_channel` / `sp_create_direct_channel`   |
| POST   | `/api/workspaces/:wsid/channels/:cname/join`        | —                                 | `{ ok: true }`                           | `sp_join_public_channel` (**public** only; CSRF)                                        |
| POST   | `/api/workspaces/:wsid/channels/:cname/invitations` | `{invitee_uid}`                   | `{ ok: true }`                           | `sp_invite_to_channel`                                                                  |
| GET    | `/api/workspaces/:wsid/channels/:cname/members`     | —                                 | `[{uid, username, nickname, is_owner}]`  | `sp_list_channel_members` (**404** if no accepted channel access)                       |


**Channel detail:** There is **no** aggregate `**GET .../channels/:cname`** (metadata-only) in v1. The SPA loads `**GET .../channels/:cname/messages`** after picking `**cname`** (+ `**type**` from `**GET .../channels**`) from the sidebar. Use `**GET .../channels/:cname/members**` for the member list (`**is_owner**`: matches `**Channel.created_by_uid**` — the user who created the channel; not workspace admins and not users who only self-joined a public channel).

**Channel POST bodies** (locked with §12)

- **Public:** `{ "cname", "type": "public" }` — `**general`** is reserved by `**sp_create_workspace`** for new workspaces (already exists); choose another name or rely on the default channel only.
- **Private:** `{ "cname", "type": "private", "members": [<uid>, ...] }` — added members are **pending** until accept (§12 #1; `sp_create_private_channel` in §6).
- **Direct:** `{ "type": "direct", "other_uid": <int> [, "cname"?] }` — `**other_uid` required**; `**cname` optional** (server may assign if omitted). **No** DM invite / accept step; both users are active participants immediately (§12).

**Messages**


| Method | Path                                             | Body / Query            | Returns                                                   | Procedure                                                                                                   |
| ------ | ------------------------------------------------ | ----------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| GET    | `/api/workspaces/:wsid/channels/:cname/messages` | `?before_mid=&limit=50` | `[{mid, uid, username, content, sent_time}]` newest-first | SELECT (**404** without accepted `ChannelAccess`). **Public:** first-time members still use `**POST .../join**` before reading/posting; users who **rejoined** the workspace after removal get prior `ChannelAccess` restored to **`accepted`** on workspace invite accept (`sp_respond_workspace_invite`)—see §12 #11. |
| POST   | `/api/workspaces/:wsid/channels/:cname/messages` | `{content}`             | `{mid, sent_time}`                                        | `sp_post_message` — on **`direct`** channels, **400** unless exactly two **accepted** channel participants each with **accepted** workspace membership (§12 #4; §6). |


**Invitations (inbox)**


| Method | Path                         | Body / Query                        | Returns                | Procedure                                                                                                                                                                   |
| ------ | ---------------------------- | ----------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/invitations`           | ?include=pending                    | all (default: pending) | { workspace: [{ wsid, wsname, inviter_username, sent_time, status, update_time? }], channel: [{ wsid, wsname, cname, inviter_username, sent_time, status, update_time? }] } |
| POST   | `/api/invitations/workspace` | `{wsid, sent_time, action: "accept" | "reject"}`             | `{ ok: true }`                                                                                                                                                              |
| POST   | `/api/invitations/channel`   | `{wsid, cname, sent_time, action}`  | `{ ok: true }`         | `sp_respond_channel_invite`                                                                                                                                                 |


**Invitations — scope:** Inbox covers **workspace** invites and **channel** (e.g. private/public) invites with a pending `ChannelAccess` row. **Direct channels do not use this accept/reject flow** (§12).

**Search**


| Method | Path                   | Query                                                                             | Returns                                                   | Procedure                       |
| ------ | ---------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------- |
| GET    | `/api/search/messages` | `q` (**required**), `wsid` (**optional**), `limit` (**optional**, default capped) | `[{mid, wsid, cname, uid, username, content, sent_time}]` | SELECT (access-controlled; §12) |


**Search behavior** (matches §12): `**q`** non-empty after trim or `**400`**. `**wsid`** present → search that workspace only; caller must have accepted `WorkspaceAccess` or `**404**` `NOT_FOUND` (no leak). `**wsid`** omitted → all workspaces where the caller is accepted. Allowed workspaces from `**session['uid']`** via DB joins—not session-only cache. `**q**` matches with `ILIKE '%q%'`. Index: `pg_trgm` in `init_db.sql`; optional GIN on `Message.content` for scale.

**Misc**


| Method | Path               | Body | Returns | Notes |
| ------ | ------------------ | ---- | ------- | ----- |
| GET    | `/api/health`      | —    | JSON status | Liveness; no auth. |
| GET    | `/api/openapi.yaml` | —  | OpenAPI 3 spec | No auth. |
| GET    | `/api/docs`        | —    | Swagger UI HTML | No auth. |
| PATCH  | `/api/me`          | `{nickname?, password?, current_password?}` | `{ ok: true }` | Session + CSRF (§7). |


`**PATCH /api/me`:** Requires session + `**X-CSRF-Token`** (§7). At least one of `**nickname`** or `**password**` must be present. Omitted fields are unchanged. `**nickname**`: string or JSON `**null**` — trimmed; empty string clears nickname (`**NULL**` in DB); max length **100** (matches `**User.nickname`**). `**password`**: new password (non-empty after trim); `**current_password**` is required whenever `**password**` is sent and must match the stored hash (`**401**` `INVALID_CREDENTIALS` if not). Password hashing matches register (**PBKDF2-SHA256** via Werkzeug). Username/email cannot be changed here. If the user row is missing (deleted account), session is cleared and `**401`** `USER_NOT_FOUND` — same spirit as `**GET /api/auth/me`**.

**Member pickers (DM / private channel):** The SPA lists `**GET /api/workspaces/:wsid/members`** (`[{uid, username, nickname, is_admin}]`) for small workspaces; no separate global user-search endpoint in v1.

**§5.2 note:** Channel list / invitation table shapes grew from `**origin/main`**; Channel POST bodies, direct-channel semantics, and Search rows/text are aligned with **§12**. **§12** + **§6** are authoritative for behavior; `**backend/openapi.yaml`** is maintained to match §5.2 (prefer OpenAPI + running backend on conflict until reconciled).

---

## 6 Stored procedures contract

Each procedure does its own authorization check and raises `EXCEPTION` on violation. The Flask layer translates those into HTTP 403/400. All procedures take `_caller_uid` as the first argument so the DB can see who is calling.

**Direct channels (see §12):** DMs have **no** pending invitee; **both** users are **accepted** channel members from creation. Posting uses the same **accepted** `ChannelAccess` rule as other channels—no initiator-only exception.


| Name                                     | Args                                             | Effect                                                                                                                                                                                                                                                                                     | Auth check                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sp_create_workspace`                    | `(_caller_uid, wsname, description)`             | INSERT `Workspace`; creator accepted `WorkspaceAccess` + `Admins`; INSERT `Channel` `**general`** (`public`) + creator self-accepted `ChannelAccess`                                                                                                                                       | caller exists                                                                                                                                                                                                                                                                                                                                                     |
| `sp_backfill_workspace_general_channels` | `()`                                             | For each workspace with no channel named `**general`** (case-insensitive), INSERT that channel + bootstrap `ChannelAccess` for `Admins.admin_id` with smallest `sent_time`                                                                                                                 | **none** — invoke manually as a one-time migration (`SELECT sp_backfill_workspace_general_channels();` returns count patched)                                                                                                                                                                                                                                     |
| `sp_invite_to_workspace`                 | `(_caller_uid, wsid, invitee_email)`             | INSERT `WorkspaceAccess` pending                                                                                                                                                                                                                                                           | **caller is workspace admin**                                                                                                                                                                                                                                                                                                                                     |
| `sp_respond_workspace_invite`            | `(_caller_uid, wsid, sent_time, action)`         | UPDATE row to accepted/rejected; on **accept**, other pending `(wsid, invitee_email)` → **rejected**; `**UPDATE` all `ChannelAccess` for this user in this workspace from `removed` → `accepted`** (public, private, DM — rejoin restores prior participation)                             | caller's email matches the invite row                                                                                                                                                                                                                                                                                                                             |
| `sp_create_public_channel`               | `(_caller_uid, wsid, cname)`                     | INSERT `Channel` + `ChannelAccess` self-accepted row for caller                                                                                                                                                                                                                            | caller is accepted workspace member                                                                                                                                                                                                                                                                                                                               |
| `sp_join_public_channel`                 | `(_caller_uid, wsid, cname)`                     | INSERT self-accepted `ChannelAccess` for caller on an existing `**public`** channel; no-op if already accepted                                                                                                                                                                             | caller is accepted workspace member; channel exists and `type='public'`                                                                                                                                                                                                                                                                                           |
| `sp_create_private_channel`              | `(_caller_uid, wsid, cname, member_uids[])`      | INSERT `Channel`; **creator** (`_caller_uid`) **accepted** on create; **each** listed `member_uid` gets **pending** `ChannelAccess` from creator                                                                                                                                           | **caller is accepted workspace member** (any member may create; not limited to workspace admins)                                                                                                                                                                                                                                                                  |
| `sp_create_direct_channel`               | `(_caller_uid, wsid, other_uid, cname nullable)` | If a **direct** `Channel` already exists for the resolved `cname` (default `dm-w{wsid}-u…-u…` or supplied name), **reactivate** `removed` `ChannelAccess` for the pair to `**accepted`** and return that `cname`; else **INSERT** `Channel` + **accepted** rows for both users immediately | both UIDs are accepted workspace members; `other_uid != _caller_uid`                                                                                                                                                                                                                                                                                              |
| `sp_list_channel_members`                | `(_caller_uid, wsid, cname)`                     | SETOF `**accepted`** `ChannelAccess` participants; `**is_owner`** iff `**uid = Channel.created_by_uid**` (creator; not every self-join row)                                                                                                                                                | caller is accepted workspace member **with accepted** `ChannelAccess` for this channel; Flask `**404`** on failure                                                                                                                                                                                                                                                |
| `sp_invite_to_channel`                   | `(_caller_uid, wsid, cname, invitee_uid)`        | INSERT `ChannelAccess` pending                                                                                                                                                                                                                                                             | **public:** caller is accepted workspace member; **private:** caller is workspace **admin** or **channel creator** (bootstrap `ChannelAccess`); invitee is accepted workspace member, not self; cannot invite if invitee already has **accepted** membership or a **pending** invite (same channel); not `direct`                                                 |
| `sp_respond_channel_invite`              | `(_caller_uid, wsid, cname, sent_time, action)`  | UPDATE `ChannelAccess` row                                                                                                                                                                                                                                                                 | caller is the invitee                                                                                                                                                                                                                                                                                                                                             |
| `sp_post_message`                        | `(_caller_uid, wsid, cname, content)`            | INSERT `Message`                                                                                                                                                                                                                                                                           | caller has **accepted** `ChannelAccess`; caller is **accepted** workspace member; for `**direct`** channels only: exactly **two** distinct users have **accepted** `ChannelAccess` on that channel **and** each has **accepted** workspace membership (otherwise posting `**400`**) — prevents solo posting in a DM while the other party is out of the workspace |
| `sp_promote_admin`                       | `(_caller_uid, wsid, target_uid)`                | INSERT `Admins` (`ON CONFLICT DO NOTHING`)                                                                                                                                                                                                                                                 | caller is admin; target is accepted workspace member                                                                                                                                                                                                                                                                                                              |
| `sp_remove_workspace_member`             | `(_caller_uid, _wsid, _target_uid)`              | Soft-remove: target's **accepted** `WorkspaceAccess` → **`removed`**; all their `ChannelAccess` in `_wsid` with `status <> 'removed'` → **`removed`**; does not mutate `Admins`, `User`, `Message`, or `Channel`                                                                                | caller exists; caller is admin; target ≠ caller; target not admin; target has **accepted** workspace row (`ROW_COUNT` guard on first `UPDATE`)                                                                                                                                                                                                                                                                                                                                                    |


Files: `db/procedures.sql` (idempotent, runs after `init_db.sql`) and a thin Python wrapper `**backend/app/procedures.py`** with one function per SP.

---

## 7 Auth & session model

- Login: server verifies password from the request against `User.password_hash`. On success writes `session['uid']`. Cookie is httpOnly, signed by Flask, lifetime 7 days.  
- Endpoints that require an authenticated user use `@login_required` (`401` without `session['uid']`). **Public (no login)** examples in v1: `/api/auth/register`, `/api/auth/login`, `/api/health`, `/api/docs`, `/api/openapi.yaml`.  
- CSRF: after login/register (and on each `GET /api/auth/me`), the JSON includes `**csrf_token`**. The client echoes it with header `**X-CSRF-Token`** on every mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) under `/api/*`, except `**POST /api/auth/register**` and `**POST /api/auth/login**`. Server compares to `session['csrf_token']`.  
- **Middleware order:** CSRF runs **before** view-specific auth. See §5.2 note on `**POST /api/auth/logout`** when unauthenticated (`403` vs `401`).
- Logout clears the session.

The frontend on boot calls `GET /api/auth/me`. If 200, store user in context and skip login redirect; if **401** (or **503** if the API cannot reach the DB), route accordingly (login vs error).

---

## 8 Security checklist (must address in write-up)

1. **SQL injection**: all queries use psycopg2 parameter substitution `cur.execute("... %s ...", (val,))` or `cur.callproc('sp_...', (a,b))`. No f-string interpolation of user input into SQL, ever. Linter rule if possible.
2. **XSS**: React escapes plain text by default. **Markdown** (§12): the frontend must use a hardened renderer plus sanitization (e.g. DOMPurify on output, or a restricted Markdown subset). The server never renders HTML — only JSON.
3. **CSRF**: cookie-based session means CSRF is real. Token-in-header pattern as above.
4. **Auth bypass**: every read query also filters by the caller's accepted memberships. Don't trust the client to not request a workspace it isn't in.
5. **Password storage**: Werkzeug `**generate_password_hash(..., method='pbkdf2:sha256')`** into `User.password_hash`; verify with `**check_password_hash`**. Never log plaintext passwords.
6. **Session fixation**: on login/register success the backend `**session.clear()`** then sets `**uid`** and a fresh `**csrf_token`**; **flask-session** issues a new server-side session id so the browser cookie points at a new session store entry.
7. **Rate limiting**: skip for v1; mention as future work.

---

## 9 Concurrency / transactions

Each SP runs in its own implicit transaction (PostgreSQL default). Multi-statement SPs (e.g. `sp_create_workspace` chains several inserts) are naturally atomic.

Read endpoints don't need explicit transactions (single `SELECT`, **READ COMMITTED** is fine).

Write SPs rely on **primary keys**, **`UPDATE … WHERE status = …`** predicates, and (where documented) **`GET DIAGNOSTICS … ROW_COUNT`** to detect no-op or concurrent races—e.g. `sp_remove_workspace_member` and `sp_respond_workspace_invite`. The schema’s **unique constraints** are the last line of defense against duplicate inserts (`23505`). v1 SPs do **not** use `SELECT … FOR UPDATE` row locks.

Document in the write-up: isolation level, which operations are idempotent, and how the UI surfaces `400` / `404` / unique violations.

---

## 10 Project structure

snickr/

├── README.md

├── feature_doc.md         (this file)

├── docs/                   write-up drafts, diagrams

├── db/

│   ├── init_db.sql         schema (existing)

│   ├── procedures.sql      stored procedures (new)

│   ├── migration_add_removed_status_workspace_channel_access.sql  one-time DDL for `removed` status (existing DBs)

│   ├── sample_data.sql     test data (existing)

│   └── reset.sh            psql -f init_db.sql, procedures.sql, sample_data.sql (run migration when upgrading old DBs)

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

**Backend** owns:

- `db/`, `backend/`  
- All stored procedures and their automated tests (`backend/tests/` pytest); optional SQL harness scripts if the team adds them  
- All `/api/`* endpoints  
- Auth, session, CSRF, password hashing  
- README section "How to run the backend"  
- Write-up sections: schema design, procedures, SQL injection, concurrency

**Frontend** owns:

- `frontend/`  
- All pages, components, routing  
- API client (`api.ts`) — typed against the contract in section 5.2  
- Form validation, error toasts, loading states  
- README section "How to run the frontend"  
- Write-up sections: UI design, page tour with screenshots, XSS, UX decisions

**Both own**:

- This feature doc — any changes go through both  
- `init_db.sql`  sample data  
- The first end-to-end auth flow (register → login → see dashboard) to validate the contract works  
- The final integration session before demo  
- Write-up sections: architecture, security overview

---

## 12 Locked product decisions

These are **final for v1**; implement procedures and routes to match. If anything here changes, update this section and notify frontend.

1. **Private channels:** **Any accepted workspace member** may create a private channel (not limited to workspace admins). The **creator** is **accepted** on the channel immediately. Every **other** user listed in `members` gets `**pending`** `ChannelAccess` until they **accept** (or reject).
2. **Direct channels — UX (no DM invite flow):** A workspace member finds another member (e.g. via user search), starts a DM, and **both users can read and post immediately** in that chat. There is **no** separate DM-level invitation, inbox accept/reject, or pending state for the receiver—replies work like a normal two-person thread as soon as the DM exists.
3. **Direct channels — creation (backend rule):** The client still creates the DM through `POST /api/workspaces/:wsid/channels` with `{ "type": "direct", "other_uid": ... }` (see §5.2). The server must **not** create a direct channel inside `sp_post_message`; creation stays one explicit path and posting uses the same rules as other channels once the DM exists.
4. **Direct channels — membership:** On creation, **both** users must be modeled as **accepted** channel participants immediately (e.g. two **accepted** `ChannelAccess` rows, or equivalent). `sp_post_message` requires the caller’s **accepted** channel access; for `**direct`** channels it additionally requires **exactly two** distinct **accepted** channel participants **and** each must be an **accepted** workspace member (so neither party can post in the DM while the other is out of the workspace — details in **§5.2** Messages row and **§6** `sp_post_message` / `sp_respond_workspace_invite`).
5. **Search — UX:** Message search is scoped in the UI by a **workspace dropdown**: the user picks **one workspace** they belong to **or** chooses **all workspaces** (search across every workspace where they have accepted membership).
6. **Search — API:** Same rules as **§5.2 Search** / `**GET /api/search/messages`**: `**q`** required (non-empty after trim → `**400**` if invalid); optional `**wsid**` (`**404**` if caller lacks accepted access to that workspace); omit `**wsid**` → all accepted workspaces; derive workspaces from `**session['uid']**` via DB joins only (no session-only workspace cache).
7. **Workspace invitations:** Only **workspace admins** may invite by email (`sp_invite_to_workspace`).
8. **Invitation expiry / retract:** **No automatic expiry** in v1. **Admin retraction** of a pending workspace invite is **deferred to v2** (no API in v1); an admin may issue a **new** invite row (new `sent_time`) if they need to “re-send.”
9. **Markdown:** **In scope.** `Message.content` may contain Markdown. **Server:** store and return UTF-8 text only (same `content` column and constraints). **Client:** render with a safe Markdown pipeline and sanitization (see §8 XSS).
10. **Remove workspace member:** A workspace **admin** may soft-remove a **non-admin** member via **`DELETE /api/workspaces/:wsid/members/:uid`** (`sp_remove_workspace_member`, CSRF). Does not delete `User`, `Message`, `Channel`, or `Admins`; sets target **`WorkspaceAccess`** and all their **`ChannelAccess`** in that workspace to **`removed`**. Cannot remove self or another admin. GitHub: [issue #14](https://github.com/satyakamala03/snickr/issues/14).
11. **Rejoin after removal:** When the removed user **accepts** a workspace invite, **`sp_respond_workspace_invite`** flips their **`removed` → `accepted`** on **every** `ChannelAccess` row in that workspace (public, private, DM) so prior channels work again without separate public **join** or private re-invite for those rows. **`sp_create_direct_channel`** may still reactivate an existing direct `Channel` by resolved `cname` (name collision / client path).
12. **Remove member — UI only:** The SPA (e.g. Admin settings) may show confirm + **Remove** only when `isAdmin && !member.is_admin && member.uid !== currentUser.uid`; all other rules are enforced in **`sp_remove_workspace_member`** and the Flask error mapping — do not duplicate business logic in the route.
