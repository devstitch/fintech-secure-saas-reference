import type { ReactNode } from "react";
import { PublicHeader } from "@/components/shell/public-header";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-landing-surface font-sans text-landing-ink antialiased">
      <PublicHeader />
      {children}
    </div>
  );
}
