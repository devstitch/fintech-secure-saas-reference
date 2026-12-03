import type { Metadata } from "next";
import { authCardClass, formErrorClass } from "@/components/auth/form-styles";
import { LoginForm } from "@/components/auth/login-form";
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
    <div className={authCardClass}>
      <h1 className="font-display text-2xl font-semibold">Sign in</h1>
      <p className="mt-0 text-muted">Use your account email and password.</p>
      {expired ? (
        <p className={formErrorClass} role="status">
          Your session ended. Sign in again.
        </p>
      ) : null}
      <LoginForm nextPath={nextPath} />
    </div>
  );
}
