import { describe, expect, it } from "vitest";
import { formatCents } from "@/lib/money";

describe("FH6 money formatting", () => {
  it("FH6-T3 money formatting correct for cents/currencies", () => {
    expect(formatCents(0, "usd")).toBe("$0.00");
    expect(formatCents(1, "USD")).toBe("$0.01");
    expect(formatCents(49_00, "usd")).toBe("$49.00");
    expect(formatCents(123_456, "usd")).toBe("$1,234.56");
    expect(formatCents(-250, "usd")).toBe("-$2.50");
    expect(formatCents(1000, "eur")).toMatch(/10\.00/);
    expect(formatCents(1000, "gbp")).toMatch(/10\.00/);
    // Invalid currency falls back without floating-point drift.
    expect(formatCents(199, "not-a-currency")).toBe("1.99 NOT-A-CURRENCY");
    expect(formatCents(100, "  usd  ")).toBe("$1.00");
  });
});
