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

export function RegisterForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await apiJson<{ ok: true }>("/api/auth/register", {
        method: "POST",
        json: { email, password },
      });
      window.location.assign("/login");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Registration failed.");
      setPending(false);
    }
  }

  return (
    <form className={formStackClass} onSubmit={onSubmit} data-testid="register-form">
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
          autoComplete="new-password"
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
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
