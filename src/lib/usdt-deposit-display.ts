import { formatAmount, formatTruncatedAmount } from "@/lib/amount-display";
import { fmt } from "@/i18n/format";
import type { Messages } from "@/i18n/messages/en";

/** The USDT networks a user can pick for a new deposit, in the order the network page lists them. */
export type UsdtDepositNetwork = "BEP20" | "ERC20";
export const USDT_DEPOSIT_NETWORKS: UsdtDepositNetwork[] = ["BEP20", "ERC20"];
export function usdtDepositNetwork(value: unknown): UsdtDepositNetwork | null {
  return USDT_DEPOSIT_NETWORKS.find((network) => network === value) ?? null;
}
export function chainName(t: Messages, network: UsdtDepositNetwork): string {
  return network === "BEP20" ? t.topupFlow.chainBEP20 : t.topupFlow.chainERC20;
}

// Fee as the user sees it (06.2 充值页面最多两位、截掉不四舍五入): exactly 0 is free; a positive fee the cut shows as 0 is
// 「不足 0.01 USDT」, never 0; unknown is not free (01 §1.2).
export function isFreeFee(fee: string | number | null | undefined): boolean {
  return fee != null && formatAmount(fee, "full") === "0";
}
export function feeAmountText(fee: string | number | null | undefined): string {
  return formatTruncatedAmount(fee).replace(/\.?0+$/, "");
}
export function isSubCentFee(fee: string | number | null | undefined): boolean {
  return fee != null && !isFreeFee(fee) && feeAmountText(fee) === "0";
}
/** The network row's summary after the chain name (免手续费 / 手续费 0.5 USDT / 手续费不足 0.01 USDT). */
export function netFeeText(t: Messages, fee: string | number | null | undefined): string {
  if (isFreeFee(fee)) return t.topupChrome.netFeeFree;
  return isSubCentFee(fee) ? t.topupChrome.netFeeUnderCent : fmt(t.topupChrome.netFee, { fee: feeAmountText(fee) });
}
