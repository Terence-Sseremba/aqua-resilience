import { createApp } from "./app.js";

// Local-only foundation server; deployment and environment configuration are separate work.
const server = createApp();
server.on("error", (error) => {
  console.error("Backend startup failed:", error.message);
  process.exitCode = 1;
});
server.listen(3001, "127.0.0.1", () => {
  console.log("AquaResilience backend: http://127.0.0.1:3001/api/health");
});

// Close the listener on normal development shutdown instead of leaving the port occupied.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close());
}
