import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { ensureUser } from "./auth";
import type { FakeStripe } from "./fake-stripe";

/**
 * A customer linked to Stripe (fake): user + account with stripeCustomerId, and a synced plan.
 * Synthetic only (@example.test). Every call creates fresh rows so tests never share state.
 */
export async function linkedCustomer(db: PrismaClient, fake: FakeStripe, tag: string, opts: { amountCents?: number } = {}) {
  const suffix = randomUUID().slice(0, 8);
  const email = `${tag}-${suffix}@example.test`;
  const { user, password } = await ensureUser(db, { email, role: "CUSTOMER" });
  const customer = fake.put({ id: fake.id("cus"), object: "customer", email, name: tag, metadata: {} });
  const account = await db.account.create({
    data: { ownerUserId: user.id, legalName: `${tag} Synthetic`, stripeCustomerId: customer.id },
  });
  const plan = await db.plan.create({
    data: { code: `${tag}_${suffix}`.slice(0, 40).toLowerCase(), name: `${tag} plan`, amountCents: opts.amountCents ?? 1900, currency: "usd", interval: "month", stripePriceId: fake.id("price") },
  });
  return { user, password, email, account, plan, customerId: customer.id, priceId: plan.stripePriceId! };
}
