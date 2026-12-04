"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { formatDisplayDate } from "@/lib/format-date";
import { formatCents, parseDollarsToCents } from "@/lib/money";
import type { FinanceRefundQueueItem } from "@/shared/types/finance";

type ApproveRefundDialogProps = {
  request: FinanceRefundQueueItem;
  currentUserId: string;
  dualApprovalThresholdCents: number;
  onStatus: (id: string, status: string) => void;
  onClose: () => void;
};

const CONFIRM_WORD = "REFUND";

/**
 * Approve + execute refund — step-up, typed confirm, amount check ≤ refundable (FH7 / FH10).
 */
export function ApproveRefundDialog({
  request,
  currentUserId,
  dualApprovalThresholdCents,
  onStatus,
  onClose,
}: ApproveRefundDialogProps) {
  const blockedSelfLarge =
    request.needsSecondApprover && request.requestedById === currentUserId;

  const defaultAmount = formatCents(request.amountCents, request.currency).replace(/[^0-9.]/g, "");
  const [amountInput, setAmountInput] = useState(defaultAmount);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [stepUpDone, setStepUpDone] = useState(false);
  const [done, setDone] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);

  const amountLabel = formatCents(request.amountCents, request.currency);
  const refundableLabel = formatCents(request.refundableCents, request.currency);
  const thresholdLabel = formatCents(dualApprovalThresholdCents, "usd");
  const summary = `Refund ${amountLabel} to ${request.customerName} for invoice ${formatDisplayDate(request.invoiceDate)}`;

  async function submitApprove(requestId: string, opts?: { stepUpConfirmed?: boolean }) {
    if (pending || done || blockedSelfLarge) return;

    const entered = parseDollarsToCents(amountInput);
    if (entered === null) {
      setError("Enter a valid amount.");
      return;
    }
    if (entered > request.refundableCents) {
      setError(`Amount exceeds refundable (${refundableLabel}).`);
      return;
    }
    if (entered !== request.amountCents) {
      setError("Confirm the requested amount exactly — changing it is not supported here.");
      return;
    }

    const confirmed = opts?.stepUpConfirmed === true || stepUpDone;
    if (!confirmed) {
      setNeedsStepUp(true);
      setError("Confirm your identity to continue.");
      return;
    }

    setError(null);
    setPending(true);
    try {
      const res = await apiJson<{ id: string; status: string }>(
        `/api/finance/refund-requests/${request.id}/approve`,
        {
          method: "POST",
          headers: dangerousActionHeaders(requestId),
        },
      );
      setDone(true);
      onStatus(request.id, res.status);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setStepUpDone(false);
        setError(err.message);
      } else if (err instanceof ApiRequestError && err.code === "FORBIDDEN") {
        setError(`Another Finance user must approve refunds above ${thresholdLabel}.`);
      } else if (
        err instanceof ApiRequestError &&
        (err.code === "VALIDATION_FAILED" || err.message.toLowerCase().includes("refundable"))
      ) {
        setError(`Amount exceeds refundable (${refundableLabel}).`);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not approve refund.");
      }
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div
        className="rounded-md border border-red-400 bg-red-50 p-4"
        data-testid="approve-refund-dialog"
      >
        <p className="m-0 text-sm font-semibold text-accent" data-testid="approve-refund-done">
          Approval submitted. Status updates from the server response.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="approve-refund-dialog">
      <p className="m-0 text-xs font-bold tracking-wide text-red-900 uppercase">Money-moving action</p>
      <p className="mt-2 text-sm font-semibold text-red-950" data-testid="approve-refund-summary">
        {summary}
      </p>
      <p className="mt-1 mb-3 text-sm text-red-900">
        Refundable ceiling: {refundableLabel}. Reason: {request.reasonCode}.
      </p>

      {blockedSelfLarge ? (
        <p className="mt-3 text-sm font-semibold text-danger" data-testid="approve-blocked-self">
          Another Finance user must approve refunds above {thresholdLabel}.
        </p>
      ) : null}

      <DangerousActionDialog
        open
        title="Approve refund"
        consequence="This moves money. Type REFUND, confirm your identity, then submit once."
        confirmWord={CONFIRM_WORD}
        confirmLabel={pending ? "Approving…" : stepUpDone ? "Confirm refund" : "Continue"}
        tone="danger"
        pending={pending}
        error={error}
        needsStepUp={needsStepUp && !blockedSelfLarge}
        confirmDisabled={blockedSelfLarge}
        clientRequestId={clientRequestId}
        onClientRequestId={setClientRequestId}
        onConfirm={(id) => void submitApprove(id)}
        onCancel={onClose}
        onStepUpSuccess={(id) => {
          setStepUpDone(true);
          setNeedsStepUp(false);
          setError(null);
          void submitApprove(id, { stepUpConfirmed: true });
        }}
        testId="dangerous-action-dialog"
        confirmTestId="approve-refund-submit"
        confirmTextTestId="approve-confirm-text"
        stepUpTestId="approve-step-up"
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          Amount (must match request, ≤ refundable)
          <input
            className="rounded-md border border-border bg-white px-2.5 py-2 font-mono text-ink"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            autoComplete="off"
            data-testid="approve-amount"
            disabled={blockedSelfLarge || pending}
          />
        </label>
      </DangerousActionDialog>
      {/* Keep approve-error alias for FH7 tests when error shows inside dialog */}
      {error ? <span className="sr-only" data-testid="approve-error">{error}</span> : null}
    </div>
  );
}
