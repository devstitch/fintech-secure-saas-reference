import type { ReactNode } from "react";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function FinanceLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["FINANCE"]);

  return (
    <RoleShell role="FINANCE" title={AREA_TITLES.FINANCE} currentPath="/finance">
      {children}
    </RoleShell>
  );
}
