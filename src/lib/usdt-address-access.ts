import { computed, shallowRef, watch } from "vue";
import { apiClient, apiRuntimeConfig, apiRuntimeClientOrigin, cregisDepositApi } from "@/api/runtime";
import type { CregisAddress, CregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { ApiError } from "@/api/errors";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { paymentAccessForReadFailure, paymentAccessReady, type PaymentAccess } from "@/lib/remote-read-failure";
import { readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { useApp } from "@/store/app";
import { fmt } from "@/i18n/format";
import type { Messages } from "@/i18n/messages/en";
import { toast } from "@/store/ui";
import { USDT_DEPOSIT_NETWORKS, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";

const POLICY_PATH = "/api/deposits/policy";
const pendingPolicy = { access: { status: "pending" } as PaymentAccess, rows: [] as CregisNetworkPolicy[] };
const policyState = shallowRef<{ scope: string; access: PaymentAccess; rows: CregisNetworkPolicy[] }>();
let policyRead: { scope: string; request: Promise<boolean> } | undefined;
function depositScope() {
  const app = useApp();
  const { environment, baseUrl } = apiRuntimeConfig;
  return environment === apiRuntimeClientOrigin.environment && baseUrl === apiRuntimeClientOrigin.baseUrl
    ? JSON.stringify([app.accountKey, app.accountBindingEpoch, environment, baseUrl]) : "";
}

export function depositPolicy() {
  const scope = depositScope();
  return policyState.value?.scope === scope ? policyState.value : pendingPolicy;
}
export function depositNetworkState(policy: ReturnType<typeof depositPolicy>, network: UsdtDepositNetwork | null) {
  return policy.access.status === "ready" ? policy.rows.find(row => row.network === network)?.state ?? "UNKNOWN" : "UNKNOWN";
}

export function usdtDepositClosed(policy: ReturnType<typeof depositPolicy>): boolean {
  return USDT_DEPOSIT_NETWORKS.every(network => depositNetworkState(policy, network) === "UNAVAILABLE");
}

export function usdtDepositReadIncomplete(policy: ReturnType<typeof depositPolicy>): boolean {
  return policy.access.status === "ready"
    && USDT_DEPOSIT_NETWORKS.some(network => depositNetworkState(policy, network) === "UNKNOWN");
}

export const depositPolicyRetryNotBefore = () => apiClient.readCooldownUntil?.(POLICY_PATH) ?? 0;

export function readDepositPolicy(recoverDenied = false): Promise<boolean> {
  const scope = depositScope();
  if (!scope || !foregroundReadAllowed() || !protectedReadReady()) return Promise.resolve(false);
  const previous = depositPolicy();
  if (previous.access.status === "denied" && !recoverDenied) return Promise.resolve(false);
  if (policyRead?.scope === scope) return policyRead.request;
  const retryNotBefore = depositPolicyRetryNotBefore();
  if (Date.now() < retryNotBefore) {
    if (previous.access.status !== "denied" && (previous.access.status !== "limited" || previous.access.retryNotBefore !== retryNotBefore))
      policyState.value = { scope, access: { status: "limited", retryNotBefore }, rows: previous.rows };
    return Promise.resolve(false);
  }
  const request = cregisDepositApi.policy().then(rows => {
    if (depositScope() !== scope) return false;
    policyState.value = { scope, access: paymentAccessReady, rows };
    return true;
  }, cause => {
    if (depositScope() !== scope) return false;
    const failure = paymentAccessForReadFailure(cause, depositPolicyRetryNotBefore());
    const previous = depositPolicy();
    if (previous.access.status !== "denied" || failure.status === "denied")
      policyState.value = { scope, access: failure, rows: failure.status === "denied" ? [] : previous.rows };
    return false;
  }).finally(() => { if (policyRead?.request === request) policyRead = undefined; });
  policyRead = { scope, request };
  return request;
}

export function useDepositPolicyRecovery(active: () => boolean) {
  const denied = () => depositPolicy().access.status === "denied";
  const read = (recoverDenied = false) => active() ? readDepositPolicy(recoverDenied) : Promise.resolve(false);
  useAutoRecovery({
    active, failed: () => ["transient", "limited"].includes(depositPolicy().access.status)
      || usdtDepositReadIncomplete(depositPolicy()),
    retry: async () => {
      if (Date.now() < depositPolicyRetryNotBefore()) return false;
      await read();
      return true;
    },
    retryNotBefore: depositPolicyRetryNotBefore, eventRead: true, repeatMs: 30_000,
  });
  watch(active, (visible, _, onCleanup) => {
    if (visible) onCleanup(registerPageRecovery({
      failed: denied, pending: () => policyRead?.scope === depositScope(),
      retry: () => read(true), quiet: () => false,
    }));
  }, { immediate: true });
  watch(foregroundReadAllowed, (allowed, previous) => { if (allowed && !previous && denied()) void read(true); });
  return computed(depositPolicy);
}

export const depositAddressRetryNotBefore = (network: UsdtDepositNetwork) =>
  apiClient.readCooldownUntil?.(`/api/deposits/address?network=${network}`) ?? 0;
export const depositRecordsRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/deposits") ?? 0;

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
  | { kind: "preparing" | "paused" | "verify" }
  | { kind: "unknown"; retainConfirmed?: true }
  | { kind: "denied"; cause: unknown };

/**
 * GET /api/deposits/address is the only call that can assign an address (backend CregisDepositService.address), so it is
 * sent only from the confirm's 「获取充值地址」 or for a network this device has agreed to. The same account and network
 * answer the same address, so 「重新获取」 after an unknown outcome resends to the same network. The request carries the
 * client's default timeout (12 s); a timeout, a lost reply, a 503 or an unreadable reply is unknown.
 */
export async function requestDepositAddress(accountKey: string, network: UsdtDepositNetwork): Promise<AddressReply> {
  const scope = depositScope();
  if (!scope || !protectedReadReady(accountKey) || depositNetworkState(depositPolicy(), network) !== "AVAILABLE"
    || Date.now() < depositAddressRetryNotBefore(network)) return { kind: "unknown" };
  let snapshot: CregisAddress;
  try {
    snapshot = await cregisDepositApi.address(network);
  } catch (cause) {
    // CREGIS_ADDRESS_REQUIRES_REVIEW / CREGIS_PROJECT_ADDRESS_CONFLICT: support has to look, nothing is fetched again.
    if (cause instanceof ApiError && (cause.status === 409 || cause.code === 409)) return { kind: "verify" };
    const failure = paymentAccessForReadFailure(cause);
    if (failure.status === "denied") return { kind: "denied", cause };
    // A service outage is distinct from an address gate or configuration rejection.
    if (cause instanceof ApiError && cause.status === 503
      && cause.message !== "CREGIS_ADDRESS_POOL_PAUSED" && cause.message !== "CREGIS_CONFIRMATIONS_INVALID") {
      return { kind: "unknown", retainConfirmed: true };
    }
    return { kind: "unknown" };
  }
  if (depositScope() !== scope || !protectedReadReady(accountKey)
      || depositNetworkState(depositPolicy(), network) !== "AVAILABLE") return { kind: "unknown" };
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
let handoff: { scope: string; accountKey: string; network: UsdtDepositNetwork; reply: AddressReply; at: number } | null = null;
export function handOffAddressReply(accountKey: string, network: UsdtDepositNetwork, reply: AddressReply): void {
  handoff = { scope: depositScope(), accountKey, network, reply, at: Date.now() };
}
export function takeAddressReply(accountKey: string, network: UsdtDepositNetwork): AddressReply | null {
  const taken = handoff;
  handoff = null;
  if (!taken?.scope || taken.scope !== depositScope() || !protectedReadReady(accountKey)
    || taken.accountKey !== accountKey || taken.network !== network || Date.now() - taken.at >= 60_000) return null;
  const { access, rows } = depositPolicy();
  if (taken.reply.kind === "ready" && (access.status !== "ready" || !rows.some(row => row.network === network && row.enabled))) return null;
  return taken.reply;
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
export const creditWalletPending = shallowRef<{ account: string; epoch: number } | null>(null);
let creditRead: { event: NonNullable<typeof creditWalletPending.value>; read: Promise<boolean> } | null = null;

export function refreshWalletAfterCredit(): Promise<boolean> {
  const app = useApp();
  const event = creditWalletPending.value;
  if (!event || event.account !== app.accountKey || event.epoch !== app.accountBindingEpoch
    || !foregroundReadAllowed() || Date.now() < app.fleetRetryNotBefore()
    || app.remoteWalletAccess.status === "denied") return Promise.resolve(false);
  if (creditRead?.event === event) return creditRead.read;
  const read = app.refreshRemoteFleet(app.captureRemoteAccountRequest(), { force: true })
    .catch(() => false).then(ok => {
      if (ok && creditWalletPending.value === event) creditWalletPending.value = null;
      return ok;
    }).finally(() => { if (creditRead?.read === read) creditRead = null; });
  creditRead = { event, read };
  return read;
}

export function readWalletAfterObservedCredit(): void {
  const app = useApp();
  creditWalletPending.value = { account: app.accountKey, epoch: app.accountBindingEpoch };
  void refreshWalletAfterCredit();
}

/**
 * One success toast for the deposits that turned credited since the last read (several in one read make one toast). A
 * single one names the credited amount as the rows show it (06 §6.2: two decimals, cut), then the wallet is read again.
 */
export function announceCreditedDeposits(t: Messages, amounts: (string | number)[]): void {
  if (amounts.length === 0) return;
  if (amounts.length === 1) {
    // Like the row's +120.00 on the same page: 120 → 120.00, 1,200.123456 → 1,200.12.
    toast.success(fmt(t.topupFlow.creditedToast, { amt: formatTruncatedAmount(amounts[0]) }));
  } else {
    toast.success(fmt(t.topupFlow.creditedToastMany, { n: amounts.length }));
  }
  readWalletAfterObservedCredit();
}
