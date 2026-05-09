import { useEffect, useState } from "react";
import { Box, Title, Text, SimpleGrid, Paper, Group, Badge } from "@mantine/core";
import { IconShield } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { ColorAvatar } from "../components/Avatar";
import * as api from "../api";

export function DashboardPage() {
  const nav = useNavigate();
  const [wsList, setWsList] = useState<api.WorkspaceSummary[]>([]);

  useEffect(() => {
    api.getWorkspaces().then(setWsList).catch(console.error);
  }, []);

  return (
    <Box style={{ flex: 1, padding: "48px 56px", overflowY: "auto" }}>
      <Title order={2} mb={4}>
        Your workspaces
      </Title>
      <Text c="dimmed" mb="xl">
        Sorted alphabetically. Pick one to jump in.
      </Text>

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
