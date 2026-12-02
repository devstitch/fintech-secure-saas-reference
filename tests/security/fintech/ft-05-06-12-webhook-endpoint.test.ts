import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/server/config/env";
import { createTestLogger } from "@/server/logging";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { setupSecurityFixtures } from "../helpers/fixtures";

/** FJ7 — webhook endpoint: verify + inbox (docs/fintech/06 W1–W4, W11–W15). */
const fx = setupSecurityFixtures();
const CANARY = "NPI-CANARY-NAME";
const sub = (id = `sub_test_${Date.now()}`) => ({ id, object: "subscription", status: "active", customer: "cus_test_x", metadata: { note: CANARY } });
const inbox = (stripeEventId: string) => fx.prisma.webhookEvent.findMany({ where: { stripeEventId } });

afterEach(() => {
  delete process.env.STRIPE_WEBHOOK_SECRET_NEXT;
  resetEnvCache();
});

describe("FT-05 / FT-06 / FT-12 Stripe webhook endpoint", () => {
  it("FT-05 FJ7-T1 missing header, wrong secret, tampered body, stale timestamp → 400, no inbox row, audited, payload never logged", async () => {
    const { lines, restore } = createTestLogger();
    try {
      const cases: Array<[string, Parameters<typeof postSignedEvent>[1]]> = [
        ["missing_header", { header: null }],
        ["bad_signature", { secret: ["whsec", "y".repeat(24)].join("_") }],
        ["bad_signature", { tamper: (raw) => raw.replace('"status":"active"', '"status":"canceled"') }],
        ["timestamp_out_of_tolerance", { timestamp: Math.floor(Date.now() / 1000) - 600 }],
      ];
      for (const [reason, opts] of cases) {
        const before = new Date();
        const event = stripeEvent("customer.subscription.updated", sub());
        const res = await postSignedEvent(event, opts);
        expect(res.status, reason).toBe(400);
        const body = (await res.json()) as { error: { code: string; message: string } };
        expect(body.error.code).toBe("INVALID_SIGNATURE");
        expect(JSON.stringify(body)).not.toContain(CANARY);
        expect(await inbox(event.id), reason).toHaveLength(0);
        const audit = await fx.prisma.auditEvent.findFirst({
          where: { action: "webhook_signature_invalid", at: { gte: before } },
          orderBy: { at: "desc" },
        });
        expect(audit?.metadata, reason).toEqual({ reasonCode: reason });
        expect(audit?.result).toBe("denied");
      }
      const blob = JSON.stringify(lines);
      expect(blob).toContain("webhook_signature_invalid");
      expect(blob).not.toContain(CANARY);
      expect(blob).not.toMatch(/t=\d+,v1=/); // the Stripe-Signature header value
    } finally {
      restore();
    }
  });

  it("FJ7-T2 valid event → 200 and exactly one RECEIVED inbox row (no session or Origin needed)", async () => {
    const event = stripeEvent("invoice.paid", { id: "in_test_fj7_t2", object: "invoice" });
    const res = await postSignedEvent(event);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    const rows = await inbox(event.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider: "stripe", type: "invoice.paid", objectId: "in_test_fj7_t2", livemode: false, status: "RECEIVED", attempts: 0 });
  });

  it("FT-06 FJ7-T3 the same event twice and 5 times concurrently → exactly one row; every response 200", async () => {
    const event = stripeEvent("customer.subscription.updated", sub());
    expect((await postSignedEvent(event)).status).toBe(200);
    expect((await postSignedEvent(event)).status).toBe(200);
    const burst = await Promise.all(Array.from({ length: 5 }, () => postSignedEvent(event)));
    expect(burst.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await inbox(event.id)).toHaveLength(1);
  });

  it("FT-12 FJ7-T4 a live-mode event outside production → 400, not recorded, logged", async () => {
    const { lines, restore } = createTestLogger();
    try {
      const event = stripeEvent("invoice.paid", { id: "in_live_x", object: "invoice" }, { livemode: true });
      const res = await postSignedEvent(event);
      expect(res.status).toBe(400);
      expect(await inbox(event.id)).toHaveLength(0);
      expect(JSON.stringify(lines)).toContain("webhook_mode_refused");
    } finally {
      restore();
    }
  });

  it("FJ7-T5 an event type we do not handle is recorded as IGNORED (W11)", async () => {
    const event = stripeEvent("customer.updated", { id: "cus_test_fj7", object: "customer" });
    expect((await postSignedEvent(event)).status).toBe(200);
    expect((await inbox(event.id))[0]?.status).toBe("IGNORED");
  });

  it("FJ7-T5b rotation (W13): an event signed with STRIPE_WEBHOOK_SECRET_NEXT is accepted while rotating", async () => {
    const next = ["whsec", "z".repeat(24)].join("_");
    const event = stripeEvent("invoice.paid", { id: "in_test_rotation", object: "invoice" });
    expect((await postSignedEvent(event, { secret: next })).status).toBe(400);
    process.env.STRIPE_WEBHOOK_SECRET_NEXT = next;
    resetEnvCache();
    expect((await postSignedEvent(event, { secret: next })).status).toBe(200);
    expect(await inbox(event.id)).toHaveLength(1);
  });

  it("FJ7-T6 the body cannot be parsed before verification (source check)", () => {
    const root = path.resolve(__dirname, "../../..");
    const route = fs.readFileSync(path.join(root, "src/app/api/webhooks/stripe/route.ts"), "utf8");
    expect(route).toMatch(/webhook:\s*true/);
    expect(route).not.toMatch(/request\.json\(|JSON\.parse\(|body:\s*\w+Schema|\bbody:\s*[A-Z]/);
    expect(route).toMatch(/receiveStripeWebhook\(rawBody,/);
    const receive = fs.readFileSync(path.join(root, "src/server/webhooks/receive.ts"), "utf8");
    expect(receive).not.toMatch(/JSON\.parse\(/);
    expect(receive.indexOf("verifyStripeEvent(rawBody")).toBeGreaterThan(-1);
    expect(receive.indexOf("verifyStripeEvent(rawBody")).toBeLessThan(receive.indexOf("recordStripeEvent(event)"));
    const verify = fs.readFileSync(path.join(root, "src/server/webhooks/verify.ts"), "utf8");
    expect(verify).toMatch(/webhooks\.constructEvent\(rawBody/);
  });
});
