"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import {
  IconCreditCard,
  IconDatabase,
  IconLogout,
  IconMenu,
  IconPanelLeft,
  IconPerson,
  IconReceipt,
  IconShieldLock,
  IconVerifiedUser,
  IconWebhook,
} from "@/components/landing/icons";
import { AccountMenu } from "@/components/shell/account-menu";
import { staffLabel } from "@/components/shell/app-header";
import { cn } from "@/lib/cn";
import {
  homePathForRole,
  isStaffAppRole,
  navItemsForRole,
  type AppRole,
} from "@/shared/roles";

function storageKey(role: AppRole): string {
  return `app-sidebar-collapsed:${role}`;
}

function iconFor(href: string) {
  if (href.startsWith("/kyc") || href.includes("/kyc")) return <IconVerifiedUser size={18} />;
  if (href.startsWith("/billing")) return <IconCreditCard size={18} />;
  if (href.includes("/refunds")) return <IconReceipt size={18} />;
  if (href.includes("/webhooks")) return <IconWebhook size={18} />;
  if (href.includes("/users") || href.includes("/access-review")) return <IconPerson size={18} />;
  if (href.includes("/audit")) return <IconDatabase size={18} />;
  if (href.startsWith("/support")) return <IconPerson size={18} />;
  if (href.startsWith("/finance")) return <IconReceipt size={18} />;
  if (href.startsWith("/admin")) return <IconShieldLock size={18} />;
  return <IconShieldLock size={18} />;
}

function isCurrent(currentPath: string | undefined, href: string): boolean {
  if (!currentPath) return false;
  if (href === "/billing") {
    return currentPath === "/billing" || currentPath.startsWith("/billing/");
  }
  if (href === "/finance" || href === "/admin" || href === "/support") {
    // Home items: exact match only so nested routes don't mark home active.
    return currentPath === href;
  }
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

function NavTooltip({ label, show }: { label: string; show: boolean }) {
  if (!show) return null;
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute top-1/2 left-[calc(100%+0.55rem)] z-30 -translate-y-1/2 whitespace-nowrap rounded-md bg-landing-ink px-2 py-1 text-xs font-semibold text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
    >
      {label}
    </span>
  );
}

function staffStripClass(role: Exclude<AppRole, "CUSTOMER">): string {
  switch (role) {
    case "SUPPORT":
      return "staff-header staff-header--support border-[#c5ced6] bg-role-support-bg text-role-support";
    case "FINANCE":
      return "staff-header staff-header--finance border-amber-500 bg-role-finance-bg text-role-finance";
    case "ADMIN":
      return "staff-header staff-header--admin border-red-600 bg-role-admin-bg text-role-admin";
  }
}

export function AppDashboardShell({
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
  const items = navItemsForRole(role);
  const staff = isStaffAppRole(role);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(storageKey(role)) === "1");
    } catch {
      /* ignore */
    }
  }, [role]);

  useEffect(() => {
    function onResize() {
      if (window.matchMedia("(min-width: 768px)").matches) {
        setMobileOpen(false);
      }
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(storageKey(role), next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      await apiJson<{ ok: true }>("/api/auth/logout", { method: "POST" });
      window.location.assign("/login");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not sign out.");
      setSigningOut(false);
    }
  }

  const iconRail = collapsed;

  return (
    <div
      data-testid="role-shell"
      data-role={role}
      data-title={title}
      data-sidebar-collapsed={collapsed ? "true" : "false"}
      className="min-h-screen bg-landing-surface"
    >
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-black/30 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <div className="flex min-h-screen">
        <aside
          data-testid="app-sidebar"
          data-collapsed={collapsed ? "true" : "false"}
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-landing-outline-variant bg-landing-surface-lowest transition-[width,transform] duration-200 md:static md:translate-x-0",
            iconRail ? "md:w-[4.5rem]" : "md:w-60",
            mobileOpen ? "w-60 translate-x-0" : "w-60 -translate-x-full md:translate-x-0",
          )}
        >
          <div
            className={cn(
              "flex items-center gap-2 border-b border-landing-outline-variant px-3 py-3",
              iconRail ? "md:justify-center md:px-2" : "justify-between",
            )}
            data-testid="app-header"
            data-role={role}
          >
            <a
              href={homePathForRole(role)}
              className={cn(
                "inline-flex min-w-0 items-center gap-2.5 font-landing text-sm font-semibold text-landing-ink no-underline hover:text-landing-ink",
                iconRail && "md:justify-center",
              )}
              title="FinTech Secure SaaS"
            >
              <span
                className="grid size-8 shrink-0 place-items-center rounded-md bg-landing-primary text-landing-on-primary"
                aria-hidden="true"
              >
                <IconShieldLock size={18} />
              </span>
              <span className={cn("truncate", iconRail && "md:hidden")}>FinTech Secure SaaS</span>
            </a>

            <button
              type="button"
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-landing-outline-variant md:hidden"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
            >
              ✕
            </button>
          </div>

          <div className={cn("px-3 pt-4 pb-2", iconRail && "md:px-2 md:text-center")}>
            <p
              className={cn(
                "m-0 text-xs font-semibold tracking-wide text-landing-muted uppercase",
                iconRail && "md:hidden",
              )}
            >
              {staff ? "Workspace" : "Account"}
            </p>
          </div>

          <nav
            aria-label="Area"
            data-testid="role-nav"
            data-role={role}
            className={cn("flex-1 px-2 pb-2", iconRail && "md:px-2")}
          >
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {items.map((item) => {
                const current = isCurrent(currentPath, item.href);
                return (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      aria-current={current ? "page" : undefined}
                      aria-label={item.label}
                      title={iconRail ? item.label : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "group relative inline-flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-semibold no-underline transition-colors",
                        iconRail && "md:justify-center md:px-0",
                        current
                          ? "bg-landing-primary-container text-landing-on-primary-container"
                          : "text-landing-muted hover:bg-landing-surface-low hover:text-landing-ink",
                      )}
                    >
                      <span className="opacity-90" aria-hidden="true">
                        {iconFor(item.href)}
                      </span>
                      <span className={cn(iconRail && "md:hidden")}>{item.label}</span>
                      <NavTooltip label={item.label} show={iconRail} />
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div
            className={cn(
              "mt-auto space-y-1 border-t border-landing-outline-variant px-2 py-3",
              iconRail && "md:px-2",
            )}
          >
            {role === "CUSTOMER" ? (
              <a
                href="/pricing"
                aria-label="View plans"
                title={iconRail ? "View plans" : undefined}
                className={cn(
                  "group relative inline-flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-landing-muted no-underline hover:bg-landing-surface-low hover:text-landing-ink",
                  iconRail && "md:justify-center md:px-0",
                )}
              >
                <IconShieldLock size={18} aria-hidden="true" />
                <span className={cn(iconRail && "md:hidden")}>View plans</span>
                <NavTooltip label="View plans" show={iconRail} />
              </a>
            ) : null}

            <button
              type="button"
              className={cn(
                "group relative inline-flex w-full cursor-pointer items-center gap-2.5 rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-3 py-2 text-sm font-semibold text-landing-ink hover:bg-landing-surface-low disabled:opacity-65",
                iconRail && "md:justify-center md:px-0",
              )}
              disabled={signingOut}
              aria-label={signingOut ? "Signing out" : "Sign out"}
              title={iconRail ? "Sign out" : undefined}
              data-testid="sidebar-sign-out"
              onClick={() => void signOut()}
            >
              <IconLogout size={18} aria-hidden="true" />
              <span className={cn(iconRail && "md:hidden")}>
                {signingOut ? "Signing out…" : "Sign out"}
              </span>
              <NavTooltip label="Sign out" show={iconRail} />
            </button>
            {error ? (
              <p className="mt-2 mb-0 px-1 text-xs text-danger" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {staff ? (
            <div
              className={cn(
                "flex items-center gap-2 border-b px-3 py-1.5 text-sm font-semibold tracking-wide md:px-4",
                staffStripClass(role),
              )}
              data-testid="staff-header"
              data-role={role}
              data-header-tone={role.toLowerCase()}
            >
              <span data-testid="staff-header-label">{staffLabel(role)}</span>
            </div>
          ) : null}

          <header className="flex items-center justify-between gap-3 border-b border-landing-outline-variant bg-landing-surface-lowest px-3 py-2.5 md:px-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-landing-outline-variant text-landing-ink hover:bg-landing-surface-low md:hidden"
                aria-label="Open menu"
                aria-expanded={mobileOpen}
                data-testid="sidebar-mobile-open"
                onClick={() => setMobileOpen(true)}
              >
                <IconMenu size={18} />
              </button>

              <button
                type="button"
                className="group relative hidden size-9 cursor-pointer items-center justify-center rounded-md border border-landing-outline-variant text-landing-ink hover:bg-landing-surface-low md:inline-flex"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                data-testid="sidebar-collapse"
                onClick={toggleCollapsed}
              >
                <IconPanelLeft size={18} />
                <NavTooltip
                  label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                  show
                />
              </button>

              <p className="m-0 hidden text-sm font-semibold text-landing-ink sm:block">{title}</p>
              <p className="sr-only">{title}</p>
            </div>
            <AccountMenu role={role} currentPath={currentPath} />
          </header>

          <main
            className={cn(
              "min-w-0 flex-1",
              staff ? "px-[clamp(1rem,3vw,2.5rem)] py-6" : undefined,
            )}
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
