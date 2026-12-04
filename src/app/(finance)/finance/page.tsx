import type { Metadata } from "next";
import { DisputesList } from "@/components/finance/disputes-list";
import { PaymentsTable } from "@/components/finance/payments-table";
import { ReconciliationExport } from "@/components/finance/reconciliation-export";
import { getFinanceDashboardData } from "@/server/queries/finance";
import { FinancePaymentsQuery } from "@/shared/schemas";

export const metadata: Metadata = {
  title: "Finance",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FinanceHomePage(props: PageProps) {
  const raw: Record<string, string | string[] | undefined> =
    (await (props.searchParams ?? Promise.resolve({}))) ?? {};
  const parsed = FinancePaymentsQuery.safeParse({
    status: first(raw.status) || undefined,
    from: first(raw.from) || undefined,
    to: first(raw.to) || undefined,
    page: first(raw.page) || "1",
    size: first(raw.size) || "50",
  });

  const query = parsed.success
    ? parsed.data
    : { page: 1, size: 50 as const };

  const { payments, disputes } = await getFinanceDashboardData(query);

  return (
    <div className="grid gap-8" data-testid="finance-dashboard">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Finance</h1>
        <p className="mt-1 mb-0 text-muted">Payments, disputes, and reconciliation export.</p>
      </header>

      <PaymentsTable
        payments={payments}
        initialStatus={query.status ?? ""}
        initialFrom={query.from}
        initialTo={query.to}
        initialPage={query.page}
        pageSize={query.size}
      />

      <DisputesList disputes={disputes} />

      <ReconciliationExport />
    </div>
  );
}
