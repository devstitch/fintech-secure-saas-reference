import "server-only";

import { ConfigError, getEnv, type Env } from "./env";

/**
 * Validate configuration at server start. Throws ConfigError, which names variables only
 * (never values), so a misconfigured server can be refused (FT-29).
 */
export function assertBootConfig(): Readonly<Env> {
  return getEnv();
}

/**
 * Called from src/instrumentation.ts. Without this, Next.js logs a failed instrumentation hook
 * but keeps the process listening and answers every request with 500. A wrong key in the wrong
 * environment must instead stop the server, so the deployment fails visibly.
 * The logger is not used here: it needs the very configuration that just failed.
 */
export function bootOrExit(
  exit: (code: number) => never = process.exit,
  writeErr: (line: string) => void = (line) => process.stderr.write(line),
): void {
  try {
    assertBootConfig();
  } catch (error) {
    const message =
      error instanceof ConfigError ? error.message : "Invalid configuration (unexpected error)";
    writeErr(`[boot] refusing to start: ${message}\n`);
    exit(1);
  }
}
