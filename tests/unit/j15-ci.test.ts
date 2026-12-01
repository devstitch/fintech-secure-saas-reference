import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = process.cwd();

// J15-T4/T5 (AC-19/AC-20 red-run evidence docs) are platform-repo evidence; the FinTech
// equivalents are FT-30 (gitleaks, FJ2/FJ15) and the dependency gate evidence in FJ15.
describe("J15 CI & release gates", () => {
  it("J15-T1 workflow lint passes (actionlint if available; otherwise explain)", () => {
    try {
      execFileSync("actionlint", ["-version"], { encoding: "utf8" });
    } catch {
      // actionlint not installed locally — structure validated by J15-T2/T3 scripts instead.
      expect(existsSync(join(root, ".github/workflows/ci.yml"))).toBe(true);
      expect(existsSync(join(root, ".github/workflows/codeql.yml"))).toBe(true);
      return;
    }
    execFileSync("actionlint", [".github/workflows"], { cwd: root, encoding: "utf8" });
  });

  it("J15-T2 every uses: references a 40-char SHA (script check)", () => {
    const out = execFileSync(process.execPath, ["scripts/check-workflow-pins.mjs"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(out).toMatch(/ok:/);
    // Ensure the regex actually found uses: lines (not a vacuous pass).
    expect(out).toMatch(/ok: [1-9]\d* workflow/);
  });

  it("J15-T2b pin check fails on an unpinned fixture workflow", () => {
    let threw = false;
    let combined = "";
    try {
      execFileSync(process.execPath, ["scripts/check-workflow-pins.mjs", "tests/fixtures/workflows"], {
        cwd: root,
        encoding: "utf8",
      });
    } catch (err) {
      threw = true;
      const e = err as { stdout?: string; stderr?: string; status?: number };
      combined = `${e.stdout ?? ""}${e.stderr ?? ""}`;
      expect(e.status).not.toBe(0);
    }
    expect(threw).toBe(true);
    expect(combined).toMatch(/not SHA-pinned|unpinned/i);
  });

  it("J15-T3 default workflow permissions are read-only (script check)", () => {
    execFileSync(process.execPath, ["scripts/check-workflow-pins.mjs"], {
      cwd: root,
      encoding: "utf8",
    });
    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toMatch(/^permissions:\r?\n\s+contents:\s*read/m);
  });


  it("J15-T8 gitleaks keeps the default ruleset, scans the commit range, verifies its download", () => {
    const toml = readFileSync(join(root, ".gitleaks.toml"), "utf8");
    expect(toml).toMatch(/^\[extend\]\r?\n\s*useDefault\s*=\s*true/m);
    expect(toml).toMatch(/id = "sf-canary-secret"/);

    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    expect(ci).not.toMatch(/--no-git/);
    expect(ci).toMatch(/gitleaks git \. --log-opts="\$\{RANGE\}"/);
    expect(ci).toMatch(/GITLEAKS_SHA256:\s*[0-9a-f]{64}\b/);
    expect(ci).toMatch(/sha256sum --check --strict/);
    // Checksum must be verified before the archive is unpacked.
    expect(ci.indexOf("sha256sum --check")).toBeLessThan(ci.indexOf("tar -xzf"));

    // Every .gitleaksignore entry is an exact fingerprint (commit:file:rule:line), never a path glob.
    const ignore = readFileSync(join(root, ".gitleaksignore"), "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.startsWith("#"));
    for (const line of ignore) expect(line).toMatch(/^[0-9a-f]{40}:[^:]+:[a-z0-9-]+:\d+$/);
  });

  it("J15-T9 audit gate: allowlist is GHSA IDs with reason + expiry; unknown or expired fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "sf-audit-"));
    const report = (ghsa: string, severity = "high") => {
      const file = join(dir, `${ghsa}-${severity}.json`);
      writeFileSync(
        file,
        JSON.stringify({
          vulnerabilities: {
            pkg: {
              severity,
              via: [{ source: 1, url: `https://github.com/advisories/${ghsa}`, severity }],
            },
            alias: { severity, via: ["pkg"] },
          },
        }),
      );
      return file;
    };
    const run = (file: string, now = "2026-11-16") => {
      try {
        execFileSync(process.execPath, ["scripts/check-audit.mjs", file, `--now=${now}`], {
          cwd: root,
          encoding: "utf8",
          stdio: "pipe",
        });
        return 0;
      } catch (err) {
        return (err as { status?: number }).status ?? 1;
      }
    };

    const src = readFileSync(join(root, "scripts/check-audit.mjs"), "utf8");
    const ids = [...src.matchAll(/id: "(GHSA-[a-z0-9-]+)"/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(0);
    expect(src).not.toMatch(/ALLOW_PACKAGES/); // no package-name allowlist
    expect([...src.matchAll(/reason:\s+"/g)].length).toBe(ids.length);
    expect([...src.matchAll(/expires: "\d{4}-\d{2}-\d{2}"/g)].length).toBe(ids.length);

    expect(run(report(ids[0]!))).toBe(0); // allowlisted, not expired
    expect(run(report("GHSA-xxxx-yyyy-zzzz"))).toBe(1); // unknown high
    expect(run(report("GHSA-xxxx-yyyy-zzzz", "critical"))).toBe(1); // unknown critical
    expect(run(report("GHSA-xxxx-yyyy-zzzz", "moderate"))).toBe(0); // below gate
    expect(run(report(ids[0]!), "2099-01-01")).toBe(1); // allowlisted but expired
  });

  it("J15-T10 Trivy scans OS and library packages", () => {
    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toMatch(/vuln-type:\s*os,library/);
    expect(ci).not.toMatch(/vuln-type:\s*os\s*$/m);
  });

  it("J15-T11 CodeQL SARIF is kept and high-severity findings fail the job", () => {
    const wf = readFileSync(join(root, ".github/workflows/codeql.yml"), "utf8");
    expect(wf).toMatch(/output:\s*codeql-sarif/);
    expect(wf).toMatch(/actions\/upload-artifact@[0-9a-f]{40}/);
    expect(wf).toMatch(/node scripts\/check-sarif\.mjs codeql-sarif/);

    const dir = mkdtempSync(join(tmpdir(), "sf-sarif-"));
    const sarif = (sev: string) => {
      const sub = mkdtempSync(join(dir, "s-"));
      writeFileSync(
        join(sub, "js.sarif"),
        JSON.stringify({
          runs: [
            {
              tool: {
                driver: { name: "CodeQL", rules: [] },
                extensions: [
                  { name: "pack", rules: [{ id: "js/x", properties: { "security-severity": sev } }] },
                ],
              },
              results: [
                {
                  ruleId: "js/x",
                  rule: { id: "js/x", index: 0, toolComponent: { index: 0 } },
                  locations: [{ physicalLocation: { artifactLocation: { uri: "a.ts" }, region: { startLine: 1 } } }],
                },
              ],
            },
          ],
        }),
      );
      return sub;
    };
    const run = (target: string) => {
      try {
        execFileSync(process.execPath, ["scripts/check-sarif.mjs", target], {
          cwd: root,
          encoding: "utf8",
          stdio: "pipe",
        });
        return 0;
      } catch (err) {
        return (err as { status?: number }).status ?? 1;
      }
    };

    expect(run(sarif("8.8"))).toBe(1); // high
    expect(run(sarif("9.8"))).toBe(1); // critical
    expect(run(sarif("5.0"))).toBe(0); // medium passes
    expect(run(mkdtempSync(join(dir, "empty-")))).toBe(1); // no SARIF = fail closed
  });

  it("J15-T12 J2-T4 runs in the container job and cannot pass silently", () => {
    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    const container = ci.slice(ci.indexOf("\n  container:"));
    expect(container).toMatch(/SECUREFLOW_IMAGE:\s*secureflow-fintech:ci/);
    expect(container).toMatch(/-t "J2-T4"/);
    expect(container).toMatch(/status !== "passed"/);

    const j2 = readFileSync(join(root, "tests/integration/j2-infra.test.ts"), "utf8");
    expect(j2).toMatch(/it\.skipIf\(!image\)\(\s*"J2-T4/);
    expect(j2).not.toMatch(/catch\s*\{[^}]*return;/); // no swallow-and-pass
  });

});
