import { describe, expect, it, beforeEach } from "vitest";
import {
  ConfigError,
  ENV_SCHEMA_KEYS,
  loadEnv,
  readEnvExampleKeys,
  resetEnvCache,
} from "@/server/config/env";
import {
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  planReencrypt,
  reencrypt,
  reloadCryptoEnvForTests,
  resetKeyringForTests,
  setKeyringForTests,
} from "@/server/crypto";
import { applyTestEnv } from "../helpers/test-env";
import { keyringFor, prodBase } from "../helpers/env-fixtures";



beforeEach(() => {
  resetEnvCache();
  resetKeyringForTests();
  applyTestEnv();
  reloadCryptoEnvForTests();
});

describe("J17 config, keyring & TLS", () => {
  it("J17-T1 production config without sslmode=verify-full → boot fails", () => {
    expect(() =>
      loadEnv(
        prodBase({
          DATABASE_URL: "postgresql://sf_app:x@db.example.test:5432/fintech_secure_saas",
        }),
      ),
    ).toThrow(/DATABASE_URL/);
  });

  it("J17-T4 keyring missing current version → boot fails; error names the variable, not values", () => {
    const key = Buffer.alloc(32, 3).toString("base64");
    try {
      loadEnv(
        prodBase({
          FIELD_ENCRYPTION_KEYRING: keyringFor({ v1: key }),
          FIELD_ENCRYPTION_KEY_VERSION: "v2",
        }),
      );
      expect.unreachable("should throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const message = (error as ConfigError).message;
      expect(message).toMatch(/FIELD_ENCRYPTION_KEYRING/);
      expect(message).not.toContain(key);
    }
  });

  it("J17-T5 encrypt/decrypt JSON round trip; wrong AAD fails; tampered tag fails", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const payload = { legalName: "NPI-CANARY-NAME", billingAddress: { line1: "1 Example St" } };
    const ct = encryptJson(payload, id);
    expect(decryptJson(ct, id)).toEqual(payload);
    expect(() => decryptJson(ct, "22222222-2222-4222-8222-222222222222")).toThrow();
    const parts = ct.split(":");
    parts[3] = Buffer.from("tampered-tag-!!!!").toString("base64");
    expect(() => decrypt(parts.join(":"), id)).toThrow();
  });

  it("J17-T6 value written with v1 decrypts after current version becomes v2; reencrypt dry-run reports counts and changes nothing", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const v1 = Buffer.alloc(32, 7);
    const v2 = Buffer.alloc(32, 9);
    process.env.FIELD_ENCRYPTION_KEYRING = keyringFor({
      v1: v1.toString("base64"),
      v2: v2.toString("base64"),
    });
    process.env.FIELD_ENCRYPTION_KEY_VERSION = "v1";
    process.env.AUDIT_SEARCH_HMAC_KEY = v1.toString("base64");
    reloadCryptoEnvForTests();

    const legacy = encrypt("LEGACY", id);
    expect(legacy.startsWith("v1:")).toBe(true);

    process.env.FIELD_ENCRYPTION_KEY_VERSION = "v2";
    reloadCryptoEnvForTests();
    setKeyringForTests({ v1 });

    expect(decrypt(legacy, id)).toBe("LEGACY");
    const plan = planReencrypt(
      [{ table: "User", id, field: "mfaSecretEnc", ciphertext: legacy }],
      { dryRun: true },
    );
    expect(plan.dryRun).toBe(true);
    expect(plan.wouldChange).toBe(1);
    expect(plan.changed).toBe(0);
    expect(decrypt(legacy, id)).toBe("LEGACY");
    expect(reencrypt(legacy, id).startsWith("v2:")).toBe(true);
  });

  it("J17-T7 every env key in env.ts exists in .env.example and vice versa", () => {
    expect([...ENV_SCHEMA_KEYS].sort()).toEqual(readEnvExampleKeys().sort());
  });
});
