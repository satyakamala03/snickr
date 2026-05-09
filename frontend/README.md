# snickr UI

Frontend prototype for snickr (CS6083 Project #2). Pure React + TypeScript +
Mantine, no backend — all data lives in `src/data.ts` and is mutated in
memory so the UI feels alive.

## Run

```bash
cd snickr-frontend
npm install
npm run dev
```

Then open http://localhost:5173. Any email/password works (prototype only).

## Routes

| Path | Page |
|---|---|
| `/auth` | Login / register (tabs) |
| `/dashboard` | Workspaces sorted alphabetically |
| `/w/:wsid` | Redirects to the first alphabetical channel |
| `/w/:wsid/:cname` | Channel view: messages + composer + member rail |
| `/w/:wsid/admin-settings` | Admin panel: invite + promote |
| `/invitations` | Inbox of pending workspace + channel invites |
| `/search` | Keyword search across accessible messages |
| `/me` | Profile: nickname + password + log out |
| `*` | 404 |

All authenticated routes bounce unauthenticated visitors to
`/auth?next=<encodedPath>`.

## Project structure

```
src/
├── App.tsx                # router
├── main.tsx               # MantineProvider + AuthProvider boot
├── theme.ts               # indigo theme + raw color palette
├── auth.tsx               # AuthProvider + RequireAuth
├── data.ts                # types, fixtures, in-memory CRUD
├── utils.ts               # color hashing, time formatting, sort helpers
├── components/
│   ├── Avatar.tsx
│   ├── WorkspaceRail.tsx
│   └── WorkspaceSidebar.tsx
├── layouts/
│   ├── RailLayout.tsx
│   └── WorkspaceLayout.tsx
└── pages/
    ├── AuthPage.tsx
    ├── DashboardPage.tsx
    ├── ChannelPage.tsx
    ├── AdminPage.tsx
    ├── SearchPage.tsx
    ├── ProfilePage.tsx
    ├── InvitationsPage.tsx
    └── NotFoundPage.tsx
```

## Wiring up the backend later

When `data.ts` is replaced with real API calls, only these functions need to
swap implementation:

- `myWorkspaces(uid)` → `GET /api/workspaces`
- `myChannels(uid, wsid)` → `GET /api/workspaces/:wsid/channels`
- `channelMessages(wsid, cname)` → `GET /api/workspaces/:wsid/channels/:cname/messages`
- `pendingInvitations(uid)` → `GET /api/invitations`
- `searchMessages(uid, q)` → `GET /api/search/messages?q=`
- `postMessage`, `respondInvitation`, `createWorkspace`, `createChannel`,
  `promoteAdmin`, `updateNickname` → corresponding `POST` / `PATCH` endpoints
  hitting the matching stored procedure on the backend.

Pages and components don't talk to fixtures directly anywhere except the
selectors above, so the swap is contained.
