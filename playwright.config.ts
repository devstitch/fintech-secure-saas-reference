import { defineConfig, devices } from "@playwright/test";

/**
 * Prefer localhost. Use `next dev` (not `next start`): `next start` forces NODE_ENV=production,
 * which refuses Stripe test keys / STRIPE_MODE=test (docs/fintech/09, P10).
 */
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
  // Prefer an already-running `next dev` / `next start`; otherwise start next dev for test keys.
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      ...process.env,
      NODE_ENV: "development",
      APP_ORIGIN: baseURL,
      // Match typical local .env; Secure cookies still work on http://localhost in Chromium.
      COOKIE_SECURE: process.env.COOKIE_SECURE ?? "false",
      // F-05: the e2e server stands in for a deployment behind a trusted ingress, so each
      // simulated client gets its own login limiter bucket instead of sharing 127.0.0.1.
      TRUST_PROXY: "true",
    },
  },
});
