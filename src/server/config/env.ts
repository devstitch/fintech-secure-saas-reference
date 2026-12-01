import "server-only";

import { z } from "zod";
import fs from "node:fs";
import path from "node:path";

/**
 * Server configuration — the ONLY module that reads process.env for server code
 * (docs/00 platform baseline; docs/fintech/09). Values are validated once and frozen.
 * Error messages name the variable, never the value.
 *
 * FJ1 declares every key in .env.example with basic types. FJ2 adds the Stripe/environment
 * guards (live keys refused outside production, test keys refused in production, rk_ only,
 * whsec_ prefix, webhook-secret rotation).
 */

/** Placeholder values from .env.example — rejected in production. */
const EXAMPLE_PLACEHOLDERS = {
  FIELD_ENCRYPTION_KEYRING: '{"v1":"REPLACE_WITH_32_BYTE_BASE64_KEY"}',
  POSTGRES_PASSWORD: "change-me-postgres",
  SF_APP_PASSWORD: "change-me-app",
  SF_MIGRATOR_PASSWORD: "change-me-migrator",
  AUDIT_SEARCH_HMAC_KEY: "REPLACE_WITH_32_BYTE_BASE64_KEY",
  STRIPE_SECRET_KEY: "rk_test_REPLACE_ME",
  STRIPE_WEBHOOK_SECRET: "whsec_REPLACE_ME",
  KYC_WEBHOOK_SECRET: "REPLACE_ME",
} as const;

function isProdLike(nodeEnv: string): boolean {
  return nodeEnv === "production";
}

const bool = (fallback: "true" | "false") =>
  z
    .enum(["true", "false"])
    .default(fallback)
    .transform((v) => v === "true");

function exactOrigin(value: string, ctx: z.RefinementCtx): void {
  if (value.includes("*")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "APP_ORIGIN must not contain '*'" });
    return;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "APP_ORIGIN must be a valid absolute origin" });
    return;
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "APP_ORIGIN must not include a path" });
  }
  if (url.search || url.hash) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "APP_ORIGIN must not include query or hash" });
  }
  if (value.endsWith("/") && url.pathname === "/") {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "APP_ORIGIN must not include a path" });
  }
}

/** Parse FIELD_ENCRYPTION_KEYRING JSON → version → 32-byte key. Never log values. */
export function parseKeyringJson(
  raw: string,
): { ok: true; ring: Map<string, Buffer> } | { ok: false; message: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: "FIELD_ENCRYPTION_KEYRING must be valid JSON" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, message: "FIELD_ENCRYPTION_KEYRING must be a JSON object" };
  }
  const ring = new Map<string, Buffer>();
  for (const [version, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!/^v\d+$/.test(version)) {
      return { ok: false, message: "FIELD_ENCRYPTION_KEYRING keys must match vN" };
    }
    if (typeof value !== "string") {
      return { ok: false, message: "FIELD_ENCRYPTION_KEYRING values must be base64 strings" };
    }
    const keyBytes = Buffer.from(value, "base64");
    if (keyBytes.length !== 32) {
      return {
        ok: false,
        message: "FIELD_ENCRYPTION_KEYRING values must decode to exactly 32 bytes",
      };
    }
    ring.set(version, keyBytes);
  }
  if (ring.size === 0) {
    return { ok: false, message: "FIELD_ENCRYPTION_KEYRING must contain at least one version" };
  }
  return { ok: true, ring };
}

const envSchema = z
  .object({
    // Platform
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: z.coerce.number().int().positive().default(3000),
    APP_ORIGIN: z.string().superRefine(exactOrigin),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]),
    POSTGRES_PASSWORD: z.string().min(8),
    SF_APP_PASSWORD: z.string().min(4),
    SF_MIGRATOR_PASSWORD: z.string().min(4),
    DATABASE_URL: z.string().min(1),
    DATABASE_MIGRATOR_URL: z.string().min(1),
    FIELD_ENCRYPTION_KEYRING: z.string().min(1),
    FIELD_ENCRYPTION_KEY_VERSION: z.string().regex(/^v\d+$/),
    AUDIT_SEARCH_HMAC_KEY: z.string().min(1),
    STAFF_IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(15),
    CUSTOMER_IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(30),
    MFA_ISSUER: z.string().min(1).default("FinTech Secure SaaS"),
    MFA_SECRET_KEY_VERSION: z.string().regex(/^v\d+$/).default("v1"),
    COOKIE_SECURE: z.enum(["true", "false"]).transform((v) => v === "true"),
    TRUST_PROXY: bool("false"),

    // Stripe (TEST MODE ONLY in this repo) — strict guards land in FJ2 (FT-29).
    STRIPE_SECRET_KEY: z.string().min(1),
    STRIPE_WEBHOOK_SECRET: z.string().min(1),
    STRIPE_MODE: z.enum(["test", "live"]).default("test"),

    // Billing behaviour — client decisions D-02 / D-03 (docs/fintech/01); defaults only.
    BILLING_GRACE_PERIOD_DAYS: z.coerce.number().int().min(0).max(60).default(7),
    REFUND_DUAL_APPROVAL_THRESHOLD_CENTS: z.coerce.number().int().min(0).default(20000),

    // KYC (mock provider in this repo — docs/fintech/10)
    KYC_ADAPTER: z.enum(["mock"]).default("mock"),
    KYC_WEBHOOK_SECRET: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    const ring = parseKeyringJson(data.FIELD_ENCRYPTION_KEYRING);
    if (!ring.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["FIELD_ENCRYPTION_KEYRING"],
        message: ring.message,
      });
    } else if (!ring.ring.has(data.FIELD_ENCRYPTION_KEY_VERSION)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["FIELD_ENCRYPTION_KEYRING"],
        message: "FIELD_ENCRYPTION_KEYRING must contain FIELD_ENCRYPTION_KEY_VERSION",
      });
    } else if (!ring.ring.has(data.MFA_SECRET_KEY_VERSION)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MFA_SECRET_KEY_VERSION"],
        message: "FIELD_ENCRYPTION_KEYRING must contain MFA_SECRET_KEY_VERSION",
      });
    }

    if (Buffer.from(data.AUDIT_SEARCH_HMAC_KEY, "base64").length !== 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AUDIT_SEARCH_HMAC_KEY"],
        message: "AUDIT_SEARCH_HMAC_KEY must decode to exactly 32 bytes",
      });
    }

    if (isProdLike(data.NODE_ENV)) {
      if (data.LOG_LEVEL === "debug" || data.LOG_LEVEL === "trace") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["LOG_LEVEL"],
          message: "LOG_LEVEL=debug is rejected in production",
        });
      }
      if (data.COOKIE_SECURE !== true) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["COOKIE_SECURE"],
          message: "COOKIE_SECURE must be true outside development/test",
        });
      }
      if (!data.DATABASE_URL.includes("sslmode=verify-full")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "DATABASE_URL must contain sslmode=verify-full in production",
        });
      }
      for (const [name, placeholder] of Object.entries(EXAMPLE_PLACEHOLDERS)) {
        const current = data[name as keyof typeof data];
        if (typeof current === "string" && current === placeholder) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [name],
            message: `${name} must not equal the .env.example placeholder`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export class ConfigError extends Error {
  readonly variableNames: string[];

  constructor(message: string, variableNames: string[] = []) {
    super(message);
    this.name = "ConfigError";
    this.variableNames = variableNames;
  }
}

/** Parse and validate env. Never include secret values in thrown messages. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Readonly<Env> {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const names = [
      ...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "CONFIG")).filter(Boolean)),
    ];
    // Zod's messages here are our own strings or type errors — they never echo the value.
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "CONFIG"}: ${i.message}`)
      .join("; ");
    throw new ConfigError(`Invalid configuration: ${details}`, names);
  }
  return Object.freeze(parsed.data);
}

let cached: Readonly<Env> | undefined;

/** Typed, frozen config singleton for server code. */
export function getEnv(): Readonly<Env> {
  if (!cached) {
    cached = loadEnv();
  }
  return cached;
}

/** Test-only: reset cached config. */
export function resetEnvCache(): void {
  cached = undefined;
}

/** Keys declared by the Zod schema — kept in sync with .env.example by J3-T8. */
export const ENV_SCHEMA_KEYS = Object.keys(envSchema._def.schema.shape) as Array<
  keyof z.infer<typeof envSchema>
>;

export function readEnvExampleKeys(examplePath = path.join(process.cwd(), ".env.example")): string[] {
  const resolved = path.resolve(examplePath);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolved path under caller control for fixtures
  const text = fs.readFileSync(resolved, "utf8");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("=")[0]?.trim())
    .filter((k): k is string => Boolean(k));
}
