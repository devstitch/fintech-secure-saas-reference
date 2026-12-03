import type { Metadata } from "next";
import { CustomerLookup } from "@/components/support/CustomerLookup";

export const metadata: Metadata = {
  title: "Customer lookup",
};

export default function SupportHomePage() {
  return <CustomerLookup />;
}
