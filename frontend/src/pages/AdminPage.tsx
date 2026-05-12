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
  Modal,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconUserPlus, IconShield, IconCrown, IconUserMinus } from "@tabler/icons-react";
import { useParams, Navigate } from "react-router-dom";
import { useWorkspaceCtx } from "../layouts/WorkspaceLayout";
import { useAuth } from "../auth";
import { ColorAvatar } from "../components/Avatar";
import * as api from "../api";

type Member = ReturnType<typeof useWorkspaceCtx>["members"][number];

export function AdminPage() {
  const { wsid: wsidStr } = useParams();
  const wsid = Number(wsidStr);
  const { workspace, members, isAdmin, reload } = useWorkspaceCtx();
  const { user } = useAuth();

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [promotingUid, setPromotingUid] = useState<number | null>(null);

  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [removing, setRemoving] = useState(false);
  const closeRemove = () => { if (!removing) setRemoveTarget(null); };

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

  const handleRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await api.removeWorkspaceMember(wsid, removeTarget.uid);
      notifications.show({
        title: "Member removed",
        message: `${removeTarget.nickname || removeTarget.username} no longer has access to this workspace.`,
        color: "indigo",
      });
      setRemoveTarget(null);
      await reload();
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not remove member.",
        color: "red",
      });
    } finally {
      setRemoving(false);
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

      <Paper withBorder p="lg" radius="md" mb="lg">
        <Group gap="xs" mb="xs">
          <IconUserPlus size={18} />
          <Title order={5} m={0}>
            Invite by email
          </Title>
        </Group>
        <Text size="sm" c="dimmed" mb="md">
          Only workspace admins can send workspace invitations.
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
                  <Group gap="xs" justify="flex-end">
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
                    {!m.is_admin && m.uid !== user?.uid && (
                      <Button
                        size="xs"
                        variant="light"
                        color="red"
                        leftSection={<IconUserMinus size={14} />}
                        onClick={() => setRemoveTarget(m)}
                      >
                        Remove
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Paper>

      <Modal
        opened={!!removeTarget}
        onClose={closeRemove}
        title="Remove member"
        radius="md"
        centered
        size="sm"
      >
        {removeTarget && (
          <Stack gap="sm">
            <Text size="sm">
              Remove <strong>{removeTarget.nickname || removeTarget.username}</strong> from {workspace.wsname}? They will lose access to all channels in this workspace, but their account and past messages are preserved.
            </Text>
            <Group justify="flex-end" gap="sm" mt="xs">
              <Button type="button" variant="default" onClick={closeRemove} disabled={removing}>
                Cancel
              </Button>
              <Button color="red" onClick={handleRemove} loading={removing}>
                Remove
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Box>
  );
}
