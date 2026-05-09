// Typed API client for snickr.
// All calls go to /api/* which Vite proxies to the Flask dev server (see vite.config.ts).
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

function mergeHeaders(init: HeadersInit | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (init == null) return out;
  new Headers(init).forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

function isUnsafeMethod(method: string) {
  return !["GET", "HEAD", "OPTIONS"].includes(method);
}

// ── Base fetch wrapper ────────────────────────────────────────────────────────

async function apiFetch<T = unknown>(
  url: string,
  opts: RequestInit = {},
  allowCsrfRetry = true
): Promise<T> {
  const method = (opts.method ?? "GET").toUpperCase();
  const headers = mergeHeaders(opts.headers);

  if (opts.body != null) headers["Content-Type"] = "application/json";
  if (isUnsafeMethod(method) && _csrf) headers["X-CSRF-Token"] = _csrf;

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
    const err = new ApiError(res.status, msg, code);
    if (
      allowCsrfRetry &&
      err.status === 403 &&
      code === "CSRF_FAILED" &&
      isUnsafeMethod(method)
    ) {
      try {
        await authMe();
      } catch {
        throw err;
      }
      return apiFetch<T>(url, opts, false);
    }
    throw err;
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Check current session. Returns user or throws 401. Syncs CSRF from the server for subsequent mutating requests. */
export async function authMe(): Promise<AuthUser> {
  const data = await apiFetch<AuthUser & { csrf_token: string }>("/api/auth/me");
  setCsrfToken(data.csrf_token);
  const { csrf_token: _csrfToken, ...user } = data;
  return user;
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
  const email = invitee_email.trim().toLowerCase();
  return apiFetch<{ ok: true }>(`/api/workspaces/${wsid}/invitations`, {
    method: "POST",
    body: JSON.stringify({ invitee_email: email }),
  });
}

/** Promote a workspace member to admin (admin only). */
export function promoteAdmin(wsid: number, target_uid: number) {
  return apiFetch<{ ok: true }>(`/api/workspaces/${wsid}/admins`, {
    method: "POST",
    body: JSON.stringify({ target_uid }),
  });
}

// ── Channels ──────────────────────────────────────────────────────────────────

/** Channels visible to the current user in a workspace. */
export function getChannels(wsid: number) {
  return apiFetch<ChannelSummary[]>(`/api/workspaces/${wsid}/channels`);
}

/** Create a channel in a workspace. */
export function createChannel(
  wsid: number,
  cname: string,
  type: "public" | "private" | "direct",
  members?: number[]
) {
  return apiFetch<{ cname: string; type: string }>(`/api/workspaces/${wsid}/channels`, {
    method: "POST",
    body: JSON.stringify({ cname, type, members }),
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
 * Reuses the invitation flow: self-invite (inviter == invitee) then immediately
 * accept it with the current timestamp, so the user ends up as an accepted member.
 */
export async function joinChannel(wsid: number, cname: string, self_uid: number) {
  await inviteToChannel(wsid, cname, self_uid);
  const sent_time = new Date().toISOString();
  await respondChannelInv(wsid, cname, sent_time, "accept");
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
