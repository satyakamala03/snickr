import { useState, useEffect, useRef } from "react";
import {
  Box,
  Title,
  Text,
  Group,
  ActionIcon,
  Button,
  Stack,
  Badge,
  Textarea,
  ScrollArea,
  Loader,
  Center,
  Modal,
  Select,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAuth } from "../auth";
import {
  IconHash,
  IconLock,
  IconAt,
  IconUserPlus,
  IconShield,
  IconSend2,
  IconPlus,
} from "@tabler/icons-react";
import { useParams, Navigate } from "react-router-dom";
import { useWorkspaceCtx } from "../layouts/WorkspaceLayout";
import { ColorAvatar } from "../components/Avatar";
import { formatTime } from "../utils";
import * as api from "../api";

export function ChannelPage() {
  const { wsid: wsidStr, cname } = useParams();
  const wsid = Number(wsidStr);
  const { channels, members, isAdmin, reload } = useWorkspaceCtx();

  const ch = cname ? channels.find((c) => c.cname === cname) : undefined;

  // Redirect to first channel when none selected.
  if (!cname && channels.length > 0) {
    const first = channels.find((c) => c.type === "public") ?? channels[0];
    return <Navigate to={`/w/${wsid}/${first.cname}`} replace />;
  }

  if (channels.length > 0 && !ch) {
    return (
      <Box p="xl">
        <Title order={3}>Channel not found</Title>
        <Text c="dimmed" mt="sm">
          This channel doesn't exist or you don't have access.
        </Text>
      </Box>
    );
  }

  if (!ch) {
    return (
      <Center style={{ flex: 1 }}>
        <Loader color="indigo" />
      </Center>
    );
  }

  return (
    <ChannelView
      wsid={wsid}
      cname={ch.cname}
      type={ch.type}
      members={members}
      isAdmin={isAdmin}
      reloadWorkspace={reload}
    />
  );
}

// ── Inner view (avoids hook-before-return issues) ─────────────────────────────

interface ChannelViewProps {
  wsid: number;
  cname: string;
  type: api.ChannelSummary["type"];
  members: api.WorkspaceMember[];
  isAdmin: boolean;
  reloadWorkspace: () => Promise<void>;
}

function ChannelView({ wsid, cname, type, members, isAdmin: _isAdmin, reloadWorkspace }: ChannelViewProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<api.ApiMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Channel members (right panel)
  const [channelMembers, setChannelMembers] = useState<api.ChannelMember[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const fetchChannelMembers = () => {
    setMembersLoaded(false);
    api
      .getChannelMembers(wsid, cname)
      .then((m) => {
        setChannelMembers(m);
        setMembersLoaded(true);
      })
      .catch((err) => {
        console.error(err);
        setMembersLoaded(true);
      });
  };
  useEffect(fetchChannelMembers, [wsid, cname]);

  // Whether the current user is a member of this channel.
  const isMember = !!user && channelMembers.some((m) => m.uid === user.uid);
  // For public channels, show a "join" overlay when the user is visiting a channel
  // they can see in the sidebar but haven't actually joined yet.
  const showJoinOverlay = type === "public" && membersLoaded && !isMember;

  // For a DM, "deserted" means the counterpart was removed from the workspace
  // (their ChannelAccess was flipped to 'removed' by sp_remove_workspace_member),
  // so channelMembers returns only the surviving party. Derive the counterpart's
  // username from the DM cname (sorted "userA-userB" convention).
  const dmCounterpartUsername =
    type === "direct" && user
      ? cname.split("-").find((u) => u !== user.username) ?? null
      : null;
  const dmCounterpartGone =
    type === "direct" &&
    membersLoaded &&
    isMember &&
    !channelMembers.some((m) => m.uid !== user?.uid);

  const [joining, setJoining] = useState(false);
  const handleJoin = async () => {
    if (!user) return;
    setJoining(true);
    try {
      await api.joinChannel(wsid, cname);
      fetchChannelMembers();
      reloadWorkspace();
      notifications.show({
        title: "Joined",
        message: `You're now a member of #${cname}.`,
        color: "indigo",
      });
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not join channel.",
        color: "red",
      });
    } finally {
      setJoining(false);
    }
  };

  // Invite-to-channel modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteUid, setInviteUid] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const closeInvite = () => { setInviteOpen(false); setInviteUid(null); };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteUid) return;
    setInviting(true);
    try {
      await api.inviteToChannel(wsid, cname, Number(inviteUid));
      const target = members.find((m) => m.uid === Number(inviteUid));
      notifications.show({
        title: "Invitation sent",
        message: `${target?.nickname || target?.username} will see it in their inbox.`,
        color: "indigo",
      });
      closeInvite();
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not invite.",
        color: "red",
      });
    } finally {
      setInviting(false);
    }
  };

  // 可邀请的人 = 工作区成员里还没在当前频道的人（排除自己）
  const channelMemberIds = new Set(channelMembers.map((m) => m.uid));
  const invitableMembers = members.filter(
    (m) => m.uid !== user?.uid && !channelMemberIds.has(m.uid)
  );

  const fetchMessages = (showSpinner: boolean) => {
    if (showSpinner) setLoading(true);
    // Backend returns newest-first; reverse to oldest-first for display.
    api
      .getMessages(wsid, cname)
      .then((msgs) => setMessages([...msgs].reverse()))
      .catch(console.error)
      .finally(() => {
        if (showSpinner) setLoading(false);
      });
  };

  useEffect(() => {
    fetchMessages(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsid, cname]);

  // Refetch on tab/window focus for cheap real-time freshness. Silent refetch
  // (no spinner) so the UI doesn't flicker when nothing changed.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") {
        fetchMessages(false);
        fetchChannelMembers();
      }
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsid, cname]);

  // Scroll to bottom when messages arrive.
  useEffect(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    });
  }, [messages.length]);

  const send = async () => {
    const t = draft.trim();
    if (!t || sending) return;
    setSending(true);
    try {
      const { mid, sent_time } = await api.sendMessage(wsid, cname, t);
      // Optimistically append the new message without refetching.
      // username comes from the auth context but we fetch fresh for simplicity.
      setMessages((prev) => [
        ...prev,
        { mid, uid: 0, username: "you", content: t, sent_time },
      ]);
      setDraft("");
    } catch (err) {
      console.error(err);
    } finally {
      setSending(false);
    }
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const TypeIcon = type === "private" ? IconLock : type === "direct" ? IconAt : IconHash;

  return (
    <>
    <Box style={{ flex: 1, display: "flex", minWidth: 0, position: "relative" }}>
      {/* Main column */}
      <Box style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Header */}
        <Box
          px="lg"
          py="md"
          style={{
            borderBottom: "1px solid var(--mantine-color-gray-2)",
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <Group gap={8}>
            <TypeIcon size={20} />
            <Title order={3} m={0}>
              {cname}
            </Title>
          </Group>

          <Box style={{ flex: 1 }} />

          <Button
            variant="default"
            size="xs"
            leftSection={<IconUserPlus size={14} />}
            onClick={() => setInviteOpen(true)}
            title="Invite to channel"
          >
            Invite
          </Button>
        </Box>

        {/* Messages */}
        <ScrollArea viewportRef={scrollRef} style={{ flex: 1 }} p="lg">
          {loading ? (
            <Center py="xl">
              <Loader color="indigo" />
            </Center>
          ) : (
            <>
              <Box
                p="lg"
                mb="md"
                style={{
                  border: "1px solid var(--mantine-color-gray-2)",
                  borderRadius: 12,
                  background: "white",
                }}
              >
                <Box
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: "var(--mantine-color-indigo-1)",
                    color: "var(--mantine-color-indigo-6)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 10,
                  }}
                >
                  <TypeIcon size={22} />
                </Box>
                <Title order={3}>
                  Welcome to {type === "direct" ? "" : "#"}
                  {cname}
                </Title>
                <Text size="sm" c="dimmed" mt={4}>
                  Start of the {type === "direct" ? "" : "#"}
                  {cname} channel
                </Text>
              </Box>

              <Stack gap="lg">
                {messages.map((m) => {
                  const member = members.find((mb) => mb.uid === m.uid);
                  const displayName = member?.nickname || m.username;
                  const isAdminAuthor = member?.is_admin ?? false;
                  return (
                    <Group key={m.mid} align="flex-start" gap="sm" wrap="nowrap">
                      <ColorAvatar id={m.uid} name={displayName} size={36} />
                      <Box style={{ minWidth: 0 }}>
                        <Group gap="xs" align="center" mb={2}>
                          <Text fw={700} size="sm">
                            {displayName}
                          </Text>
                          {isAdminAuthor && (
                            <Badge color="indigo" variant="light" size="xs" radius="sm">
                              ADMIN
                            </Badge>
                          )}
                          <Text size="xs" c="dimmed">
                            {formatTime(m.sent_time)}
                          </Text>
                        </Group>
                        <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                          {m.content}
                        </Text>
                      </Box>
                    </Group>
                  );
                })}
              </Stack>
            </>
          )}
        </ScrollArea>

        {/* Composer — replaced by a notice when the DM counterpart was removed from the workspace. */}
        {dmCounterpartGone ? (
          <Box
            px="lg"
            py="md"
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
          >
            <Box
              p="md"
              style={{
                background: "var(--mantine-color-gray-0)",
                border: "1px solid var(--mantine-color-gray-2)",
                borderRadius: 10,
                textAlign: "center",
              }}
            >
              <Text size="sm" c="dimmed">
                <Text span fw={600} c="gray.8">
                  {dmCounterpartUsername ? `@${dmCounterpartUsername}` : "The other user"}
                </Text>
                {" "}is no longer in this workspace. You can read past messages but
                can&apos;t send new ones.
              </Text>
            </Box>
          </Box>
        ) : (
          <Box px="lg" py="md" style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}>
            <Group
              align="flex-end"
              gap={8}
              style={{
                border: "1px solid var(--mantine-color-gray-3)",
                borderRadius: 10,
                padding: 8,
                background: "white",
              }}
            >
              <ActionIcon variant="subtle" color="gray" aria-label="Add">
                <IconPlus size={18} />
              </ActionIcon>
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.currentTarget.value)}
                onKeyDown={onKey}
                placeholder={`Message ${type === "direct" ? "" : "#"}${cname}`}
                autosize
                minRows={1}
                maxRows={6}
                variant="unstyled"
                style={{ flex: 1 }}
              />
              <ActionIcon
                variant={draft.trim() ? "filled" : "light"}
                color="indigo"
                size="lg"
                onClick={send}
                disabled={!draft.trim()}
                loading={sending}
                aria-label="Send"
              >
                <IconSend2 size={18} />
              </ActionIcon>
            </Group>
          </Box>
        )}
      </Box>

      {/* Right panel — channel members */}
      <Box
        style={{
          width: 240,
          borderLeft: "1px solid var(--mantine-color-gray-2)",
          padding: "20px 16px",
          flexShrink: 0,
          overflowY: "auto",
          background: "white",
        }}
      >
        {type === "private" && (() => {
          const owner = channelMembers.find((m) => m.is_owner);
          const rest = channelMembers.filter((m) => !m.is_owner);
          return (
            <>
              {owner && (
                <>
                  <SectionTitle icon={<IconShield size={12} />} label="Owner" />
                  <Stack gap="sm" mt={8}>
                    <MemberRow key={owner.uid} member={owner} />
                  </Stack>
                  <Box h={20} />
                </>
              )}
              <SectionTitle icon={null} label={`Members — ${rest.length}`} />
              <Stack gap="sm" mt={8}>
                {rest.map((m) => <MemberRow key={m.uid} member={m} />)}
              </Stack>
            </>
          );
        })()}

        {type !== "private" && (
          <>
            <SectionTitle icon={null} label={`Members — ${channelMembers.length}`} />
            <Stack gap="sm" mt={8}>
              {channelMembers.map((m) => <MemberRow key={m.uid} member={m} />)}
            </Stack>
          </>
        )}
      </Box>

      {/* Join-channel overlay — shown when viewing a public channel the user hasn't joined. */}
      {showJoinOverlay && (
        <Box
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(255,255,255,0.72)",
            backdropFilter: "blur(3px)",
            WebkitBackdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 10,
          }}
        >
          <Box
            p="xl"
            style={{
              background: "white",
              border: "1px solid var(--mantine-color-gray-2)",
              borderRadius: 14,
              boxShadow: "0 12px 32px rgba(15,23,42,0.12)",
              maxWidth: 380,
              textAlign: "center",
            }}
          >
            <Box
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                background: "var(--mantine-color-indigo-1)",
                color: "var(--mantine-color-indigo-6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 12px",
              }}
            >
              <IconHash size={24} />
            </Box>
            <Title order={4} mb={4}>
              Join #{cname}
            </Title>
            <Text size="sm" c="dimmed" mb="md">
              You aren't a member of this channel yet. Join to see messages and participate.
            </Text>
            <Button color="indigo" onClick={handleJoin} loading={joining}>
              Join channel
            </Button>
          </Box>
        </Box>
      )}
    </Box>

    {/* Invite to channel modal */}
    <Modal
      opened={inviteOpen}
      onClose={closeInvite}
      title={`Invite to ${type === "direct" ? "" : "#"}${cname}`}
      radius="md"
      centered
      size="sm"
    >
      <form onSubmit={handleInvite}>
        <Stack gap="sm">
          <Select
            label="Pick a workspace member"
            placeholder="Search by name…"
            data={invitableMembers.map((m) => ({
              value: String(m.uid),
              label: m.nickname || m.username,
            }))}
            value={inviteUid}
            onChange={setInviteUid}
            searchable
            data-autofocus
            required
          />
          <Group justify="flex-end" gap="sm" mt="xs">
            <Button type="button" variant="default" onClick={closeInvite}>Cancel</Button>
            <Button type="submit" disabled={!inviteUid} loading={inviting}>
              Send invite
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
    </>
  );
}

function SectionTitle({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <Group gap={6} c="dimmed">
      {icon}
      <Text size="xs" fw={700} tt="uppercase" lts={0.6}>
        {label}
      </Text>
    </Group>
  );
}

function MemberRow({ member }: { member: api.ChannelMember }) {
  return (
    <Group gap="sm" wrap="nowrap">
      <ColorAvatar id={member.uid} name={member.nickname || member.username} size={28} online />
      <Box style={{ minWidth: 0, flex: 1 }}>
        <Group gap={6} align="center" wrap="nowrap">
          <Text size="sm" fw={500} truncate>
            {member.nickname || member.username}
          </Text>
          {member.is_owner && (
            <Badge color="indigo" variant="light" size="xs" radius="sm">
              ADMIN
            </Badge>
          )}
        </Group>
        <Text size="xs" c="dimmed" truncate>
          @{member.username}
        </Text>
      </Box>
    </Group>
  );
}
