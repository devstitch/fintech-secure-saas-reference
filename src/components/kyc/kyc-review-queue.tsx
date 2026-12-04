"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { formatDisplayDate } from "@/lib/format-date";
import { KYC_DECISION_REASONS } from "@/shared/schemas/kyc";
import { legalNameOrPlaceholder } from "@/lib/legal-name";

type ReviewRow = {
  id: string;
  accountId: string;
  legalName: string;
  reasonCodes: string[];
  createdAt: string;
};

type Decision = "APPROVED" | "FAILED";
type Reason = (typeof KYC_DECISION_REASONS)[number];

function reasonLabel(code: Reason): string {
  switch (code) {
    case "identity_confirmed":
      return "Identity confirmed";
    case "documents_insufficient":
      return "Documents insufficient";
    case "sanctions_cleared":
      return "Sanctions cleared";
    case "sanctions_confirmed":
      return "Sanctions confirmed";
    case "other":
      return "Other";
  }
}

export function KycReviewQueue({ initialReviews }: { initialReviews: ReviewRow[] }) {
  const [reviews, setReviews] = useState(initialReviews);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision>("APPROVED");
  const [reasonCode, setReasonCode] = useState<Reason | "">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!activeId || pending) return;
    if (!reasonCode) {
      setError("A reason is required.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await apiJson<{ id: string; status: string }>(
        `/api/admin/kyc/reviews/${activeId}/decision`,
        { method: "POST", json: { decision, reasonCode } },
      );
      setReviews((prev) => prev.filter((r) => r.id !== res.id));
      setActiveId(null);
      setReasonCode("");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Decision failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5" data-testid="kyc-review-queue">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">KYC reviews</h1>
        <p className="mt-1 mb-0 text-muted">Manual review queue. Decision requires a reason code.</p>
      </header>

      {reviews.length === 0 ? (
        <p className="m-0 text-muted">No reviews waiting.</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0">
          {reviews.map((row) => (
            <li
              key={row.id}
              className="rounded-md border border-border bg-surface px-4 py-3"
              data-testid="kyc-review-row"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="m-0 font-semibold">{legalNameOrPlaceholder(row.legalName)}</p>
                <p className="m-0 text-sm text-muted">{formatDisplayDate(row.createdAt)}</p>
              </div>
              <p className="mt-1 mb-0 text-sm text-muted">
                Reason codes: {row.reasonCodes.length ? row.reasonCodes.join(", ") : "—"}
              </p>
              {activeId === row.id ? (
                <form className="mt-3 grid gap-3" onSubmit={onSubmit} data-testid="kyc-decision-form">
                  <label className="grid gap-1.5 text-sm font-semibold">
                    Decision
                    <select
                      className="rounded-md border border-border bg-white px-2.5 py-2"
                      value={decision}
                      onChange={(e) => setDecision(e.target.value as Decision)}
                      data-testid="kyc-decision"
                    >
                      <option value="APPROVED">Approve</option>
                      <option value="FAILED">Fail</option>
                    </select>
                  </label>
                  <label className="grid gap-1.5 text-sm font-semibold">
                    Reason (required)
                    <select
                      className="rounded-md border border-border bg-white px-2.5 py-2"
                      value={reasonCode}
                      onChange={(e) => {
                        const next = e.target.value;
                        if ((KYC_DECISION_REASONS as readonly string[]).includes(next)) {
                          setReasonCode(next as Reason);
                        } else {
                          setReasonCode("");
                        }
                      }}
                      data-testid="kyc-reason"
                    >
                      <option value="">Select a reason</option>
                      {KYC_DECISION_REASONS.map((code) => (
                        <option key={code} value={code}>
                          {reasonLabel(code)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {error ? (
                    <p className="m-0 text-sm text-danger" role="alert" data-testid="kyc-decision-error">
                      {error}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      className="rounded-md border-0 bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-65"
                      disabled={pending}
                      data-testid="kyc-decision-submit"
                    >
                      {pending ? "Saving…" : "Submit decision"}
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-semibold"
                      onClick={() => {
                        setActiveId(null);
                        setError(null);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="mt-3 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-semibold"
                  data-testid={`kyc-decide-open-${row.id}`}
                  onClick={() => {
                    setActiveId(row.id);
                    setError(null);
                    setReasonCode("");
                  }}
                >
                  Decide
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
