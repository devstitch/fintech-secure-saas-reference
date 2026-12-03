import { randomUUID } from "node:crypto";
import { POST as stripeWebhookPost } from "@/app/api/webhooks/stripe/route";
import { signWebhookPayloadForTests } from "@/server/payments/stripe-client";
import { callRoute } from "./call-route";

/** A Stripe event envelope (synthetic). `object` is the snapshot Stripe would embed. */
export function stripeEvent(type: string, object: Record<string, unknown>, over: Record<string, unknown> = {}) {
  return {
    id: `evt_test_${randomUUID().replace(/-/g, "")}`,
    object: "event",
    api_version: "2026-11-18.endive",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 1,
    type,
    data: { object },
    ...over,
  };
}

/** POST an event to /api/webhooks/stripe signed with the SDK's test helper (docs/fintech/06 §5). */
export function postSignedEvent(
  event: unknown,
  opts: { secret?: string; timestamp?: number; tamper?: (raw: string) => string; header?: string | null } = {},
) {
  const raw = JSON.stringify(event);
  const secret = opts.secret ?? process.env.STRIPE_WEBHOOK_SECRET!;
  const header = opts.header === undefined ? signWebhookPayloadForTests(raw, secret, opts.timestamp) : opts.header;
  return callRoute(stripeWebhookPost, {
    method: "POST",
    url: "http://localhost:3000/api/webhooks/stripe",
    headers: { "content-type": "application/json", ...(header ? { "stripe-signature": header } : {}) },
    body: opts.tamper ? opts.tamper(raw) : raw,
  });
}
