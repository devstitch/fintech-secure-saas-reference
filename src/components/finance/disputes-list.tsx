import { formatDisplayDate } from "@/lib/format-date";
import { formatCents } from "@/lib/money";
import type { FinanceDisputeRow } from "@/shared/types/finance";

export function DisputesList({ disputes }: { disputes: FinanceDisputeRow[] }) {
  return (
    <section className="grid gap-3" data-testid="disputes-section">
      <h2 className="m-0 font-display text-lg font-semibold">Disputes</h2>
      {disputes.length === 0 ? (
        <p className="m-0 text-muted">No open disputes.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-collapse text-left text-sm" data-testid="disputes-table">
            <thead>
              <tr className="border-b border-border text-muted">
                <th className="px-3 py-2 font-semibold">Opened</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Amount</th>
                <th className="px-3 py-2 font-semibold">Reason</th>
                <th className="px-3 py-2 font-semibold">Account</th>
              </tr>
            </thead>
            <tbody>
              {disputes.map((d) => (
                <tr key={d.disputeId} className="border-b border-border">
                  <td className="px-3 py-2.5">{formatDisplayDate(d.openedAt)}</td>
                  <td className="px-3 py-2.5 capitalize">{d.status}</td>
                  <td className="px-3 py-2.5">{formatCents(d.amountCents, d.currency)}</td>
                  <td className="px-3 py-2.5">{d.reason ?? "—"}</td>
                  <td className="px-3 py-2.5">
                    <a
                      className="font-semibold text-focus"
                      href={`/finance/customers/${d.accountId}`}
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
    </section>
  );
}
