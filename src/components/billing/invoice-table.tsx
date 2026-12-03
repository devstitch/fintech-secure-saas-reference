import { formatDisplayDate } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { CustomerInvoiceRow } from "@/shared/types/billing";

export function InvoiceTable({ invoices }: { invoices: CustomerInvoiceRow[] }) {
  if (invoices.length === 0) {
    return (
      <p className="m-0 text-landing-muted" data-testid="invoice-table-empty">
        No invoices yet.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto" data-testid="invoice-table">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-landing-outline-variant text-landing-muted">
            <th className="py-2.5 pr-3 font-semibold">Date</th>
            <th className="py-2.5 pr-3 font-semibold">Amount</th>
            <th className="py-2.5 pr-3 font-semibold">Status</th>
            <th className="py-2.5 font-semibold">Invoice</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr
              key={invoice.id}
              className="border-b border-landing-outline-variant last:border-b-0"
              data-invoice-id={invoice.id}
            >
              <td className="py-3 pr-3 text-landing-ink">{formatDisplayDate(invoice.date)}</td>
              <td className="py-3 pr-3 font-semibold text-landing-ink">
                {formatCents(invoice.amountDueCents, invoice.currency)}
              </td>
              <td className="py-3 pr-3 capitalize text-landing-muted">{invoice.status}</td>
              <td className="py-3">
                {invoice.hostedInvoiceUrl ? (
                  <a
                    href={invoice.hostedInvoiceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-landing-secondary no-underline hover:underline"
                  >
                    View invoice
                  </a>
                ) : (
                  <span className="text-landing-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
