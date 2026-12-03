import type { Metadata } from "next";
import {
  authCardClass,
  authLeadClass,
  authShellClass,
  authTitleClass,
} from "@/components/auth/form-styles";
import { RegisterForm } from "@/components/auth/register-form";
import { IconScience, IconVerifiedUser } from "@/components/landing/icons";

export const metadata: Metadata = {
  title: "Register",
};

export default function RegisterPage() {
  return (
    <div className={authShellClass}>
      <div className={authCardClass}>
        <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-landing-primary-container px-3 py-1.5 text-sm font-semibold text-landing-on-primary-container">
          <IconVerifiedUser size={15} />
          Customer accounts
        </div>
        <h1 className={authTitleClass}>Create account</h1>
        <p className={authLeadClass}>
          Register a synthetic customer seat. Card entry stays on Stripe-hosted Checkout.
        </p>
        <div className="mt-6">
          <RegisterForm />
        </div>
        <p className="mt-5 flex items-center gap-1.5 text-xs text-landing-muted">
          <IconScience size={13} />
          Stripe test mode · @example.test only
        </p>
      </div>
    </div>
  );
}
