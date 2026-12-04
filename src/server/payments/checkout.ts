import "server-only";

import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { ConflictError, NotFoundError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { loadOwnAccount, type RequestMeta } from "@/server/policy";
import { getStripe } from "@/server/payments/stripe-client";

/** Subscription statuses that no longer block a new checkout. */
const ENDED = new Set(["canceled", "incomplete_expired"]);

/**
 * POST /api/billing/checkout-session (FJ6, docs/fintech/03 §5, P3, P9).
 * - Caller's own account only (CUSTOMER); price from OUR plan row (stripePriceId), never the client.
 * - One live subscription per account → 409 if one exists.
 * - Stripe Customer created once per account (stable idempotency key) and stored.
 * - Metadata carries internal IDs only; success/cancel URLs from APP_ORIGIN (no open redirect).
 * - Idempotency key checkout:<accountId>:<planId>:<nonce> — a double click returns the same session.
 * The success redirect grants NOTHING: access comes only from processed webhooks (P4, FT-13).
 */
export async function createCheckoutSession(user: SessionUser, planId: string, nonce: string, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "checkout:create", meta);
  const plan = await prisma.plan.findFirst({ where: { id: planId, active: true } });
  if (!plan) throw new NotFoundError();
  if (!plan.stripePriceId) throw new ConflictError("Plan is not available yet");

  const live = await prisma.subscription.findFirst({
    where: { accountId: account.id, NOT: { stripeStatus: { in: [...ENDED] } } },
    select: { id: true },
  });
  if (live) throw new ConflictError("Account already has a subscription");

  const stripe = getStripe();
  let customerId = account.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create(
      // Self-registered customers have no legal name yet; Stripe rejects an empty `name`.
      { email: account.owner.email, ...(account.legalName ? { name: account.legalName } : {}), metadata: { accountId: account.id } },
      { idempotencyKey: `customer:${account.id}` },
    );
    // Only set if still empty (a concurrent request may have stored the same customer).
    await prisma.account.updateMany({ where: { id: account.id, stripeCustomerId: null }, data: { stripeCustomerId: customer.id } });
    customerId = customer.id;
  }

  const origin = getEnv().APP_ORIGIN;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: plan.stripePriceId, quantity: 1 }],
      client_reference_id: account.id,
      metadata: { accountId: account.id, planId: plan.id },
      subscription_data: { metadata: { accountId: account.id, planId: plan.id } },
      success_url: `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/billing/cancel`,
    },
    { idempotencyKey: `checkout:${account.id}:${plan.id}:${nonce}` },
  );

  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "checkout_session_created",
      resourceType: "checkout_session",
      resourceId: plan.id,
      accountId: account.id,
      result: "success",
      metadata: { stripeObjectId: session.id },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  if (!session.url) throw new ConflictError("Checkout is not available");
  return { url: session.url };
}
