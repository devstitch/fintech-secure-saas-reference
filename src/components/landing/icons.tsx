import type { ReactNode } from "react";

type IconProps = { className?: string; size?: number };

function Icon({ className, size = 18, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={className ?? "shrink-0"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconShieldLock(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 5 6v5c0 5 3.5 8.5 7 10 3.5-1.5 7-5 7-10V6l-7-3Z" />
      <path d="M12 11v3" />
      <circle cx="12" cy="9.5" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function IconScience(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 3h6" />
      <path d="M10 3v6.5L5.5 18a2.5 2.5 0 0 0 2.2 3.8h8.6a2.5 2.5 0 0 0 2.2-3.8L14 9.5V3" />
      <path d="M8.5 14h7" />
    </Icon>
  );
}

export function IconVerifiedUser(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3 5 6v5c0 5 3.5 8.5 7 10 3.5-1.5 7-5 7-10V6l-7-3Z" />
      <path d="m9.5 12 1.8 1.8L15 10" />
    </Icon>
  );
}

export function IconArrowForward(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </Icon>
  );
}

export function IconPerson(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
    </Icon>
  );
}

export function IconWebhook(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="6.5" r="2.5" />
      <circle cx="6.5" cy="16.5" r="2.5" />
      <circle cx="17.5" cy="16.5" r="2.5" />
      <path d="M12 9v3.5L8.5 15" />
      <path d="M12 12.5 15.5 15" />
    </Icon>
  );
}

export function IconOpenInNew(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 5h5v5" />
      <path d="M19 5 11 13" />
      <path d="M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
    </Icon>
  );
}

export function IconVerified(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m9 12 2 2 4-4" />
      <circle cx="12" cy="12" r="9" />
    </Icon>
  );
}

export function IconDatabase(props: IconProps) {
  return (
    <Icon {...props}>
      <ellipse cx="12" cy="6" rx="7" ry="3" />
      <path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6" />
      <path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" />
    </Icon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <Icon {...props} size={props.size ?? 16}>
      <path d="m5 12 4.5 4.5L19 7" />
    </Icon>
  );
}
