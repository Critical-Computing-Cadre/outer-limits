import { defineConfig } from "@playwright/test";

// Chrome only: Playwright can't load an extension into Firefox. No test opens a real site (ADR 4).
export default defineConfig({
  testDir: "browser",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "list",
});
