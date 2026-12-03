import type { Metadata } from "next";
import { AccessReviewPanel } from "@/components/admin/access-review-panel";

export const metadata: Metadata = {
  title: "Access review",
};

export default function AdminAccessReviewPage() {
  return <AccessReviewPanel />;
}
