import "server-only";

import { getEnv } from "@/server/config/env";

/**
 * Client IP for rate limiting.
 * Uses X-Forwarded-For only when TRUST_PROXY is configured; otherwise ignores
 * spoofed forwarding headers.
 */
export function clientIp(request: Request, fallback = "127.0.0.1"): string {
  const env = getEnv();
  if (env.TRUST_PROXY) {
    const forwarded = request.headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }
  return fallback;
}
