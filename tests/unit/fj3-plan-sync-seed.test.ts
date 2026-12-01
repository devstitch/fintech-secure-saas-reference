import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PlanSyncRefusedError,
  lookupKeyFor,
  productIdFor,
  syncPlans,
  type PlanRow,
  type PlanSyncDb,
} from "@/server/payments/plan-sync";
import { createStripeClientForTests } from "@/server/payments/stripe-client";
import { SEED_USERS, SeedRefusedError, assertSeedAllowed } from "../../prisma/seed-core";

const root = path.resolve(__dirname, "../..");

/**
 * Minimal in-memory Stripe for products/prices (FJ3-T5). Speaks the real HTTP shapes the SDK
 * uses, so the SDK itself is exercised; no network. Records every write with its idempotency key.
 */
function fakeStripe() {
  const products = new Map<string, { id: string; object: "product"; name: string; metadata: Record<string, string> }>();
  const prices = new Map<string, Record<string, unknown>>();
  const writes: Array<{ method: string; path: string; idempotencyKey: string | null }> = [];
  let seq = 0;
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "request-id": "req_fake" } });

  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    const form = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
    const headers = new Headers(init?.headers);
    if (method === "POST") writes.push({ method, path: url.pathname, idempotencyKey: headers.get("idempotency-key") });

    const productMatch = url.pathname.match(/^\/v1\/products\/([^/]+)$/);
    if (productMatch && method === "GET") {
      const p = products.get(decodeURIComponent(productMatch[1]!));
      return p ? json(200, p) : json(404, { error: { type: "invalid_request_error", code: "resource_missing", message: "No such product" } });
    }
    if (productMatch && method === "POST") {
      const p = products.get(decodeURIComponent(productMatch[1]!))!;
      p.name = form.get("name") ?? p.name;
      return json(200, p);
    }
    if (url.pathname === "/v1/products" && method === "POST") {
      const p = { id: form.get("id")!, object: "product" as const, name: form.get("name")!, metadata: { planId: form.get("metadata[planId]")! } };
      products.set(p.id, p);
      return json(200, p);
    }
    if (url.pathname === "/v1/prices" && method === "GET") {
      const keys = [...url.searchParams.entries()].filter(([k]) => k.startsWith("lookup_keys")).map(([, v]) => v);
      const data = [...prices.values()].filter((p) => p.active && keys.includes(p.lookup_key as string));
      return json(200, { object: "list", data: data.slice(0, 1), has_more: false, url: "/v1/prices" });
    }
    if (url.pathname === "/v1/prices" && method === "POST") {
      const lookupKey = form.get("lookup_key");
      if (form.get("transfer_lookup_key") === "true") {
        for (const p of prices.values()) if (p.lookup_key === lookupKey) p.lookup_key = null;
      }
      const price = {
        id: `price_fake_${++seq}`,
        object: "price",
        active: true,
        product: form.get("product"),
        unit_amount: Number(form.get("unit_amount")),
        currency: form.get("currency"),
        recurring: { interval: form.get("recurring[interval]") },
        lookup_key: lookupKey,
        metadata: { planId: form.get("metadata[planId]") },
      };
      prices.set(price.id, price);
      return json(200, price);
    }
    const priceMatch = url.pathname.match(/^\/v1\/prices\/([^/]+)$/);
    if (priceMatch && method === "POST") {
      const p = prices.get(priceMatch[1]!)!;
      if (form.get("active") === "false") p.active = false;
      return json(200, p);
    }
    return json(400, { error: { type: "invalid_request_error", message: `unhandled ${method} ${url.pathname}` } });
  }) as typeof fetch;

  return { stripe: createStripeClientForTests(fetchFn), products, prices, writes };
}

function memoryDb(plans: PlanRow[]): PlanSyncDb & { rows: PlanRow[] } {
  const rows = plans.map((p) => ({ ...p }));
  return {
    rows,
    plan: {
      findMany: async () => rows.filter((r) => r.active).sort((a, b) => a.code.localeCompare(b.code)),
      update: async ({ where, data }) => {
        const row = rows.find((r) => r.id === where.id)!;
        row.stripePriceId = data.stripePriceId;
        return row;
      },
    },
  };
}

const PLANS: PlanRow[] = [
  { id: "11111111-1111-4111-8111-111111111111", code: "starter", name: "Starter", stripePriceId: null, amountCents: 1900, currency: "usd", interval: "month", active: true },
  { id: "22222222-2222-4222-8222-222222222222", code: "pro", name: "Pro", stripePriceId: null, amountCents: 4900, currency: "usd", interval: "month", active: true },
];

describe("FJ3 plan sync (mocked Stripe)", () => {
  it("FJ3-T5 plan sync twice creates no duplicate Products or Prices; every write has an idempotency key", async () => {
    const fake = fakeStripe();
    const db = memoryDb(PLANS);

    const first = await syncPlans({ stripe: fake.stripe, db, stripeMode: "test" });
    expect(first.map((r) => r.actions)).toEqual([
      ["product_created", "price_created", "plan_price_saved"],
      ["product_created", "price_created", "plan_price_saved"],
    ]);
    expect(fake.products.size).toBe(2);
    expect(fake.prices.size).toBe(2);
    expect(db.rows.every((r) => r.stripePriceId?.startsWith("price_fake_"))).toBe(true);
    const writesAfterFirst = fake.writes.length;

    const second = await syncPlans({ stripe: fake.stripe, db, stripeMode: "test" });
    expect(second.map((r) => r.actions)).toEqual([[], []]);
    expect(fake.prices.size).toBe(2);
    expect(fake.writes.length).toBe(writesAfterFirst); // no Stripe writes at all on the second run

    expect(fake.writes.length).toBeGreaterThan(0);
    for (const w of fake.writes) expect(w.idempotencyKey, w.path).toMatch(/^plan-sync:/);
    // Metadata carries internal ids only; lookup keys/product ids are deterministic.
    expect([...fake.products.keys()].sort()).toEqual([productIdFor("pro"), productIdFor("starter")]);
    expect([...fake.prices.values()].map((p) => p.lookup_key).sort()).toEqual([lookupKeyFor("pro"), lookupKeyFor("starter")]);
  });

  it("FJ3-T5b a price change creates one new Price, moves the lookup_key and deactivates the old one", async () => {
    const fake = fakeStripe();
    const db = memoryDb(PLANS);
    await syncPlans({ stripe: fake.stripe, db, stripeMode: "test" });
    const oldPriceId = db.rows.find((r) => r.code === "pro")!.stripePriceId!;

    db.rows.find((r) => r.code === "pro")!.amountCents = 5900;
    const result = await syncPlans({ stripe: fake.stripe, db, stripeMode: "test" });
    expect(result.find((r) => r.code === "pro")!.actions).toEqual(["price_created", "price_deactivated", "plan_price_saved"]);
    expect(result.find((r) => r.code === "starter")!.actions).toEqual([]);
    expect(fake.prices.get(oldPriceId)!.active).toBe(false);
    const active = [...fake.prices.values()].filter((p) => p.active && p.lookup_key === lookupKeyFor("pro"));
    expect(active).toHaveLength(1);
    expect(active[0]!.unit_amount).toBe(5900);
  });

  it("FJ3-T5c plan sync refuses outside Stripe test mode and makes no calls", async () => {
    const fake = fakeStripe();
    await expect(syncPlans({ stripe: fake.stripe, db: memoryDb(PLANS), stripeMode: "live" })).rejects.toBeInstanceOf(
      PlanSyncRefusedError,
    );
    expect(fake.writes).toEqual([]);
  });
});

describe("FJ3 seed guards", () => {
  it("FJ3-T6 seed refuses in production (and without a password); only @example.test emails", () => {
    expect(() => assertSeedAllowed({ nodeEnv: "production", password: "LongEnoughPassword1" })).toThrow(SeedRefusedError);
    expect(() => assertSeedAllowed({ nodeEnv: undefined, password: "LongEnoughPassword1" })).toThrow(SeedRefusedError);
    expect(() => assertSeedAllowed({ nodeEnv: "test", password: undefined })).toThrow(/SEED_PASSWORD/);
    expect(() => assertSeedAllowed({ nodeEnv: "test", password: "short" })).toThrow(/SEED_PASSWORD/);
    expect(assertSeedAllowed({ nodeEnv: "development", password: "LongEnoughPassword1" })).toBe("LongEnoughPassword1");
    for (const u of SEED_USERS) expect(u.email).toMatch(/^[a-z0-9.+-]+@example\.test$/);
    expect(SEED_USERS.map((u) => u.key)).toEqual(["CU-A", "CU-B", "CU-C", "SUP-1", "FIN-1", "FIN-2", "ADM-1"]);
  });

  it("SEED-T1 no console call in the seed interpolates or passes the password", () => {
    for (const file of ["prisma/seed.ts", "prisma/seed-core.ts"]) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed repo files
      const src = fs.readFileSync(path.join(root, file), "utf8");
      const calls = src.match(/console\.\w+\([^;]*\);/g) ?? [];
      for (const call of calls) {
        expect(call, file).not.toMatch(/\$\{\s*password\s*\}|[(,]\s*password\s*[,)]|SEED_PASSWORD\s*\}|passwordHash/);
      }
    }
    expect((fs.readFileSync(path.join(root, "prisma/seed.ts"), "utf8").match(/console\.\w+\(/g) ?? []).length).toBeGreaterThan(0);
  });
});
