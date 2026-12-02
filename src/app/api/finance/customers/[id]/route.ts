import * as staff from "@/server/services/staff.service";
import { IdParam } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/finance/customers/[id]: Finance DTO incl. invoices, amounts, billing address; audited before return. */
export const GET = withApi(
  { action: "billing:read-address", auth: ["FINANCE"], params: IdParam, rateLimit: "default", route: "/api/finance/customers/[id]" },
  async ({ user, params, requestId, request }) => json(200, await staff.financeCustomerView(user!, params.id, { requestId, ip: clientIp(request) })),
);
