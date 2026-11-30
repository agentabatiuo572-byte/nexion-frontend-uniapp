import { ref } from "vue";
import { cregisDepositApi } from "@/api/runtime";
import type { CregisAddress } from "@/api/cregis-deposit-api";
import { ApiError } from "@/api/errors";
import { readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";
import { formatGroupedAmount } from "@/lib/amount-display";
import { useApp } from "@/store/app";
import { fmt } from "@/i18n/format";
import type { Messages } from "@/i18n/messages/en";
import { toast } from "@/store/ui";
import type { UsdtDepositNetwork } from "@/lib/usdt-deposit-display";

/**
 * This device's record per account and network (04 §4.4 本机记录). The server answering an address or 「准备中」 records
 * 「已同意」; an address also records 「已获取」. A failure, an unknown outcome and needs-review record nothing. The plain
 * top-up and the order top-up share the same network's record.
 */
const TABLE = "uvel-usdt-address-consent-accounts-v1";
export type AddressConsent = "agreed" | "obtained";
export type AddressConsentRow = Partial<Record<UsdtDepositNetwork, AddressConsent>>;

export function readAddressConsent(accountKey: string): AddressConsentRow {
  return accountKey ? readAccountRow<AddressConsentRow>(TABLE, accountKey) ?? {} : {};
}

function recordConsent(accountKey: string, network: UsdtDepositNetwork, consent: AddressConsent): void {
  const row = readAddressConsent(accountKey);
  if (!accountKey || row[network] === "obtained" || row[network] === consent) return;
  writeAccountRow<AddressConsentRow>(TABLE, accountKey, { ...row, [network]: consent });
}

export type AddressReply =
  | { kind: "ready"; address: string; snapshot: CregisAddress }
  | { kind: "preparing" | "paused" | "verify" | "unknown" };

/**
 * GET /api/deposits/address is the only call that can assign an address (backend CregisDepositService.address), so it is
 * sent only from the confirm's 「获取充值地址」 or for a network this device has agreed to. The same account and network
 * answer the same address, so 「重新获取」 after an unknown outcome resends to the same network. The request carries the
 * client's default timeout (12 s); a timeout, a lost reply, a 503 or an unreadable reply is unknown.
 */
export async function requestDepositAddress(accountKey: string, network: UsdtDepositNetwork): Promise<AddressReply> {
  let snapshot: CregisAddress;
  try {
    snapshot = await cregisDepositApi.address(network);
  } catch (cause) {
    // CREGIS_ADDRESS_REQUIRES_REVIEW / CREGIS_PROJECT_ADDRESS_CONFLICT: support has to look, nothing is fetched again.
    if (cause instanceof ApiError && (cause.status === 409 || cause.code === 409)) return { kind: "verify" };
    return { kind: "unknown" };
  }
  if (snapshot.enabled && snapshot.address) {
    recordConsent(accountKey, network, "obtained");
    return { kind: "ready", address: snapshot.address, snapshot };
  }
  if (snapshot.reason === "CREGIS_ADDRESS_PREPARING") {
    recordConsent(accountKey, network, "agreed");
    return { kind: "preparing" };
  }
  // CREGIS_DEPOSIT_PAUSED, CREGIS_DEPOSIT_NETWORK_UNAVAILABLE and any other closed answer.
  return { kind: "paused" };
}

// The confirm's reply is shown on the address page as it is, so the page does not ask again the moment it opens.
let handoff: { accountKey: string; network: UsdtDepositNetwork; reply: AddressReply; at: number } | null = null;
export function handOffAddressReply(accountKey: string, network: UsdtDepositNetwork, reply: AddressReply): void {
  handoff = { accountKey, network, reply, at: Date.now() };
}
export function takeAddressReply(accountKey: string, network: UsdtDepositNetwork): AddressReply | null {
  const taken = handoff;
  handoff = null;
  return taken && taken.accountKey === accountKey && taken.network === network && Date.now() - taken.at < 60_000 ? taken.reply : null;
}

/**
 * The confirm's three facts (最低充值、手续费、确认数) as one comparable value, numbers compared as numbers ("5" = "5.00");
 * null while any is unknown, which keeps the confirm from submitting (review R02).
 */
export function depositFactsKey(min: string | number | null | undefined, fee: string | number | null | undefined,
  confirmations: number | null | undefined): string | null {
  if (min == null || fee == null || confirmations == null) return null;
  return `${Number(min)}|${Number(fee)}|${confirmations}`;
}

/**
 * The account whose wallet still has to be read after a credit was detected; null once a wallet read for it succeeded.
 * The top-up pages' shared return state (use-topup-return) recovers it with the visible-read recovery (review N05).
 */
export const creditWalletPending = ref<string | null>(null);

/**
 * A deposit turned credited since the last read: refresh the wallet (the shared fleet read), so the purchase banner and
 * 「返回继续支付」 on the top-up pages turn covered without waiting for another page's read (patch ND3). A read that fails
 * stays pending until one succeeds.
 */
export function refreshWalletAfterCredit(): Promise<boolean> {
  const app = useApp();
  const account = app.accountKey;
  creditWalletPending.value = account;
  return app.refreshRemoteFleet(app.captureRemoteAccountRequest(), { coalesce: true }).catch(() => false).then((ok) => {
    if (ok && creditWalletPending.value === account) creditWalletPending.value = null;
    return ok;
  });
}

/**
 * One success toast for the deposits that turned credited since the last read (several in one read make one toast). A
 * single one names the exact credited amount (03 §3.5.1: amounts in full), then the wallet is read again.
 */
export function announceCreditedDeposits(t: Messages, amounts: (string | number)[]): void {
  if (amounts.length === 0) return;
  if (amounts.length === 1) {
    // Full precision, at least two decimals, like the row's +120.00 on the same page (120 → 120.00; 1,200.123456 stays).
    const [whole, fraction = ""] = formatGroupedAmount(amounts[0], "full").split(".");
    toast.success(fmt(t.topupFlow.creditedToast, { amt: `${whole}.${fraction.padEnd(2, "0")}` }));
  } else {
    toast.success(fmt(t.topupFlow.creditedToastMany, { n: amounts.length }));
  }
  void refreshWalletAfterCredit();
}
