import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuditViewer } from "@/components/audit/audit-viewer";
import { CustomerKycCard } from "@/components/kyc/customer-kyc-card";
import { KycReviewQueue } from "@/components/kyc/kyc-review-queue";
import {
  AUDIT_METADATA_KEYS,
  FINANCIAL_AUDIT_ACTIONS,
  type AuditEventRow,
} from "@/shared/audit";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const baseEvent = (overrides: Partial<AuditEventRow>): AuditEventRow => ({
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  at: "2030-01-02T12:00:00.000Z",
  actorType: "user",
  actorId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  actorRole: "ADMIN",
  action: "login_success",
  resourceType: "session",
  resourceId: null,
  accountId: null,
  result: "success",
  metadata: null,
  requestId: null,
  ...overrides,
});

describe("FH9 audit viewer + KYC", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH9-T1 audit rows render only allowlisted metadata keys", () => {
    const event = baseEvent({
      action: "refund_approved",
      resourceType: "refund_request",
      metadata: {
        reasonCode: "duplicate_charge",
        amountCents: 1200,
        secretNote: "do-not-show",
        email: "leak@example.test",
        cardLast4: "4242",
        freeText: "customer said oops",
      },
    });

    const { container } = render(
      <AuditViewer
        role="ADMIN"
        initialEvents={[event]}
        chain={{ ok: true, checked: 1, verifiedUpTo: event.id, at: event.at }}
        basePath="/admin/audit"
      />,
    );

    const meta = screen.getByTestId("audit-metadata");
    expect(within(meta).getByText(/reasonCode:/)).toBeInTheDocument();
    expect(within(meta).getByText(/amountCents:/)).toBeInTheDocument();
    expect(meta.textContent).not.toContain("secretNote");
    expect(meta.textContent).not.toContain("leak@example.test");
    expect(meta.textContent).not.toContain("4242");
    expect(meta.textContent).not.toContain("freeText");
    expect(meta.textContent).not.toContain("cardLast4");

    for (const key of Object.keys(event.metadata ?? {})) {
      if (!(AUDIT_METADATA_KEYS as readonly string[]).includes(key)) {
        expect(container.innerHTML).not.toContain(`${key}:`);
      }
    }

    expect(screen.getByTestId("audit-action-label")).toHaveTextContent("Refund Approved");
    expect(screen.getByTestId("audit-chain-status").textContent).toMatch(/Verified up to/i);
  });

  it("FH9-T2 Finance sees only financial actions in the viewer", () => {
    const events = [
      baseEvent({ id: "1", action: "login_success", resourceType: "session" }),
      baseEvent({ id: "2", action: "user_role_changed", resourceType: "user" }),
      baseEvent({ id: "3", action: "refund_approved", resourceType: "refund_request" }),
      baseEvent({ id: "4", action: "payment_failed", resourceType: "invoice" }),
      baseEvent({ id: "5", action: "kyc_manual_review_decided", resourceType: "kyc_check" }),
    ];

    render(
      <AuditViewer
        role="FINANCE"
        initialEvents={events}
        chain={{ ok: true, checked: 5, verifiedUpTo: "5", at: events[0]!.at }}
        basePath="/finance/audit"
      />,
    );

    const rows = screen.getAllByTestId("audit-event-row");
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const action = row.getAttribute("data-action") ?? "";
      expect(FINANCIAL_AUDIT_ACTIONS.has(action)).toBe(true);
    }
    expect(screen.queryByText(/Login Success/i)).toBeNull();
    expect(screen.queryByText(/Kyc Manual Review Decided/i)).toBeNull();
  });

  it("FH9-T3 customer KYC copy never contains reason codes", () => {
    const statuses = [
      "not_started",
      "pending",
      "verified",
      "needs_more_information",
    ] as const;

    const banned = [
      "sanctions",
      "SAR",
      "aml",
      "risk",
      "identity_confirmed",
      "documents_insufficient",
      "sanctions_cleared",
      "sanctions_confirmed",
      "MANUAL_REVIEW",
      "FAILED",
      "APPROVED",
    ];

    for (const status of statuses) {
      cleanup();
      const { container } = render(<CustomerKycCard initialStatus={status} />);
      const html = container.innerHTML.toLowerCase();
      for (const term of banned) {
        expect(html, `${status} leaked ${term}`).not.toContain(term.toLowerCase());
      }
      expect(screen.getByTestId("customer-kyc-card")).toHaveAttribute("data-kyc-status", status);
    }

    expect(screen.getByTestId("customer-kyc-card").textContent).toMatch(/Unable to verify/i);
    expect(screen.getByTestId("customer-kyc-card").textContent).toMatch(/contact support/i);
  });

  it("FH9-T4 KYC decision requires reason", async () => {
    const review = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      accountId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      legalName: "Ada Customer",
      reasonCodes: ["provider_review"],
      createdAt: "2030-01-01T00:00:00.000Z",
    };

    const bodies: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.body) bodies.push(JSON.parse(String(init.body)));
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: review.id, status: "APPROVED" }),
        };
      }),
    );

    render(<KycReviewQueue initialReviews={[review]} />);

    fireEvent.click(screen.getByTestId(`kyc-decide-open-${review.id}`));
    fireEvent.click(screen.getByTestId("kyc-decision-submit"));

    expect(screen.getByTestId("kyc-decision-error")).toHaveTextContent(/reason is required/i);
    expect(bodies).toHaveLength(0);

    fireEvent.change(screen.getByTestId("kyc-reason"), {
      target: { value: "identity_confirmed" },
    });
    fireEvent.click(screen.getByTestId("kyc-decision-submit"));

    await screen.findByText(/No reviews waiting/i);
    expect(bodies).toEqual([{ decision: "APPROVED", reasonCode: "identity_confirmed" }]);
  });
});
