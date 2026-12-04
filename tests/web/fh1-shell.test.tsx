import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleShell } from "@/components/shell/role-shell";
import { AREA_TITLES, APP_ROLES, ROLE_LABELS, type AppRole } from "@/shared/roles";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  notFound: () => notFound(),
  redirect: (url: string) => redirect(url),
}));

const getSessionUser = vi.fn();

vi.mock("@/server/auth/get-session-user", async () => {
  const actual = await vi.importActual<typeof import("@/server/auth/get-session-user")>(
    "@/server/auth/get-session-user",
  );
  return {
    ...actual,
    getSessionUser: (...args: unknown[]) => getSessionUser(...args),
  };
});

vi.mock("@/server/queries/billing", () => ({
  getBillingPageData: async () => ({
    subscription: {
      entitlement: "NONE",
      graceUntil: null,
      subscription: null,
      card: null,
      paymentFailure: null,
    },
    invoices: [],
  }),
}));

vi.mock("@/server/queries/finance", () => ({
  getFinanceDashboardData: async () => ({ payments: [], disputes: [] }),
  getFinanceCustomerPageData: async () => {
    throw new Error("not used in FH1");
  },
}));

vi.mock("@/server/queries/support", () => ({
  getSupportCustomerPageData: async () => {
    throw new Error("not used in FH1");
  },
}));

function sessionUser(role: AppRole) {
  return {
    id: "user-1",
    email: "actor@example.test",
    displayName: "Actor",
    role,
    isActive: true,
    mfaCompletedAt: new Date(),
    stepUpAt: null,
    sessionId: "sess-1",
  };
}

const AREA_BY_ROLE: Record<AppRole, { path: string; loadLayout: () => Promise<ReactNode> }> = {
  CUSTOMER: {
    path: "/billing",
    loadLayout: async () => {
      const { default: Layout } = await import("@/app/(customer)/layout");
      return Layout({ children: <div data-testid="child">ok</div> });
    },
  },
  SUPPORT: {
    path: "/support",
    loadLayout: async () => {
      const { default: Layout } = await import("@/app/(support)/layout");
      return Layout({ children: <div data-testid="child">ok</div> });
    },
  },
  FINANCE: {
    path: "/finance",
    loadLayout: async () => {
      const { default: Layout } = await import("@/app/(finance)/layout");
      return Layout({ children: <div data-testid="child">ok</div> });
    },
  },
  ADMIN: {
    path: "/admin",
    loadLayout: async () => {
      const { default: Layout } = await import("@/app/(admin)/layout");
      return Layout({ children: <div data-testid="child">ok</div> });
    },
  },
};

/**
 * React's useId values («r0», «ra», …) come from a process-wide counter, so they depend on which
 * test files ran earlier in the same fork (CI has no Vitest order cache). Rewrite them to stable
 * placeholders, consistently, so id/aria-* references still line up in the snapshot.
 */
function withStableReactIds(container: HTMLElement): HTMLElement {
  const clone = container.cloneNode(true) as HTMLElement;
  const ids = new Map<string, string>();
  const stable = (raw: string) => raw.replace(/«r[0-9a-z]+»/g, (id) => {
    if (!ids.has(id)) ids.set(id, `«id-${ids.size}»`);
    return ids.get(id)!;
  });
  for (const el of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value.includes("«r")) el.setAttribute(attr.name, stable(attr.value));
    }
  }
  return clone;
}

const CANARIES = [
  "Ada Customer",
  "ada@example.test",
  "Sam Support",
  "$49.00",
  "4242",
  "15.00 USD",
];

describe("FH1 shell, roles, navigation, layouts", () => {
  beforeEach(() => {
    notFound.mockClear();
    redirect.mockClear();
    getSessionUser.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it.each(APP_ROLES)("FH1-T1 navigation per role (%s)", (role) => {
    const { container } = render(
      <RoleShell role={role} title={AREA_TITLES[role]} currentPath={AREA_BY_ROLE[role].path}>
        <div>content</div>
      </RoleShell>,
    );

    const shell = within(container).getByTestId("role-shell");
    expect(shell).toHaveAttribute("data-role", role);
    expect(within(container).getByTestId("role-badge")).toHaveTextContent(ROLE_LABELS[role]);
    expect(within(container).getByTestId("role-nav")).toHaveAttribute("data-role", role);

    for (const other of APP_ROLES) {
      if (other === role) continue;
      const foreignPath = AREA_BY_ROLE[other].path;
      expect(container.querySelector(`a[href="${foreignPath}"]`)).toBeNull();
    }

    expect(withStableReactIds(container)).toMatchSnapshot();
  });

  it("FH1-T2 (FT-23 UI) each role opening another role's area → Not Found, no foreign markup", async () => {
    const { requireRole } = await import("@/server/auth/get-session-user");

    for (const actor of APP_ROLES) {
      for (const area of APP_ROLES) {
        if (actor === area) continue;

        notFound.mockClear();
        expect(() => requireRole(sessionUser(actor), [area])).toThrow(/NEXT_NOT_FOUND/);
        expect(notFound).toHaveBeenCalledTimes(1);

        getSessionUser.mockResolvedValue(sessionUser(actor));
        await expect(AREA_BY_ROLE[area].loadLayout()).rejects.toThrow(/NEXT_NOT_FOUND/);
      }
    }

    // Foreign area nav must never appear inside another role's shell (FT-23 UI).
    for (const role of APP_ROLES) {
      const { container, unmount } = render(
        <RoleShell role={role} title={AREA_TITLES[role]} currentPath={AREA_BY_ROLE[role].path}>
          <div>ok</div>
        </RoleShell>,
      );
      for (const other of APP_ROLES) {
        if (other === role) continue;
        expect(container.querySelector(`a[href="${AREA_BY_ROLE[other].path}"]`)).toBeNull();
        expect(container.textContent).not.toContain(ROLE_LABELS[other] + " area");
      }
      unmount();
    }
  });

  it("FH1-T3 titles contain no seeded names/emails/amounts", async () => {
    const pages = await Promise.all([
      import("@/app/(customer)/billing/page"),
      import("@/app/(support)/support/page"),
      import("@/app/(finance)/finance/page"),
      import("@/app/(admin)/admin/page"),
      import("@/app/(public)/pricing/page"),
      import("@/app/(public)/login/page"),
      import("@/app/(public)/register/page"),
    ]);

    const titles = pages.map((mod) => {
      const meta = mod.metadata as { title?: string };
      return meta.title ?? "";
    });

    const headings = [
      AREA_TITLES.CUSTOMER,
      AREA_TITLES.SUPPORT,
      AREA_TITLES.FINANCE,
      AREA_TITLES.ADMIN,
      "Pricing",
      "Sign in",
      "Register",
      "Multi-factor authentication",
      "Not Found",
      "FinTech Secure SaaS",
    ];

    const corpus = [...titles, ...headings].join("\n");
    for (const canary of CANARIES) {
      expect(corpus).not.toContain(canary);
    }

    const { container: billing } = render(
      (await import("@/app/(customer)/billing/page")).default(),
    );
    const { container: support } = render(
      (await import("@/app/(support)/support/page")).default(),
    );
    const { container: finance } = render(
      (await import("@/app/(finance)/finance/page")).default({
        searchParams: Promise.resolve({}),
      }),
    );
    const { container: admin } = render(
      (await import("@/app/(admin)/admin/page")).default(),
    );

    const html = [billing, support, finance, admin].map((node) => node.textContent ?? "").join("\n");
    for (const canary of CANARIES) {
      expect(html).not.toContain(canary);
    }
  });

  it("FH1-T4 staff headers show the correct role colour and label", () => {
    for (const role of ["SUPPORT", "FINANCE", "ADMIN"] as const) {
      const { unmount } = render(
        <RoleShell role={role} title={AREA_TITLES[role]}>
          <div>content</div>
        </RoleShell>,
      );
      const header = screen.getByTestId("staff-header");
      expect(header).toHaveAttribute("data-role", role);
      expect(header.className).toContain(`staff-header--${role.toLowerCase()}`);
      expect(within(header).getByTestId("staff-header-label")).toHaveTextContent(
        `${ROLE_LABELS[role]} area`,
      );
      unmount();
    }

    render(
      <RoleShell role="CUSTOMER" title={AREA_TITLES.CUSTOMER}>
        <div>content</div>
      </RoleShell>,
    );
    expect(screen.queryByTestId("staff-header")).toBeNull();
  });
});
