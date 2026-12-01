import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

describe("J1 typecheck", () => {
  it(
    "J1-T4 npm run typecheck passes",
    () => {
      const output = execFileSync(
        process.execPath,
        [path.join(root, "node_modules/typescript/bin/tsc"), "--noEmit"],
        { cwd: root, encoding: "utf8", timeout: 60_000 },
      );

      expect(output).toBe("");
    },
    60_000,
  );
});
