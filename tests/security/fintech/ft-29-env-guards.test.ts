import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ConfigError, loadEnv, resetEnvCache } from "@/server/config/env";
import { prodBase, validDevEnv } from "../../helpers/env-fixtures";

/**
 * FT-29 (docs/fintech/16): start non-production with sk_live_/rk_live_; production with a test
 * key; missing webhook secret → boot refused; error names the variable, not the value.
 * The process-level refusal (`next start` exits 1) is FJ2-T1 + the manual check in the PR.
 * FT-30 (gitleaks fails on a fake sk_live_/whsec_) runs in the CI `secrets` job (FJ2-T5).
 */
const body = () => randomBytes(18).toString("base64").replace(/[^A-Za-z0-9]/g, "a");
const key = (kind: "sk" | "rk", mode: "test" | "live") => [kind, mode, body()].join("_");

function refusal(env: NodeJS.ProcessEnv): ConfigError {
  try {
    loadEnv(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("configuration was accepted but must be refused");
}

beforeEach(() => resetEnvCache());

describe("FT-29 secrets & environment separation", () => {
  it("FT-29 non-production with sk_live_ or rk_live_ → boot refused, names the variable only", () => {
    for (const nodeEnv of ["development", "test"]) {
      for (const live of [key("sk", "live"), key("rk", "live")]) {
        const error = refusal(
          validDevEnv({ NODE_ENV: nodeEnv, STRIPE_SECRET_KEY: live, ALLOW_FULL_SECRET_KEY: "true" }),
        );
        expect(error.variableNames).toContain("STRIPE_SECRET_KEY");
        expect(error.message).not.toContain(live);
      }
    }
  });

  it("FT-29 production with a test key → boot refused, names the variable only", () => {
    for (const testKey of [key("rk", "test"), key("sk", "test")]) {
      const error = refusal(prodBase({ STRIPE_SECRET_KEY: testKey, ALLOW_FULL_SECRET_KEY: "true" }));
      expect(error.variableNames).toContain("STRIPE_SECRET_KEY");
      expect(error.message).not.toContain(testKey);
    }
  });

  it("FT-29 missing webhook secret → boot refused", () => {
    for (const env of [validDevEnv(), prodBase()]) {
      delete env.STRIPE_WEBHOOK_SECRET;
      expect(refusal(env).variableNames).toContain("STRIPE_WEBHOOK_SECRET");
    }
  });
});
