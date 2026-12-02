import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { KycStatus } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { ConflictError, InvalidSignatureError, NotFoundError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { getLogger } from "@/server/logging";
import { loadOwnAccount, type RequestMeta } from "@/server/policy";
import { markProcessed, type Handler } from "@/server/webhooks/handlers/common";
import { getKycProvider } from "./provider";

/**
 * KYC workflow (FJ14, docs/fintech/10): NOT_STARTED → SUBMITTED → PENDING → APPROVED | FAILED |
 * MANUAL_REVIEW → (reviewer) APPROVED | FAILED; FAILED → SUBMITTED on retry.
 * Customers only ever see a NEUTRAL status — never reason codes or sanctions hits (FJ14-T5).
 */
const OPEN: KycStatus[] = ["SUBMITTED", "PENDING", "MANUAL_REVIEW"];

const audit = (
  user: { id: string; role: SessionUser["role"] } | null,
  action: "kyc_submitted" | "kyc_status_changed" | "kyc_manual_review_decided",
  checkId: string,
  accountId: string,
  metadata: Record<string, string>,
  meta?: RequestMeta,
) =>
  prisma.$transaction(async (tx) => {
    await write(tx, {
      actorType: user ? "user" : "system",
      actorId: user?.id ?? null,
      actorRole: user?.role ?? null,
      action,
      resourceType: "kyc_check",
      resourceId: checkId,
      accountId,
      result: "success",
      metadata,
      ip: meta?.ip ?? null,
      requestId: meta?.requestId ?? null,
    });
  });

/** Neutral customer-facing status (docs/fintech/10 §1 "Customer messaging"). */
export function neutralKycStatus(status: KycStatus | null): "not_started" | "pending" | "verified" | "needs_more_information" {
  if (!status || status === "NOT_STARTED") return "not_started";
  if (status === "APPROVED") return "verified";
  if (status === "FAILED") return "needs_more_information";
  return "pending"; // SUBMITTED, PENDING and MANUAL_REVIEW all look the same to the customer
}

export async function getOwnKycStatus(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "kyc:read-status", meta);
  return { status: neutralKycStatus(account.kycChecks[0]?.status ?? null) };
}

export async function startKyc(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "kyc:start", meta);
  const latest = account.kycChecks[0];
  if (latest?.status === "APPROVED") throw new ConflictError("Already verified");
  if (latest && OPEN.includes(latest.status)) {
    return { status: neutralKycStatus(latest.status), hostedUrl: null as string | null };
  }
  const { providerRef, hostedUrl } = await getKycProvider().startVerification({ accountId: account.id });
  const check = await prisma.kycCheck.create({ data: { accountId: account.id, providerRef, status: "SUBMITTED" } });
  await audit(user, "kyc_submitted", check.id, account.id, { newState: "SUBMITTED" }, meta);
  return { status: neutralKycStatus(check.status), hostedUrl };
}

// ---- Provider webhook: verify → inbox → worker (same pattern as Stripe, docs/fintech/06) ---------

const TOLERANCE_S = 300;

/** Header `x-kyc-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>`. */
export function signKycPayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const sig = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

function verifyKycSignature(rawBody: string, header: string | null): string | null {
  if (!header) return "missing_header";
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1) return "bad_signature";
  if (Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return "timestamp_out_of_tolerance";
  const expected = Buffer.from(signKycPayload(rawBody, getEnv().KYC_WEBHOOK_SECRET, t).split("v1=")[1]!, "hex");
  const given = Buffer.from(parts.v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : "bad_signature";
}

export async function receiveKycWebhook(rawBody: string, header: string | null, meta: { requestId: string; ip: string | null }) {
  const failure = verifyKycSignature(rawBody, header);
  if (failure) {
    await prisma.$transaction(async (tx) => {
      await write(tx, { actorType: "system", action: "webhook_signature_invalid", resourceType: "kyc_webhook", result: "denied", metadata: { reasonCode: failure }, ip: meta.ip, requestId: meta.requestId });
    });
    getLogger().warn({ type: "security", event: "webhook_signature_invalid", provider: "kyc", reasonCode: failure, requestId: meta.requestId }, "kyc webhook rejected");
    throw new InvalidSignatureError();
  }
  // Parsed only AFTER verification; only ids are kept (no identity data stored).
  const body = JSON.parse(rawBody) as { id?: unknown; type?: unknown; providerRef?: unknown; created?: unknown };
  if (typeof body.id !== "string" || typeof body.providerRef !== "string" || body.type !== "verification.completed") {
    throw new InvalidSignatureError();
  }
  const { count } = await prisma.webhookEvent.createMany({
    data: [{ provider: "kyc", stripeEventId: `kyc:${body.id}`, type: "kyc.verification.completed", objectId: body.providerRef, livemode: false, stripeCreatedAt: new Date(typeof body.created === "number" ? body.created * 1000 : Date.now()) }],
    skipDuplicates: true,
  });
  return { outcome: count ? "recorded" : "duplicate" };
}

/** Worker handler: re-fetch the result from the provider and move the check (audited, once). */
export const handleKycCompleted: Handler = async (event, now) => {
  const check = await prisma.kycCheck.findUnique({ where: { providerRef: event.objectId }, include: { account: { select: { owner: { select: { email: true } } } } } });
  if (!check) throw new NotFoundError("unknown_kyc_reference");
  const result = await getKycProvider().getResult({ providerRef: check.providerRef, ownerEmail: check.account.owner.email });
  const target: KycStatus | null = result.outcome === "pass" ? "APPROVED" : result.outcome === "fail" ? "FAILED" : result.outcome === "review" ? "MANUAL_REVIEW" : null;
  await prisma.$transaction(async (tx) => {
    const current = await tx.kycCheck.findUniqueOrThrow({ where: { id: check.id } });
    if (target && OPEN.includes(current.status) && current.status !== target) {
      await tx.kycCheck.update({ where: { id: check.id }, data: { status: target, reasonCodes: result.reasonCodes } });
      await write(tx, { actorType: "system", action: "kyc_status_changed", resourceType: "kyc_check", resourceId: check.id, accountId: check.accountId, result: "success", metadata: { previousState: current.status, newState: target, eventId: event.stripeEventId } });
    }
    await markProcessed(tx, event.id, now);
  });
};

// ---- Manual review (ADMIN) ----------------------------------------------------------------------

export async function listManualReviews() {
  const rows = await prisma.kycCheck.findMany({ where: { status: "MANUAL_REVIEW" }, orderBy: { createdAt: "asc" }, take: 100, include: { account: { select: { legalName: true } } } });
  return rows.map((r) => ({ id: r.id, accountId: r.accountId, legalName: r.account.legalName, reasonCodes: r.reasonCodes, createdAt: r.createdAt.toISOString() }));
}

export async function decideManualReview(user: SessionUser, checkId: string, input: { decision: "APPROVED" | "FAILED"; reasonCode: string; note?: string }, meta: RequestMeta) {
  const check = await prisma.kycCheck.findUnique({ where: { id: checkId } });
  if (!check) throw new NotFoundError();
  if (check.status !== "MANUAL_REVIEW") throw new ConflictError("Not awaiting manual review");
  await prisma.kycCheck.update({ where: { id: checkId }, data: { status: input.decision, reviewerId: user.id, decisionNote: input.note ?? null } });
  await audit(user, "kyc_manual_review_decided", checkId, check.accountId, { previousState: "MANUAL_REVIEW", newState: input.decision, reasonCode: input.reasonCode }, meta);
  return { id: checkId, status: input.decision };
}
