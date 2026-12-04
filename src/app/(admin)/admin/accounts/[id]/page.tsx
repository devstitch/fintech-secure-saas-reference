import type { Metadata } from "next";
import { EntitlementOverrideForm } from "@/components/admin/entitlement-override-form";
import { getAdminAccountPageData } from "@/server/queries/admin";

export const metadata: Metadata = {
  title: "Account",
};

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function AdminAccountPage({ params }: PageProps) {
  const { id } = await params;
  const account = await getAdminAccountPageData(id);
  // Pass only rendered Admin DTO fields — never a finance/support blob (FH11).
  return (
    <EntitlementOverrideForm
      accountId={account.accountId}
      legalName={account.legalName}
      email={account.email}
      entitlement={account.entitlement}
      kycStatus={account.kycStatus}
      overrideState={account.overrideState}
      overrideExpiresAt={account.overrideExpiresAt}
    />
  );
}
