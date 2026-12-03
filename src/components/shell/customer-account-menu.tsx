import { AccountMenu } from "@/components/shell/account-menu";

/** @deprecated Prefer AccountMenu — kept for existing imports. */
export function CustomerAccountMenu({ currentPath }: { currentPath?: string }) {
  return <AccountMenu role="CUSTOMER" currentPath={currentPath} />;
}
