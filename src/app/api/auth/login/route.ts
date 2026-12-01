import { Login } from "@/shared/schemas";
import { ABSOLUTE_TTL_MS, sessionCookieHeader } from "@/server/auth/session";
import { getEnv } from "@/server/config/env";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as authService from "@/server/services/auth.service";

export const runtime = "nodejs";

export const POST = withApi(
  {
    auth: false,
    body: Login,
    rateLimit: "login",
    route: "/api/auth/login",
  },
  async ({ body, requestId, request }) => {
    const { token } = await authService.login(body, {
      requestId,
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    const headers = new Headers();
    headers.set(
      "Set-Cookie",
      sessionCookieHeader(token, {
        secure: getEnv().COOKIE_SECURE,
        maxAgeSeconds: Math.floor(ABSOLUTE_TTL_MS / 1000),
      }),
    );
    return json(200, { ok: true }, { headers });
  },
);
