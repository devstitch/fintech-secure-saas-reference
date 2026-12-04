/**
 * Same-origin post-login redirect allowlist (F-21 / F-17).
 * Rejects protocol-relative URLs, backslash tricks (`/\`, `%5C`), and off-site targets.
 */
/** Signed-in areas from docs/00 §Project layout. Pages themselves are the UI workstream's. */
/** Signed-in + public return targets (FH2: return to /pricing after login). */
const ALLOWED_ROOTS = new Set(["billing", "support", "finance", "admin", "mfa", "pricing"]);
const SEGMENT = /^[A-Za-z0-9-]+$/;

function isAllowedNextPath(pathOnly: string): boolean {
  if (!pathOnly.startsWith("/")) return false;
  const parts = pathOnly.slice(1).split("/");
  const [root, ...rest] = parts;
  if (!root || !ALLOWED_ROOTS.has(root)) return false;
  for (const seg of rest) {
    // Empty segment means trailing slash (`/billing/`) — reject.
    if (!seg || !SEGMENT.test(seg)) return false;
  }
  return true;
}

export function safeNextPath(raw: string | undefined | null): string | null {
  if (!raw) return null;

  // Block backslash open-redirects before decode / URL parse (Chrome normalises `/\` → `//`).
  if (raw.includes("\\") || /%5c/i.test(raw)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }

  if (decoded.includes("\\") || decoded.includes("://")) return null;
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return null;

  // Allowlist the literal path (no `..` resolution tricks).
  const q = decoded.indexOf("?");
  const h = decoded.indexOf("#");
  let end = decoded.length;
  if (q >= 0) end = Math.min(end, q);
  if (h >= 0) end = Math.min(end, h);
  const pathOnly = decoded.slice(0, end);
  if (!isAllowedNextPath(pathOnly)) return null;

  try {
    const base = "https://safe.invalid";
    const url = new URL(pathOnly, base);
    if (url.origin !== base) return null;
    if (url.username || url.password) return null;
    if (url.pathname !== pathOnly) return null;
    return pathOnly;
  } catch {
    return null;
  }
}

/** Build `/login?...` with optional expired flag and safe `next`. */
export function loginRedirectUrl(opts?: {
  expired?: boolean;
  next?: string | null;
}): string {
  const params = new URLSearchParams();
  if (opts?.expired) params.set("expired", "1");
  const next = safeNextPath(opts?.next);
  if (next) params.set("next", next);
  const q = params.toString();
  return q ? `/login?${q}` : "/login";
}
