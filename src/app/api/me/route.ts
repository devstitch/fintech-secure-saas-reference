import { idleTimeoutMsForRole } from "@/server/auth/session";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

export const GET = withApi(
  { auth: true, rateLimit: "default", route: "/api/me" },
  async ({ user }) => {
    return json(200, {
      id: user!.id,
      email: user!.email,
      displayName: user!.displayName,
      role: user!.role,
      idleTimeoutSeconds: Math.floor(idleTimeoutMsForRole(user!.role) / 1000),
      mfaCompleted: Boolean(user!.mfaCompletedAt),
    });
  },
);
