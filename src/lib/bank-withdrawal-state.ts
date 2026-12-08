import { hasVerifiedBankIdentity, type BankBeneficiary, type BankConfig, type BankOrder, type BankQuote } from "@/api/bank-withdrawal-api";
import { parseServerTimestamp } from "@/api/server-time";

export function userSelectedBankAvailable(config: BankConfig | null): boolean {
  return config?.bankSelection === "USER_SELECTED" && config.banks.length > 0 && config.bankCodeRequired === true
    && config.bankRoutingVerified === true && config.bindingOtpRequired === !!config.beneficiary;
}

export function bankSelectionNeeded(config: BankConfig | null): boolean {
  const beneficiary = config?.beneficiary;
  return userSelectedBankAvailable(config) && !!beneficiary && (beneficiary.bankRequired === true || !beneficiary.bankCode);
}

export function bankBeneficiaryReady(beneficiary: BankBeneficiary | null | undefined, config: BankConfig | null = null): boolean {
  if (config?.bankSelection === "USER_SELECTED" && (!userSelectedBankAvailable(config) || bankSelectionNeeded(config))) return false;
  return !!beneficiary && beneficiary.canWithdraw === true && hasVerifiedBankIdentity(beneficiary);
}

export const BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE = "BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE";

export function bankWithdrawalClosed(config: BankConfig | null): boolean {
  return config?.enabled === false && config.reason === BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE;
}

export function bankWithdrawalReadIncomplete(config: BankConfig | null): boolean {
  return config?.enabled === false && !bankWithdrawalClosed(config)
    && config.reason !== "BANK_ROUTING_IDENTITY_UNVERIFIED" && config.reason !== "BANK_CODE_REQUIRED";
}

export function bankCanQuote(config: BankConfig | null): boolean {
  return config?.enabled === true && config.unresolvedIntent === null && bankBeneficiaryReady(config.beneficiary, config);
}

export function bankQuoteReady(quote: BankQuote, config: BankConfig | null): boolean {
  return hasVerifiedBankIdentity(quote) && (config?.bankSelection !== "USER_SELECTED"
    || (!!quote.bankCode && quote.bankCode === config.beneficiary?.bankCode));
}

/** Display capacity never substitutes the D7 single-transaction limit with a wallet balance. */
export function bankMaximumAmount(config: BankConfig | null): number {
  const { policy, capacity } = config ?? {};
  if (!policy || !capacity || !capacity.withdrawalEnabled || capacity.dailyRemainingCount === 0) return 0;
  return Math.min(policy.maxAmountUsd, capacity.maxWithdrawableUsdt);
}

export type BankAmountError = "format" | "range" | "balance" | "daily" | "unavailable";
export function bankAmountError(value: string, config: BankConfig | null): BankAmountError | null {
  const { policy, capacity } = config ?? {};
  if (!policy || !capacity || !capacity.withdrawalEnabled) return "unavailable";
  if (capacity.dailyRemainingCount === 0) return "daily";
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,6})?$/.test(normalized) || !Number.isFinite(Number(normalized)) || Number(normalized) <= 0) return "format";
  const amount = Number(normalized);
  if (amount < policy.minAmountUsd || amount > policy.maxAmountUsd) return "range";
  if (amount > capacity.maxWithdrawableUsdt) return "balance";
  return null;
}

export type BankAccountNotice = "ready" | "unavailable" | "unverified" | "bankNeeded";
export function bankAccountNotice(beneficiary: BankBeneficiary, config: BankConfig | null = null): BankAccountNotice {
  if (bankSelectionNeeded(config)) return "bankNeeded";
  if (!hasVerifiedBankIdentity(beneficiary)) return "unverified";
  return bankBeneficiaryReady(beneficiary, config) ? "ready" : "unavailable";
}

export function bankOrderOutcome(order: BankOrder): "paid" | "refunded" | "review" | "processing" | "held" {
  const e = order.settlementEvidence;
  if (order.providerState === "MANUAL_REVIEW" || e?.status === "review_required") return "held";
  const proven = !!e?.evidenceRef && parseServerTimestamp(e.checkedAt) != null
    && e.amountUsdt != null && e.amountUsdt > 0 && e.amountUsdt === order.bank.amountUsdt;
  if (proven && e?.status === "paid" && e.providerOrderId && e.providerStatus === 3
    && order.status === "CONFIRMED" && order.providerState === "PAID") return "paid";
  if (proven && e?.status === "refunded" && ["FAILED", "REFUNDED", "REVIEW_REJECTED"].includes(order.status)
    && order.providerState !== "PAID") return "refunded";
  if (["CONFIRMED", "FAILED", "REFUNDED", "REVIEW_REJECTED", "FROZEN", "TX_ORPHANED"].includes(order.status)
    || order.providerState === "PAID" || order.providerState === "FAILED") return "held";
  return ["PROCESSING", "SENT"].includes(order.status) ? "processing" : "review";
}
