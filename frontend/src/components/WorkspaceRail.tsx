import { useState, useEffect } from "react";
import {
  Stack,
  Box,
  ActionIcon,
  Tooltip,
  Divider,
  Modal,
  TextInput,
  Textarea,
  Button,
  Group,
} from "@mantine/core";
import { IconPlus, IconSearch, IconUser, IconInbox } from "@tabler/icons-react";
import { Indicator } from "@mantine/core";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { ColorAvatar } from "./Avatar";
import { palette } from "../theme";
import * as api from "../api";

const RAIL_W = 72;

export function WorkspaceRail() {
  const navigate = useNavigate();
  const params = useParams();
  const location = useLocation();

  const [wsList, setWsList] = useState<api.WorkspaceSummary[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api.getWorkspaces().then(setWsList).catch(console.error);
  }, [tick]);

  // Refresh pending count whenever the route changes (so it updates after Accept/Decline).
  useEffect(() => {
    api
      .getInvitations()
      .then((r) => setPendingCount(r.workspace.length + r.channel.length))
      .catch(() => setPendingCount(0));
  }, [location.pathname]);

  const activeWsid = params.wsid ? Number(params.wsid) : null;
  const onSearch = location.pathname.startsWith("/search");
  const onProfile = location.pathname.startsWith("/me");
  const onInbox = location.pathname.startsWith("/invitations");

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creating, setCreating] = useState(false);

  const closeAndReset = () => {
    setOpen(false);
    setName("");
    setDescription("");
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const { wsid } = await api.createWorkspace(name.trim(), description.trim() || undefined);
      setTick((n) => n + 1);
      closeAndReset();
      navigate(`/w/${wsid}`);
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <Box
        style={{
          width: RAIL_W,
          background: palette.rail,
          flexShrink: 0,
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "16px 0",
          gap: 10,
        }}
      >
        <Stack gap={10} align="center">
          {wsList.map((w) => {
            const active = activeWsid === w.wsid;
            return (
              <Tooltip key={w.wsid} label={w.wsname} position="right" withArrow>
                <Box pos="relative">
                  {active && (
                    <Box
                      pos="absolute"
                      style={{
                        left: -16,
                        top: 6,
                        bottom: 6,
                        width: 4,
                        background: "white",
                        borderRadius: 4,
                      }}
                    />
                  )}
                  <Box onClick={() => navigate(`/w/${w.wsid}`)} style={{ cursor: "pointer" }}>
                    <ColorAvatar id={w.wsid} name={w.wsname} size={44} square />
                  </Box>
                </Box>
              </Tooltip>
            );
          })}

          <Tooltip label="Create workspace" position="right" withArrow>
            <ActionIcon
              variant="filled"
              color="dark.5"
              size={44}
              radius="md"
              onClick={() => setOpen(true)}
              aria-label="Create workspace"
            >
              <IconPlus size={20} />
            </ActionIcon>
          </Tooltip>
        </Stack>

        <Divider color="dark.5" w={36} my={10} />

        <Tooltip label="Search" position="right" withArrow>
          <ActionIcon
            variant={onSearch ? "filled" : "subtle"}
            color={onSearch ? "indigo" : "gray"}
            size={44}
            radius="xl"
            onClick={() => navigate("/search")}
            aria-label="Search"
            style={onSearch ? {} : { color: "#94a3b8" }}
          >
            <IconSearch size={20} />
          </ActionIcon>
        </Tooltip>

        <Box style={{ flex: 1 }} />

        <Tooltip label="Invitations" position="right" withArrow>
          <Indicator
            label={pendingCount > 0 ? pendingCount : undefined}
            disabled={pendingCount === 0}
            color="red"
            size={16}
            offset={6}
          >
            <ActionIcon
              variant={onInbox ? "filled" : "subtle"}
              color={onInbox ? "indigo" : "gray"}
              size={44}
              radius="xl"
              onClick={() => navigate("/invitations")}
              aria-label="Invitations"
              style={onInbox ? {} : { color: "#94a3b8" }}
            >
              <IconInbox size={20} />
            </ActionIcon>
          </Indicator>
        </Tooltip>

        <Tooltip label="Profile" position="right" withArrow>
          <ActionIcon
            variant={onProfile ? "filled" : "subtle"}
            color={onProfile ? "indigo" : "gray"}
            size={44}
            radius="xl"
            onClick={() => navigate("/me")}
            aria-label="Profile"
            style={onProfile ? {} : { color: "#94a3b8" }}
          >
            <IconUser size={20} />
          </ActionIcon>
        </Tooltip>
      </Box>

      <Modal
        opened={open}
        onClose={closeAndReset}
        title="Create a new workspace"
        radius="md"
        centered
        size="md"
      >
        <form onSubmit={submitCreate}>
          <Stack gap="sm">
            <TextInput
              label="Workspace name"
              placeholder="e.g. Acme HQ"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              data-autofocus
              required
            />
            <Textarea
              label="Description"
              placeholder="What is this workspace for? (optional)"
              value={description}
              onChange={(e) => setDescription(e.currentTarget.value)}
              autosize
              minRows={2}
              maxRows={5}
            />
            <Group justify="flex-end" gap="sm" mt="xs">
              <Button variant="default" onClick={closeAndReset}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim()} loading={creating}>
                Create
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </>
  );
}
