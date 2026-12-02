import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { startKyc } from "@/server/kyc/workflow";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/kyc/start: start the provider-hosted identity flow (documents go to the provider, not us). */
export const POST = withApi(
  { action: "kyc:start", rateLimit: "default", route: "/api/kyc/start" },
  async ({ user, requestId, request }) => json(200, await startKyc(user!, { requestId, ip: clientIp(request) })),
);
