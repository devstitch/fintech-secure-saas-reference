import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import { receiveKycWebhook } from "@/server/kyc/workflow";

export const runtime = "nodejs";

/** POST /api/webhooks/kyc: provider signature only (no session, no Origin); verify, inbox, 200 fast. */
export const POST = withApi(
  { webhook: true, rateLimit: "webhook", route: "/api/webhooks/kyc", bodyLimit: 64 * 1024 },
  async ({ request, rawBody, requestId }) => {
    await receiveKycWebhook(rawBody, request.headers.get("x-kyc-signature"), { requestId, ip: clientIp(request) });
    return json(200, { received: true });
  },
);
