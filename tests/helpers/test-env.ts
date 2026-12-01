/**
 * Shared test environment defaults — synthetic only. Stripe values are obviously fake TEST-mode
 * placeholders; unit tests never call the real Stripe API (docs/fintech/09 §2, CI row).
 */
export function applyTestEnv(): void {
  const key = Buffer.alloc(32, 7).toString("base64");
  const keyring = JSON.stringify({ v1: key });
  const defaults: Record<string, string> = {
    NODE_ENV: "test",
    PORT: "3000",
    LOG_LEVEL: "info",
    APP_ORIGIN: "http://localhost:3000",
    TRUST_PROXY: "false",
    POSTGRES_PASSWORD: "test-postgres",
    SF_APP_PASSWORD: "test-app",
    SF_MIGRATOR_PASSWORD: "test-migrator",
    DATABASE_URL: "postgresql://sf_app:test-app@127.0.0.1:5433/secureflow_fintech_test",
    DATABASE_MIGRATOR_URL:
      "postgresql://sf_migrator:test-migrator@127.0.0.1:5433/secureflow_fintech_test",
    FIELD_ENCRYPTION_KEYRING: keyring,
    FIELD_ENCRYPTION_KEY_VERSION: "v1",
    AUDIT_SEARCH_HMAC_KEY: key,
    STAFF_IDLE_TIMEOUT_MIN: "15",
    CUSTOMER_IDLE_TIMEOUT_MIN: "30",
    MFA_ISSUER: "SecureFlow-FinTech-Test",
    MFA_SECRET_KEY_VERSION: "v1",
    COOKIE_SECURE: "false",
    STRIPE_SECRET_KEY: "rk_test_unit_tests_not_a_real_key",
    STRIPE_WEBHOOK_SECRET: "whsec_unit_tests_not_a_real_secret",
    STRIPE_MODE: "test",
    BILLING_GRACE_PERIOD_DAYS: "7",
    REFUND_DUAL_APPROVAL_THRESHOLD_CENTS: "20000",
    KYC_ADAPTER: "mock",
    KYC_WEBHOOK_SECRET: "kyc_unit_tests_not_a_real_secret",
  };
  // Always pin DB endpoints and secrets so a host .env (port 5432) cannot poison tests.
  const force = new Set([
    "DATABASE_URL",
    "DATABASE_MIGRATOR_URL",
    "SF_APP_PASSWORD",
    "SF_MIGRATOR_PASSWORD",
    "POSTGRES_PASSWORD",
    "FIELD_ENCRYPTION_KEYRING",
    "FIELD_ENCRYPTION_KEY_VERSION",
    "AUDIT_SEARCH_HMAC_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_MODE",
    "KYC_WEBHOOK_SECRET",
  ]);
  for (const [k, v] of Object.entries(defaults)) {
    if (force.has(k) || !process.env[k]) process.env[k] = v;
  }
}
