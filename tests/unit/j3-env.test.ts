import { describe, expect, it, beforeEach } from "vitest";
import {
  ConfigError,
  ENV_SCHEMA_KEYS,
  loadEnv,
  readEnvExampleKeys,
  resetEnvCache,
} from "@/server/config/env";
import { keyringFor as ring, prodBase, validDevEnv } from "../helpers/env-fixtures";

const keyringFor = (key: string) => ring({ v1: key });

beforeEach(() => {
  resetEnvCache();
});

describe("J3 server-only config", () => {
  it("J3-T1 valid development config parses", () => {
    const env = loadEnv(validDevEnv());
    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(3000);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(Object.isFrozen(env)).toBe(true);
  });

  it("J3-T2 production with placeholder FIELD_ENCRYPTION_KEYRING → throws", () => {
    expect(() =>
      loadEnv(
        prodBase({
          NODE_ENV: "production",
          COOKIE_SECURE: "true",
          DATABASE_URL:
            "postgresql://sf_app:x@localhost:5432/fintech_secure_saas?sslmode=verify-full",
          FIELD_ENCRYPTION_KEYRING: '{"v1":"REPLACE_WITH_32_BYTE_BASE64_KEY"}',
        }),
      ),
    ).toThrow(ConfigError);
  });

  it("J3-T3 key not 32 bytes → throws", () => {
    expect(() =>
      loadEnv(
        validDevEnv({
          FIELD_ENCRYPTION_KEYRING: keyringFor(Buffer.from("short").toString("base64")),
        }),
      ),
    ).toThrow(/FIELD_ENCRYPTION_KEYRING/);
  });

  it('J3-T4 APP_ORIGIN "*" or with a path → throws', () => {
    expect(() => loadEnv(validDevEnv({ APP_ORIGIN: "*" }))).toThrow(/APP_ORIGIN/);
    expect(() => loadEnv(validDevEnv({ APP_ORIGIN: "http://localhost:3000/app" }))).toThrow(
      /APP_ORIGIN/,
    );
  });

  it("J3-T5 production with LOG_LEVEL=debug → throws", () => {
    const key = Buffer.alloc(32, 9).toString("base64");
    expect(() =>
      loadEnv(
        prodBase({
          NODE_ENV: "production",
          COOKIE_SECURE: "true",
          LOG_LEVEL: "debug",
          FIELD_ENCRYPTION_KEYRING: keyringFor(key),
          AUDIT_SEARCH_HMAC_KEY: key,
          DATABASE_URL:
            "postgresql://sf_app:x@localhost:5432/fintech_secure_saas?sslmode=verify-full",
          POSTGRES_PASSWORD: "prod-postgres-pass",
          SF_APP_PASSWORD: "prod-app-pass",
          SF_MIGRATOR_PASSWORD: "prod-migrator-pass",
        }),
      ),
    ).toThrow(/LOG_LEVEL/);
  });

  it("J3-T6 production with COOKIE_SECURE=false → throws", () => {
    const key = Buffer.alloc(32, 9).toString("base64");
    expect(() =>
      loadEnv(
        prodBase({
          NODE_ENV: "production",
          COOKIE_SECURE: "false",
          FIELD_ENCRYPTION_KEYRING: keyringFor(key),
          AUDIT_SEARCH_HMAC_KEY: key,
          DATABASE_URL:
            "postgresql://sf_app:x@localhost:5432/fintech_secure_saas?sslmode=verify-full",
          POSTGRES_PASSWORD: "prod-postgres-pass",
          SF_APP_PASSWORD: "prod-app-pass",
          SF_MIGRATOR_PASSWORD: "prod-migrator-pass",
        }),
      ),
    ).toThrow(/COOKIE_SECURE/);
  });

  it("J3-T7 error message contains the variable name and NOT the value", () => {
    const secret = "super-secret-value-should-not-leak";
    try {
      loadEnv(validDevEnv({ APP_ORIGIN: `http://localhost:3000/${secret}` }));
      expect.unreachable("should throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const message = (error as ConfigError).message;
      expect(message).toContain("APP_ORIGIN");
      expect(message).not.toContain(secret);
    }
  });

  it("J3-T8 every key in env.ts exists in .env.example and vice versa", () => {
    const exampleKeys = readEnvExampleKeys().sort();
    const schemaKeys = [...ENV_SCHEMA_KEYS].sort();
    expect(schemaKeys).toEqual(exampleKeys);
  });
});
