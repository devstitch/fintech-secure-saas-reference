import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BillingOverview } from "@/components/billing/billing-overview";
import { CardDisplay } from "@/components/billing/card-display";
import { CancelSubscriptionDialog } from "@/components/billing/cancel-subscription-dialog";
import { EntitlementBanner } from "@/components/billing/entitlement-banner";
import { ENTITLEMENT_STATES, type CustomerBillingView } from "@/shared/types/billing";

const root = path.resolve(__dirname, "../..");

function billingFixture(
  entitlement: string,
  overrides: Partial<CustomerBillingView> = {},
): CustomerBillingView {
  return {
    entitlement,
    graceUntil: entitlement === "GRACE" ? "2030-01-15T00:00:00.000Z" : null,
    paymentFailure:
      entitlement === "GRACE" || entitlement === "SUSPENDED"
        ? "Your card was declined."
        : null,
    card: {
      brand: "visa",
      last4: "4242",
      expMonth: 4,
      expYear: 2028,
    },
    subscription: {
      status: "active",
      planCode: "pro",
      planName: "Pro",
      currentPeriodEnd: "2030-02-01T00:00:00.000Z",
      cancelAtPeriodEnd: entitlement === "CANCELS_AT_PERIOD_END",
    },
    ...overrides,
  };
}

describe("FH4 customer billing page", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH4-T1 each entitlement state renders the right banner/actions (7 states)", () => {
    for (const state of ENTITLEMENT_STATES) {
      const { unmount } = render(
        <BillingOverview initialBilling={billingFixture(state)} initialInvoices={[]} />,
      );

      expect(screen.getByTestId("entitlement-badge")).toHaveAttribute(
        "data-entitlement",
        state,
      );

      if (state === "ACTIVE") {
        expect(screen.queryByTestId("entitlement-banner")).toBeNull();
        expect(screen.getByTestId("cancel-open")).toBeInTheDocument();
      } else if (state === "GRACE") {
        const banner = screen.getByTestId("entitlement-banner");
        expect(banner).toHaveAttribute("data-banner", "GRACE");
        expect(banner).toHaveTextContent("Your last payment failed");
        expect(within(banner).getByTestId("portal-button")).toBeInTheDocument();
      } else if (state === "SUSPENDED") {
        const banner = screen.getByTestId("entitlement-banner");
        expect(banner).toHaveAttribute("data-banner", "SUSPENDED");
        expect(within(banner).getByTestId("portal-button")).toBeInTheDocument();
      } else if (state === "CANCELS_AT_PERIOD_END") {
        const banner = screen.getByTestId("entitlement-banner");
        expect(banner).toHaveAttribute("data-banner", "CANCELS_AT_PERIOD_END");
        expect(banner).toHaveTextContent("Access until");
        expect(within(banner).getByTestId("reactivate-button")).toBeInTheDocument();
      } else if (state === "PENDING_ACTIVATION") {
        expect(screen.getByTestId("entitlement-banner")).toHaveAttribute(
          "data-banner",
          "PENDING_ACTIVATION",
        );
      } else if (state === "NONE" || state === "CANCELLED") {
        expect(screen.getByTestId("entitlement-banner")).toHaveAttribute(
          "data-banner",
          state,
        );
        expect(screen.queryByTestId("cancel-open")).toBeNull();
      }

      unmount();
    }
  });

  it("FH4-T2 card display shows only brand/last4/exp; no other card fields in DOM/RSC", () => {
    const { container } = render(
      <CardDisplay card={{ brand: "visa", last4: "4242", expMonth: 4, expYear: 2028 }} />,
    );
    expect(screen.getByTestId("card-display")).toHaveTextContent(
      "Visa •••• 4242, expires 04/28",
    );
    const html = container.innerHTML.toLowerCase();
    expect(html).not.toMatch(new RegExp(`cvc|cvv|pan|cardnumber|track|${["4242", "4242", "4242", "4242"].join("")}`));
    expect(html).not.toContain("expmonth");
    expect(html).not.toContain("expyear");

    // Source scan: CardDisplay module only accepts brand/last4/exp.
    const source = fs.readFileSync(
      path.join(root, "src/components/billing/card-display.tsx"),
      "utf8",
    );
    expect(source).toMatch(/brand/);
    expect(source).toMatch(/last4/);
    expect(source).not.toMatch(/cvc|cvv|pan|fingerprint|wallet/i);
  });

  it("FH4-T3 cancel requires confirmation; double submit prevented", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ status: "cancellation_requested" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CancelSubscriptionDialog periodEnd="2030-02-01T00:00:00.000Z" />);
    expect(screen.queryByTestId("cancel-dialog")).toBeNull();

    fireEvent.click(screen.getByTestId("cancel-open"));
    expect(screen.getByTestId("cancel-dialog")).toBeInTheDocument();

    const confirm = screen.getByTestId("cancel-confirm");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("cancel-done")).toBeInTheDocument());

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ reasonCode: "not_needed" });
  });

  it("FH4-T4 (FT-17 UI) no way to request another account's billing (no account IDs in client)", () => {
    const billingFiles = [
      "src/components/billing/billing-overview.tsx",
      "src/components/billing/cancel-subscription-dialog.tsx",
      "src/components/billing/portal-button.tsx",
      "src/components/billing/reactivate-button.tsx",
      "src/app/(customer)/billing/page.tsx",
    ];

    for (const rel of billingFiles) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      expect(text).not.toMatch(/accountId/);
      expect(text).not.toMatch(/\/api\/billing\/[^"'\s]*\$\{/);
      expect(text).not.toMatch(/searchParams.*account/i);
    }

    render(
      <BillingOverview
        initialBilling={billingFixture("ACTIVE")}
        initialInvoices={[
          {
            id: "inv-1",
            date: "2030-01-01T00:00:00.000Z",
            periodStart: "2030-01-01T00:00:00.000Z",
            periodEnd: "2030-02-01T00:00:00.000Z",
            amountDueCents: 4900,
            amountPaidCents: 4900,
            currency: "usd",
            status: "paid",
            hostedInvoiceUrl: "https://invoice.stripe.com/i/test",
          },
        ]}
      />,
    );

    expect(screen.getByTestId("billing-overview").innerHTML).not.toMatch(/acc[_-]/i);
    expect(screen.getByRole("link", { name: "View invoice" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
  });

  it("FH4-T5 (FT-15/16) failed payment → grace banner → portal update path", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign, href: "http://localhost:3000/billing" },
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.includes("/api/billing/portal-session") && method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ url: "https://billing.stripe.com/p/session/test" }),
        };
      }
      if (url.includes("/api/billing/subscription") && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => billingFixture("ACTIVE", { paymentFailure: null, graceUntil: null }),
        };
      }
      return { ok: false, status: 500, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { rerender } = render(
      <div>
        <EntitlementBanner
          entitlement="GRACE"
          graceUntil="2030-01-15T00:00:00.000Z"
          periodEnd={null}
          paymentFailure="Your card was declined."
        />
      </div>,
    );

    expect(screen.getByTestId("entitlement-banner")).toHaveAttribute("data-banner", "GRACE");
    fireEvent.click(screen.getByRole("button", { name: "Update payment method" }));

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("https://billing.stripe.com/p/session/test"),
    );

    // After portal update, server reports ACTIVE — grace banner gone.
    rerender(
      <BillingOverview initialBilling={billingFixture("ACTIVE")} initialInvoices={[]} />,
    );
    expect(screen.queryByTestId("entitlement-banner")).toBeNull();
    expect(screen.getByTestId("entitlement-badge")).toHaveAttribute(
      "data-entitlement",
      "ACTIVE",
    );
  });
});
