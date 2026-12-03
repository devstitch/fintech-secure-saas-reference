import * as ops from "@/server/services/ops.service";
import { WebhookHistoryQuery } from "@/shared/schemas";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/admin/webhooks: webhook history (ADMIN all; FINANCE financial event types only). */
export const GET = withApi(
  { action: "webhook:read", auth: ["ADMIN", "FINANCE"], query: WebhookHistoryQuery, rateLimit: "default", route: "/api/admin/webhooks" },
  async ({ user, query }) => json(200, { events: await ops.webhookHistory(user!, query) }),
);
