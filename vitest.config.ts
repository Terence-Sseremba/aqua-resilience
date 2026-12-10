import { defineConfig } from "vitest/config";

// Discover workspace unit tests, including the issue-owned server/notion and routes paths.
export default defineConfig({
  test: {
    environment: "node",
    include: ["server/**/*.test.ts", "shared/**/*.test.ts"],
    passWithNoTests: false,
  },
});
