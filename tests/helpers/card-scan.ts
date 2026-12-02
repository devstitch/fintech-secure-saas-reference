/**
 * Card-number detector for leakage scans (FT-02/FT-26/FT-28): 13–19 digit runs (spaces or dashes
 * allowed between digits) that pass the Luhn check. Plain timestamps and ids rarely match; a
 * Luhn-valid run is treated as a potential PAN.
 */
export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0;
}

export function findCardNumbers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?<![\d])\d(?:[ -]?\d){12,18}(?![\d])/g)) {
    const digits = m[0].replace(/[ -]/g, "");
    if (luhnValid(digits)) out.push(`${digits.slice(0, 2)}…${digits.slice(-2)} (len ${digits.length})`);
  }
  return out;
}
