import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as mfaService from "@/server/services/mfa.service";

export const runtime = "nodejs";

/** POST /api/auth/mfa/skip — non-production only; marks session MFA-complete. */
export const POST = withApi(
  { auth: true, rateLimit: "mfaChallenge", route: "/api/auth/mfa/skip" },
  async ({ user }) => {
    await mfaService.skipMfaForNow(user!);
    return json(200, { ok: true });
  },
);
