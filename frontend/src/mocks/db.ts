// In-memory fake database for MSW handlers.
// Mirrors the seed data from the old data.ts.

export interface User {
  uid: number;
  email: string;
  username: string;
  nickname: string;
  password: string; // stored as plaintext only in mock
}

export interface Workspace {
  wsid: number;
  wsname: string;
  description: string;
}

export interface WorkspaceAccess {
  inviter_uid: number;
  invitee_email: string;
  wsid: number;
  sent_time: string;
  status: "pending" | "accepted" | "rejected";
}

export interface Channel {
  cname: string;
  wsid: number;
  type: "public" | "private" | "direct";
}

export interface ChannelAccess {
  inviter_id: number;
  invitee_id: number;
  cname: string;
  wsid: number;
  sent_time: string;
  status: "pending" | "accepted" | "rejected";
}

export interface Message {
  mid: number;
  cname: string;
  wsid: number;
  uid: number;
  content: string;
  sent_time: string;
}

export interface Admin {
  admin_id: number;
  wsid: number;
  grantor_id: number;
}

// ── Seed data ─────────────────────────────────────────────────────────────────

export const users: User[] = [
  { uid: 1, email: "you@acme.co", username: "you", nickname: "You", password: "password" },
  { uid: 2, email: "alex@acme.co", username: "alex", nickname: "Alex Rivera", password: "password" },
  { uid: 3, email: "mira@designguild.io", username: "mira", nickname: "Mira Chen", password: "password" },
  { uid: 4, email: "jordan@indie.dev", username: "jordan", nickname: "Jordan Park", password: "password" },
  { uid: 5, email: "sam@acme.co", username: "sam", nickname: "Sam Lee", password: "password" },
  { uid: 6, email: "kai@acme.co", username: "kai", nickname: "Kai Wong", password: "password" },
  { uid: 7, email: "lou@designguild.io", username: "lou", nickname: "Lou Martin", password: "password" },
  { uid: 8, email: "noor@designguild.io", username: "noor", nickname: "Noor Patel", password: "password" },
  { uid: 9, email: "rin@indie.dev", username: "rin", nickname: "Rin Tanaka", password: "password" },
];

export const workspaces: Workspace[] = [
  { wsid: 1, wsname: "Acme HQ", description: "Main company workspace" },
  { wsid: 2, wsname: "Design Guild", description: "Cross-company design community" },
  { wsid: 3, wsname: "Indie Devs", description: "Side-project chatter" },
];

export const wsAccess: WorkspaceAccess[] = [
  // Acme HQ
  { inviter_uid: 1, invitee_email: "you@acme.co", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 1, invitee_email: "alex@acme.co", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 1, invitee_email: "sam@acme.co", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 1, invitee_email: "kai@acme.co", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 1, invitee_email: "mira@designguild.io", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  // Design Guild
  { inviter_uid: 3, invitee_email: "you@acme.co", wsid: 2, sent_time: "2026-04-22 09:00", status: "accepted" },
  { inviter_uid: 3, invitee_email: "mira@designguild.io", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 3, invitee_email: "lou@designguild.io", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 3, invitee_email: "noor@designguild.io", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  // Indie Devs
  { inviter_uid: 4, invitee_email: "you@acme.co", wsid: 3, sent_time: "2026-04-26 09:00", status: "pending" },
  { inviter_uid: 4, invitee_email: "jordan@indie.dev", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_uid: 4, invitee_email: "rin@indie.dev", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
];

export const admins: Admin[] = [
  { admin_id: 1, wsid: 1, grantor_id: 1 },
  { admin_id: 2, wsid: 1, grantor_id: 1 },
  { admin_id: 3, wsid: 2, grantor_id: 3 },
  { admin_id: 4, wsid: 3, grantor_id: 4 },
];

export const channels: Channel[] = [
  { cname: "design-review", wsid: 1, type: "public" },
  { cname: "engineering", wsid: 1, type: "public" },
  { cname: "general", wsid: 1, type: "public" },
  { cname: "random", wsid: 1, type: "public" },
  { cname: "leadership", wsid: 1, type: "private" },
  { cname: "product-strategy", wsid: 1, type: "private" },
  { cname: "alex-you", wsid: 1, type: "direct" },
  { cname: "critiques", wsid: 2, type: "public" },
  { cname: "general", wsid: 2, type: "public" },
  { cname: "general", wsid: 3, type: "public" },
  { cname: "show-and-tell", wsid: 3, type: "public" },
];

export const chAccess: ChannelAccess[] = [
  // Acme HQ — design-review
  { inviter_id: 1, invitee_id: 1, cname: "design-review", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 2, cname: "design-review", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 3, cname: "design-review", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  // engineering
  { inviter_id: 1, invitee_id: 1, cname: "engineering", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 2, cname: "engineering", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 5, cname: "engineering", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 6, cname: "engineering", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  // general
  { inviter_id: 1, invitee_id: 1, cname: "general", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 2, cname: "general", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 5, cname: "general", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 6, cname: "general", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 3, cname: "general", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  // random — public channel that "you" (uid=1) has NOT joined; used to demo the join-overlay UI.
  { inviter_id: 2, invitee_id: 2, cname: "random", wsid: 1, sent_time: "2026-04-02 09:00", status: "accepted" },
  { inviter_id: 2, invitee_id: 5, cname: "random", wsid: 1, sent_time: "2026-04-02 09:00", status: "accepted" },
  { inviter_id: 2, invitee_id: 6, cname: "random", wsid: 1, sent_time: "2026-04-02 09:00", status: "accepted" },
  // leadership
  { inviter_id: 1, invitee_id: 1, cname: "leadership", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 2, cname: "leadership", wsid: 1, sent_time: "2026-04-29 09:00", status: "accepted" },
  // product-strategy (private, owned by alex uid=2, you uid=1 is a member)
  { inviter_id: 2, invitee_id: 2, cname: "product-strategy", wsid: 1, sent_time: "2026-04-20 10:00", status: "accepted" },
  { inviter_id: 2, invitee_id: 1, cname: "product-strategy", wsid: 1, sent_time: "2026-04-20 10:01", status: "accepted" },
  { inviter_id: 2, invitee_id: 5, cname: "product-strategy", wsid: 1, sent_time: "2026-04-20 10:01", status: "accepted" },
  // alex-you DM
  { inviter_id: 1, invitee_id: 1, cname: "alex-you", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 1, invitee_id: 2, cname: "alex-you", wsid: 1, sent_time: "2026-04-01 09:00", status: "accepted" },
  // Design Guild
  { inviter_id: 3, invitee_id: 1, cname: "critiques", wsid: 2, sent_time: "2026-04-29 12:00", status: "pending" },
  { inviter_id: 3, invitee_id: 3, cname: "critiques", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 7, cname: "critiques", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 8, cname: "critiques", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 1, cname: "general", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 3, cname: "general", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 7, cname: "general", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 3, invitee_id: 8, cname: "general", wsid: 2, sent_time: "2026-04-01 09:00", status: "accepted" },
  // Indie Devs
  { inviter_id: 4, invitee_id: 4, cname: "general", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 4, invitee_id: 9, cname: "general", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 4, invitee_id: 4, cname: "show-and-tell", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
  { inviter_id: 4, invitee_id: 9, cname: "show-and-tell", wsid: 3, sent_time: "2026-04-01 09:00", status: "accepted" },
];

export const messages: Message[] = [
  { mid: 1, wsid: 1, cname: "design-review", uid: 3, content: "New dashboard iteration — feedback welcome.", sent_time: "2026-04-28 09:14" },
  { mid: 2, wsid: 1, cname: "design-review", uid: 1, content: "Looks great. The empty state needs more breathing room.", sent_time: "2026-04-28 09:30" },
  { mid: 3, wsid: 1, cname: "design-review", uid: 2, content: "Agree, otherwise solid.", sent_time: "2026-04-28 09:35" },
  { mid: 4, wsid: 1, cname: "engineering", uid: 5, content: "PG migration is queued for tonight.", sent_time: "2026-04-29 08:00" },
  { mid: 5, wsid: 1, cname: "engineering", uid: 6, content: "I'll babysit the deploy.", sent_time: "2026-04-29 08:10" },
  { mid: 6, wsid: 1, cname: "general", uid: 2, content: "Welcome new folks!", sent_time: "2026-04-27 14:00" },
  { mid: 7, wsid: 1, cname: "general", uid: 1, content: "Excited to be here.", sent_time: "2026-04-27 14:05" },
  { mid: 8, wsid: 1, cname: "leadership", uid: 1, content: "Q3 planning draft is ready.", sent_time: "2026-04-29 09:00" },
  { mid: 16, wsid: 1, cname: "product-strategy", uid: 2, content: "Created this channel for roadmap discussions.", sent_time: "2026-04-20 10:00" },
  { mid: 17, wsid: 1, cname: "product-strategy", uid: 5, content: "Should we move the auth revamp to Q3?", sent_time: "2026-04-28 14:30" },
  { mid: 18, wsid: 1, cname: "product-strategy", uid: 1, content: "Agreed, Q3 makes more sense with the new hire ramp.", sent_time: "2026-04-28 14:45" },
  { mid: 9, wsid: 1, cname: "alex-you", uid: 2, content: "Quick sync at 3?", sent_time: "2026-04-29 11:50" },
  { mid: 10, wsid: 1, cname: "alex-you", uid: 1, content: "Works.", sent_time: "2026-04-29 11:52" },
  { mid: 11, wsid: 2, cname: "critiques", uid: 3, content: "First crit of the week — drop your work.", sent_time: "2026-04-28 16:00" },
  { mid: 12, wsid: 2, cname: "critiques", uid: 7, content: "Will post in 10.", sent_time: "2026-04-28 16:02" },
  { mid: 13, wsid: 2, cname: "general", uid: 8, content: "Anyone going to Layers conf?", sent_time: "2026-04-26 10:00" },
  { mid: 14, wsid: 3, cname: "show-and-tell", uid: 4, content: "Shipped my markdown editor today.", sent_time: "2026-04-29 13:00" },
  { mid: 15, wsid: 3, cname: "general", uid: 9, content: "Welcome Jordan!", sent_time: "2026-04-25 12:00" },
];

// ── Counters for new IDs ──────────────────────────────────────────────────────

export let nextMid = 1000;
export let nextWsid = 100;
export let nextUid = (() => {
  try { return Number(localStorage.getItem("mock_next_uid") ?? "100"); } catch { return 100; }
})();

export function bumpMid() { return ++nextMid; }
export function bumpWsid() { return ++nextWsid; }
export function bumpUid() {
  ++nextUid;
  try { localStorage.setItem("mock_next_uid", String(nextUid)); } catch { /* noop */ }
  return nextUid;
}

// ── Session (persisted in localStorage so it survives page refresh) ───────────

export function getSession(): number | null {
  try {
    const v = localStorage.getItem("mock_session");
    return v ? Number(v) : null;
  } catch { return null; }
}

export function setSession(uid: number | null) {
  try {
    if (uid === null) localStorage.removeItem("mock_session");
    else localStorage.setItem("mock_session", String(uid));
  } catch { /* noop */ }
}

// ── Persist newly-registered users across refreshes ───────────────────────────

function _loadExtraUsers(): User[] {
  try {
    return JSON.parse(localStorage.getItem("mock_extra_users") ?? "[]");
  } catch { return []; }
}

// Merge extra users into the seed array on module load.
for (const u of _loadExtraUsers()) {
  if (!users.find((s) => s.uid === u.uid)) users.push(u);
}

/** Call this after pushing a newly-registered user so it survives refresh. */
export function persistUser(u: User) {
  try {
    const extra = _loadExtraUsers();
    if (!extra.find((s) => s.uid === u.uid)) extra.push(u);
    localStorage.setItem("mock_extra_users", JSON.stringify(extra));
  } catch { /* noop */ }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function findUser(uid: number) {
  return users.find((u) => u.uid === uid);
}

export function acceptedWsids(uid: number): number[] {
  const email = findUser(uid)?.email ?? "";
  return wsAccess
    .filter((a) => a.invitee_email === email && a.status === "accepted")
    .map((a) => a.wsid);
}

export function wsRole(uid: number, wsid: number): "admin" | "member" | null {
  const email = findUser(uid)?.email ?? "";
  const row = wsAccess.find(
    (a) => a.invitee_email === email && a.wsid === wsid && a.status === "accepted"
  );
  if (!row) return null;
  const isAdmin = admins.some((a) => a.admin_id === uid && a.wsid === wsid);
  return isAdmin ? "admin" : "member";
}

/** Channels visible in the sidebar — mirrors backend list_channels (public ∪ accepted ChannelAccess). */
export function acceptedChannels(uid: number, wsid: number): Channel[] {
  if (!wsRole(uid, wsid)) return [];
  const accepted = chAccess
    .filter((a) => a.invitee_id === uid && a.wsid === wsid && a.status === "accepted")
    .map((a) => a.cname);
  // Public channels are listed so members can open them and use Join when they lack ChannelAccess;
  // private/direct need an accepted ChannelAccess row.
  return channels.filter(
    (c) => c.wsid === wsid && (c.type === "public" || accepted.includes(c.cname))
  );
}

/** Whether uid may post in channel (matches sp_post_message: workspace member + accepted ChannelAccess). */
export function canPostInChannel(uid: number, wsid: number, cname: string): boolean {
  if (!wsRole(uid, wsid)) return false;
  return chAccess.some(
    (a) =>
      a.invitee_id === uid &&
      a.wsid === wsid &&
      a.cname === cname &&
      a.status === "accepted"
  );
}

export function wsMembers(wsid: number) {
  return wsAccess
    .filter((a) => a.wsid === wsid && a.status === "accepted")
    .map((a) => {
      const u = users.find((u) => u.email === a.invitee_email);
      if (!u) return null;
      return {
        uid: u.uid,
        username: u.username,
        nickname: u.nickname,
        is_admin: admins.some((ad) => ad.admin_id === u.uid && ad.wsid === wsid),
      };
    })
    .filter(Boolean) as { uid: number; username: string; nickname: string; is_admin: boolean }[];
}
