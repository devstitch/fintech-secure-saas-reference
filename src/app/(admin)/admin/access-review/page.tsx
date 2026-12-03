import type { Metadata } from "next";
import { AccessReviewPanel } from "@/components/admin/AccessReviewPanel";

export const metadata: Metadata = {
  title: "Access review",
};

export default function AdminAccessReviewPage() {
  return <AccessReviewPanel />;
}
