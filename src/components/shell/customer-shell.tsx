import type { ReactNode } from "react";
import { AppDashboardShell } from "@/components/shell/app-dashboard-shell";

/** @deprecated Prefer RoleShell / AppDashboardShell — kept for existing imports. */
export function CustomerShell({
  title,
  currentPath,
  children,
}: {
  title: string;
  currentPath?: string;
  children: ReactNode;
}) {
  return (
    <AppDashboardShell role="CUSTOMER" title={title} currentPath={currentPath}>
      {children}
    </AppDashboardShell>
  );
}
