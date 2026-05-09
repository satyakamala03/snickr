import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./index.css";

import App from "./App";
import { theme } from "./theme";
import { AuthProvider } from "./auth";

async function bootstrap() {
  const dev = (import.meta as any).env.DEV;
  const mockEnv = String((import.meta as any).env.VITE_USE_MOCK ?? "");
  const useMock = mockEnv !== "false"; // dev default: mock on unless explicitly disabled

  // MSW registers a Service Worker; skipping worker.start() does not remove it.
  // When mocks are off, unregister so /api/* reaches the Vite proxy + Flask.
  if (dev && mockEnv === "false" && "serviceWorker" in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }

  if (dev && useMock) {
    const { worker } = await import("./mocks/browser");
    await worker.start({ onUnhandledRequest: "bypass" });
  }

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <MantineProvider theme={theme} defaultColorScheme="light">
        <Notifications position="top-right" />
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </MantineProvider>
    </React.StrictMode>
  );
}

bootstrap();
