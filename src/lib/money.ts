function isAllDigits(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return value.length > 0;
}

/** Parse dollars like "49.00" into integer cents — no floating-point money math. */
export function parseDollarsToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 12) return null;
  const dot = trimmed.indexOf(".");
  const wholePart = dot === -1 ? trimmed : trimmed.slice(0, dot);
  const fracPart = dot === -1 ? "00" : trimmed.slice(dot + 1);
  if (!isAllDigits(wholePart)) return null;
  if (fracPart.length === 0 || fracPart.length > 2 || !isAllDigits(fracPart)) return null;
  const dollars = Number(wholePart);
  if (!Number.isSafeInteger(dollars) || dollars > 1_000_000) return null;
  return dollars * 100 + Number(fracPart.padEnd(2, "0"));
}

/** Format integer cents with a currency code. No floating-point math on money. */
export function formatCents(amountCents: number, currency: string): string {
  const code = currency.trim().toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(amountCents / 100);
  } catch {
    const sign = amountCents < 0 ? "-" : "";
    const abs = Math.abs(amountCents);
    const whole = Math.floor(abs / 100);
    const frac = String(abs % 100).padStart(2, "0");
    return `${sign}${whole}.${frac} ${code}`;
  }
}
