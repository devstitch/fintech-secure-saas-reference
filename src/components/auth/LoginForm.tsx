"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import {
  formButtonClass,
  formErrorClass,
  formInputClass,
  formLabelClass,
  formStackClass,
} from "@/components/auth/form-styles";
import { homePathForRole, isAppRole, type AppRole } from "@/shared/roles";
import { safeNextPath } from "@/shared/security/safe-next-path";

type MeResponse = {
  role: string;
  mfaCompleted: boolean;
};

export function LoginForm({ nextPath }: { nextPath?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await apiJson<{ ok: true }>("/api/auth/login", {
        method: "POST",
        json: { email, password },
      });

      const safeNext = safeNextPath(nextPath);
      try {
        const me = await apiJson<MeResponse>("/api/me", { method: "GET" });
        const role: AppRole = isAppRole(me.role) ? me.role : "CUSTOMER";
        window.location.assign(safeNext ?? homePathForRole(role));
        return;
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === "MFA_REQUIRED") {
          const mfaNext = safeNext ? `/mfa?next=${encodeURIComponent(safeNext)}` : "/mfa";
          window.location.assign(mfaNext);
          return;
        }
        throw err;
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Sign in failed.");
      setPending(false);
    }
  }

  return (
    <form className={formStackClass} onSubmit={onSubmit} data-testid="login-form">
      <label className={formLabelClass}>
        Email
        <input
          className={formInputClass}
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className={formLabelClass}>
        Password
        <input
          className={formInputClass}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={12}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error ? (
        <p className={formErrorClass} role="alert">
          {error}
        </p>
      ) : null}
      <button className={formButtonClass} type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
