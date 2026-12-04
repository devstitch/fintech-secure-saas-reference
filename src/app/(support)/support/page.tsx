import type { Metadata } from "next";
import { CustomerLookup } from "@/components/support/customer-lookup";

export const metadata: Metadata = {
  title: "Customer lookup",
};

export default function SupportHomePage() {
  return <CustomerLookup />;
}
