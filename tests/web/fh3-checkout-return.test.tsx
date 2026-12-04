import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CheckoutSuccessClient,
  type SubscriptionPollResponse,
} from "@/components/billing/checkout-success-client";
import BillingCancelPage from "@/app/(customer)/billing/cancel/page";

describe("FH3 checkout return pages", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH3-T1 (FT-13) fake session_id shows activating and never paid features unless ACTIVE", async () => {
    const fetchSubscription = vi
      .fn<() => Promise<SubscriptionPollResponse>>()
      .mockResolvedValue({ entitlement: "NONE" });

    render(
      <CheckoutSuccessClient
        returningFromStripe
        pollIntervalMs={40}
        pollMaxMs={400}
        fetchSubscription={fetchSubscription}
      />,
    );

    expect(screen.getByTestId("returning-from-stripe")).toHaveTextContent("Returning from Stripe.");
    expect(screen.getByTestId("activating-state")).toHaveTextContent(
      "Payment received — activating your plan…",
    );
    expect(screen.queryByTestId("paid-features")).toBeNull();

    await waitFor(() => expect(fetchSubscription.mock.calls.length).toBeGreaterThan(0));
    expect(screen.queryByTestId("paid-features")).toBeNull();
    expect(screen.queryByTestId("active-state")).toBeNull();
  });

  it("FH3-T2 polling stops after ACTIVE or timeout", async () => {
    const fetchActive = vi
      .fn<() => Promise<SubscriptionPollResponse>>()
      .mockResolvedValueOnce({ entitlement: "PENDING_ACTIVATION" })
      .mockResolvedValueOnce({ entitlement: "ACTIVE" });

    const { unmount } = render(
      <CheckoutSuccessClient
        pollIntervalMs={25}
        pollMaxMs={2_000}
        fetchSubscription={fetchActive}
      />,
    );

    await waitFor(() => expect(screen.getByTestId("active-state")).toBeInTheDocument());
    expect(screen.getByTestId("paid-features")).toBeInTheDocument();
    const callsAfterActive = fetchActive.mock.calls.length;
    await new Promise((r) => setTimeout(r, 100));
    expect(fetchActive.mock.calls.length).toBe(callsAfterActive);
    unmount();

    const fetchPending = vi
      .fn<() => Promise<SubscriptionPollResponse>>()
      .mockResolvedValue({ entitlement: "PENDING_ACTIVATION" });

    render(
      <CheckoutSuccessClient
        pollIntervalMs={30}
        pollMaxMs={120}
        fetchSubscription={fetchPending}
      />,
    );

    await waitFor(
      () => expect(screen.getByTestId("timeout-state")).toBeInTheDocument(),
      { timeout: 2_000 },
    );
    const callsAtTimeout = fetchPending.mock.calls.length;
    await new Promise((r) => setTimeout(r, 150));
    expect(fetchPending.mock.calls.length).toBe(callsAtTimeout);
  });

  it("FH3-T3 no request from the page includes session_id to a mutating endpoint", async () => {
    const requests: Array<{ url: string; method: string; body: string }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? init.body : "";
      requests.push({ url, method, body });
      return {
        ok: true,
        status: 200,
        json: async () => ({ entitlement: "PENDING_ACTIVATION" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <CheckoutSuccessClient returningFromStripe pollIntervalMs={25} pollMaxMs={100} />,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    for (const req of requests) {
      expect(req.url).not.toMatch(/session_id/i);
      expect(req.body).not.toMatch(/session_id/i);
      expect(req.method).toBe("GET");
      expect(req.url).toContain("/api/billing/subscription");
    }
  });

  it("FH3 cancel page is neutral and links back to pricing", () => {
    render(<BillingCancelPage />);
    expect(screen.getByTestId("checkout-cancel")).toHaveTextContent("Checkout cancelled");
    expect(screen.getByTestId("checkout-cancel")).toHaveTextContent("No payment was taken");
    expect(screen.getByRole("link", { name: "Back to pricing" })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });
});
