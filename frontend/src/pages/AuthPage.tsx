import { useState, useEffect } from "react";
import {
  Paper,
  Group,
  Text,
  Stack,
  TextInput,
  PasswordInput,
  Button,
  SegmentedControl,
  Box,
  Center,
  Alert,
} from "@mantine/core";
import { IconMessageCircle2, IconAlertCircle } from "@tabler/icons-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth";
import { ApiError } from "../api";

export function AuthPage() {
  const [tab, setTab] = useState<"login" | "register">("login");

  // Login fields
  const [usernameOrEmail, setUsernameOrEmail] = useState("");
  const [password, setPassword] = useState("");

  // Extra register fields
  const [regEmail, setRegEmail] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regNickname, setRegNickname] = useState("");
  const [regPassword, setRegPassword] = useState("");

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { login, register, user } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();

  useEffect(() => {
    if (!user) return;
    nav(params.get("next") || "/dashboard", { replace: true });
  }, [user, nav, params]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (tab === "login") {
        await login(usernameOrEmail, password);
      } else {
        await register(regEmail, regUsername, regPassword, regNickname || undefined);
      }
      // Redirect when `user` updates (see useEffect below).
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code) {
        setError(`${err.message} (${err.code})`);
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Center style={{ minHeight: "100vh", background: "#f7f8fb" }}>
      <Paper withBorder p="xl" radius="lg" style={{ width: 420 }}>
        <Group mb="lg" gap="sm">
          <Box
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              background: "var(--mantine-color-indigo-6)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
            }}
          >
            <IconMessageCircle2 size={24} />
          </Box>
          <Box>
            <Text fw={700} size="lg" lh={1}>
              snickr
            </Text>
            <Text size="xs" c="dimmed">
              Team messaging
            </Text>
          </Box>
        </Group>

        <SegmentedControl
          fullWidth
          value={tab}
          onChange={(v) => {
            setTab(v as "login" | "register");
            setError("");
          }}
          data={[
            { value: "login", label: "Log in" },
            { value: "register", label: "Register" },
          ]}
          mb="md"
        />

        {error && (
          <Alert icon={<IconAlertCircle size={16} />} color="red" mb="sm" radius="md">
            {error}
          </Alert>
        )}

        <form onSubmit={submit}>
          {tab === "login" ? (
            <Stack gap="sm">
              <TextInput
                label="Email or username"
                placeholder="you@example.com"
                value={usernameOrEmail}
                onChange={(e) => setUsernameOrEmail(e.currentTarget.value)}
                required
                autoFocus
              />
              <PasswordInput
                label="Password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                required
              />
              <Button type="submit" size="md" fullWidth mt="sm" loading={submitting}>
                Log in
              </Button>
            </Stack>
          ) : (
            <Stack gap="sm">
              <TextInput
                label="Display name (optional)"
                placeholder="Your name"
                value={regNickname}
                onChange={(e) => setRegNickname(e.currentTarget.value)}
              />
              <TextInput
                label="Username"
                placeholder="e.g. alex"
                value={regUsername}
                onChange={(e) => setRegUsername(e.currentTarget.value)}
                required
              />
              <TextInput
                label="Email"
                placeholder="you@example.com"
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.currentTarget.value)}
                required
              />
              <PasswordInput
                label="Password"
                placeholder="••••••••"
                value={regPassword}
                onChange={(e) => setRegPassword(e.currentTarget.value)}
                required
              />
              <Button type="submit" size="md" fullWidth mt="sm" loading={submitting}>
                Create account
              </Button>
            </Stack>
          )}
        </form>
      </Paper>
    </Center>
  );
}
