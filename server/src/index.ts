import { createAdapterProvider, createApp } from "./app.js";
import { loadServerEnvironment, parseServerPort } from "./env.js";

// Local-only listener; hosting and public API exposure are separate work.
let port: number;
try {
  loadServerEnvironment();
  port = parseServerPort(process.env.PORT);
} catch (error) {
  // Loader/port diagnostics are fixed strings; never print private file contents.
  console.error("Backend startup failed: " + (error instanceof Error ? error.message : "Invalid server configuration."));
  process.exit(1);
}
const server = createApp({ getAdapter: createAdapterProvider(process.env) });
server.on("error", () => {
  console.error("Backend startup failed: listener_error");
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  const shownPort = address !== null && typeof address === "object" ? address.port : port;
  console.log("AquaResilience backend: http://127.0.0.1:" + shownPort + "/api/health");
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close());
}
