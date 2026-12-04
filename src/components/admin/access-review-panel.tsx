"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";

const CHECKLIST = [
  "Staff list matches expected headcount",
  "Roles match least-privilege assignments",
  "Inactive users are deactivated",
  "MFA is enabled for all staff",
  "Reviewer sign-off recorded offline",
] as const;

export function AccessReviewPanel() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [exportJson, setExportJson] = useState<string | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);

  async function runExport(requestId: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const data = await apiJson<unknown>("/api/admin/evidence/access-review", {
        method: "POST",
        headers: dangerousActionHeaders(requestId),
      });
      setExportJson(JSON.stringify(data, null, 2));
      setNeedsStepUp(false);
      setConfirmOpen(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Export failed.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5" data-testid="access-review-panel">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Access review</h1>
        <p className="mt-1 mb-0 text-muted">
          Export users, roles, and MFA status. No financial details are included.
        </p>
      </header>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Reviewer checklist</h2>
        <ul className="mt-3 grid list-none gap-2 p-0">
          {CHECKLIST.map((item) => (
            <li key={item}>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked.has(item)}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setChecked((prev) => {
                      const next = new Set(prev);
                      if (on) next.add(item);
                      else next.delete(item);
                      return next;
                    });
                  }}
                />
                <span>{item}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border-0 bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-65"
          disabled={pending}
          data-testid="access-review-export"
          onClick={() => {
            setError(null);
            setConfirmOpen(true);
          }}
        >
          Generate export
        </button>
      </div>

      {confirmOpen ? (
        <DangerousActionDialog
          open
          title="Generate access-review export?"
          consequence="This exports staff roster evidence (users, roles, MFA). No financial details are included."
          confirmLabel={pending ? "Exporting…" : "Confirm export"}
          tone="warn"
          pending={pending}
          error={error}
          needsStepUp={needsStepUp}
          clientRequestId={clientRequestId}
          onClientRequestId={setClientRequestId}
          onConfirm={(id) => void runExport(id)}
          onCancel={() => {
            setConfirmOpen(false);
            setNeedsStepUp(false);
            setError(null);
          }}
          onStepUpSuccess={(id) => {
            setNeedsStepUp(false);
            setError(null);
            void runExport(id);
          }}
          testId="dangerous-action-dialog"
          confirmTestId="access-review-confirm"
          stepUpTestId="access-review-step-up"
        />
      ) : error ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {exportJson ? (
        <pre
          className="overflow-x-auto rounded-md border border-border bg-bg p-4 text-xs"
          data-testid="access-review-result"
        >
          {exportJson}
        </pre>
      ) : null}
    </div>
  );
}
