import type { ReactNode } from "react";
import { AppDashboardShell } from "@/components/shell/app-dashboard-shell";
import type { AppRole } from "@/shared/roles";

export function RoleShell({
  role,
  title,
  currentPath,
  children,
}: {
  role: AppRole;
  title: string;
  currentPath?: string;
  children: ReactNode;
}) {
  return (
    <AppDashboardShell role={role} title={title} currentPath={currentPath}>
      {children}
    </AppDashboardShell>
  );
}
