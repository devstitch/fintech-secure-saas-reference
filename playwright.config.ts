import { defineConfig, devices } from "@playwright/test";

/** Prefer localhost so Secure session cookies work under `next start` (NODE_ENV=production). */
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  // Serial (F-05): every spec signs in as the shared seed users, and login rotates the session
  // (J8-T10), so parallel workers would sign each other out.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // Local sandbox often blocks Playwright's bundled browser install; CI installs it.
        ...(process.env.CI ? {} : { channel: "chrome" as const }),
      },
    },
  ],
  // Prefer an already-running `next start` / `next dev`; otherwise start production server.
  webServer: {
    command: "npm run start",
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      ...process.env,
      APP_ORIGIN: baseURL,
      COOKIE_SECURE: "true",
      // F-05: the e2e server stands in for a deployment behind a trusted ingress, so each
      // simulated client (helpers/auth.ts sends its own X-Forwarded-For) gets its own login
      // limiter bucket instead of the whole suite sharing 127.0.0.1. Limits are unchanged;
      // TRUST_PROXY=false (the default) is covered by J7-T7.
      TRUST_PROXY: "true",
    },
  },
});
