import { CheckoutSessionReq, ClientNonce } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { ValidationFailedError } from "@/server/http/errors";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import { createCheckoutSession } from "@/server/payments/checkout";

export const runtime = "nodejs";

/** POST /api/billing/checkout-session — body {planId} only (unknown keys → 400, FT-14). */
export const POST = withApi(
  { action: "checkout:create", body: CheckoutSessionReq, rateLimit: "default", route: "/api/billing/checkout-session" },
  async ({ user, body, requestId, request }) => {
    const header = request.headers.get("idempotency-key");
    let nonce = requestId;
    if (header !== null) {
      const parsed = ClientNonce.safeParse(header);
      if (!parsed.success) throw new ValidationFailedError([{ path: "Idempotency-Key", issue: "must_be_uuid" }]);
      nonce = parsed.data;
    }
    return json(200, await createCheckoutSession(user!, body.planId, nonce, { requestId, ip: clientIp(request) }));
  },
);
