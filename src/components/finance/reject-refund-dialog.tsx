"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { REFUND_REJECT_REASONS } from "@/shared/schemas/refunds";
import type { FinanceRefundQueueItem } from "@/shared/types/finance";

type RejectReason = (typeof REFUND_REJECT_REASONS)[number];

function reasonLabel(code: RejectReason): string {
  switch (code) {
    case "not_eligible":
      return "Not eligible";
    case "duplicate_request":
      return "Duplicate request";
    case "insufficient_evidence":
      return "Insufficient evidence";
    case "other":
      return "Other";
  }
}

type RejectRefundDialogProps = {
  request: FinanceRefundQueueItem;
  onStatus: (id: string, status: string) => void;
  onClose: () => void;
};

export function RejectRefundDialog({ request, onStatus, onClose }: RejectRefundDialogProps) {
  const [reasonCode, setReasonCode] = useState<RejectReason>("not_eligible");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [stepUpDone, setStepUpDone] = useState(false);
  const [done, setDone] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);

  async function submitReject(requestId: string, opts?: { stepUpConfirmed?: boolean }) {
    if (pending || done) return;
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
        `/api/finance/refund-requests/${request.id}/reject`,
        {
          method: "POST",
          json: { reasonCode },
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
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not reject refund.");
      }
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div
        className="rounded-md border border-amber-400 bg-amber-50 p-4"
        data-testid="reject-refund-dialog"
      >
        <p className="m-0 text-sm font-semibold text-accent" data-testid="reject-refund-done">
          Rejection recorded.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="reject-refund-dialog">
      <DangerousActionDialog
        open
        title="Reject refund request"
        consequence="This closes the refund request. Confirm your identity before rejecting."
        confirmLabel={pending ? "Rejecting…" : stepUpDone ? "Confirm reject" : "Continue"}
        tone="warn"
        pending={pending}
        error={error}
        needsStepUp={needsStepUp}
        clientRequestId={clientRequestId}
        onClientRequestId={setClientRequestId}
        onConfirm={(id) => void submitReject(id)}
        onCancel={onClose}
        onStepUpSuccess={(id) => {
          setStepUpDone(true);
          setNeedsStepUp(false);
          setError(null);
          void submitReject(id, { stepUpConfirmed: true });
        }}
        testId="dangerous-action-dialog"
        confirmTestId="reject-refund-submit"
        stepUpTestId="reject-step-up"
      >
        <label className="grid gap-1.5 text-sm font-semibold">
          Reason
          <select
            className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
            value={reasonCode}
            onChange={(e) => {
              const next = e.target.value;
              if ((REFUND_REJECT_REASONS as readonly string[]).includes(next)) {
                setReasonCode(next as RejectReason);
              }
            }}
            data-testid="reject-reason"
          >
            {REFUND_REJECT_REASONS.map((code) => (
              <option key={code} value={code}>
                {reasonLabel(code)}
              </option>
            ))}
          </select>
        </label>
      </DangerousActionDialog>
    </div>
  );
}
