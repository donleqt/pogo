import { defineConfig } from "@playwright/test";

export default defineConfig({
  forbidOnly: true,
  testDir: "entrypoints",
  testMatch: "**/*.e2e.ts",
  use: {
    // Below the test's own limit, so an error names the step that hangs.
    actionTimeout: 10_000,
    trace: "retain-on-failure",
  },
});
