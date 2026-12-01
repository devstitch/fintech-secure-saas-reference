/**
 * Daily audit-chain anchor (docs/fintech/08 §3). Writes { lastId, lastHash, at } OUTSIDE the
 * database so a rewritten chain can be detected even if every row is re-hashed.
 *
 *   npm run audit:anchor
 *
 * Local/test: .anchors/audit-YYYY-MM-DD.json (gitignored). In production the deployment copies
 * this file to the client's write-once evidence store (decision for the client; not in code).
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
  });

  try {
    const last = await prisma.auditEvent.findFirst({
      orderBy: [{ at: "desc" }, { id: "desc" }],
      select: { id: true, hash: true },
    });
    const at = new Date().toISOString();
    const payload = { lastId: last?.id ?? null, lastHash: last?.hash ?? null, at };
    const dir = path.join(process.cwd(), ".anchors");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `audit-${at.slice(0, 10)}.json`);
    await writeFile(file, JSON.stringify(payload, null, 2));
    console.log(JSON.stringify({ ...payload, stored: file }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.name : "audit anchor failed");
  process.exitCode = 1;
});
