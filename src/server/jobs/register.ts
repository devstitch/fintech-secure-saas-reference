import "server-only";

import { verifyAuditChain } from "@/server/audit/verify";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";
import { registerJob } from "@/server/webhooks/scheduler";
import { runGraceJob } from "./grace";
import { runReconciliation } from "./reconciliation";

/** Scheduled jobs run by the in-process poller (ADR-006). */
const DAY = 24 * 60 * 60_000;

registerJob({ name: "grace", everyMs: 15 * 60_000, run: () => runGraceJob() });
registerJob({ name: "reconciliation", everyMs: DAY, run: () => runReconciliation() });
// Daily audit-chain check (docs/fintech/08 §3). The anchor file is written by `npm run audit:anchor`
// from the deployment's scheduler, outside the app's database.
registerJob({
  name: "audit-verify",
  everyMs: DAY,
  run: async () => {
    const result = await verifyAuditChain(prisma);
    const log = getLogger();
    if (result.ok) log.info({ type: "job", job: "audit-verify", checked: result.checked }, "audit chain ok");
    else log.error({ type: "security", job: "audit-verify", brokenId: result.brokenId, reason: result.reason }, "audit chain BROKEN");
  },
});
