import { describe, expect, it } from "vitest";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as stepUpPost } from "@/app/api/auth/step-up/route";
import { callRoute } from "../helpers/call-route";
import { ensureUser } from "../helpers/auth";
import {
  NPI_CANARY_NAME,
  ORIGIN,
  captureLogs,
  loginAs,
  setupSecurityFixtures,
} from "./helpers/fixtures";

/**
 * Platform log-leakage check (precursor to FT-26, which FJ15 extends to every FinTech flow).
 * Canaries travel through auth flows, including rejected bodies; none may reach the logs.
 */
const fx = setupSecurityFixtures();
const CANARY_EMAIL = "npi.canary@sec.example.test";
const CANARY_PASSWORD = "CanaryPassword-Leak-77";

describe("Platform log leakage", () => {
  it("FJ1-T2 logs contain no canary name, email, password, token or cookie", async () => {
    const { lines, restore } = captureLogs();
    try {
      await ensureUser(fx.prisma, { email: CANARY_EMAIL, role: "CUSTOMER", password: CANARY_PASSWORD });
      const post = (route: typeof loginPost, url: string, body: unknown, cookie?: string) =>
        callRoute(route, {
          method: "POST",
          url,
          headers: {
            origin: ORIGIN,
            "content-type": "application/json",
            ...(cookie ? { cookie } : {}),
          },
          body: JSON.stringify(body),
        });

      // Successful + failed logins, a rejected registration carrying an unknown key.
      await post(loginPost, "http://localhost:3000/api/auth/login", { email: CANARY_EMAIL, password: CANARY_PASSWORD });
      await post(loginPost, "http://localhost:3000/api/auth/login", { email: CANARY_EMAIL, password: "wrong-password-123" });
      await post(registerPost, "http://localhost:3000/api/auth/register", {
        email: CANARY_EMAIL,
        password: CANARY_PASSWORD,
        legalName: NPI_CANARY_NAME,
      });
      const { cookie, token } = await loginAs(fx.users.finance1.email);
      await post(stepUpPost, "http://localhost:3000/api/auth/step-up", { password: CANARY_PASSWORD, code: "000000" }, cookie);

      const blob = JSON.stringify(lines);
      expect(lines.length).toBeGreaterThan(0); // the logger really captured these requests
      for (const canary of [NPI_CANARY_NAME, CANARY_EMAIL, CANARY_PASSWORD]) {
        expect(blob).not.toContain(canary);
      }
      expect(blob).not.toContain(token);
      expect(blob).not.toMatch(/sf_session=/i);
      expect(blob).not.toMatch(/"cookie"\s*:/i);
    } finally {
      restore();
    }
  });
});
