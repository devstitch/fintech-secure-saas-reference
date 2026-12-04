import { NextResponse } from "next/server";
import { clientIp } from "@/server/http/client-ip";
import { readCappedJson, summariseCspReport } from "@/server/http/csp-report";
import { RateLimitedError } from "@/server/http/errors";
import { checkCspReportRateLimit } from "@/server/http/rate-limit";
import { getLogger } from "@/server/logging/logger";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };

/**
 * POST /csp-report: CSP violation reports (docs/fintech/03 §7, listed in docs/fintech/14).
 * Unauthenticated (browsers send no session), so: per-IP rate limit, 8 KB cap, body never stored
 * or logged raw. Only the violated directive and the blocked URL's origin are logged (no paths
 * or query strings, which could carry tokens). Always 204 unless rate limited.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    checkCspReportRateLimit(clientIp(request));
  } catch (error) {
    if (error instanceof RateLimitedError) {
      await request.body?.cancel().catch(() => undefined);
      return new NextResponse(null, { status: 429, headers: noStore });
    }
    throw error;
  }
  const report = await readCappedJson(request);
  if (report) {
    getLogger().warn({ type: "csp_violation", ...summariseCspReport(report) }, "csp violation reported");
  }
  return new NextResponse(null, { status: 204, headers: noStore });
}

export async function GET(): Promise<Response> {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
