"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/client/api";
import { EntitlementBadge } from "@/components/billing/entitlement-badge";
import { CancelNowDialog } from "@/components/finance/cancel-now-dialog";
import { formatDisplayDate, formatExpMonthYear } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { FinanceCustomerView, FinanceRefundRequestRow } from "@/shared/types/finance";
import { legalNameOrPlaceholder } from "@/lib/legal-name";

function formatAddress(address: FinanceCustomerView["billingAddress"]): string {
  if (!address || typeof address !== "object") return "—";
  const parts = [
    address.line1,
    address.line2,
    [address.city, address.state, address.postalCode].filter(Boolean).join(", "),
    address.country,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "—";
}

function brandLabel(brand: string): string {
  if (!brand) return "Card";
  return brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
}

export function FinanceCustomerDetail({ customer }: { customer: FinanceCustomerView }) {
  const [refunds, setRefunds] = useState<FinanceRefundRequestRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiJson<{ requests: FinanceRefundRequestRow[] }>(
          "/api/finance/refund-requests",
          { method: "GET" },
        );
        if (!cancelled) {
          setRefunds(res.requests.filter((r) => r.accountId === customer.accountId));
        }
      } catch {
        if (!cancelled) setRefunds([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customer.accountId]);

  return (
    <div className="grid gap-6" data-testid="finance-customer-detail">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="m-0">
            <a className="text-sm font-semibold text-focus" href="/finance">
              ← Finance
            </a>
          </p>
          <h1 className="mt-2 mb-0 font-display text-2xl font-semibold">Customer</h1>
          <p className="mt-1 mb-0 text-muted">Finance view — amounts and address included.</p>
        </div>
        <EntitlementBadge entitlement={customer.entitlement} />
      </header>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Identity</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Name</dt>
            <dd className="m-0 font-semibold">{legalNameOrPlaceholder(customer.legalName)}</dd>
          </div>
          <div>
            <dt className="text-muted">Email</dt>
            <dd className="m-0 font-semibold">{customer.email}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-muted">Billing address</dt>
            <dd className="m-0 font-semibold" data-testid="finance-billing-address">
              {formatAddress(customer.billingAddress)}
            </dd>
          </div>
          <div>
            <dt className="text-muted">KYC</dt>
            <dd className="m-0 font-semibold">{customer.kycStatus}</dd>
          </div>
          <div>
            <dt className="text-muted">Card</dt>
            <dd className="m-0 font-semibold" data-testid="finance-card">
              {customer.card
                ? `${brandLabel(customer.card.brand)} •••• ${customer.card.last4}, expires ${formatExpMonthYear(customer.card.expMonth, customer.card.expYear)}`
                : "No card on file"}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Plan</dt>
            <dd className="m-0 font-semibold">{customer.subscription?.planName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted">Period ends</dt>
            <dd className="m-0 font-semibold">
              {formatDisplayDate(customer.subscription?.currentPeriodEnd)}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 mb-3 font-display text-lg font-semibold">Invoices</h2>
        {customer.invoices.length === 0 ? (
          <p className="m-0 text-muted">No invoices.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm" data-testid="finance-invoice-table">
              <thead>
                <tr className="border-b border-border text-muted">
                  <th className="py-2 pr-3 font-semibold">Date</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Due</th>
                  <th className="py-2 pr-3 font-semibold">Paid</th>
                  <th className="py-2 font-semibold">Invoice</th>
                </tr>
              </thead>
              <tbody>
                {customer.invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-b border-border">
                    <td className="py-2.5 pr-3">{formatDisplayDate(invoice.date)}</td>
                    <td className="py-2.5 pr-3 capitalize">{invoice.status}</td>
                    <td className="py-2.5 pr-3">
                      {formatCents(invoice.amountDueCents, invoice.currency)}
                    </td>
                    <td className="py-2.5 pr-3">
                      {formatCents(invoice.amountPaidCents, invoice.currency)}
                    </td>
                    <td className="py-2.5">
                      {invoice.hostedInvoiceUrl ? (
                        <a
                          href={invoice.hostedInvoiceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-focus"
                        >
                          View invoice
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 mb-3 font-display text-lg font-semibold">Refund history</h2>
        {refunds === null ? (
          <p className="m-0 text-muted">Loading…</p>
        ) : refunds.length === 0 ? (
          <p className="m-0 text-muted" data-testid="finance-refunds-empty">
            No refund requests in the current queue for this account.
          </p>
        ) : (
          <table className="w-full border-collapse text-left text-sm" data-testid="finance-refunds-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="py-2 pr-3 font-semibold">Created</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 pr-3 font-semibold">Amount</th>
                <th className="py-2 font-semibold">Reason</th>
              </tr>
            </thead>
            <tbody>
              {refunds.map((r) => (
                <tr key={r.id} className="border-b border-border">
                  <td className="py-2.5 pr-3">{formatDisplayDate(r.createdAt)}</td>
                  <td className="py-2.5 pr-3">{r.status}</td>
                  <td className="py-2.5 pr-3">{formatCents(r.amountCents, "usd")}</td>
                  <td className="py-2.5">{r.reasonCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="grid gap-3 rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Dangerous actions</h2>
        <CancelNowDialog accountId={customer.accountId} />
      </section>
    </div>
  );
}
