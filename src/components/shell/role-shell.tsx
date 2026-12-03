import type { ReactNode } from "react";
import { AppHeader } from "@/components/shell/app-header";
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
    <div data-testid="role-shell" data-role={role} data-title={title}>
      <AppHeader role={role} title={title} currentPath={currentPath} />
      <main className="max-w-6xl px-[clamp(1rem,3vw,2.5rem)] py-6">{children}</main>
    </div>
  );
}
