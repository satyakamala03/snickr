import { http, HttpResponse } from "msw";
import * as db from "./db";

// Helper: return 401 if not logged in.
function requireAuth() {
  const uid = db.getSession();
  if (!uid) return { uid: null, error: HttpResponse.json({ error: "Not logged in" }, { status: 401 }) };
  return { uid, error: null };
}

// Helper: JSON shorthand.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (data: any, status = 200) => HttpResponse.json(data, { status });

const CSRF = "mock-csrf-token";

export const handlers = [
  // ── Auth ────────────────────────────────────────────────────────────────────

  http.get("/api/auth/me", () => {
    const uid = db.getSession();
    if (!uid) return json({ error: "Not logged in" }, 401);
    const u = db.findUser(uid)!;
    // Backend re-issues csrf_token here per feature_doc §7; mirror so a page
    // reload in mock mode behaves the same as against the real backend.
    return json({ uid: u.uid, username: u.username, nickname: u.nickname, email: u.email, csrf_token: CSRF });
  }),

  http.post("/api/auth/login", async ({ request }) => {
    const { username_or_email, password } = await request.json() as any;
    const u = db.users.find(
      (u) => (u.email === username_or_email || u.username === username_or_email) && u.password === password
    );
    if (!u) return json({ error: "Invalid credentials" }, 401);
    db.setSession(u.uid);
    return json({ uid: u.uid, username: u.username, nickname: u.nickname, email: u.email, csrf_token: CSRF });
  }),

  http.post("/api/auth/register", async ({ request }) => {
    const { email, username, password, nickname } = await request.json() as any;
    if (db.users.find((u) => u.email === email)) return json({ error: "Email already in use" }, 409);
    if (db.users.find((u) => u.username === username)) return json({ error: "Username taken" }, 409);
    const uid = db.bumpUid();
    const u = { uid, email, username, nickname: nickname || username, password };
    db.users.push(u);
    db.persistUser(u);   // 持久化到 localStorage，刷新后不丢失
    db.setSession(uid);
    return json({ uid, username, nickname: u.nickname, email, csrf_token: CSRF }, 201);
  }),

  http.post("/api/auth/logout", () => {
    db.setSession(null);
    return json({ ok: true });
  }),

  // ── Workspaces ──────────────────────────────────────────────────────────────

  http.get("/api/workspaces", () => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsids = db.acceptedWsids(uid!);
    const result = wsids
      .map((wsid) => {
        const ws = db.workspaces.find((w) => w.wsid === wsid);
        if (!ws) return null;
        return {
          wsid: ws.wsid,
          wsname: ws.wsname,
          description: ws.description,
          role: db.wsRole(uid!, wsid),
          joined_at: "2026-04-01T09:00:00",
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => a!.wsname.localeCompare(b!.wsname));
    return json(result);
  }),

  http.post("/api/workspaces", async ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const { wsname, description } = await request.json() as any;
    const wsid = db.bumpWsid();
    db.workspaces.push({ wsid, wsname, description: description ?? "" });
    // creator is accepted member + admin
    const email = db.findUser(uid!)!.email;
    db.wsAccess.push({ inviter_uid: uid!, invitee_email: email, wsid, sent_time: new Date().toISOString(), status: "accepted" });
    db.admins.push({ admin_id: uid!, wsid, grantor_id: uid! });
    // auto-create #general
    db.channels.push({ cname: "general", wsid, type: "public" });
    db.chAccess.push({ inviter_id: uid!, invitee_id: uid!, cname: "general", wsid, sent_time: new Date().toISOString(), status: "accepted" });
    return json({ wsid }, 201);
  }),

  http.get("/api/workspaces/:wsid", ({ params }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const role = db.wsRole(uid!, wsid);
    if (!role) return json({ error: "Not a member" }, 403);
    const ws = db.workspaces.find((w) => w.wsid === wsid);
    if (!ws) return json({ error: "Not found" }, 404);
    return json({ wsid: ws.wsid, wsname: ws.wsname, description: ws.description, role });
  }),

  http.get("/api/workspaces/:wsid/members", ({ params }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    if (!db.wsRole(uid!, wsid)) return json({ error: "Not a member" }, 403);
    return json(db.wsMembers(wsid));
  }),

  http.post("/api/workspaces/:wsid/invitations", async ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    if (db.wsRole(uid!, wsid) !== "admin") return json({ error: "Admins only" }, 403);
    const { invitee_email } = await request.json() as any;
    db.wsAccess.push({ inviter_uid: uid!, invitee_email, wsid, sent_time: new Date().toISOString(), status: "pending" });
    return json({ ok: true });
  }),

  http.post("/api/workspaces/:wsid/admins", async ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    if (db.wsRole(uid!, wsid) !== "admin") return json({ error: "Admins only" }, 403);
    const { target_uid } = await request.json() as any;
    if (!db.admins.find((a) => a.admin_id === target_uid && a.wsid === wsid)) {
      db.admins.push({ admin_id: target_uid, wsid, grantor_id: uid! });
    }
    return json({ ok: true });
  }),

  // Admin removes a workspace member — soft delete (feature_doc §13 #10):
  //   WorkspaceAccess row flipped to status='removed' (preserves audit fields),
  //   every ChannelAccess row for the target in this workspace flipped to 'removed',
  //   Admins row deleted if target was an admin. User account / messages untouched.
  http.delete("/api/workspaces/:wsid/members/:uid", ({ params }) => {
    const { uid: callerUid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const targetUid = Number(params.uid);

    if (db.wsRole(callerUid!, wsid) !== "admin") {
      return json({ error: "Admins only" }, 403);
    }
    if (targetUid === callerUid) {
      return json({ error: "Cannot remove yourself" }, 400);
    }
    if (db.admins.some((a) => a.admin_id === targetUid && a.wsid === wsid)) {
      return json({ error: "Cannot remove a workspace admin" }, 403);
    }

    const target = db.findUser(targetUid);
    const targetEmail = target?.email;
    const wsRow = targetEmail
      ? db.wsAccess.find(
          (a) =>
            a.wsid === wsid &&
            a.invitee_email === targetEmail &&
            a.status === "accepted",
        )
      : undefined;
    // Same 404 body whether the workspace, user, or membership doesn't exist —
    // avoids leaking membership.
    if (!wsRow) return json({ error: "Member not found" }, 404);

    const now = new Date().toISOString();
    wsRow.status = "removed";
    wsRow.update_time = now;

    for (const ca of db.chAccess) {
      if (
        ca.wsid === wsid &&
        ca.invitee_id === targetUid &&
        ca.status !== "removed"
      ) {
        ca.status = "removed";
        ca.update_time = now;
      }
    }

    const adminIdx = db.admins.findIndex(
      (a) => a.admin_id === targetUid && a.wsid === wsid,
    );
    if (adminIdx >= 0) db.admins.splice(adminIdx, 1);

    return json({ ok: true });
  }),

  // ── Channels ─────────────────────────────────────────────────────────────────

  http.get("/api/workspaces/:wsid/channels", ({ params }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    if (!db.wsRole(uid!, wsid)) return json({ error: "Not a member" }, 403);
    const chs = db.acceptedChannels(uid!, wsid);
    return json(chs.map((c) => ({ cname: c.cname, type: c.type })).sort((a, b) => a.cname.localeCompare(b.cname)));
  }),

  http.post("/api/workspaces/:wsid/channels", async ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    if (!db.wsRole(uid!, wsid)) return json({ error: "Not a member" }, 403);
    const body = (await request.json()) as any;
    const type = body.type as "public" | "private" | "direct";
    const now = new Date().toISOString();

    if (type === "direct") {
      // Body: { type: "direct", other_uid, cname? }
      const otherUid = body.other_uid;
      if (typeof otherUid !== "number") {
        return json({ error: "other_uid required" }, 400);
      }
      if (otherUid === uid) {
        return json({ error: "Cannot DM yourself" }, 400);
      }
      const other = db.findUser(otherUid);
      const me = db.findUser(uid!)!;
      if (!other) return json({ error: "User not found" }, 404);
      // Convention: sorted usernames joined with "-".
      const cname =
        typeof body.cname === "string" && body.cname.trim()
          ? body.cname.trim()
          : [me.username, other.username].sort().join("-");
      const existing = db.channels.find((c) => c.wsid === wsid && c.cname === cname);
      if (!existing) {
        db.channels.push({ cname, wsid, type });
        // Both parties are accepted immediately — no DM invite flow (§13 #2).
        db.chAccess.push({ inviter_id: uid!, invitee_id: uid!, cname, wsid, sent_time: now, status: "accepted" });
        db.chAccess.push({ inviter_id: uid!, invitee_id: otherUid, cname, wsid, sent_time: now, status: "accepted" });
      }
      return json({ cname, type }, 201);
    }

    // public / private — body: { cname, type, members? }
    const cname = String(body.cname);
    db.channels.push({ cname, wsid, type });
    db.chAccess.push({ inviter_id: uid!, invitee_id: uid!, cname, wsid, sent_time: now, status: "accepted" });
    if (type === "private" && Array.isArray(body.members)) {
      for (const mid of body.members as number[]) {
        if (mid === uid) continue;
        // Private channel invitees start as pending (§13 #1).
        db.chAccess.push({ inviter_id: uid!, invitee_id: mid, cname, wsid, sent_time: now, status: "pending" });
      }
    }
    return json({ cname, type }, 201);
  }),

  http.get("/api/workspaces/:wsid/channels/:cname/members", ({ params }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const cname = String(params.cname);
    if (!db.wsRole(uid!, wsid)) return json({ error: "Not a member" }, 403);
    // The owner is the person who created the channel (inviter_id === invitee_id).
    const ownerEntry = db.chAccess.find(
      (a) => a.wsid === wsid && a.cname === cname && a.inviter_id === a.invitee_id
    );
    const ownerUid = ownerEntry?.inviter_id ?? null;
    const acceptedUids = db.chAccess
      .filter((a) => a.wsid === wsid && a.cname === cname && a.status === "accepted")
      .map((a) => a.invitee_id);
    const members = acceptedUids
      .map((mid) => {
        const u = db.findUser(mid);
        if (!u) return null;
        return {
          uid: u.uid,
          username: u.username,
          nickname: u.nickname,
          is_owner: u.uid === ownerUid,
        };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => a.username.localeCompare(b.username));
    return json(members);
  }),

  http.post("/api/workspaces/:wsid/channels/:cname/invitations", async ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const cname = String(params.cname);
    const { invitee_uid } = await request.json() as any;
    db.chAccess.push({ inviter_id: uid!, invitee_id: invitee_uid, cname, wsid, sent_time: new Date().toISOString(), status: "pending" });
    return json({ ok: true });
  }),

  // Self-join a public channel (sp_join_public_channel). Public only; caller
  // must be an accepted workspace member. No-op if already accepted.
  http.post("/api/workspaces/:wsid/channels/:cname/join", ({ params }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const cname = String(params.cname);
    if (!db.wsRole(uid!, wsid)) return json({ error: "Not a workspace member" }, 403);
    const ch = db.channels.find((c) => c.wsid === wsid && c.cname === cname);
    if (!ch) return json({ error: "Channel not found" }, 404);
    if (ch.type !== "public") return json({ error: "Channel is not public" }, 400);
    const already = db.chAccess.find(
      (a) => a.wsid === wsid && a.cname === cname && a.invitee_id === uid && a.status === "accepted",
    );
    if (!already) {
      db.chAccess.push({
        inviter_id: uid!,
        invitee_id: uid!,
        cname,
        wsid,
        sent_time: new Date().toISOString(),
        status: "accepted",
      });
    }
    return json({ ok: true });
  }),

  // ── Messages ─────────────────────────────────────────────────────────────────

  http.get("/api/workspaces/:wsid/channels/:cname/messages", ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const cname = String(params.cname);
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? 50);
    const before_mid = url.searchParams.get("before_mid");

    let msgs = db.messages
      .filter((m) => m.wsid === wsid && m.cname === cname)
      .sort((a, b) => b.sent_time.localeCompare(a.sent_time)); // newest-first

    if (before_mid) msgs = msgs.filter((m) => m.mid < Number(before_mid));
    msgs = msgs.slice(0, limit);

    return json(
      msgs.map((m) => ({
        mid: m.mid,
        uid: m.uid,
        username: db.findUser(m.uid)?.username ?? "unknown",
        content: m.content,
        sent_time: m.sent_time,
      }))
    );
  }),

  http.post("/api/workspaces/:wsid/channels/:cname/messages", async ({ params, request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const wsid = Number(params.wsid);
    const cname = String(params.cname);
    const { content } = await request.json() as any;
    const mid = db.bumpMid();
    const sent_time = new Date().toISOString().slice(0, 16).replace("T", " ");
    db.messages.push({ mid, wsid, cname, uid: uid!, content, sent_time });
    return json({ mid, sent_time }, 201);
  }),

  // ── Invitations ───────────────────────────────────────────────────────────────

  http.get("/api/invitations", ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const email = db.findUser(uid!)!.email;
    const include = new URL(request.url).searchParams.get("include") ?? "pending";
    const wantAll = include === "all";

    const workspace = db.wsAccess
      .filter((a) => a.invitee_email === email && (wantAll || a.status === "pending"))
      .map((a) => {
        const ws = db.workspaces.find((w) => w.wsid === a.wsid);
        const inviter = db.findUser(a.inviter_uid);
        return {
          wsid: a.wsid,
          wsname: ws?.wsname ?? "",
          inviter_username: inviter?.username ?? "",
          sent_time: a.sent_time,
          status: a.status,
        };
      });

    const channel = db.chAccess
      .filter((a) => a.invitee_id === uid && (wantAll || a.status === "pending"))
      .map((a) => {
        const ws = db.workspaces.find((w) => w.wsid === a.wsid);
        const inviter = db.findUser(a.inviter_id);
        return {
          wsid: a.wsid,
          wsname: ws?.wsname ?? "",
          cname: a.cname,
          inviter_username: inviter?.username ?? "",
          sent_time: a.sent_time,
          status: a.status,
        };
      });

    return json({ workspace, channel });
  }),

  http.post("/api/invitations/workspace", async ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const { wsid, sent_time, action } = await request.json() as any;
    const email = db.findUser(uid!)!.email;
    const row = db.wsAccess.find(
      (a) => a.invitee_email === email && a.wsid === wsid && a.sent_time === sent_time
    );
    if (!row) return json({ error: "Invitation not found" }, 404);
    row.status = action === "accept" ? "accepted" : "rejected";
    return json({ ok: true });
  }),

  http.post("/api/invitations/channel", async ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const { wsid, cname, sent_time, action } = await request.json() as any;
    const row = db.chAccess.find(
      (a) => a.invitee_id === uid && a.wsid === wsid && a.cname === cname && a.sent_time === sent_time
    );
    if (!row) return json({ error: "Invitation not found" }, 404);
    row.status = action === "accept" ? "accepted" : "rejected";
    return json({ ok: true });
  }),

  // ── Search ────────────────────────────────────────────────────────────────────

  http.get("/api/search/messages", ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const wsid = url.searchParams.get("wsid");
    const limit = Number(url.searchParams.get("limit") ?? 50);

    const accessible = db.chAccess
      .filter((a) => a.invitee_id === uid && a.status === "accepted")
      .map((a) => `${a.wsid}::${a.cname}`);

    const results = db.messages
      .filter((m) => {
        const key = `${m.wsid}::${m.cname}`;
        return (
          accessible.includes(key) &&
          m.content.toLowerCase().includes(q.toLowerCase()) &&
          (wsid ? m.wsid === Number(wsid) : true)
        );
      })
      .sort((a, b) => b.sent_time.localeCompare(a.sent_time))
      .slice(0, limit)
      .map((m) => ({
        mid: m.mid,
        wsid: m.wsid,
        cname: m.cname,
        uid: m.uid,
        username: db.findUser(m.uid)?.username ?? "unknown",
        content: m.content,
        sent_time: m.sent_time,
      }));

    return json(results);
  }),

  // ── Profile ───────────────────────────────────────────────────────────────────

  http.patch("/api/me", async ({ request }) => {
    const { uid, error } = requireAuth();
    if (error) return error;
    const patch = await request.json() as any;
    const u = db.findUser(uid!)!;
    if (patch.password) {
      if (!patch.current_password) {
        return json({ error: "current_password is required when changing password" }, 400);
      }
      if (patch.current_password !== u.password) {
        return json({ error: "Current password is incorrect" }, 401);
      }
      u.password = patch.password;
    }
    if (patch.nickname) u.nickname = patch.nickname;
    return json({ ok: true });
  }),

  // ── User search ───────────────────────────────────────────────────────────────

  http.get("/api/users/search", ({ request }) => {
    requireAuth();
    const q = new URL(request.url).searchParams.get("q") ?? "";
    const results = db.users
      .filter(
        (u) =>
          u.username.toLowerCase().includes(q.toLowerCase()) ||
          u.nickname.toLowerCase().includes(q.toLowerCase())
      )
      .slice(0, 10)
      .map((u) => ({ uid: u.uid, username: u.username, nickname: u.nickname }));
    return json(results);
  }),
];
