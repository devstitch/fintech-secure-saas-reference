import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { withApi } from "@/server/http/with-api";
import { json } from "@/server/http/json";
import { checkDefaultRateLimit, resetRateLimits } from "@/server/http/rate-limit";
import { RateLimitedError } from "@/server/http/errors";
import { callRoute } from "../helpers/call-route";
import { getEnv, resetEnvCache } from "@/server/config/env";

const LoginBody = z.object({ email: z.string(), password: z.string() }).strict();

function loginHandler() {
  return withApi(
    { auth: false, body: LoginBody, rateLimit: "login", route: "/api/auth/login" },
    async () => json(200, { ok: true }),
  );
}

describe("J7 rate limiting & Origin check", () => {
  afterEach(() => {
    resetRateLimits();
    resetEnvCache();
    process.env.TRUST_PROXY = "false";
  });

  it("J7-T1 6th login attempt within a minute for the same IP+email → 429 with Retry-After", async () => {
    const POST = loginHandler();
    const headers = {
      "content-type": "application/json",
      origin: getEnv().APP_ORIGIN,
    };
    const body = JSON.stringify({ email: "a@example.test", password: "Password1234!" });
    for (let i = 0; i < 5; i++) {
      const res = await callRoute(POST, { method: "POST", headers, body });
      expect(res.status).toBe(200);
    }
    const limited = await callRoute(POST, { method: "POST", headers, body });
    expect(limited.status).toBe(429);
    const jsonBody = await limited.json();
    expect(jsonBody.error.code).toBe("RATE_LIMITED");
    expect(limited.headers.get("Retry-After")).toBeTruthy();
  });

  it("J7-T2 21st login from the same IP across different emails within an hour → 429", async () => {
    const POST = loginHandler();
    const origin = getEnv().APP_ORIGIN;
    for (let i = 0; i < 20; i++) {
      const res = await callRoute(POST, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ email: `u${i}@example.test`, password: "Password1234!" }),
      });
      expect(res.status).toBe(200);
    }
    const limited = await callRoute(POST, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email: "u20@example.test", password: "Password1234!" }),
    });
    expect(limited.status).toBe(429);
  });

  it("J7-T3 default limiter keyed by user (two users from one IP are independent)", () => {
    for (let i = 0; i < 300; i++) checkDefaultRateLimit("user-a");
    expect(() => checkDefaultRateLimit("user-a")).toThrow(RateLimitedError);
    expect(() => checkDefaultRateLimit("user-b")).not.toThrow();
  });

  it("J7-T4 POST with Origin ≠ APP_ORIGIN → 403", async () => {
    const POST = withApi({ auth: false }, async () => json(200, { ok: true }));
    const res = await callRoute(POST, {
      method: "POST",
      headers: { origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("FORBIDDEN");
  });

  it("J7-T5 POST with no Origin header → 403", async () => {
    const POST = withApi({ auth: false }, async () => json(200, { ok: true }));
    const res = await callRoute(POST, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(403);
  });

  it("J7-T6 GET with a foreign Origin is not blocked by the Origin check", async () => {
    const GET = withApi({ auth: false }, async () => json(200, { ok: true }));
    const res = await callRoute(GET, {
      headers: { origin: "https://evil.example" },
    });
    expect(res.status).toBe(200);
  });

  it("J7-T7 spoofed X-Forwarded-For does not reset the login limiter", async () => {
    process.env.TRUST_PROXY = "false";
    resetEnvCache();
    const POST = loginHandler();
    const origin = getEnv().APP_ORIGIN;
    const body = JSON.stringify({ email: "spoof@example.test", password: "Password1234!" });
    for (let i = 0; i < 5; i++) {
      const res = await callRoute(POST, {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body,
      });
      expect(res.status).toBe(200);
    }
    const limited = await callRoute(POST, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        "x-forwarded-for": "203.0.113.99",
      },
      body,
    });
    expect(limited.status).toBe(429);
  });
});
