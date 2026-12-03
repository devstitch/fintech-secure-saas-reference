import { formatDisplayDate } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { CustomerInvoiceRow } from "@/shared/types/billing";

export function InvoiceTable({ invoices }: { invoices: CustomerInvoiceRow[] }) {
  if (invoices.length === 0) {
    return (
      <p className="m-0 text-muted" data-testid="invoice-table-empty">
        No invoices yet.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto" data-testid="invoice-table">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border text-muted">
            <th className="py-2 pr-3 font-semibold">Date</th>
            <th className="py-2 pr-3 font-semibold">Amount</th>
            <th className="py-2 pr-3 font-semibold">Status</th>
            <th className="py-2 font-semibold">Invoice</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.id} className="border-b border-border" data-invoice-id={invoice.id}>
              <td className="py-2.5 pr-3">{formatDisplayDate(invoice.date)}</td>
              <td className="py-2.5 pr-3">
                {formatCents(invoice.amountDueCents, invoice.currency)}
              </td>
              <td className="py-2.5 pr-3 capitalize">{invoice.status}</td>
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
  );
}
