"use client";

import { useState, type ReactNode } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { CancelSubscriptionDialog } from "@/components/billing/cancel-subscription-dialog";
import { CardDisplay } from "@/components/billing/card-display";
import { EntitlementBadge } from "@/components/billing/entitlement-badge";
import { EntitlementBanner } from "@/components/billing/entitlement-banner";
import { InvoiceTable } from "@/components/billing/invoice-table";
import { PortalButton } from "@/components/billing/portal-button";
import {
  IconArrowForward,
  IconCalendar,
  IconCreditCard,
  IconReceipt,
  IconShieldLock,
} from "@/components/landing/icons";
import { formatDisplayDate } from "@/lib/format-date";
import { cn } from "@/lib/cn";
import type { CustomerBillingView, CustomerInvoiceRow } from "@/shared/types/billing";

type BillingOverviewProps = {
  initialBilling: CustomerBillingView;
  initialInvoices: CustomerInvoiceRow[];
};

function heroCopy(entitlement: string): { title: string; body: string } {
  switch (entitlement) {
    case "ACTIVE":
      return {
        title: "Your billing dashboard",
        body: "Plan status, payment method, and invoices — access always comes from server state, never from a browser redirect.",
      };
    case "GRACE":
      return {
        title: "Action needed on payment",
        body: "Update your card in Stripe’s portal before grace ends to keep access.",
      };
    case "SUSPENDED":
      return {
        title: "Subscription suspended",
        body: "Payment could not be collected. Update your payment method to restore access.",
      };
    case "CANCELS_AT_PERIOD_END":
      return {
        title: "Cancellation scheduled",
        body: "You keep access until the current period ends. Reactivate anytime before then.",
      };
    case "PENDING_ACTIVATION":
      return {
        title: "Activating your plan",
        body: "We’re waiting on a confirmed payment event. Paid features unlock when the server says so.",
      };
    case "CANCELLED":
      return {
        title: "Subscription ended",
        body: "Choose a plan when you’re ready to subscribe again.",
      };
    default:
      return {
        title: "Set up billing",
        body: "Pick a plan to start. Checkout and card entry happen only on Stripe-hosted pages.",
      };
  }
}

function Panel({
  title,
  icon,
  children,
  className,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-xl border border-landing-outline-variant bg-landing-surface-lowest p-5 shadow-[0_1px_0_rgba(17,24,39,0.04)]",
        className,
      )}
    >
      <div className="mb-3 flex items-center gap-2 text-landing-muted">
        {icon}
        <h2 className="m-0 font-landing text-sm font-semibold tracking-wide text-landing-ink uppercase">
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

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

  const showPortal =
    billing.entitlement === "ACTIVE" ||
    billing.entitlement === "GRACE" ||
    billing.entitlement === "SUSPENDED" ||
    billing.entitlement === "CANCELS_AT_PERIOD_END" ||
    Boolean(billing.card);

  const showPricingCta =
    billing.entitlement === "NONE" || billing.entitlement === "CANCELLED";

  const copy = heroCopy(billing.entitlement);
  const planName = billing.subscription?.planName ?? "No plan";
  const periodEnd = billing.subscription?.currentPeriodEnd ?? null;

  return (
    <div
      className="min-h-full bg-landing-bg font-sans text-landing-ink antialiased"
      data-testid="billing-overview"
    >
      <div className="border-b border-landing-outline-variant bg-[radial-gradient(120%_80%_at_0%_0%,rgba(159,18,57,0.07),transparent_55%),radial-gradient(90%_70%_at_100%_0%,rgba(15,118,110,0.08),transparent_50%)] py-[clamp(2rem,5vw,3rem)]">
        <div className="mx-auto grid w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(16rem,0.8fr)] lg:items-end">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <EntitlementBadge entitlement={billing.entitlement} />
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-landing-muted uppercase">
                <IconShieldLock size={14} />
                Stripe test mode
              </span>
            </div>

            <h1 className="m-0 max-w-xl font-landing text-3xl leading-tight font-bold text-landing-ink sm:text-4xl">
              {copy.title}
            </h1>
            <p className="mt-4 mb-0 max-w-xl text-base text-landing-muted">{copy.body}</p>

            {refreshNote ? (
              <p className="mt-3 mb-0 text-sm text-landing-muted" data-testid="billing-refresh-note">
                {refreshNote}
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3">
              {showPricingCta ? (
                <a
                  href="/pricing"
                  className="inline-flex items-center gap-2 rounded-md border-0 bg-landing-primary px-4 py-3 text-sm font-semibold text-landing-on-primary no-underline hover:opacity-95"
                >
                  <IconArrowForward size={16} />
                  View plans
                </a>
              ) : null}
              {showPortal && !showPricingCta ? (
                <PortalButton label="Manage payment method" />
              ) : null}
              {billing.entitlement === "ACTIVE" ? (
                <a
                  href="/kyc"
                  className="inline-flex items-center gap-2 rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-4 py-3 text-sm font-semibold text-landing-ink no-underline hover:bg-landing-surface-low"
                >
                  Identity verification
                </a>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-landing-outline-variant bg-landing-surface-lowest/90 p-5 backdrop-blur-sm">
            <p className="m-0 text-xs font-semibold tracking-wide text-landing-muted uppercase">
              Current plan
            </p>
            <p className="mt-2 mb-0 font-landing text-2xl font-bold text-landing-ink">{planName}</p>
            <p className="mt-2 mb-0 text-sm text-landing-muted">
              {periodEnd
                ? `Current period ends ${formatDisplayDate(periodEnd)}`
                : "No renewal date on file"}
            </p>
            {billing.subscription?.cancelAtPeriodEnd ? (
              <p className="mt-3 mb-0 text-sm font-semibold text-landing-on-warning">
                Cancels at period end
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mx-auto w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] py-[clamp(1.5rem,4vw,2.5rem)]">
        <div className="mb-6">
          <EntitlementBanner
            entitlement={billing.entitlement}
            graceUntil={billing.graceUntil}
            periodEnd={billing.subscription?.currentPeriodEnd ?? null}
            paymentFailure={billing.paymentFailure}
            onReactivated={() => void refreshBilling()}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Panel title="Plan" icon={<IconCalendar size={16} />}>
            {billing.subscription ? (
              <dl className="m-0 grid gap-3 text-sm">
                <div>
                  <dt className="text-landing-muted">Name</dt>
                  <dd className="m-0 text-base font-semibold text-landing-ink">
                    {billing.subscription.planName}
                  </dd>
                </div>
                <div>
                  <dt className="text-landing-muted">Status</dt>
                  <dd className="m-0 font-semibold capitalize text-landing-ink">
                    {billing.subscription.status.replaceAll("_", " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-landing-muted">Period ends</dt>
                  <dd className="m-0 font-semibold text-landing-ink">
                    {formatDisplayDate(billing.subscription.currentPeriodEnd)}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="m-0 text-sm text-landing-muted">No subscription on file.</p>
            )}
          </Panel>

          <Panel title="Payment method" icon={<IconCreditCard size={16} />}>
            <div className="text-base">
              <CardDisplay card={billing.card} />
            </div>
            {billing.paymentFailure &&
            billing.entitlement !== "GRACE" &&
            billing.entitlement !== "SUSPENDED" ? (
              <p className="mt-3 mb-0 text-sm text-danger" data-testid="payment-failure">
                {billing.paymentFailure}
              </p>
            ) : null}
            {showPortal ? (
              <div className="mt-4">
                <PortalButton label="Update in Stripe" />
              </div>
            ) : null}
          </Panel>

          <Panel title="Invoices" icon={<IconReceipt size={16} />}>
            <p className="m-0 text-3xl font-bold tracking-tight text-landing-ink">
              {invoices.length}
            </p>
            <p className="mt-1 mb-0 text-sm text-landing-muted">
              {invoices.length === 1 ? "invoice on file" : "invoices on file"}
            </p>
            <p className="mt-4 mb-0 text-sm text-landing-muted">
              Hosted invoice links open on Stripe. We never show card numbers here.
            </p>
          </Panel>
        </div>

        <section className="mt-6 rounded-xl border border-landing-outline-variant bg-landing-surface-lowest p-5 shadow-[0_1px_0_rgba(17,24,39,0.04)]">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="m-0 font-landing text-xl font-bold text-landing-ink">Invoice history</h2>
              <p className="mt-1 mb-0 text-sm text-landing-muted">
                Amounts and status from our server records.
              </p>
            </div>
          </div>
          <InvoiceTable invoices={invoices} />
        </section>

        {canCancel ? (
          <section className="mt-6 rounded-xl border border-landing-outline-variant bg-landing-surface-low p-5">
            <h2 className="m-0 font-landing text-lg font-bold text-landing-ink">Cancel subscription</h2>
            <p className="mt-2 mb-4 max-w-2xl text-sm text-landing-muted">
              Cancels at period end after confirmation. Access stays until{" "}
              {formatDisplayDate(billing.subscription?.currentPeriodEnd)}. Requires step-up when
              prompted.
            </p>
            <CancelSubscriptionDialog
              periodEnd={billing.subscription?.currentPeriodEnd ?? null}
              onCancelled={() => void refreshBilling()}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
