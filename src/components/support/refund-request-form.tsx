"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { formatDisplayDate } from "@/lib/format-date";
import { parseDollarsToCents } from "@/lib/money";
import { REFUND_REASONS } from "@/shared/schemas/refunds";
import type { SupportInvoiceStatusRow } from "@/shared/types/support";

export { parseDollarsToCents } from "@/lib/money";

type RefundReason = (typeof REFUND_REASONS)[number];

function reasonLabel(code: RefundReason): string {
  switch (code) {
    case "duplicate":
      return "Duplicate charge";
    case "fraudulent":
      return "Fraudulent";
    case "requested_by_customer":
      return "Requested by customer";
    case "service_issue":
      return "Service issue";
  }
}

type RefundRequestFormProps = {
  accountId: string;
  invoices: SupportInvoiceStatusRow[];
};

/**
 * Creates a pending refund REQUEST only — never an approval (FH5-T3).
 */
export function RefundRequestForm({ accountId, invoices }: RefundRequestFormProps) {
  const [open, setOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? "");
  const [amountInput, setAmountInput] = useState("");
  const [reasonCode, setReasonCode] = useState<RefundReason>("requested_by_customer");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending || success) return;

    const amountCents = parseDollarsToCents(amountInput);
    if (!invoiceId) {
      setError("Select an invoice.");
      return;
    }
    if (amountCents === null || amountCents <= 0) {
      setError("Enter a valid amount (for example 49.00).");
      return;
    }

    setError(null);
    setPending(true);
    try {
      await apiJson<{ id: string; status: string }>(
        `/api/support/customers/${accountId}/refund-requests`,
        {
          method: "POST",
          json: { invoiceId, amountCents, reasonCode },
          headers: { "Idempotency-Key": crypto.randomUUID() },
        },
      );
      setSuccess(true);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not submit refund request.");
      setPending(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-semibold"
        data-testid="refund-request-open"
        onClick={() => setOpen(true)}
        disabled={invoices.length === 0}
      >
        Request refund
      </button>
    );
  }

  return (
    <div
      className="rounded-md border border-amber-300 bg-amber-50 p-4"
      data-testid="refund-request-form"
      role="region"
      aria-labelledby="refund-request-title"
    >
      <p className="m-0 text-xs font-bold tracking-wide text-amber-900 uppercase">
        Refund request — not an approval
      </p>
      <h3 id="refund-request-title" className="mt-1 mb-0 font-display text-base font-semibold">
        Request a refund
      </h3>
      <p className="mt-1 text-sm text-muted">
        This submits a request for Finance to review. Support cannot approve or execute refunds.
      </p>

      {success ? (
        <p className="mt-3 text-sm font-semibold text-accent" data-testid="refund-request-success">
          Sent to Finance for approval
        </p>
      ) : (
        <form className="mt-3 grid gap-3" onSubmit={onSubmit}>
          <label className="grid gap-1.5 text-sm font-semibold">
            Invoice
            <select
              className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
              name="invoiceId"
              value={invoiceId}
              onChange={(e) => setInvoiceId(e.target.value)}
              data-testid="refund-invoice"
            >
              {invoices.map((invoice) => (
                <option key={invoice.id} value={invoice.id}>
                  {formatDisplayDate(invoice.date)} · {invoice.status}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm font-semibold">
            Amount (USD)
            <input
              className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              data-testid="refund-amount"
            />
          </label>

          <label className="grid gap-1.5 text-sm font-semibold">
            Reason
            <select
              className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
              name="reasonCode"
              value={reasonCode}
              onChange={(e) => {
                const next = e.target.value;
                if ((REFUND_REASONS as readonly string[]).includes(next)) {
                  setReasonCode(next as RefundReason);
                }
              }}
              data-testid="refund-reason"
            >
              {REFUND_REASONS.map((code) => (
                <option key={code} value={code}>
                  {reasonLabel(code)}
                </option>
              ))}
            </select>
          </label>

          {error ? (
            <p className="m-0 text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center rounded-md border-0 bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
              data-testid="refund-request-submit"
              disabled={pending}
            >
              {pending ? "Sending…" : "Submit request"}
            </button>
            <button
              type="button"
              className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-4 py-2.5 text-sm font-semibold"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
