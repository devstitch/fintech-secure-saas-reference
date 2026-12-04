import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertSafeDocumentTitle,
  assertSafeStorageKey,
  findExposureCanaries,
} from "@/client/exposure";
import { BillingOverview } from "@/components/billing/billing-overview";
import { CustomerLookup } from "@/components/support/customer-lookup";
import { SupportCustomerDetail } from "@/components/support/support-customer-detail";
import { EntitlementOverrideForm } from "@/components/admin/entitlement-override-form";
import {
  ADMIN_ACCOUNT_KEYS,
  ADMIN_FORBIDDEN_KEYS,
  CUSTOMER_BILLING_KEYS,
  SUPPORT_CUSTOMER_KEYS,
  SUPPORT_FORBIDDEN_KEYS,
  assertKeysAbsent,
  assertKeysAllowed,
  topLevelKeys,
} from "@/shared/dto-allowlists";
import type { CustomerBillingView } from "@/shared/types/billing";
import type { SupportCustomerView } from "@/shared/types/support";

const root = path.resolve(__dirname, "../..");

const CANARIES = [
  "NPI-CANARY-NAME",
  "npi.canary@sec.example.test",
  // Assembled at runtime so no card-shaped literal sits in the repo (FT-28).
  ["4242", "4242", "4242", "4242"].join(""),
  // All-x dummies pass check:repo; still enough shape to catch a client leak.
  "sk_live_xxxxxxxxxxxxxxx",
  "rk_live_xxxxxxxxxxxxxxx",
  "whsec_xxxxxxxxxxxxxxx",
  "STRIPE_SECRET_KEY",
] as const;

function billingFixture(): CustomerBillingView {
  return {
    entitlement: "ACTIVE",
    graceUntil: null,
    paymentFailure: null,
    card: { brand: "visa", last4: "4242", expMonth: 4, expYear: 2028 },
    subscription: {
      status: "active",
      planCode: "pro",
      planName: "Pro",
      currentPeriodEnd: "2030-02-01T00:00:00.000Z",
      cancelAtPeriodEnd: false,
    },
  };
}

function supportFixture(): SupportCustomerView {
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
    kycStatus: "verified",
    invoices: [{ id: "inv_1", status: "paid", date: "2030-01-01T00:00:00.000Z" }],
  };
}

function runNodeScript(script: string, args: string[]): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, [script, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
    });
    return { code: 0, out };
  } catch (e) {
    const err = e as { status?: number; stdout?: string; stderr?: string };
    return { code: err.status ?? 1, out: `${err.stdout ?? ""}${err.stderr ?? ""}` };
  }
}

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    entries() {
      return store.entries();
    },
  };
}

describe("FH11 client exposure hardening", () => {
  const localStore = memoryStorage();
  const sessionStore = memoryStorage();

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStore.clear();
    sessionStore.clear();
  });

  it("FH11-T1 (FT-26) canary scan of console/storage after journeys → none", async () => {
    Object.defineProperty(window, "localStorage", { configurable: true, value: localStore });
    Object.defineProperty(window, "sessionStorage", { configurable: true, value: sessionStore });

    const consoleBlob: string[] = [];
    for (const method of ["log", "info", "debug", "warn", "error"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        consoleBlob.push(args.map(String).join(" "));
      });
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ results: [] }),
      })),
    );

    render(<BillingOverview initialBilling={billingFixture()} initialInvoices={[]} />);
    expect(screen.getByTestId("billing-overview")).toBeInTheDocument();

    render(<CustomerLookup />);
    fireEvent.change(screen.getByTestId("lookup-query"), {
      target: { value: "ada@example.test" },
    });
    fireEvent.click(screen.getByTestId("lookup-submit"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());

    render(<SupportCustomerDetail customer={supportFixture()} />);

    // Journeys must not write financial keys to storage or titles.
    expect(() => assertSafeDocumentTitle(document.title || "Billing")).not.toThrow();
    expect(() => assertSafeStorageKey("theme")).not.toThrow();
    expect(() => assertSafeStorageKey("billing-card")).toThrow(/financial keys/i);

    const storageBlob = [...localStore.entries(), ...sessionStore.entries()].flat().join(" ");

    const hits = findExposureCanaries(
      `${consoleBlob.join(" ")}\n${storageBlob}\n${document.title}\n${window.location.href}`,
      CANARIES,
    );
    expect(hits).toEqual([]);
  });

  it("FH11-T2 (FT-27) RSC/client props per role contain only DTO fields", () => {
    const customerProps = topLevelKeys(billingFixture());
    expect(assertKeysAllowed(customerProps, CUSTOMER_BILLING_KEYS)).toEqual([]);

    const supportProps = topLevelKeys(supportFixture());
    expect(assertKeysAllowed(supportProps, SUPPORT_CUSTOMER_KEYS)).toEqual([]);
    expect(assertKeysAbsent(supportProps, SUPPORT_FORBIDDEN_KEYS)).toEqual([]);

    const adminProps = {
      accountId: "a",
      legalName: "n",
      email: "e@example.test",
      entitlement: "ACTIVE",
      kycStatus: "verified",
      overrideState: null,
      overrideExpiresAt: null,
    };
    expect(assertKeysAllowed(topLevelKeys(adminProps), ADMIN_ACCOUNT_KEYS)).toEqual([]);
    expect(assertKeysAbsent(topLevelKeys(adminProps), ADMIN_FORBIDDEN_KEYS)).toEqual([]);

    // Page sources must not pass whole polluted objects with finance fields to Admin UI.
    const adminPage = fs.readFileSync(
      path.join(root, "src/app/(admin)/admin/accounts/[id]/page.tsx"),
      "utf8",
    );
    expect(adminPage).toContain("accountId={account.accountId}");
    expect(adminPage).not.toMatch(/account=\{account\}/);
    expect(adminPage).not.toMatch(/billingAddress|amountDueCents|hostedInvoiceUrl/);

    const bannerSource = fs.readFileSync(
      path.join(root, "src/components/billing/entitlement-banner.tsx"),
      "utf8",
    );
    expect(bannerSource).not.toMatch(/CustomerBillingView/);
    expect(bannerSource).toMatch(/entitlement:/);

    // Render Admin with only allowlisted props (no card/amount fields possible).
    render(
      <EntitlementOverrideForm
        accountId={adminProps.accountId}
        legalName={adminProps.legalName}
        email={adminProps.email}
        entitlement={adminProps.entitlement}
        kycStatus={adminProps.kycStatus}
        overrideState={adminProps.overrideState}
        overrideExpiresAt={adminProps.overrideExpiresAt}
      />,
    );
    expect(screen.getByTestId("admin-account-page").innerHTML).not.toContain("4242");
    expect(screen.getByTestId("admin-account-page").innerHTML).not.toContain("billingAddress");
  });

  it('FH11-T3 (FT-28) check-bundle passes; fails on fixture with "rk_live_x" and a Luhn number', () => {
    const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), "fh11-bundle-clean-"));
    const badDir = fs.mkdtempSync(path.join(os.tmpdir(), "fh11-bundle-bad-"));
    try {
      fs.writeFileSync(path.join(cleanDir, "chunk.js"), "export const ok = true;\n");
      const clean = runNodeScript("scripts/check-bundle.mjs", [cleanDir]);
      expect(clean.code, clean.out).toBe(0);

      // Assemble forbidden values at runtime so they never sit as literals in the test file.
      const rk = ["rk", "live", "Ab3Cd5Ef7Gh9JkLm"].join("_");
      const pan = ["4242", "4242", "4242", "4242"].join("");
      fs.writeFileSync(
        path.join(badDir, "leak.js"),
        `export const k=${JSON.stringify(rk)}; export const c=${JSON.stringify(pan)};\n`,
      );
      const bad = runNodeScript("scripts/check-bundle.mjs", [badDir]);
      expect(bad.code, bad.out).toBe(1);
      expect(bad.out).toMatch(/stripe_secret_key_value|LUHN_CARD/);
      expect(bad.out).not.toContain(pan);
      expect(bad.out).not.toContain("Ab3Cd5Ef7Gh9JkLm");

      const shots = runNodeScript("scripts/check-screenshots.mjs", []);
      expect(shots.code, shots.out).toBe(0);
    } finally {
      fs.rmSync(cleanDir, { recursive: true, force: true });
      fs.rmSync(badDir, { recursive: true, force: true });
    }
  });
});
