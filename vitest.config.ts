import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./tests/helpers/server-only-stub.ts"),
    },
  },
  test: {
    // Keep heavy Next.js boundary checks from racing each other.
    fileParallelism: false,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    setupFiles: ["./tests/helpers/vitest-setup.ts"],
    coverage: {
      provider: "v8",
      // FJ4-T5: the access rules file must stay at 100% branch coverage.
      include: ["src/server/policy/fintech.ts"],
      reporter: ["text", "json-summary"],
      thresholds: { branches: 100 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        // Frontend/UI workstream only — not part of default `npm test` (server unit+integration).
        extends: true,
        test: {
          name: "web",
          include: ["tests/web/**/*.test.ts", "tests/web/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./tests/helpers/vitest-web-setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        // Opt-in real Stripe TEST-mode checks (npm run test:stripe); skipped without a test key.
        extends: true,
        test: {
          name: "stripe-live",
          include: ["tests/stripe-live/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "security",
          include: ["tests/security/**/*.test.ts"],
          environment: "node",
        },
      },
    ],
  },
});
