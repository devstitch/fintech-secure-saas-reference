import type { Metadata } from "next";
import type { ReactNode } from "react";

// Minimal root layout from FJ1. The UI workstream (FH1) owns the real shell, fonts and styles.
export const metadata: Metadata = {
  title: "FinTech Secure SaaS",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
