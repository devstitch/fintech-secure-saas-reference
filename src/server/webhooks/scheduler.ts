import "server-only";

import { getEnv } from "@/server/config/env";
import { getLogger } from "@/server/logging";
import { drainOutbox } from "@/server/notifications/outbox";
import { processOnce } from "./processor";

/**
 * ADR-006: processing runs inside the Next.js server.
 * - scheduleProcessing(): right after a webhook is recorded, process in the background with
 *   next/server after() (Stripe already has its 200). Only an optimisation: outside a request
 *   scope (CLI, tests) after() is unavailable and nothing happens here.
 * - startPoller(): the guarantee — a single in-process interval claims due events (SKIP LOCKED,
 *   safe with several instances), drains the outbox and runs scheduled jobs.
 */
export async function scheduleProcessing(): Promise<void> {
  try {
    const { after } = await import("next/server");
    after(async () => {
      try {
        await processOnce({ maxEvents: 10 });
        await drainOutbox();
      } catch (error) {
        getLogger().warn({ type: "webhook_after", errClass: error instanceof Error ? error.name : "Error" }, "background processing failed; poller will retry");
      }
    });
  } catch {
    // No request scope (CLI/tests): the poller or `npm run worker:webhooks` processes instead.
  }
}

type Job = { name: string; everyMs: number; run: () => Promise<unknown> };
const jobs: Job[] = [];
let timer: NodeJS.Timeout | undefined;

/** Register a scheduled job run by the poller (e.g. the grace job, FJ9; reconciliation, FJ13). */
export function registerJob(job: Job): void {
  if (!jobs.some((j) => j.name === job.name)) jobs.push(job);
}

export function startPoller(intervalMs = 5_000): void {
  if (timer || getEnv().NODE_ENV === "test") return;
  const lastRun = new Map<string, number>();
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await processOnce({ maxEvents: 50 });
      await drainOutbox();
      for (const job of jobs) {
        if (Date.now() - (lastRun.get(job.name) ?? 0) >= job.everyMs) {
          lastRun.set(job.name, Date.now());
          await job.run();
        }
      }
    } catch (error) {
      getLogger().warn({ type: "poller", errClass: error instanceof Error ? error.name : "Error" }, "poller tick failed");
    } finally {
      busy = false;
    }
  }, intervalMs);
  timer.unref();
}
