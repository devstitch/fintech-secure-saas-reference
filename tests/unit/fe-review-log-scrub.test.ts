import { describe, expect, it } from "vitest";
import { luhnValid } from "@/server/http/card-guard";
import { scrubLogLine } from "@/server/logging/logger";

/** Regression: pino's epoch-ms `time` passed Luhn ~10% of the time and was redacted → invalid JSON (flaky J6-T1). */
describe("log scrubbing keeps pino lines valid JSON", () => {
  it("FE-R1-T1 timestamp kept; card numbers in strings, numbers and keys redacted; line stays JSON", () => {
    let t = 1_796_365_242_784;
    while (!luhnValid(String(t))) t++;
    // Assembled at runtime so no card-shaped literal sits in the repo (FT-28).
    const card = ["4242", "4242", "4242", "4242"].join("");
    const line = `{"level":30,"time":${t},"service":"x","msg":"paid ${card}","n":${card},"o":{"${card}":1}}\n`;
    const out = scrubLogLine(line);
    expect(out.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(out) as { time: number; msg: string; n: unknown; o: Record<string, number> };
    expect(parsed.time).toBe(t);
    expect(parsed.msg).toBe("paid [REDACTED_PAN]");
    expect(parsed.n).toBe("[REDACTED_PAN]");
    expect(Object.keys(parsed.o)).toEqual(["[REDACTED_PAN]"]);
    expect(out).not.toContain(card);
  });

  it("FE-R1-T2 non-JSON input falls back to text redaction", () => {
    const spaced = ["4242", "4242", "4242", "4242"].join(" ");
    expect(scrubLogLine(`not json ${spaced}`)).toBe("not json [REDACTED_PAN]");
  });
});
