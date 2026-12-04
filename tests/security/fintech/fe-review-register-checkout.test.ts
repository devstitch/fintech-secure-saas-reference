import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { callRoute } from "../../helpers/call-route";
import { FakeStripe } from "../../helpers/fake-stripe";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** Regression: self-registered customers had no Account, so checkout returned 404. */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

describe("Self-registered customer can subscribe", () => {
  it("FE-R4-T1 register creates the customer's account (NONE); checkout works; Stripe gets no empty name", async () => {
    const email = `self-reg-${randomUUID().slice(0, 8)}@sec.example.test`; // test DB persists across runs
    const password = "CorrectHorseBattery!";
    const reg = await callRoute(registerPost, {
      method: "POST",
      url: "http://localhost:3000/api/auth/register",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, password }),
    });
    expect(reg.status).toBe(201);

    const account = await fx.prisma.account.findFirstOrThrow({ where: { owner: { email } } });
    expect(account).toMatchObject({ entitlement: "NONE", legalName: "", stripeCustomerId: null });

    const plan = await fx.prisma.plan.findFirst({ where: { active: true, stripePriceId: { not: null } } });
    const planId =
      plan?.id ??
      (await fx.prisma.plan.create({
        data: { code: "fe-r4", name: "FE R4", amountCents: 1900, currency: "usd", interval: "month", stripePriceId: fake.id("price"), active: true },
      })).id;

    const { cookie } = await loginAs(email, password);
    const res = await callRoute(checkoutPost, {
      method: "POST",
      url: "http://localhost:3000/api/billing/checkout-session",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ planId }),
    });
    expect(res.status).toBe(200);
    const create = fake.writes(/\/v1\/customers$/)[0]!;
    expect(create.form.email).toBe(email);
    expect(create.form).not.toHaveProperty("name");
    expect((await fx.prisma.account.findUniqueOrThrow({ where: { id: account.id } })).stripeCustomerId).toMatch(/^cus_/);
  });

  it("FE-R4-T2 registering an existing email creates no second account", async () => {
    const email = `self-reg-dup-${randomUUID().slice(0, 8)}@sec.example.test`;
    for (let i = 0; i < 2; i++) {
      await callRoute(registerPost, {
        method: "POST",
        url: "http://localhost:3000/api/auth/register",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ email, password: "CorrectHorseBattery!" }),
      });
    }
    expect(await fx.prisma.account.count({ where: { owner: { email } } })).toBe(1);
  });
});
