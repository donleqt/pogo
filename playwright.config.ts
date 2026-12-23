import { defineConfig } from "@playwright/test";

export default defineConfig({
  forbidOnly: true,
  testDir: "entrypoints",
  testMatch: "**/*.e2e.ts",
});
