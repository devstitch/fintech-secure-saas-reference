/** Complete, valid env objects for config tests (synthetic values only). */

/** Obvious dummy Stripe key (all "x"), allowed by the gitleaks rules. Never a real key. */
export function dummyStripeKey(kind: "sk" | "rk", mode: "test" | "live"): string {
  return [kind, mode, "x".repeat(24)].join("_");
}

/** Obvious dummy webhook signing secret (all "x"). */
export function dummyWebhookSecret(): string {
  return ["whsec", "x".repeat(24)].join("_");
}
export function keyringFor(map: Record<string, string>): string {
  return JSON.stringify(map);
}

export function validDevEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const key = Buffer.alloc(32, 7).toString("base64");
  return {
    NODE_ENV: "development",
    PORT: "3000",
    APP_ORIGIN: "http://localhost:3000",
    LOG_LEVEL: "info",
    TRUST_PROXY: "false",
    POSTGRES_PASSWORD: "change-me-postgres",
    SF_APP_PASSWORD: "change-me-app",
    SF_MIGRATOR_PASSWORD: "change-me-migrator",
    DATABASE_URL: "postgresql://sf_app:change-me-app@localhost:5432/fintech_secure_saas",
    DATABASE_MIGRATOR_URL: "postgresql://sf_migrator:change-me-migrator@localhost:5432/fintech_secure_saas",
    FIELD_ENCRYPTION_KEYRING: keyringFor({ v1: key }),
    FIELD_ENCRYPTION_KEY_VERSION: "v1",
    AUDIT_SEARCH_HMAC_KEY: key,
    STAFF_IDLE_TIMEOUT_MIN: "15",
    CUSTOMER_IDLE_TIMEOUT_MIN: "30",
    MFA_ISSUER: "FinTech Secure SaaS",
    MFA_SECRET_KEY_VERSION: "v1",
    COOKIE_SECURE: "false",
    STRIPE_SECRET_KEY: "rk_test_REPLACE_ME",
    STRIPE_WEBHOOK_SECRET: "whsec_REPLACE_ME",
    STRIPE_MODE: "test",
    BILLING_GRACE_PERIOD_DAYS: "7",
    REFUND_DUAL_APPROVAL_THRESHOLD_CENTS: "20000",
    KYC_ADAPTER: "mock",
    KYC_WEBHOOK_SECRET: "REPLACE_ME",
    ...overrides,
  };
}

/** A production-shaped env that passes every boot check (live-mode Stripe dummies). */
export function prodBase(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const key = Buffer.alloc(32, 9).toString("base64");
  return validDevEnv({
    NODE_ENV: "production",
    APP_ORIGIN: "https://app.example.test",
    TRUST_PROXY: "true",
    POSTGRES_PASSWORD: "prod-postgres-pass",
    SF_APP_PASSWORD: "prod-app-pass",
    SF_MIGRATOR_PASSWORD: "prod-migrator-pass",
    DATABASE_URL: "postgresql://sf_app:x@db.example.test:5432/fintech_secure_saas?sslmode=verify-full",
    DATABASE_MIGRATOR_URL:
      "postgresql://sf_migrator:x@db.example.test:5432/fintech_secure_saas?sslmode=verify-full",
    FIELD_ENCRYPTION_KEYRING: keyringFor({ v1: key }),
    AUDIT_SEARCH_HMAC_KEY: key,
    COOKIE_SECURE: "true",
    // Live-mode dummies, built by concatenation so no live-looking literal sits in the repo.
    STRIPE_SECRET_KEY: dummyStripeKey("rk", "live"),
    STRIPE_WEBHOOK_SECRET: dummyWebhookSecret(),
    STRIPE_MODE: "live",
    KYC_WEBHOOK_SECRET: "kyc-xxxxxxxxxxxxxxxxxxxxxxxx",
    ...overrides,
  });
}
