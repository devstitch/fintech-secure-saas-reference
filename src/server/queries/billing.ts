import "server-only";

import { randomUUID } from "node:crypto";
import { getSessionUser } from "@/server/auth/get-session-user";
import { getOwnInvoices, getOwnSubscription } from "@/server/billing/customer-billing";
import { listPublicPlans } from "@/server/billing/plans";

/**
 * Read functions for Server Components (UI workstream pages). Same services and role DTOs as
 * the API routes, so a page can never render more than the API returns (FT-27).
 */
export async function getBillingPageData() {
  const user = await getSessionUser();
  const meta = { requestId: randomUUID() };
  const [subscription, invoices] = await Promise.all([getOwnSubscription(user, meta), getOwnInvoices(user, meta)]);
  return { subscription, invoices };
}

export function getPricingPageData() {
  return listPublicPlans();
}
