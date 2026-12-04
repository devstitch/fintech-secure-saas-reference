import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

const root = path.resolve(__dirname, "../..");

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://sf_app:test-app@127.0.0.1:5433/fintech_secure_saas_test";

describe("J2 local infrastructure", () => {
  it(
    "J2-T1 integration test connects to the test Postgres and runs SELECT 1",
    async () => {
      const db = new PrismaClient({ datasources: { db: { url: testDatabaseUrl } } });
      try {
        const rows = await db.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
        expect(Number(rows[0]?.ok)).toBe(1);
      } finally {
        await db.$disconnect();
      }
    },
    30_000,
  );

  // J2-T2 (private object bucket) retired: this repo stores no files (docs/00 §What is new).

  it("J2-T3 .dockerignore excludes .env*, node_modules, .git, .next", () => {
    const dockerignore = fs.readFileSync(path.join(root, ".dockerignore"), "utf8");
    expect(dockerignore).toMatch(/^\.env\*$/m);
    expect(dockerignore).toMatch(/^node_modules$/m);
    expect(dockerignore).toMatch(/^\.git$/m);
    expect(dockerignore).toMatch(/^\.next$/m);
  });

  // The image is built in the CI `container` job, which runs this test with
  // APP_IMAGE=fintech-secure-saas:ci. Without the env var the test is reported as *skipped*
  // (never a silent pass); with it, a missing image or failed inspect fails the test (F-20).
  // Do not auto-detect a local tag — a retagged foreign image would falsely pass.
  const image = process.env.APP_IMAGE;
  it.skipIf(!image)(
    "J2-T4 built image runs as non-root (record the docker inspect result)",
    () => {
      const label = execFileSync(
        "docker",
        [
          "image",
          "inspect",
          image!,
          "--format",
          "{{index .Config.Labels \"com.devstitch.fintech-secure-saas\"}}",
        ],
        { encoding: "utf8" },
      ).trim();
      expect(label).toBe("1");

      const user = execFileSync(
        "docker",
        ["image", "inspect", image!, "--format", "{{.Config.User}}"],
        { encoding: "utf8" },
      ).trim();

      // Recorded for the phase report / PR evidence.
      console.info(`J2-T4 docker inspect Config.User=${user}`);

      expect(user.length).toBeGreaterThan(0);
      expect(user).not.toBe("root");
      expect(user).not.toBe("0");
      expect(user).not.toMatch(/^0:/);
    },
    30_000,
  );
});
