// Typed API client for snickr.
// All calls go to /api/* which Vite proxies to localhost:5000 in dev.
// Credentials (session cookie) are always included.
// Non-GET requests automatically attach the CSRF token.

// ── Types ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  uid: number;
  username: string;
  nickname: string;
  email: string;
}

export interface WorkspaceSummary {
  wsid: number;
  wsname: string;
  description?: string;
  role: "admin" | "member";
  joined_at: string;
}

export interface WorkspaceDetail {
  wsid: number;
  wsname: string;
  description?: string;
  role: "admin" | "member";
}

export interface WorkspaceMember {
  uid: number;
  username: string;
  nickname: string;
  is_admin: boolean;
}

export interface ChannelMember {
  uid: number;
  username: string;
  nickname: string;
  is_owner: boolean;
}

export interface ChannelSummary {
  cname: string;
  type: "public" | "private" | "direct";
}

export interface ApiMessage {
  mid: number;
  uid: number;
  username: string;
  content: string;
  sent_time: string;
}

export type InvStatus = "pending" | "accepted" | "rejected";

export interface PendingWorkspaceInv {
  wsid: number;
  wsname: string;
  inviter_username: string;
  sent_time: string;
  status: InvStatus;
  update_time?: string;
}

export interface PendingChannelInv {
  wsid: number;
  wsname: string;
  cname: string;
  inviter_username: string;
  sent_time: string;
  status: InvStatus;
  update_time?: string;
}

export interface PendingInvitations {
  workspace: PendingWorkspaceInv[];
  channel: PendingChannelInv[];
}

export interface SearchResult {
  mid: number;
  wsid: number;
  cname: string;
  uid: number;
  username: string;
  content: string;
  sent_time: string;
}

export interface UserResult {
  uid: number;
  username: string;
  nickname: string;
}

// ── Error class ───────────────────────────────────────────────────────────────

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

// ── CSRF token (stored in memory, set after login/register) ──────────────────

let _csrf = "";

export function setCsrfToken(t: string) {
  _csrf = t;
}

// ── Base fetch wrapper ────────────────────────────────────────────────────────

async function apiFetch<T = unknown>(url: string, opts: RequestInit = {}): Promise<T> {
  const method = (opts.method ?? "GET").toUpperCase();
  const headers: Record<string, string> = {
    ...(opts.headers as Record<string, string>),
  };

  if (opts.body != null) headers["Content-Type"] = "application/json";
  if (method !== "GET" && _csrf) headers["X-CSRF-Token"] = _csrf;

  const res = await fetch(url, { ...opts, credentials: "include", headers });

  if (!res.ok) {
    let msg = res.statusText;
    let code: string | undefined;
    try {
      const body = await res.json();
      msg = body.error ?? msg;
      code = body.code;
    } catch {
      // non-JSON error body, use statusText
    }
    throw new ApiError(res.status, msg, code);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Check current session. Returns user or throws 401.
 *  Also refreshes the in-memory CSRF token from the response — backend re-issues
 *  `csrf_token` on every /me call (see feature_doc §7), and without this the
 *  token stays empty after a page reload, so any subsequent write would 403. */
export async function authMe() {
  const data = await apiFetch<AuthUser & { csrf_token?: string }>("/api/auth/me");
  if (data.csrf_token) setCsrfToken(data.csrf_token);
  return data;
}

/** Login. Returns user + csrf_token. */
export async function authLogin(username_or_email: string, password: string) {
  const data = await apiFetch<AuthUser & { csrf_token: string }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username_or_email, password }),
  });
  setCsrfToken(data.csrf_token);
  return data;
}

/** Register. Returns user + csrf_token (also logs in). */
export async function authRegister(
  email: string,
  username: string,
  password: string,
  nickname?: string
) {
  const data = await apiFetch<AuthUser & { csrf_token: string }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, username, password, nickname }),
  });
  setCsrfToken(data.csrf_token);
  return data;
}

/** Logout. Clears the session cookie server-side. */
export async function authLogout() {
  await apiFetch("/api/auth/logout", { method: "POST" });
  setCsrfToken("");
}

// ── Workspaces ────────────────────────────────────────────────────────────────

/** All workspaces the current user belongs to. */
export function getWorkspaces() {
  return apiFetch<WorkspaceSummary[]>("/api/workspaces");
}

/** Detail for one workspace (includes `role` so UI can check admin). */
export function getWorkspace(wsid: number) {
  return apiFetch<WorkspaceDetail>(`/api/workspaces/${wsid}`);
}

/** Create a workspace. Returns { wsid }. */
export function createWorkspace(wsname: string, description?: string) {
  return apiFetch<{ wsid: number }>("/api/workspaces", {
    method: "POST",
    body: JSON.stringify({ wsname, description }),
  });
}

/** All accepted members of a workspace. */
export function getWorkspaceMembers(wsid: number) {
  return apiFetch<WorkspaceMember[]>(`/api/workspaces/${wsid}/members`);
}

/** Invite someone to a workspace by email (admin only). */
export function inviteToWorkspace(wsid: number, invitee_email: string) {
  return apiFetch<{ ok: true }>(`/api/workspaces/${wsid}/invitations`, {
    method: "POST",
    body: JSON.stringify({ invitee_email }),
  });
}

/** Promote a workspace member to admin (admin only). */
export function promoteAdmin(wsid: number, target_uid: number) {
  return apiFetch<{ ok: true }>(`/api/workspaces/${wsid}/admins`, {
    method: "POST",
    body: JSON.stringify({ target_uid }),
  });
}

/** Admin removes a workspace member (soft delete; see feature_doc §13 #10). */
export function removeWorkspaceMember(wsid: number, target_uid: number) {
  return apiFetch<{ ok: true }>(
    `/api/workspaces/${wsid}/members/${target_uid}`,
    { method: "DELETE" },
  );
}

// ── Channels ──────────────────────────────────────────────────────────────────

/** Channels visible to the current user in a workspace. */
export function getChannels(wsid: number) {
  return apiFetch<ChannelSummary[]>(`/api/workspaces/${wsid}/channels`);
}

/** Create a channel in a workspace. Body shape varies by type (feature_doc §5.2):
 *  - public:  { cname, type: "public" }
 *  - private: { cname, type: "private", members: [<uid>...] }  (members get pending invites)
 *  - direct:  { type: "direct", other_uid, cname? }            (cname optional — server may assign)
 *  `members` is interpreted as: private → invitee list; direct → `[other_uid]`.
 */
export function createChannel(
  wsid: number,
  cname: string,
  type: "public" | "private" | "direct",
  members?: number[]
) {
  const body: Record<string, unknown> =
    type === "direct"
      ? { type, other_uid: members?.[0], cname }
      : type === "private"
        ? { cname, type, members }
        : { cname, type };
  return apiFetch<{ cname: string; type: string }>(`/api/workspaces/${wsid}/channels`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

/** Members who have accepted an invitation to a specific channel. */
export function getChannelMembers(wsid: number, cname: string) {
  return apiFetch<ChannelMember[]>(`/api/workspaces/${wsid}/channels/${cname}/members`);
}

/** Invite a workspace member to a channel. */
export function inviteToChannel(wsid: number, cname: string, invitee_uid: number) {
  return apiFetch<{ ok: true }>(`/api/workspaces/${wsid}/channels/${cname}/invitations`, {
    method: "POST",
    body: JSON.stringify({ invitee_uid }),
  });
}

/**
 * Join a public channel as the current user.
 *
 * Dedicated backend endpoint (sp_join_public_channel); inserts a self-accepted
 * ChannelAccess row for the caller. Public channels only — private/direct
 * still go through the invite/accept flow.
 */
export function joinChannel(wsid: number, cname: string) {
  return apiFetch<{ ok: true }>(
    `/api/workspaces/${wsid}/channels/${cname}/join`,
    { method: "POST" },
  );
}

// ── Messages ──────────────────────────────────────────────────────────────────

/** Fetch messages (newest-first from backend — UI can reverse). */
export function getMessages(wsid: number, cname: string, before_mid?: number, limit = 50) {
  const p = new URLSearchParams({ limit: String(limit) });
  if (before_mid != null) p.set("before_mid", String(before_mid));
  return apiFetch<ApiMessage[]>(`/api/workspaces/${wsid}/channels/${cname}/messages?${p}`);
}

/** Post a message to a channel. */
export function sendMessage(wsid: number, cname: string, content: string) {
  return apiFetch<{ mid: number; sent_time: string }>(
    `/api/workspaces/${wsid}/channels/${cname}/messages`,
    { method: "POST", body: JSON.stringify({ content }) }
  );
}

// ── Invitations ───────────────────────────────────────────────────────────────

/**
 * Invitations (workspace + channel) for the current user.
 * Default = pending only. Pass include="all" to also see history (accepted/rejected).
 */
export function getInvitations(include: "pending" | "all" = "pending") {
  const p = include === "all" ? "?include=all" : "";
  return apiFetch<PendingInvitations>(`/api/invitations${p}`);
}

/** Accept or reject a workspace invitation. */
export function respondWorkspaceInv(wsid: number, sent_time: string, action: "accept" | "reject") {
  return apiFetch<{ ok: true }>("/api/invitations/workspace", {
    method: "POST",
    body: JSON.stringify({ wsid, sent_time, action }),
  });
}

/** Accept or reject a channel invitation. */
export function respondChannelInv(
  wsid: number,
  cname: string,
  sent_time: string,
  action: "accept" | "reject"
) {
  return apiFetch<{ ok: true }>("/api/invitations/channel", {
    method: "POST",
    body: JSON.stringify({ wsid, cname, sent_time, action }),
  });
}

// ── Search ────────────────────────────────────────────────────────────────────

/** Full-text search across messages the user can see. wsid scopes to one workspace. */
export function searchMessages(q: string, wsid?: number, limit = 50) {
  const p = new URLSearchParams({ q, limit: String(limit) });
  if (wsid != null) p.set("wsid", String(wsid));
  return apiFetch<SearchResult[]>(`/api/search/messages?${p}`);
}

// ── Profile ───────────────────────────────────────────────────────────────────

/** Update the current user's nickname and/or password. */
export function updateMe(patch: { nickname?: string; password?: string; current_password?: string }) {
  return apiFetch<{ ok: true }>("/api/me", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

// ── User search ───────────────────────────────────────────────────────────────

/** Typeahead for invite pickers. */
export function searchUsers(q: string) {
  return apiFetch<UserResult[]>(`/api/users/search?q=${encodeURIComponent(q)}`);
}
