"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { CancelSubscriptionDialog } from "@/components/billing/cancel-subscription-dialog";
import { CardDisplay } from "@/components/billing/card-display";
import { EntitlementBadge } from "@/components/billing/entitlement-badge";
import { EntitlementBanner } from "@/components/billing/entitlement-banner";
import { InvoiceTable } from "@/components/billing/invoice-table";
import { formatDisplayDate } from "@/lib/format-date";
import type { CustomerBillingView, CustomerInvoiceRow } from "@/shared/types/billing";

type BillingOverviewProps = {
  initialBilling: CustomerBillingView;
  initialInvoices: CustomerInvoiceRow[];
};

export function BillingOverview({ initialBilling, initialInvoices }: BillingOverviewProps) {
  const [billing, setBilling] = useState(initialBilling);
  const [invoices] = useState(initialInvoices);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);

  async function refreshBilling() {
    try {
      const next = await apiJson<CustomerBillingView>("/api/billing/subscription", {
        method: "GET",
      });
      setBilling(next);
      setRefreshNote("Billing status updated.");
    } catch (err) {
      setRefreshNote(
        err instanceof ApiRequestError ? err.message : "Could not refresh billing status.",
      );
    }
  }

  const canCancel =
    billing.entitlement === "ACTIVE" ||
    billing.entitlement === "GRACE" ||
    billing.entitlement === "PENDING_ACTIVATION";

  return (
    <div className="grid gap-6" data-testid="billing-overview">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 font-display text-2xl font-semibold">Billing</h1>
          <p className="mt-1 mb-0 text-muted">Your plan, payment method, and invoices.</p>
        </div>
        <EntitlementBadge entitlement={billing.entitlement} />
      </header>

      <EntitlementBanner
        entitlement={billing.entitlement}
        graceUntil={billing.graceUntil}
        periodEnd={billing.subscription?.currentPeriodEnd ?? null}
        paymentFailure={billing.paymentFailure}
        onReactivated={() => void refreshBilling()}
      />

      {refreshNote ? (
        <p className="m-0 text-sm text-muted" data-testid="billing-refresh-note">
          {refreshNote}
        </p>
      ) : null}

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Plan</h2>
        {billing.subscription ? (
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Plan</dt>
              <dd className="m-0 font-semibold">{billing.subscription.planName}</dd>
            </div>
            <div>
              <dt className="text-muted">Current period ends</dt>
              <dd className="m-0 font-semibold">
                {formatDisplayDate(billing.subscription.currentPeriodEnd)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 mb-0 text-muted">No subscription on file.</p>
        )}
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 font-display text-lg font-semibold">Payment method</h2>
        <div className="mt-3">
          <CardDisplay card={billing.card} />
        </div>
        {billing.paymentFailure &&
        billing.entitlement !== "GRACE" &&
        billing.entitlement !== "SUSPENDED" ? (
          <p className="mt-2 mb-0 text-sm text-danger" data-testid="payment-failure">
            {billing.paymentFailure}
          </p>
        ) : null}
      </section>

      <section className="rounded-md border border-border bg-surface px-5 py-4">
        <h2 className="m-0 mb-3 font-display text-lg font-semibold">Invoices</h2>
        <InvoiceTable invoices={invoices} />
      </section>

      {canCancel ? (
        <section className="rounded-md border border-border bg-surface px-5 py-4">
          <h2 className="m-0 mb-3 font-display text-lg font-semibold">Cancel</h2>
          <CancelSubscriptionDialog
            periodEnd={billing.subscription?.currentPeriodEnd ?? null}
            onCancelled={() => void refreshBilling()}
          />
        </section>
      ) : null}
    </div>
  );
}
