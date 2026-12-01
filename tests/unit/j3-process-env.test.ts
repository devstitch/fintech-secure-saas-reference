import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

describe("J3 process.env allowlist", () => {
  it("J3-T9 no file outside the allowed list reads process.env", () => {
    const output = execFileSync(process.execPath, [path.join(root, "scripts/check-process-env.mjs")], {
      cwd: root,
      encoding: "utf8",
    });
    expect(output).toMatch(/J3-T9 ok/);
  });
});
