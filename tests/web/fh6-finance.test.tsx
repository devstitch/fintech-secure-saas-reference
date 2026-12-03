import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CancelNowDialog } from "@/components/finance/cancel-now-dialog";
import { ReconciliationExport } from "@/components/finance/reconciliation-export";
import { reconciliationFilename } from "@/shared/types/finance";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});

vi.mock("next/navigation", () => ({
  notFound: () => notFound(),
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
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

describe("FH6 finance console", () => {
  beforeEach(() => {
    notFound.mockClear();
    getSessionUser.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('FH6-T1 cancel-now requires step-up and typed confirmation ("CANCEL")', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: { code: "STEP_UP_REQUIRED", message: "Step-up required" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CancelNowDialog accountId="11111111-1111-4111-8111-111111111111" />);
    fireEvent.click(screen.getByTestId("cancel-now-open"));

    const submit = screen.getByTestId("cancel-now-submit");
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByTestId("cancel-now-confirm-text"), {
      target: { value: "cancel" },
    });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByTestId("cancel-now-confirm-text"), {
      target: { value: "CANCEL" },
    });
    expect(submit).not.toBeDisabled();

    fireEvent.click(submit);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/finance/customers/11111111-1111-4111-8111-111111111111/cancel-now");
    expect(String(init.method).toUpperCase()).toBe("POST");

    await waitFor(() => expect(screen.getByTestId("cancel-now-step-up")).toBeInTheDocument());
    expect(screen.getByTestId("step-up-form")).toBeInTheDocument();
  });

  it("FH6-T2 export requires step-up; file name contains no customer names", async () => {
    expect(reconciliationFilename("2030-01-01T00:00:00.000Z", "2030-01-31T23:59:59.999Z")).toBe(
      "reconciliation-2030-01-01-2030-01-31.csv",
    );
    expect(reconciliationFilename("2030-01-01T00:00:00.000Z", "2030-01-31T23:59:59.999Z")).not.toMatch(
      /ada|customer|example\.test/i,
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: { code: "STEP_UP_REQUIRED", message: "Step-up required" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ReconciliationExport />);
    expect(screen.getByTestId("export-policy-banner")).toHaveTextContent(
      "This export contains financial data — handle per policy",
    );

    fireEvent.change(screen.getByTestId("export-from"), { target: { value: "2030-01-01" } });
    fireEvent.change(screen.getByTestId("export-to"), { target: { value: "2030-01-31" } });
    fireEvent.click(screen.getByTestId("export-submit"));
    fireEvent.click(screen.getByTestId("export-confirm"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/finance/exports/reconciliation");
    expect(String(init.method).toUpperCase()).toBe("POST");

    await waitFor(() => expect(screen.getByTestId("export-step-up")).toBeInTheDocument());
    expect(screen.getByTestId("step-up-form")).toBeInTheDocument();

    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:export-test",
      revokeObjectURL: () => undefined,
    });

    // Next calls: step-up OK, then CSV download.
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === "content-disposition"
              ? 'attachment; filename="reconciliation-2030-01-01-2030-01-31.csv"'
              : null,
        },
        blob: async () => new Blob(["invoice_id\n"], { type: "text/csv" }),
      });

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: "pw" } });
    fireEvent.change(screen.getByLabelText(/Authentication code/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirm identity/i }));

    await waitFor(() => expect(screen.getByTestId("export-filename")).toBeInTheDocument());
    const filename = screen.getByTestId("export-filename").textContent ?? "";
    expect(filename).toMatch(/reconciliation-2030-01-01-2030-01-31\.csv/);
    expect(filename).not.toMatch(/ada|customer|example\.test/i);
  });

  it("FH6-T4 Finance pages not reachable by Support/Customer/Admin (Not Found)", async () => {
    const { requireRole } = await import("@/server/auth/get-session-user");
    const actors = [
      {
        id: "u1",
        email: "a@example.test",
        displayName: "A",
        role: "SUPPORT" as const,
        isActive: true,
        mfaCompletedAt: new Date(),
        stepUpAt: null,
        sessionId: "s1",
      },
      {
        id: "u2",
        email: "b@example.test",
        displayName: "B",
        role: "CUSTOMER" as const,
        isActive: true,
        mfaCompletedAt: null,
        stepUpAt: null,
        sessionId: "s2",
      },
      {
        id: "u3",
        email: "c@example.test",
        displayName: "C",
        role: "ADMIN" as const,
        isActive: true,
        mfaCompletedAt: new Date(),
        stepUpAt: null,
        sessionId: "s3",
      },
    ];

    for (const actor of actors) {
      notFound.mockClear();
      expect(() => requireRole(actor as never, ["FINANCE"])).toThrow(/NEXT_NOT_FOUND/);
      expect(notFound).toHaveBeenCalled();

      getSessionUser.mockResolvedValue(actor);
      const { default: FinanceLayout } = await import("@/app/(finance)/layout");
      await expect(
        FinanceLayout({ children: <div data-testid="finance-child">secret</div> }),
      ).rejects.toThrow(/NEXT_NOT_FOUND/);
    }
  });
});
