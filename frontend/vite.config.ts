import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Development only: keep /api paths and the backend's HTTP contract intact.
    proxy: { "/api": { target: "http://127.0.0.1:3001" }, "/auth": { target: "http://127.0.0.1:3001" } },
  },
});
