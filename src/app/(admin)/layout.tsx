import type { ReactNode } from "react";
import { headers } from "next/headers";
import { RoleShell } from "@/components/shell/role-shell";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { AREA_TITLES } from "@/shared/roles";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);

  const pathname = (await headers()).get("x-pathname") ?? "/admin";
  let title = AREA_TITLES.ADMIN;
  if (pathname.startsWith("/admin/users")) title = "Users";
  else if (pathname.startsWith("/admin/webhooks")) title = "Webhooks";
  else if (pathname.startsWith("/admin/access-review")) title = "Access review";
  else if (pathname.startsWith("/admin/audit")) title = "Audit";
  else if (pathname.startsWith("/admin/kyc")) title = "KYC";

  return (
    <RoleShell role="ADMIN" title={title} currentPath={pathname}>
      {children}
    </RoleShell>
  );
}
