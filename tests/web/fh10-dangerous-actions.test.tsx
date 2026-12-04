import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/client/api";
import {
  CLIENT_REQUEST_ID_HEADER,
  SAFE_FORBIDDEN_MESSAGE,
  SAFE_NOT_FOUND_MESSAGE,
  mapClientError,
} from "@/client/errors";
import { CancelNowDialog } from "@/components/finance/cancel-now-dialog";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";

const root = path.resolve(__dirname, "../..");

const ACTION_FILES = [
  "src/components/billing/cancel-subscription-dialog.tsx",
  "src/components/support/support-cancel-dialog.tsx",
  "src/components/finance/cancel-now-dialog.tsx",
  "src/components/finance/approve-refund-dialog.tsx",
  "src/components/finance/reject-refund-dialog.tsx",
  "src/components/finance/reconciliation-export.tsx",
  "src/components/admin/access-review-panel.tsx",
  "src/components/admin/users-table.tsx",
  "src/components/admin/webhooks-panel.tsx",
  "src/components/admin/entitlement-override-form.tsx",
] as const;

describe("FH10 dangerous actions + error mapping", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH10-T1 every listed action uses DangerousActionDialog (source scan)", () => {
    for (const rel of ACTION_FILES) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      expect(text, rel).toContain("DangerousActionDialog");
      expect(text, rel).toMatch(/from ["']@\/components\/security\/dangerous-action-dialog["']/);
    }
  });

  it("FH10-T2 (FT-23 UI) 403/404 messages contain no role names, resource details or IDs", () => {
    const forbidden = mapClientError({ status: 403, code: "FORBIDDEN" });
    const notFound = mapClientError({ status: 404, code: "NOT_FOUND" });
    const conflict = mapClientError({ status: 409, code: "CONFLICT" });
    const limited = mapClientError({ status: 429, code: "RATE_LIMITED" });
    const server = mapClientError({
      status: 500,
      code: "INTERNAL",
      requestId: "req_abc_should_appear",
    });

    expect(forbidden).toBe(SAFE_FORBIDDEN_MESSAGE);
    expect(notFound).toBe(SAFE_NOT_FOUND_MESSAGE);
    expect(conflict).toBe("This changed — refresh");
    expect(limited).toMatch(/wait/i);
    expect(server).toContain("Request ID: req_abc_should_appear");

    const leakTerms = [
      "ADMIN",
      "FINANCE",
      "SUPPORT",
      "CUSTOMER",
      "invoice",
      "accountId",
      "userId",
      "aaaaaaaa-aaaa",
    ];
    for (const msg of [forbidden, notFound, conflict, limited]) {
      for (const term of leakTerms) {
        expect(msg.toLowerCase()).not.toContain(term.toLowerCase());
      }
      expect(msg.toLowerCase()).not.toMatch(/\brole\b/);
    }

    const err403 = new ApiRequestError(403, "FORBIDDEN", forbidden);
    const err404 = new ApiRequestError(404, "NOT_FOUND", notFound);
    expect(err403.message).toBe(SAFE_FORBIDDEN_MESSAGE);
    expect(err404.message).toBe(SAFE_NOT_FOUND_MESSAGE);
  });

  it("FH10-T3 double click sends one request with the same client request ID", async () => {
    const bodies: string[] = [];
    const headersSeen: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        await new Promise((r) => setTimeout(r, 40));
        const h = new Headers(init?.headers);
        headersSeen.push(h.get(CLIENT_REQUEST_ID_HEADER) ?? "");
        bodies.push(String(init?.body ?? ""));
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "CANCELLED" }),
          headers: { get: () => null },
        };
      }),
    );

    render(<CancelNowDialog accountId="11111111-1111-4111-8111-111111111111" />);
    fireEvent.click(screen.getByTestId("cancel-now-open"));
    fireEvent.change(screen.getByTestId("cancel-now-confirm-text"), {
      target: { value: "CANCEL" },
    });

    const submit = screen.getByTestId("cancel-now-submit");
    fireEvent.click(submit);
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(screen.getByTestId("cancel-now-done")).toBeInTheDocument());
    expect(headersSeen.length).toBe(1);
    expect(headersSeen[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    // Dialog itself exposes the stable id used for the attempt.
    render(
      <DangerousActionDialog
        open
        title="Test"
        consequence="Consequence"
        confirmWord="YES"
        pending={false}
        error={null}
        needsStepUp={false}
        clientRequestId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        onConfirm={() => undefined}
        onCancel={() => undefined}
        onStepUpSuccess={() => undefined}
      />,
    );
    expect(screen.getByTestId("dangerous-action-dialog")).toHaveAttribute(
      "data-client-request-id",
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );
  });
});
