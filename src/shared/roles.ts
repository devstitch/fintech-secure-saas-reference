/** App roles for UI shell (mirrors Prisma Role / RoleEnum). */
export type AppRole = "CUSTOMER" | "SUPPORT" | "FINANCE" | "ADMIN";

export const APP_ROLES: readonly AppRole[] = [
  "CUSTOMER",
  "SUPPORT",
  "FINANCE",
  "ADMIN",
] as const;

export const ROLE_LABELS: Record<AppRole, string> = {
  CUSTOMER: "Customer",
  SUPPORT: "Support",
  FINANCE: "Finance",
  ADMIN: "Admin",
};

/** Generic area titles — never include names, emails or amounts (FH1). */
export const AREA_TITLES: Record<AppRole, string> = {
  CUSTOMER: "Billing",
  SUPPORT: "Customer lookup",
  FINANCE: "Finance",
  ADMIN: "Admin",
};

export type NavItem = { href: string; label: string };

export function navItemsForRole(role: AppRole): NavItem[] {
  switch (role) {
    case "CUSTOMER":
      return [
        { href: "/billing", label: "Billing" },
        { href: "/kyc", label: "Identity" },
      ];
    case "SUPPORT":
      return [{ href: "/support", label: "Customer lookup" }];
    case "FINANCE":
      return [
        { href: "/finance", label: "Finance" },
        { href: "/finance/refunds", label: "Refunds" },
        { href: "/finance/audit", label: "Audit" },
      ];
    case "ADMIN":
      return [
        { href: "/admin", label: "Admin" },
        { href: "/admin/users", label: "Users" },
        { href: "/admin/webhooks", label: "Webhooks" },
        { href: "/admin/access-review", label: "Access review" },
        { href: "/admin/audit", label: "Audit" },
        { href: "/admin/kyc", label: "KYC" },
      ];
  }
}

export function homePathForRole(role: AppRole): string {
  switch (role) {
    case "SUPPORT":
      return "/support";
    case "FINANCE":
      return "/finance";
    case "ADMIN":
      return "/admin";
    default:
      return "/billing";
  }
}

export function isAppRole(value: string): value is AppRole {
  return (APP_ROLES as readonly string[]).includes(value);
}

export function isStaffAppRole(role: AppRole): role is Exclude<AppRole, "CUSTOMER"> {
  return role === "SUPPORT" || role === "FINANCE" || role === "ADMIN";
}

/** CSS modifier classes for staff header colour strips (FH1-T4). */
export const STAFF_HEADER_MODIFIER: Record<Exclude<AppRole, "CUSTOMER">, string> = {
  SUPPORT: "staff-header--support",
  FINANCE: "staff-header--finance",
  ADMIN: "staff-header--admin",
};
