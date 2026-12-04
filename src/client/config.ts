/**
 * Public (browser-safe) config only. Never expose Stripe secrets or server env here.
 * FH1: APP origin for same-origin fetches is implied by relative URLs.
 */

export const publicConfig = {
  /** Display name only — no secrets. */
  appName: "FinTech Secure SaaS",
} as const;
