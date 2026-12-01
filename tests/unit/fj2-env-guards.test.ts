import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigError, loadEnv, resetEnvCache, stripeEnvIssues } from "@/server/config/env";
import { bootOrExit } from "@/server/config/boot";
import { dummyStripeKey, dummyWebhookSecret, prodBase, validDevEnv } from "../helpers/env-fixtures";

/**
 * FJ2 — Stripe secrets & environment guards (docs/fintech/09 §1–2, P13, FT-29).
 * Real-looking keys are generated at runtime and joined from parts, so no key-shaped literal
 * ever sits in the repository (FT-28/FT-30).
 */
const randomBody = () => randomBytes(18).toString("base64").replace(/[^A-Za-z0-9]/g, "a");
const fakeKey = (kind: "sk" | "rk", mode: "test" | "live") => [kind, mode, randomBody()].join("_");
const fakeWebhookSecret = () => ["whsec", randomBody()].join("_");

/** A test-environment config that passes every guard. */
function validTestEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return validDevEnv({
    NODE_ENV: "test",
    STRIPE_SECRET_KEY: dummyStripeKey("rk", "test"),
    STRIPE_WEBHOOK_SECRET: dummyWebhookSecret(),
    STRIPE_MODE: "test",
    POSTGRES_PASSWORD: "test-postgres",
    SF_APP_PASSWORD: "test-app",
    SF_MIGRATOR_PASSWORD: "test-migrator",
    KYC_WEBHOOK_SECRET: "kyc-xxxxxxxxxxxxxxxxxxxxxxxx",
    ...overrides,
  });
}

/** Run loadEnv and return the ConfigError (fails the test if it does not throw). */
function configErrorFor(env: NodeJS.ProcessEnv): ConfigError {
  try {
    loadEnv(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error as ConfigError;
  }
  throw new Error("expected loadEnv to throw ConfigError");
}

beforeEach(() => resetEnvCache());

describe("FJ2 Stripe/environment guards", () => {
  it("valid baselines: test env with rk_test_ and production env with rk_live_ both boot", () => {
    expect(loadEnv(validTestEnv()).STRIPE_MODE).toBe("test");
    expect(loadEnv(prodBase()).STRIPE_MODE).toBe("live");
    expect(loadEnv(validDevEnv()).NODE_ENV).toBe("development"); // dev tolerates placeholders
  });

  it("FJ2-T1 (FT-29) development config with sk_live_/rk_live_ → boot fails; message names the variable, not the value", () => {
    for (const kind of ["sk", "rk"] as const) {
      const key = fakeKey(kind, "live");
      const error = configErrorFor(
        validDevEnv({ STRIPE_SECRET_KEY: key, ALLOW_FULL_SECRET_KEY: "true" }),
      );
      expect(error.message).toContain("STRIPE_SECRET_KEY");
      expect(error.message).toMatch(/live Stripe keys are refused outside production/);
      expect(error.variableNames).toContain("STRIPE_SECRET_KEY");
      expect(error.message).not.toContain(key);
      expect(error.message).not.toContain(key.slice(8)); // not even the key body
    }
    // Same for the test environment and for STRIPE_MODE=live.
    expect(configErrorFor(validTestEnv({ STRIPE_SECRET_KEY: fakeKey("rk", "live") })).message).toMatch(
      /STRIPE_SECRET_KEY/,
    );
    expect(configErrorFor(validTestEnv({ STRIPE_MODE: "live" })).message).toMatch(
      /STRIPE_MODE=live is refused outside production/,
    );
  });

  it("FJ2-T1 (FT-29) the real boot path refuses to start and exits 1 without printing the key", () => {
    const key = fakeKey("rk", "live");
    const saved = { ...process.env };
    const lines: string[] = [];
    const exit = vi.fn((code: number) => {
      throw new Error(`exit:${code}`);
    }) as unknown as (code: number) => never;
    try {
      Object.assign(process.env, validDevEnv({ STRIPE_SECRET_KEY: key }));
      resetEnvCache();
      expect(() => bootOrExit(exit, (l) => lines.push(l))).toThrow("exit:1");
      expect(exit).toHaveBeenCalledWith(1);
      expect(lines.join("")).toMatch(/refusing to start: .*STRIPE_SECRET_KEY/);
      expect(lines.join("")).not.toContain(key);
    } finally {
      // eslint-disable-next-line security/detect-object-injection -- restoring test env keys
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
      resetEnvCache();
    }
  });

  it("FJ2-T2 (FT-29) production config with rk_test_ (or sk_test_, or STRIPE_MODE=test) → boot fails", () => {
    const key = fakeKey("rk", "test");
    const error = configErrorFor(prodBase({ STRIPE_SECRET_KEY: key }));
    expect(error.message).toMatch(/STRIPE_SECRET_KEY: test Stripe keys are refused in production/);
    expect(error.message).not.toContain(key);

    expect(
      configErrorFor(prodBase({ STRIPE_SECRET_KEY: fakeKey("sk", "test"), ALLOW_FULL_SECRET_KEY: "true" }))
        .message,
    ).toMatch(/test Stripe keys are refused in production/);
    expect(configErrorFor(prodBase({ STRIPE_MODE: "test" })).message).toMatch(
      /STRIPE_MODE=test is refused in production/,
    );
  });

  it("FJ2-T3 missing or placeholder webhook secret outside development → boot fails", () => {
    for (const make of [validTestEnv, prodBase]) {
      const missing = make();
      delete missing.STRIPE_WEBHOOK_SECRET;
      expect(configErrorFor(missing).variableNames).toContain("STRIPE_WEBHOOK_SECRET");

      const placeholder = configErrorFor(make({ STRIPE_WEBHOOK_SECRET: "whsec_REPLACE_ME" }));
      expect(placeholder.message).toMatch(/STRIPE_WEBHOOK_SECRET must not equal the .env.example placeholder/);

      expect(configErrorFor(make({ STRIPE_WEBHOOK_SECRET: "not-a-webhook-secret" })).message).toMatch(
        /STRIPE_WEBHOOK_SECRET: must be a Stripe webhook signing secret/,
      );
    }
    // Other placeholders are refused outside development too.
    expect(configErrorFor(validTestEnv({ STRIPE_SECRET_KEY: "rk_test_REPLACE_ME" })).message).toMatch(
      /STRIPE_SECRET_KEY must not equal the .env.example placeholder/,
    );
    expect(configErrorFor(validTestEnv({ KYC_WEBHOOK_SECRET: "REPLACE_ME" })).message).toMatch(
      /KYC_WEBHOOK_SECRET/,
    );
  });

  it("FJ2-T3b only restricted keys: sk_ refused unless ALLOW_FULL_SECRET_KEY=true; non-Stripe key refused", () => {
    const sk = fakeKey("sk", "test");
    const refused = configErrorFor(validTestEnv({ STRIPE_SECRET_KEY: sk }));
    expect(refused.message).toMatch(/must be a restricted key \(rk_\)/);
    expect(refused.message).not.toContain(sk);
    expect(loadEnv(validTestEnv({ STRIPE_SECRET_KEY: sk, ALLOW_FULL_SECRET_KEY: "true" })).ALLOW_FULL_SECRET_KEY).toBe(
      true,
    );
    expect(configErrorFor(validTestEnv({ STRIPE_SECRET_KEY: "pk_test_publishable" })).message).toMatch(
      /must be a Stripe secret key/,
    );
  });

  it("FJ2-T3c STRIPE_MODE must match the key; rotation secret must be whsec_ and differ", () => {
    expect(
      stripeEnvIssues({
        NODE_ENV: "production",
        STRIPE_SECRET_KEY: dummyStripeKey("rk", "test"),
        STRIPE_WEBHOOK_SECRET: dummyWebhookSecret(),
        STRIPE_MODE: "live",
        ALLOW_FULL_SECRET_KEY: false,
      }).map(([v]) => v),
    ).toEqual(["STRIPE_SECRET_KEY", "STRIPE_MODE"]);

    const current = fakeWebhookSecret();
    expect(configErrorFor(validTestEnv({ STRIPE_WEBHOOK_SECRET: current, STRIPE_WEBHOOK_SECRET_NEXT: current })).message).toMatch(
      /STRIPE_WEBHOOK_SECRET_NEXT: must differ/,
    );
    expect(configErrorFor(validTestEnv({ STRIPE_WEBHOOK_SECRET_NEXT: "rotating" })).message).toMatch(
      /STRIPE_WEBHOOK_SECRET_NEXT: must be a Stripe webhook signing secret/,
    );
    const env = loadEnv(validTestEnv({ STRIPE_WEBHOOK_SECRET_NEXT: fakeWebhookSecret() }));
    expect(env.STRIPE_WEBHOOK_SECRET_NEXT).toMatch(/^whsec_/);
    expect(loadEnv(validTestEnv({ STRIPE_WEBHOOK_SECRET_NEXT: "" })).STRIPE_WEBHOOK_SECRET_NEXT).toBeUndefined();
  });
});
