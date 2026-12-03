import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authCardClass } from "@/components/auth/form-styles";
import { MfaChallengeForm } from "@/components/auth/mfa-challenge-form";
import { getOptionalSessionUser } from "@/server/auth/get-session-user";
import { isStaffRole } from "@/server/auth/session";
import { homePathForRole, isAppRole } from "@/shared/roles";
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

  return (
    <div className={authCardClass}>
      <h1 className="font-display text-2xl font-semibold">Multi-factor authentication</h1>
      <p className="mt-0 text-muted">Enter a code from your authenticator to continue.</p>
      <MfaChallengeForm nextPath={nextPath} />
    </div>
  );
}
