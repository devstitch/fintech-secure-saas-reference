import type { ReactNode } from "react";
import { PublicHeader } from "@/components/shell/PublicHeader";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader />
      {children}
    </>
  );
}
