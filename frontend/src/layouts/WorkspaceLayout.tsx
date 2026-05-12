import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Outlet, useParams } from "react-router-dom";
import { Box, Center, Loader } from "@mantine/core";
import { WorkspaceSidebar } from "../components/WorkspaceSidebar";
import * as api from "../api";

// ── Context shared by WorkspaceSidebar, ChannelPage, AdminPage ───────────────

interface WsCtx {
  workspace: api.WorkspaceDetail | null;
  channels: api.ChannelSummary[];
  members: api.WorkspaceMember[];
  isAdmin: boolean;
  reload: () => Promise<void>; // call after creating a channel, etc.
}

const WorkspaceContext = createContext<WsCtx | null>(null);

export function useWorkspaceCtx(): WsCtx {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspaceCtx must be used inside WorkspaceLayout");
  return ctx;
}

// ── Layout ────────────────────────────────────────────────────────────────────

export function WorkspaceLayout() {
  const { wsid: wsidStr } = useParams();
  const wsid = Number(wsidStr);

  const [workspace, setWorkspace] = useState<api.WorkspaceDetail | null>(null);
  const [channels, setChannels] = useState<api.ChannelSummary[]>([]);
  const [members, setMembers] = useState<api.WorkspaceMember[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    if (!wsid) return;
    const [ws, chs, mems] = await Promise.all([
      api.getWorkspace(wsid),
      api.getChannels(wsid),
      api.getWorkspaceMembers(wsid),
    ]);
    setWorkspace(ws);
    setChannels(chs);
    setMembers(mems);
  }, [wsid]);

  useEffect(() => {
    setInitialLoading(true);
    fetchAll()
      .catch(console.error)
      .finally(() => setInitialLoading(false));
  }, [fetchAll]);

  // Refetch silently when the user tabs back or refocuses — cheap "real-time"-ish
  // behavior without polling. Catches things like "another admin removed me",
  // "someone created a channel I was invited to", etc.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") fetchAll().catch(console.error);
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [fetchAll]);

  // Subsequent reloads (after creating a channel, DM, etc.) refetch silently
  // so the sidebar isn't replaced by a full-page spinner — and callers can
  // `await reload()` before navigating, ensuring the new entity is in `channels`.
  const reload = useCallback(() => fetchAll().catch(console.error), [fetchAll]);

  if (initialLoading) {
    return (
      <Center style={{ flex: 1 }}>
        <Loader color="indigo" />
      </Center>
    );
  }

  return (
    <WorkspaceContext.Provider
      value={{
        workspace,
        channels,
        members,
        isAdmin: workspace?.role === "admin",
        reload,
      }}
    >
      <Box style={{ display: "flex", flex: 1, minWidth: 0 }}>
        <WorkspaceSidebar />
        <Box style={{ flex: 1, display: "flex", minWidth: 0, background: "white" }}>
          <Outlet />
        </Box>
      </Box>
    </WorkspaceContext.Provider>
  );
}
