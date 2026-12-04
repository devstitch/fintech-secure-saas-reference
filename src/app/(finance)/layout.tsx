import type { ReactNode } from "react";
import { headers } from "next/headers";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function FinanceLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["FINANCE"]);

  const pathname = (await headers()).get("x-pathname") ?? "/finance";
  const title = pathname.startsWith("/finance/refunds")
    ? "Refunds"
    : pathname.startsWith("/finance/audit")
      ? "Audit"
      : AREA_TITLES.FINANCE;

  return (
    <RoleShell role="FINANCE" title={title} currentPath={pathname}>
      {children}
    </RoleShell>
  );
}
