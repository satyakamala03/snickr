import { useState } from "react";
import {
  Box,
  Title,
  Text,
  Paper,
  Group,
  Button,
  TextInput,
  Stack,
  Table,
  Badge,
  Alert,
  Code,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconUserPlus, IconShield, IconCrown, IconAlertTriangle } from "@tabler/icons-react";
import { useParams, Navigate } from "react-router-dom";
import { useWorkspaceCtx } from "../layouts/WorkspaceLayout";
import { ColorAvatar } from "../components/Avatar";
import * as api from "../api";
import { isDevMockApi } from "../devMock";

export function AdminPage() {
  const { wsid: wsidStr } = useParams();
  const wsid = Number(wsidStr);
  const { workspace, members, isAdmin, reload } = useWorkspaceCtx();

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [promotingUid, setPromotingUid] = useState<number | null>(null);

  if (!workspace) return <Navigate to="/dashboard" replace />;

  if (!isAdmin) {
    return (
      <Box p="xl">
        <Title order={3}>You're not an admin of {workspace.wsname}.</Title>
        <Text c="dimmed" mt="sm">
          Only admins can manage members.
        </Text>
      </Box>
    );
  }

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      await api.inviteToWorkspace(wsid, inviteEmail.trim());
      notifications.show({
        title: "Invitation sent",
        message: `${inviteEmail} will receive a pending invitation.`,
        color: "indigo",
      });
      setInviteEmail("");
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not send invitation.",
        color: "red",
      });
    } finally {
      setInviting(false);
    }
  };

  const handlePromote = async (uid: number, nickname: string) => {
    setPromotingUid(uid);
    try {
      await api.promoteAdmin(wsid, uid);
      notifications.show({
        title: "Promoted",
        message: `${nickname} is now an admin.`,
        color: "indigo",
      });
      reload(); // refresh member list
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not promote member.",
        color: "red",
      });
    } finally {
      setPromotingUid(null);
    }
  };

  const sorted = [...members].sort(
    (a, b) => Number(b.is_admin) - Number(a.is_admin) ||
      (a.nickname || a.username).localeCompare(b.nickname || b.username)
  );

  return (
    <Box style={{ flex: 1, padding: "32px 40px", overflowY: "auto" }}>
      <Title order={2} mb={6}>
        {workspace.wsname} · Admin settings
      </Title>
      <Text c="dimmed" mb="xl">
        Manage members and invitations for this workspace.
      </Text>

      {isDevMockApi() && (
        <Alert
          icon={<IconAlertTriangle size={18} />}
          color="yellow"
          title="Mock API is on"
          mb="lg"
        >
          Invites from this browser only update MSW&apos;s fake DB. For PostgreSQL (what teammates see with{" "}
          <Code>VITE_USE_MOCK=false</Code>), run the same locally when testing against Flask.
        </Alert>
      )}

      <Paper withBorder p="lg" radius="md" mb="lg">
        <Group gap="xs" mb="xs">
          <IconUserPlus size={18} />
          <Title order={5} m={0}>
            Invite by email
          </Title>
        </Group>
        <Text size="sm" c="dimmed" mb="md">
          Only workspace admins can send workspace invitations. Invites show up in the recipient&apos;s{" "}
          <strong>Invitations</strong> inbox in this app — no separate email is sent. They must register or log in with
          that exact email.
        </Text>
        <form onSubmit={handleInvite}>
          <Group gap="sm">
            <TextInput
              type="email"
              placeholder="someone@example.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.currentTarget.value)}
              style={{ flex: 1 }}
              required
            />
            <Button type="submit" loading={inviting}>
              Send invite
            </Button>
          </Group>
        </form>
      </Paper>

      <Paper withBorder p="lg" radius="md">
        <Group gap="xs" mb="md">
          <IconShield size={18} />
          <Title order={5} m={0}>
            Members
          </Title>
          <Badge variant="light" color="gray">
            {members.length}
          </Badge>
        </Group>

        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Username</Table.Th>
              <Table.Th>Role</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {sorted.map((m) => (
              <Table.Tr key={m.uid}>
                <Table.Td>
                  <Group gap="sm">
                    <ColorAvatar id={m.uid} name={m.nickname || m.username} size={28} />
                    <Text size="sm" fw={500}>
                      {m.nickname || m.username}
                    </Text>
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" c="dimmed">
                    @{m.username}
                  </Text>
                </Table.Td>
                <Table.Td>
                  {m.is_admin ? (
                    <Badge color="indigo" variant="light" leftSection={<IconCrown size={12} />}>
                      Admin
                    </Badge>
                  ) : (
                    <Badge color="gray" variant="light">
                      Member
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td style={{ textAlign: "right" }}>
                  {!m.is_admin && (
                    <Button
                      size="xs"
                      variant="light"
                      loading={promotingUid === m.uid}
                      onClick={() => handlePromote(m.uid, m.nickname || m.username)}
                    >
                      Promote to admin
                    </Button>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Paper>
    </Box>
  );
}
