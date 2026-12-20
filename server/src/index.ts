import { createApp } from "./app.js";
import { loadServerEnvironment, parseServerPort } from "./env.js";

let port: number;
let options: Parameters<typeof createApp>[0];
let production = process.env.NODE_ENV === "production";
try {
  loadServerEnvironment();
  production = process.env.NODE_ENV === "production";
  port = parseServerPort(process.env.PORT);
  if (production) {
    if (!process.env.PORT || port === 0) throw new Error("Invalid production port.");
    const { productionOptions } = await import("./production.js");
    options = await productionOptions(process.env);
  }
} catch (error) {
  // Production diagnostics deliberately omit all configuration details.
  console.error("Backend startup failed: " + (production ? "invalid production configuration" : (error instanceof Error ? error.message : "Invalid server configuration.")));
  process.exit(1);
}
const server = createApp(options);
server.on("error", () => { console.error("Backend startup failed: listener_error"); process.exitCode = 1; });
server.listen(port, production ? "0.0.0.0" : "127.0.0.1", () => {
  const address = server.address();
  const shownPort = address !== null && typeof address === "object" ? address.port : port;
  console.log("AquaResilience backend: http://127.0.0.1:" + shownPort + "/api/health");
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.close());
