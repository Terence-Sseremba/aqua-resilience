import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Discover workspace unit tests, including the issue-owned server/notion and routes paths.
export default defineConfig({
  resolve: {
    // Frontend tests use the shared package's public entry point, read from source so they
    // do not depend on a prior `build:shared`.
    alias: {
      "@aquaresilience/shared": fileURLToPath(new URL("./shared/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./scripts/offline-test-setup.ts"],
    include: ["server/**/*.test.ts", "shared/**/*.test.ts", "frontend/**/*.test.ts"],
    passWithNoTests: false,
  },
});
