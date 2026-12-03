"use client";

import { useId, useState, type ChangeEventHandler } from "react";
import { formHintClass, formInputClass, formLabelClass } from "@/components/auth/form-styles";
import { IconEye, IconEyeOff } from "@/components/landing/icons";

type PasswordFieldProps = {
  name?: string;
  label?: string;
  value: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  hint?: string;
  "data-testid"?: string;
};

export function PasswordField({
  name = "password",
  label = "Password",
  value,
  onChange,
  autoComplete = "current-password",
  required = true,
  minLength = 12,
  maxLength = 128,
  hint,
  "data-testid": testId,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();
  const hintId = useId();

  return (
    <div className="grid gap-1.5">
      <label className={formLabelClass} htmlFor={inputId}>
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          className={`${formInputClass} pr-11`}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          value={value}
          onChange={onChange}
          aria-describedby={hint ? hintId : undefined}
          data-testid={testId}
        />
        <button
          type="button"
          className="absolute top-1/2 right-2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-landing-muted hover:bg-landing-surface-low hover:text-landing-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-landing-secondary"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          data-testid={testId ? `${testId}-toggle` : "password-visibility-toggle"}
        >
          {visible ? <IconEyeOff size={18} /> : <IconEye size={18} />}
        </button>
      </div>
      {hint ? (
        <p id={hintId} className={formHintClass}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
