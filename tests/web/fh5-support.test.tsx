import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerLookup } from "@/components/support/customer-lookup";
import { RefundRequestForm, parseDollarsToCents } from "@/components/support/refund-request-form";
import { SupportCustomerDetail } from "@/components/support/support-customer-detail";
import type { SupportCustomerView } from "@/shared/types/support";

const root = path.resolve(__dirname, "../..");

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/navigation", () => ({
  notFound: () => notFound(),
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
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

const CANARIES = {
  amount: "$49.00",
  amountCents: "amountDueCents",
  address: "1 Example St",
  invoiceUrl: "https://invoice.stripe.com/i/canary-test",
};

function supportFixture(overrides: Partial<SupportCustomerView> = {}): SupportCustomerView {
  return {
    accountId: "11111111-1111-4111-8111-111111111111",
    legalName: "Ada Customer",
    email: "ada@example.test",
    entitlement: "ACTIVE",
    graceUntil: null,
    subscription: {
      status: "active",
      planCode: "pro",
      planName: "Pro",
      currentPeriodEnd: "2030-02-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
    },
    paymentStatus: { status: "paid", failureReason: null },
    card: { brand: "visa", last4: "4242" },
    kycStatus: "PASSED",
    invoices: [
      { id: "22222222-2222-4222-8222-222222222222", status: "paid", date: "2030-01-01T00:00:00.000Z" },
    ],
    ...overrides,
  };
}

describe("FH5 support console", () => {
  beforeEach(() => {
    notFound.mockClear();
    getSessionUser.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("FH5-T1 (FT-18) Support page HTML/RSC contains no invoice amount history, billing address or invoice URLs", () => {
    // Even if finance canaries appear on a mistaken object, SupportCustomerDetail must not render them.
    const polluted = {
      ...supportFixture(),
      billingAddress: { line1: CANARIES.address },
      amountDueCents: 4900,
      hostedInvoiceUrl: CANARIES.invoiceUrl,
      invoices: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          status: "paid",
          date: "2030-01-01T00:00:00.000Z",
          amountDueCents: 4900,
          hostedInvoiceUrl: CANARIES.invoiceUrl,
        },
      ],
    } as unknown as SupportCustomerView;

    const { container } = render(<SupportCustomerDetail customer={polluted} />);
    const html = container.innerHTML;

    expect(html).not.toContain(CANARIES.amount);
    expect(html).not.toContain(CANARIES.address);
    expect(html).not.toContain(CANARIES.invoiceUrl);
    expect(html).not.toContain(CANARIES.amountCents);
    expect(html).not.toContain("hostedInvoiceUrl");
    expect(html).not.toContain("billingAddress");
    expect(screen.queryByRole("link", { name: /view invoice/i })).toBeNull();
    expect(screen.getByTestId("support-invoice-table")).toBeInTheDocument();
    expect(screen.getByTestId("support-card")).toHaveTextContent("Visa •••• 4242");

    const supportFiles = [
      "src/components/support/support-customer-detail.tsx",
      "src/components/support/customer-lookup.tsx",
      "src/components/support/refund-request-form.tsx",
      "src/components/support/troubleshooting-panel.tsx",
      "src/app/(support)/support/page.tsx",
      "src/app/(support)/support/customers/[id]/page.tsx",
      "src/server/queries/support.ts",
      "src/shared/types/support.ts",
    ];
    for (const rel of supportFiles) {
      const text = fs.readFileSync(path.join(root, rel), "utf8");
      expect(text, rel).not.toMatch(/billingAddress|hostedInvoiceUrl|amountDueCents|amountPaidCents/);
      expect(text, rel).not.toContain(CANARIES.invoiceUrl);
      expect(text, rel).not.toContain(CANARIES.address);
    }
  });

  it("FH5-T2 search terms never appear in URL/history/console", async () => {
    const secretEmail = "secret-lookup@example.test";
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const consoleDebug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const pushState = vi.fn();
    const replaceState = vi.fn();
    vi.spyOn(window.history, "pushState").mockImplementation(pushState);
    vi.spyOn(window.history, "replaceState").mockImplementation(replaceState);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            accountId: "11111111-1111-4111-8111-111111111111",
            legalName: "Ada Customer",
            maskedEmail: "s****************@example.test",
            entitlement: "ACTIVE",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CustomerLookup />);
    fireEvent.change(screen.getByTestId("lookup-query"), { target: { value: secretEmail } });
    fireEvent.click(screen.getByTestId("lookup-submit"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/support/customers/search");
    expect(String(init.method).toUpperCase()).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ email: secretEmail });

    expect(window.location.href).not.toContain(secretEmail);
    expect(String(window.location.search ?? "")).not.toContain("secret-lookup");
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();

    const logged = [...consoleSpy.mock.calls, ...consoleInfo.mock.calls, ...consoleDebug.mock.calls]
      .flat()
      .map(String)
      .join(" ");
    expect(logged).not.toContain(secretEmail);
  });

  it('FH5-T3 refund request form submits a request, never an approval; success says "Sent to Finance for approval"', async () => {
    expect(parseDollarsToCents("49.00")).toBe(4900);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: "rr-1", status: "PENDING_APPROVAL", amountCents: 4900 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RefundRequestForm
        accountId="11111111-1111-4111-8111-111111111111"
        invoices={[
          {
            id: "22222222-2222-4222-8222-222222222222",
            status: "paid",
            date: "2030-01-01T00:00:00.000Z",
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId("refund-request-open"));
    expect(screen.getByTestId("refund-request-form")).toHaveTextContent("not an approval");

    fireEvent.change(screen.getByTestId("refund-amount"), { target: { value: "49.00" } });
    fireEvent.click(screen.getByTestId("refund-request-submit"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "/api/support/customers/11111111-1111-4111-8111-111111111111/refund-requests",
    );
    expect(String(init.method).toUpperCase()).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      invoiceId: "22222222-2222-4222-8222-222222222222",
      amountCents: 4900,
      reasonCode: "requested_by_customer",
    });
    expect(url).not.toMatch(/approve|reject|execute/i);

    await waitFor(() =>
      expect(screen.getByTestId("refund-request-success")).toHaveTextContent(
        "Sent to Finance for approval",
      ),
    );
  });

  it("FH5-T4 Support role cannot reach /finance/* (Not Found)", async () => {
    const { requireRole } = await import("@/server/auth/get-session-user");
    const supportUser = {
      id: "user-support",
      email: "support@example.test",
      displayName: "Sam Support",
      role: "SUPPORT" as const,
      isActive: true,
      mfaCompletedAt: new Date(),
      stepUpAt: null,
      sessionId: "sess-support",
    };

    expect(() => requireRole(supportUser as never, ["FINANCE"])).toThrow(/NEXT_NOT_FOUND/);
    expect(notFound).toHaveBeenCalled();

    getSessionUser.mockResolvedValue(supportUser);
    const { default: FinanceLayout } = await import("@/app/(finance)/layout");
    await expect(
      FinanceLayout({ children: <div data-testid="finance-child">secret</div> }),
    ).rejects.toThrow(/NEXT_NOT_FOUND/);
  });
});
