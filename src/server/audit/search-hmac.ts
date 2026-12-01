import "server-only";

import { createHmac } from "node:crypto";
import { getEnv } from "@/server/config/env";

/** HMAC-SHA256 hex of a search term — never store the raw term (docs/fintech/08 customer_lookup). */
export function hashSearchTerm(term: string): string {
  const key = Buffer.from(getEnv().AUDIT_SEARCH_HMAC_KEY, "base64");
  return createHmac("sha256", key).update(term, "utf8").digest("hex");
}
