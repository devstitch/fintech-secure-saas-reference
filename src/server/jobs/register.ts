import "server-only";

import { registerJob } from "@/server/webhooks/scheduler";
import { runGraceJob } from "./grace";

/** Scheduled jobs run by the in-process poller (ADR-006). Reconciliation joins in FJ13. */
registerJob({ name: "grace", everyMs: 15 * 60_000, run: () => runGraceJob() });
