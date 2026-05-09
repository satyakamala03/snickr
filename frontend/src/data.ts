// Pure-frontend fake data + tiny in-memory CRUD. No network.
// Replace with real API calls when the backend is ready.

export type ChannelType = "public" | "private" | "direct";

export interface User {
  uid: number;
  username: string;
  nickname: string;
  email: string;
}

export interface Workspace {
  wsid: number;
  name: string;
  description?: string;
  members: number[]; // accepted member uids
  admins: number[]; // admin uids (subset of members)
}

export interface Channel {
  cname: string;
  wsid: number;
  type: ChannelType;
  topic?: string;
  members: number[];
  channelAdmins: number[]; // optional: per-channel admins for private/dm
}

export interface Message {
  mid: number;
  wsid: number;
  cname: string;
  uid: number;
  content: string;
  sent_time: string; // ISO-ish "2026-04-28 09:14"
}

export type InvitationKind = "workspace" | "channel";

export interface Invitation {
  id: string;
  kind: InvitationKind;
  wsid: number;
  cname?: string; // only for channel invitations
  inviter: number;
  invitee: number;
  sent_time: string;
  status: "pending" | "accepted" | "rejected";
}

// ---------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------

export const ME_UID = 1;

export const users: User[] = [
  { uid: 1, username: "you", nickname: "You", email: "you@acme.co" },
  { uid: 2, username: "alex", nickname: "Alex Rivera", email: "alex@acme.co" },
  { uid: 3, username: "mira", nickname: "Mira Chen", email: "mira@designguild.io" },
  { uid: 4, username: "jordan", nickname: "Jordan Park", email: "jordan@indie.dev" },
  { uid: 5, username: "sam", nickname: "Sam Lee", email: "sam@acme.co" },
  { uid: 6, username: "kai", nickname: "Kai Wong", email: "kai@acme.co" },
  { uid: 7, username: "lou", nickname: "Lou Martin", email: "lou@designguild.io" },
  { uid: 8, username: "noor", nickname: "Noor Patel", email: "noor@designguild.io" },
  { uid: 9, username: "rin", nickname: "Rin Tanaka", email: "rin@indie.dev" },
];

export const workspaces: Workspace[] = [
  {
    wsid: 1,
    name: "Acme HQ",
    description: "Main company workspace",
    members: [1, 2, 5, 6, 3], // includes Mira as a member here too
    admins: [1, 2],
  },
  {
    wsid: 2,
    name: "Design Guild",
    description: "Cross-company design community",
    members: [1, 3, 7, 8],
    admins: [3],
  },
  {
    wsid: 3,
    name: "Indie Devs",
    description: "Side-project chatter",
    members: [1, 4, 9],
    admins: [4],
  },
];

export const channels: Channel[] = [
  // Acme HQ
  { cname: "design-review", wsid: 1, type: "public", topic: "Design feedback", members: [1, 2, 3], channelAdmins: [3] },
  { cname: "engineering", wsid: 1, type: "public", topic: "Eng things", members: [1, 2, 5, 6], channelAdmins: [] },
  { cname: "general", wsid: 1, type: "public", topic: "Company-wide", members: [1, 2, 5, 6, 3], channelAdmins: [] },
  { cname: "leadership", wsid: 1, type: "private", topic: "Leadership only", members: [1, 2], channelAdmins: [] },
  { cname: "alex-you", wsid: 1, type: "direct", members: [1, 2], channelAdmins: [] },
  // Design Guild
  { cname: "critiques", wsid: 2, type: "public", topic: "Weekly critiques", members: [1, 3, 7, 8], channelAdmins: [] },
  { cname: "general", wsid: 2, type: "public", topic: "Welcome", members: [1, 3, 7, 8], channelAdmins: [] },
  // Indie Devs
  { cname: "general", wsid: 3, type: "public", topic: "Anything goes", members: [1, 4, 9], channelAdmins: [] },
  { cname: "show-and-tell", wsid: 3, type: "public", topic: "Side projects", members: [1, 4, 9], channelAdmins: [] },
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
  { mid: 9, wsid: 1, cname: "alex-you", uid: 2, content: "Quick sync at 3?", sent_time: "2026-04-29 11:50" },
  { mid: 10, wsid: 1, cname: "alex-you", uid: 1, content: "Works.", sent_time: "2026-04-29 11:52" },
  { mid: 11, wsid: 2, cname: "critiques", uid: 3, content: "First crit of the week — drop your work.", sent_time: "2026-04-28 16:00" },
  { mid: 12, wsid: 2, cname: "critiques", uid: 7, content: "Will post in 10.", sent_time: "2026-04-28 16:02" },
  { mid: 13, wsid: 2, cname: "general", uid: 8, content: "Anyone going to Layers conf?", sent_time: "2026-04-26 10:00" },
  { mid: 14, wsid: 3, cname: "show-and-tell", uid: 4, content: "Shipped my markdown editor today.", sent_time: "2026-04-29 13:00" },
  { mid: 15, wsid: 3, cname: "general", uid: 9, content: "Welcome Jordan!", sent_time: "2026-04-25 12:00" },
];

export const invitations: Invitation[] = [
  // Pending channel invite for "you" to leadership in Indie Devs (illustrative)
  { id: "inv-1", kind: "channel", wsid: 3, cname: "show-and-tell", inviter: 4, invitee: 1, sent_time: "2026-04-28 10:00", status: "accepted" },
  // A pending workspace invite
  { id: "inv-2", kind: "workspace", wsid: 2, inviter: 3, invitee: 1, sent_time: "2026-04-22 09:00", status: "accepted" },
  // Pending demo entries (so the inbox is non-empty)
  { id: "inv-3", kind: "channel", wsid: 1, cname: "leadership", inviter: 2, invitee: 1, sent_time: "2026-04-29 09:00", status: "accepted" },
  { id: "inv-4", kind: "channel", wsid: 2, cname: "critiques", inviter: 7, invitee: 1, sent_time: "2026-04-29 12:00", status: "pending" },
  { id: "inv-5", kind: "workspace", wsid: 3, inviter: 4, invitee: 1, sent_time: "2026-04-26 09:00", status: "pending" },
];

// ---------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------

export function getUser(uid: number): User | undefined {
  return users.find((u) => u.uid === uid);
}

export function getWorkspace(wsid: number): Workspace | undefined {
  return workspaces.find((w) => w.wsid === wsid);
}

export function getChannel(wsid: number, cname: string): Channel | undefined {
  return channels.find((c) => c.wsid === wsid && c.cname === cname);
}

export function myWorkspaces(meUid: number): Workspace[] {
  return workspaces
    .filter((w) => w.members.includes(meUid))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function myChannels(meUid: number, wsid: number): Channel[] {
  return channels
    .filter((c) => c.wsid === wsid && c.members.includes(meUid))
    .sort((a, b) => a.cname.localeCompare(b.cname));
}

export function isAdmin(meUid: number, wsid: number): boolean {
  const ws = getWorkspace(wsid);
  return !!ws && ws.admins.includes(meUid);
}

export function channelMessages(wsid: number, cname: string): Message[] {
  return messages
    .filter((m) => m.wsid === wsid && m.cname === cname)
    .sort((a, b) => a.sent_time.localeCompare(b.sent_time));
}

export function pendingInvitations(meUid: number): Invitation[] {
  return invitations
    .filter((i) => i.invitee === meUid && i.status === "pending")
    .sort((a, b) => b.sent_time.localeCompare(a.sent_time));
}

export function searchMessages(
  meUid: number,
  q: string,
  wsid?: number
): Message[] {
  if (!q.trim()) return [];
  const accessible = (m: Message) => {
    const ch = getChannel(m.wsid, m.cname);
    return !!ch && ch.members.includes(meUid);
  };
  const needle = q.toLowerCase();
  return messages
    .filter(
      (m) =>
        accessible(m) &&
        m.content.toLowerCase().includes(needle) &&
        (wsid === undefined || m.wsid === wsid)
    )
    .sort((a, b) => b.sent_time.localeCompare(a.sent_time));
}

// ---------------------------------------------------------------
// Mutations (in-memory, just enough to make the UI feel alive)
// ---------------------------------------------------------------

let _nextMid = 1000;
let _nextWsid = 100;

export function postMessage(wsid: number, cname: string, uid: number, content: string): Message {
  const m: Message = {
    mid: ++_nextMid,
    wsid,
    cname,
    uid,
    content: content.trim(),
    sent_time: new Date().toISOString().slice(0, 16).replace("T", " "),
  };
  messages.push(m);
  return m;
}

export function createChannel(
  wsid: number,
  cname: string,
  type: ChannelType,
  creatorUid: number
): Channel {
  const c: Channel = {
    cname,
    wsid,
    type,
    topic: "",
    members: [creatorUid],
    channelAdmins: [],
  };
  channels.push(c);
  return c;
}

export function createWorkspace(name: string, creatorUid: number): Workspace {
  const w: Workspace = {
    wsid: ++_nextWsid,
    name,
    members: [creatorUid],
    admins: [creatorUid],
  };
  workspaces.push(w);
  // bootstrap a #general channel
  channels.push({
    cname: "general",
    wsid: w.wsid,
    type: "public",
    topic: "Welcome",
    members: [creatorUid],
    channelAdmins: [],
  });
  return w;
}

export function respondInvitation(id: string, action: "accept" | "reject") {
  const inv = invitations.find((i) => i.id === id);
  if (!inv) return;
  inv.status = action === "accept" ? "accepted" : "rejected";
  if (action === "accept") {
    if (inv.kind === "workspace") {
      const ws = getWorkspace(inv.wsid);
      if (ws && !ws.members.includes(inv.invitee)) ws.members.push(inv.invitee);
    } else if (inv.kind === "channel" && inv.cname) {
      const ch = getChannel(inv.wsid, inv.cname);
      if (ch && !ch.members.includes(inv.invitee)) ch.members.push(inv.invitee);
    }
  }
}

export function promoteAdmin(wsid: number, uid: number) {
  const ws = getWorkspace(wsid);
  if (ws && !ws.admins.includes(uid)) ws.admins.push(uid);
}

export function updateNickname(uid: number, nickname: string) {
  const u = getUser(uid);
  if (u) u.nickname = nickname;
}
