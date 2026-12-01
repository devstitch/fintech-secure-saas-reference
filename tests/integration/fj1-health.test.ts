import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { callRoute } from "../helpers/call-route";

describe("FJ1 health", () => {
  it('FJ1-T1 GET /api/health → 200 {status:"ok"}, no-store, request id, nothing else', async () => {
    const response = await callRoute(GET, {
      method: "GET",
      url: "http://localhost:3000/api/health",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    // Liveness only: no version, env, DB or Stripe details.
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });
});
