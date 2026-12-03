/**
 * The single place outside `src/server/config/env.ts` that reads `process.env` for the edge
 * middleware (allowlisted in scripts/check-process-env.mjs). Only NODE_ENV, read literally so
 * Next.js inlines it at build time. No secrets, nothing else.
 */
export const isDevelopment: boolean = process.env.NODE_ENV === "development";
export const isProduction: boolean = process.env.NODE_ENV === "production";
