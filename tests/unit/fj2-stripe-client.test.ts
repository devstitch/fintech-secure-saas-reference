import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/server/config/env";
import {
  STRIPE_API_VERSION,
  STRIPE_CLIENT_CONFIG,
  createStripeClientForTests,
  getStripe,
  resetStripeClientForTests,
} from "@/server/payments/stripe-client";
import { applyTestEnv } from "../helpers/test-env";

const root = path.resolve(__dirname, "../..");

afterEach(() => {
  resetStripeClientForTests();
  resetEnvCache();
  applyTestEnv();
});

describe("FJ2 Stripe client", () => {
  it("FJ2-T6 client config: pinned API version, timeout, retries, appInfo, no telemetry", () => {
    expect(STRIPE_API_VERSION).toBe("2026-11-18.endive");
    expect(STRIPE_CLIENT_CONFIG).toMatchObject({
      apiVersion: STRIPE_API_VERSION,
      timeout: 10_000,
      maxNetworkRetries: 2,
      telemetry: false,
      appInfo: { name: "fintech-secure-saas-reference" },
    });
    const stripe = getStripe();
    expect(getStripe()).toBe(stripe); // singleton
    expect(stripe.getApiField("version")).toBe(STRIPE_API_VERSION);
    expect(stripe.getApiField("timeout")).toBe(10_000);
    expect(stripe.getApiField("maxNetworkRetries")).toBe(2);
  });

  it("FJ2-T7 requests go through the injected HTTP layer only, with the pinned version and our idempotency key", async () => {
    const calls: Array<{ url: string; headers: Record<string, string>; method: string }> = [];
    const fakeFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = Object.fromEntries(new Headers(init?.headers).entries());
      calls.push({ url: String(input), headers, method: init?.method ?? "GET" });
      return new Response(JSON.stringify({ id: "cus_test_fj2", object: "customer" }), {
        status: 200,
        headers: { "content-type": "application/json", "request-id": "req_fj2" },
      });
    }) as typeof fetch;

    const stripe = createStripeClientForTests(fakeFetch);
    const customer = await stripe.customers.create(
      { metadata: { accountId: "00000000-0000-4000-8000-000000000001" } },
      { idempotencyKey: "fj2-t7-request-id" },
    );
    expect(customer.id).toBe("cus_test_fj2");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/^https:\/\/api\.stripe\.com\/v1\/customers/);
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.headers["stripe-version"]).toBe(STRIPE_API_VERSION);
    expect(calls[0]!.headers["idempotency-key"]).toBe("fj2-t7-request-id");
  });

  it("FJ2-T8 stripe-client.ts is the only file under src/ importing the Stripe SDK", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- walks the repo's own src/
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- repo file
          const text = fs.readFileSync(full, "utf8");
          if (/from\s+["']stripe["']|require\(\s*["']stripe["']\s*\)|import\(\s*["']stripe["']\s*\)/.test(text)) {
            offenders.push(path.relative(root, full).replace(/\\/g, "/"));
          }
        }
      }
    };
    walk(path.join(root, "src"));
    expect(offenders).toEqual(["src/server/payments/stripe-client.ts"]);
  });

  it(
    "FJ2-T4 importing \"stripe\" outside stripe-client.ts fails lint (server, component and page files)",
    () => {
      const probes = [
        "src/server/services/_fj2_t4_probe.ts",
        "src/components/_fj2_t4_probe.ts",
        "src/app/_fj2_t4_probe.ts",
      ].map((p) => path.join(root, p));
      try {
        for (const p of probes) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed probe paths
          fs.writeFileSync(p, `import Stripe from "stripe";\nexport const leak = Stripe;\n`, "utf8");
        }
        let output = "";
        let failed = false;
        try {
          execFileSync(
            process.execPath,
            [path.join(root, "node_modules/eslint/bin/eslint.js"), ...probes, "--max-warnings", "0"],
            { cwd: root, encoding: "utf8", timeout: 90_000 },
          );
        } catch (error) {
          failed = true;
          const err = error as { stdout?: string; stderr?: string };
          output = `${err.stdout ?? ""}${err.stderr ?? ""}`;
        }
        expect(failed).toBe(true);
        const hits = output.match(/Only src\/server\/payments\/stripe-client\.ts may import the Stripe SDK/g) ?? [];
        expect(hits).toHaveLength(probes.length);

        // The client file itself is allowed.
        execFileSync(
          process.execPath,
          [path.join(root, "node_modules/eslint/bin/eslint.js"), "src/server/payments/stripe-client.ts", "--max-warnings", "0"],
          { cwd: root, encoding: "utf8", timeout: 90_000 },
        );
      } finally {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed probe paths
        for (const p of probes) if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    },
    120_000,
  );
});
