/** True when Vite dev server runs MSW instead of proxying /api to Flask (default in dev). */
export function isDevMockApi(): boolean {
  const env = (import.meta as unknown as { env: { DEV?: boolean; VITE_USE_MOCK?: string } }).env;
  return Boolean(env.DEV && String(env.VITE_USE_MOCK ?? "") !== "false");
}
