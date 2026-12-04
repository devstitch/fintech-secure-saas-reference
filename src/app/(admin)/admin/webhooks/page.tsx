import type { Metadata } from "next";
import { WebhooksPanel } from "@/components/admin/webhooks-panel";
import { getAdminWebhooksPageData } from "@/server/queries/admin";
import { WebhookHistoryQuery } from "@/shared/schemas";

export const metadata: Metadata = {
  title: "Webhooks",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminWebhooksPage(props: PageProps) {
  const raw: Record<string, string | string[] | undefined> =
    (await (props.searchParams ?? Promise.resolve({}))) ?? {};
  const parsed = WebhookHistoryQuery.safeParse({
    status: first(raw.status) || undefined,
    type: first(raw.type) || undefined,
    page: first(raw.page) || "1",
    size: first(raw.size) || "50",
  });
  const query = parsed.success ? parsed.data : { page: 1, size: 50 };
  const { events } = await getAdminWebhooksPageData(query);

  return (
    <WebhooksPanel
      initialEvents={events}
      initialStatus={query.status ?? ""}
      initialType={query.type ?? ""}
    />
  );
}
