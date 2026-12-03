/**
 * Client exposure helpers (FH11 / docs/fintech/02 §5).
 * Financial data must never land in storage, titles, or URLs.
 */

const FORBIDDEN_STORAGE_PREFIXES = ["billing", "invoice", "card", "pan", "refund", "stripe"] as const;

export function assertSafeDocumentTitle(title: string): void {
  if (/\d{13,19}/.test(title.replace(/\s/g, ""))) {
    throw new Error("Document title must not contain card-shaped digits.");
  }
  if (/\$\s*\d/.test(title) || /amount/i.test(title)) {
    throw new Error("Document title must not contain amounts.");
  }
}

/** Reject writes of financial-looking keys to Web Storage. */
export function assertSafeStorageKey(key: string): void {
  const lower = key.toLowerCase();
  for (const prefix of FORBIDDEN_STORAGE_PREFIXES) {
    if (lower.includes(prefix)) {
      throw new Error("Browser storage must not hold financial keys.");
    }
  }
}

/**
 * Scan console/storage snapshots after a UI journey (FH11-T1).
 * Returns canary hits found in the combined text.
 */
export function findExposureCanaries(
  blob: string,
  canaries: readonly string[],
): string[] {
  const hits: string[] = [];
  for (const c of canaries) {
    if (c && blob.includes(c)) hits.push(c);
  }
  return hits;
}
