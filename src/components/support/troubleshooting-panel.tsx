import { formatDisplayDate } from "@/lib/format-date";
import type { SupportCustomerView } from "@/shared/types/support";

/** Limited troubleshooting — payment status/date and webhook status only (no finance payloads). */
export function TroubleshootingPanel({ customer }: { customer: SupportCustomerView }) {
  const lastInvoice = customer.invoices[0] ?? null;
  const paymentDate = lastInvoice?.date ?? null;
  const paymentStatus = customer.paymentStatus?.status ?? null;
  const webhook = customer.lastWebhook ?? null;

  return (
    <section
      className="rounded-md border border-border bg-surface px-5 py-4"
      data-testid="troubleshooting-panel"
    >
      <h2 className="m-0 font-display text-lg font-semibold">Troubleshooting</h2>
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Last payment attempt</dt>
          <dd className="m-0 font-semibold" data-testid="last-payment-attempt">
            {paymentStatus
              ? `${paymentStatus}${paymentDate ? ` · ${formatDisplayDate(paymentDate)}` : ""}`
              : "—"}
          </dd>
        </div>
        {customer.paymentStatus?.failureReason ? (
          <div>
            <dt className="text-muted">Payment note</dt>
            <dd className="m-0 font-semibold">{customer.paymentStatus.failureReason}</dd>
          </div>
        ) : null}
        {webhook ? (
          <div>
            <dt className="text-muted">Last webhook</dt>
            <dd className="m-0 font-semibold" data-testid="last-webhook">
              {webhook.status}
              {webhook.processedAt ? ` · ${formatDisplayDate(webhook.processedAt)}` : ""}
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}
