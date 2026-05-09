import { createTheme, MantineColorsTuple } from "@mantine/core";

// Indigo-ish primary, matching the prototype.
const indigo: MantineColorsTuple = [
  "#eef0ff",
  "#dadcff",
  "#b1b6ff",
  "#858eff",
  "#606bff",
  "#4955ff",
  "#3b48ff",
  "#2d39e6",
  "#2532cd",
  "#1a28b3",
];

export const theme = createTheme({
  primaryColor: "indigo",
  primaryShade: 6,
  colors: { indigo },
  defaultRadius: "md",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, "Helvetica Neue", Arial, sans-serif',
  headings: {
    fontWeight: "700",
  },
});

// Hard-coded palette used by raw-CSS surfaces (sidebar, rail, etc.)
export const palette = {
  rail: "#0b1220",
  sidebar: "#0f172a",
  sidebarHover: "#1e293b",
  sidebarActive: "#3b48ff",
  border: "#e2e8f0",
  surface: "#ffffff",
  pageBg: "#f7f8fb",
  textMuted: "#64748b",
  online: "#22c55e",
};
