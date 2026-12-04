import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Fraunces, Manrope, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
  weight: ["600", "700"],
});

export const metadata: Metadata = {
  title: "FinTech Secure SaaS",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sourceSans.variable} ${fraunces.variable} ${manrope.variable}`}
    >
      <body className="min-h-full bg-bg text-ink font-sans antialiased">{children}</body>
    </html>
  );
}
