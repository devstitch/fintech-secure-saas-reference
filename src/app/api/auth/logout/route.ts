import { clearSessionCookieHeader, parseSessionCookie } from "@/server/auth/session";
import { getEnv } from "@/server/config/env";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as authService from "@/server/services/auth.service";

export const runtime = "nodejs";

export const POST = withApi(
  {
    auth: true,
    rateLimit: "default",
    route: "/api/auth/logout",
  },
  async ({ user, requestId, request }) => {
    const token = parseSessionCookie(request.headers.get("cookie"));
    await authService.logout(user ?? null, token ?? null, { requestId, ip: clientIp(request) });
    const headers = new Headers();
    headers.set("Set-Cookie", clearSessionCookieHeader(getEnv().COOKIE_SECURE));
    return json(200, { ok: true }, { headers });
  },
);
