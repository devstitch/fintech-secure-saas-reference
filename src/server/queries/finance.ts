import "server-only";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/server/http/errors";
import { IdParam } from "@/shared/schemas";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { financeCustomerView, listDisputes, listPayments } from "@/server/services/staff.service";
import type { FinancePaymentsQueryInput } from "@/shared/schemas";
import type {
  FinanceCustomerView,
  FinanceDisputeRow,
  FinancePaymentRow,
} from "@/shared/types/finance";

function requestMeta(requestId: string) {
  return { requestId, ip: null as string | null };
}

function normalizeAddress(value: unknown): FinanceCustomerView["billingAddress"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return {
    line1: typeof row.line1 === "string" ? row.line1 : undefined,
    line2: typeof row.line2 === "string" ? row.line2 : undefined,
    city: typeof row.city === "string" ? row.city : undefined,
    state: typeof row.state === "string" ? row.state : undefined,
    postalCode: typeof row.postalCode === "string" ? row.postalCode : undefined,
    country: typeof row.country === "string" ? row.country : undefined,
  };
}

export async function getFinanceDashboardData(query: FinancePaymentsQueryInput): Promise<{
  payments: FinancePaymentRow[];
  disputes: FinanceDisputeRow[];
}> {
  const user = await getSessionUser();
  requireRole(user, ["FINANCE"]);
  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id") ?? crypto.randomUUID();
  const meta = requestMeta(requestId);

  const [payments, disputes] = await Promise.all([
    listPayments(user, query, meta),
    listDisputes(),
  ]);

  return {
    payments: payments.map((p) => ({
      invoiceId: p.invoiceId,
      accountId: p.accountId,
      stripeInvoiceId: p.stripeInvoiceId,
      amountDueCents: p.amountDueCents,
      amountPaidCents: p.amountPaidCents,
      currency: p.currency,
      status: p.status,
      failureCode: p.failureCode,
      date: p.date,
    })),
    disputes: disputes.map((d) => ({
      disputeId: d.disputeId,
      accountId: d.accountId,
      invoiceId: d.invoiceId,
      stripeDisputeId: d.stripeDisputeId,
      amountCents: d.amountCents,
      currency: d.currency,
      status: d.status,
      reason: d.reason,
      openedAt: d.openedAt,
    })),
  };
}

export async function getFinanceCustomerPageData(accountId: string): Promise<FinanceCustomerView> {
  const user = await getSessionUser();
  requireRole(user, ["FINANCE"]);
  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id") ?? crypto.randomUUID();

  if (!IdParam.safeParse({ id: accountId }).success) notFound();

  try {
    const view = await financeCustomerView(user, accountId, requestMeta(requestId));
    return {
      accountId: view.accountId,
      legalName: view.legalName,
      email: view.email,
      billingAddress: normalizeAddress(view.billingAddress),
      stripeCustomerId: view.stripeCustomerId,
      entitlement: view.entitlement,
      graceUntil: view.graceUntil,
      subscription: view.subscription,
      paymentStatus: view.paymentStatus,
      card: view.card,
      kycStatus: view.kycStatus,
      invoices: view.invoices.map((invoice) => ({
        id: invoice.id,
        stripeInvoiceId: invoice.stripeInvoiceId,
        date: invoice.date,
        amountDueCents: invoice.amountDueCents,
        amountPaidCents: invoice.amountPaidCents,
        currency: invoice.currency,
        status: invoice.status,
        failureCode: invoice.failureCode,
        hostedInvoiceUrl: invoice.hostedInvoiceUrl,
      })),
    };
  } catch (error) {
    // Unknown account → 404; anything else (DB down, bugs) must surface, not look like "not found".
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
