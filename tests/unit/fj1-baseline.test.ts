import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

/** Directories that hold code/config carried over from the platform. Docs are excluded. */
const SCAN = ["src", "prisma", "scripts", "tests", "docker", ".github", "package.json", "Dockerfile",
  "docker-compose.yml", "docker-compose.test.yml", ".env.example", "eslint.config.mjs",
  "next.config.ts", "vitest.config.ts", "playwright.config.ts"];
const SELF = path.join("tests", "unit", "fj1-baseline.test.ts");

/** Healthcare / Week-1 case domain words that must not survive in this repo. */
const FORBIDDEN = [
  /\bpatients?\b/i, /\bclinician/i, /\bclinical/i, /\bappointment/i, /\bintake/i, /\bPHI\b/,
  /\bhealthcare\b/i, /break-?glass/i, /emergency[-_ ]?access/i, /care[-_ ]?team/i,
  /\binsurance\b/i, /\bFRONT_DESK\b/, /\bPRIVACY_OFFICER\b/, /\bminio\b/i, /\bS3_[A-Z_]+/,
  /VENDOR_AI/, /\bCaseNote\b/, /\bcases\.repo\b/, /\bai-summar/i,
];

/* eslint-disable security/detect-non-literal-fs-filename -- walks the repo's own files */
function walk(p: string, out: string[] = []): string[] {
  const full = path.join(root, p);
  if (!fs.existsSync(full)) return out;
  if (fs.statSync(full).isFile()) {
    out.push(p);
    return out;
  }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (["node_modules", ".next", "coverage"].includes(entry.name)) continue;
    walk(path.join(p, entry.name), out);
  }
  return out;
}

describe("FJ1 repo baseline", () => {
  it("FJ1-T3 repo contains no healthcare or case-management code (grep check)", () => {
    const offenders: string[] = [];
    for (const file of SCAN.flatMap((p) => walk(p))) {
      if (file === SELF || !/\.(ts|tsx|mjs|js|json|ya?ml|sql|prisma|sh|example)$|Dockerfile$/.test(file)) continue;
      const text = fs.readFileSync(path.join(root, file), "utf8");
      for (const re of FORBIDDEN) {
        const m = text.match(re);
        if (m) offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  describe("FJ1-T4 lint boundary rules", () => {
    const probe = path.join(root, "src/client/_fj1_t4_probe.ts");
    afterEach(() => {
      if (fs.existsSync(probe)) fs.unlinkSync(probe);
    });

    it(
      "FJ1-T4 client code importing src/server fails lint",
      () => {
        fs.writeFileSync(probe, `import { prisma } from "@/server/db";\nexport const leak = prisma;\n`, "utf8");
        let failed = false;
        let output = "";
        try {
          execFileSync(
            process.execPath,
            [path.join(root, "node_modules/eslint/bin/eslint.js"), probe, "--max-warnings", "0"],
            { cwd: root, encoding: "utf8", timeout: 60_000 },
          );
        } catch (error) {
          failed = true;
          const err = error as { stdout?: string; stderr?: string };
          output = `${err.stdout ?? ""}${err.stderr ?? ""}`;
        }
        expect(failed).toBe(true);
        expect(output).toMatch(/must not import from src\/server/);
      },
      60_000,
    );
  });
});
