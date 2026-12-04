import "server-only";

import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { listRefundQueue } from "@/server/billing/refunds";
import type { FinanceRefundQueueItem } from "@/shared/types/finance";

const IN_FLIGHT = ["PENDING_APPROVAL", "APPROVED", "SUBMITTED", "SUCCEEDED"] as const;

async function refundableCents(invoiceId: string, excludeRequestId: string): Promise<number> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { amountPaidCents: true, currency: true, createdAt: true },
  });
  if (!invoice) return 0;
  const used = await prisma.refundRequest.aggregate({
    where: {
      invoiceId,
      status: { in: [...IN_FLIGHT] },
      NOT: { id: excludeRequestId },
    },
    _sum: { amountCents: true },
  });
  return Math.max(0, invoice.amountPaidCents - (used._sum.amountCents ?? 0));
}

export async function getRefundQueuePageData(): Promise<{
  currentUserId: string;
  dualApprovalThresholdCents: number;
  requests: FinanceRefundQueueItem[];
}> {
  const user = await getSessionUser();
  requireRole(user, ["FINANCE"]);

  const threshold = getEnv().REFUND_DUAL_APPROVAL_THRESHOLD_CENTS;
  const base = await listRefundQueue();

  const accountIds = [...new Set(base.map((r) => r.accountId))];
  const invoiceIds = [...new Set(base.map((r) => r.invoiceId))];

  const [accounts, invoices] = await Promise.all([
    accountIds.length
      ? prisma.account.findMany({
          where: { id: { in: accountIds } },
          select: { id: true, legalName: true },
        })
      : Promise.resolve([]),
    invoiceIds.length
      ? prisma.invoice.findMany({
          where: { id: { in: invoiceIds } },
          select: { id: true, createdAt: true, currency: true, amountPaidCents: true },
        })
      : Promise.resolve([]),
  ]);

  const accountName = new Map(accounts.map((a) => [a.id, a.legalName]));
  const invoiceMeta = new Map(
    invoices.map((i) => [
      i.id,
      { date: i.createdAt.toISOString(), currency: i.currency, amountPaidCents: i.amountPaidCents },
    ]),
  );

  const requests: FinanceRefundQueueItem[] = [];
  for (const row of base) {
    const meta = invoiceMeta.get(row.invoiceId);
    const refundable = await refundableCents(row.invoiceId, row.id);
    requests.push({
      ...row,
      customerName: accountName.get(row.accountId) ?? "Customer",
      invoiceDate: meta?.date ?? null,
      currency: meta?.currency ?? "usd",
      // Include this request's own amount in the ceiling shown to the approver.
      refundableCents: refundable + (row.status === "PENDING_APPROVAL" ? row.amountCents : 0),
    });
  }

  return {
    currentUserId: user.id,
    dualApprovalThresholdCents: threshold,
    requests,
  };
}
