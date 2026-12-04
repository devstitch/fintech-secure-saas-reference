import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { GET as subscriptionGet } from "@/app/api/billing/subscription/route";
import { POST as searchPost } from "@/app/api/support/customers/search/route";
import { GET as supportView } from "@/app/api/support/customers/[id]/route";
import { GET as financeView } from "@/app/api/finance/customers/[id]/route";
import { POST as refundRequestPost } from "@/app/api/support/customers/[id]/refund-requests/route";
import { GET as plansGet } from "@/app/api/plans/route";
import { createTestLogger, getLogger } from "@/server/logging";
import { clearSentMailForTests, drainOutbox, sentMailForTests } from "@/server/notifications/outbox";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { findCardNumbers } from "../../helpers/card-scan";

/** pino's epoch-ms `time` is ours (not input) and is Luhn-valid ~10% of the time; scan everything else. */
const withoutTime = (lines: Array<Record<string, unknown>>) => lines.map((l) => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "time")));
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { NPI_CANARY_NAME, ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ15 — card-data guard and exposure sweeps (FT-02, FT-26, FT-27 server part, FT-28). */
const fx = setupSecurityFixtures();
const root = path.resolve(__dirname, "../../..");
// docs/fintech/16 card-like canary: a documented Stripe test number, assembled at runtime.
const CARD_CANARY = ["4000", "0000", "0000", "0002"].join(" ");
const CARD_DIGITS = CARD_CANARY.replace(/ /g, "");
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
  clearSentMailForTests();
});
afterEach(() => FakeStripe.reset());

const post = (handler: typeof loginPost, url: string, body: string, cookie?: string, params?: Record<string, string>) =>
  callRoute(handler, { method: "POST", url: `http://localhost:3000${url}`, headers: { origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body, params });

describe("FT-02 / FT-26 / FT-27 / FT-28 data exposure", () => {
  it("FT-02 FJ15-T1 a card-like value anywhere in a JSON body or URL → 400; nothing stored; value never logged", async () => {
    const { lines, restore } = createTestLogger();
    try {
      const c = await linkedCustomer(fx.prisma, fake, "fj15t1");
      const cu = await loginAs(c.email, c.password);
      const sup = await loginAs(fx.users.support1.email);
      const usersBefore = await fx.prisma.user.count();
      const refundsBefore = await fx.prisma.refundRequest.count();
      const formats = [CARD_DIGITS, CARD_CANARY, CARD_CANARY.replace(/ /g, "-")];
      const attempts: Array<[typeof loginPost, string, string, string?, Record<string, string>?]> = [];
      for (const pan of formats) {
        attempts.push([registerPost, "/api/auth/register", JSON.stringify({ email: `pan-${randomUUID().slice(0, 6)}@example.test`, password: `Pw-${pan}-long` })]);
        attempts.push([loginPost, "/api/auth/login", JSON.stringify({ email: c.email, password: pan })]);
        attempts.push([checkoutPost, "/api/billing/checkout-session", JSON.stringify({ planId: c.plan.id, card: { number: pan } }), cu.cookie]);
        attempts.push([refundRequestPost, `/api/support/customers/${c.account.id}/refund-requests`, JSON.stringify({ invoiceId: randomUUID(), amountCents: 100, reasonCode: "duplicate", note: `card ${pan}` }), sup.cookie, { id: c.account.id }]);
      }
      attempts.push([checkoutPost, "/api/billing/checkout-session", `{"planId":"${c.plan.id}","n":${CARD_DIGITS}}`, cu.cookie]); // a JSON number
      for (const [handler, url, body, cookie, params] of attempts) {
        const res = await post(handler, url, body, cookie, params);
        expect(res.status, `${url} ${body.slice(0, 40)}`).toBe(400);
        const json = await res.json();
        expect(json.error.fields).toEqual([{ path: "body", issue: "card_data_not_accepted" }]);
        expect(JSON.stringify(json)).not.toContain(CARD_DIGITS);
      }
      const inUrl = await callRoute(plansGet, { url: `http://localhost:3000/api/plans?q=${encodeURIComponent(CARD_CANARY)}` });
      expect(inUrl.status).toBe(400);
      expect((await inUrl.json()).error.fields).toEqual([{ path: "url", issue: "card_data_not_accepted" }]);

      expect(await fx.prisma.user.count()).toBe(usersBefore);
      expect(await fx.prisma.refundRequest.count()).toBe(refundsBefore);
      expect(fake.writes()).toHaveLength(0);
      const blob = JSON.stringify(withoutTime(lines));
      expect(blob).toContain("card_data_rejected");
      expect(findCardNumbers(blob)).toEqual([]);
      // Ordinary UUIDs, amounts and timestamps are not mistaken for cards.
      expect((await post(checkoutPost, "/api/billing/checkout-session", JSON.stringify({ planId: c.plan.id }), cu.cookie)).status).toBe(200);
    } finally {
      restore();
    }
  });

  it("FT-26 FJ15-T4 flows run with canaries leave no card-like value or NPI canary in logs, errors, emails or audit metadata", async () => {
    const { lines, restore } = createTestLogger();
    const errorBodies: string[] = [];
    try {
      const c = await linkedCustomer(fx.prisma, fake, "fj15t26");
      await fx.prisma.account.update({ where: { id: c.account.id }, data: { legalName: NPI_CANARY_NAME, billingAddress: { line1: `${NPI_CANARY_NAME} Street`, country: "US" } } });
      const pi = fake.put({ id: fake.id("pi"), object: "payment_intent", status: "requires_payment_method", last_payment_error: { code: "card_declined", message: `Card ${CARD_DIGITS} declined for ${NPI_CANARY_NAME}` } });
      const pm = fake.put({ id: fake.id("pm"), object: "payment_method", card: { brand: "visa", last4: "0002", exp_month: 1, exp_year: 2031 }, billing_details: { name: NPI_CANARY_NAME } });
      const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active", default_payment_method: pm.id });
      const inv = fake.invoice({ customer: c.customerId, status: "open", amount_paid: 0, customer_name: NPI_CANARY_NAME, payments: { object: "list", data: [{ payment: { payment_intent: pi.id } }] }, parent: { subscription_details: { subscription: sub.id } } });
      await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription", customer_name: NPI_CANARY_NAME }));
      await postSignedEvent(stripeEvent("invoice.payment_failed", { id: inv.id, object: "invoice", customer_name: NPI_CANARY_NAME }));
      await processOnce({ maxEvents: 20 });
      await drainOutbox();

      const cu = await loginAs(c.email, c.password);
      const sup = await loginAs(fx.users.support1.email);
      const fin = await loginAs(fx.users.finance1.email);
      const calls = [
        await callRoute(subscriptionGet, { url: "http://localhost:3000/api/billing/subscription", headers: { cookie: cu.cookie } }),
        await callRoute(supportView, { url: `http://localhost:3000/api/support/customers/${c.account.id}`, headers: { cookie: sup.cookie }, params: { id: c.account.id } }),
        await callRoute(financeView, { url: `http://localhost:3000/api/finance/customers/${c.account.id}`, headers: { cookie: fin.cookie }, params: { id: c.account.id } }),
        await post(searchPost, "/api/support/customers/search", JSON.stringify({ email: c.email }), sup.cookie),
        // Error paths carrying canaries:
        await post(registerPost, "/api/auth/register", JSON.stringify({ email: "x@example.test", password: "short", legalName: NPI_CANARY_NAME })),
        await post(checkoutPost, "/api/billing/checkout-session", JSON.stringify({ planId: c.plan.id, card: CARD_CANARY }), cu.cookie),
        await callRoute(supportView, { url: `http://localhost:3000/api/support/customers/${randomUUID()}`, headers: { cookie: cu.cookie }, params: { id: randomUUID() } }),
      ];
      for (const r of calls) if (r.status >= 400) errorBodies.push(await r.text());

      const scanned: Record<string, string> = {
        logs: JSON.stringify(withoutTime(lines)),
        errors: errorBodies.join("\n"),
        emails: JSON.stringify(sentMailForTests()),
        audit: JSON.stringify((await fx.prisma.auditEvent.findMany({ where: { at: { gte: new Date(Date.now() - 10 * 60_000) } }, select: { metadata: true } })).map((a) => a.metadata)),
      };
      expect(scanned.emails).toContain("payment did not go through"); // the email really was sent
      for (const [where, text] of Object.entries(scanned)) {
        expect(findCardNumbers(text), `${where}: card-like`).toEqual([]);
        expect(text, `${where}: NPI canary`).not.toContain(NPI_CANARY_NAME);
        expect(text, `${where}: Stripe failure message`).not.toContain("declined for");
      }
      // The failure is stored as Stripe's CODE only, never the message.
      expect((await fx.prisma.invoice.findUniqueOrThrow({ where: { stripeInvoiceId: inv.id } })).failureCode).toBe("card_declined");
    } finally {
      restore();
    }
  });

  it("FT-27 (server part) each role's API response carries only its DTO fields", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj15t27");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
    await processOnce({ maxEvents: 20 });
    const keysOf = async (res: Response) => Object.keys(await res.json()).sort();
    const cu = await loginAs(c.email, c.password);
    const sup = await loginAs(fx.users.support1.email);
    const fin = await loginAs(fx.users.finance1.email);
    expect(await keysOf(await callRoute(subscriptionGet, { url: "http://localhost:3000/api/billing/subscription", headers: { cookie: cu.cookie } }))).toEqual(["card", "entitlement", "graceUntil", "paymentFailure", "subscription"]);
    expect(await keysOf(await callRoute(supportView, { url: `http://localhost:3000/api/support/customers/${c.account.id}`, headers: { cookie: sup.cookie }, params: { id: c.account.id } }))).toEqual(["accountId", "card", "email", "entitlement", "graceUntil", "invoices", "kycStatus", "legalName", "paymentStatus", "subscription"]);
    expect(await keysOf(await callRoute(financeView, { url: `http://localhost:3000/api/finance/customers/${c.account.id}`, headers: { cookie: fin.cookie }, params: { id: c.account.id } }))).toEqual(["accountId", "billingAddress", "card", "email", "entitlement", "graceUntil", "invoices", "kycStatus", "legalName", "paymentStatus", "stripeCustomerId", "subscription"]);
  });

  it("FT-28 FJ15-T5 repo scan passes on the repository and fails on a planted card number or secret", () => {
    const run = (dir?: string) => {
      try {
        return { code: 0, out: execFileSync(process.execPath, ["scripts/check-repo.mjs", ...(dir ? [dir] : [])], { cwd: root, encoding: "utf8", stdio: "pipe" }) };
      } catch (e) {
        const err = e as { status?: number; stderr?: string };
        return { code: err.status ?? 1, out: err.stderr ?? "" };
      }
    };
    const repo = run();
    expect(repo.code, repo.out).toBe(0); // on failure, show what the scan found
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fj15-repo-"));
    try {
      fs.mkdirSync(path.join(dir, "src"));
      fs.mkdirSync(path.join(dir, "docs"));
      fs.writeFileSync(path.join(dir, "docs", "testing.md"), `Use ${CARD_CANARY} in Stripe Checkout only.\n`); // documented test number in docs: allowed
      expect(run(dir).code).toBe(0);
      fs.writeFileSync(path.join(dir, "src", "fixture.ts"), `export const card = "${CARD_CANARY}";\n`);
      fs.writeFileSync(path.join(dir, "src", "config.ts"), `export const k = "${["sk", "live", "Ab3Cd5Ef7Gh9Jk"].join("_")}";\n`);
      const bad = run(dir);
      expect(bad.code).toBe(1);
      expect(bad.out).toMatch(/src\/fixture\.ts:1 card-number/);
      expect(bad.out).toMatch(/src\/config\.ts:1 stripe-secret/);
      expect(bad.out).not.toContain(CARD_DIGITS);
      expect(bad.out).not.toContain("Ab3Cd5Ef7Gh9Jk");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("FJ15-T6 logger safety net: card-like values and Stripe secret shapes are scrubbed from every line", () => {
    const { lines, restore } = createTestLogger();
    try {
      const secret = ["rk", "live", "Q1w2E3r4T5y6U7i8"].join("_");
      getLogger().warn({ type: "test", detail: `paid with ${CARD_CANARY}`, key: secret }, `message ${CARD_DIGITS} ${secret}`);
      const blob = JSON.stringify(lines);
      expect(blob).toContain("[REDACTED_PAN]");
      expect(blob).toContain("[REDACTED_SECRET]");
      expect(findCardNumbers(blob)).toEqual([]);
      expect(blob).not.toContain("Q1w2E3r4T5y6U7i8");
    } finally {
      restore();
    }
  });
});
