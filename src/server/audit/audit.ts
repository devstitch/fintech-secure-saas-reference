import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { Prisma, Role } from "@prisma/client";
import type { ActorType, AuditAction, AuditResult } from "@/server/audit/actions";
import { isAuditAction } from "@/server/audit/actions";
import {
  AUDIT_CHAIN_LOCK_KEY,
  AUDIT_GENESIS_HASH,
  computeAuditHash,
  type AuditCanonicalFields,
} from "@/server/audit/canonical";
import { sanitizeAuditMetadata, type AuditMetadata } from "@/server/audit/metadata";

export type AuditWriteInput = {
  actorType?: ActorType;
  actorId?: string | null;
  actorRole?: Role | null;
  action: AuditAction;
  resourceType: string;
  resourceId?: string | null;
  accountId?: string | null;
  result: AuditResult;
  metadata?: AuditMetadata;
  ip?: string | null;
  requestId?: string | null;
};

export type AuditTx = {
  $executeRaw: Prisma.TransactionClient["$executeRaw"];
  auditEvent: {
    findFirst: Prisma.TransactionClient["auditEvent"]["findFirst"];
    create: Prisma.TransactionClient["auditEvent"]["create"];
  };
};

/**
 * Request-scoped record of whether this request already wrote an access_denied event.
 * withApi() runs every request inside a scope; a request that ends in 403/404 without a
 * recorded denial gets one written by withApi, so no refusal is silent (FT-17).
 */
const denialScope = new AsyncLocalStorage<{ denialAudited: boolean }>();

export function runWithDenialScope<T>(fn: () => Promise<T>): Promise<T> {
  return denialScope.run({ denialAudited: false }, fn);
}

export function denialAuditedInScope(): boolean {
  return denialScope.getStore()?.denialAudited ?? false;
}

/**
 * Append one audit event under pg_advisory_xact_lock, extending the hash chain.
 * Call only inside a DB transaction — the same one as the state change it records (P12).
 * Never insert AuditEvent rows any other way.
 */
export async function write(
  tx: AuditTx,
  event: AuditWriteInput,
): Promise<{ id: string; hash: string }> {
  if (!isAuditAction(event.action)) {
    throw new Error("Unknown audit action");
  }
  const metadata = sanitizeAuditMetadata(event.metadata);

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_CHAIN_LOCK_KEY})`;

  const last = await tx.auditEvent.findFirst({
    orderBy: [{ at: "desc" }, { id: "desc" }],
    select: { hash: true, at: true },
  });
  const prevHash = last?.hash ?? AUDIT_GENESIS_HASH;

  const id = randomUUID();
  // Strictly increasing `at` under the lock, so (at, id) order always equals chain order even
  // when two events are written in the same millisecond (otherwise the id tiebreak could fork it).
  const now = Date.now();
  const at = new Date(last && last.at.getTime() >= now ? last.at.getTime() + 1 : now);
  const fields: AuditCanonicalFields = {
    id,
    at: at.toISOString(),
    actorType: event.actorType ?? (event.actorId ? "user" : "system"),
    actorId: event.actorId ?? null,
    actorRole: event.actorRole ?? null,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId ?? null,
    accountId: event.accountId ?? null,
    result: event.result,
    metadata,
    ip: event.ip ?? null,
    requestId: event.requestId ?? null,
    prevHash,
  };
  const hash = computeAuditHash(prevHash, fields);

  await tx.auditEvent.create({
    data: {
      id,
      at,
      actorType: fields.actorType,
      actorId: fields.actorId,
      actorRole: (fields.actorRole as Role | null) ?? null,
      action: fields.action,
      resourceType: fields.resourceType,
      resourceId: fields.resourceId,
      accountId: fields.accountId,
      result: fields.result,
      metadata: metadata as Prisma.InputJsonValue,
      ip: fields.ip,
      requestId: fields.requestId,
      prevHash,
      hash,
    },
  });

  if (event.action === "access_denied") {
    const scope = denialScope.getStore();
    if (scope) scope.denialAudited = true;
  }
  return { id, hash };
}

/** Convenience for an access_denied row (actor attempted something it may not do). */
export async function deny(
  tx: AuditTx,
  user: { id: string; role: Role } | null,
  target: { resourceType: string; resourceId?: string | null; accountId?: string | null },
  meta: { requestId?: string | null; ip?: string | null; metadata?: AuditMetadata },
): Promise<void> {
  await write(tx, {
    actorType: user ? "user" : "system",
    actorId: user?.id ?? null,
    actorRole: user?.role ?? null,
    action: "access_denied",
    resourceType: target.resourceType,
    resourceId: target.resourceId ?? null,
    accountId: target.accountId ?? null,
    result: "denied",
    metadata: meta.metadata,
    ip: meta.ip ?? null,
    requestId: meta.requestId ?? null,
  });
}
