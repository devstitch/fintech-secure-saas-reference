import type { Metadata } from "next";
import { BillingOverview } from "@/components/billing/billing-overview";
import { getBillingPageData } from "@/server/queries/billing";
import type { CustomerBillingView, CustomerInvoiceRow } from "@/shared/types/billing";

export const metadata: Metadata = {
  title: "Billing dashboard",
};

export default async function BillingPage() {
  const { subscription, invoices } = await getBillingPageData();

  // Pass only DTO fields the screen needs — never account IDs (FT-17 / FH4-T4).
  const billing: CustomerBillingView = {
    entitlement: subscription.entitlement,
    graceUntil: subscription.graceUntil,
    subscription: subscription.subscription,
    card: subscription.card,
    paymentFailure: subscription.paymentFailure,
  };

  const invoiceRows: CustomerInvoiceRow[] = invoices.map((invoice) => ({
    id: invoice.id,
    date: invoice.date,
    periodStart: invoice.periodStart,
    periodEnd: invoice.periodEnd,
    amountDueCents: invoice.amountDueCents,
    amountPaidCents: invoice.amountPaidCents,
    currency: invoice.currency,
    status: invoice.status,
    hostedInvoiceUrl: invoice.hostedInvoiceUrl,
  }));

  return <BillingOverview initialBilling={billing} initialInvoices={invoiceRows} />;
}
