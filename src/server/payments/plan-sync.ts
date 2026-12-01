import "server-only";

import { createHash } from "node:crypto";
import type { Stripe } from "@/server/payments/stripe-client";

/**
 * `npm run stripe:sync-plans` core (FJ3 build step 4, docs/fintech/14 §4).
 *
 * Creates or updates TEST-MODE Stripe Products/Prices from our Plan table and stores each
 * plan's stripePriceId. Our DB is the source of the price (P3); Stripe mirrors it.
 *
 * Idempotent (FJ3-T5):
 * - Product id is deterministic (`fss_plan_<code>`): retrieve, create only if missing.
 * - Price is found by lookup_key (`fss_<code>`); a new Price is created only if amount, currency
 *   or interval changed. The new Price takes over the lookup_key (transfer_lookup_key) and the
 *   old one is deactivated, so checkout can only ever resolve one active price per plan.
 * - Every write carries an idempotency key derived from our own data (P9).
 * Metadata holds internal IDs only (docs/fintech/02 §5).
 */
export type PlanRow = {
  id: string;
  code: string;
  name: string;
  stripePriceId: string | null;
  amountCents: number;
  currency: string;
  interval: string;
  active: boolean;
};

export type PlanSyncDb = {
  plan: {
    findMany(args: { where: { active: true }; orderBy: { code: "asc" } }): Promise<PlanRow[]>;
    update(args: { where: { id: string }; data: { stripePriceId: string } }): Promise<unknown>;
  };
};

export type PlanSyncAction =
  | "product_created"
  | "product_renamed"
  | "price_created"
  | "price_deactivated"
  | "plan_price_saved";

export type PlanSyncResult = { code: string; stripePriceId: string; actions: PlanSyncAction[] };

export class PlanSyncRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanSyncRefusedError";
  }
}

export const productIdFor = (code: string) => `fss_plan_${code}`;
export const lookupKeyFor = (code: string) => `fss_${code}`;

const shortHash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 16);

function isMissing(error: unknown): boolean {
  const e = error as { statusCode?: number; code?: string };
  return e?.statusCode === 404 || e?.code === "resource_missing";
}

export async function syncPlans(deps: {
  stripe: Stripe;
  db: PlanSyncDb;
  stripeMode: "test" | "live";
}): Promise<PlanSyncResult[]> {
  // Live catalogue changes are a production operation with its own review, not a dev script.
  if (deps.stripeMode !== "test") {
    throw new PlanSyncRefusedError("stripe:sync-plans only runs in Stripe TEST mode");
  }
  const { stripe, db } = deps;
  const plans = await db.plan.findMany({ where: { active: true }, orderBy: { code: "asc" } });
  const results: PlanSyncResult[] = [];

  for (const plan of plans) {
    if (!/^[a-z0-9_-]{1,40}$/.test(plan.code)) {
      throw new PlanSyncRefusedError(`plan code is not a safe identifier: ${plan.id}`);
    }
    const actions: PlanSyncAction[] = [];
    const productId = productIdFor(plan.code);
    const lookupKey = lookupKeyFor(plan.code);
    const metadata = { planId: plan.id };

    // 1. Product: deterministic id → retrieve or create.
    let product: Stripe.Product | null = null;
    try {
      product = await stripe.products.retrieve(productId);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    if (!product) {
      await stripe.products.create(
        { id: productId, name: plan.name, metadata },
        { idempotencyKey: `plan-sync:product:${plan.code}` },
      );
      actions.push("product_created");
    } else if (product.name !== plan.name) {
      await stripe.products.update(
        productId,
        { name: plan.name },
        { idempotencyKey: `plan-sync:product-name:${plan.code}:${shortHash(plan.name)}` },
      );
      actions.push("product_renamed");
    }

    // 2. Price: current active price by lookup_key; create only when the terms changed.
    const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
    const current = found.data[0];
    const matches =
      current &&
      current.unit_amount === plan.amountCents &&
      current.currency === plan.currency &&
      current.recurring?.interval === plan.interval;

    let priceId = current?.id;
    if (!matches) {
      const terms = `${plan.amountCents}:${plan.currency}:${plan.interval}`;
      const created = await stripe.prices.create(
        {
          product: productId,
          unit_amount: plan.amountCents,
          currency: plan.currency,
          recurring: { interval: plan.interval as "month" | "year" },
          lookup_key: lookupKey,
          transfer_lookup_key: true,
          metadata,
        },
        { idempotencyKey: `plan-sync:price:${plan.code}:${terms}` },
      );
      actions.push("price_created");
      priceId = created.id;
      if (current) {
        await stripe.prices.update(
          current.id,
          { active: false },
          { idempotencyKey: `plan-sync:price-deactivate:${current.id}` },
        );
        actions.push("price_deactivated");
      }
    }

    // 3. Our DB stores the Stripe Price id the checkout will use.
    if (priceId && plan.stripePriceId !== priceId) {
      await db.plan.update({ where: { id: plan.id }, data: { stripePriceId: priceId } });
      actions.push("plan_price_saved");
    }
    results.push({ code: plan.code, stripePriceId: priceId!, actions });
  }
  return results;
}
