import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as stepUpPost } from "@/app/api/auth/step-up/route";
import * as mfaService from "@/server/services/mfa.service";
import { callRoute } from "../helpers/call-route";
import { ORIGIN, loginAs, setupSecurityFixtures } from "./helpers/fixtures";

/** Platform error contract: no stack traces, SQL, paths or library names in responses. */
const fx = setupSecurityFixtures();

function assertSafeError(body: unknown) {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/at\s+\w+\s+\(/);
  expect(text).not.toMatch(/node_modules/);
  expect(text).not.toMatch(/prisma/i);
  expect(text).not.toMatch(/SELECT |INSERT |UPDATE /i);
  expect(text).not.toMatch(/[A-Z]:\|\/Users\/|\/home\//);
  expect(body).toHaveProperty("error.code");
  expect(body).toHaveProperty("error.message");
  expect(body).toHaveProperty("error.requestId");
}

describe("Platform error leakage", () => {
  it("FJ1-T2 malformed JSON, unknown keys and a forced DB error → error contract only", async () => {
    const malformed = await callRoute(loginPost, {
      method: "POST",
      url: "http://localhost:3000/api/auth/login",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: "{not-json",
    });
    expect(malformed.status).toBe(400);
    const malformedBody = await malformed.json();
    expect(malformedBody.error.code).toBe("VALIDATION_FAILED");
    assertSafeError(malformedBody);

    // Strict schemas: unknown keys rejected, key name reported, value never echoed.
    const extra = await callRoute(loginPost, {
      method: "POST",
      url: "http://localhost:3000/api/auth/login",
      headers: { origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ email: "x@example.test", password: "abcdefghijkl", priceId: "price_evil" }),
    });
    expect(extra.status).toBe(400);
    const extraBody = await extra.json();
    expect(JSON.stringify(extraBody)).toContain("priceId");
    expect(JSON.stringify(extraBody)).not.toContain("price_evil");
    assertSafeError(extraBody);

    const { cookie } = await loginAs(fx.users.finance1.email);
    const spy = vi.spyOn(mfaService, "stepUp").mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("forced SELECT * FROM users at /secret/path", {
        code: "P2010",
        clientVersion: "test",
      }),
    );
    try {
      const forced = await callRoute(stepUpPost, {
        method: "POST",
        url: "http://localhost:3000/api/auth/step-up",
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ password: "CorrectHorseBattery!", code: "123456" }),
      });
      expect(forced.status).toBe(500);
      const body = await forced.json();
      expect(body.error.code).toBe("INTERNAL");
      assertSafeError(body);
      expect(JSON.stringify(body)).not.toContain("/secret/path");
    } finally {
      spy.mockRestore();
    }
  });
});
