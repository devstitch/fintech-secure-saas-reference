import type { Metadata } from "next";
import { AuditViewer } from "@/components/audit/audit-viewer";
import { getAuditPageData } from "@/server/queries/audit";
import { AuditQuery } from "@/shared/schemas";

export const metadata: Metadata = {
  title: "Audit",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FinanceAuditPage(props: PageProps) {
  const raw: Record<string, string | string[] | undefined> =
    (await (props.searchParams ?? Promise.resolve({}))) ?? {};
  const parsed = AuditQuery.safeParse({
    action: first(raw.action) || undefined,
    actorId: first(raw.actorId) || undefined,
    accountId: first(raw.accountId) || undefined,
    from: first(raw.from) || undefined,
    to: first(raw.to) || undefined,
    page: first(raw.page) || "1",
    size: first(raw.size) || "6",
  });
  const query = parsed.success ? parsed.data : { page: 1, size: 6 };
  const { events, chain } = await getAuditPageData(query);

  return (
    <AuditViewer
      role="FINANCE"
      initialEvents={events}
      chain={chain}
      initialAction={query.action ?? ""}
      initialActorId={query.actorId ?? ""}
      initialFrom={query.from}
      initialTo={query.to}
      initialPage={query.page}
      pageSize={query.size}
      basePath="/finance/audit"
    />
  );
}
