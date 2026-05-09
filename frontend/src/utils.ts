// Deterministic color for a user/workspace based on its id.
const PALETTE = [
  "#3b48ff", // indigo
  "#9333ea", // purple
  "#16a34a", // green
  "#ea580c", // orange
  "#0ea5e9", // sky
  "#ec4899", // pink
  "#facc15", // yellow
  "#0d9488", // teal
];

export function colorFor(id: number | string): string {
  const n =
    typeof id === "number"
      ? id
      : Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0);
  return PALETTE[Math.abs(n) % PALETTE.length];
}

export function initialOf(name: string): string {
  return (name.trim()[0] ?? "?").toUpperCase();
}

// "2026-04-21 14:32" -> "Yesterday" / "Today" / "Apr 12" / "2:32 PM"
export function formatTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso.replace(" ", "T"));
  if (isNaN(d.getTime())) return iso;
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  if (sameDay(d, yesterday)) return "Yesterday";
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}

export function compareByName<T extends { name?: string; cname?: string }>(
  a: T,
  b: T
): number {
  const an = (a.name ?? a.cname ?? "").toLowerCase();
  const bn = (b.name ?? b.cname ?? "").toLowerCase();
  return an.localeCompare(bn);
}
