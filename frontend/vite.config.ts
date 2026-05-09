import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Match Flask's bind address (`flask run` defaults to 127.0.0.1). Using `localhost`
    // can resolve to ::1 while nothing listens there, or confuse cookie scope vs the browser URL.
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5000",
        changeOrigin: true,
      },
    },
  },
});
