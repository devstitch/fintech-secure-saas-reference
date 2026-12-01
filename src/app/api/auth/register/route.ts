import { Register } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as authService from "@/server/services/auth.service";

export const runtime = "nodejs";

/** Public registration — always the same response body (no enumeration). CUSTOMER only. */
export const POST = withApi(
  {
    auth: false,
    body: Register,
    rateLimit: "register",
    route: "/api/auth/register",
  },
  async ({ body, requestId, request }) => {
    await authService.register(body, { requestId, ip: clientIp(request) });
    return json(201, { ok: true });
  },
);
