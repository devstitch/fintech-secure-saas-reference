import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";

/**
 * Side effects through the outbox (W6, P7). An effect is a string
 *   email:<template>:<accountId>:<objectId>
 * keyed by (object, target state), so it happens once per real-world change — even when Stripe
 * sends two different events for the same change (W8, FT-07) or the same event twice (FT-06).
 * Emails never contain card data or amounts beyond what the customer needs (docs/fintech/04).
 */
export const EMAIL_TEMPLATES = {
  payment_failed: "Your payment did not go through. Please update your payment method in the billing portal.",
  payment_action_required: "Your bank needs you to confirm a payment. Please open your latest invoice to complete it.",
  subscription_activated: "Your subscription is active. Thank you!",
  subscription_cancelled: "Your subscription has ended.",
  refund_succeeded: "Your refund has been processed.",
} as const;
export type EmailTemplate = keyof typeof EMAIL_TEMPLATES;
const TEMPLATE_TEXT = new Map<string, string>(Object.entries(EMAIL_TEMPLATES));

export function emailEffect(template: EmailTemplate, accountId: string, objectId: string): string {
  return `email:${template}:${accountId}:${objectId}`;
}

/** Queue an effect inside the caller's transaction; skipped if this exact effect already exists. */
export async function queueEffect(tx: Prisma.TransactionClient, inboxEventId: string, effect: string): Promise<boolean> {
  const existing = await tx.outboxEffect.findFirst({ where: { effect }, select: { id: true } });
  if (existing) return false;
  await tx.outboxEffect.create({ data: { eventId: inboxEventId, effect } });
  return true;
}

// ---- Mock mailer (no email vendor in this repo — FJ0 decision A13) ---------------------------

export type SentMail = { to: string; template: EmailTemplate; text: string; effect: string };
const sent: SentMail[] = [];

/** Test/demo inspection of the mock mailer. */
export function sentMailForTests(): readonly SentMail[] {
  return sent;
}
export function clearSentMailForTests(): void {
  sent.length = 0;
}

/**
 * Deliver PENDING effects once. The row is claimed (PENDING → DONE) before sending, so a crash or
 * a parallel drain can never send twice (at-most-once for customer emails); a send error → FAILED.
 */
export async function drainOutbox(limit = 50): Promise<{ sent: number; failed: number }> {
  const pending = await prisma.outboxEffect.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, take: limit });
  let ok = 0;
  let failed = 0;
  for (const row of pending) {
    const claimed = await prisma.outboxEffect.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "DONE" } });
    if (claimed.count !== 1) continue;
    try {
      const [kind, template, accountId] = row.effect.split(":");
      const text = template ? TEMPLATE_TEXT.get(template) : undefined;
      if (kind !== "email" || !text || !accountId) throw new Error("unknown_effect");
      const account = await prisma.account.findUnique({ where: { id: accountId }, select: { owner: { select: { email: true } } } });
      if (!account) throw new Error("account_missing");
      const t = template as EmailTemplate;
      sent.push({ to: account.owner.email, template: t, text, effect: row.effect });
      ok += 1;
    } catch (error) {
      await prisma.outboxEffect.update({ where: { id: row.id }, data: { status: "FAILED" } });
      getLogger().warn({ type: "outbox", effectId: row.id, errClass: error instanceof Error ? error.message : "error" }, "outbox effect failed");
      failed += 1;
    }
  }
  return { sent: ok, failed };
}
