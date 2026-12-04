import { afterEach, describe, expect, it } from "vitest";
import { POST } from "@/app/csp-report/route";
import { resetRateLimits } from "@/server/http/rate-limit";
import { MAX_CSP_REPORT_BYTES, summariseCspReport } from "@/server/http/csp-report";
import { createTestLogger } from "@/server/logging";

/** POST /csp-report (docs/fintech/03 §7, 14): capped, rate limited, logs only directive + origin. */
afterEach(() => resetRateLimits());

const report = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3000/csp-report", {
      method: "POST",
      headers: { "content-type": "application/csp-report", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

describe("CSP report endpoint", () => {
  it("FE-R3-T1 204; logs the directive and blocked origin only (no path, query or raw body)", async () => {
    const cap = createTestLogger();
    try {
      const res = await report({
        "csp-report": {
          "violated-directive": "script-src-elem",
          "blocked-uri": "https://evil.example.test/x.js?token=secret123",
          "document-uri": "http://localhost:3000/billing?session=abc",
        },
      });
      expect(res.status).toBe(204);
      const line = cap.lines.find((l) => l.type === "csp_violation");
      expect(line).toMatchObject({ directive: "script-src-elem", blockedOrigin: "https://evil.example.test" });
      expect(JSON.stringify(cap.lines)).not.toMatch(/secret123|session=abc|x\.js/);
    } finally {
      cap.restore();
    }
  });

  it("FE-R3-T2 oversized or malformed bodies are discarded unlogged; still 204", async () => {
    const cap = createTestLogger();
    try {
      const big = JSON.stringify({ "csp-report": { "violated-directive": "img-src", pad: "x".repeat(MAX_CSP_REPORT_BYTES) } });
      expect((await report(big)).status).toBe(204);
      expect((await report("{not json")).status).toBe(204);
      expect(cap.lines.filter((l) => l.type === "csp_violation")).toHaveLength(0);
    } finally {
      cap.restore();
    }
  });

  it("FE-R3-T3 per-IP rate limit → 429", async () => {
    let last = 0;
    for (let i = 0; i < 121; i++) last = (await report({})).status;
    expect(last).toBe(429);
  });

  it("FE-R3-T4 Reporting API shape and keyword sources are summarised", () => {
    expect(summariseCspReport([{ body: { effectiveDirective: "style-src", blockedURL: "inline" } }])).toEqual({
      directive: "style-src",
      blockedOrigin: "inline",
    });
    expect(summariseCspReport(null)).toEqual({ directive: "unknown", blockedOrigin: "unknown" });
  });
});
