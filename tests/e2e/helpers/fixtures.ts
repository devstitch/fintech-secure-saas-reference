import { randomUUID } from "node:crypto";
import { e2ePrisma, SEED } from "./session";

/** Invoice + large pending refund requested by FIN-1 (dual-approval self-block). */
export async function seedLargeSelfRefund(): Promise<{
  refundId: string;
  accountId: string;
  invoiceId: string;
  fin1Id: string;
  amountCents: number;
}> {
  const fin1 = await e2ePrisma.user.findUniqueOrThrow({ where: { email: SEED["FIN-1"] } });
  const cuA = await e2ePrisma.user.findUniqueOrThrow({
    where: { email: SEED["CU-A"] },
    include: { account: true },
  });
  if (!cuA.account) throw new Error("CU-A has no account");

  const amountCents = 25_000; // above default dual-approval threshold (20_000)
  const invoiceId = randomUUID();
  const refundId = randomUUID();
  const stripeInvoiceId = `in_e2e_${invoiceId.replace(/-/g, "").slice(0, 16)}`;

  await e2ePrisma.invoice.create({
    data: {
      id: invoiceId,
      accountId: cuA.account.id,
      stripeInvoiceId,
      stripePaymentIntentId: `pi_e2e_${invoiceId.replace(/-/g, "").slice(0, 16)}`,
      amountDueCents: amountCents,
      amountPaidCents: amountCents,
      currency: "usd",
      status: "paid",
      periodStart: new Date(),
      periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });

  await e2ePrisma.refundRequest.create({
    data: {
      id: refundId,
      accountId: cuA.account.id,
      invoiceId,
      amountCents,
      reasonCode: "requested_by_customer",
      status: "PENDING_APPROVAL",
      requestedById: fin1.id,
      idempotencyKey: `refund:${invoiceId}:${refundId}`,
    },
  });

  return {
    refundId,
    accountId: cuA.account.id,
    invoiceId,
    fin1Id: fin1.id,
    amountCents,
  };
}

/** Dead webhook row so Admin can open Replay (no payload stored). */
export async function seedDeadWebhook(): Promise<{ id: string }> {
  const id = randomUUID();
  const stripeEventId = `evt_e2e_${id.replace(/-/g, "").slice(0, 18)}`;
  await e2ePrisma.webhookEvent.create({
    data: {
      id,
      provider: "stripe",
      stripeEventId,
      type: "invoice.payment_failed",
      objectId: `in_e2e_${id.slice(0, 8)}`,
      livemode: false,
      stripeCreatedAt: new Date(),
      status: "DEAD",
      attempts: 8,
      lastError: "SyntheticE2eError",
    },
  });
  return { id };
}

export async function cleanupRefundFixture(input: {
  refundId: string;
  invoiceId: string;
}): Promise<void> {
  await e2ePrisma.refundRequest.deleteMany({ where: { id: input.refundId } });
  await e2ePrisma.invoice.deleteMany({ where: { id: input.invoiceId } });
}

export async function cleanupWebhookFixture(id: string): Promise<void> {
  await e2ePrisma.webhookEvent.deleteMany({ where: { id } });
}
