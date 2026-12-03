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
import { homePathForRole, isAppRole, type AppRole } from "@/shared/roles";
import { safeNextPath } from "@/shared/security/safe-next-path";

type MeResponse = { role: string };
type EnrollResponse = { otpauthUri: string; recoveryCodes: string[] };

export function MfaChallengeForm({ nextPath }: { nextPath?: string | null }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [otpauthUri, setOtpauthUri] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"challenge" | "enroll">("challenge");

  async function redirectAfterMfa() {
    const safeNext = safeNextPath(nextPath);
    if (safeNext && safeNext !== "/mfa") {
      window.location.assign(safeNext);
      return;
    }
    try {
      const me = await apiJson<MeResponse>("/api/me", { method: "GET" });
      const role: AppRole = isAppRole(me.role) ? me.role : "CUSTOMER";
      window.location.assign(homePathForRole(role));
    } catch {
      window.location.assign("/billing");
    }
  }

  async function onChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (mode === "enroll" && otpauthUri) {
        await apiJson<{ ok: true }>("/api/auth/mfa/verify", {
          method: "POST",
          json: { code },
        });
      } else {
        await apiJson<{ ok: true }>("/api/auth/mfa/challenge", {
          method: "POST",
          json: { code },
        });
      }
      await redirectAfterMfa();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Verification failed.");
      setPending(false);
    }
  }

  async function startEnroll() {
    setError(null);
    setEnrolling(true);
    try {
      const out = await apiJson<EnrollResponse>("/api/auth/mfa/enroll", {
        method: "POST",
      });
      setOtpauthUri(out.otpauthUri);
      setRecoveryCodes(out.recoveryCodes);
      setMode("enroll");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not start MFA setup.");
    } finally {
      setEnrolling(false);
    }
  }

  return (
    <div data-testid="mfa-challenge">
      <form className={formStackClass} onSubmit={onChallenge}>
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
        {otpauthUri ? (
          <p className={formOkClass}>
            Add this authenticator URI in your app, then enter a code to confirm.
          </p>
        ) : null}
        {recoveryCodes ? (
          <div>
            <p>Store these recovery codes securely. They are shown once.</p>
            <ul className="m-0 list-disc pl-5 font-mono text-sm">
              {recoveryCodes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {error ? (
          <p className={formErrorClass} role="alert">
            {error}
          </p>
        ) : null}
        <button className={formButtonClass} type="submit" disabled={pending}>
          {pending ? "Verifying…" : mode === "enroll" ? "Confirm setup" : "Verify"}
        </button>
      </form>
      {mode === "challenge" ? (
        <p>
          <button
            type="button"
            className="mt-3 cursor-pointer rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-65"
            onClick={startEnroll}
            disabled={enrolling}
          >
            {enrolling ? "Starting setup…" : "Set up authenticator"}
          </button>
        </p>
      ) : null}
    </div>
  );
}
