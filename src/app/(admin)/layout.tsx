import type { ReactNode } from "react";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);

  return (
    <RoleShell role="ADMIN" title={AREA_TITLES.ADMIN} currentPath="/admin">
      {children}
    </RoleShell>
  );
}
