import { createContext, useContext, useEffect, useState } from "react";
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
  reload: () => void; // call after creating a channel, etc.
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
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!wsid) return;
    setLoading(true);
    Promise.all([
      api.getWorkspace(wsid),
      api.getChannels(wsid),
      api.getWorkspaceMembers(wsid),
    ])
      .then(([ws, chs, mems]) => {
        setWorkspace(ws);
        setChannels(chs);
        setMembers(mems);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [wsid, tick]);

  const reload = () => setTick((n) => n + 1);

  if (loading) {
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
