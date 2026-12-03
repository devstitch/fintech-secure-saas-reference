import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import { receiveStripeWebhook } from "@/server/webhooks/receive";

export const runtime = "nodejs";

/**
 * POST /api/webhooks/stripe (FJ7, docs/fintech/06). Raw body → verify → inbox → 200 fast.
 * No session, no Origin check (W12); per-IP rate limit; body never parsed before verification.
 */
export const POST = withApi(
  { webhook: true, rateLimit: "webhook", route: "/api/webhooks/stripe", bodyLimit: 512 * 1024 },
  async ({ request, rawBody, requestId }) => {
    await receiveStripeWebhook(rawBody, request.headers.get("stripe-signature"), { requestId, ip: clientIp(request) });
    return json(200, { received: true });
  },
);
