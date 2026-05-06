import { useEffect, useState, useRef } from "react";
import {
  Box,
  Title,
  Text,
  TextInput,
  Stack,
  Paper,
  Group,
  Select,
  Loader,
} from "@mantine/core";
import { IconSearch, IconHash } from "@tabler/icons-react";
import { useSearchParams, Link } from "react-router-dom";
import { ColorAvatar } from "../components/Avatar";
import { formatTime } from "../utils";
import * as api from "../api";

const ALL = "all";

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const wParam = params.get("w") ?? ALL;

  const [wsList, setWsList] = useState<api.WorkspaceSummary[]>([]);
  const [results, setResults] = useState<api.SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Fetch workspace list once for the filter dropdown.
  useEffect(() => {
    api.getWorkspaces().then(setWsList).catch(console.error);
  }, []);

  // Debounced search: fire 300ms after q or wsid filter changes.
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    clearTimeout(timer.current);
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(() => {
      const wsid = wParam === ALL ? undefined : Number(wParam);
      api
        .searchMessages(q, wsid)
        .then(setResults)
        .catch(console.error)
        .finally(() => setSearching(false));
    }, 300);
    return () => clearTimeout(timer.current);
  }, [q, wParam]);

  const updateParams = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === ALL) next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const wsOptions = [
    { value: ALL, label: "All workspaces" },
    ...wsList.map((w) => ({ value: String(w.wsid), label: w.wsname })),
  ];

  return (
    <Box
      style={{ flex: 1, padding: "48px 56px", maxWidth: 880, margin: "0 auto", width: "100%" }}
    >
      <Title order={2} mb={4}>
        Search
      </Title>
      <Text c="dimmed" mb="lg">
        Find messages across channels you belong to.
      </Text>

      <Group gap="sm" mb="lg" align="flex-start">
        <TextInput
          size="md"
          placeholder="Search messages…"
          value={q}
          onChange={(e) => updateParams({ q: e.currentTarget.value })}
          leftSection={<IconSearch size={18} />}
          rightSection={searching ? <Loader size={14} /> : null}
          autoFocus
          style={{ flex: 1 }}
        />
        <Select
          size="md"
          value={wParam}
          onChange={(v) => updateParams({ w: v ?? ALL })}
          data={wsOptions}
          allowDeselect={false}
          checkIconPosition="right"
          style={{ minWidth: 200 }}
          aria-label="Workspace filter"
        />
      </Group>

      {!q.trim() && <Text size="sm" c="dimmed">Start typing to search.</Text>}

      {q.trim() && !searching && results.length === 0 && (
        <Text size="sm" c="dimmed">
          No matches for "{q}"
          {wParam !== ALL &&
            ` in ${wsList.find((w) => String(w.wsid) === wParam)?.wsname ?? wParam}`}
          .
        </Text>
      )}

      {results.length > 0 && (
        <Text size="xs" c="dimmed" mb="sm">
          {results.length} {results.length === 1 ? "result" : "results"}
        </Text>
      )}

      <Stack gap="sm">
        {results.map((m) => (
          <Paper
            key={m.mid}
            withBorder
            p="md"
            radius="md"
            component={Link}
            to={`/w/${m.wsid}/${m.cname}?highlight=${m.mid}`}
            style={{ textDecoration: "none", color: "inherit" }}
          >
            <Group gap="sm" mb={6} c="dimmed">
              <Group gap={4}>
                <IconHash size={14} />
                <Text size="xs" fw={600}>
                  {m.cname}
                </Text>
              </Group>
              <Text size="xs">·</Text>
              <Text size="xs">
                {wsList.find((w) => w.wsid === m.wsid)?.wsname ?? `ws ${m.wsid}`}
              </Text>
              <Text size="xs">·</Text>
              <Text size="xs">{formatTime(m.sent_time)}</Text>
            </Group>
            <Group align="flex-start" gap="sm">
              <ColorAvatar id={m.uid} name={m.username} size={28} />
              <Box>
                <Text size="sm" fw={600}>
                  {m.username}
                </Text>
                <Text size="sm">{highlightMatch(m.content, q)}</Text>
              </Box>
            </Group>
          </Paper>
        ))}
      </Stack>
    </Box>
  );
}

function highlightMatch(text: string, q: string): React.ReactNode {
  if (!q.trim()) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark style={{ background: "#fef08a", padding: "0 2px", borderRadius: 2 }}>
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}
