/** Client-safe Admin shapes — never include card, amounts, or billing address. */

export type AdminUserRow = {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
};

export type AdminWebhookEvent = {
  id: string;
  stripeEventId: string;
  type: string;
  objectId: string;
  status: string;
  attempts: number;
  receivedAt: string;
  processedAt: string | null;
  nextAttemptAt: string | null;
  lastError: string | null;
};

export type AdminAccountPage = {
  accountId: string;
  legalName: string;
  email: string;
  entitlement: string;
  kycStatus: string;
  overrideState: string | null;
  overrideExpiresAt: string | null;
};
