/** Complete, valid env objects for config tests (synthetic values only). */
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
    DATABASE_URL: "postgresql://sf_app:change-me-app@localhost:5432/secureflow_fintech",
    DATABASE_MIGRATOR_URL: "postgresql://sf_migrator:change-me-migrator@localhost:5432/secureflow_fintech",
    FIELD_ENCRYPTION_KEYRING: keyringFor({ v1: key }),
    FIELD_ENCRYPTION_KEY_VERSION: "v1",
    AUDIT_SEARCH_HMAC_KEY: key,
    STAFF_IDLE_TIMEOUT_MIN: "15",
    CUSTOMER_IDLE_TIMEOUT_MIN: "30",
    MFA_ISSUER: "SecureFlow FinTech",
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

/**
 * A production-shaped env that passes FJ1 checks. Stripe values are inert placeholders; FJ2's
 * live/test-key guard tests set their own Stripe values explicitly.
 */
export function prodBase(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const key = Buffer.alloc(32, 9).toString("base64");
  return validDevEnv({
    NODE_ENV: "production",
    APP_ORIGIN: "https://app.example.test",
    TRUST_PROXY: "true",
    POSTGRES_PASSWORD: "prod-postgres-pass",
    SF_APP_PASSWORD: "prod-app-pass",
    SF_MIGRATOR_PASSWORD: "prod-migrator-pass",
    DATABASE_URL: "postgresql://sf_app:x@db.example.test:5432/secureflow_fintech?sslmode=verify-full",
    DATABASE_MIGRATOR_URL:
      "postgresql://sf_migrator:x@db.example.test:5432/secureflow_fintech?sslmode=verify-full",
    FIELD_ENCRYPTION_KEYRING: keyringFor({ v1: key }),
    AUDIT_SEARCH_HMAC_KEY: key,
    COOKIE_SECURE: "true",
    STRIPE_SECRET_KEY: "fj1_prod_placeholder_stripe_key",
    STRIPE_WEBHOOK_SECRET: "fj1_prod_placeholder_webhook_secret",
    KYC_WEBHOOK_SECRET: "fj1-prod-placeholder-kyc-secret",
    ...overrides,
  });
}
