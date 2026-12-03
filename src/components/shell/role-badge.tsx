import { ROLE_LABELS, type AppRole } from "@/shared/roles";

function labelFor(role: AppRole): string {
  switch (role) {
    case "CUSTOMER":
      return ROLE_LABELS.CUSTOMER;
    case "SUPPORT":
      return ROLE_LABELS.SUPPORT;
    case "FINANCE":
      return ROLE_LABELS.FINANCE;
    case "ADMIN":
      return ROLE_LABELS.ADMIN;
  }
}

export function RoleBadge({ role }: { role: AppRole }) {
  return (
    <span
      className="inline-flex items-center rounded-full border border-border bg-bg px-2.5 py-0.5 text-xs font-semibold tracking-wider text-muted uppercase"
      data-role={role}
      data-testid="role-badge"
    >
      {labelFor(role)}
    </span>
  );
}
