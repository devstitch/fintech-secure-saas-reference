"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { ManualOverrideBadge } from "@/components/admin/manual-override-badge";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { legalNameOrPlaceholder } from "@/lib/legal-name";
type EntitlementOverrideFormProps = {
  /** Pass only AdminAccountPage fields — never finance DTOs (FH11). */
  accountId: string;
  legalName: string;
  email: string;
  entitlement: string;
  kycStatus: string;
  overrideState: string | null;
  overrideExpiresAt: string | null;
};

export function EntitlementOverrideForm({
  accountId,
  legalName,
  email,
  entitlement,
  kycStatus,
  overrideState: initialOverrideState,
  overrideExpiresAt: initialOverrideExpiresAt,
}: EntitlementOverrideFormProps) {
  const [state, setState] = useState<"ACTIVE" | "SUSPENDED">("ACTIVE");
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [overrideState, setOverrideState] = useState(initialOverrideState);
  const [overrideExpiresAt, setOverrideExpiresAt] = useState(initialOverrideExpiresAt);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);

  function validate(): boolean {
    if (reason.trim().length < 20) {
      setError("Reason must be at least 20 characters.");
      return false;
    }
    if (!expiresAt) {
      setError("Choose an expiry date/time.");
      return false;
    }
    return true;
  }

  async function submit(requestId: string, opts?: { stepUpConfirmed?: boolean }) {
    if (pending) return;
    if (!validate()) return;

    if (!opts?.stepUpConfirmed) {
      setNeedsStepUp(true);
      setError("Confirm your identity to continue.");
      return;
    }

    const iso = new Date(expiresAt).toISOString();
    setPending(true);
    setError(null);
    try {
      const res = await apiJson<{
        overrideState: string;
        overrideExpiresAt: string;
      }>(`/api/admin/accounts/${accountId}/entitlement-override`, {
        method: "POST",
        json: { state, reason: reason.trim(), expiresAt: iso },
        headers: dangerousActionHeaders(requestId),
      });
      setOverrideState(res.overrideState);
      setOverrideExpiresAt(res.overrideExpiresAt);
      setNeedsStepUp(false);
      setConfirmOpen(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Override failed.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5" data-testid="admin-account-page">
      <header className="grid gap-2">
        <p className="m-0">
          <a className="text-sm font-semibold text-focus" href="/admin">
            ← Admin
          </a>
        </p>
        <h1 className="m-0 font-display text-2xl font-semibold">Account</h1>
        <ManualOverrideBadge state={overrideState} expiresAt={overrideExpiresAt} />
      </header>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Identity</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Name</dt>
            <dd className="m-0 font-semibold">{legalNameOrPlaceholder(legalName)}</dd>
          </div>
          <div>
            <dt className="text-muted">Email</dt>
            <dd className="m-0 font-semibold">{email}</dd>
          </div>
          <div>
            <dt className="text-muted">Entitlement</dt>
            <dd className="m-0 font-semibold">{entitlement}</dd>
          </div>
          <div>
            <dt className="text-muted">KYC</dt>
            <dd className="m-0 font-semibold">{kycStatus}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-md border border-red-300 bg-red-50 px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold text-red-950">
          Manual entitlement override
        </h2>
        <p className="mt-1 text-sm text-red-900">
          Time-boxed (≤ 30 days). Step-up required. No financial details on this screen.
        </p>

        <div className="mt-3 grid gap-3">
          <label className="grid gap-1.5 text-sm font-semibold">
            State
            <select
              className="rounded-md border border-border bg-white px-2.5 py-2"
              value={state}
              onChange={(e) => setState(e.target.value as "ACTIVE" | "SUSPENDED")}
              data-testid="override-state"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Reason (≥ 20 characters)
            <textarea
              className="min-h-24 rounded-md border border-border bg-white px-2.5 py-2"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              data-testid="override-reason"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold">
            Expires at
            <input
              type="datetime-local"
              className="rounded-md border border-border bg-white px-2.5 py-2"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              data-testid="override-expires"
            />
          </label>
          {error && !confirmOpen ? (
            <p className="m-0 text-sm text-danger" role="alert" data-testid="override-error">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            className="inline-flex w-fit cursor-pointer items-center rounded-md border-0 bg-danger px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-65"
            disabled={pending}
            data-testid="override-submit"
            onClick={() => {
              setError(null);
              if (!validate()) return;
              setConfirmOpen(true);
              setNeedsStepUp(false);
            }}
          >
            Apply override
          </button>
        </div>

        {confirmOpen ? (
          <div className="mt-4">
            <DangerousActionDialog
              open
              title="Apply entitlement override?"
              consequence="This changes access immediately until the expiry you set. Type OVERRIDE and confirm your identity."
              confirmWord="OVERRIDE"
              confirmLabel={pending ? "Saving…" : "Confirm override"}
              tone="danger"
              pending={pending}
              error={error}
              needsStepUp={needsStepUp}
              clientRequestId={clientRequestId}
              onClientRequestId={setClientRequestId}
              onConfirm={(id) => void submit(id)}
              onCancel={() => {
                setConfirmOpen(false);
                setNeedsStepUp(false);
                setError(null);
              }}
              onStepUpSuccess={(id) => {
                setNeedsStepUp(false);
                setError(null);
                void submit(id, { stepUpConfirmed: true });
              }}
              testId="dangerous-action-dialog"
              confirmTestId="override-confirm"
              confirmTextTestId="override-confirm-text"
              stepUpTestId="override-step-up"
            />
            {error ? (
              <span className="sr-only" data-testid="override-error">
                {error}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
