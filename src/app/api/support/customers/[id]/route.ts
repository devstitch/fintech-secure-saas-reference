import * as staff from "@/server/services/staff.service";
import { IdParam } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/support/customers/[id]: Support DTO (no amounts history, address or invoice links); audited before return. */
export const GET = withApi(
  { action: "customer:read-identity", auth: ["SUPPORT"], params: IdParam, rateLimit: "default", route: "/api/support/customers/[id]" },
  async ({ user, params, requestId, request }) => json(200, await staff.supportCustomerView(user!, params.id, { requestId, ip: clientIp(request) })),
);
