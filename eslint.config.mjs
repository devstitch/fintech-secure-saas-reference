import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";
import security from "eslint-plugin-security";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

/**
 * FJ2-T4 / P2: only src/server/payments/stripe-client.ts may import the Stripe SDK.
 * Flat config replaces a rule's options per matching block, so every block that sets
 * no-restricted-imports must include this path too.
 */
const STRIPE_SDK_RESTRICTION = {
  name: "stripe",
  message:
    "Only src/server/payments/stripe-client.ts may import the Stripe SDK (P2). Use getStripe() from there.",
};

/** @type {import("eslint").Linter.Config[]} */
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "dist/**",
      "playwright-report/**",
      "test-results/**",
      "next-env.d.ts",
      // Fixture: deliberately contains forbidden syntax; test runs eslint --no-ignore on it.
      "tests/fixtures/dangerously-set-inner-html.tsx",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript", "prettier"),
  {
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    plugins: {
      security,
      "@typescript-eslint": tseslint,
    },
    languageOptions: {
      parser: tsparser,
    },
    rules: {
      ...security.configs.recommended.rules,
    },
  },
  {
    // R9: process.env only in server env module + UI public config (H2).
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/server/config/env.ts",
      "src/client/config.ts",
      // NODE_ENV only, for the edge middleware CSP (frontend review F-08; also in check-process-env).
      "src/shared/security/runtime-mode.ts",
      // Next.js boot hook: NEXT_RUNTIME / NEXT_PHASE framework flags only (FJ2).
      "src/instrumentation.ts",
    ],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Read server config via src/server/config/env.ts; UI public env only via src/client/config.ts (R9/H2).",
        },
      ],
    },
  },
  {
    // FJ2-T4: the Stripe SDK is importable only from the server Stripe client.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    ignores: ["src/server/payments/stripe-client.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: [STRIPE_SDK_RESTRICTION] }],
    },
  },
  {
    // UI-only (AC-18 / H1). Do not apply to src/server or Route Handlers — those keep R8 rules.
    files: [
      "src/app/**/*.{jsx,tsx}",
      "src/components/**/*.{jsx,tsx}",
      "src/client/**/*.{jsx,tsx}",
      "src/mocks/**/*.{jsx,tsx}",
      "tests/web/**/*.{jsx,tsx}",
      "tests/fixtures/**/*.{jsx,tsx}",
      "tests/e2e/**/*.{jsx,tsx}",
    ],
    ignores: ["src/app/api/**/*.{jsx,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message:
            "dangerouslySetInnerHTML is forbidden; render user content as text (AC-18).",
        },
      ],
    },
  },
  {
    // Client / UI code must never import server modules.
    files: ["src/components/**/*.{ts,tsx}", "src/client/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [STRIPE_SDK_RESTRICTION],
          patterns: [
            {
              group: ["@/server", "@/server/*", "@/server/**"],
              message: "Client/UI code must not import from src/server (R13).",
            },
          ],
        },
      ],
    },
  },
  {
    // Pages/layouts must not import Prisma or repos; Route Handlers under api/ are exempt.
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/api/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            STRIPE_SDK_RESTRICTION,
            {
              name: "@prisma/client",
              message: "Pages must not import Prisma; use src/server/queries (R14).",
            },
          ],
          patterns: [
            {
              group: ["@/server/repos", "@/server/repos/*", "@/server/repos/**"],
              message: "Pages must not import repos; use src/server/queries (R14).",
            },
          ],
        },
      ],
    },
  },
  {
    // J6 / R8: no console.* in server code; never pass body/req/password/token into logger calls.
    files: ["src/server/**/*.{ts,tsx}"],
    rules: {
      "no-console": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name=/^(info|warn|error|debug|fatal|trace|child)$/] Identifier[name=/^(body|req|password|token)$/]",
          message:
            "Do not pass identifiers named body, req, password, or token into logger calls (R8).",
        },
      ],
    },
  },
  {
    // H14 — no console.* in browser / UI code (production also strips via next compiler).
    files: ["src/client/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/api/**/*.{ts,tsx}"],
    rules: {
      "no-console": "error",
    },
  },
  {
    // Tests and repo scripts read the repository's own files and fixed fixtures, never request
    // input, so these heuristics only add noise there. src/ keeps the full security rule set.
    files: ["tests/**/*.{ts,tsx,js,mjs}", "scripts/**/*.{ts,mjs,js}"],
    rules: {
      "security/detect-non-literal-fs-filename": "off",
      "security/detect-object-injection": "off",
      "security/detect-non-literal-regexp": "off",
    },
  },
];

export default config;
