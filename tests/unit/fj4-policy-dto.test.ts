import { describe, expect, it } from "vitest";
import {
  ACCESS_MATRIX,
  ACTIONS,
  ROLES,
  STEP_UP_ACTIONS,
  can,
  canAny,
  isFinancialEventType,
  requiresStepUp,
  type Action,
  type Role,
} from "@/server/policy";
import {
  friendlyFailure,
  maskEmail,
  toAdminAccountRef,
  toCustomerBillingView,
  toCustomerInvoiceList,
  toFinanceCustomerView,
  toLookupResult,
  toSupportCustomerView,
} from "@/server/dto/billing";
import type { AccountView } from "@/server/repos/accounts.repo";

const U = (role: Role, id = `${role.toLowerCase()}-1`) => ({ id, role });
const OWN = (u: { id: string }) => ({ ownerUserId: u.id });

/**
 * docs/fintech/07 §2, typed out by hand (NOT read from ACCESS_MATRIX), so a wrong rule in the
 * code fails here. C=customer (own), S=support, F=finance, A=admin; "c" = conditional.
 */
const EXPECTED: Record<Action, string> = {
  "account:read-own": "C",
  "checkout:create": "C",
  "billing:portal": "C",
  "subscription:reactivate": "C",
  "kyc:start": "C",
  "customer:lookup": "SFA",
  "customer:read-identity": "CSFA",
  "billing:read-address": "CF",
  "subscription:read": "CSFA",
  "payment:read-status": "CSF",
  "billing:view-display-card": "CSF",
  "invoice:list-status": "CSF",
  "invoice:list-amounts": "CF",
  "invoice:download": "CF",
  "kyc:read-status": "CSFA",
  "subscription:cancel-at-period-end": "CSF",
  "subscription:cancel-now": "F",
  "refund:request": "SF",
  "refund:approve": "f",
  "dispute:read": "F",
  "export:reconciliation": "F",
  "webhook:read": "fA",
  "webhook:replay": "A",
  "webhook:recover": "A",
  "kyc:review": "A",
  "user:manage": "a",
  "access-review:export": "A",
  "audit:read": "fA",
  "entitlement:override": "A",
};
const LETTER: Record<Role, string> = { CUSTOMER: "c", SUPPORT: "s", FINANCE: "f", ADMIN: "a" };

describe("FJ4 policy (docs/fintech/07)", () => {
  it("FJ4-T1 full matrix: every role × every action matches docs/fintech/07 §2", () => {
    expect(Object.keys(ACCESS_MATRIX).sort()).toEqual([...ACTIONS].sort());
    expect(Object.keys(EXPECTED).sort()).toEqual([...ACTIONS].sort());
    const permissiveCtx = {
      refund: { requestedById: "someone-else", amountCents: 100, dualApprovalThresholdCents: 20000 },
      webhookEventType: "invoice.paid",
      auditAction: "refund_created",
      targetUserId: "another-user",
    };
    for (const action of ACTIONS) {
      for (const role of ROLES) {
        const user = U(role);
        // eslint-disable-next-line security/detect-object-injection -- typed constant tables
        const spec = EXPECTED[action];
        // eslint-disable-next-line security/detect-object-injection -- typed constant tables
        const letter = LETTER[role];
        const expected = spec.includes(letter.toUpperCase()) || spec.includes(letter);
        // Most permissive legitimate inputs: own resource + satisfied conditions.
        expect(can(user, action, OWN(user), permissiveCtx), `${role} ${action}`).toBe(expected);
        expect(canAny(user, action), `${role} ${action} (canAny)`).toBe(expected);
      }
    }
  });

  it("FJ4-T1b customer rules apply to the customer's OWN account only", () => {
    const cuA = U("CUSTOMER", "cu-a");
    const cuB = U("CUSTOMER", "cu-b");
    // eslint-disable-next-line security/detect-object-injection -- typed constant table
    for (const action of ACTIONS.filter((a) => EXPECTED[a].includes("C"))) {
      expect(can(cuA, action, OWN(cuA)), action).toBe(true);
      expect(can(cuA, action, OWN(cuB)), `${action} on another account`).toBe(false);
      expect(can(cuA, action), `${action} without a resource`).toBe(false);
      expect(can(cuA, action, {}), `${action} with an unowned resource`).toBe(false);
    }
  });

  it("FJ4-T1c conditional rules: dual approval, financial webhooks/audit, never manage yourself", () => {
    const fin1 = U("FINANCE", "fin-1");
    const threshold = 20000;
    const refund = (requestedById: string, amountCents: number) => ({
      refund: { requestedById, amountCents, dualApprovalThresholdCents: threshold },
    });
    expect(can(fin1, "refund:approve", undefined, refund("fin-1", threshold))).toBe(true); // at threshold: own OK
    expect(can(fin1, "refund:approve", undefined, refund("fin-1", threshold + 1))).toBe(false); // FT-20
    expect(can(fin1, "refund:approve", undefined, refund("fin-2", threshold + 1))).toBe(true);
    expect(can(fin1, "refund:approve")).toBe(false); // no context → deny

    expect(can(fin1, "webhook:read", undefined, { webhookEventType: "charge.refunded" })).toBe(true);
    expect(can(fin1, "webhook:read", undefined, { webhookEventType: "customer.created" })).toBe(false);
    expect(can(fin1, "webhook:read")).toBe(false);
    expect(can(U("ADMIN"), "webhook:read", undefined, { webhookEventType: "customer.created" })).toBe(true);

    expect(can(fin1, "audit:read", undefined, { auditAction: "payment_failed" })).toBe(true);
    expect(can(fin1, "audit:read", undefined, { auditAction: "role_changed" })).toBe(false);
    expect(can(fin1, "audit:read")).toBe(false);

    const adm = U("ADMIN", "adm-1");
    expect(can(adm, "user:manage", undefined, { targetUserId: "fin-1" })).toBe(true);
    expect(can(adm, "user:manage", undefined, { targetUserId: "adm-1" })).toBe(false);
    expect(can(adm, "user:manage")).toBe(false);

    expect(isFinancialEventType("invoice.payment_failed")).toBe(true);
    expect(isFinancialEventType("account.updated")).toBe(false);
  });

  it("FJ4-T1e conditional grants exist only on the four rows that have a contextual rule", () => {
    const condRows = Object.entries(ACCESS_MATRIX)
      .filter(([, row]) => Object.values(row).includes("cond"))
      .map(([action]) => action)
      .sort();
    expect(condRows).toEqual(["audit:read", "refund:approve", "user:manage", "webhook:read"]);
  });

  it("FJ4-T4 unknown action → false for every role (deny by default)", () => {
    for (const role of ROLES) {
      const user = U(role);
      expect(can(user, "unknown:action" as Action, OWN(user))).toBe(false);
      expect(can(user, "__proto__" as Action, OWN(user))).toBe(false);
      expect(canAny(user, "toString" as Action)).toBe(false);
    }
  });

  it("FJ4-T1d step-up list matches docs/fintech/07 §3.4", () => {
    expect([...STEP_UP_ACTIONS].sort()).toEqual(
      [
        "access-review:export",
        "entitlement:override",
        "export:reconciliation",
        "refund:approve",
        "subscription:cancel-now",
        "user:manage",
        "webhook:recover",
        "webhook:replay",
      ].sort(),
    );
    expect(requiresStepUp("refund:approve")).toBe(true);
    expect(requiresStepUp("refund:request")).toBe(false);
  });
});

// ---- DTOs ------------------------------------------------------------------------------------

function account(over: Partial<AccountView> = {}): AccountView {
  const now = new Date("2026-12-01T00:00:00Z");
  return {
    id: "acc-1",
    ownerUserId: "cu-a",
    legalName: "CU-A Synthetic Customer",
    billingAddress: { line1: "1 Example St", city: "Testville", country: "US" },
    stripeCustomerId: "cus_test_1",
    entitlement: "ACTIVE",
    graceUntil: null,
    overrideState: null,
    overrideExpiresAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    owner: { id: "cu-a", email: "cu-a@example.test" },
    subscriptions: [
      {
        id: "sub-row", accountId: "acc-1", stripeSubscriptionId: "sub_1", planId: "plan-1", stripeStatus: "active",
        cancelAtPeriodEnd: false, currentPeriodEnd: now, stripeUpdatedAt: now, createdAt: now, updatedAt: now,
        plan: { id: "plan-1", code: "pro", name: "Pro", stripePriceId: "price_1", amountCents: 4900, currency: "usd", interval: "month", active: true },
      },
    ],
    paymentMethodDisplay: { accountId: "acc-1", brand: "visa", last4: "4242", expMonth: 12, expYear: 2030, stripePaymentMethodId: "pm_1", updatedAt: now },
    invoices: [
      {
        id: "inv-1", accountId: "acc-1", stripeInvoiceId: "in_1", stripePaymentIntentId: "pi_1", amountDueCents: 4900,
        amountPaidCents: 0, currency: "usd", status: "open", failureCode: "card_declined",
        hostedInvoiceUrl: "https://invoice.stripe.com/i/test", periodStart: now, periodEnd: now, createdAt: now,
      },
    ],
    kycChecks: [],
    ...over,
  } as AccountView;
}

const keysDeep = (v: unknown, prefix = ""): string[] =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => [`${prefix}${k}`, ...keysDeep(x, `${prefix}${k}.`)])
    : Array.isArray(v) && v.length
      ? keysDeep(v[0], `${prefix}[].`)
      : [];

describe("FJ4 role DTOs", () => {
  it("FJ4-T2 (FT-18 unit) Support DTO excludes amounts history, billingAddress, hostedInvoiceUrl", () => {
    const view = toSupportCustomerView(account());
    expect(Object.keys(view).sort()).toEqual(
      ["accountId", "card", "email", "entitlement", "graceUntil", "invoices", "kycStatus", "legalName", "paymentStatus", "subscription"].sort(),
    );
    const keys = keysDeep(view);
    for (const forbidden of [/amount/i, /billingAddress/, /hostedInvoiceUrl/, /expMonth|expYear/, /stripeCustomerId/, /stripeInvoiceId/, /failureCode/]) {
      expect(keys.filter((k) => forbidden.test(k)), String(forbidden)).toEqual([]);
    }
    expect(Object.keys(view.card!)).toEqual(["brand", "last4"]);
    expect(Object.keys(view.invoices[0]!).sort()).toEqual(["date", "id", "status"]);
    expect(JSON.stringify(view)).not.toContain("1 Example St");
  });

  it("FJ4-T3 Admin DTO excludes card display and invoice amounts", () => {
    const view = toAdminAccountRef(account());
    expect(Object.keys(view).sort()).toEqual(["accountId", "email", "entitlement", "kycStatus", "legalName"]);
    expect(JSON.stringify(view)).not.toMatch(/4242|visa|4900|invoice|1 Example St/i);
  });

  it("FJ4-T2b Finance DTO has amounts, address and download links; customer view is own-data only", () => {
    const fin = toFinanceCustomerView(account());
    expect(fin.billingAddress).toEqual({ line1: "1 Example St", city: "Testville", country: "US" });
    expect(fin.invoices[0]).toMatchObject({ amountDueCents: 4900, hostedInvoiceUrl: expect.any(String) });
    expect(Object.keys(fin.card!).sort()).toEqual(["brand", "expMonth", "expYear", "last4"]);

    const cust = toCustomerBillingView(account());
    expect(Object.keys(cust).sort()).toEqual(["card", "entitlement", "graceUntil", "paymentFailure", "subscription"]);
    expect(cust.paymentFailure).toBe("Your card was declined.");
    expect(JSON.stringify(cust)).not.toMatch(/stripe|cus_|sub_|in_1|pi_|pm_/);
    expect(Object.keys(toCustomerInvoiceList(account())[0]!)).not.toContain("stripeInvoiceId");
  });

  it("FJ4-T2c DTO edge cases: empty account, active override, unknown failure code, masking", () => {
    const empty = account({ subscriptions: [], invoices: [], paymentMethodDisplay: null, kycChecks: [], billingAddress: null });
    expect(toSupportCustomerView(empty)).toMatchObject({ subscription: null, paymentStatus: null, card: null, kycStatus: "NOT_STARTED", invoices: [] });
    expect(toFinanceCustomerView(empty)).toMatchObject({ billingAddress: null, card: null, paymentStatus: null });
    expect(toCustomerBillingView(empty)).toMatchObject({ card: null, subscription: null, paymentFailure: null });

    const now = new Date("2026-12-01T00:00:00Z");
    const overridden = account({ entitlement: "SUSPENDED", overrideState: "ACTIVE", overrideExpiresAt: new Date(now.getTime() + 60_000) });
    expect(toCustomerBillingView(overridden, now).entitlement).toBe("ACTIVE");
    expect(toCustomerBillingView(overridden, new Date(now.getTime() + 120_000)).entitlement).toBe("SUSPENDED");

    expect(friendlyFailure(null)).toBeNull();
    expect(friendlyFailure("weird_code")).toMatch(/did not go through/);
    expect(friendlyFailure("constructor")).toMatch(/did not go through/); // no prototype lookups
    expect(maskEmail("cu-a@example.test")).toBe("c***@example.test");
    expect(maskEmail("x@example.test")).toBe("x*@example.test");

    const row = { accountId: "acc-1", legalName: "CU-A", email: "cu-a@example.test", entitlement: "ACTIVE" };
    expect(toLookupResult("SUPPORT", row)).toEqual({ accountId: "acc-1", legalName: "CU-A", maskedEmail: "c***@example.test", entitlement: "ACTIVE" });
    expect(toLookupResult("ADMIN", row)).toEqual({ accountId: "acc-1", legalName: "CU-A", email: "cu-a@example.test" });
  });
});
