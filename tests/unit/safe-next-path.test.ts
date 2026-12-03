import { describe, expect, it } from "vitest";
import { loginRedirectUrl, safeNextPath } from "@/shared/security/safe-next-path";

describe("safeNextPath (post-login redirect allowlist)", () => {
  it("accepts allowlisted FinTech app paths", () => {
    expect(safeNextPath("/billing")).toBe("/billing");
    expect(safeNextPath("/pricing")).toBe("/pricing");
    expect(safeNextPath("/support")).toBe("/support");
    expect(safeNextPath("/finance")).toBe("/finance");
    expect(safeNextPath("/mfa")).toBe("/mfa");

    expect(safeNextPath("/admin/users")).toBe("/admin/users");
    expect(safeNextPath("/admin/webhooks")).toBe("/admin/webhooks");
    expect(safeNextPath("/support/customers/4f1c0000-0000-4000-8000-000000000001")).toBe(
      "/support/customers/4f1c0000-0000-4000-8000-000000000001",
    );
  });

  it("rejects open-redirect tricks, unknown roots and the success page", () => {
    expect(safeNextPath("/\\example.org")).toBeNull();
    expect(safeNextPath("/%5Cexample.org")).toBeNull();
    expect(safeNextPath("/%5cexample.org")).toBeNull();
    expect(safeNextPath("/\\/x")).toBeNull();
    expect(safeNextPath("//example.org")).toBeNull();
    expect(safeNextPath("https://example.org")).toBeNull();
    expect(safeNextPath("http://example.org")).toBeNull();
    expect(safeNextPath("/login")).toBeNull();
    expect(safeNextPath("/")).toBeNull();
    expect(safeNextPath("/portal")).toBeNull();
    expect(safeNextPath("/billing/../admin")).toBeNull();
    // Query strings (e.g. ?session_id=cs_…) are never carried through the login redirect.
    expect(safeNextPath("/billing/success?session_id=cs_test_x")).toBe("/billing/success");
    expect(safeNextPath(undefined)).toBeNull();
  });

  it("loginRedirectUrl encodes next safely", () => {
    expect(loginRedirectUrl({ expired: true })).toBe("/login?expired=1");
    expect(loginRedirectUrl({ expired: true, next: "/billing" })).toBe(
      "/login?expired=1&next=%2Fbilling",
    );
    expect(loginRedirectUrl({ next: "/\\evil" })).toBe("/login");
  });
});
