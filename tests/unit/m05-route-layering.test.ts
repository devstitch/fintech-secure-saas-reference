import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const apiDir = path.join(root, "src/app/api");

function routeFiles(dir: string, out: string[] = []): string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- walks the repo's own src/app/api
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) routeFiles(full, out);
    else if (/^route\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Platform layers: route handler → service → repo/db. A handler that talks to Prisma (or writes
 * audit rows) itself skips the service layer, where policy and transactions live (M-05).
 */
const FORBIDDEN = [
  /from\s+["']@\/server\/db\//,
  /from\s+["']@\/server\/repos\//,
  /from\s+["']@\/server\/audit\/audit["']/,
  /from\s+["']@prisma\/client["']/,
  /\bprisma\.\w+\./,
];

describe("M-05 route handler layering", () => {
  it("M05-T1 no route handler under src/app/api uses Prisma, repos or the audit writer directly", () => {
    const files = routeFiles(apiDir);
    expect(files.length).toBeGreaterThanOrEqual(9); // FJ1: health, me, auth/* — grows with each phase
    const offenders: string[] = [];
    for (const file of files) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- paths come from routeFiles()
      const src = fs.readFileSync(file, "utf8");
      for (const re of FORBIDDEN) {
        if (re.test(src)) offenders.push(`${path.relative(root, file)} matches ${re}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("M05-T2 login, register and logout delegate to auth.service", () => {
    for (const name of ["login", "register", "logout"]) {
      const file = path.join(apiDir, "auth", name, "route.ts");
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed route paths
      const src = fs.readFileSync(file, "utf8");
      expect(src).toMatch(/from "@\/server\/services\/auth\.service"/);
      expect(src).toContain(`authService.${name}(`);
    }
  });
});
