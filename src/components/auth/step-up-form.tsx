"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import {
  formButtonClass,
  formErrorClass,
  formInputClass,
  formLabelClass,
  formOkClass,
  formStackClass,
} from "@/components/auth/form-styles";

/**
 * Step-up (password + TOTP). Built for reuse in later dangerous-action flows (FH7/FH10).
 */
export function StepUpForm({ onSuccess }: { onSuccess?: () => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await apiJson<{ ok: true }>("/api/auth/step-up", {
        method: "POST",
        json: { password, code },
      });
      setDone(true);
      setPassword("");
      setCode("");
      onSuccess?.();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Step-up failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={formStackClass} onSubmit={onSubmit} data-testid="step-up-form">
      <label className={formLabelClass}>
        Password
        <input
          className={formInputClass}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <label className={formLabelClass}>
        Authentication code
        <input
          className={formInputClass}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          minLength={6}
          maxLength={64}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      {error ? (
        <p className={formErrorClass} role="alert">
          {error}
        </p>
      ) : null}
      {done ? <p className={formOkClass}>Identity confirmed.</p> : null}
      <button className={formButtonClass} type="submit" disabled={pending}>
        {pending ? "Confirming…" : "Confirm identity"}
      </button>
    </form>
  );
}
