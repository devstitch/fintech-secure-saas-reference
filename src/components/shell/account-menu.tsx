"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { IconLogout, IconPerson } from "@/components/landing/icons";
import { RoleBadge } from "@/components/shell/role-badge";
import { cn } from "@/lib/cn";
import { homePathForRole, type AppRole } from "@/shared/roles";

export function AccountMenu({
  role,
  currentPath,
}: {
  role: AppRole;
  currentPath?: string;
}) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const dashboardHref = homePathForRole(role);
  const dashboardActive =
    !!currentPath &&
    (currentPath === dashboardHref || currentPath.startsWith(`${dashboardHref}/`));

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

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

  return (
    <div className="relative" ref={rootRef} data-testid="account-menu">
      <button
        type="button"
        className={cn(
          "inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-landing-outline-variant bg-landing-primary text-landing-on-primary",
          "hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-landing-secondary",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Account menu"
        data-testid="account-avatar"
        onClick={() => setOpen((v) => !v)}
      >
        <IconPerson size={18} />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          data-testid="account-dropdown"
          className="absolute top-[calc(100%+0.4rem)] right-0 z-40 min-w-48 overflow-hidden rounded-lg border border-landing-outline-variant bg-landing-surface-lowest py-1 shadow-[0_8px_24px_rgba(17,24,39,0.12)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-landing-outline-variant px-3 py-2">
            <span className="text-xs font-semibold tracking-wide text-landing-muted uppercase">
              Account
            </span>
            <RoleBadge role={role} />
          </div>

          <a
            role="menuitem"
            href={dashboardHref}
            aria-current={dashboardActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-2 px-3 py-2.5 text-sm font-semibold no-underline",
              dashboardActive
                ? "bg-landing-primary-container text-landing-on-primary-container"
                : "text-landing-ink hover:bg-landing-surface-low",
            )}
            data-testid="account-menu-dashboard"
            data-active={dashboardActive ? "true" : "false"}
            onClick={() => setOpen(false)}
          >
            Dashboard
          </a>

          <button
            type="button"
            role="menuitem"
            className="flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-3 py-2.5 text-left text-sm font-semibold text-landing-ink hover:bg-landing-surface-low disabled:opacity-65"
            disabled={signingOut}
            data-testid="account-menu-sign-out"
            onClick={() => void signOut()}
          >
            <IconLogout size={16} aria-hidden="true" />
            {signingOut ? "Signing out…" : "Sign out"}
          </button>

          {error ? (
            <p className="m-0 border-t border-landing-outline-variant px-3 py-2 text-xs text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : (
        <span className="sr-only">
          <RoleBadge role={role} />
        </span>
      )}
    </div>
  );
}
