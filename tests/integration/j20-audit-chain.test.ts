import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { AuditMetadataError } from "@/server/audit/metadata";
import { hashSearchTerm } from "@/server/audit/search-hmac";
import { verifyAuditChain } from "@/server/audit/verify";
import { applyTestEnv } from "../helpers/test-env";
import { ensureUser } from "../helpers/auth";

applyTestEnv();

/** Migrator connection: owns the tables (used to tamper in J20-T2 and to read). */
const migrator = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } },
});
/** App connection: the least-privilege sf_app role the running app uses. */
const app = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });

const CANARY = "NPI-CANARY-NAME";

/**
 * Platform audit chain carried over from SecureFlow (J20), re-shaped to docs/fintech/08.
 * Audit rows are append-only: nothing here deletes rows, and J20-T2 restores what it tampers.
 */
describe("J20 audit hash chain (FinTech shape)", () => {
  let actor: { id: string; role: "FINANCE" };

  beforeAll(async () => {
    await migrator.$connect();
    await app.$connect();
    const u = (await ensureUser(migrator, { email: "fin-j20@example.test", role: "FINANCE" })).user;
    actor = { id: u.id, role: "FINANCE" };
  });

  afterAll(async () => {
    await migrator.$disconnect();
    await app.$disconnect();
  });

  const probe = (n: string) =>
    app.$transaction(async (tx) =>
      write(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "access_denied",
        resourceType: "probe",
        resourceId: randomUUID(),
        result: "denied",
        metadata: { reasonCode: n },
        requestId: randomUUID(),
      }),
    );

  it("J20-T1 chain of 100 events verifies", async () => {
    for (let i = 0; i < 100; i++) await probe(`j20_t1_${i}`);
    const result = await verifyAuditChain(migrator);
    expect(result.ok).toBe(true);
    expect(result.checked).toBeGreaterThanOrEqual(100);
  }, 120_000);

  it("J20-T2 (FT-25) tamper with one row as table owner → verify reports that id", async () => {
    const created = await probe("j20_t2_target");
    const original = await migrator.auditEvent.findUniqueOrThrow({ where: { id: created.id } });

    // Owner-only escape hatch: the append-only trigger must be disabled to tamper at all.
    const setResult = (value: string) =>
      migrator.$transaction([
        migrator.$executeRawUnsafe(`ALTER TABLE "AuditEvent" DISABLE TRIGGER audit_event_no_update_delete`),
        migrator.$executeRaw`UPDATE "AuditEvent" SET "result" = ${value} WHERE "id" = ${created.id}`,
        migrator.$executeRawUnsafe(`ALTER TABLE "AuditEvent" ENABLE TRIGGER audit_event_no_update_delete`),
      ]);

    await setResult("success");
    try {
      const broken = await verifyAuditChain(migrator);
      expect(broken.ok).toBe(false);
      expect(broken.brokenId).toBe(created.id);
      expect(broken.reason).toBe("hash_mismatch");
    } finally {
      await setResult(original.result);
    }
    expect((await verifyAuditChain(migrator)).ok).toBe(true);
  });

  it("J20-T3 concurrent writes (20 parallel) still produce a valid linear chain", async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => probe(`j20_t3_${i}`)));
    expect((await verifyAuditChain(migrator)).ok).toBe(true);
  });

  it("J20-T4 (FT-25) sf_app cannot UPDATE or DELETE audit rows; trigger blocks even the owner", async () => {
    const created = await probe("j20_t4_target");
    await expect(
      app.$executeRaw`UPDATE "AuditEvent" SET "result" = 'success' WHERE "id" = ${created.id}`,
    ).rejects.toThrow();
    await expect(
      app.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${created.id}`,
    ).rejects.toThrow();
    await expect(
      migrator.$executeRaw`DELETE FROM "AuditEvent" WHERE "id" = ${created.id}`,
    ).rejects.toThrow(/append-only/);
    expect(await migrator.auditEvent.count({ where: { id: created.id } })).toBe(1);
  });

  it("J20-T5 metadata outside the allowlist is rejected and nothing is written", async () => {
    const before = await migrator.auditEvent.count();
    await expect(
      app.$transaction(async (tx) =>
        write(tx, {
          actorId: actor.id,
          actorRole: actor.role,
          action: "refund_requested",
          resourceType: "refund_request",
          result: "success",
          // A free-text note must never reach the audit trail (docs/fintech/08 §1).
          metadata: { note: CANARY } as never,
        }),
      ),
    ).rejects.toBeInstanceOf(AuditMetadataError);
    expect(await migrator.auditEvent.count()).toBe(before);
    const rows = await migrator.auditEvent.findMany({ where: { actorId: actor.id } });
    expect(JSON.stringify(rows)).not.toContain(CANARY);
  });

  it("J20-T6 customer_lookup audit stores an HMAC, never the search term", async () => {
    const term = "cu-a@example.test";
    const h1 = hashSearchTerm(term);
    expect(hashSearchTerm(term)).toBe(h1);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);

    const created = await app.$transaction(async (tx) =>
      write(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        action: "customer_lookup",
        resourceType: "account",
        result: "success",
        metadata: { queryHmac: h1, resultCount: 1 },
        requestId: randomUUID(),
      }),
    );
    const row = await migrator.auditEvent.findUniqueOrThrow({ where: { id: created.id } });
    expect(JSON.stringify(row)).not.toContain(term);
    expect(row.metadata).toEqual({ queryHmac: h1, resultCount: 1 });
  });

  it("J20-T7 unknown audit action is refused", async () => {
    await expect(
      app.$transaction(async (tx) =>
        write(tx, {
          action: "PHI_VIEWED" as never,
          resourceType: "x",
          result: "success",
        }),
      ),
    ).rejects.toThrow(/Unknown audit action/);
  });
});
