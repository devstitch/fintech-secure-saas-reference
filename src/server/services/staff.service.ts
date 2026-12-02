import "server-only";

import type { Prisma } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { hashSearchTerm } from "@/server/audit/search-hmac";
import { prisma } from "@/server/db/prisma";
import { toAdminAccountRef, toFinanceCustomerView, toLookupResult, toSupportCustomerView } from "@/server/dto/billing";
import type { SessionUser } from "@/server/http/with-api";
import { loadAccountForStaff, type RequestMeta } from "@/server/policy";
import type { CustomerSearchInput, FinancePaymentsQueryInput, ReconciliationReqInput } from "@/shared/schemas";

/**
 * Support & Finance (FJ11, docs/fintech/14, F07, P10, P12). Rules:
 * - staff reach accounts by id only through loadAccountForStaff (403 wrong role / 404 unknown, audited);
 * - every staff read of a customer's financial details writes financial_details_viewed BEFORE the
 *   data is built — if that audit write fails, nothing is returned (FJ11-T3);
 * - responses are role DTOs only; search terms are stored as an HMAC, never in clear (FJ11-T5).
 */
type StaffUser = SessionUser & { role: "SUPPORT" | "FINANCE" | "ADMIN" };

async function auditView(user: SessionUser, accountId: string | null, meta: RequestMeta, metadata: Record<string, string | number> = {}) {
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "financial_details_viewed",
      resourceType: accountId ? "account" : "invoice_list",
      resourceId: accountId,
      accountId,
      result: "success",
      metadata,
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
}

export async function searchCustomers(user: StaffUser, input: CustomerSearchInput, meta: RequestMeta) {
  const where: Prisma.AccountWhereInput = input.email ? { owner: { email: input.email } } : { id: input.accountId! };
  const rows = await prisma.account.findMany({
    where,
    take: 10,
    select: { id: true, legalName: true, entitlement: true, owner: { select: { email: true } } },
  });
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "customer_lookup",
      resourceType: "account",
      result: "success",
      metadata: { queryHmac: hashSearchTerm(input.email ?? input.accountId!), resultCount: rows.length },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  return rows.map((r) => toLookupResult(user.role, { accountId: r.id, legalName: r.legalName, email: r.owner.email, entitlement: r.entitlement }));
}

export async function supportCustomerView(user: SessionUser, accountId: string, meta: RequestMeta) {
  const account = await loadAccountForStaff(user, accountId, "customer:read-identity", meta);
  await auditView(user, account.id, meta);
  return toSupportCustomerView(account);
}

export async function financeCustomerView(user: SessionUser, accountId: string, meta: RequestMeta) {
  const account = await loadAccountForStaff(user, accountId, "billing:read-address", meta);
  await auditView(user, account.id, meta);
  return toFinanceCustomerView(account);
}

export async function adminAccountRef(user: SessionUser, accountId: string, meta: RequestMeta) {
  const account = await loadAccountForStaff(user, accountId, "subscription:read", meta);
  return toAdminAccountRef(account);
}

function invoiceWhere(f: { status?: string; from?: string; to?: string }): Prisma.InvoiceWhereInput {
  return {
    ...(f.status ? { status: f.status } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lt: new Date(f.to) } : {}) } } : {}),
  };
}

export async function listPayments(user: SessionUser, q: FinancePaymentsQueryInput, meta: RequestMeta) {
  const rows = await prisma.invoice.findMany({
    where: invoiceWhere(q),
    orderBy: { createdAt: "desc" },
    skip: (q.page - 1) * q.size,
    take: q.size,
  });
  await auditView(user, null, meta, { resultCount: rows.length });
  return rows.map((i) => ({
    invoiceId: i.id,
    accountId: i.accountId,
    stripeInvoiceId: i.stripeInvoiceId,
    amountDueCents: i.amountDueCents,
    amountPaidCents: i.amountPaidCents,
    currency: i.currency,
    status: i.status,
    failureCode: i.failureCode,
    date: i.createdAt.toISOString(),
  }));
}

export async function listDisputes() {
  const rows = await prisma.dispute.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map((d) => ({
    disputeId: d.id,
    accountId: d.accountId,
    invoiceId: d.invoiceId,
    stripeDisputeId: d.stripeDisputeId,
    amountCents: d.amountCents,
    currency: d.currency,
    status: d.status,
    reason: d.reason,
    openedAt: d.createdAt.toISOString(),
  }));
}

/** Reconciliation CSV columns: IDs, amounts, statuses, dates — no card fields, no address (FJ11-T4). */
export const RECONCILIATION_COLUMNS = [
  "invoice_id",
  "stripe_invoice_id",
  "stripe_payment_intent_id",
  "account_id",
  "amount_due_cents",
  "amount_paid_cents",
  "currency",
  "status",
  "period_start",
  "period_end",
  "created_at",
] as const;

const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  // Quote everything; neutralise spreadsheet formulas (CSV injection).
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function reconciliationCsv(user: SessionUser, input: ReconciliationReqInput, meta: RequestMeta) {
  const rows = await prisma.invoice.findMany({ where: invoiceWhere(input), orderBy: { createdAt: "asc" }, take: 50_000 });
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "reconciliation_exported",
      resourceType: "invoice_list",
      result: "success",
      metadata: { resultCount: rows.length },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  const lines = [RECONCILIATION_COLUMNS.join(",")];
  for (const i of rows) {
    lines.push(
      [i.id, i.stripeInvoiceId, i.stripePaymentIntentId, i.accountId, i.amountDueCents, i.amountPaidCents, i.currency, i.status, i.periodStart.toISOString(), i.periodEnd.toISOString(), i.createdAt.toISOString()]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}
