import type { Metadata } from "next";
import { SupportCustomerDetail } from "@/components/support/support-customer-detail";
import { getSupportCustomerPageData } from "@/server/queries/support";

export const metadata: Metadata = {
  title: "Customer",
};

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SupportCustomerPage({ params }: PageProps) {
  const { id } = await params;
  const customer = await getSupportCustomerPageData(id);
  return <SupportCustomerDetail customer={customer} />;
}
