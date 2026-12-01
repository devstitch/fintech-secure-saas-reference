import { StepUp } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as mfaService from "@/server/services/mfa.service";

export const runtime = "nodejs";

export const POST = withApi(
  {
    auth: true,
    body: StepUp,
    rateLimit: "mfaChallenge",
    route: "/api/auth/step-up",
  },
  async ({ user, body, requestId, request }) => {
    await mfaService.stepUp(user!, body, {
      requestId,
      ip: clientIp(request),
    });
    return json(200, { ok: true });
  },
);
