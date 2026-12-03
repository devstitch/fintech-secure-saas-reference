import { RoleBadge } from "@/components/shell/role-badge";
import { RoleNav } from "@/components/shell/role-nav";
import { cn } from "@/lib/cn";
import {
  homePathForRole,
  isStaffAppRole,
  ROLE_LABELS,
  type AppRole,
} from "@/shared/roles";

function staffHeaderClass(role: Exclude<AppRole, "CUSTOMER">): string {
  switch (role) {
    case "SUPPORT":
      return cn(
        "staff-header staff-header--support",
        "flex items-center gap-2 border-b border-[#c5ced6] bg-role-support-bg px-[clamp(1rem,3vw,2.5rem)] py-1.5 text-sm font-semibold tracking-wide text-role-support",
      );
    case "FINANCE":
      return cn(
        "staff-header staff-header--finance",
        "flex items-center gap-2 border-b border-amber-500 bg-role-finance-bg px-[clamp(1rem,3vw,2.5rem)] py-1.5 text-sm font-semibold tracking-wide text-role-finance",
      );
    case "ADMIN":
      return cn(
        "staff-header staff-header--admin",
        "flex items-center gap-2 border-b border-red-600 bg-role-admin-bg px-[clamp(1rem,3vw,2.5rem)] py-1.5 text-sm font-semibold tracking-wide text-role-admin",
      );
  }
}

function staffLabel(role: Exclude<AppRole, "CUSTOMER">): string {
  switch (role) {
    case "SUPPORT":
      return `${ROLE_LABELS.SUPPORT} area`;
    case "FINANCE":
      return `${ROLE_LABELS.FINANCE} area`;
    case "ADMIN":
      return `${ROLE_LABELS.ADMIN} area`;
  }
}

export function AppHeader({
  role,
  title,
  currentPath,
}: {
  role: AppRole;
  title: string;
  currentPath?: string;
}) {
  const staff = isStaffAppRole(role);

  return (
    <header data-testid="app-header" data-role={role}>
      {staff ? (
        <div
          className={staffHeaderClass(role)}
          data-testid="staff-header"
          data-role={role}
          data-header-tone={role.toLowerCase()}
        >
          <span data-testid="staff-header-label">{staffLabel(role)}</span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-border bg-surface px-[clamp(1rem,3vw,2.5rem)] py-3.5">
        <a
          className="font-display text-lg font-semibold text-ink no-underline hover:text-ink"
          href={homePathForRole(role)}
        >
          FinTech Secure SaaS
        </a>
        <div className="flex items-center gap-3">
          <RoleBadge role={role} />
          <RoleNav role={role} currentPath={currentPath} />
        </div>
      </div>
      <p className="sr-only">{title}</p>
    </header>
  );
}
