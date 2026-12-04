"use client";

import { EntitlementBadge } from "@/components/billing/entitlement-badge";
import { RefundRequestForm } from "@/components/support/refund-request-form";
import { SupportCancelDialog } from "@/components/support/support-cancel-dialog";
import { TroubleshootingPanel } from "@/components/support/troubleshooting-panel";
import { formatDisplayDate } from "@/lib/format-date";
import type { SupportCustomerView } from "@/shared/types/support";
import { legalNameOrPlaceholder } from "@/lib/legal-name";

function brandLabel(brand: string): string {
  if (!brand) return "Card";
  return brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
}

/**
 * Support customer view — identity, plan, entitlement, payment status, brand+last4, KYC.
 * Deliberately omits billing address, invoice amounts, and invoice URLs (FT-18 / FH5-T1).
 */
export function SupportCustomerDetail({ customer }: { customer: SupportCustomerView }) {
  return (
    <div className="grid gap-6" data-testid="support-customer-detail">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="m-0">
            <a className="text-sm font-semibold text-focus" href="/support">
              ← Customer lookup
            </a>
          </p>
          <h1 className="mt-2 mb-0 font-display text-2xl font-semibold">Customer</h1>
          <p className="mt-1 mb-0 text-muted">Support view — limited billing fields.</p>
        </div>
        <EntitlementBadge entitlement={customer.entitlement} />
      </header>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Identity</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Name</dt>
            <dd className="m-0 font-semibold" data-testid="support-legal-name">
              {legalNameOrPlaceholder(customer.legalName)}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Email</dt>
            <dd className="m-0 font-semibold" data-testid="support-email">
              {customer.email}
            </dd>
          </div>
          <div>
            <dt className="text-muted">KYC</dt>
            <dd className="m-0 font-semibold" data-testid="support-kyc">
              {customer.kycStatus}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Plan & payment</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Plan</dt>
            <dd className="m-0 font-semibold">
              {customer.subscription?.planName ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Period ends</dt>
            <dd className="m-0 font-semibold">
              {formatDisplayDate(customer.subscription?.currentPeriodEnd)}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Payment status</dt>
            <dd className="m-0 font-semibold" data-testid="support-payment-status">
              {customer.paymentStatus?.status ?? "—"}
              {customer.paymentStatus?.failureReason
                ? ` — ${customer.paymentStatus.failureReason}`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Card</dt>
            <dd className="m-0 font-semibold" data-testid="support-card">
              {customer.card
                ? `${brandLabel(customer.card.brand)} •••• ${customer.card.last4}`
                : "No card on file"}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 mb-3 font-display text-lg font-semibold">Invoices</h2>
        {customer.invoices.length === 0 ? (
          <p className="m-0 text-muted">No invoices.</p>
        ) : (
          <table className="w-full border-collapse text-left text-sm" data-testid="support-invoice-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {customer.invoices.map((invoice) => (
                <tr key={invoice.id} className="border-b border-border">
                  <td className="py-2.5 pr-3">{formatDisplayDate(invoice.date)}</td>
                  <td className="py-2.5 capitalize">{invoice.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <TroubleshootingPanel customer={customer} />

      <section className="grid gap-3 rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Actions</h2>
        <SupportCancelDialog
          accountId={customer.accountId}
          periodEnd={customer.subscription?.currentPeriodEnd ?? null}
        />
        <RefundRequestForm accountId={customer.accountId} invoices={customer.invoices} />
      </section>
    </div>
  );
}
