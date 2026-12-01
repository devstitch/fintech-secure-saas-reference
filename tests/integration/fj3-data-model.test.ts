import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma, PrismaClient } from "@prisma/client";
import { checkSchema, findSchemaViolations } from "@/server/db/schema-guard";
import { SEED_USERS, runSeed } from "../../prisma/seed-core";
import { applyTestEnv } from "../helpers/test-env";

applyTestEnv();

const root = path.resolve(__dirname, "../..");
/** Superuser connection to the disposable test server (docker-compose.test.yml / CI service). */
const ADMIN_URL =
  process.env.TEST_POSTGRES_ADMIN_URL ?? "postgresql://postgres:test-postgres@127.0.0.1:5433/postgres";
const migrator = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } } });
const app = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

const uniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** A customer + account + invoice to hang rows on (synthetic). */
async function fixtureAccount() {
  const user = await migrator.user.create({
    data: { email: `fj3-${randomUUID()}@example.test`, role: "CUSTOMER", passwordHash: "x" },
  });
  const account = await migrator.account.create({
    data: { ownerUserId: user.id, legalName: "FJ3 Synthetic" },
  });
  const invoice = await migrator.invoice.create({
    data: {
      accountId: account.id,
      stripeInvoiceId: `in_fj3_${randomUUID()}`,
      amountDueCents: 1900,
      amountPaidCents: 1900,
      currency: "usd",
      status: "paid",
      periodStart: new Date(),
      periodEnd: new Date(),
    },
  });
  return { user, account, invoice };
}

describe("FJ3 data model, DB privileges, seed", () => {
  beforeAll(async () => {
    await migrator.$connect();
    await app.$connect();
  });
  afterAll(async () => {
    await migrator.$disconnect();
    await app.$disconnect();
  });

  it(
    "FJ3-T1 migrations apply on an empty database, and the result passes the schema guard",
    async () => {
      const dbName = `fj3_t1_${Date.now()}`;
      const admin = new PrismaClient({ datasources: { db: { url: ADMIN_URL } } });
      try {
        // Owned by sf_migrator so it can run DDL, exactly like the real database.
        await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}" OWNER sf_migrator`);
        const url = new URL(process.env.DATABASE_MIGRATOR_URL!);
        url.pathname = `/${dbName}`;
        const out = execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
          cwd: root,
          env: { ...process.env, DATABASE_URL: url.toString() },
          encoding: "utf8",
        });
        expect(out).toMatch(/successfully applied/);

        const fresh = new PrismaClient({ datasources: { db: { url: url.toString() } } });
        try {
          const { columns, violations } = await checkSchema(fresh);
          expect(columns).toBeGreaterThan(100);
          expect(violations).toEqual([]);
        } finally {
          await fresh.$disconnect();
        }
      } finally {
        await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
        await admin.$disconnect();
      }
    },
    120_000,
  );

  it("FJ3-T2 (FT-04) schema guard passes; a temp migration adding cardNumber or a payload JSON column fails it", async () => {
    expect((await checkSchema(migrator)).violations).toEqual([]);

    // Temp "migration" inside a transaction that is always rolled back.
    const rollback = new Error("rollback");
    let seen: string[] = [];
    await expect(
      migrator.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`ALTER TABLE "Account" ADD COLUMN "cardNumber" TEXT`);
        await tx.$executeRawUnsafe(`ALTER TABLE "WebhookEvent" ADD COLUMN "payload" JSONB`);
        await tx.$executeRawUnsafe(`ALTER TABLE "Invoice" ADD COLUMN "stripeObject" JSONB`);
        const { violations } = await checkSchema(tx);
        seen = violations.map((v) => `${v.table}.${v.column}:${v.rule}`);
        throw rollback;
      }),
    ).rejects.toBe(rollback);

    expect(seen).toContain("Account.cardNumber:card-data-column-name");
    expect(seen).toContain("WebhookEvent.payload:raw-payload-column-name");
    expect(seen).toContain("WebhookEvent.payload:unreviewed-json-column");
    expect(seen).toContain("Invoice.stripeObject:unreviewed-json-column");
    // Rolled back: the real schema is still clean.
    expect((await checkSchema(migrator)).violations).toEqual([]);

    // Pure rule check for the other names in the FJ3 spec.
    for (const column of ["pan", "card_number", "cvc", "cvv", "track", "pin", "track1", "cardCvc"]) {
      expect(findSchemaViolations([{ table: "T", column, dataType: "text" }]).length, column).toBeGreaterThan(0);
    }
    for (const column of ["last4", "brand", "stripePaymentIntentId", "expMonth", "displayName"]) {
      expect(findSchemaViolations([{ table: "T", column, dataType: "text" }]), column).toEqual([]);
    }
  });

  it("FJ3-T2b (FT-04) the display column cannot hold more than four digits", async () => {
    const { account } = await fixtureAccount();
    const pan = ["4000", "0000", "0000", "0002"].join(""); // Stripe test number, built at runtime
    await expect(
      app.paymentMethodDisplay.create({
        data: { accountId: account.id, brand: "visa", last4: pan, expMonth: 12, expYear: 2030, stripePaymentMethodId: "pm_fj3" },
      }),
    ).rejects.toThrow();
    const ok = await app.paymentMethodDisplay.create({
      data: { accountId: account.id, brand: "visa", last4: "0002", expMonth: 12, expYear: 2030, stripePaymentMethodId: "pm_fj3" },
    });
    expect(ok.last4).toBe("0002");
  });

  it("FJ3-T3 sf_app cannot UPDATE/DELETE audit events or DELETE webhook events, invoices, refund requests", async () => {
    const { user, account, invoice } = await fixtureAccount();
    const event = await app.webhookEvent.create({
      data: {
        provider: "stripe",
        stripeEventId: `evt_fj3_${randomUUID()}`,
        type: "invoice.paid",
        objectId: invoice.stripeInvoiceId,
        livemode: false,
        stripeCreatedAt: new Date(),
      },
    });
    const refund = await app.refundRequest.create({
      data: {
        accountId: account.id,
        invoiceId: invoice.id,
        amountCents: 500,
        reasonCode: "duplicate",
        requestedById: user.id,
        idempotencyKey: `refund:${invoice.id}:${randomUUID()}`,
      },
    });
    const audit = await app.auditEvent.findFirst({ select: { id: true } });

    const denied = /permission denied/i;
    await expect(app.$executeRaw`DELETE FROM "WebhookEvent" WHERE "id" = ${event.id}`).rejects.toThrow(denied);
    await expect(app.$executeRaw`DELETE FROM "Invoice" WHERE "id" = ${invoice.id}`).rejects.toThrow(denied);
    await expect(app.$executeRaw`DELETE FROM "RefundRequest" WHERE "id" = ${refund.id}`).rejects.toThrow(denied);
    await expect(app.$executeRaw`DELETE FROM "Account" WHERE "id" = ${account.id}`).rejects.toThrow(denied);
    await expect(app.$executeRawUnsafe(`TRUNCATE "WebhookEvent"`)).rejects.toThrow(denied);
    if (audit) {
      await expect(app.$executeRaw`UPDATE "AuditEvent" SET "result" = 'success' WHERE "id" = ${audit.id}`).rejects.toThrow(denied);
      await expect(app.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${audit.id}`).rejects.toThrow(denied);
    }
    // The app can still do its normal work on these tables.
    await app.webhookEvent.update({ where: { id: event.id }, data: { status: "PROCESSED", attempts: 1 } });
    expect((await migrator.webhookEvent.findUniqueOrThrow({ where: { id: event.id } })).status).toBe("PROCESSED");
  });

  it("FJ3-T4 duplicate stripeEventId insert → unique violation; duplicate (event, effect) outbox → unique violation", async () => {
    const stripeEventId = `evt_fj3_dup_${randomUUID()}`;
    const data = {
      provider: "stripe",
      stripeEventId,
      type: "customer.subscription.updated",
      objectId: "sub_fj3",
      livemode: false,
      stripeCreatedAt: new Date(),
    };
    const first = await app.webhookEvent.create({ data });
    const second = await app.webhookEvent.create({ data }).catch((e: unknown) => e);
    expect(uniqueViolation(second)).toBe(true);
    // Concurrent duplicates: exactly one row wins.
    const racers = await Promise.allSettled(
      Array.from({ length: 5 }, () => app.webhookEvent.create({ data: { ...data, stripeEventId: `${stripeEventId}_race` } })),
    );
    expect(racers.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await app.webhookEvent.count({ where: { stripeEventId: { startsWith: stripeEventId } } })).toBe(2);

    await app.outboxEffect.create({ data: { eventId: first.id, effect: "email:payment_failed" } });
    const dupEffect = await app.outboxEffect
      .create({ data: { eventId: first.id, effect: "email:payment_failed" } })
      .catch((e: unknown) => e);
    expect(uniqueViolation(dupEffect)).toBe(true);
  });

  it("FJ3-T6 seed runs in test with @example.test users only, is idempotent, and leaves stripePriceId alone", async () => {
    const password = "SyntheticSeed-FJ3-T6!";
    await runSeed(app, { nodeEnv: "test", password });
    await app.plan.update({ where: { code: "starter" }, data: { stripePriceId: `price_fj3_${randomUUID()}` } });
    const synced = await app.plan.findUniqueOrThrow({ where: { code: "starter" } });
    await runSeed(app, { nodeEnv: "test", password }); // second run: same rows, price untouched

    const emails = SEED_USERS.map((u) => u.email);
    const users = await app.user.findMany({ where: { email: { in: emails } }, include: { account: true } });
    expect(users).toHaveLength(7);
    for (const u of users) expect(u.email).toMatch(/@example\.test$/);
    const byEmail = Object.fromEntries(users.map((u) => [u.email, u]));
    expect(byEmail["cu-a@example.test"]!.account!.entitlement).toBe("ACTIVE");
    expect(byEmail["cu-b@example.test"]!.account!.entitlement).toBe("GRACE");
    expect(byEmail["cu-b@example.test"]!.account!.graceUntil).not.toBeNull();
    expect(byEmail["cu-c@example.test"]!.account!.entitlement).toBe("CANCELLED");
    expect(byEmail["fin-2@example.test"]!.role).toBe("FINANCE");
    expect(byEmail["sup-1@example.test"]!.account).toBeNull();
    expect((await app.plan.findUniqueOrThrow({ where: { code: "starter" } })).stripePriceId).toBe(synced.stripePriceId);
    expect(await app.plan.count({ where: { code: { in: ["starter", "pro"] } } })).toBe(2);
  });
});
