import { defineConfig, devices } from "@playwright/test";
import { OWNER_STATE, PORT } from "./e2e/support/paths";

const baseURL = `http://localhost:${PORT}`;

/**
 * End-to-end tests. `npm run test:e2e` starts its own dev server on port 3100
 * with a throwaway demo farm (see e2e/server.mjs), so your real data is safe.
 *
 * Tests share one data file, so they run one at a time; each spec file resets
 * the farm to the fresh demo data before it starts.
 */
export default defineConfig({
  testDir: "./e2e",
  // One folder per port, so runs on different ports don't trip over each other.
  outputDir: PORT === "3100" ? "test-results" : `.e2e/${PORT}/results`,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 45_000,
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: OWNER_STATE },
      dependencies: ["setup"],
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], storageState: OWNER_STATE },
      dependencies: ["setup"],
      testMatch: /mobile\.spec\.ts/,
    },
  ],
  webServer: {
    command: "node e2e/server.mjs",
    url: baseURL,
    env: { E2E_PORT: PORT },
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
