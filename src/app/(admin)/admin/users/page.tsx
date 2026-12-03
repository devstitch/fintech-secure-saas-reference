import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import { getAdminUsersPageData } from "@/server/queries/admin";

export const metadata: Metadata = {
  title: "Users",
};

export default async function AdminUsersPage() {
  const { users, currentUserId } = await getAdminUsersPageData();
  return <UsersTable initialUsers={users} currentUserId={currentUserId} />;
}
