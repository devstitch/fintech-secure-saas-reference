import type { Metadata } from "next";
import {
  authCardClass,
  authLeadClass,
  authShellClass,
  authTitleClass,
  formErrorClass,
} from "@/components/auth/form-styles";
import { LoginForm } from "@/components/auth/login-form";
import { IconScience, IconShieldLock } from "@/components/landing/icons";
import { safeNextPath } from "@/shared/security/safe-next-path";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; expired?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  const expired = params.expired === "1";

  return (
    <div className={authShellClass}>
      <div className={authCardClass}>
        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-landing-success-container px-3 py-1.5 text-sm font-semibold text-landing-on-success">
          <IconShieldLock size={15} />
          Synthetic accounts only
        </div>
        <h1 className={authTitleClass}>Sign in</h1>
        <p className={authLeadClass}>Use your @example.test email and password.</p>
        {expired ? (
          <p className={`${formErrorClass} mt-3`} role="status">
            Your session ended. Sign in again.
          </p>
        ) : null}
        <div className="mt-6">
          <LoginForm nextPath={nextPath} />
        </div>
        <p className="mt-5 flex items-center gap-1.5 text-xs text-landing-muted">
          <IconScience size={13} />
          Stripe test mode · no live card data
        </p>
      </div>
    </div>
  );
}
