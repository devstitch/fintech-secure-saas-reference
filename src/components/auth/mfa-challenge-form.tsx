"use client";

import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { ApiRequestError, apiJson } from "@/client/api";
import {
  formButtonClass,
  formErrorClass,
  formHintClass,
  formInputClass,
  formLabelClass,
  formOkClass,
  formStackClass,
} from "@/components/auth/form-styles";
import { homePathForRole, isAppRole, type AppRole } from "@/shared/roles";
import { safeNextPath } from "@/shared/security/safe-next-path";

type MeResponse = { role: string };
type EnrollResponse = { otpauthUri: string; recoveryCodes: string[] };

export function MfaChallengeForm({
  nextPath,
  needsEnroll = false,
  allowSkip = false,
}: {
  nextPath?: string | null;
  /** Staff with no enabled MFA factor — start enroll automatically and show QR. */
  needsEnroll?: boolean;
  /** Non-production only: continue without completing MFA for local demos. */
  allowSkip?: boolean;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [otpauthUri, setOtpauthUri] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<"challenge" | "enroll">(needsEnroll ? "enroll" : "challenge");

  useEffect(() => {
    if (!needsEnroll || otpauthUri) return;
    void startEnroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- enroll once on first mount when required
  }, [needsEnroll]);

  useEffect(() => {
    let cancelled = false;
    if (!otpauthUri) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(otpauthUri, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 220,
      color: { dark: "#111827", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [otpauthUri]);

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

  function mapMfaError(err: unknown): string {
    if (!(err instanceof ApiRequestError)) return "Verification failed.";
    if (err.code === "VALIDATION_FAILED") {
      return "That authentication code is invalid. Try a fresh code from your app.";
    }
    return err.message;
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
      setError(mapMfaError(err));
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
      setMode("challenge");
    } finally {
      setEnrolling(false);
    }
  }

  async function onSkip() {
    setError(null);
    setSkipping(true);
    try {
      await apiJson<{ ok: true }>("/api/auth/mfa/skip", { method: "POST" });
      await redirectAfterMfa();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not skip MFA.");
      setSkipping(false);
    }
  }

  return (
    <div data-testid="mfa-challenge">
      <form className={formStackClass} onSubmit={onChallenge}>
        {mode === "enroll" ? (
          <div
            className="rounded-md border border-landing-outline-variant bg-landing-surface-low p-4"
            data-testid="mfa-qr-panel"
          >
            <p className={`${formOkClass} mb-3`}>
              Scan this QR code in your authenticator app, then enter the 6-digit code below.
            </p>
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL from local qrcode lib
              <img
                src={qrDataUrl}
                alt="Authenticator QR code"
                width={220}
                height={220}
                className="mx-auto block rounded-md border border-landing-outline-variant bg-white p-2"
                data-testid="mfa-qr-image"
              />
            ) : otpauthUri ? (
              <p className={formHintClass}>Generating QR code…</p>
            ) : enrolling ? (
              <p className={formHintClass}>Starting authenticator setup…</p>
            ) : null}

            {otpauthUri ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-landing-secondary">
                  Can&apos;t scan? Show setup URI
                </summary>
                <code
                  className="mt-2 block break-all rounded-md bg-landing-surface-lowest p-2 font-mono text-xs text-landing-ink"
                  data-testid="mfa-otpauth-uri"
                >
                  {otpauthUri}
                </code>
              </details>
            ) : null}
          </div>
        ) : null}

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

        {recoveryCodes ? (
          <div className="rounded-md border border-landing-warning-container bg-landing-warning-container/40 p-3">
            <p className="m-0 text-sm font-semibold text-landing-on-warning">
              Store these recovery codes securely. They are shown once.
            </p>
            <ul className="mt-2 mb-0 list-disc pl-5 font-mono text-xs text-landing-ink">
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

        <button
          className={formButtonClass}
          type="submit"
          disabled={pending || skipping || (mode === "enroll" && !otpauthUri)}
        >
          {pending ? "Verifying…" : mode === "enroll" ? "Confirm setup" : "Verify"}
        </button>
      </form>

      {mode === "challenge" ? (
        <p className="mt-3 mb-0">
          <button
            type="button"
            className="cursor-pointer rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-3 py-2 text-sm font-semibold text-landing-ink hover:bg-landing-surface-low disabled:opacity-65"
            onClick={() => void startEnroll()}
            disabled={enrolling || skipping || pending}
            data-testid="mfa-start-enroll"
          >
            {enrolling ? "Starting setup…" : "Set up authenticator"}
          </button>
        </p>
      ) : null}

      {allowSkip ? (
        <p className="mt-4 mb-0 text-center">
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-landing-muted underline-offset-2 hover:text-landing-ink hover:underline disabled:opacity-65"
            onClick={() => void onSkip()}
            disabled={skipping || pending || enrolling}
            data-testid="mfa-skip"
          >
            {skipping ? "Skipping…" : "Skip for now"}
          </button>
        </p>
      ) : null}
    </div>
  );
}
