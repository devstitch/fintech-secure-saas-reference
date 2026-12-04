/** Helpers for POST /csp-report (src/app/csp-report/route.ts). */

/** Reports are small; anything larger is discarded unread. */
export const MAX_CSP_REPORT_BYTES = 8 * 1024;

export async function readCappedJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!request.body || declared > MAX_CSP_REPORT_BYTES) {
    await request.body?.cancel().catch(() => undefined);
    return null;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_CSP_REPORT_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    return null; // malformed reports are ignored
  }
}

/** Accepts both report-uri (`{"csp-report":{...}}`) and Reporting API (`[{body:{...}}]`) shapes. */
export function summariseCspReport(report: unknown): { directive: string; blockedOrigin: string } {
  const first = Array.isArray(report) ? (report[0] as { body?: unknown } | undefined)?.body : report;
  const body = (first && typeof first === "object" && "csp-report" in first ? first["csp-report"] : first) as
    | Record<string, unknown>
    | undefined;
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      // eslint-disable-next-line security/detect-object-injection -- k comes from a fixed list of report keys
      const v = body?.[k];
      if (typeof v === "string") return v;
    }
    return "";
  };
  const directive = pick("effectiveDirective", "effective-directive", "violated-directive").slice(0, 64);
  const blocked = pick("blockedURL", "blocked-uri");
  let blockedOrigin = blocked.slice(0, 32); // "inline", "eval", etc.
  try {
    blockedOrigin = new URL(blocked).origin;
  } catch {
    /* keyword, not a URL */
  }
  return { directive: directive || "unknown", blockedOrigin: blockedOrigin || "unknown" };
}
