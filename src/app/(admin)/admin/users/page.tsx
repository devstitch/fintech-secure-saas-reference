import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import { getAdminUsersPageData } from "@/server/queries/admin";
import { Pagination } from "@/shared/schemas";

export const metadata: Metadata = {
  title: "Users",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminUsersPage(props: PageProps) {
  const raw: Record<string, string | string[] | undefined> =
    (await (props.searchParams ?? Promise.resolve({}))) ?? {};
  const parsed = Pagination.safeParse({
    page: first(raw.page) || "1",
    size: first(raw.size) || "6",
  });
  const query = parsed.success ? parsed.data : { page: 1, size: 6 };
  const { users, currentUserId } = await getAdminUsersPageData(query.page, query.size);
  return (
    <UsersTable
      initialUsers={users}
      currentUserId={currentUserId}
      initialPage={query.page}
      pageSize={query.size}
    />
  );
}
