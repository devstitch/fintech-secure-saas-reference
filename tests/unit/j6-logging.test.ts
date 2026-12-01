import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  createTestLogger,
  getProductionLoggerOptions,
  toLoggableError,
} from "@/server/logging";
import { withApi } from "@/server/http/with-api";
import { json } from "@/server/http/json";
import { callRoute } from "../helpers/call-route";

describe("J6 logging & redaction", () => {
  let restore: (() => void) | undefined;

  afterEach(() => {
    restore?.();
    restore = undefined;
  });

  it("J6-T1 access log contains the route template, not the concrete UUID", async () => {
    const { lines, restore: r } = createTestLogger();
    restore = r;
    const caseId = "11111111-1111-4111-8111-111111111111";
    const GET = withApi(
      { auth: false, route: "/api/cases/[id]" },
      async () => json(200, { ok: true }),
    );
    await callRoute(GET, {
      url: `http://localhost:3000/api/cases/${caseId}`,
    });
    const access = lines.find((l) => l.type === "access");
    expect(access).toBeTruthy();
    expect(access?.route).toBe("/api/cases/[id]");
    expect(JSON.stringify(lines)).not.toContain(caseId);
  });

  it("J6-T2 logging an object with password/nationalId/email/token outputs [REDACTED]", () => {
    const { logger, lines, restore: r } = createTestLogger();
    restore = r;
    logger.info({
      password: "secret-pass",
      nationalId: "NID-123456",
      email: "a@example.test",
      token: "tok_abc",
      safe: "ok",
    });
    const line = lines.at(-1)!;
    expect(line.password).toBe("[REDACTED]");
    expect(line.nationalId).toBe("[REDACTED]");
    expect(line.email).toBe("[REDACTED]");
    expect(line.token).toBe("[REDACTED]");
    expect(line.safe).toBe("ok");
    expect(JSON.stringify(line)).not.toContain("secret-pass");
    expect(JSON.stringify(line)).not.toContain("NID-123456");
  });

  it("J6-T3 Cookie header value never appears in any log line", async () => {
    const { logger, lines, restore: r } = createTestLogger();
    restore = r;
    const cookieValue = "sf_session=SUPER_SECRET_COOKIE_VALUE";
    logger.info({
      req: { headers: { cookie: cookieValue, authorization: "Bearer xyz" } },
    });
    const blob = JSON.stringify(lines);
    expect(blob).not.toContain("SUPER_SECRET_COOKIE_VALUE");
    expect(blob).not.toContain(cookieValue);
    expect(blob).toMatch(/\[REDACTED\]/);
  });

  it("J6-T4 body containing \"NID-CANARY-93827\" never appears in logs", async () => {
    const { lines, restore: r } = createTestLogger();
    restore = r;
    const canary = "NID-CANARY-93827";
    const Body = z.object({ name: z.string() }).strict();
    const POST = withApi({ auth: false, body: Body }, async () => json(200, { ok: true }));
    await callRoute(POST, {
      method: "POST",
      url: "http://localhost:3000/api/cases",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ name: "ok", nationalId: canary }),
    });
    expect(JSON.stringify(lines)).not.toContain(canary);
  });

  it("J6-T5 Prisma error with parameters logged without parameter values", () => {
    const prismaErr = Object.assign(new Error('Invalid `prisma.user.findUnique()` invocation:\n\n{\n  where: {\n    email: "leak@example.test"\n  }\n}'), {
      name: "PrismaClientKnownRequestError",
      code: "P2002",
      clientVersion: "6.0.0",
      meta: { target: ["email"], email: "leak@example.test" },
    });
    const safe = toLoggableError(prismaErr);
    expect(safe.message).toBe("Database error");
    expect(safe.errClass).toBe("PrismaClientKnownRequestError");
    expect(safe.code).toBe("P2002");
    expect(JSON.stringify(safe)).not.toContain("leak@example.test");
    expect(JSON.stringify(safe)).not.toMatch(/email/);
  });

  it("J6-T6 production config does not use a pretty transport", () => {
    const opts = getProductionLoggerOptions();
    expect(opts.transport).toBeUndefined();
    expect(JSON.stringify(opts)).not.toMatch(/pino-pretty|pretty/i);
  });
});
