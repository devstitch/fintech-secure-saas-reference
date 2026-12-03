import type { ReactNode } from "react";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function SupportLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["SUPPORT"]);

  return (
    <RoleShell role="SUPPORT" title={AREA_TITLES.SUPPORT} currentPath="/support">
      {children}
    </RoleShell>
  );
}
