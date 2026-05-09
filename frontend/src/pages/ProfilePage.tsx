import { useState } from "react";
import {
  Box,
  Title,
  Paper,
  Group,
  Stack,
  Text,
  TextInput,
  PasswordInput,
  Button,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { ColorAvatar } from "../components/Avatar";
import { useAuth } from "../auth";
import * as api from "../api";

export function ProfilePage() {
  const { user, logout, refreshUser } = useAuth();

  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [savingNick, setSavingNick] = useState(false);

  const [currentPw, setCurrentPw] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  if (!user) return null;

  const saveNick = async () => {
    setSavingNick(true);
    try {
      await api.updateMe({ nickname: nickname.trim() || user.nickname });
      await refreshUser();
      notifications.show({ title: "Saved", message: "Nickname updated.", color: "indigo" });
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not update nickname.",
        color: "red",
      });
    } finally {
      setSavingNick(false);
    }
  };

  const updatePw = async () => {
    if (!currentPw || !pw || pw !== pw2) return;
    setSavingPw(true);
    try {
      await api.updateMe({ current_password: currentPw, password: pw });
      setCurrentPw("");
      setPw("");
      setPw2("");
      notifications.show({ title: "Password updated", message: "Use it next time you log in.", color: "indigo" });
    } catch (err: unknown) {
      notifications.show({
        title: "Error",
        message: err instanceof Error ? err.message : "Could not update password.",
        color: "red",
      });
    } finally {
      setSavingPw(false);
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  return (
    <Box
      style={{ flex: 1, padding: "48px 56px", maxWidth: 720, margin: "0 auto", width: "100%" }}
    >
      <Title order={2} mb="lg">
        Profile
      </Title>

      <Paper withBorder p="lg" radius="md" mb="md">
        <Group gap="md">
          <ColorAvatar id={user.uid} name={user.nickname || user.username} size={64} online />
          <Box>
            <Title order={4} m={0}>
              {user.nickname || user.username}
            </Title>
            <Text c="dimmed" size="sm">
              @{user.username}
            </Text>
            <Text c="dimmed" size="sm">
              {user.email}
            </Text>
          </Box>
        </Group>
      </Paper>

      <Paper withBorder p="lg" radius="md" mb="md">
        <Title order={5} mb="sm">
          Display name
        </Title>
        <Group align="flex-end" gap="sm">
          <TextInput
            value={nickname}
            onChange={(e) => setNickname(e.currentTarget.value)}
            style={{ flex: 1 }}
          />
          <Button onClick={saveNick} loading={savingNick}>
            Save
          </Button>
        </Group>
      </Paper>

      <Paper withBorder p="lg" radius="md" mb="md">
        <Title order={5} mb="sm">
          Change password
        </Title>
        <Stack gap="sm">
          <PasswordInput
            placeholder="Current password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.currentTarget.value)}
          />
          <PasswordInput
            placeholder="New password"
            value={pw}
            onChange={(e) => setPw(e.currentTarget.value)}
          />
          <PasswordInput
            placeholder="Confirm password"
            value={pw2}
            onChange={(e) => setPw2(e.currentTarget.value)}
          />
          <Button
            onClick={updatePw}
            disabled={!currentPw || !pw || pw !== pw2}
            loading={savingPw}
            variant={pw && pw === pw2 ? "filled" : "light"}
            style={{ alignSelf: "flex-start" }}
          >
            Update password
          </Button>
        </Stack>
      </Paper>

      <Button variant="default" onClick={handleLogout}>
        Log out
      </Button>
    </Box>
  );
}
