import type { Metadata } from "next";
import { FinanceCustomerDetail } from "@/components/finance/FinanceCustomerDetail";
import { getFinanceCustomerPageData } from "@/server/queries/finance";

export const metadata: Metadata = {
  title: "Customer",
};

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function FinanceCustomerPage({ params }: PageProps) {
  const { id } = await params;
  const customer = await getFinanceCustomerPageData(id);
  return <FinanceCustomerDetail customer={customer} />;
}
