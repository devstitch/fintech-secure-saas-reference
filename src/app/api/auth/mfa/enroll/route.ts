import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as mfaService from "@/server/services/mfa.service";

export const runtime = "nodejs";

export const POST = withApi(
  { auth: true, rateLimit: "mfaChallenge", route: "/api/auth/mfa/enroll" },
  async ({ user }) => {
    const out = await mfaService.enrollMfa(user!);
    return json(200, out);
  },
);
