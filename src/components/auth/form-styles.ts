/** Shared Tailwind class bundles for auth / MFA forms (landing theme). */
export const formStackClass = "grid gap-4";

export const formLabelClass = "grid gap-1.5 text-sm font-semibold text-landing-ink";

export const formInputClass =
  "w-full rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-3 py-2.5 text-landing-ink placeholder:text-landing-outline focus:outline-2 focus:outline-offset-1 focus:outline-landing-secondary";

export const formButtonClass =
  "inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border-0 bg-landing-primary px-4 py-3 text-sm font-semibold text-landing-on-primary hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-65";

export const formErrorClass = "m-0 text-sm text-danger";

export const formOkClass = "m-0 text-sm text-landing-secondary";

export const formHintClass = "m-0 text-xs text-landing-muted";

export const authCardClass =
  "w-full max-w-md rounded-[10px] border border-landing-outline-variant bg-landing-surface-lowest p-6 shadow-sm sm:p-8";

export const authShellClass =
  "flex min-h-[calc(100vh-4.5rem)] flex-col items-center justify-center bg-landing-bg px-[clamp(1rem,3vw,1.5rem)] py-10 text-landing-ink";

export const authTitleClass = "m-0 font-landing text-3xl font-bold text-landing-ink";

export const authLeadClass = "mt-2 m-0 text-sm text-landing-muted";
