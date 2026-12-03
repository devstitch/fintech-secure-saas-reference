import { findCardNumbers as detect } from "@/server/http/card-guard";

/**
 * Leakage scans use the production card detector (FT-02/FT-26/FT-28) in "standalone" mode:
 * logs and audit data contain random alphanumeric ids (evt_…, pi_…) whose digit runs are not
 * card numbers; a real PAN in text is separated by spaces or punctuation.
 */
export function findCardNumbers(text: string): string[] {
  return detect(text, { standalone: true });
}
export { luhnValid } from "@/server/http/card-guard";
