import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  authCardClass,
  authLeadClass,
  authShellClass,
  authTitleClass,
} from "@/components/auth/form-styles";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { IconShieldLock } from "@/components/landing/icons";
import { getOptionalSessionUser } from "@/server/auth/get-session-user";
import { isStaffRole } from "@/server/auth/session";
import { prisma } from "@/server/db/prisma";
import { homePathForRole, isAppRole } from "@/shared/roles";
import { isProduction } from "@/shared/security/runtime-mode";
import { loginRedirectUrl, safeNextPath } from "@/shared/security/safe-next-path";

export const metadata: Metadata = {
  title: "Multi-factor authentication",
};

export default async function MfaPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const user = await getOptionalSessionUser();

  if (!user) {
    redirect(loginRedirectUrl({ next: nextPath ?? "/mfa" }));
  }

  if (!isStaffRole(user.role)) {
    redirect(homePathForRole(isAppRole(user.role) ? user.role : "CUSTOMER"));
  }

  if (user.mfaCompletedAt) {
    redirect(nextPath ?? homePathForRole(isAppRole(user.role) ? user.role : "CUSTOMER"));
  }

  const factor = await prisma.user.findUnique({
    where: { id: user.id },
    select: { mfaEnabledAt: true },
  });
  const needsEnroll = !factor?.mfaEnabledAt;
  const allowSkip = !isProduction;

  return (
    <div className={authShellClass}>
      <div className={authCardClass}>
        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-landing-primary-container px-3 py-1.5 text-sm font-semibold text-landing-on-primary-container">
          <IconShieldLock size={15} />
          Staff MFA required
        </div>
        <h1 className={authTitleClass}>Multi-factor authentication</h1>
        <p className={authLeadClass}>
          {needsEnroll
            ? "Scan the QR code with your authenticator, then enter a code to finish setup."
            : "Enter a code from your authenticator to continue."}
        </p>
        <div className="mt-6">
          <MfaChallengeForm nextPath={nextPath} needsEnroll={needsEnroll} allowSkip={allowSkip} />
        </div>
      </div>
    </div>
  );
}
