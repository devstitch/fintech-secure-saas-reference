import * as ops from "@/server/services/ops.service";
import { IdParam, WebhookReplay } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/admin/webhooks/[id]/replay: re-enqueue a DEAD event (ADMIN, step-up, written reason; audited). */
export const POST = withApi(
  { action: "webhook:replay", auth: ["ADMIN"], params: IdParam, body: WebhookReplay, rateLimit: "default", route: "/api/admin/webhooks/[id]/replay" },
  async ({ user, params, body, requestId, request }) => json(202, await ops.replayDeadEvent(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
