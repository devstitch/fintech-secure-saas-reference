import "server-only";

import type { Action, PolicyUser } from "./types";

/**
 * Central authorization decision (docs/00 platform baseline; docs/fintech/07).
 * Pure: no DB, no I/O. Deny by default — every action must be listed explicitly.
 */
export function can(user: PolicyUser, action: Action): boolean {
  switch (action) {
    case "user:manage":
    case "audit:read":
      return user.role === "ADMIN";
    default: {
      const _exhaustive: never = action;
      void _exhaustive;
      return false;
    }
  }
}
