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
  // In development: intercept /api/* with MSW so you can test without the backend.
  // Remove this block (or set VITE_USE_MOCK=false) when the real backend is running.
  if ((import.meta as any).env.DEV && (import.meta as any).env.VITE_USE_MOCK !== "false") {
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
