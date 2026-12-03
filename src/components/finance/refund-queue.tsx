"use client";

import { useState } from "react";
import { ApproveRefundDialog } from "@/components/finance/approve-refund-dialog";
import { RejectRefundDialog } from "@/components/finance/reject-refund-dialog";
import { formatDisplayDate } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { FinanceRefundQueueItem } from "@/shared/types/finance";

function formatAge(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

type RefundQueueProps = {
  initialRequests: FinanceRefundQueueItem[];
  currentUserId: string;
  dualApprovalThresholdCents: number;
};

export function RefundQueue({
  initialRequests,
  currentUserId,
  dualApprovalThresholdCents,
}: RefundQueueProps) {
  const [requests, setRequests] = useState(initialRequests);
  const [activeApproveId, setActiveApproveId] = useState<string | null>(null);
  const [activeRejectId, setActiveRejectId] = useState<string | null>(null);

  function onStatus(id: string, status: string) {
    // Status changes only after API returns (FH7-T4) — never optimistic.
    setRequests((prev) => prev.map((row) => (row.id === id ? { ...row, status } : row)));
  }

  const thresholdLabel = formatCents(dualApprovalThresholdCents, "usd");

  return (
    <div className="grid gap-6" data-testid="refund-queue">
      <header>
        <p className="m-0">
          <a className="text-sm font-semibold text-focus" href="/finance">
            ← Finance
          </a>
        </p>
        <h1 className="mt-2 mb-0 font-display text-2xl font-semibold">Refunds</h1>
        <p className="mt-1 mb-0 text-muted">
          Pending requests. Approvals above {thresholdLabel} need a second Finance user.
        </p>
      </header>

      {requests.length === 0 ? (
        <p className="m-0 text-muted" data-testid="refund-queue-empty">
          No pending refund requests.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-collapse text-left text-sm" data-testid="refund-queue-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="px-3 py-2 font-semibold">Customer</th>
                <th className="px-3 py-2 font-semibold">Invoice</th>
                <th className="px-3 py-2 font-semibold">Amount</th>
                <th className="px-3 py-2 font-semibold">Reason</th>
                <th className="px-3 py-2 font-semibold">Age</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((row) => {
                const selfBlocked =
                  row.needsSecondApprover && row.requestedById === currentUserId;
                const closed = row.status !== "PENDING_APPROVAL" && row.status !== "APPROVED";
                return (
                  <tr key={row.id} className="border-b border-border align-top" data-testid="refund-row">
                    <td className="px-3 py-2.5">
                      <a className="font-semibold text-focus" href={`/finance/customers/${row.accountId}`}>
                        {row.customerName}
                      </a>
                      <div className="text-xs text-muted">Requester · {row.requestedById.slice(0, 8)}</div>
                    </td>
                    <td className="px-3 py-2.5">{formatDisplayDate(row.invoiceDate)}</td>
                    <td className="px-3 py-2.5 font-semibold">
                      {formatCents(row.amountCents, row.currency)}
                      {row.needsSecondApprover ? (
                        <div className="text-xs font-semibold text-amber-800">Dual approval</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">{row.reasonCode}</td>
                    <td className="px-3 py-2.5">{formatAge(row.createdAt)}</td>
                    <td className="px-3 py-2.5" data-testid={`refund-status-${row.id}`}>
                      {row.status}
                    </td>
                    <td className="px-3 py-2.5">
                      {closed ? (
                        <span className="text-muted">—</span>
                      ) : activeApproveId === row.id ? (
                        <ApproveRefundDialog
                          request={row}
                          currentUserId={currentUserId}
                          dualApprovalThresholdCents={dualApprovalThresholdCents}
                          onStatus={onStatus}
                          onClose={() => setActiveApproveId(null)}
                        />
                      ) : activeRejectId === row.id ? (
                        <RejectRefundDialog
                          request={row}
                          onStatus={onStatus}
                          onClose={() => setActiveRejectId(null)}
                        />
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="inline-flex cursor-pointer items-center rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-900 disabled:cursor-not-allowed disabled:opacity-50"
                            data-testid={`approve-open-${row.id}`}
                            disabled={selfBlocked}
                            title={
                              selfBlocked
                                ? `Another Finance user must approve refunds above ${thresholdLabel}`
                                : "Approve refund"
                            }
                            onClick={() => {
                              setActiveRejectId(null);
                              setActiveApproveId(row.id);
                            }}
                          >
                            Approve
                          </button>
                          {selfBlocked ? (
                            <span className="text-xs text-danger" data-testid={`approve-disabled-reason-${row.id}`}>
                              Another Finance user must approve refunds above {thresholdLabel}
                            </span>
                          ) : null}
                          <button
                            type="button"
                            className="inline-flex cursor-pointer items-center rounded-md border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950"
                            data-testid={`reject-open-${row.id}`}
                            onClick={() => {
                              setActiveApproveId(null);
                              setActiveRejectId(row.id);
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
