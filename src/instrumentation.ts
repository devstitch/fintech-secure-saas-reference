/**
 * Next.js server start hook (runs once per server process, before any request).
 *
 * FJ2 / FT-29: validate the full server configuration at boot. A live Stripe key outside
 * production, a test key in production, a non-restricted key, a bad or placeholder webhook
 * secret, etc. make `next start` print the ConfigError and exit with code 1. The error names
 * the variable, never the value.
 *
 * ADR-006: then starts the in-process webhook/outbox/job poller (src/server/webhooks/scheduler.ts).
 */
export async function register(): Promise<void> {
  // The import must sit inside this literal check so Next drops it from the edge bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Never during `next build`: the build needs no configuration or secrets.
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { bootOrExit } = await import("@/server/config/boot");
    bootOrExit();
    // ADR-006: in-process webhook/outbox/job poller (never in tests or during the build).
    const { startPoller } = await import("@/server/webhooks/scheduler");
    await import("@/server/jobs/register");
    startPoller();
  }
}
