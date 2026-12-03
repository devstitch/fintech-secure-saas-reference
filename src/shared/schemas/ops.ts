import { z } from "zod";

const page = { page: z.coerce.number().int().min(1).default(1), size: z.coerce.number().int().min(1).max(100).default(50) };

/** GET /api/admin/audit — audit explorer filters. */
export const AuditQuery = z
  .object({
    action: z.string().regex(/^[a-z_]{3,60}$/).optional(),
    accountId: z.string().uuid().optional(),
    actorId: z.string().uuid().optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    ...page,
  })
  .strict();
export type AuditQueryInput = z.infer<typeof AuditQuery>;

/** GET /api/admin/webhooks — webhook history filters. */
export const WebhookHistoryQuery = z
  .object({
    status: z.enum(["RECEIVED", "PROCESSING", "PROCESSED", "RETRY", "DEAD", "IGNORED"]).optional(),
    type: z.string().regex(/^[a-z_.]{3,80}$/).optional(),
    ...page,
  })
  .strict();
export type WebhookHistoryQueryInput = z.infer<typeof WebhookHistoryQuery>;

/** POST /api/admin/webhooks/[id]/replay — a written reason is required (docs/fintech/14 WebhookReplay). */
export const WebhookReplay = z.object({ reason: z.string().trim().min(10).max(300) }).strict();
export type WebhookReplayInput = z.infer<typeof WebhookReplay>;

/** POST /api/admin/webhooks/recover — Stripe keeps events for 30 days. */
export const WebhookRecover = z
  .object({ from: z.string().datetime(), to: z.string().datetime() })
  .strict()
  .refine((v) => new Date(v.from) < new Date(v.to), { message: "from_must_be_before_to" })
  .refine((v) => new Date(v.to).getTime() - new Date(v.from).getTime() <= 30 * 86_400_000, { message: "window_too_large" });
export type WebhookRecoverInput = z.infer<typeof WebhookRecover>;
