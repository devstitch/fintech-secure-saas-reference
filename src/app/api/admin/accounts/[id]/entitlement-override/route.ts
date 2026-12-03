import { EntitlementOverride, IdParam } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import { applyEntitlementOverride } from "@/server/services/admin-accounts.service";

export const runtime = "nodejs";

/** POST /api/admin/accounts/[id]/entitlement-override: time-boxed manual override (ADMIN, step-up; audited). */
export const POST = withApi(
  {
    action: "entitlement:override",
    auth: ["ADMIN"],
    params: IdParam,
    body: EntitlementOverride,
    rateLimit: "default",
    route: "/api/admin/accounts/[id]/entitlement-override",
  },
  async ({ user, params, body, requestId, request }) =>
    json(200, await applyEntitlementOverride(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
