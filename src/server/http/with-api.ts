import "server-only";

import type { z } from "zod";
import { getEnv } from "@/server/config/env";
import { getLogger, logAccess, logRequestError, toRouteTemplate } from "@/server/logging";
import { clientIp } from "./client-ip";
import {
  AppError,
  ForbiddenError,
  MfaRequiredError,
  PayloadTooLargeError,
  StepUpRequiredError,
  UnauthenticatedError,
  ValidationFailedError,
  toErrorResponse,
} from "./errors";
import { containsCardNumber } from "./card-guard";
import { json } from "./json";
import { applyNamedRateLimit, isRateLimitName } from "./rate-limit";
import { resolveUserFromRequest } from "@/server/auth/resolve-user";
import { denialAuditedInScope, runWithDenialScope, write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { isStaffRole, STEP_UP_TTL_MS } from "@/server/auth/session";
import type { Role } from "@prisma/client";
import { canAny, requiresStepUp } from "@/server/policy/fintech";
import type { Action } from "@/server/policy/types";

export type SessionUser = {
  id: string;
  email: string;
  /** Non-email label for UI chrome. Never put financial data in page titles. */
  displayName: string;
  role: Role;
  isActive: boolean;
  mfaCompletedAt?: Date | null;
  stepUpAt?: Date | null;
  sessionId?: string;
};

export type WithApiOptions<
  TParams extends z.ZodTypeAny | undefined = undefined,
  TQuery extends z.ZodTypeAny | undefined = undefined,
  TBody extends z.ZodTypeAny | undefined = undefined,
> = {
  /** false = public; true = any authenticated; roles[] = role gate (403). */
  auth?: boolean | Role[];
  params?: TParams;
  query?: TQuery;
  body?: TBody;
  rateLimit?: string;
  bodyLimit?: number;
  multipart?: boolean;
  /** Require step-up (password+TOTP) within the last 5 minutes. */
  stepUp?: boolean;
  /**
   * The docs/fintech/07 action this route performs (FJ5). When set, the pipeline enforces the
   * policy's role gate (canAny) and, for STEP_UP_ACTIONS, a fresh step-up — so a route cannot
   * forget either. Per-resource checks still run in the service.
   */
  action?: Action;
  /**
   * Provider webhook mode (FJ7, W12): no session auth and no Origin check — the handler MUST
   * verify the provider signature on `rawBody` before doing anything else. Body limits and the
   * per-IP "webhook" rate limit still apply. The body is never JSON-parsed by the pipeline.
   */
  webhook?: boolean;
  /** Optional explicit route template; otherwise UUIDs in the path become `[id]`. */
  route?: string;
};

export type ApiContext<
  TParams extends z.ZodTypeAny | undefined,
  TQuery extends z.ZodTypeAny | undefined,
  TBody extends z.ZodTypeAny | undefined,
> = {
  request: Request;
  requestId: string;
  user: SessionUser | null;
  params: TParams extends z.ZodTypeAny ? z.infer<TParams> : Record<string, string>;
  query: TQuery extends z.ZodTypeAny ? z.infer<TQuery> : Record<string, string>;
  body: TBody extends z.ZodTypeAny ? z.infer<TBody> : unknown;
  /** Webhook mode only: the exact request body, unparsed (signature input). */
  rawBody: string;
};

/** Matches Next.js App Router Route Handler context (params is always a Promise). */
type RouteContext = { params: Promise<Record<string, string>> };

const DEFAULT_JSON_LIMIT = 100 * 1024;

export function zodIssues(error: z.ZodError): { path: string; issue: string }[] {
  return error.issues.flatMap((i) => {
    // Zod strict() reports unrecognized keys with empty path + keys[]; surface key names only (never values).
    if (i.code === "unrecognized_keys") {
      return i.keys.map((key) => ({ path: key, issue: "unrecognized_key" }));
    }
    return [
      {
        path: i.path.join(".") || "(root)",
        issue: i.message,
      },
    ];
  });
}

async function resolveParams(ctx: RouteContext): Promise<Record<string, string>> {
  const raw = await ctx.params;
  return raw ?? {};
}

/**
 * Pipeline wrapper for every Route Handler (docs/00-baseline-and-scope.md).
 * Stages (mandatory order):
 * request id → body limit → rate limit (IP) → authN (+ staff MFA, step-up) → rate limit (user)
 * → Origin check → strict validation → handler → Cache-Control → error contract
 * Authorization (can()) and audit run inside the handler/service, in the same transaction.
 */
export function withApi<
  TParams extends z.ZodTypeAny | undefined = undefined,
  TQuery extends z.ZodTypeAny | undefined = undefined,
  TBody extends z.ZodTypeAny | undefined = undefined,
>(
  options: WithApiOptions<TParams, TQuery, TBody>,
  handler: (ctx: ApiContext<TParams, TQuery, TBody>) => Promise<Response> | Response,
): (request: Request, context: RouteContext) => Promise<Response> {
  return (request: Request, routeContext: RouteContext = { params: Promise.resolve({}) }) =>
    runWithDenialScope(() => handleRequest(request, routeContext));

  async function handleRequest(request: Request, routeContext: RouteContext): Promise<Response> {
    const started = Date.now();
    // 1. Request ID (set by middleware; generate if missing)
    const incomingId = request.headers.get("x-request-id");
    const requestId =
      incomingId && /^[0-9a-f-]{36}$/i.test(incomingId) ? incomingId : crypto.randomUUID();

    // Assigned by the auth stage; typed wide so access logs can read id/role.
    let user = null as SessionUser | null;
    let errorCode: string | undefined;
    let status = 500;

    const route = options.route ?? toRouteTemplate(request.url);

    try {
      // 3. Body limit
      const contentType = request.headers.get("content-type") ?? "";
      const isMultipart = Boolean(options.multipart);
      const limit = options.bodyLimit ?? (isMultipart ? 10 * 1024 * 1024 : DEFAULT_JSON_LIMIT);
      const contentLength = request.headers.get("content-length");
      if (contentLength && Number(contentLength) > limit) {
        throw new PayloadTooLargeError();
      }
      if (
        ["POST", "PUT", "PATCH"].includes(request.method) &&
        !isMultipart &&
        contentType &&
        !contentType.includes("application/json")
      ) {
        throw new ValidationFailedError([{ path: "body", issue: "expected_json" }]);
      }

      const ip = clientIp(request);
      let rawBodyText: string | undefined;

      async function readBodyText(): Promise<string> {
        if (rawBodyText === undefined) {
          rawBodyText = await request.text();
          if (Buffer.byteLength(rawBodyText, "utf8") > limit) {
            throw new PayloadTooLargeError();
          }
        }
        return rawBodyText;
      }

      // 3b. Card-data guard (FT-02, P1): a PAN-shaped, Luhn-valid value anywhere in the URL or the
      // body is refused before parsing, validation, storage or logging. Webhooks are exempt (their
      // bodies are provider-signed and never parsed here). The value is never logged.
      if (!options.webhook) {
        let where: "url" | "body" | null = null;
        let url = request.url;
        try {
          url = decodeURIComponent(request.url);
        } catch {
          // keep the raw URL
        }
        if (containsCardNumber(url)) where = "url";
        else if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) && !isMultipart) {
          if (containsCardNumber(await readBodyText())) where = "body";
        }
        if (where) {
          getLogger().warn({ type: "security", event: "card_data_rejected", where, route, requestId }, "card data refused");
          throw new ValidationFailedError([{ path: where, issue: "card_data_not_accepted" }]);
        }
      }

      // 4. Rate limit — IP-keyed limiters here; user-keyed run after auth (4b)
      const rateName =
        options.rateLimit && isRateLimitName(options.rateLimit) ? options.rateLimit : undefined;
      if (rateName === "webhook") {
        applyNamedRateLimit(rateName, { ip });
      }
      if (rateName === "login" || rateName === "register") {
        let email = "";
        if (rateName === "login") {
          try {
            const text = await readBodyText();
            const peeked = text.length ? (JSON.parse(text) as { email?: unknown }) : {};
            if (typeof peeked.email === "string") email = peeked.email;
          } catch (error) {
            if (error instanceof AppError) throw error;
            // Malformed body still counts against IP+missing email bucket
          }
        }
        applyNamedRateLimit(rateName, { ip, email });
      }

      // 5. Authentication (public when auth === false)
      const authOpt = options.webhook ? false : (options.auth ?? true);
      user = await resolveUserFromRequest(request);
      if (authOpt !== false) {
        if (!user || !user.isActive) {
          throw new UnauthenticatedError();
        }
        // Staff without completed MFA are stopped before any role decision, so the answer never
        // reveals which staff routes their role could use (FT-21).
        // Prefer options.route (reliable in unit/integration callRoute) over request URL.
        const path = options.route ?? new URL(request.url).pathname;
        const mfaExempt =
          path.startsWith("/api/auth/mfa/") || path === "/api/auth/logout";
        if (
          isStaffRole(user.role) &&
          !user.mfaCompletedAt &&
          !mfaExempt
        ) {
          throw new MfaRequiredError();
        }
        if (Array.isArray(authOpt) && !authOpt.includes(user.role)) {
          throw new ForbiddenError();
        }
        if (options.action && !canAny(user, options.action)) {
          throw new ForbiddenError();
        }
        if (options.stepUp || (options.action && requiresStepUp(options.action))) {
          const stepUpAt = user.stepUpAt?.getTime() ?? 0;
          if (!stepUpAt || Date.now() - stepUpAt > STEP_UP_TTL_MS) {
            throw new StepUpRequiredError();
          }
        }
      }

      // 4b. User-keyed rate limits (after identity is known)
      if (rateName === "default" || rateName === "mfaChallenge") {
        applyNamedRateLimit(rateName, { ip, userId: user?.id ?? "anonymous" });
      }

      // 6. Origin check — state-changing methods only
      if (!options.webhook && ["POST", "PATCH", "PUT", "DELETE"].includes(request.method)) {
        const origin = request.headers.get("origin");
        if (!origin || origin !== getEnv().APP_ORIGIN) {
          throw new ForbiddenError();
        }
      }

      // 7. Strict validation
      const rawParams = await resolveParams(routeContext);
      let params = rawParams as ApiContext<TParams, TQuery, TBody>["params"];
      if (options.params) {
        const parsed = options.params.safeParse(rawParams);
        if (!parsed.success) {
          throw new ValidationFailedError(zodIssues(parsed.error));
        }
        params = parsed.data as typeof params;
      }

      const url = new URL(request.url);
      const rawQuery = Object.fromEntries(url.searchParams.entries());
      let query = rawQuery as ApiContext<TParams, TQuery, TBody>["query"];
      if (options.query) {
        const parsed = options.query.safeParse(rawQuery);
        if (!parsed.success) {
          throw new ValidationFailedError(zodIssues(parsed.error));
        }
        query = parsed.data as typeof query;
      }

      let body = undefined as ApiContext<TParams, TQuery, TBody>["body"];
      if (options.body && ["POST", "PUT", "PATCH"].includes(request.method)) {
        let raw: unknown;
        try {
          const text = await readBodyText();
          raw = text.length ? JSON.parse(text) : {};
        } catch (error) {
          if (error instanceof AppError) throw error;
          throw new ValidationFailedError([{ path: "body", issue: "malformed_json" }]);
        }
        const parsed = options.body.safeParse(raw);
        if (!parsed.success) {
          throw new ValidationFailedError(zodIssues(parsed.error));
        }
        body = parsed.data as typeof body;
      }

      // Webhook mode: read the exact bytes once (size-limited) for signature verification.
      const rawBody = options.webhook ? await readBodyText() : "";

      const response = await handler({
        request,
        requestId,
        user,
        params,
        query,
        body,
        rawBody,
      });

      status = response.status;

      // Cache-Control: no-store on JSON responses
      const headers = new Headers(response.headers);
      headers.set("x-request-id", requestId);
      if (!headers.has("Cache-Control")) {
        headers.set("Cache-Control", "no-store");
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      logRequestError(requestId, error);
      const mapped = toErrorResponse(error, requestId);
      status = mapped.status;
      const errObj = mapped.body.error as { code?: string } | undefined;
      errorCode = errObj?.code;
      if (user && (errorCode === "FORBIDDEN" || errorCode === "NOT_FOUND") && !denialAuditedInScope()) {
        await auditUnrecordedDenial(user, request, route, routeContext, requestId, errorCode);
      }
      const headers = new Headers(mapped.headers);
      headers.set("x-request-id", requestId);
      headers.set("Cache-Control", "no-store");
      return json(mapped.status, mapped.body, { headers });
    } finally {
      logAccess({
        requestId,
        method: request.method,
        route,
        status,
        latencyMs: Date.now() - started,
        userId: user?.id,
        role: user?.role,
        errorCode,
      });
    }
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Safety net (FT-17): a signed-in request that ends in 403 or 404 without an explicit
 * access_denied (role gate, missing or invisible resource, a service's ForbiddenError) gets one
 * here. It never changes the response; if this write fails the denial still stands.
 */
async function auditUnrecordedDenial(
  user: SessionUser,
  request: Request,
  route: string,
  routeContext: RouteContext,
  requestId: string,
  code: string,
): Promise<void> {
  try {
    const raw = (await routeContext.params) as Record<string, unknown> | undefined;
    const id = typeof raw?.id === "string" && UUID_RE.test(raw.id) ? raw.id : null;
    await prisma.$transaction(async (tx) => {
      await write(tx, {
        actorType: "user",
        actorId: user.id,
        actorRole: user.role,
        action: "access_denied",
        resourceType: "route",
        resourceId: id,
        result: "denied",
        metadata: { method: request.method, route, errorCode: code },
        ip: clientIp(request),
        requestId,
      });
    });
  } catch (auditError) {
    logRequestError(requestId, auditError);
  }
}
