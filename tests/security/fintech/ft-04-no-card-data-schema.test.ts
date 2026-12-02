import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { JSON_COLUMN_ALLOWLIST, checkSchema } from "@/server/db/schema-guard";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { syncPlans } from "@/server/payments/plan-sync";
import { callRoute } from "../../helpers/call-route";
import { ensureUser, loginAs } from "../../helpers/auth";
import { FakeStripe } from "../../helpers/fake-stripe";
import { applyTestEnv } from "../../helpers/test-env";

applyTestEnv();

/**
 * FT-04 (docs/fintech/16): inspect DB schema and the Stripe metadata we send — no PAN/CVC/track
 * columns or values; metadata holds internal IDs only. Data values are swept in FJ15 (FT-26).
 */
const root = path.resolve(__dirname, "../../..");
const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } } });
afterAll(() => db.$disconnect());

describe("FT-04 no card data in schema or Stripe metadata", () => {
  it("FT-04 live schema: no card-data or raw-payload columns; JSON only where reviewed", async () => {
    const { columns, violations } = await checkSchema(db);
    expect(columns).toBeGreaterThan(100);
    expect(violations).toEqual([]);
    expect([...JSON_COLUMN_ALLOWLIST].sort()).toEqual(["Account.billingAddress", "AuditEvent.metadata"]);
  });

  it("FT-04 the Prisma schema has no payload column on the webhook inbox", () => {
    const schema = fs.readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
    const inbox = schema.slice(schema.indexOf("model WebhookEvent"), schema.indexOf("}", schema.indexOf("model WebhookEvent")));
    expect(inbox).not.toMatch(/\bJson\b/);
    expect(inbox).not.toMatch(/payload|rawBody|data\s/i);
  });

  it("FT-04 every metadata field actually sent to Stripe is an internal *Id holding a UUID", async () => {
    const fake = new FakeStripe().install();
    try {
      // Flows that write Stripe metadata: plan sync (products/prices) and checkout (customer + session).
      const plan = await db.plan.create({ data: { code: `ft04_${Date.now()}`, name: "FT-04", amountCents: 900, currency: "usd", interval: "month" } });
      await syncPlans({
        stripe: fake.client,
        stripeMode: "test",
        db: {
          plan: {
            findMany: async () => [{ ...plan }],
            update: async ({ where, data }) => db.plan.update({ where, data }),
          },
        },
      });
      const email = `ft04-${Math.random().toString(36).slice(2, 10)}@sec.example.test`;
      const { user, password } = await ensureUser(db, { email, role: "CUSTOMER" });
      await db.account.create({ data: { ownerUserId: user.id, legalName: "FT-04 Synthetic" } });
      const { cookie } = await loginAs(email, password);
      const res = await callRoute(checkoutPost, {
        method: "POST",
        url: "http://localhost:3000/api/billing/checkout-session",
        headers: { cookie, origin: "http://localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({ planId: plan.id }),
      });
      expect(res.status).toBe(200);

      const metadata = fake.calls.flatMap((c) => Object.entries(c.form).filter(([k]) => /(^|\])\[?metadata\]?\[|^metadata\[/.test(k)));
      expect(metadata.length).toBeGreaterThanOrEqual(5);
      for (const [key, value] of metadata) {
        expect(key, key).toMatch(/\[[a-z][A-Za-z]*Id\]$/);
        expect(value, key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      }
    } finally {
      FakeStripe.reset();
    }
  });
});
