import * as staff from "@/server/services/staff.service";
import { CustomerSearch } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/support/customers/search: minimal customer lookup by email or account id (audited with a query HMAC). */
export const POST = withApi(
  { action: "customer:lookup", auth: ["SUPPORT", "FINANCE", "ADMIN"], body: CustomerSearch, rateLimit: "default", route: "/api/support/customers/search" },
  async ({ user, body, requestId, request }) => json(200, { results: await staff.searchCustomers(user as never, body, { requestId, ip: clientIp(request) }) }),
);
