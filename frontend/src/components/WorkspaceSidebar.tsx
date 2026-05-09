import { useState } from "react";
import {
  Box,
  Stack,
  Text,
  Group,
  ActionIcon,
  UnstyledButton,
  Modal,
  TextInput,
  SegmentedControl,
  Button,
  Select,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconHash,
  IconLock,
  IconAt,
  IconPlus,
  IconSettings,
  IconChevronDown,
  IconShield,
} from "@tabler/icons-react";
import { useNavigate, useParams } from "react-router-dom";
import { useWorkspaceCtx } from "../layouts/WorkspaceLayout";
import { useAuth } from "../auth";
import { palette } from "../theme";
import * as api from "../api";
import type { ChannelSummary } from "../api";

const SIDEBAR_W = 280;

function ChannelRow({
  channel,
  active,
  onClick,
}: {
  channel: ChannelSummary;
  active: boolean;
  onClick: () => void;
}) {
  const Icon =
    channel.type === "private" ? IconLock : channel.type === "direct" ? IconAt : IconHash;
  const label =
    channel.type === "direct" ? channel.cname.replace(/-/g, " · ") : channel.cname;
  return (
    <UnstyledButton
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "8px 12px",
        borderRadius: 8,
        background: active ? "rgba(255,255,255,0.08)" : "transparent",
        color: active ? "white" : "#cbd5e1",
        width: "100%",
        fontSize: 14,
        fontWeight: active ? 600 : 500,
      }}
    >
      <Icon size={16} />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {label}
      </span>
    </UnstyledButton>
  );
}

function SectionHeader({ label, onAdd }: { label: string; onAdd?: () => void }) {
  return (
    <Group justify="space-between" px={12} py={4} mt={6} mb={2}>
      <Group gap={4}>
        <IconChevronDown size={12} style={{ color: "#94a3b8" }} />
        <Text size="xs" fw={700} c="#94a3b8" tt="uppercase" lts={0.6}>
          {label}
        </Text>
      </Group>
      {onAdd && (
        <ActionIcon variant="subtle" size="xs" onClick={onAdd} aria-label={`Add ${label}`}>
          <IconPlus size={12} style={{ color: "#94a3b8" }} />
        </ActionIcon>
      )}
    </Group>
  );
}

export function WorkspaceSidebar() {
  const navigate = useNavigate();
  const params = useParams();
  const { workspace, channels, members, isAdmin, reload } = useWorkspaceCtx();
  const { user } = useAuth();
  const wsid = Number(params.wsid);
  const activeCname = params.cname;

  // ── Create channel modal ──────────────────────────────────────────────────
  const [chModal, setChModal] = useState(false);
  const [cname, setCname] = useState("");
  const [chType, setChType] = useState<"public" | "private">("public");
  const [creating, setCreating] = useState(false);

  const closeChModal = () => { setChModal(false); setCname(""); setChType("public"); };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cname.trim()) return;
    setCreating(true);
    try {
      await api.createChannel(wsid, cname.trim(), chType);
      await reload();
      closeChModal();
      navigate(`/w/${wsid}/${cname.trim()}`);
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not create channel.",
        color: "red",
      });
    } finally {
      setCreating(false);
    }
  };

  // ── Start DM modal ────────────────────────────────────────────────────────
  const [dmModal, setDmModal] = useState(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [startingDm, setStartingDm] = useState(false);

  const closeDmModal = () => { setDmModal(false); setSelectedUid(null); };

  // Existing DM channel names (sorted "userA-userB") used to skip members already in a DM.
  const existingDmCnames = new Set(
    channels.filter((c) => c.type === "direct").map((c) => c.cname),
  );

  // Other workspace members eligible for a new DM (exclude self and existing DM partners).
  const otherMembers = members.filter((m) => {
    if (m.uid === user?.uid) return false;
    if (!user) return true;
    const dmCname = [user.username, m.username].sort().join("-");
    return !existingDmCnames.has(dmCname);
  });

  const handleStartDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUid) return;
    setStartingDm(true);
    try {
      const other = otherMembers.find((m) => m.uid === Number(selectedUid))!;
      // DM cname: alphabetically sorted usernames joined with "-" (matches backend sp_create_direct_channel convention).
      const dmCname = [user!.username, other.username].sort().join("-");
      const { cname: newCname } = await api.createChannel(wsid, dmCname, "direct", [
        Number(selectedUid),
      ]);
      await reload();
      closeDmModal();
      navigate(`/w/${wsid}/${newCname}`);
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not start DM.",
        color: "red",
      });
    } finally {
      setStartingDm(false);
    }
  };

  if (!workspace) return null;

  const byType = (t: ChannelSummary["type"]) => channels.filter((c) => c.type === t);

  return (
    <>
      <Box
        style={{
          width: SIDEBAR_W,
          background: palette.sidebar,
          color: "white",
          flexShrink: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Box px={16} py={16} style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <Group justify="space-between" align="center" wrap="nowrap">
            <Text fw={700} size="md" lh={1.2} c="white" truncate>
              {workspace.wsname}
            </Text>
            {(() => {
              const wsAdmins = members.filter((m) => m.is_admin);
              if (wsAdmins.length === 0) return null;
              return (
                <Tooltip
                  label={
                    <Stack gap={4} p={2}>
                      <Text size="xs" fw={700} c="dimmed" tt="uppercase" lts={0.5}>
                        Workspace Admins
                      </Text>
                      {wsAdmins.map((m) => (
                        <Text key={m.uid} size="xs">
                          {m.nickname || m.username}
                        </Text>
                      ))}
                    </Stack>
                  }
                  position="right"
                  withArrow
                  multiline
                >
                  <Box
                    style={{
                      color: "rgba(255,255,255,0.45)",
                      display: "flex",
                      alignItems: "center",
                      cursor: "default",
                      flexShrink: 0,
                    }}
                  >
                    <IconShield size={15} />
                  </Box>
                </Tooltip>
              );
            })()}
          </Group>
        </Box>

        <Box style={{ flex: 1, overflowY: "auto", padding: "8px 8px 16px" }}>
          {isAdmin && (
            <UnstyledButton
              onClick={() => navigate(`/w/${wsid}/admin-settings`)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 12px",
                borderRadius: 8,
                color: "#cbd5e1",
                width: "100%",
                fontSize: 14,
              }}
            >
              <IconSettings size={16} />
              <span>Admin settings</span>
            </UnstyledButton>
          )}

          <SectionHeader label="Channels" onAdd={() => setChModal(true)} />
          <Stack gap={2}>
            {byType("public").map((c) => (
              <ChannelRow
                key={c.cname}
                channel={c}
                active={activeCname === c.cname}
                onClick={() => navigate(`/w/${wsid}/${c.cname}`)}
              />
            ))}
          </Stack>

          {byType("private").length > 0 && (
            <>
              <SectionHeader label="Private" />
              <Stack gap={2}>
                {byType("private").map((c) => (
                  <ChannelRow
                    key={c.cname}
                    channel={c}
                    active={activeCname === c.cname}
                    onClick={() => navigate(`/w/${wsid}/${c.cname}`)}
                  />
                ))}
              </Stack>
            </>
          )}

          <SectionHeader label="Direct messages" onAdd={() => setDmModal(true)} />
          <Stack gap={2}>
            {byType("direct").map((c) => (
              <ChannelRow
                key={c.cname}
                channel={c}
                active={activeCname === c.cname}
                onClick={() => navigate(`/w/${wsid}/${c.cname}`)}
              />
            ))}
          </Stack>
        </Box>
      </Box>

      {/* Create channel modal */}
      <Modal
        opened={chModal}
        onClose={closeChModal}
        title="Create a channel"
        radius="md"
        centered
        size="sm"
      >
        <form onSubmit={handleCreateChannel}>
          <Stack gap="sm">
            <SegmentedControl
              fullWidth
              value={chType}
              onChange={(v) => setChType(v as "public" | "private")}
              data={[
                { value: "public", label: "# Public" },
                { value: "private", label: "🔒 Private" },
              ]}
            />
            <TextInput
              label="Channel name"
              placeholder="e.g. design-review"
              description="Lowercase, no spaces (use dashes)."
              value={cname}
              onChange={(e) => setCname(e.currentTarget.value.toLowerCase().replace(/\s+/g, "-"))}
              data-autofocus
              required
            />
            <Group justify="flex-end" gap="sm" mt="xs">
              <Button type="button" variant="default" onClick={closeChModal}>Cancel</Button>
              <Button type="submit" disabled={!cname.trim()} loading={creating}>Create</Button>
            </Group>
          </Stack>
        </form>
      </Modal>

      {/* Start DM modal */}
      <Modal
        opened={dmModal}
        onClose={closeDmModal}
        title="Start a direct message"
        radius="md"
        centered
        size="sm"
      >
        <form onSubmit={handleStartDm}>
          <Stack gap="sm">
            <Select
              label="Select a member"
              placeholder="Search by name…"
              data={otherMembers.map((m) => ({
                value: String(m.uid),
                label: m.nickname || m.username,
              }))}
              value={selectedUid}
              onChange={setSelectedUid}
              searchable
              data-autofocus
              required
            />
            <Group justify="flex-end" gap="sm" mt="xs">
              <Button type="button" variant="default" onClick={closeDmModal}>Cancel</Button>
              <Button type="submit" disabled={!selectedUid} loading={startingDm}>Start DM</Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </>
  );
}
