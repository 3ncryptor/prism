import { randomInt } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * Starts the app and a throwaway database, so a run never touches the database
 * named in .env. E2E_MODE=start tests the production build instead (run
 * `npm run build` first).
 */
const port = Number(process.env.E2E_PORT ?? 3100);
const mode = process.env.E2E_MODE === "start" ? "start" : "dev";
const OFFICER = /officer\.spec\.ts/;
const UPKEEP = /upkeep\.spec\.ts/;
const RESULTS = /results\.spec\.ts/;
const DASHBOARD = /dashboard\.spec\.ts/;
const baseURL = `http://localhost:${port}`;

// Playwright reads this file again in each worker, which inherits these values.
process.env.E2E_MONGO_PORT ??= String(randomInt(20_000, 40_000));
process.env.E2E_AI_PORT ??= String(randomInt(40_001, 49_000));
process.env.AI_SERVICE_SECRET = "test-secret-for-the-ai-service-only";
process.env.E2E_SERVER_LOG ??= join(mkdtempSync(join(tmpdir(), "prism-e2e-")), "server.log");
process.env.MONGODB_URI = `mongodb://127.0.0.1:${process.env.E2E_MONGO_PORT}/prism-e2e?directConnection=true`;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/globalSetup.ts",
  fullyParallel: true,
  // In dev mode the first visit to a page also compiles it, which is slow on a busy machine.
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "chromium", testIgnore: [OFFICER, UPKEEP, RESULTS, DASHBOARD], use: { ...devices["Desktop Chrome"] } },
    // Starts the real AI service, which would also read the resumes that the other tests upload.
    { name: "officer", testMatch: OFFICER, dependencies: ["chromium"], use: { ...devices["Desktop Chrome"] } },
    // After the officer tests, because both start the AI service on the same port.
    { name: "upkeep", testMatch: UPKEEP, dependencies: ["officer"], use: { ...devices["Desktop Chrome"] } },
    { name: "results", testMatch: RESULTS, dependencies: ["upkeep"], use: { ...devices["Desktop Chrome"] } },
    // Last, because it adds two whole seasons, which would change the numbers of every other test.
    { name: "dashboard", testMatch: DASHBOARD, dependencies: ["results"], use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // The log is also kept in a file, because emailed links are read from it.
    command: `npx next ${mode} --port ${port} 2>&1 | tee "${process.env.E2E_SERVER_LOG}"`,
    url: baseURL,
    // Another server on this port could be using a real database.
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      MONGODB_URI: process.env.MONGODB_URI,
      AUTH_SECRET: "test-secret-for-e2e-only",
      APP_ENV: "test",
      APP_BASE_URL: baseURL,
      SMTP_HOST: "",
      SIGNUP_EMAIL_DOMAIN: "",
      AI_SERVICE_URL: `http://127.0.0.1:${process.env.E2E_AI_PORT}`,
      AI_SERVICE_SECRET: process.env.AI_SERVICE_SECRET,
    },
  },
});
