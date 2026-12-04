import "server-only";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/server/http/errors";
import { IdParam } from "@/shared/schemas";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { supportCustomerView } from "@/server/services/staff.service";
import type { SupportCustomerView } from "@/shared/types/support";

function requestMeta(requestId: string) {
  return { requestId, ip: null as string | null };
}

/** Support customer detail — role DTO only (audited inside supportCustomerView). */
export async function getSupportCustomerPageData(accountId: string): Promise<SupportCustomerView> {
  const user = await getSessionUser();
  requireRole(user, ["SUPPORT"]);

  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id") ?? crypto.randomUUID();

  if (!IdParam.safeParse({ id: accountId }).success) notFound();

  try {
    const view = await supportCustomerView(user, accountId, requestMeta(requestId));
    // Pass only Support DTO fields — never spread a finance shape.
    return {
      accountId: view.accountId,
      legalName: view.legalName,
      email: view.email,
      entitlement: view.entitlement,
      graceUntil: view.graceUntil,
      subscription: view.subscription,
      paymentStatus: view.paymentStatus,
      card: view.card,
      kycStatus: view.kycStatus,
      invoices: view.invoices.map((invoice) => ({
        id: invoice.id,
        status: invoice.status,
        date: invoice.date,
      })),
    };
  } catch (error) {
    // Unknown account → 404; anything else (DB down, bugs) must surface, not look like "not found".
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
