import "server-only";

/**
 * FT-04 schema guard (FJ3, docs/fintech/02, P1). Reads the REAL database columns from
 * information_schema, so it also catches hand-written SQL migrations, not just Prisma models.
 *
 * Violations:
 * - a column named like card data: ends with pan / card_number / cardnumber / cvc / cvv / track /
 *   pin, or contains card_number / cvv / cvc / track_data anywhere;
 * - a column named like a raw payload (payload, raw_body, raw_event, …);
 * - any json/jsonb column outside the reviewed allowlist (raw webhook payloads or dumped Stripe
 *   objects would land in such a column).
 */
export type ColumnInfo = { table: string; column: string; dataType: string };
export type SchemaViolation = { table: string; column: string; rule: string };

const CARD_SUFFIX = /(pan|card_?number|cvc|cvv|track|pin)$/i;
const CARD_ANYWHERE = /(card_?number|cvv|cvc|track_?data|track[12])/i;
const PAYLOAD_NAME = /(payload|raw_?body|raw_?event|raw_?object|event_?data|stripe_?object)/i;

/** Reviewed JSON columns: neither can hold card data or a webhook payload. */
export const JSON_COLUMN_ALLOWLIST = new Set([
  "Account.billingAddress", // Financial-NPI address only (docs/fintech/02 §3)
  "AuditEvent.metadata", // allowlisted primitive keys only (src/server/audit/metadata.ts)
]);

export function findSchemaViolations(columns: ColumnInfo[]): SchemaViolation[] {
  const out: SchemaViolation[] = [];
  for (const { table, column, dataType } of columns) {
    if (table === "_prisma_migrations") continue;
    if (CARD_SUFFIX.test(column) || CARD_ANYWHERE.test(column)) {
      out.push({ table, column, rule: "card-data-column-name" });
    }
    if (PAYLOAD_NAME.test(column)) {
      out.push({ table, column, rule: "raw-payload-column-name" });
    }
    if ((dataType === "json" || dataType === "jsonb") && !JSON_COLUMN_ALLOWLIST.has(`${table}.${column}`)) {
      out.push({ table, column, rule: "unreviewed-json-column" });
    }
  }
  return out;
}

/** Minimal query surface (PrismaClient or a transaction client). */
type RawQuery = { $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T> };

export async function readPublicColumns(db: RawQuery): Promise<ColumnInfo[]> {
  return db.$queryRaw<ColumnInfo[]>`
    SELECT table_name AS "table", column_name AS "column", data_type AS "dataType"
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position`;
}

export async function checkSchema(db: RawQuery): Promise<{ columns: number; violations: SchemaViolation[] }> {
  const columns = await readPublicColumns(db);
  return { columns: columns.length, violations: findSchemaViolations(columns) };
}
