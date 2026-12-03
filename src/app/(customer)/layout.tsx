import type { ReactNode } from "react";
import { headers } from "next/headers";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["CUSTOMER"]);

  const pathname = (await headers()).get("x-pathname") ?? "/billing";
  const title = pathname.startsWith("/kyc") ? "Identity" : AREA_TITLES.CUSTOMER;

  return (
    <RoleShell role="CUSTOMER" title={title} currentPath={pathname}>
      {children}
    </RoleShell>
  );
}
