import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { JSON_COLUMN_ALLOWLIST, checkSchema } from "@/server/db/schema-guard";
import { applyTestEnv } from "../../helpers/test-env";

applyTestEnv();

/**
 * FT-04 (docs/fintech/16): inspect DB schema and the Stripe metadata we send — no PAN/CVC/track
 * columns or values; metadata holds internal IDs only. Data values are swept in FJ15 (FT-26).
 */
const root = path.resolve(__dirname, "../../..");
const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } } });
afterAll(() => db.$disconnect());

describe("FT-04 no card data in schema or Stripe metadata", () => {
  it("FT-04 live schema: no card-data or raw-payload columns; JSON only where reviewed", async () => {
    const { columns, violations } = await checkSchema(db);
    expect(columns).toBeGreaterThan(100);
    expect(violations).toEqual([]);
    expect([...JSON_COLUMN_ALLOWLIST].sort()).toEqual(["Account.billingAddress", "AuditEvent.metadata"]);
  });

  it("FT-04 the Prisma schema has no payload column on the webhook inbox", () => {
    const schema = fs.readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
    const inbox = schema.slice(schema.indexOf("model WebhookEvent"), schema.indexOf("}", schema.indexOf("model WebhookEvent")));
    expect(inbox).not.toMatch(/\bJson\b/);
    expect(inbox).not.toMatch(/payload|rawBody|data\s/i);
  });

  it("FT-04 Stripe metadata written by server code holds internal IDs only", () => {
    // Every `metadata` object literal passed to Stripe from src/server must use *Id keys.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- repo's own src/server
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".ts")) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- repo file
          const src = fs.readFileSync(full, "utf8");
          if (!/stripe\.|getStripe\(/.test(src)) continue;
          for (const m of src.matchAll(/metadata\s*=\s*\{([^}]*)\}|metadata:\s*\{([^}]*)\}/g)) {
            const body = (m[1] ?? m[2] ?? "").trim();
            for (const key of body.split(",").map((p) => p.split(":")[0]!.trim()).filter(Boolean)) {
              if (!/^[a-z][A-Za-z]*Id$/.test(key)) offenders.push(`${path.relative(root, full)}: ${key}`);
            }
          }
        }
      }
    };
    walk(path.join(root, "src/server"));
    expect(offenders).toEqual([]);
  });
});
