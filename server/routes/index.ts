import { createAdapterProvider, createApp } from "./app"

// Local-only development server for the action API. Deployment is separate work.
try {
  process.loadEnvFile()
} catch {
  // No .env file; the values may still be in the real environment.
}

// Port 0 asks the system for a free port, which the tests use.
const port = Number(process.env.PORT ?? 3001)
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error("Backend startup failed: PORT must be a port number.")
  process.exit(1)
}

const server = createApp({ getAdapter: createAdapterProvider(process.env) })
server.on("error", error => {
  console.error("Backend startup failed:", error.message)
  process.exitCode = 1
})
server.listen(port, "127.0.0.1", () => {
  const address = server.address()
  const shownPort = address !== null && typeof address === "object" ? address.port : port
  console.log(`AquaResilience action API: http://127.0.0.1:${shownPort}/api/actions`)
})

// Close the listener on normal shutdown instead of leaving the port occupied.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.close())
}
