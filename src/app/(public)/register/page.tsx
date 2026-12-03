import type { Metadata } from "next";
import { authCardClass } from "@/components/auth/form-styles";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Register",
};

export default function RegisterPage() {
  return (
    <div className={authCardClass}>
      <h1 className="font-display text-2xl font-semibold">Register</h1>
      <p className="mt-0 text-muted">Create a customer account. Synthetic data only.</p>
      <RegisterForm />
    </div>
  );
}
