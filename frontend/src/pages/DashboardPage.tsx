import { useEffect, useState } from "react";
import { Box, Title, Text, SimpleGrid, Paper, Group, Badge, Button, Stack } from "@mantine/core";
import { IconShield, IconBuildingCommunity, IconMailbox, IconArrowLeft } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { ColorAvatar } from "../components/Avatar";
import * as api from "../api";

export function DashboardPage() {
  const nav = useNavigate();
  const [wsList, setWsList] = useState<api.WorkspaceSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getWorkspaces()
      .then(setWsList)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const isEmpty = !loading && wsList.length === 0;

  return (
    <Box style={{ flex: 1, padding: "48px 56px", overflowY: "auto" }}>
      <Title order={2} mb={4}>
        Your workspaces
      </Title>
      <Text c="dimmed" mb="xl">
        Sorted alphabetically. Pick one to jump in.
      </Text>

      {isEmpty && (
        <Paper
          withBorder
          radius="md"
          p="xl"
          maw={560}
          style={{ background: "white" }}
        >
          <Stack gap="md" align="center" style={{ textAlign: "center" }}>
            <Box
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                background: "var(--mantine-color-indigo-1)",
                color: "var(--mantine-color-indigo-6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconBuildingCommunity size={28} />
            </Box>
            <Box>
              <Title order={4} mb={4}>
                You're not in any workspaces yet
              </Title>
              <Text size="sm" c="dimmed">
                Workspaces are where your team chats, organizes channels, and shares DMs.
                Create one to get started, or check your inbox for pending invitations.
              </Text>
            </Box>
            <Group gap="sm" mt="xs">
              <Button
                variant="default"
                leftSection={<IconMailbox size={16} />}
                onClick={() => nav("/invitations")}
              >
                View invitations
              </Button>
            </Group>
            <Group gap={6} c="dimmed" mt={4}>
              <IconArrowLeft size={14} />
              <Text size="xs" c="dimmed">
                Or use the <Text span fw={600}>+</Text> button on the left rail to create a workspace.
              </Text>
            </Group>
          </Stack>
        </Paper>
      )}

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" maw={1100}>
        {wsList.map((w) => (
          <Paper
            key={w.wsid}
            withBorder
            radius="md"
            p="lg"
            onClick={() => nav(`/w/${w.wsid}`)}
            style={{ cursor: "pointer" }}
          >
            <Group align="flex-start" gap="md">
              <ColorAvatar id={w.wsid} name={w.wsname} size={56} square />
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Title order={4} mb={4} lh={1.1}>
                  {w.wsname}
                </Title>
                {w.description && (
                  <Text size="sm" c="dimmed" truncate>
                    {w.description}
                  </Text>
                )}
              </Box>
            </Group>

            <Group gap={8} mt="md">
              {w.role === "admin" && (
                <Badge
                  color="indigo"
                  variant="light"
                  leftSection={<IconShield size={12} />}
                  styles={{ root: { textTransform: "none" } }}
                >
                  Admin
                </Badge>
              )}
              <Badge color="gray" variant="light" styles={{ root: { textTransform: "none" } }}>
                Member since {new Date(w.joined_at).toLocaleDateString()}
              </Badge>
            </Group>
          </Paper>
        ))}
      </SimpleGrid>
    </Box>
  );
}
