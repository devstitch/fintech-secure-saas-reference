import "server-only";

import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { toCustomerBillingView, toCustomerInvoiceList } from "@/server/dto/billing";
import { ConflictError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { loadOwnAccount, type RequestMeta } from "@/server/policy";
import { getStripe } from "@/server/payments/stripe-client";

/**
 * Customer billing (FJ10, docs/fintech/14 billing rows, F07). Every function resolves the
 * CALLER's own account from the session — no account id is ever accepted from the client, so
 * another customer's data is unreachable (FT-17). Responses are role DTOs only (P10).
 */
export async function getOwnSubscription(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "subscription:read", meta);
  return toCustomerBillingView(account);
}

export async function getOwnInvoices(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "invoice:list-amounts", meta);
  return toCustomerInvoiceList(account);
}

/**
 * Stripe Customer Portal for the caller's OWN cus_ (docs/fintech/03 §6): card changes and invoice
 * downloads happen on Stripe's pages. Return URL from APP_ORIGIN; audited billing_portal_opened.
 */
export async function openOwnBillingPortal(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "billing:portal", meta);
  if (!account.stripeCustomerId) throw new ConflictError("No billing profile yet");
  const session = await getStripe().billingPortal.sessions.create(
    { customer: account.stripeCustomerId, return_url: `${getEnv().APP_ORIGIN}/billing` },
    { idempotencyKey: `portal:${account.id}:${meta.requestId}` },
  );
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "billing_portal_opened",
      resourceType: "billing_portal_session",
      resourceId: account.id,
      accountId: account.id,
      result: "success",
      metadata: { stripeObjectId: session.id },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  return { url: session.url };
}
