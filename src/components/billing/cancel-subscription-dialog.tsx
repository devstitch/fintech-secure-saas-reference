"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { CANCEL_REASONS } from "@/shared/schemas/billing";

type CancelReason = (typeof CANCEL_REASONS)[number];

function reasonLabel(code: CancelReason): string {
  switch (code) {
    case "too_expensive":
      return "Too expensive";
    case "not_needed":
      return "No longer needed";
    case "missing_features":
      return "Missing features";
    case "switching_provider":
      return "Switching provider";
    case "customer_request":
      return "Other request";
    case "other":
      return "Other";
  }
}

type CancelSubscriptionDialogProps = {
  periodEnd: string | null;
  onCancelled?: () => void;
};

export function CancelSubscriptionDialog({
  periodEnd,
  onCancelled,
}: CancelSubscriptionDialogProps) {
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<CancelReason>("not_needed");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [done, setDone] = useState(false);

  async function runCancel(clientRequestId: string) {
    if (pending || done) return;
    setError(null);
    setPending(true);
    try {
      await apiJson<{ status: string }>("/api/billing/cancel", {
        method: "POST",
        json: { reasonCode },
        headers: dangerousActionHeaders(clientRequestId),
      });
      setDone(true);
      setNeedsStepUp(false);
      onCancelled?.();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not cancel subscription.");
      }
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="inline-flex cursor-pointer items-center rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-4 py-2.5 text-sm font-semibold text-landing-ink hover:bg-white"
        data-testid="cancel-open"
        onClick={() => {
          setOpen(true);
          setError(null);
          setDone(false);
          setNeedsStepUp(false);
        }}
      >
        Cancel subscription
      </button>
    );
  }

  if (done) {
    return (
      <div className="rounded-md border border-border bg-surface p-4" data-testid="cancel-dialog">
        <p className="m-0 text-sm text-accent" data-testid="cancel-done">
          Cancellation requested. Status will update when the server confirms.
        </p>
      </div>
    );
  }

  return (
    <DangerousActionDialog
      open
      title="Cancel subscription?"
      consequence={`Your plan stays active until the end of the current period${
        periodEnd ? ` (${new Date(periodEnd).toLocaleDateString("en-US")})` : ""
      }. After that, paid features turn off. You can reactivate before the period ends.`}
      confirmLabel={pending ? "Cancelling…" : "Confirm cancel"}
      cancelLabel="Keep plan"
      tone="danger"
      pending={pending}
      error={error}
      needsStepUp={needsStepUp}
      onConfirm={(id) => void runCancel(id)}
      onCancel={() => setOpen(false)}
      onStepUpSuccess={(id) => {
        setNeedsStepUp(false);
        setError(null);
        void runCancel(id);
      }}
      testId="cancel-dialog"
      confirmTestId="cancel-confirm"
    >
      <label className="grid gap-1.5 text-sm font-semibold">
        Reason (optional)
        <select
          className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
          name="reasonCode"
          value={reasonCode}
          onChange={(e) => {
            const next = e.target.value;
            if ((CANCEL_REASONS as readonly string[]).includes(next)) {
              setReasonCode(next as CancelReason);
            }
          }}
        >
          {CANCEL_REASONS.map((code) => (
            <option key={code} value={code}>
              {reasonLabel(code)}
            </option>
          ))}
        </select>
      </label>
    </DangerousActionDialog>
  );
}
