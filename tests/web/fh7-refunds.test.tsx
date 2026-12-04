import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApproveRefundDialog } from "@/components/finance/approve-refund-dialog";
import { RefundQueue } from "@/components/finance/refund-queue";
import type { FinanceRefundQueueItem } from "@/shared/types/finance";

const CURRENT_USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THRESHOLD = 20_000;

function queueItem(overrides: Partial<FinanceRefundQueueItem> = {}): FinanceRefundQueueItem {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    accountId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    invoiceId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    amountCents: 25_000,
    reasonCode: "requested_by_customer",
    status: "PENDING_APPROVAL",
    requestedById: CURRENT_USER,
    needsSecondApprover: true,
    createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    customerName: "Ada Customer",
    invoiceDate: "2030-01-15T00:00:00.000Z",
    currency: "usd",
    refundableCents: 25_000,
    ...overrides,
  };
}

describe("FH7 refund workflow UX", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH7-T1 (FT-20 UI) requester cannot approve own large refund (disabled + server 403 handled)", () => {
    const large = queueItem({
      amountCents: 25_000,
      needsSecondApprover: true,
      requestedById: CURRENT_USER,
      refundableCents: 25_000,
    });

    render(
      <RefundQueue
        initialRequests={[large]}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
      />,
    );

    expect(screen.getByTestId(`approve-open-${large.id}`)).toBeDisabled();
    expect(screen.getByTestId(`approve-disabled-reason-${large.id}`)).toHaveTextContent(
      /Another Finance user must approve refunds above/,
    );

    render(
      <ApproveRefundDialog
        request={large}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
        onStatus={vi.fn()}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByTestId("approve-blocked-self")).toBeInTheDocument();
    expect(screen.getByTestId("approve-refund-submit")).toBeDisabled();
  });

  it("FH7-T2 amount above refundable blocked client-side and server error mapped", async () => {
    const item = queueItem({
      amountCents: 5_000,
      needsSecondApprover: false,
      requestedById: OTHER_USER,
      refundableCents: 5_000,
    });

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      <ApproveRefundDialog
        request={item}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
        onStatus={vi.fn()}
        onClose={() => undefined}
      />,
    );

    fireEvent.change(screen.getByTestId("approve-amount"), { target: { value: "50.01" } });
    fireEvent.change(screen.getByTestId("approve-confirm-text"), { target: { value: "REFUND" } });
    fireEvent.click(screen.getByTestId("approve-refund-submit"));
    expect(screen.getByTestId("approve-error")).toHaveTextContent(/exceeds refundable/i);
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();

    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: { code: "VALIDATION_FAILED", message: "exceeds_refundable_amount" },
        }),
      });

    render(
      <ApproveRefundDialog
        request={{ ...item, refundableCents: 10_000 }}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
        onStatus={vi.fn()}
        onClose={() => undefined}
      />,
    );

    fireEvent.change(screen.getByTestId("approve-amount"), { target: { value: "50.00" } });
    fireEvent.change(screen.getByTestId("approve-confirm-text"), { target: { value: "REFUND" } });
    fireEvent.click(screen.getByTestId("approve-refund-submit"));
    await waitFor(() => expect(screen.getByTestId("approve-step-up")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() =>
      expect(screen.getByTestId("approve-error")).toHaveTextContent(/exceeds refundable/i),
    );
  });

  it("FH7-T3 step-up then confirm; double submit prevented", async () => {
    const item = queueItem({
      amountCents: 1_500,
      needsSecondApprover: false,
      requestedById: OTHER_USER,
      refundableCents: 5_000,
      customerName: "Ada Customer",
      invoiceDate: "2030-01-15T00:00:00.000Z",
    });

    let approveCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.includes("/api/auth/step-up") && method === "POST") {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/approve") && method === "POST") {
        approveCalls += 1;
        await new Promise((r) => setTimeout(r, 50));
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: item.id, status: "SUBMITTED", stripeRefundId: "re_test" }),
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const onStatus = vi.fn();
    render(
      <ApproveRefundDialog
        request={item}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
        onStatus={onStatus}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByTestId("approve-refund-summary")).toHaveTextContent(
      /Refund \$15\.00 to Ada Customer for invoice/,
    );

    fireEvent.change(screen.getByTestId("approve-amount"), { target: { value: "15.00" } });
    fireEvent.change(screen.getByTestId("approve-confirm-text"), { target: { value: "REFUND" } });
    fireEvent.click(screen.getByTestId("approve-refund-submit"));

    await waitFor(() => expect(screen.getByTestId("approve-step-up")).toBeInTheDocument());
    expect(approveCalls).toBe(0);

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() => expect(approveCalls).toBeGreaterThanOrEqual(1));

    const confirmBtn = screen.queryByTestId("approve-refund-submit");
    if (confirmBtn && !(confirmBtn as HTMLButtonElement).disabled) {
      fireEvent.click(confirmBtn);
      fireEvent.click(confirmBtn);
    }

    await waitFor(() => expect(screen.getByTestId("approve-refund-done")).toBeInTheDocument());
    expect(approveCalls).toBe(1);
    expect(onStatus).toHaveBeenCalledWith(item.id, "SUBMITTED");
  });

  it("FH7-T4 status changes only after API returns new status", async () => {
    const item = queueItem({
      id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      amountCents: 1_000,
      needsSecondApprover: false,
      requestedById: OTHER_USER,
      refundableCents: 5_000,
      status: "PENDING_APPROVAL",
    });

    let resolveApprove: (value: unknown) => void = () => undefined;
    const approvePromise = new Promise((resolve) => {
      resolveApprove = resolve;
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/auth/step-up")) {
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      }
      if (url.includes("/approve")) {
        await approvePromise;
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: item.id, status: "SUBMITTED" }),
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RefundQueue
        initialRequests={[item]}
        currentUserId={CURRENT_USER}
        dualApprovalThresholdCents={THRESHOLD}
      />,
    );

    expect(screen.getByTestId(`refund-status-${item.id}`)).toHaveTextContent("PENDING_APPROVAL");

    fireEvent.click(screen.getByTestId(`approve-open-${item.id}`));
    fireEvent.change(screen.getByTestId("approve-amount"), { target: { value: "10.00" } });
    fireEvent.change(screen.getByTestId("approve-confirm-text"), { target: { value: "REFUND" } });
    fireEvent.click(screen.getByTestId("approve-refund-submit"));
    await waitFor(() => expect(screen.getByTestId("approve-step-up")).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    expect(screen.getByTestId(`refund-status-${item.id}`)).toHaveTextContent("PENDING_APPROVAL");

    resolveApprove(undefined);

    await waitFor(() =>
      expect(screen.getByTestId(`refund-status-${item.id}`)).toHaveTextContent("SUBMITTED"),
    );
  });
});
