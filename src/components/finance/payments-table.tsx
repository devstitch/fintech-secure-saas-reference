"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { formatDisplayDate } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { FinancePaymentRow } from "@/shared/types/finance";

const STATUSES = ["draft", "open", "paid", "uncollectible", "void"] as const;

type PaymentsTableProps = {
  payments: FinancePaymentRow[];
  initialStatus?: string;
  initialFrom?: string;
  initialTo?: string;
  initialPage: number;
  pageSize: number;
};

function toDateInput(iso?: string): string {
  return iso ? iso.slice(0, 10) : "";
}

function dayStartIso(date: string): string | undefined {
  if (!date) return undefined;
  return `${date}T00:00:00.000Z`;
}

function dayEndIso(date: string): string | undefined {
  if (!date) return undefined;
  return `${date}T23:59:59.999Z`;
}

export function PaymentsTable({
  payments,
  initialStatus = "",
  initialFrom = "",
  initialTo = "",
  initialPage,
  pageSize,
}: PaymentsTableProps) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [from, setFrom] = useState(toDateInput(initialFrom));
  const [to, setTo] = useState(toDateInput(initialTo));
  const [planFilter, setPlanFilter] = useState("");

  function pushFilters(page: number) {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    const fromIso = dayStartIso(from);
    const toIso = dayEndIso(to);
    if (fromIso) params.set("from", fromIso);
    if (toIso) params.set("to", toIso);
    params.set("page", String(page));
    params.set("size", String(pageSize));
    router.push(`/finance?${params.toString()}`);
  }

  function onFilterSubmit(event: FormEvent) {
    event.preventDefault();
    pushFilters(1);
  }

  // Client-only plan text filter — payments API has no plan field yet (docs/fintech/14).
  const planQuery = planFilter.trim().toLowerCase();
  const visible = !planQuery
    ? payments
    : payments.filter(
        (p) =>
          p.stripeInvoiceId.toLowerCase().includes(planQuery) ||
          p.invoiceId.toLowerCase().includes(planQuery) ||
          p.status.toLowerCase().includes(planQuery),
      );

  return (
    <section className="grid gap-3" data-testid="payments-table-section">
      <h2 className="m-0 font-display text-lg font-semibold">Payments</h2>

      <form
        className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface px-4 py-3"
        onSubmit={onFilterSubmit}
        data-testid="payments-filters"
      >
        <label className="grid gap-1 text-xs font-semibold">
          Status
          <select
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            data-testid="filter-status"
          >
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          From
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            data-testid="filter-from"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          To
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            data-testid="filter-to"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          Plan / local filter
          <input
            type="text"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            placeholder="Filter this page"
            data-testid="filter-plan"
          />
        </label>
        <button
          type="submit"
          className="inline-flex cursor-pointer items-center rounded-md border-0 bg-accent px-3 py-2 text-sm font-semibold text-white"
        >
          Apply
        </button>
      </form>

      {visible.length === 0 ? (
        <p className="m-0 text-muted" data-testid="payments-empty">
          No payments match these filters.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-collapse text-left text-sm" data-testid="payments-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Amount due</th>
                <th className="px-3 py-2 font-semibold">Amount paid</th>
                <th className="px-3 py-2 font-semibold">Account</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.invoiceId} className="border-b border-border">
                  <td className="px-3 py-2.5">{formatDisplayDate(row.date)}</td>
                  <td className="px-3 py-2.5 capitalize">{row.status}</td>
                  <td className="px-3 py-2.5">{formatCents(row.amountDueCents, row.currency)}</td>
                  <td className="px-3 py-2.5">{formatCents(row.amountPaidCents, row.currency)}</td>
                  <td className="px-3 py-2.5">
                    <a
                      className="font-semibold text-focus"
                      href={`/finance/customers/${row.accountId}`}
                    >
                      View
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={initialPage <= 1}
          data-testid="payments-prev"
          onClick={() => pushFilters(Math.max(1, initialPage - 1))}
        >
          Previous
        </button>
        <span className="self-center text-sm text-muted" data-testid="payments-page">
          Page {initialPage}
        </span>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={payments.length < pageSize}
          data-testid="payments-next"
          onClick={() => pushFilters(initialPage + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
