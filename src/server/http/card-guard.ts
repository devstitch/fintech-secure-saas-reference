import "server-only";

/**
 * Card-data guard (FJ15, FT-02, P1, docs/fintech/03 §2 "Our API"). Our API never needs a card
 * number, so any Luhn-valid PAN-shaped value in a request body or URL is refused before it can be
 * parsed, validated, stored or logged. Webhook routes (provider-signed) are exempt.
 *
 * Shapes accepted as "card-like": 13–19 contiguous digits; groups of 4 separated by single spaces
 * or dashes (4-4-4-1..7); Amex 4-6-5. UUIDs and ordinary numbers in our API do not match these
 * shapes, and the Luhn check removes most accidental digit runs.
 */
// eslint-disable-next-line security/detect-unsafe-regex -- bounded counts (max 19 digits); input is size-limited by withApi
const CARD_SHAPES = /(?<![\d])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})(?![\d])/g;

export function luhnValid(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Luhn-valid card-shaped runs in `text`, as masked fingerprints (never the value).
 * standalone: only runs NOT glued to letters/underscores (for scanning logs/audit that contain
 * random alphanumeric ids such as evt_…; the request guard itself always runs strict).
 */
export function findCardNumbers(text: string, opts: { standalone?: boolean } = {}): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CARD_SHAPES)) {
    if (opts.standalone) {
      const before = text.charAt((m.index ?? 0) - 1);
      const after = text.charAt((m.index ?? 0) + m[0].length);
      if (/[A-Za-z_]/.test(before) || /[A-Za-z_]/.test(after)) continue;
    }
    const digits = m[0].replace(/[ -]/g, "");
    if (luhnValid(digits)) out.push(`len${digits.length}`);
  }
  return out;
}

export function containsCardNumber(text: string): boolean {
  return findCardNumbers(text).length > 0;
}

/** Replace card-like runs with a fixed marker (logger safety net). */
export function redactCardNumbers(text: string): string {
  return text.replace(CARD_SHAPES, (m) => (luhnValid(m.replace(/[ -]/g, "")) ? "[REDACTED_PAN]" : m));
}

const SECRET_SHAPES = /\b(?:(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,})\b/g;

/** Replace Stripe secret / webhook-secret shaped values (logger safety net). */
export function redactSecrets(text: string): string {
  return text.replace(SECRET_SHAPES, "[REDACTED_SECRET]");
}
