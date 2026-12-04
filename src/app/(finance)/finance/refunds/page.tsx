import type { Metadata } from "next";
import { RefundQueue } from "@/components/finance/refund-queue";
import { getRefundQueuePageData } from "@/server/queries/refunds";

export const metadata: Metadata = {
  title: "Refunds",
};

export default async function FinanceRefundsPage() {
  const { requests, currentUserId, dualApprovalThresholdCents } = await getRefundQueuePageData();
  return (
    <RefundQueue
      initialRequests={requests}
      currentUserId={currentUserId}
      dualApprovalThresholdCents={dualApprovalThresholdCents}
    />
  );
}
