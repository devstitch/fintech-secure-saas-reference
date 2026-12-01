import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GET as healthGet } from "@/app/api/health/route";
import { withApi } from "@/server/http/with-api";
import { json } from "@/server/http/json";
import { callRoute } from "../helpers/call-route";
import { middleware } from "@/middleware";
import { NextRequest } from "next/server";

const root = path.resolve(__dirname, "../..");

describe("J5 withApi pipeline", () => {
  it("J5-T1 response includes x-request-id; valid incoming id echoed; invalid id replaced", async () => {
    const valid = "11111111-1111-4111-8111-111111111111";
    const echoed = await callRoute(healthGet, {
      headers: { "x-request-id": valid },
    });
    expect(echoed.headers.get("x-request-id")).toBe(valid);

    const invalid = await callRoute(healthGet, {
      headers: { "x-request-id": "not-a-uuid" },
    });
    const replaced = invalid.headers.get("x-request-id");
    expect(replaced).toBeTruthy();
    expect(replaced).not.toBe("not-a-uuid");
  });

  it("J5-T2 baseline security headers present; X-Powered-By absent", async () => {
    const req = new NextRequest("http://localhost:3000/api/health");
    const res = middleware(req);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("X-Powered-By")).toBeNull();
  });

  it("J5-T3 JSON body > 100 KB → 413 PAYLOAD_TOO_LARGE", async () => {
    const Body = z.object({ data: z.string() }).strict();
    const POST = withApi({ auth: false, body: Body }, async () => json(200, { ok: true }));
    const big = "x".repeat(101 * 1024);
    const res = await callRoute(POST, {
      method: "POST",
      url: "http://localhost:3000/api/test",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "content-length": String(Buffer.byteLength(JSON.stringify({ data: big }), "utf8")),
      },
      body: JSON.stringify({ data: big }),
    });
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("J5-T4 malformed JSON → 400 VALIDATION_FAILED; no parser message or stack", async () => {
    const Body = z.object({ a: z.string() }).strict();
    const POST = withApi({ auth: false, body: Body }, async () => json(200, { ok: true }));
    const res = await callRoute(POST, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: "{not-json",
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(JSON.stringify(body)).not.toMatch(/SyntaxError|stack|Unexpected/i);
  });

  it("J5-T5 unknown key in body → 400 with fields[].path and the value NOT in the response", async () => {
    const Body = z.object({ name: z.string() }).strict();
    const POST = withApi({ auth: false, body: Body }, async () => json(200, { ok: true }));
    const secret = "SHOULD_NOT_LEAK_VALUE";
    const res = await callRoute(POST, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ name: "ok", role: secret }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(body.error.fields?.some((f: { path: string }) => f.path.includes("role"))).toBe(true);
    expect(JSON.stringify(body)).not.toContain(secret);
  });

  it("J5-T6 handler throws generic Error → 500 INTERNAL; no stack, file paths or SQL", async () => {
    const GET = withApi({ auth: false }, async () => {
      throw new Error("boom at D:\\\\secret\\\\path SELECT * FROM users");
    });
    const res = await callRoute(GET);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toMatch(/boom|secret|SELECT|stack/i);
  });

  it("J5-T7 every route.ts under src/app/api exports only withApi-wrapped handlers", () => {
    const apiRoot = path.join(root, "src/app/api");
    const routeFiles: string[] = [];
    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "route.ts") routeFiles.push(full);
      }
    }
    walk(apiRoot);
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      const text = fs.readFileSync(file, "utf8");
      expect(text).toMatch(/withApi\s*\(/);
      // Direct NextResponse.json / bare export async function GET without withApi is banned
      // except through withApi assignment.
      expect(text).toMatch(/export const (GET|POST|PATCH|PUT|DELETE)\s*=\s*withApi/);
    }
  });

  it("J5-T8 middleware.ts imports nothing from src/server/db, auth or policy", () => {
    const text = fs.readFileSync(path.join(root, "src/middleware.ts"), "utf8");
    expect(text).not.toMatch(/@\/server\/(db|auth|policy)/);
    expect(text).not.toMatch(/from ["'].*server\/(db|auth|policy)/);
  });
});
