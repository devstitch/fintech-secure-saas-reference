"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { StepUpForm } from "@/components/auth/step-up-form";
import { newClientRequestId } from "@/client/errors";

export type DangerousActionDialogProps = {
  open: boolean;
  title: string;
  consequence: string;
  /** When set, user must type this exact word before confirm is enabled. */
  confirmWord?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warn";
  pending: boolean;
  error: string | null;
  needsStepUp: boolean;
  /** Extra form fields rendered above the confirm controls. */
  children?: ReactNode;
  /** Disable confirm for business-rule reasons (e.g. self-approve blocked). */
  confirmDisabled?: boolean;
  onConfirm: (clientRequestId: string) => void | Promise<void>;
  onCancel: () => void;
  onStepUpSuccess: (clientRequestId: string) => void | Promise<void>;
  /** Stable id for the lifetime of an open dialog (double-submit reuse). */
  clientRequestId?: string;
  onClientRequestId?: (id: string) => void;
  testId?: string;
  confirmTestId?: string;
  confirmTextTestId?: string;
  stepUpTestId?: string;
};

/**
 * Shared confirmation shell for irreversible money/access/ops actions (FH10).
 * Holds one client request id per open session; disables while submitting.
 */
export function DangerousActionDialog({
  open,
  title,
  consequence,
  confirmWord,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  pending,
  error,
  needsStepUp,
  children,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  onStepUpSuccess,
  clientRequestId: controlledId,
  onClientRequestId,
  testId = "dangerous-action-dialog",
  confirmTestId = "dangerous-action-confirm",
  confirmTextTestId = "dangerous-action-confirm-text",
  stepUpTestId = "dangerous-action-step-up",
}: DangerousActionDialogProps) {
  const titleId = useId();
  const [confirmText, setConfirmText] = useState("");
  const [localId, setLocalId] = useState(() => controlledId ?? newClientRequestId());
  const submittingRef = useRef(false);
  const onIdRef = useRef(onClientRequestId);
  onIdRef.current = onClientRequestId;
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;
  const onStepUpSuccessRef = useRef(onStepUpSuccess);
  onStepUpSuccessRef.current = onStepUpSuccess;
  const confirmTextRef = useRef(confirmText);
  confirmTextRef.current = confirmText;

  useEffect(() => {
    if (!open) {
      setConfirmText("");
      submittingRef.current = false;
      return;
    }
    if (controlledId) {
      setLocalId(controlledId);
      return;
    }
    const next = newClientRequestId();
    setLocalId(next);
    onIdRef.current?.(next);
  }, [open, controlledId]);

  useEffect(() => {
    // Allow another confirm after a validation/API error (tests + double-submit UX).
    submittingRef.current = false;
  }, [error, pending]);

  const clientRequestId = controlledId ?? localId;
  const wordOk = !confirmWord || confirmText === confirmWord;
  const canSubmit = !pending && !confirmDisabled && wordOk;

  async function handleConfirm() {
    if (pending || confirmDisabled || submittingRef.current) return;
    if (confirmWord && confirmTextRef.current !== confirmWord) return;
    submittingRef.current = true;
    try {
      await onConfirmRef.current(clientRequestId);
    } finally {
      submittingRef.current = false;
    }
  }

  if (!open) return null;

  const shell =
    tone === "warn"
      ? "rounded-md border border-amber-400 bg-amber-50 p-4"
      : "rounded-md border border-red-300 bg-red-50 p-4";
  const titleClass =
    tone === "warn"
      ? "m-0 font-display text-base font-semibold text-amber-950"
      : "m-0 font-display text-base font-semibold text-red-950";
  const bodyClass = tone === "warn" ? "mt-2 text-sm text-amber-900" : "mt-2 text-sm text-red-900";
  const confirmBtn =
    tone === "warn"
      ? "inline-flex cursor-pointer items-center rounded-md border-0 bg-amber-800 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
      : "inline-flex cursor-pointer items-center rounded-md border-0 bg-danger px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65";

  return (
    <div
      className={shell}
      data-testid={testId}
      data-client-request-id={clientRequestId}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <h3 id={titleId} className={titleClass}>
        {title}
      </h3>
      <p className={bodyClass}>{consequence}</p>

      <div className="mt-3 grid gap-3">
        {children}

        {confirmWord ? (
          <label className="grid gap-1.5 text-sm font-semibold">
            Type {confirmWord} to confirm
            <input
              className="rounded-md border border-border bg-white px-2.5 py-2 font-mono text-ink"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoComplete="off"
              data-testid={confirmTextTestId}
              disabled={pending}
            />
          </label>
        ) : null}

        {error ? (
          <p className="m-0 text-sm text-danger" role="alert" data-testid="dangerous-action-error">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={confirmBtn}
            disabled={!canSubmit}
            data-testid={confirmTestId}
            onClick={() => void handleConfirm()}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-semibold disabled:opacity-65"
            disabled={pending}
            onClick={onCancel}
            data-testid="dangerous-action-cancel"
          >
            {cancelLabel}
          </button>
        </div>
      </div>

      {needsStepUp ? (
        <div className="mt-4 rounded-md border border-border bg-surface p-4" data-testid={stepUpTestId}>
          <p className="mt-0 mb-3 text-sm font-semibold">Step-up required</p>
          <StepUpForm
            onSuccess={() => {
              void onStepUpSuccessRef.current(clientRequestId);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
