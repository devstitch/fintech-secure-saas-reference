import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntitlementOverrideForm } from "@/components/admin/entitlement-override-form";
import { ManualOverrideBadge } from "@/components/admin/manual-override-badge";
import { UsersTable } from "@/components/admin/users-table";
import { WebhooksPanel } from "@/components/admin/webhooks-panel";
import type { AdminAccountPage, AdminUserRow, AdminWebhookEvent } from "@/shared/types/admin";

const root = path.resolve(__dirname, "../..");

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const CANARIES = ["Visa •••• 4242", "$49.00", "1 Example St", "hostedInvoiceUrl", "billingAddress", "amountDueCents"];

const accountFixture = (): AdminAccountPage => ({
  accountId: "11111111-1111-4111-8111-111111111111",
  legalName: "Ada Customer",
  email: "ada@example.test",
  entitlement: "SUSPENDED",
  kycStatus: "PASSED",
  overrideState: null,
  overrideExpiresAt: null,
});

describe("FH8 admin console", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH8-T1 admin pages contain no card display, invoice amounts or billing address (canaries)", () => {
    const polluted = {
      ...accountFixture(),
      card: { brand: "visa", last4: "4242" },
      billingAddress: { line1: "1 Example St" },
      amountDueCents: 4900,
      hostedInvoiceUrl: "https://invoice.stripe.com/i/canary",
    } as unknown as AdminAccountPage;

    const { container } = render(
      <EntitlementOverrideForm
        accountId={polluted.accountId}
        legalName={polluted.legalName}
        email={polluted.email}
        entitlement={polluted.entitlement}
        kycStatus={polluted.kycStatus}
        overrideState={polluted.overrideState}
        overrideExpiresAt={polluted.overrideExpiresAt}
      />,
    );
    const html = container.innerHTML;
    for (const c of CANARIES) {
      expect(html).not.toContain(c);
    }
    expect(html).not.toContain("4242");

    const adminFiles = [
      "src/components/admin/entitlement-override-form.tsx",
      "src/components/admin/users-table.tsx",
      "src/components/admin/webhooks-panel.tsx",
      "src/components/admin/access-review-panel.tsx",
      "src/components/admin/manual-override-badge.tsx",
      "src/app/(admin)/admin/page.tsx",
      "src/shared/types/admin.ts",
    ];
    for (const rel of adminFiles) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      expect(text, rel).not.toMatch(/billingAddress|hostedInvoiceUrl|amountDueCents|amountPaidCents/);
      expect(text, rel).not.toContain("1 Example St");
    }
  });

  it("FH8-T2 replay/recover require reason + step-up; success shows queued state", async () => {
    const dead: AdminWebhookEvent = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      stripeEventId: "evt_test_dead",
      type: "invoice.paid",
      objectId: "in_test",
      status: "DEAD",
      attempts: 8,
      receivedAt: "2030-01-01T00:00:00.000Z",
      processedAt: null,
      nextAttemptAt: null,
      lastError: "timeout",
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.includes("/api/auth/step-up") && method === "POST") {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/replay") && method === "POST") {
        return { ok: true, status: 202, json: async () => ({ id: dead.id, status: "RECEIVED" }) };
      }
      if (url.includes("/recover") && method === "POST") {
        return { ok: true, status: 202, json: async () => ({ found: 2, inserted: 1 }) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<WebhooksPanel initialEvents={[dead]} />);

    fireEvent.click(screen.getByTestId(`webhook-replay-open-${dead.id}`));
    fireEvent.click(screen.getByTestId("webhook-replay-submit"));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 10 characters/i);

    fireEvent.change(screen.getByTestId("webhook-replay-reason"), {
      target: { value: "Replaying after outage investigation" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("webhook-replay-reason")).toHaveValue(
        "Replaying after outage investigation",
      ),
    );
    fireEvent.click(screen.getByTestId("webhook-replay-submit"));
    await waitFor(() => expect(screen.getByTestId("webhooks-step-up")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() =>
      expect(screen.getByTestId("webhooks-note")).toHaveTextContent(/Replay queued/i),
    );
    expect(screen.getByTestId(`webhook-status-${dead.id}`)).toHaveTextContent("RECEIVED");

    fireEvent.change(screen.getByTestId("recover-from"), { target: { value: "2030-01-01" } });
    fireEvent.change(screen.getByTestId("recover-to"), { target: { value: "2030-01-02" } });
    fireEvent.click(screen.getByTestId("recover-submit"));
    fireEvent.click(screen.getByTestId("recover-confirm"));
    await waitFor(() => expect(screen.getByTestId("webhooks-step-up")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() =>
      expect(screen.getByTestId("webhooks-note")).toHaveTextContent(/Recovery queued/i),
    );
  });

  it("FH8-T3 (FT-22 UI) after role change the affected user's next navigation shows Not Found / login", async () => {
    const actor = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const target = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const users: AdminUserRow[] = [
      {
        id: actor,
        email: "admin@example.test",
        role: "ADMIN",
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: null,
      },
      {
        id: target,
        email: "support@example.test",
        role: "SUPPORT",
        isActive: true,
        mfaEnabled: true,
        lastLoginAt: null,
      },
    ];

    let patchAttempts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/auth/step-up")) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes(`/api/admin/users/${target}`) && String(init?.method).toUpperCase() === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          return {
            ok: false,
            status: 403,
            json: async () => ({ error: { code: "STEP_UP_REQUIRED", message: "Step-up required" } }),
          };
        }
        return { ok: true, status: 200, json: async () => ({ id: target }) };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<UsersTable initialUsers={users} currentUserId={actor} />);

    fireEvent.change(screen.getByTestId(`user-role-${target}`), {
      target: { value: "FINANCE" },
    });
    fireEvent.change(screen.getByTestId("users-action-confirm-text"), {
      target: { value: "ROLE" },
    });
    fireEvent.click(screen.getByTestId("users-action-confirm"));

    await waitFor(() => expect(screen.getByTestId("users-step-up")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() =>
      expect(screen.getByTestId("users-note")).toHaveTextContent(/Sessions for that user were revoked/i),
    );
    expect(patchAttempts).toBe(2);

    // Affected user lost sessions: layout requireRole for former area → Not Found.
    const { requireRole } = await import("@/server/auth/get-session-user");
    const demoted = {
      id: target,
      email: "support@example.test",
      displayName: "Sam",
      role: "FINANCE" as const,
      isActive: true,
      mfaCompletedAt: new Date(),
      stepUpAt: null,
      sessionId: "gone",
    };
    expect(() => requireRole(demoted as never, ["SUPPORT"])).toThrow(/NEXT_NOT_FOUND/);
  });

  it("FH8-T4 override shows badge and expiry; requires reason ≥ 20 chars", async () => {
    const future = new Date(Date.now() + 7 * 86_400_000).toISOString();
    render(<ManualOverrideBadge state="ACTIVE" expiresAt={future} />);
    expect(screen.getByTestId("manual-override-badge")).toHaveTextContent(/Manual override until/);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const acct = accountFixture();
    render(
      <EntitlementOverrideForm
        accountId={acct.accountId}
        legalName={acct.legalName}
        email={acct.email}
        entitlement={acct.entitlement}
        kycStatus={acct.kycStatus}
        overrideState={acct.overrideState}
        overrideExpiresAt={acct.overrideExpiresAt}
      />,
    );
    fireEvent.change(screen.getByTestId("override-reason"), {
      target: { value: "too short" },
    });
    fireEvent.change(screen.getByTestId("override-expires"), {
      target: { value: "2030-02-01T12:00" },
    });
    fireEvent.click(screen.getByTestId("override-submit"));
    expect(screen.getByTestId("override-error")).toHaveTextContent(/at least 20 characters/i);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("override-reason"), {
      target: { value: "Customer outage workaround approved by ops lead" },
    });
    fireEvent.click(screen.getByTestId("override-submit"));
    fireEvent.change(screen.getByTestId("override-confirm-text"), {
      target: { value: "OVERRIDE" },
    });
    fireEvent.click(screen.getByTestId("override-confirm"));
    await waitFor(() => expect(screen.getByTestId("override-step-up")).toBeInTheDocument());
  });
});
