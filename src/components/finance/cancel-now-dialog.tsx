"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { CANCEL_REASONS } from "@/shared/schemas/billing";

type CancelReason = (typeof CANCEL_REASONS)[number];

const CONFIRM_WORD = "CANCEL";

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
      return "Customer request";
    case "other":
      return "Other";
  }
}

type CancelNowDialogProps = {
  accountId: string;
  onDone?: () => void;
};

/**
 * Immediate cancellation — step-up + typed "CANCEL" confirmation (FH6-T1 / FH10).
 */
export function CancelNowDialog({ accountId, onDone }: CancelNowDialogProps) {
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<CancelReason>("customer_request");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [done, setDone] = useState(false);

  async function submitCancel(clientRequestId: string) {
    if (pending || done) return;
    setError(null);
    setPending(true);
    try {
      await apiJson<{ status: string }>(`/api/finance/customers/${accountId}/cancel-now`, {
        method: "POST",
        json: { reasonCode },
        headers: dangerousActionHeaders(clientRequestId),
      });
      setDone(true);
      setNeedsStepUp(false);
      onDone?.();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not cancel now.");
      }
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="inline-flex cursor-pointer items-center rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-900"
        data-testid="cancel-now-open"
        onClick={() => {
          setOpen(true);
          setError(null);
          setDone(false);
          setNeedsStepUp(false);
        }}
      >
        Cancel immediately
      </button>
    );
  }

  if (done) {
    return (
      <div className="rounded-md border border-red-300 bg-red-50 p-4" data-testid="cancel-now-dialog">
        <p className="m-0 text-sm font-semibold text-accent" data-testid="cancel-now-done">
          Immediate cancellation submitted.
        </p>
      </div>
    );
  }

  return (
    <DangerousActionDialog
      open
      title="Cancel immediately?"
      consequence={`This ends access right away. Step-up authentication and typing ${CONFIRM_WORD} are required.`}
      confirmWord={CONFIRM_WORD}
      confirmLabel={pending ? "Cancelling…" : "Cancel now"}
      cancelLabel="Keep plan"
      tone="danger"
      pending={pending}
      error={error}
      needsStepUp={needsStepUp}
      onConfirm={(id) => void submitCancel(id)}
      onCancel={() => setOpen(false)}
      onStepUpSuccess={(id) => {
        setNeedsStepUp(false);
        setError(null);
        void submitCancel(id);
      }}
      testId="cancel-now-dialog"
      confirmTestId="cancel-now-submit"
      confirmTextTestId="cancel-now-confirm-text"
      stepUpTestId="cancel-now-step-up"
    >
      <label className="grid gap-1.5 text-sm font-semibold">
        Reason
        <select
          className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
          value={reasonCode}
          onChange={(e) => {
            const next = e.target.value;
            if ((CANCEL_REASONS as readonly string[]).includes(next)) {
              setReasonCode(next as CancelReason);
            }
          }}
          data-testid="cancel-now-reason"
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
