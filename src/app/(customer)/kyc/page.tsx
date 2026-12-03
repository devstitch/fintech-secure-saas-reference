import type { Metadata } from "next";
import { CustomerKycCard } from "@/components/kyc/CustomerKycCard";
import { getCustomerKycPageData } from "@/server/queries/kyc";

export const metadata: Metadata = {
  title: "Identity",
};

export default async function CustomerKycPage() {
  const { status } = await getCustomerKycPageData();
  return <CustomerKycCard initialStatus={status} />;
}
