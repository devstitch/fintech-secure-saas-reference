import "server-only";

import pino, { type Logger, type DestinationStream } from "pino";
import { getEnv } from "@/server/config/env";
import { redactCardNumbers, redactSecrets } from "@/server/http/card-guard";

/**
 * Safety-net redact paths (docs/fintech/02 §5, W14). Primary control: never pass bodies,
 * Stripe objects or user records to the logger at all. Card-pattern redaction lands in FJ15.
 */
export const REDACT_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  'req.headers["stripe-signature"]',
  'res.headers["set-cookie"]',
  // Top-level keys (pino `*.x` matches nested only).
  "password",
  "token",
  "secret",
  "apiKey",
  "url",
  "email",
  "phone",
  "address",
  "billingAddress",
  "legalName",
  "fullName",
  "nationalId",
  "dateOfBirth",
  "card",
  "cardNumber",
  "number",
  "cvc",
  "cvv",
  "exp_month",
  "exp_year",
  "last4",
  "pan",
  "metadata",
  "*.password",
  "*.token",
  "*.secret",
  "*.apiKey",
  "*.url",
  "*.email",
  "*.phone",
  "*.address",
  "*.billingAddress",
  "*.legalName",
  "*.fullName",
  "*.nationalId",
  "*.dateOfBirth",
  "*.card",
  "*.cardNumber",
  "*.number",
  "*.cvc",
  "*.cvv",
  "*.exp_month",
  "*.exp_year",
  "*.last4",
  "*.pan",
  "*.metadata",
] as const;

const UUID_IN_PATH =
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

/** Replace concrete UUIDs with `[id]` so access logs never contain resource IDs as values. */
export function toRouteTemplate(pathnameOrUrl: string): string {
  let pathname = pathnameOrUrl;
  try {
    pathname = new URL(pathnameOrUrl).pathname;
  } catch {
    // already a path
  }
  return pathname.replace(UUID_IN_PATH, "[id]");
}

export type AccessLogFields = {
  requestId: string;
  method: string;
  route: string;
  status: number;
  latencyMs: number;
  userId?: string;
  role?: string;
  errorCode?: string;
};

type LogLine = Record<string, unknown>;

let rootLogger: Logger | null = null;
let testLines: LogLine[] | null = null;

/**
 * Last-line safety net (FJ15, docs/fintech/02 §5): every serialised line is scrubbed of
 * card-like (Luhn-valid) numbers and Stripe secret shapes before it is written, whatever field or
 * message they arrived in. The primary control remains: never log bodies or Stripe objects.
 */
function scrubbing(destination: DestinationStream): DestinationStream {
  return { write: (chunk: string) => destination.write(scrubLogLine(chunk)) };
}

/**
 * Scrub one serialised line. pino writes one JSON object per line, so it is scrubbed structurally:
 * strings are redacted in place and card-like numbers become the string "[REDACTED_PAN]", keeping
 * the line valid JSON. The top-level `time` (epoch ms, ~10% Luhn-valid) is ours and kept. Text
 * redaction remains the fallback for anything that is not JSON.
 */
export function scrubLogLine(chunk: string): string {
  const newline = chunk.endsWith("\n") ? "\n" : "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(chunk);
  } catch {
    return redactCardNumbers(redactSecrets(chunk));
  }
  return JSON.stringify(scrubValue(parsed, true)) + newline;
}

function scrubValue(value: unknown, topLevel = false): unknown {
  if (typeof value === "string") return redactCardNumbers(redactSecrets(value));
  if (typeof value === "number") {
    return redactCardNumbers(String(value)) === String(value) ? value : "[REDACTED_PAN]";
  }
  if (Array.isArray(value)) return value.map((v) => scrubValue(v));
  if (value && typeof value === "object") {
    // Keys are scrubbed too: a PAN can arrive as an object key.
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        redactCardNumbers(redactSecrets(k)),
        topLevel && k === "time" && typeof v === "number" ? v : scrubValue(v),
      ]),
    );
  }
  return value;
}

function buildLogger(destination?: DestinationStream, level = "info"): Logger {
  const target = scrubbing(destination ?? pino.destination({ dest: 1, sync: false }));
  return pino(
    {
      level,
      base: { service: "fintech-secure-saas" },
      // Never attach pino-pretty (or any transport) — J6-T6.
      redact: {
        paths: [...REDACT_PATHS],
        censor: "[REDACTED]",
      },
    },
    target,
  );
}

function ensureRootLogger(): Logger {
  if (rootLogger) return rootLogger;
  const env = getEnv();
  rootLogger = buildLogger(undefined, env.LOG_LEVEL);
  return rootLogger;
}

/** Process-wide logger (or the active test logger from createTestLogger). */
export function getLogger(): Logger {
  return ensureRootLogger();
}

/**
 * In-memory logger for unit/security tests. Replaces the process logger until restore().
 */
export function createTestLogger(): {
  logger: Logger;
  lines: LogLine[];
  restore: () => void;
} {
  const lines: LogLine[] = [];
  const dest: DestinationStream = {
    write(chunk: string) {
      try {
        lines.push(JSON.parse(chunk) as LogLine);
      } catch {
        lines.push({ raw: chunk });
      }
    },
  };
  const previous = rootLogger;
  const previousLines = testLines;
  const logger = buildLogger(dest, "debug");
  rootLogger = logger;
  testLines = lines;
  return {
    logger,
    lines,
    restore: () => {
      rootLogger = previous;
      testLines = previousLines;
    },
  };
}

/** All lines captured by the active createTestLogger() (also used by tests/security). */
export function getCapturedLogLines(): LogLine[] {
  return testLines ? [...testLines] : [];
}

/** Serialize an error for logging without Prisma meta/parameters or raw SQL bindings. */
export function toLoggableError(error: unknown): {
  errClass: string;
  code?: string;
  message: string;
  stack?: string;
} {
  if (error instanceof Error) {
    const name = error.name || error.constructor.name;
    const prismaLike =
      name.startsWith("Prisma") ||
      "clientVersion" in error ||
      ("meta" in error && typeof (error as { meta?: unknown }).meta === "object");

    if (prismaLike) {
      const code =
        "code" in error && typeof (error as { code?: unknown }).code === "string"
          ? (error as { code: string }).code
          : undefined;
      // Drop message/meta/parameters; keep a stack frame list without query bindings.
      const stack = error.stack
        ?.split("\n")
        .filter((line) => line.trim().startsWith("at "))
        .join("\n");
      return {
        errClass: name,
        code,
        message: "Database error",
        stack: stack || undefined,
      };
    }

    return {
      errClass: name,
      message: error.message,
      stack: error.stack,
    };
  }

  return { errClass: "Unknown", message: "Unknown error" };
}

export function logAccess(fields: AccessLogFields): void {
  getLogger().info({
    type: "access",
    requestId: fields.requestId,
    method: fields.method,
    route: fields.route,
    status: fields.status,
    latencyMs: fields.latencyMs,
    userId: fields.userId,
    role: fields.role,
    errorCode: fields.errorCode,
  });
}

export function logRequestError(requestId: string, error: unknown): void {
  const safe = toLoggableError(error);
  getLogger().error({
    type: "error",
    requestId,
    errClass: safe.errClass,
    code: safe.code,
    message: safe.message,
    stack: safe.stack,
  });
}

/** Exposed for J6-T6: production logger options never include a transport. */
export function getProductionLoggerOptions(): pino.LoggerOptions {
  return {
    level: "info",
    base: { service: "fintech-secure-saas" },
    redact: {
      paths: [...REDACT_PATHS],
      censor: "[REDACTED]",
    },
  };
}
