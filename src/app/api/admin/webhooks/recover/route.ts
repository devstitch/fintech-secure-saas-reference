import * as ops from "@/server/services/ops.service";
import { WebhookRecover } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/admin/webhooks/recover: insert undelivered Stripe events for a window into the inbox (ADMIN, step-up; audited). */
export const POST = withApi(
  { action: "webhook:recover", auth: ["ADMIN"], body: WebhookRecover, rateLimit: "default", route: "/api/admin/webhooks/recover" },
  async ({ user, body, requestId, request }) => json(202, await ops.recoverUndelivered(user!, body, { requestId, ip: clientIp(request) })),
);
