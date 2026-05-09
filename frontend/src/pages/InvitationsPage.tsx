import { useEffect, useState } from "react";
import {
  Box,
  Title,
  Text,
  Paper,
  Group,
  Button,
  Stack,
  Badge,
  Loader,
  Center,
  Divider,
  Alert,
  Code,
} from "@mantine/core";
import { IconHash, IconBuildingCommunity, IconAlertTriangle } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { formatTime } from "../utils";
import * as api from "../api";
import { ApiError } from "../api";
import { isDevMockApi } from "../devMock";

type WsInv = api.PendingWorkspaceInv;
type ChInv = api.PendingChannelInv;

export function InvitationsPage() {
  const [wsInvs, setWsInvs] = useState<WsInv[]>([]);
  const [chInvs, setChInvs] = useState<ChInv[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingKey, setActingKey] = useState<string | null>(null);

  const fetchAll = () => {
    setLoading(true);
    api
      .getInvitations("all")
      .then(({ workspace, channel }) => {
        setWsInvs(workspace);
        setChInvs(channel);
      })
      .catch((err: unknown) => {
        console.error(err);
        const msg =
          err instanceof ApiError && err.code
            ? `${err.message} (${err.code})`
            : err instanceof Error
              ? err.message
              : "Could not load invitations.";
        notifications.show({ title: "Could not load invitations", message: msg, color: "red" });
      })
      .finally(() => setLoading(false));
  };

  useEffect(fetchAll, []);

  const actWs = async (inv: WsInv, action: "accept" | "reject") => {
    const key = `ws-${inv.wsid}-${inv.sent_time}`;
    setActingKey(key);
    try {
      await api.respondWorkspaceInv(inv.wsid, inv.sent_time, action);
      notifications.show({
        title: action === "accept" ? "Joined!" : "Declined",
        message:
          action === "accept"
            ? `You've joined ${inv.wsname}.`
            : `Declined invitation to ${inv.wsname}.`,
        color: action === "accept" ? "indigo" : "gray",
      });
      fetchAll();
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Something went wrong.",
        color: "red",
      });
    } finally {
      setActingKey(null);
    }
  };

  const actCh = async (inv: ChInv, action: "accept" | "reject") => {
    const key = `ch-${inv.wsid}-${inv.cname}-${inv.sent_time}`;
    setActingKey(key);
    try {
      await api.respondChannelInv(inv.wsid, inv.cname, inv.sent_time, action);
      notifications.show({
        title: action === "accept" ? "Joined!" : "Declined",
        message:
          action === "accept"
            ? `You've joined #${inv.cname} in ${inv.wsname}.`
            : `Declined #${inv.cname} invitation.`,
        color: action === "accept" ? "indigo" : "gray",
      });
      fetchAll();
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Something went wrong.",
        color: "red",
      });
    } finally {
      setActingKey(null);
    }
  };

  // Split into pending and history.
  const pendingWs = wsInvs.filter((i) => i.status === "pending");
  const pendingCh = chInvs.filter((i) => i.status === "pending");
  const historyWs = wsInvs.filter((i) => i.status !== "pending");
  const historyCh = chInvs.filter((i) => i.status !== "pending");

  const pendingCount = pendingWs.length + pendingCh.length;
  const historyCount = historyWs.length + historyCh.length;

  return (
    <Box
      style={{ flex: 1, padding: "48px 56px", maxWidth: 880, margin: "0 auto", width: "100%" }}
    >
      <Title order={2} mb={4}>
        Invitations
      </Title>
      {isDevMockApi() && (
        <Alert
          icon={<IconAlertTriangle size={18} />}
          color="yellow"
          title="Mock API is on — this inbox is not PostgreSQL"
          mb="md"
        >
          MSW intercepts <Code>/api</Code> in dev by default. Invitations your teammate sees live in Postgres will not
          appear here. Restart Vite with{" "}
          <Code>VITE_USE_MOCK=false npm run dev</Code> (add <Code>-- --port 5174</Code> if needed) so Chrome hits Flask +
          your real DB.
        </Alert>
      )}
      <Text c="dimmed" mb="xl">
        Workspace invites are delivered here only (Snickr does not send email). The recipient must be logged in with the
        same email address you typed (case-insensitive).
      </Text>

      {loading ? (
        <Center py="xl">
          <Loader color="indigo" />
        </Center>
      ) : (
        <>
          {/* Pending section */}
          <Group gap="xs" mb="md">
            <Title order={4} m={0}>
              Pending
            </Title>
            <Badge color={pendingCount > 0 ? "yellow" : "gray"} variant="light">
              {pendingCount}
            </Badge>
          </Group>

          {pendingCount === 0 ? (
            <Paper withBorder p="lg" radius="md" mb="xl">
              <Text c="dimmed">You're all caught up.</Text>
            </Paper>
          ) : (
            <Stack gap="md" mb="xl">
              {pendingWs.map((inv) => (
                <WsInvCard
                  key={`ws-${inv.wsid}-${inv.sent_time}`}
                  inv={inv}
                  acting={actingKey === `ws-${inv.wsid}-${inv.sent_time}`}
                  onAccept={() => actWs(inv, "accept")}
                  onReject={() => actWs(inv, "reject")}
                />
              ))}
              {pendingCh.map((inv) => (
                <ChInvCard
                  key={`ch-${inv.wsid}-${inv.cname}-${inv.sent_time}`}
                  inv={inv}
                  acting={actingKey === `ch-${inv.wsid}-${inv.cname}-${inv.sent_time}`}
                  onAccept={() => actCh(inv, "accept")}
                  onReject={() => actCh(inv, "reject")}
                />
              ))}
            </Stack>
          )}

          <Divider mb="xl" />

          {/* History section */}
          <Group gap="xs" mb="md">
            <Title order={4} m={0}>
              History
            </Title>
            <Badge color="gray" variant="light">
              {historyCount}
            </Badge>
          </Group>

          {historyCount === 0 ? (
            <Paper withBorder p="lg" radius="md">
              <Text c="dimmed">No past invitations.</Text>
            </Paper>
          ) : (
            <Stack gap="md">
              {historyWs.map((inv) => (
                <WsInvCard key={`ws-${inv.wsid}-${inv.sent_time}`} inv={inv} historical />
              ))}
              {historyCh.map((inv) => (
                <ChInvCard
                  key={`ch-${inv.wsid}-${inv.cname}-${inv.sent_time}`}
                  inv={inv}
                  historical
                />
              ))}
            </Stack>
          )}
        </>
      )}
    </Box>
  );
}

// ── Cards ────────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: api.InvStatus }) {
  if (status === "pending") return <Badge size="xs" color="yellow" variant="light">Pending</Badge>;
  if (status === "accepted") return <Badge size="xs" color="green" variant="light">Accepted</Badge>;
  return <Badge size="xs" color="red" variant="light">Declined</Badge>;
}

interface WsCardProps {
  inv: WsInv;
  historical?: boolean;
  acting?: boolean;
  onAccept?: () => void;
  onReject?: () => void;
}

function WsInvCard({ inv, historical, acting, onAccept, onReject }: WsCardProps) {
  return (
    <Paper withBorder p="lg" radius="md" style={historical ? { opacity: 0.75 } : undefined}>
      <Group justify="space-between" align="flex-start">
        <Group gap="md" align="flex-start">
          <Box
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              background: "var(--mantine-color-indigo-1)",
              color: "var(--mantine-color-indigo-6)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconBuildingCommunity size={20} />
          </Box>
          <Box>
            <Group gap={6} mb={2}>
              <Text fw={600}>Workspace · {inv.wsname}</Text>
              <StatusBadge status={inv.status} />
            </Group>
            <Text size="sm" c="dimmed">
              Invited by @{inv.inviter_username} · {formatTime(inv.sent_time)}
            </Text>
          </Box>
        </Group>
        {!historical && onAccept && onReject && (
          <Group gap="sm">
            <Button variant="default" onClick={onReject} loading={acting}>
              Decline
            </Button>
            <Button onClick={onAccept} loading={acting}>
              Accept
            </Button>
          </Group>
        )}
      </Group>
    </Paper>
  );
}

interface ChCardProps {
  inv: ChInv;
  historical?: boolean;
  acting?: boolean;
  onAccept?: () => void;
  onReject?: () => void;
}

function ChInvCard({ inv, historical, acting, onAccept, onReject }: ChCardProps) {
  return (
    <Paper withBorder p="lg" radius="md" style={historical ? { opacity: 0.75 } : undefined}>
      <Group justify="space-between" align="flex-start">
        <Group gap="md" align="flex-start">
          <Box
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              background: "var(--mantine-color-gray-1)",
              color: "var(--mantine-color-gray-7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconHash size={20} />
          </Box>
          <Box>
            <Group gap={6} mb={2}>
              <Text fw={600}>
                #{inv.cname} · {inv.wsname}
              </Text>
              <StatusBadge status={inv.status} />
            </Group>
            <Text size="sm" c="dimmed">
              Invited by @{inv.inviter_username} · {formatTime(inv.sent_time)}
            </Text>
          </Box>
        </Group>
        {!historical && onAccept && onReject && (
          <Group gap="sm">
            <Button variant="default" onClick={onReject} loading={acting}>
              Decline
            </Button>
            <Button onClick={onAccept} loading={acting}>
              Accept
            </Button>
          </Group>
        )}
      </Group>
    </Paper>
  );
}
