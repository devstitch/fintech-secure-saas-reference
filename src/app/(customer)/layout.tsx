import type { ReactNode } from "react";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["CUSTOMER"]);

  return (
    <RoleShell role="CUSTOMER" title={AREA_TITLES.CUSTOMER} currentPath="/billing">
      {children}
    </RoleShell>
  );
}
