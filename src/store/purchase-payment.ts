import { effectScope, reactive, watch, type InjectionKey, type Ref } from 'vue';
import { canSelectNewUsdtNetwork, isVisibleUsdtNetwork } from '@/lib/usdt-network-options';
import { apiClient, apiRuntimeConfig, purchasePaymentApi as api, purchaseEligibilityApi, orderApi } from '@/api/runtime';
import { ApiError, asApiError, isApiRefusal } from '@/api/errors';
import { trialExternalRequote, purchaseTopupKinds, type PurchaseTopupKind, type OrderTopupNetwork, type TrialPurchaseOutcome, type ExternalPaymentMethod, type OrderTopupIntent, type PurchaseKind, type PurchaseMethod, type PurchasePaymentIntent, type PurchaseQuote, type TrialExternalRefusal } from '@/api/purchase-payment-api';
import { parseTrialConvertReceipt } from '@/api/trial-api';
import type { PaymentCommandReceipt } from '@/api/payment-command-api';
import { useApp } from './app';
import { useOrders, type Order } from './orders';
import { readAccountRow, writeAccountRow, acquireAccountCommandKey, releaseAccountCommandKey } from './account-scoped-storage';
import { clearOrderAction, readOrderAction } from '@/lib/order-command-fence';
import { navTo, navReplace, navBack } from '@/lib/route';
import { formatAmount } from '@/lib/amount-display';
import { validatePurchasePaymentReceipt } from '@/lib/purchase-payment-receipt';
import { finishCheckoutTradein, readCheckoutTradein, rememberCheckoutOrder, type CheckoutTradeinRecovery } from '@/lib/checkout-order-recovery';
import { legacyTrialExternalClaimNo, legacyTrialExternalMatches, PURCHASE_PAYMENT_RECORDS_TABLE, releasePurchaseCallerRecord } from '@/lib/purchase-caller-record';
import { isTrialPaymentReviewPending, isUnpaidPaymentTerminal, purchasePaymentTiming } from '@/lib/purchase-payment-timing';
import { originalTrialCheckoutHref } from '@/lib/trial-topup-return';
import { useTrialCheckout } from './trial-checkout';
import { useTrialPurchaseOptions } from './trial-purchase-options';
import { useFreeTrial } from './free-trial';
import { orderTopupHref } from '@/lib/order-usdt-topup';
import { depositNetworkState, depositPolicy, readDepositPolicy, usdtDepositClosed } from '@/lib/usdt-address-access';
import { holdTopupEntry } from '@/lib/topup-context';
import { foregroundReadAllowed } from '@/lib/foreground-read';
import { orderTrialConversionRequired, tradeinPaymentRejection, TRADEIN_RUNTIME_RECOVERING } from '@/lib/order-payment-rejection';
import { getT } from '@/i18n/use-t';
import { toast } from './ui';
import { useLocaleStore } from './locale';
import { purchasePaymentCopy } from '@/lib/purchase-payment-copy';
import { checkoutFlowCopy } from '@/lib/checkout-flow-copy';
import { geoPolicyUserMessage } from '@/api/geo-policy-error';
import { isReadAuthorizationDenial, READ_RECOVERY_DELAYS_MS } from '@/lib/remote-read-failure';
import { protectedReadReady } from '@/lib/protected-read-ready';
import { paymentAccessReady, paymentReadFailure, walletPaymentAccess, type PaymentAccess } from './payment-password';

/** Height of the page's floating payment bar, 0 while it is hidden. The bar measures itself and writes it; the chassis
 *  only reads it to lift the support shortcut and pad the content, so the two never measure each other. */
export const PAYMENT_BAR_HEIGHT_KEY: InjectionKey<Ref<number>> = Symbol('nx-payment-bar-height');
export const TRIAL_PAYMENT_CARD_KEY: InjectionKey<() => string | null> = Symbol('nx-trial-payment-card');
/** `orderNo`, `deadlineAt` and `image` only feed the payment screens; `reorder` runs after a timed-out order. */
type AccessPhase = 'open' | 'intent' | 'method' | 'quote' | 'topup' | 'submit';
export type QuoteSheetAnswer = { kind: 'sheet'; method: ExternalPaymentMethod; action: 'topup' | 'channel' | PurchaseNotice };
type QuoteFailure =
  | QuoteSheetAnswer
  | { kind: 'denied'; cause: ApiError }
  | { kind: 'unavailable'; notice?: EligibilityRetry }
  | { kind: 'requote'; message: string }
  | { kind: 'rejected'; reason: NonNullable<ReturnType<typeof tradeinPaymentRejection>> }
  | { kind: 'original'; intentNo: string };
export type PurchasePaymentReadDenial = {
  cause: unknown; source?: string; accountKey: string; kind: PurchaseKind;
  orderNo?: string; claimNo?: string; intentNo?: string; commandKey?: string;
  network?: string;
  recoverQuote?: () => Promise<boolean | QuoteFailure>;
};
export interface PurchasePaymentAccess {
  canAccess?: (phase: AccessPhase, method: PurchaseMethod) => PaymentAccess;
  onReadDenied?: (denial: PurchasePaymentReadDenial) => void;
}
export type OrderTopupPaymentAccess = PurchasePaymentAccess & { currentIntent: () => OrderTopupIntent | null };
export type PurchasePaymentContext = PurchasePaymentAccess & { kind: PurchaseKind; payload: Record<string, unknown>; amount: number | string; summary: string; current: () => boolean; commandKey?: () => string;
  scopeCurrent?: () => boolean;
  /** The server allowed resuming an existing wallet command with its original key. */
  walletOnly?: boolean;
  paymentMethods?: readonly PurchaseMethod[];
  trialOriginalProduct?: boolean;
  /** Recheck order facts after any read already in flight. */
  checkCurrent?: (method: PurchaseMethod) => Promise<PurchaseContextCheck>;
  topupHref?: (shortfall: number | null) => string | undefined;
  /** A trial's latest due from the checkout's own quote, for the routed top-up step (B157); undefined while unread. */
  currentAmount?: () => number | undefined;
  claimNo?: string;
  legacyTrialExpiry?: boolean;
  onTrialRefusal?: (refusal: TrialExternalRefusal) => void;
  onTrialWalletRequired?: () => void;
  onTradeinSourceConflict?: () => void;
  recoveredQuoteAnswer?: QuoteSheetAnswer;
  onTrialSubmit?: (submission: { claimNo: string; key: string }) => void;
  refusedPaymentKey?: string; tradeinKey?: string; onReplacementRefused?: (reason: NonNullable<ReturnType<typeof tradeinPaymentRejection>>) => void;
  onTrialConversionRequired?: () => void; orderNo?: string; deadlineAt?: number | null; image?: string; reorder?: () => void; navigate?: (href: string, replace?: boolean) => void; onOrderReadDenied?: (orderNo: string) => void };
export type PurchaseContextCheck = 'current' | 'changed' | 'abandoned' | 'wallet-required';
type PendingExternal = { fingerprint: string; kind: PurchaseKind; commandKey: string; paymentQuoteId: string;
  paymentMethod?: PurchaseQuote['paymentMethod']; network?: PurchaseQuote['network'];
  intentNo?: string; lookupOnly?: boolean; resumedOnThisDevice?: boolean; useOrderTopup?: boolean; quotaRefusal?: DefinitePaymentNotice; summary: string; startedAt?: number;
  orderDeadlineAt?: number; hiddenOrder?: { sku: string; imageUrl?: string; total: Order['total']; placedAt?: number };
  lastStatus?: string; validated?: boolean; businessDelivered?: boolean;
  claimNo?: string; legacyTrialExpiry?: boolean; expiryConfirmed?: boolean;
  structuredTrialRefusals?: boolean; trialPurchaseOutcome?: TrialPurchaseOutcome; trialCreateRefusal?: TrialExternalRefusal;
  quoteExpiresAt?: number; bankChannelRefused?: true; tradeinCheckoutKey?: string };
type PendingRow = { records: Record<string, PendingExternal> };
export type PurchaseChoice = { method: 'WALLET' } | { method: 'EXTERNAL'; receipt: unknown; commandKey: string; accountKey: string };
export type PurchaseStep = 'methods' | 'network' | 'bank';
type DefinitePaymentNotice = 'rejectQuotaPaused' | 'rejectQuotaMonthFull' | 'rejectQuotaSoldOut' | 'rejectConditionsUnmet' | 'rejectGateConditionsUnmet' | 'rejectPurchaseSetup' | 'trialConversionClosed' | 'trialNotConvertible';
type EligibilityRetry = 'rejectEligibilityUnavailable';
export type PurchaseNotice = '' | 'keepOrder' | 'reminder' | 'timeShort' | 'timeout' | 'bankFailed' | 'review' | 'late' | 'refunded' | 'delivery' | 'leave' | 'changed' | 'quoteChanged' | 'orderExpired' | 'orderClosed' | 'orderMissing' | 'gone' | 'networkPaused' | 'existing' | 'originalUnavailable' | 'rejectTradeinBusy' | 'rejectTradeinWalletOnly' | 'rejectTradeinOwner' | 'rejectTradeinPriceChanged' | 'rejectTradeinInsufficient' | 'rejectCapacitySourceChanged' | 'rejectCapacityPurchaseRetired' | DefinitePaymentNotice;
const TABLE = PURCHASE_PAYMENT_RECORDS_TABLE, KEYS = 'uvel-purchase-payment-keys-accounts-v1';
const POLL_MS = 5000, POLL_BACKOFF = [5000, 10000, 20000, 30000], SHORT_DEADLINE_MS = 5 * 60000;
const REVIEW_POLL_MS = 60000;
const REVIEW_REASONS = ['PAYMENT_AMOUNT_MISMATCH', 'PAYMENT_MULTIPLE_ARRIVALS', 'PAYMENT_BEFORE_ALLOCATION', 'PAYMENT_REORG_REVIEW', 'PAYMENT_TIME_UNVERIFIED', 'PAYMENT_REFUNDED_REVIEW'];
// Another payment for this purchase is still open, perhaps from another device: say so rather than asking to review the order.
const ORDER_REFUSALS: Record<string, PurchaseNotice> = { ORDER_PAYMENT_EXPIRED: 'orderExpired', ORDER_NOT_PAYABLE: 'orderClosed', ORDER_NOT_FOUND: 'orderMissing', PURCHASE_PAYMENT_EXISTING_INTENT_REQUIRED: 'existing' };
const TRIAL_REFUSALS = ['TRIAL_QUOTE_CHANGED', 'TRIAL_AMOUNT_MISMATCH'];
function isTerminalTrialRequote(reason: string) {
  return reason !== 'PURCHASE_PAYMENT_QUOTE_ALREADY_USED'
    && (trialExternalRequote(reason) || TRIAL_REFUSALS.includes(reason));
}
function paymentRefusalNotice(cause: ApiError, kind: PurchaseKind): DefinitePaymentNotice | EligibilityRetry | undefined {
  if (cause.kind !== 'http' || cause.status !== cause.code) return;
  if (cause.status === 409) {
    switch (cause.message) {
      case 'ORDER_MONTHLY_QUOTA_PAUSED': return 'rejectQuotaPaused';
      case 'ORDER_MONTHLY_QUOTA_REQUIREMENTS_NOT_MET': return 'rejectConditionsUnmet';
      case 'ORDER_MONTHLY_QUOTA_EXHAUSTED': return 'rejectQuotaMonthFull';
      case 'ORDER_MONTHLY_QUOTA_CONFLICT': return kind === 'TRIAL_CONVERT' ? 'rejectQuotaMonthFull' : undefined;
      case 'PURCHASE_GATE_BLOCKED':
      case 'PURCHASE_GATE_NOT_MET': return kind === 'ORDER_PAY' ? 'rejectGateConditionsUnmet' : undefined;
      case 'PURCHASE_GATE_SOLD_OUT': return kind === 'ORDER_PAY' ? 'rejectQuotaSoldOut' : undefined;
      case 'TRADEIN_TARGET_OUT_OF_STOCK': return kind === 'TRADE_IN' ? 'rejectQuotaSoldOut' : undefined;
      case 'PURCHASE_GATE_INVALID': return kind === 'ORDER_PAY' ? 'rejectPurchaseSetup' : undefined;
      case 'TRIAL_KILL_SWITCH_DISABLED': return kind === 'TRIAL_CONVERT' ? 'trialConversionClosed' : undefined;
      case 'TRIAL_NOT_CONVERTIBLE': return kind === 'TRIAL_CONVERT' ? 'trialNotConvertible' : undefined;
    }
  }
  if (cause.status === 503 && cause.message === 'ORDER_MONTHLY_QUOTA_UNAVAILABLE') return 'rejectEligibilityUnavailable';
  if (cause.status === 503 && kind === 'ORDER_PAY' && cause.message === 'PURCHASE_GATE_FACTS_UNAVAILABLE') return 'rejectEligibilityUnavailable';
  if (cause.status === 403 && kind !== 'ORDER_PAY' && kind !== 'TRIAL_CONVERT') {
    switch (cause.message) {
      case 'PURCHASE_GATE_SOLD_OUT': return 'rejectQuotaSoldOut';
      case 'PURCHASE_GATE_NOT_MET': return 'rejectGateConditionsUnmet';
      case 'PURCHASE_GATE_INVALID':
      case 'PURCHASE_GATE_FACTS_INVALID': return 'rejectPurchaseSetup';
      case 'PURCHASE_GATE_FACTS_UNAVAILABLE': return 'rejectEligibilityUnavailable';
    }
  }
}
const state = reactive({ open: false, coldResume: false, accountKey: '', summary: '', amount: '' as string | number, method: 'WALLET' as PurchaseMethod, walletOnly: false,
  step: 'methods' as PurchaseStep, kind: 'ORDER_PAY' as PurchaseKind, orderNo: '', productNo: '', image: '', deadlineAt: null as number | null,
  policy: null as Partial<Record<ExternalPaymentMethod, boolean>> | null, orderPayUsdtRoute: null as string | null,
  purchaseUsdtRoutes: {} as Partial<Record<PurchaseTopupKind, string>>,
  bankPolicyNeedsRefresh: false, notice: '' as PurchaseNotice, cashier: false,
  retryNotice: '' as '' | EligibilityRetry,
  pausedPaymentMethod: null as ExternalPaymentMethod | null,
  quoteAccess: { status: 'pending' } as PaymentAccess,
  quote: null as PurchaseQuote | null, intent: null as PurchasePaymentIntent | null, pending: null as PendingExternal | null,
  originalRecovery: null as { intentNo: string; kind: PurchaseKind; fingerprint: string; summary: string } | null,
  orderTopupIntent: null as OrderTopupIntent | null,
  loading: false, retrying: false, reading: false, confirming: false, busy: false, canResubmit: false, pendingReadError: false, concluded: false, revision: 0 });
// Detail can discover the original payment in another H5 tab while checkout and its floating bar stay mounted.
// #ifdef H5
if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.storageArea === window.localStorage && event.key === TABLE) state.revision++;
});
// #endif
let context: PurchasePaymentContext | null = null;
let reviewedQuote: PurchaseQuote | null = null, confirmedQuote: PurchaseQuote | null = null;
let activeChoice: { promise: Promise<PurchaseChoice | null>; resolve: (result: PurchaseChoice | null) => void; onExpired?: () => void; onTerminalDismiss?: () => void; denial?: unknown } | null = null;
let requestVersion = 0, quoteFailures = 0, pollFailures = 0, paused = false, openCashierOnReady = false;
let activeTrialRefreshPending = false;
let topupPolicyRefreshPending = false;
let trialDueCheckPending = false;
let policyVersion = 0;
let policyRead: Promise<void> | null = null;
let policyTimer: ReturnType<typeof setTimeout> | undefined, policyFailures = 0;
let resumeAccess: PurchasePaymentAccess | undefined;
let topupNetwork: OrderTopupNetwork | undefined;
let readTopupIntent: OrderTopupPaymentAccess['currentIntent'] | undefined;
let activeReadScope = '';
const PAYMENT_API = '/api/app/purchase-payment';
const INTENTS = PAYMENT_API + '-intents';
const QUOTES = PAYMENT_API + '-quotes';
const CHANNEL_POLICY = PAYMENT_API + '-policy';
type OrderReadTarget = { orderNo: string; intentNo?: string };
type ReadFailure = { access: PaymentAccess; cause: unknown; until: number; scope: string; order?: OrderReadTarget };
const readFailures = reactive(new Map<string, ReadFailure>());
const lastPermissionRead = new Map<string, number>();
const originalReadFlights = new Map<string, Promise<unknown>>();
let accountBindingEpoch = 0;
let quoteTimer: ReturnType<typeof setTimeout> | undefined, pollTimer: ReturnType<typeof setTimeout> | undefined;
const releaseListeners = new Set<(accountKey: string, commandKey: string) => void>();
const unsavedExpiries = new Map<string, Map<string, PurchaseKind>>();
/** A page holding its own copy of a payment's record hears when the server no longer holds that payment. */
export function onPurchaseRecordReleased(listener: (accountKey: string, commandKey: string) => void) {
  releaseListeners.add(listener);
  return () => { releaseListeners.delete(listener); };
}
const account = () => useApp().accountKey;
function rows(accountKey = account()): PendingRow { return readAccountRow<PendingRow>(TABLE, accountKey, true) ?? { records: {} }; }
function save(pending: PendingExternal, accountKey = state.accountKey) {
  const value = rows(accountKey);
  const previous = value.records[pending.commandKey];
  const record = { ...pending, startedAt: previous?.startedAt ?? pending.startedAt,
    claimNo: pending.claimNo ?? previous?.claimNo,
    structuredTrialRefusals: pending.structuredTrialRefusals ?? previous?.structuredTrialRefusals,
    resumedOnThisDevice: pending.resumedOnThisDevice ?? previous?.resumedOnThisDevice,
    orderDeadlineAt: pending.orderDeadlineAt ?? previous?.orderDeadlineAt,
    quoteExpiresAt: pending.quoteExpiresAt ?? previous?.quoteExpiresAt,
    hiddenOrder: pending.hiddenOrder ?? previous?.hiddenOrder };
  if (!writeAccountRow(TABLE, accountKey, { records: { ...value.records, [pending.commandKey]: record } })) throw new Error('ACCOUNT_COMMAND_STORAGE_UNAVAILABLE');
  if (!isExpiredPaymentRecord(record)) {
    const expired = unsavedExpiries.get(accountKey);
    expired?.delete(record.commandKey);
    if (expired && !expired.size) unsavedExpiries.delete(accountKey);
  }
  state.revision++;
}
function saveExpiry(accountKey: string, commandKey: string, kind: PurchaseKind, observed?: PendingExternal) {
  // uni storage can return an empty table on read failure. Publish the server's
  // result for this row before trying to update its durable projection.
  const expired = unsavedExpiries.get(accountKey) ?? new Map<string, PurchaseKind>();
  const newlyObserved = expired.get(commandKey) !== kind;
  if (newlyObserved) {
    expired.set(commandKey, kind);
    unsavedExpiries.set(accountKey, expired);
    state.revision++;
  }
  try {
    const record = rows(accountKey).records[commandKey];
    if (record?.kind !== kind) return;
    closeTrialPaymentCaller(record, accountKey);
    if (observed || record.lastStatus !== 'EXPIRED') {
      save({ ...(observed ?? record), lastStatus: 'EXPIRED', expiryConfirmed: true }, accountKey);
    }
    expired.delete(commandKey);
    if (!expired.size) unsavedExpiries.delete(accountKey);
  } catch {
    if (newlyObserved) toast.error(getT().errors.txNotSavedTitle);
  }
}

/** Records the server's expiry of the original trade-in payment without reopening it. */
export function markTradeinPurchaseExpired(accountKey: string, commandKey: string) {
  saveExpiry(accountKey, commandKey, 'TRADE_IN');
}
function removePendingPayment(pending: PendingExternal, accountKey: string) {
  const records = { ...rows(accountKey).records }; delete records[pending.commandKey];
  if (!writeAccountRow(TABLE, accountKey, { records })) throw new Error('ACCOUNT_COMMAND_STORAGE_UNAVAILABLE');
}
/** Ends this intent's record and, when it was the order's payment key, renews that key. */
function release(pending: PendingExternal, accountKey: string, orderNo: string) {
  const orderKey = pending.kind === 'ORDER_PAY' && !!orderNo && readOrderAction(accountKey, orderNo)?.key === pending.commandKey;
  removePendingPayment(pending, accountKey);
  releaseAccountCommandKey(KEYS, accountKey, pending.fingerprint, pending.commandKey);
  state.revision++;
  if (orderKey) clearOrderAction(accountKey, orderNo, pending.commandKey, true);
  return orderKey;
}
function fingerprint(value: PurchasePaymentContext): string {
  const stable = (raw: unknown): unknown => raw && typeof raw === 'object' && !Array.isArray(raw)
    ? Object.fromEntries(Object.keys(raw).sort().map(key => [key, stable((raw as Record<string, unknown>)[key])]))
    : Array.isArray(raw) ? raw.map(stable) : raw;
  const scope = [value.kind, stable(value.payload)];
  if (value.kind === 'TRIAL_CONVERT' && value.claimNo) scope.push(value.claimNo);
  return JSON.stringify(scope);
}
function closeTrialPaymentCaller(row: PendingExternal, accountKey: string) {
  if (row.kind !== 'TRIAL_CONVERT') return;
  releasePurchaseCallerRecord(accountKey, row.kind, row.commandKey);
  releaseAccountCommandKey(KEYS, accountKey, row.fingerprint, row.commandKey);
}
function owns(version: number, accountKey: string) {
  return state.open && requestVersion === version && account() === accountKey && state.accountKey === accountKey
    && useApp().accountBindingEpoch === accountBindingEpoch && !frozenOrderPayment(state.kind, accountKey);
}
export function frozenOrderPayment(kind: PurchaseKind, accountKey: string): boolean {
  return kind === 'ORDER_PAY' && accountKey === account() && Boolean(orderApi.listDenial());
}
function matches(intent: PurchasePaymentIntent, pending: PendingExternal) {
  if (intent.commandKey !== pending.commandKey || intent.kind !== pending.kind || intent.paymentQuoteId !== pending.paymentQuoteId
    || pending.paymentMethod !== undefined && intent.paymentMethod !== pending.paymentMethod
    || pending.network !== undefined && intent.network !== pending.network
    || pending.intentNo && intent.intentNo !== pending.intentNo
    || intent.claimNo && paymentRecordClaimNo(pending) && intent.claimNo !== paymentRecordClaimNo(pending)) throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
}
const originalScope = (pending: Pick<PendingExternal, 'intentNo' | 'kind' | 'commandKey'>) =>
  pending.intentNo ? intentScope(pending.kind, pending.intentNo) : JSON.stringify([pending.kind, pending.commandKey]);
const intentScope = (kind: PurchaseKind, intentNo: string) => JSON.stringify([kind, 'intent', intentNo]);
const intentPath = (intentNo: string, snapshot = false) => INTENTS + (snapshot ? '/snapshots/' : '/') + encodeURIComponent(intentNo);
const findPath = (kind: PurchaseKind, key: string) => `${INTENTS}?kind=${encodeURIComponent(kind)}&commandKey=${encodeURIComponent(key)}`;
const orderIntentPath = (orderNo: string) => `${INTENTS}/by-order/${encodeURIComponent(orderNo)}`;
const cooldown = (path: string) => Math.max(readFailures.get(path)?.until ?? 0, apiClient.readCooldownUntil?.(path) ?? 0);
function deniedSource(scope: string) {
  if (!scope) return undefined;
  for (const [path, failure] of readFailures)
    if (failure.scope === scope && failure.access.status === 'denied') return { path, ...failure };
}
function originalAccess(scope = activeReadScope): PaymentAccess {
  const denied = deniedSource(scope);
  if (denied) return denied.access;
  let latest: PaymentAccess = paymentAccessReady;
  for (const failure of readFailures.values()) {
    if (failure.scope !== scope || !scope) continue;
    if (failure.access.status === 'limited') return failure.access;
    latest = failure.access;
  }
  return latest;
}
function rememberReadFailure(path: string, scope: string, cause: unknown, method: 'GET' | 'POST' = 'GET', order?: OrderReadTarget) {
  const failure = paymentReadFailure(cause, path, method);
  const previous = readFailures.get(path);
  const until = failure.status === 'limited' ? failure.retryNotBefore : 0;
  const keepDenial = previous?.access.status === 'denied' && failure.status !== 'denied';
  readFailures.set(path, keepDenial ? { ...previous, until } : { access: failure, cause, until, scope, order: order ?? previous?.order });
  return failure;
}

async function readOriginal<T>(path: string, scope: string, dispatch: () => Promise<T>, current: () => boolean, recoverDenied = false,
  method: 'GET' | 'POST' = 'GET', order?: OrderReadTarget): Promise<T> {
  watchReadOwner();
  const failure = readFailures.get(path);
  const denied = deniedSource(scope) ?? (failure?.access.status === 'denied' ? { path, ...failure } : undefined);
  if (!current() || !foregroundReadAllowed() || !protectedReadReady(account())
      || denied && (!recoverDenied || denied.path !== path) || Date.now() < cooldown(path))
    throw denied?.cause ?? failure?.cause ?? new Error('PURCHASE_PAYMENT_READ_UNAVAILABLE');
  const previous = originalReadFlights.get(path) as Promise<T> | undefined;
  if (previous) return previous;
  const accountKey = account(), binding = useApp().accountBindingEpoch;
  const environment = apiRuntimeConfig.baseUrl;
  const sameOwner = () => account() === accountKey && useApp().accountBindingEpoch === binding
    && environment === apiRuntimeConfig.baseUrl;
  const request = dispatch().then(result => {
    if (sameOwner() && current()) {
      // The permission response already read the original. A floating host that
      // becomes active when the denial clears can wait for its normal poll.
      if (denied && recoverDenied && (denied.order || scope.startsWith('["TRIAL_CONVERT",')))
        lastPermissionRead.set(scope, Date.now());
      readFailures.delete(path);
    }
    return result;
  }).catch(cause => {
    if (sameOwner() && current()) rememberReadFailure(path, scope, cause, method, order);
    throw cause;
  }).finally(() => {
    if (originalReadFlights.get(path) === request) originalReadFlights.delete(path);
  });
  originalReadFlights.set(path, request);
  return request;
}
function readNumberedIntent(kind: PurchaseKind, intentNo: string, snapshot: boolean, current: () => boolean, recoverDenied = false, orderNo?: string) {
  return readOriginal(intentPath(intentNo, snapshot), intentScope(kind, intentNo), async () => {
    const intent = await (snapshot ? api.snapshot(intentNo) : api.get(intentNo));
    if (intent && (intent.kind !== kind || intent.intentNo !== intentNo)) throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
    return intent;
  }, current, recoverDenied, 'GET', orderNo ? { orderNo, intentNo } : undefined);
}
function readIntent(pending: PendingExternal, current: () => boolean, snapshot = pending.lookupOnly === true, recoverDenied = false) {
  if (pending.intentNo) {
    const orderNo = pending.kind === 'ORDER_PAY' ? purchaseRecordPayload(pending).orderNo : undefined;
    return readNumberedIntent(pending.kind, pending.intentNo, snapshot, current, recoverDenied, typeof orderNo === 'string' ? orderNo : undefined);
  }
  return readOriginal(findPath(pending.kind, pending.commandKey), originalScope(pending),
    () => api.find(pending.kind, pending.commandKey), current, recoverDenied);
}
function findTrialIntent(pending: PendingExternal, current: () => boolean, recoverDenied = false) {
  return readOriginal(findPath(pending.kind, pending.commandKey), originalScope(pending),
    async () => {
      const lookup = await api.findTrial(pending.commandKey, !!pending.structuredTrialRefusals);
      const result = lookup.result;
      if (recoverDenied && result && result.status !== 'processing' && result.status !== 'refused') matches(result, pending);
      return lookup;
    }, current, recoverDenied);
}

function sourceAccess(phase: AccessPhase, method = state.method): PaymentAccess {
  const listDenial = state.kind === 'ORDER_PAY' ? orderApi.listDenial() : null;
  if (listDenial) return { status: 'denied', cause: listDenial };
  if (context?.scopeCurrent?.() === false) return { status: 'changed' };
  const source = context?.canAccess?.(phase, method) ?? resumeAccess?.canAccess?.(phase, method) ?? paymentAccessReady;
  if (source.status !== 'ready') return source;
  return phase === 'intent' ? originalAccess() : paymentAccessReady;
}
function operationAccess(phase: AccessPhase, method = state.method): PaymentAccess {
  const source = sourceAccess(phase, method);
  if (source.status !== 'ready') return source;
  if (phase === 'open' || phase === 'intent') return paymentAccessReady;
  if (phase === 'submit' && state.pending) {
    const policy = depositPolicy().access;
    if (method !== 'WALLET' && method !== 'HDPAY_BANK' && policy.status === 'denied') return policy;
    return originalAccess();
  }
  if (method === 'WALLET') return walletPaymentAccess(state.amount);
  const policy = channelAccess(method);
  if (policy.status !== 'ready') return policy;
  if (phase === 'topup' && purchaseTopupRouted()) return walletPaymentAccess(topupAmount());
  if (method === state.method && phase === 'submit' && !state.pending && state.quoteAccess.status !== 'ready')
    return state.quoteAccess;
  return paymentAccessReady;
}
const canOperate = (phase: AccessPhase, method = state.method) => operationAccess(phase, method).status === 'ready';
const confirmationAccess = () => operationAccess('submit');
const confirmationBlocked = () => state.loading || state.confirming || state.busy || !!state.pending || !!state.originalRecovery
  || confirmationAccess().status !== 'ready';

function intentGuidanceAllowed() {
  if (state.method !== 'WALLET' && state.method !== 'HDPAY_BANK' && depositPolicy().access.status === 'denied') return false;
  const original = state.orderTopupIntent;
  if (!original) return true;
  const latest = readTopupIntent?.();
  return latest?.intentNo === original.intentNo && latest.paymentMethod === original.paymentMethod && latest.paymentAllowed;
}
function intentForGuidance() {
  return state.intent && !intentGuidanceAllowed() ? { ...state.intent, paymentAllowed: false } : state.intent;
}

function isVisiblePayment(row: Pick<PendingExternal, 'paymentMethod' | 'network'>): boolean {
  return isVisibleUsdtNetwork(row.paymentMethod) && isVisibleUsdtNetwork(row.network);
}
function hideOriginalPayment(accountKey: string, pending: PendingExternal, intent: PurchasePaymentIntent): void {
  if (pending.commandKey !== intent.commandKey || pending.kind !== intent.kind || pending.paymentQuoteId !== intent.paymentQuoteId) return;
  try {
    save({ ...pending, paymentMethod: intent.paymentMethod, network: intent.network, intentNo: intent.intentNo }, accountKey);
  } catch { /* Keep the read silent if storage is unavailable. */ }
}
function displayRecords() {
  state.revision;
  const accountKey = account();
  const expired = unsavedExpiries.get(accountKey);
  return Object.values(rows(accountKey).records).filter(row => !row.quotaRefusal && isVisiblePayment(row)).map(row => expired?.get(row.commandKey) === row.kind
    ? { ...row, lastStatus: 'EXPIRED', expiryConfirmed: true } : row);
}
function pendingPayments() {
  try {
    const records = displayRecords();
    state.pendingReadError = false;
    return records.filter(row => !isReleasedLateTrialPayment(row) && !isExpiredPaymentRecord(row) && row.lastStatus !== 'REFUNDED' && !(row.lastStatus === 'DELIVERED' && row.validated));
  } catch {
    state.pendingReadError = true;
    return [];
  }
}
export function unfinishedPurchasePayments(records = pendingPayments()) {
  return records.filter(isUnfinishedPurchaseRecord);
}

export function trialExternalCreatePending(claimNo: string | null | undefined): boolean {
  return !!claimNo && pendingPayments().some(row => row.kind === 'TRIAL_CONVERT' && paymentRecordClaimNo(row) === claimNo
    && unsettledTrialExternalCreate(row));
}

function matchesTrialCreate(row: PendingExternal, claimNo: string, productNo: string) {
  return row.kind === 'TRIAL_CONVERT' && !row.intentNo && paymentRecordClaimNo(row) === claimNo
    && purchaseRecordPayload(row).productNo === productNo && unsettledTrialExternalCreate(row);
}

export function trialPurchaseCommandDenial(claimNo: string | null, productNo: string) {
  if (!claimNo) return;
  const pending = pendingPayments().find(row => matchesTrialCreate(row, claimNo, productNo) && deniedSource(originalScope(row)));
  const failure = pending && deniedSource(originalScope(pending));
  if (pending && failure) return { commandKey: pending.commandKey, claimNo, cause: failure.cause };
}

export async function recoverTrialPurchaseCommandRead(accountKey: string, commandKey: string, claimNo: string,
  productNo: string, current: () => boolean) {
  const binding = useApp().accountBindingEpoch;
  const readCurrent = () => current() && accountKey === account() && binding === useApp().accountBindingEpoch;
  if (!readCurrent()) return false;
  try {
    const pending = rows(accountKey).records[commandKey];
    if (!pending || !matchesTrialCreate(pending, claimNo, productNo)) return false;
    const { result, notFoundAt } = await findTrialIntent(pending, readCurrent, true);
    if (!readCurrent() || deniedSource(originalScope(pending))) return false;
    if (!result && bankCreateWasRefused(pending) || result?.status === 'refused' && trialBankRefusedFor(pending, result)) {
      releaseMissingPayment(pending, accountKey, '');
    } else if (result?.status === 'refused' || (!result && pending.trialCreateRefusal)) {
      projectTrialRefusal(result?.status === 'refused' ? result : pending.trialCreateRefusal!, pending, accountKey);
    } else if (!result) {
      if (canReleaseUncreatedTrialPayment(pending, notFoundAt)) finishUncreatedTrialPayment(pending, accountKey);
    } else if (result.status !== 'processing') {
      projectPassivePayment(accountKey, pending, result);
    }
    return true;
  } catch { return false; }
}

function unsettledTrialExternalCreate(row: PendingExternal): boolean {
  return isUnfinishedPurchaseRecord(row) && (!row.intentNo || row.lastStatus === 'CREATING' || row.lastStatus === 'SUBMIT_UNKNOWN');
}

export function hasUnsettledTrialExternalSubmission(): boolean {
  void state.revision;
  try { return Object.values(rows().records).some(row => row.kind === 'TRIAL_CONVERT' && unsettledTrialExternalCreate(row)); }
  catch { return true; }
}

export function trialExternalPaymentActive(claimNo: string): boolean {
  return pendingPayments().some(row => row.kind === 'TRIAL_CONVERT' && paymentRecordClaimNo(row) === claimNo
    && isUnfinishedPurchaseRecord(row));
}

function canReleaseUncreatedTrialPayment(row: PendingExternal, notFoundAt?: number) {
  return typeof row.quoteExpiresAt === 'number' && Number.isFinite(row.quoteExpiresAt)
    && notFoundAt !== undefined && notFoundAt >= row.quoteExpiresAt + 60_000;
}

function finishUncreatedTrialPayment(pending: PendingExternal, accountKey: string) {
  releaseMissingPayment(pending, accountKey, '');
  const locale = useLocaleStore().code;
  toast.warn(purchasePaymentCopy(locale).originalPaymentUnavailableTitle, checkoutFlowCopy(locale).noCharge);
}

export function unfinishedOrderPayment(orderNo: string) {
  return unfinishedPurchasePayments().find(row => row.kind === 'ORDER_PAY' && purchaseRecordPayload(row).orderNo === orderNo);
}
// Rows closed on the floating bar, for this run of the App only. The records stay; a new payment or a new status shows again.
const dismissedResume = reactive(new Set<string>());
// Only entering manual confirmation brings a closed payment back (PRD 购买付款流程 line 50); other status changes do not.
const resumeKey = (row: PendingExternal) => [account(), row.commandKey, row.lastStatus === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : '', row.businessDelivered ? 1 : 0].join('|');
function unsettledCheckoutPayments(includeTradein: boolean) {
  return pendingPayments().filter(row => (row.kind === 'ORDER_PAY' || (includeTradein && row.kind === 'TRADE_IN'))
    && !frozenOrderPayment(row.kind, account()) && !deniedSource(originalScope(row)) && !orderReadDeniedFor(row)
    && row.lastStatus !== 'MANUAL_REVIEW' && row.lastStatus !== 'DELIVERED' && !row.businessDelivered);
}

/** The progress bar can outlive both a closed payment layer and a released checkout pointer. */
// Checkout, the floating bar and Orders share one passive read, at most every 10 seconds.
let passiveRead: Promise<unknown> | null = null, passiveReadAt = 0;
function sharedPassiveRead(run: () => Promise<unknown>): Promise<unknown> {
  if (passiveRead || Date.now() - passiveReadAt < 10_000) return passiveRead ?? Promise.resolve();
  passiveRead = run().finally(() => { passiveRead = null; passiveReadAt = Date.now(); });
  return passiveRead;
}
/** Read the currently displayed payments and project their latest confirmed result. */
export function refreshPendingPayments(accountKey: string, current: () => boolean, shouldRead: (row: PendingExternal) => boolean = () => true,
  includeExpiredOrderPayments = false): Promise<unknown> {
  if (!current() || account() !== accountKey || state.open) return passiveRead ?? Promise.resolve();
  const app = useApp();
  const binding = app.accountBindingEpoch;
  const sameAccount = () => app.accountKey === accountKey && app.accountBindingEpoch === binding;
  let candidates: PendingExternal[];
  try { candidates = includeExpiredOrderPayments ? displayRecords() : pendingPayments(); }
  catch { return Promise.resolve(); }
  const sourceCurrent = orderApi.captureListRead();
  const records = candidates.filter(row => !frozenOrderPayment(row.kind, accountKey) && !deniedSource(originalScope(row)) && !orderReadDeniedFor(row)
    && Date.now() - (lastPermissionRead.get(originalScope(row)) ?? 0) >= 10_000
    && row.lastStatus !== 'DELIVERED' && !row.businessDelivered && shouldRead(row));
  if (!records.length) return passiveRead ?? Promise.resolve();
  return sharedPassiveRead(() => Promise.allSettled(records.map(async pending => {
    const readCurrent = () => sameAccount() && current() && !state.open && shouldRead(pending)
      && (pending.kind !== 'ORDER_PAY' || sourceCurrent());
    if (!readCurrent()) return;
    const expired = pending.lastStatus === 'EXPIRED';
    const trialLookup = pending.kind === 'TRIAL_CONVERT' && !pending.intentNo
      ? await findTrialIntent(pending, readCurrent) : undefined;
    const result = trialLookup ? trialLookup.result
      : pending.intentNo && (expired || pending.kind === 'TRIAL_CONVERT')
      ? await readIntent(pending, readCurrent, true) : await readIntent(pending, readCurrent);
    if (!readCurrent() || result?.status === 'processing') return;
    if (!result && bankCreateWasRefused(pending) || result?.status === 'refused' && trialBankRefusedFor(pending, result)) {
      // A passive read must leave the trial's recovery entry for the action that reopens its checkout.
      if (pending.kind !== 'TRIAL_CONVERT') {
        const orderNo = purchaseRecordPayload(pending).orderNo;
        releaseMissingPayment(pending, accountKey, typeof orderNo === 'string' ? orderNo : '');
      }
      return;
    }
    if (pending.kind === 'TRIAL_CONVERT') {
      if (result?.status === 'refused' || (!result && pending.trialCreateRefusal)) {
        projectTrialRefusal(result?.status === 'refused' ? result : pending.trialCreateRefusal!, pending, accountKey);
        return;
      }
      if (!result && !pending.intentNo) {
        if (canReleaseUncreatedTrialPayment(pending, trialLookup?.notFoundAt)) finishUncreatedTrialPayment(pending, accountKey);
        return;
      }
      if (result && (!pending.intentNo || (result.refundStatus === 'REFUNDED' ? 'REFUNDED' : result.status) !== pending.lastStatus
          || result.trialPurchaseOutcome !== pending.trialPurchaseOutcome)) {
        await useFreeTrial().refreshRemote();
        if (!readCurrent() || deniedSource(originalScope(pending))) return;
      }
    }
    if (result?.status === 'refused') return;
    const intent = result;
    if (expired && pending.kind !== 'TRIAL_CONVERT' && intent && intent.status !== 'MANUAL_REVIEW') return;
    const orderNo = projectPassivePayment(accountKey, pending, intent);
    if (orderNo) await useOrders().reconcileRemoteOrder(orderNo, () => sameAccount() && sourceCurrent());
  })));
}
/** Only a validated delivery or a server-confirmed terminal payment can retire the linked unsent checkout. */
function finishLinkedTradein(accountKey: string, pending: PendingExternal) {
  if (pending.kind !== 'TRADE_IN' || !pending.tradeinCheckoutKey || !pending.intentNo) return;
  const { targetProductNo, sourceDeviceId } = purchaseRecordPayload(pending);
  if (typeof targetProductNo !== 'string') return;
  const stored = readCheckoutTradein(accountKey, targetProductNo);
  if (!stored || stored.commandKey !== pending.tradeinCheckoutKey || stored.tradeinCommandSubmitted !== false
      || stored.orderNo || stored.tradeinResult || stored.tradeinQuote.sourceDeviceId !== sourceDeviceId
      || stored.tradeinOriginal?.intentNo !== pending.intentNo || stored.tradeinOriginal.commandKey !== pending.commandKey) return;
  finishCheckoutTradein(accountKey, stored);
  releaseListeners.forEach(listener => listener(accountKey, stored.commandKey));
}
function projectPassivePayment(accountKey: string, pending: PendingExternal, intent: PurchasePaymentIntent | null): string | undefined {
  if (!intent) {
    if (pending.intentNo) {
      const original = rows(accountKey).records[pending.commandKey];
      if (!original || original.kind !== pending.kind || original.intentNo !== pending.intentNo) return;
      const orderNo = original.kind === 'ORDER_PAY' ? JSON.parse(original.fingerprint)[1].orderNo : '';
      releaseMissingPayment(original, accountKey, orderNo);
    }
    return;
  }
  if (!isVisiblePayment(intent)) { hideOriginalPayment(accountKey, pending, intent); return; }
  matches(intent, pending);
  const businessDelivered = intent.status === 'DELIVERED' || intent.fulfilmentStatus === 'DELIVERED';
  // A manual refund ends the payment, though user clients still receive MANUAL_REVIEW for it.
  const status = intent.refundStatus === 'REFUNDED' ? 'REFUNDED' : intent.status;
  const trialPurchaseOutcome = intent.trialPurchaseOutcome;
  const discoveredTrialIntent = pending.kind === 'TRIAL_CONVERT' && !pending.intentNo;
  const legacyTrialExpiry = intent.claimNo === undefined && hasLegacyTrialExpiry(pending);
  const expiryConfirmed = !!isUnpaidPaymentTerminal(intent, legacyTrialExpiry);
  if (!discoveredTrialIntent && !businessDelivered && ((status === pending.lastStatus && trialPurchaseOutcome === pending.trialPurchaseOutcome)
      && expiryConfirmed === isExpiredPaymentRecord(pending)
      || pending.kind !== 'TRIAL_CONVERT' && !settled(intent) && intent.status !== 'FUNDS_CONFIRMED')) return;
  const orderDeadlineAt = pending.kind === 'ORDER_PAY' || pending.kind === 'TRIAL_CONVERT' ? Date.parse(intent.deadlineAt ?? intent.expiresAt) : undefined;
  if (expiryConfirmed) {
    saveExpiry(accountKey, pending.commandKey, pending.kind, { ...pending, intentNo: intent.intentNo,
      paymentMethod: intent.paymentMethod, network: intent.network, orderDeadlineAt, trialPurchaseOutcome, legacyTrialExpiry,
      claimNo: intent.claimNo ?? paymentRecordClaimNo(pending) });
  } else {
    if (businessDelivered) validatePurchasePaymentReceipt(pending.kind, JSON.parse(pending.fingerprint)[1], intent.receipt, intent);
    if (businessDelivered || status === 'REFUNDED' || trialPurchaseOutcome) closeTrialPaymentCaller(pending, accountKey);
    save({ ...pending, intentNo: intent.intentNo, lastStatus: status, businessDelivered, trialPurchaseOutcome, legacyTrialExpiry, expiryConfirmed,
      claimNo: intent.claimNo ?? paymentRecordClaimNo(pending) }, accountKey);
  }
  if (businessDelivered || expiryConfirmed || status === 'REFUNDED') finishLinkedTradein(accountKey, pending);
  if (businessDelivered && pending.kind === 'TRIAL_CONVERT') {
    const claimNo = intent.claimNo ?? paymentRecordClaimNo(pending);
    if (claimNo) useTrialCheckout().settleExternal(claimNo, parseTrialConvertReceipt(intent.receipt), pending.commandKey);
  }
  if (pending.kind === 'ORDER_PAY') return JSON.parse(pending.fingerprint)[1].orderNo;
}

type CheckoutCapacityPaymentRead = PaymentCommandReceipt | { status: 'AWAITING_PAYMENT'; intentNo: string; cutoff: number | null };
let checkoutIntentRead: { accountKey: string; commandKey: string; result: ReturnType<typeof readIntent> } | null = null;

/** Project a checkout-owned external read into the same records used by the floating bar.
 *  Undefined leaves the command lookup to checkout. Null means the known intent was released. */
export async function readCheckoutCapacityPayment(accountKey: string, kind: 'CAPACITY_KEEP' | 'CAPACITY_REPLACE',
  commandKey: string, current: () => boolean,
  { recoverDenied = false, onReadDenied }: { recoverDenied?: boolean; onReadDenied?: PurchasePaymentAccess['onReadDenied'] } = {},
): Promise<CheckoutCapacityPaymentRead | null | undefined> {
  const pending = rows(accountKey).records[commandKey];
  if (pending?.kind !== kind) return;
  const binding = useApp().accountBindingEpoch;
  const readCurrent = () => current() && accountKey === account() && binding === useApp().accountBindingEpoch;
  if (!readCurrent()) return;
  const scope = originalScope(pending);
  const denied = deniedSource(scope);
  const snapshot = denied && pending.intentNo ? denied.path === intentPath(pending.intentNo, true) : undefined;
  const read = { accountKey, commandKey, result: readIntent(pending, readCurrent, snapshot, recoverDenied) };
  checkoutIntentRead = read;
  let intent: Awaited<typeof read.result>;
  try {
    intent = await read.result;
  } catch (cause) {
    const failure = deniedSource(scope);
    if (readCurrent() && failure)
      onReadDenied?.({ cause: failure.cause, source: failure.path, accountKey, kind, commandKey, intentNo: pending.intentNo });
    throw cause;
  } finally {
    if (checkoutIntentRead === read) checkoutIntentRead = null;
  }
  if (!readCurrent() || deniedSource(scope)) return;
  if (intent?.status === 'processing') return { status: 'PROCESSING', canResumeSameKey: false };
  projectPassivePayment(accountKey, pending, intent);
  if (intent && !isVisiblePayment(intent)) return;
  if (!intent) return pending.intentNo ? null : undefined;
  if (intent.status === 'EXPIRED') return { status: 'REJECTED', canResumeSameKey: false, message: 'PURCHASE_PAYMENT_EXPIRED' };
  if (intent.status === 'DELIVERED' || intent.fulfilmentStatus === 'DELIVERED') {
    return { status: 'SUCCEEDED', canResumeSameKey: false, receipt: intent.receipt };
  }
  // A manual refund ended it; user reads still say MANUAL_REVIEW, the command query says REJECTED for the same key.
  if (intent.refundStatus === 'REFUNDED') return { status: 'REJECTED', canResumeSameKey: false, message: 'PURCHASE_PAYMENT_REFUNDED' };
  const timing = purchasePaymentTiming(intent, Date.now());
  if (timing.canPay) return { status: 'AWAITING_PAYMENT', intentNo: intent.intentNo, cutoff: timing.cutoff };
  return { status: 'PROCESSING', canResumeSameKey: false };
}
function settled(intent: PurchasePaymentIntent | null) {
  return !!intent && ['EXPIRED', 'MANUAL_REVIEW', 'DELIVERED'].includes(intent.status);
}
function paymentReadFinished() {
  const intent = state.intent;
  return state.concluded || isUnpaidPaymentTerminal(intent, hasLegacyTrialExpiry(state.pending)) || intent?.status === 'DELIVERED'
    || intent?.fulfilmentStatus === 'DELIVERED' || intent?.refundStatus === 'REFUNDED';
}
/** The outcome shown on the payment page; a failed bank attempt reports EXPIRED with its own reason. */
export function purchaseConclusion(intent: PurchasePaymentIntent | null): PurchaseNotice {
  if (intent && isUnpaidPaymentTerminal(intent, hasLegacyTrialExpiry(state.pending))) return intent.reason === 'PAYMENT_FAILED' ? 'bankFailed' : 'timeout';
  // A manual refund still reaches user clients as MANUAL_REVIEW; refundStatus says it has ended (BUG-690).
  if (intent?.status === 'MANUAL_REVIEW' && intent.refundStatus === 'REFUNDED') return 'refunded';
  if (intent?.trialPurchaseOutcome === 'LATE_PAYMENT_REVIEW') return 'late';
  if (isTrialPaymentReviewPending(intent)) return '';
  if (intent?.status === 'MANUAL_REVIEW') return intent.reason === 'PAYMENT_LATE_REVIEW' ? 'late' : REVIEW_REASONS.includes(intent.reason ?? '') ? 'review' : 'delivery';
  return '';
}
function accept(intent: PurchasePaymentIntent, pending: PendingExternal) {
  if (!isVisiblePayment(intent)) {
    hideOriginalPayment(state.accountKey, pending, intent);
    finish(null);
    return;
  }
  matches(intent, pending);
  // Legacy recovery rows have only the quote identity; bind their first validated original intent for subsequent reads.
  const legacyTrialExpiry = intent.claimNo === undefined && hasLegacyTrialExpiry(pending);
  const known = { ...pending, paymentMethod: intent.paymentMethod, network: intent.network,
    orderDeadlineAt: pending.kind === 'ORDER_PAY' || pending.kind === 'TRIAL_CONVERT' ? Date.parse(intent.deadlineAt ?? intent.expiresAt) : undefined,
    trialPurchaseOutcome: intent.trialPurchaseOutcome, legacyTrialExpiry, expiryConfirmed: !!isUnpaidPaymentTerminal(intent, legacyTrialExpiry),
    claimNo: intent.claimNo ?? paymentRecordClaimNo(pending),
    intentNo: intent.intentNo, lastStatus: intent.refundStatus === 'REFUNDED' ? 'REFUNDED' : intent.status, businessDelivered: intent.status === 'DELIVERED' || intent.fulfilmentStatus === 'DELIVERED' };
  if (isOrderPaymentDiscoveryOnly(pending)) known.resumedOnThisDevice = true;
  delete known.quotaRefusal;
  delete known.useOrderTopup;
  delete known.trialCreateRefusal;
  if (known.businessDelivered) {
    const payload = JSON.parse(known.fingerprint)[1] as Record<string, unknown>;
    validatePurchasePaymentReceipt(known.kind, payload, intent.receipt, intent);
  }
  if (known.expiryConfirmed) saveExpiry(state.accountKey, known.commandKey, known.kind, known);
  else {
    try {
      if (known.businessDelivered || known.lastStatus === 'REFUNDED' || known.trialPurchaseOutcome)
        closeTrialPaymentCaller(known, state.accountKey);
      save(known);
    }
    catch (error) {
      if (!settled(intent)) throw error;
      if (pending.lastStatus !== known.lastStatus || (pending.businessDelivered ?? false) !== known.businessDelivered) {
        toast.error(known.businessDelivered ? getT().errors.billMissingTitle : getT().errors.txNotSavedTitle);
      }
    }
  }
  if (known.businessDelivered || known.expiryConfirmed || known.lastStatus === 'REFUNDED') finishLinkedTradein(state.accountKey, known);
  const previousConclusion = purchaseConclusion(state.intent);
  state.pending = known; state.intent = intent; state.method = intent.paymentMethod;
  if (intent.deadlineAt) state.deadlineAt = Date.parse(intent.deadlineAt);
  if (known.businessDelivered) {
    if (known.kind === 'TRIAL_CONVERT' && known.claimNo)
      useTrialCheckout().settleExternal(known.claimNo, parseTrialConvertReceipt(intent.receipt), known.commandKey);
    finish({ method: 'EXTERNAL', receipt: intent.receipt, commandKey: known.commandKey, accountKey: state.accountKey });
    return;
  }
  if (!purchasePaymentTiming(intent, Date.now(), state.deadlineAt).canPay) state.cashier = false;
  else if (openCashierOnReady && intent.paymentUrl && canOperate('intent')) { openCashierOnReady = false; state.cashier = true; }
  const conclusion = purchaseConclusion(intent);
  if (isTrialPaymentReviewPending(intent) && ['review', 'late', 'delivery'].includes(state.notice)) state.notice = '';
  if (!conclusion || conclusion === previousConclusion) return;
  if (conclusion === 'refunded') {
    const orderNo = known.kind === 'ORDER_PAY' ? purchaseRecordPayload(known).orderNo : undefined;
    // A refund without an order has nothing to choose: the page itself states it and its close leaves (03 §3.5.1).
    if (typeof orderNo !== 'string') {
      if (['review', 'late', 'delivery', 'leave'].includes(state.notice)) state.notice = '';
      return;
    }
    // The refund closes the order on the server; refresh it so an order page under this layer stops showing it unpaid.
    const accountKey = state.accountKey, binding = useApp().accountBindingEpoch;
    void useOrders().reconcileRemoteOrder(orderNo, () => account() === accountKey
      && useApp().accountBindingEpoch === binding).catch(() => undefined);
  }
  state.notice = conclusion;
}
/** The server holds no payment for this command: release it and its fences. Only the user may start another one, from the order. */
function releaseMissingPayment(pending: PendingExternal, accountKey: string, orderNo: string) {
  if (pending.intentNo) {
    // Keep the original payment available for the next read until its local cleanup succeeds.
    releaseAccountCommandKey(KEYS, accountKey, pending.fingerprint, pending.commandKey, true);
    releasePurchaseCallerRecord(accountKey, pending.kind, pending.commandKey, true);
    if (pending.kind === 'ORDER_PAY' && orderNo) clearOrderAction(accountKey, orderNo, pending.commandKey, true);
    removePendingPayment(pending, accountKey);
    state.revision++;
  } else {
    release(pending, accountKey, orderNo);
    releasePurchaseCallerRecord(accountKey, pending.kind, pending.commandKey);
  }
  releaseListeners.forEach(listener => listener(accountKey, pending.commandKey));
}
function gone(pending: PendingExternal, accountKey: string) {
  try {
    releaseMissingPayment(pending, accountKey, state.orderNo);
  } catch {
    // Local cleanup can fail after the server has already answered definitively.
  }
  Object.assign(state, { pending: null, intent: null, quote: null });
  conclude('gone');
}
function releaseUncreatedPayment(pending: PendingExternal, accountKey: string) {
  releasePurchaseCallerRecord(accountKey, pending.kind, pending.commandKey);
  releaseListeners.forEach(listener => listener(accountKey, pending.commandKey));
  release(pending, accountKey, state.orderNo);
  Object.assign(state, { pending: null, quote: null, intent: null });
}

function finishOrderTrialRefusal() {
  const owner = context;
  finish(null);
  if (owner?.onTrialConversionRequired) owner.onTrialConversionRequired();
  else if (foregroundReadAllowed()) void useFreeTrial().refreshRemote(true);
}

function rememberTrialCreateRefusal(pending: PendingExternal, refusal: TrialExternalRefusal) {
  const readOnly = { ...pending, lookupOnly: true, trialCreateRefusal: refusal };
  state.pending = readOnly;
  try { save(readOnly); } catch { /* Keep the rejected quote read-only for this session. */ }
}

function projectTrialRefusal(refusal: TrialExternalRefusal, pending: PendingExternal, accountKey: string) {
  const claimNo = paymentRecordClaimNo(pending);
  const payload = purchaseRecordPayload(pending);
  if (!claimNo || typeof payload.productNo !== 'string' || typeof payload.expectedAmountUsdt !== 'number') return;
  if ((refusal.action === 'original' && refusal.originalPurchase.claimNo !== claimNo)
      || (refusal.action === 'review' && (refusal.claimNo && refusal.claimNo !== claimNo || refusal.productNo && refusal.productNo !== payload.productNo))) return;
  releasePurchaseCallerRecord(accountKey, pending.kind, pending.commandKey);
  release(pending, accountKey, '');
  const checkout = useTrialCheckout();
  if (refusal.action === 'original') checkout.adoptOriginal(refusal.originalPurchase);
  else checkout.rememberExternalRefusal(claimNo, payload.productNo, pending.commandKey, payload.expectedAmountUsdt, {
    status: 'refused', reasonCode: refusal.action === 'wallet' ? 'ZERO_PAYMENT_REQUIRES_WALLET' : refusal.reasonCode,
    ...(refusal.action === 'review' && refusal.quote ? { quote: refusal.quote } : {}),
  });
}
function finishTrialRefusal(refusal: TrialExternalRefusal, pending?: PendingExternal) {
  const owner = context;
  const payload = pending ? purchaseRecordPayload(pending) : owner?.payload;
  const claimNo = pending ? paymentRecordClaimNo(pending) : owner?.claimNo;
  if (refusal.action === 'review' && (refusal.claimNo && refusal.claimNo !== claimNo || refusal.productNo && refusal.productNo !== payload?.productNo)
      || refusal.action === 'original' && refusal.originalPurchase.claimNo !== claimNo) throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
  if (pending) releaseUncreatedPayment(pending, state.accountKey);
  finish(null);
  if (refusal.action !== 'original' && pending && claimNo && payload
      && typeof payload.productNo === 'string' && typeof payload.expectedAmountUsdt === 'number') {
    const reason = refusal.action === 'wallet' ? 'ZERO_PAYMENT_REQUIRES_WALLET' : refusal.reasonCode;
    useTrialCheckout().rememberExternalRefusal(claimNo, payload.productNo, pending.commandKey, payload.expectedAmountUsdt,
      { status: 'refused', reasonCode: reason, ...(refusal.action === 'review' && refusal.quote ? { quote: refusal.quote } : {}) });
  } else if (owner?.onTrialRefusal && owner.scopeCurrent?.() !== false) {
    owner.onTrialRefusal(refusal);
  } else if (refusal.action === 'original') {
    useTrialCheckout().adoptOriginal(refusal.originalPurchase);
    if (!owner) void navTo(originalTrialCheckoutHref(refusal.originalPurchase));
  }
}
/** The payment ended with an answer: nothing of it stays behind the notice and no further read or write runs. */
function conclude(notice: PurchaseNotice) { stopTimers(); Object.assign(state, { notice, retryNotice: '', concluded: true, cashier: false }); }
function stopTimers() {
  clearTimeout(quoteTimer); clearTimeout(pollTimer); clearTimeout(policyTimer);
  quoteTimer = pollTimer = policyTimer = undefined;
}
function finish(result: PurchaseChoice | null, readDenied = false) {
  const expired = !readDenied && isUnpaidPaymentTerminal(state.intent, hasLegacyTrialExpiry(state.pending));
  requestVersion++; policyVersion++; stopTimers(); openCashierOnReady = false;
  activeTrialRefreshPending = false;
  topupPolicyRefreshPending = false;
  trialDueCheckPending = false;
  policyRead = null; resumeAccess = undefined; activeReadScope = ''; topupNetwork = undefined; readTopupIntent = undefined;
  reviewedQuote = confirmedQuote = null;
  Object.assign(state, { open: false, loading: false, retrying: false, reading: false, confirming: false, busy: false, cashier: false, notice: '', concluded: false,
    originalRecovery: null, canResubmit: false });
  const choice = activeChoice; activeChoice = null; context = null; choice?.resolve(result);
  if (expired) choice?.onExpired?.();
}
function waitForChoice(onExpired?: () => void, onTerminalDismiss?: () => void): Promise<PurchaseChoice | null> {
  let resolve!: (result: PurchaseChoice | null) => void;
  const promise = new Promise<PurchaseChoice | null>(done => { resolve = done; });
  activeChoice = { promise, resolve, onExpired, onTerminalDismiss };
  return promise;
}

function dismissRoutedTerminalTrialPayment(): boolean {
  const dismiss = activeChoice?.onTerminalDismiss;
  if (!dismiss) return false;
  finish(null);
  dismiss();
  return true;
}

/** Replace the expired page's unsubmitted choice, or let its original intent finish in the existing layer. */
export function prepareTradeinPaymentRecovery(accountKey: string, commandKey: string, unsubmitted: boolean): Promise<PurchaseChoice | null> | null {
  if (account() !== accountKey) return null;
  if (state.open && state.accountKey === accountKey) {
    if (state.pending?.kind === 'TRADE_IN' && state.pending.commandKey === commandKey) {
      const choice = activeChoice;
      if (!choice) return null;
      return choice.promise.then(result => {
        // The waiting checkout must keep its original record and stop this resume attempt on a refused read.
        if (choice.denial) throw choice.denial;
        return result;
      });
    }
    if (unsubmitted && !state.pending && context?.tradeinKey === commandKey && !context.current()) finish(null);
  }
  const pending = rows(accountKey).records[commandKey];
  const denied = pending?.kind === 'TRADE_IN' && deniedSource(originalScope(pending));
  return denied ? Promise.reject(denied.cause) : null;
}

export function hasTradeinPurchaseIntent(accountKey: string, commandKey: string): boolean {
  return rows(accountKey).records[commandKey]?.kind === 'TRADE_IN';
}

/** A refusal awaiting readback retains its original key outside the payment-in-progress lists. */
export function refusedPurchasePayment(accountKey: string, commandKey: string): PendingExternal | null {
  state.revision;
  try {
    const pending = rows(accountKey).records[commandKey];
    return pending?.quotaRefusal && isVisiblePayment(pending) ? pending : null;
  } catch { return null; }
}

// A checkout owner may defer navigation until its payment operation releases
// the page leave guard. Cold resumes use ordinary navigation directly.
/** A purchase page whose payment ends on its order is finished: the order page takes its place, so back skips it.
 *  When that order's page is right below (a purchase continued from it), going back to it avoids a second copy. */
const orderMethodReturns = new WeakMap<object, { accountKey: string; epoch: number }>();
export function takeOrderMethodReturn(): boolean {
  const pages = getCurrentPages();
  const page = pages[pages.length - 1];
  if (!page) return false;
  const scope = orderMethodReturns.get(page);
  orderMethodReturns.delete(page);
  const app = useApp();
  return !!scope && scope.accountKey === app.accountKey && scope.epoch === app.accountBindingEpoch;
}
export function replaceWithOrder(href: string, reopenPayment = false): Promise<boolean> {
  const pages = getCurrentPages(), below = pages[pages.length - 2] as { route?: string } | undefined, id = /[?&]id=([^&]+)/.exec(href)?.[1];
  const target = reopenPayment ? `${href}&pay=1` : href;
  if (below?.route === 'pages/store/order-detail' && id && pageQuery(below)?.id === decodeURIComponent(id)) {
    if (reopenPayment) orderMethodReturns.set(below, useApp().captureRemoteAccountRequest());
    navBack(target);
    return Promise.resolve(true);
  }
  return navReplace(target);
}
// A purchase page whose payment ends on its order is finished: replace sends the order page in its place, so back skips it.
function closeAndNavigate(href: string, replace = false) {
  const owner = context, navigate = owner?.navigate;
  finish(null);
  if (navigate) navigate(href, replace && !!owner); else if (replace && owner) void replaceWithOrder(href); else void navTo(href);
}
async function openConditions() {
  const { accountKey, orderNo, notice } = state;
  const version = requestVersion;
  if (!owns(version, accountKey)) return;
  let productNo = state.productNo;
  try {
    if (orderNo) {
      const orders = useOrders();
      const order = orders.getById(orderNo) ?? await orders.ensureRemoteOrder(orderNo);
      if (!owns(version, accountKey)) return;
      const items = order?.lineItems;
      if (order && (items?.length ?? 1) === 1) {
        productNo = items?.[0]?.sku ?? order.productId;
      } else if (!productNo && notice !== 'rejectConditionsUnmet' && items && items.length > 1) {
        for (const { sku } of items) {
          if (!owns(version, accountKey)) return;
          const eligibility = await purchaseEligibilityApi.get(sku);
          if (!owns(version, accountKey)) return;
          if (eligibility.policies.some(policy => policy.policy === 'E1' && !policy.eligible)) {
            productNo = sku;
            break;
          }
        }
      }
    }
  } catch {
    // The order detail can retry its own product read.
  }
  if (!owns(version, accountKey)) return;
  if (notice === 'rejectConditionsUnmet') {
    closeAndNavigate(productNo ? `/pages/team/quota?product=${encodeURIComponent(productNo)}` : '/pages/team/quota');
  } else if (orderNo && !productNo) {
    if (onOrderPage(orderNo)) finish(null);
    else closeAndNavigate(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`);
  } else if (productNo) {
    closeAndNavigate(`/pages/store/detail?id=${encodeURIComponent(productNo)}`);
  } else finish(null);
}
/** Reads pause in the background. Manual review uses a fixed interval, including after failures. */
function schedule(version: number, accountKey: string, failed: boolean) {
  const inReview = state.intent?.status === 'MANUAL_REVIEW';
  pollFailures = failed && !inReview ? pollFailures + 1 : 0;
  clearTimeout(pollTimer); pollTimer = undefined;
  if (paused || !foregroundReadAllowed() || !owns(version, accountKey)
      || sourceAccess('intent').status === 'denied' || sourceAccess('intent').status === 'changed'
      || !(state.pending || state.originalRecovery) || paymentReadFinished()) return;
  const access = sourceAccess('intent');
  const wait = access.status === 'limited' ? access.retryNotBefore - Date.now() : 0;
  pollTimer = setTimeout(() => { if (owns(version, accountKey)) void query(); },
    Math.max(wait, inReview ? REVIEW_POLL_MS : failed ? POLL_BACKOFF[Math.min(pollFailures - 1, POLL_BACKOFF.length - 1)]! : POLL_MS));
}
let feePolicy: Awaited<ReturnType<typeof api.policy>> | null = null;
const refusedMethods = new Set<ExternalPaymentMethod>();

function channelAccess(method: ExternalPaymentMethod): PaymentAccess {
  const feeFailure = readFailures.get(CHANNEL_POLICY)?.access;
  if (feeFailure) return feeFailure;
  if (state.policy === null || method === 'HDPAY_BANK' && state.bankPolicyNeedsRefresh) return { status: 'pending' };
  if (!methodOffered(method)) return { status: 'changed' };
  if (method === 'HDPAY_BANK') return paymentAccessReady;
  const access = depositPolicy().access;
  if (access.status !== 'ready') return access;
  return available(method) ? paymentAccessReady : { status: 'transient' };
}
function loadPolicy(force = false, recoverDenied = false): Promise<void> {
  if (state.walletOnly || paused || !foregroundReadAllowed() || !protectedReadReady(state.accountKey)) return Promise.resolve();
  if (policyRead) return policyRead;
  const request = readPolicy(force, recoverDenied).finally(() => { if (policyRead === request) policyRead = null; });
  policyRead = request;
  return request;
}
async function readPolicy(force: boolean, recoverDenied: boolean) {
  const version = policyVersion, accountKey = state.accountKey, binding = accountBindingEpoch;
  const current = () => state.open && state.accountKey === accountKey && account() === accountKey
    && useApp().accountBindingEpoch === binding && version === policyVersion;
  function shouldRead(path: string, confirmed: boolean) {
    const access = readFailures.get(path)?.access;
    return Date.now() >= cooldown(path) && (access?.status !== 'denied' || recoverDenied) && (force || !confirmed || !!access);
  }
  const reads: Promise<void>[] = [];
  const readNetworks = () => readDepositPolicy(recoverDenied).then(() => { if (current()) projectPolicy(); });
  const readingNetworks = force || depositPolicy().access.status === 'pending' || recoverDenied;
  const firstPolicy = !feePolicy;
  const refreshingBank = state.bankPolicyNeedsRefresh;
  if (shouldRead(CHANNEL_POLICY, !firstPolicy && !refreshingBank)) reads.push(api.policy().then(value => {
    if (!current()) return;
    readFailures.delete(CHANNEL_POLICY); feePolicy = value; projectPolicy();
    if (refreshingBank) state.bankPolicyNeedsRefresh = false;
    if (firstPolicy && !readingNetworks && state.kind === 'TRIAL_CONVERT' && purchaseTopupRouted() && trialHasTopupReturn())
      return readNetworks();
  }).catch(cause => {
    if (current()) rememberReadFailure(CHANNEL_POLICY, CHANNEL_POLICY, cause);
  }));
  if (readingNetworks) reads.push(readNetworks());
  await Promise.all(reads);
  if (!current()) return;
  const failed = [CHANNEL_POLICY].filter(path => {
    const access = readFailures.get(path)?.access;
    return access && access.status !== 'denied';
  });
  clearTimeout(policyTimer); policyTimer = undefined;
  if (!failed.length) { policyFailures = 0; return; }
  if (paused || !foregroundReadAllowed()) return;
  const delay = READ_RECOVERY_DELAYS_MS[policyFailures] ?? 30_000;
  if (reads.length) policyFailures++;
  policyTimer = setTimeout(() => { if (current()) void loadPolicy(); },
    Math.max(delay, Math.min(...failed.map(cooldown)) - Date.now()));
}
function projectPolicy() {
  if (!feePolicy) return;
  const policy = { ...feePolicy.channels };
  for (const method of refusedMethods) policy[method] = false;
  state.policy = policy;
  state.orderPayUsdtRoute = feePolicy.orderPayUsdtRoute;
  state.purchaseUsdtRoutes = feePolicy.purchaseUsdtRoutes;
  if ((purchaseTopupRouted() || depositPolicy().access.status === 'denied')
      && !state.pending && !state.originalRecovery && !state.concluded && state.step === 'network'
      && (state.quote || state.loading || state.retrying)) {
    requestVersion++; clearTimeout(quoteTimer); quoteTimer = undefined;
    reviewedQuote = confirmedQuote = null;
    Object.assign(state, { quote: null, quoteAccess: { status: 'pending' }, loading: false, confirming: false, retrying: false, canResubmit: false,
      notice: state.notice === 'reminder' || state.notice === 'timeShort' ? '' : state.notice });
  }
  reconcileChannel();
}
const orderTopupMethods = ['CREGIS_USDT_BSC', 'CREGIS_USDT_ERC20'] as const;
const orderTopupMethod = (method: PurchaseMethod) => orderTopupMethods.some(network => network === method);
const isPurchaseTopupKind = (kind: PurchaseKind): kind is PurchaseTopupKind => purchaseTopupKinds.includes(kind as PurchaseTopupKind);
/** B157: the server sends this purchase's USDT through a wallet top-up, read for this kind alone. */
function purchaseTopupRouted(kind = state.kind) {
  return isPurchaseTopupKind(kind) && state.purchaseUsdtRoutes[kind] === 'WALLET_TOPUP';
}
/** The USDT network step is a top-up step (no quote, fees or intent): ordinary orders (B84) and routed purchases (B157). */
const usdtTopupStep = (kind = state.kind) => kind === 'ORDER_PAY' || purchaseTopupRouted(kind);
function trialHasTopupReturn() {
  return !!context?.topupHref && (context.trialOriginalProduct ?? !context.paymentMethods);
}
function paymentNetworkState(method: ExternalPaymentMethod) {
  const network = method === 'CREGIS_USDT_BSC' ? 'BEP20' : method === 'CREGIS_USDT_ERC20' ? 'ERC20' : null;
  return depositNetworkState(depositPolicy(), network);
}
/** Keep unresolved channels visible while policy recovery runs. Only available methods can start a new operation. */
function methodOffered(method: PurchaseMethod) {
  if (method === 'WALLET') return !context?.paymentMethods || state.walletOnly || context.paymentMethods.includes(method);
  if (state.walletOnly || !canSelectNewUsdtNetwork(method)) return false;
  const policy = state.policy;
  if (method !== 'HDPAY_BANK') {
    if (paymentNetworkState(method) === 'UNAVAILABLE' || refusedMethods.has(method)) return false;
    if (state.kind === 'ORDER_PAY') return !!state.orderNo && (policy === null || state.orderPayUsdtRoute === 'WALLET_TOPUP');
    if (purchaseTopupRouted()) return state.kind !== 'TRIAL_CONVERT' || trialHasTopupReturn();
    if (policy === null && state.kind === 'TRIAL_CONVERT' && trialHasTopupReturn()) return true;
  }
  if (context?.paymentMethods && !context.paymentMethods.includes(method)) return false;
  return policy === null || policy[method] === true;
}
function available(method: PurchaseMethod) {
  if (!methodOffered(method)) return false;
  if (method === 'WALLET') return true;
  if (state.policy === null) return false;
  return method === 'HDPAY_BANK' ? !state.bankPolicyNeedsRefresh : paymentNetworkState(method) === 'AVAILABLE';
}
function usdtOffered() {
  return state.open && orderTopupMethods.some(methodOffered);
}
function goOrderTopup(method = state.method) {
  if (paused || !foregroundReadAllowed() || state.kind !== 'ORDER_PAY' || frozenOrderPayment(state.kind, state.accountKey)
    || !orderTopupMethod(method) || !available(method) || !canOperate('topup', method) || !state.orderNo) return false;
  closeAndNavigate(orderTopupHref(state.orderNo, method === 'CREGIS_USDT_ERC20' ? 'ERC20' : 'BEP20', state.summary));
  return true;
}
/** What the routed top-up step shows and tops up against: a trial's latest due when its checkout has read one, otherwise
 *  the amount the sheet opened with (trade-in and keep quotes are frozen and rechecked by the server at payment). */
function topupAmount(): string | number {
  const latest = state.kind === 'TRIAL_CONVERT' ? context?.currentAmount?.() : undefined;
  return latest !== undefined && Number.isFinite(latest) && latest >= 0 ? latest : state.amount;
}
/** A routed trial reads its due again through the checkout's own check; false when the sheet must not go on. */
async function refreshTrialDue(expected: PurchasePaymentContext, method: PurchaseMethod, version: number, accountKey: string) {
  if (expected.kind !== 'TRIAL_CONVERT' || !expected.checkCurrent) return true;
  trialDueCheckPending = true;
  state.loading = true;
  let check: PurchaseContextCheck;
  try { check = await expected.checkCurrent(method); }
  catch (cause) {
    if (owns(version, accountKey)) {
      state.loading = false;
      if (paused || !foregroundReadAllowed()) return false;
      trialDueCheckPending = false;
      state.quoteAccess = paymentReadFailure(cause, QUOTES, 'POST');
      if (state.quoteAccess.status === 'denied') enforceDenial(state.quoteAccess.cause);
    }
    return false;
  }
  if (!owns(version, accountKey)) return false;
  state.loading = false;
  if (paused || !foregroundReadAllowed()) return false;
  trialDueCheckPending = false;
  if (check === 'changed') { state.notice = 'changed'; return false; }
  if (!acceptQuoteContext(check, expected)) return false;
  return canOperate('topup', method);
}
/** Both fleet reads and confirmed commerce receipts update the same balance, not the payment permit. */
export function purchaseWalletBalanceKnown(): boolean {
  const app = useApp();
  return Number.isFinite(app.user.usdtBalance) && (app.remoteFleetHasSnapshot || app.remoteWalletReceiptHasSnapshot);
}
/** The shortfall against the current wallet balance, as the wallet row's 去充值 shows it; null while the balance is unread. */
function walletShortfall(): number | null {
  const app = useApp(), amount = Number(topupAmount());
  if (!purchaseWalletBalanceKnown()) return null;
  return amount > 0 ? Math.max(0, amount - app.user.usdtBalance) : 0;
}
/** 为本次购买充值: the top-up home with the purchase context. A network fixed by the payment sheet goes with a one-time entry
 *  token; the home then forwards once to that network's address page or network page (wallet-topup forwardEntry). */
function purchaseTopupHref(shortfall: number | null, network?: OrderTopupNetwork): string | undefined {
  let href: string | undefined;
  // A trial tops up only through its own return record; a resumed trial with no checkout has none to go back to.
  if (state.kind === 'TRIAL_CONVERT' && (context?.topupHref || network)) {
    href = context?.topupHref?.(shortfall !== null && shortfall > 0 ? shortfall : null);
  } else {
    const { orderNo, amount, deadlineAt, summary } = state;
    // An unread balance carries the whole amount; the banner reads the balance again on the top-up pages.
    href = `/pages/me/wallet-topup?amount=${Number(amount)}&shortfall=${(shortfall ?? Number(amount)).toFixed(6)}&name=${encodeURIComponent(summary)}`
      + (orderNo ? `&orderNo=${encodeURIComponent(orderNo)}` : '')
      + (deadlineAt ? `&deadline=${deadlineAt}` : '');
  }
  return href && network ? `${href}&network=${network}&entry=${holdTopupEntry()}` : href;
}
async function goPurchaseTopup(method = state.method) {
  // While an existing payment is being checked nothing new starts (PRD 核对中不显示付款按钮).
  if (paused || !foregroundReadAllowed() || !purchaseTopupRouted() || !orderTopupMethod(method)
    || !available(method) || !canOperate('topup', method) || state.originalRecovery || state.loading) return false;
  const expected = context, version = requestVersion, accountKey = state.accountKey;
  if (expected && !await refreshTrialDue(expected, method, version, accountKey)) return true;
  if (!owns(version, accountKey) || paused || !foregroundReadAllowed() || !canOperate('topup', method)) return true;
  const shortfall = walletShortfall();
  // The balance read already covers this purchase: pay from it here instead of topping up.
  if (shortfall !== null && shortfall <= 0) {
    if (!context) return false;
    choose('WALLET');
    return true;
  }
  const href = purchaseTopupHref(shortfall, method === 'CREGIS_USDT_ERC20' ? 'ERC20' : 'BEP20');
  if (!href) return false;
  closeAndNavigate(href);
  return true;
}
const goTopup = (method = state.method) => state.kind === 'ORDER_PAY' ? goOrderTopup(method) : goPurchaseTopup(method);
/** The server answered that this USDT goes through a top-up: read the policy again, then top up, or fall back to the wallet. */
async function redirectUsdtTopup(method: PurchaseMethod, version: number, accountKey: string) {
  // The refused quote is this redirect's own request: the re-read must not cancel it as a stale quote (readPolicy).
  clearTimeout(quoteTimer); quoteTimer = undefined;
  reviewedQuote = confirmedQuote = null;
  Object.assign(state, { quote: null, quoteAccess: { status: 'pending' }, loading: false, retrying: false });
  if (state.notice === 'reminder' || state.notice === 'timeShort') state.notice = '';
  if (paused || !foregroundReadAllowed()) {
    topupPolicyRefreshPending = true;
    return;
  }
  await loadPolicy(true);
  if (!owns(version, accountKey)) return;
  if (paused || !foregroundReadAllowed()) {
    topupPolicyRefreshPending = true;
    return;
  }
  if (usdtTopupStep() && state.step === 'network' && !usdtDepositClosed(depositPolicy()) && !available(method)) return;
  if (!await goTopup(method) && owns(version, accountKey) && !paused && foregroundReadAllowed()) {
    if (context && canOperate('method', 'WALLET')) choose('WALLET');
    else if (!context) finish(null);
  }
}
/** The server's answer that this USDT goes through a top-up (B84 ordinary orders, B157 the three purchases). */
function usdtTopupRefusal(cause: ApiError, kind: PurchaseKind, method: PurchaseMethod | undefined) {
  if (!method || !orderTopupMethod(method)) return false;
  return kind === 'ORDER_PAY' ? isApiRefusal(cause, 409, 'ORDER_USDT_USE_TOPUP')
    : isPurchaseTopupKind(kind) && isApiRefusal(cause, 409, 'PURCHASE_USDT_USE_TOPUP');
}
const BANK_CONFIGURATION_REFUSALS = ['HDPAY_CONFIGURATION_INCOMPLETE', 'ALLPAY_CONFIGURATION_INCOMPLETE'] as const;

function bankConfigurationUnavailable(error: unknown) {
  return BANK_CONFIGURATION_REFUSALS.some(code => isApiRefusal(error, 503, code));
}

function trialBankRefused(refusal: TrialExternalRefusal) {
  return refusal.action === 'unavailable' && (refusal.reasonCode === 'PURCHASE_PAYMENT_FEES_NOT_CONFIGURED'
    || BANK_CONFIGURATION_REFUSALS.some(code => code === refusal.reasonCode));
}

function trialBankRefusedFor(pending: PendingExternal, refusal: TrialExternalRefusal) {
  return !pending.intentNo && (pending.paymentMethod === 'HDPAY_BANK' || !pending.paymentMethod && !pending.network)
    && trialBankRefused(refusal);
}

function bankCreateWasRefused(pending: PendingExternal) {
  return !pending.intentNo && (pending.bankChannelRefused
    || pending.trialCreateRefusal && trialBankRefusedFor(pending, pending.trialCreateRefusal));
}

function returnToMethods() {
  requestVersion++;
  clearTimeout(quoteTimer); quoteTimer = undefined;
  reviewedQuote = confirmedQuote = null;
  Object.assign(state, { step: 'methods', method: 'WALLET', quote: null, quoteAccess: { status: 'pending' },
    notice: '', retryNotice: '', loading: false, confirming: false, retrying: false, reading: false, canResubmit: false });
}

function finishBankCreateRefusal(pending: PendingExternal, accountKey: string) {
  const owner = context, productNo = state.productNo;
  const trialClaimNo = !owner && pending.kind === 'TRIAL_CONVERT' && productNo
    ? paymentRecordClaimNo(pending) ?? legacyTrialExternalClaimNo(accountKey, pending.commandKey, productNo)
    : undefined;
  releaseUncreatedPayment(pending, accountKey);
  if (!owner) {
    if (trialClaimNo) {
      closeAndNavigate(`/pages/store/checkout?${new URLSearchParams({ source: 'trial', product: productNo })}`);
    } else conclude('changed');
    return;
  }
  if (!owner.current()) { finish(null); return; }
  hideChannel('HDPAY_BANK');
  Object.assign(state, { cashier: false, deadlineAt: owner.deadlineAt ?? null });
  returnToMethods();
  void loadPolicy();
}

function usdtNetworkPaused(error: unknown, method: PurchaseMethod) {
  return (method === 'CREGIS_USDT_ERC20' || method === 'CREGIS_USDT_BSC' || method === 'CREGIS_USDT_TRC20')
    && (isApiRefusal(error, 409, 'CREGIS_DIRECT_PAYMENT_PAUSED') || isApiRefusal(error, 503, 'CREGIS_DIRECT_PAYMENT_UNAVAILABLE')
      || isApiRefusal(error, 503, 'CREGIS_DIRECT_PAYMENT_ASSET_UNAVAILABLE'));
}

function channelUnavailable(error: unknown, method: PurchaseMethod) {
  return isApiRefusal(error, 503, 'PURCHASE_PAYMENT_FEES_NOT_CONFIGURED')
    || method === 'HDPAY_BANK' && bankConfigurationUnavailable(error)
    || usdtNetworkPaused(error, method);
}
function hideChannel(method: ExternalPaymentMethod) {
  refusedMethods.add(method);
  state.policy = { ...state.policy, [method]: false };
  state.notice = ''; state.retryNotice = ''; reviewedQuote = confirmedQuote = null;
}
/** Before an intent exists, leave an unavailable channel and try another payment method. */
function reconcileChannel() {
  if (state.concluded || state.pending || state.originalRecovery || state.step === 'methods') return;
  if (usdtTopupStep() && state.step === 'network') {
    if (usdtDepositClosed(depositPolicy())) returnToMethods();
    return;
  }
  if (methodOffered(state.method)) return;
  state.notice = ''; reviewedQuote = confirmedQuote = null;
  if (state.method === 'HDPAY_BANK') { returnToMethods(); return; }
  const networks = !canSelectNewUsdtNetwork(state.method)
    ? (['CREGIS_USDT_BSC', 'CREGIS_USDT_ERC20'] as const)
    : (['CREGIS_USDT_ERC20', 'CREGIS_USDT_BSC'] as const);
  const other = networks.find(method => method !== state.method && canOperate('quote', method));
  if (other) void select(other);
  else if (!usdtOffered()) returnToMethods();
}
function scheduleQuote(method: ExternalPaymentMethod, version: number, accountKey: string, delay: number) {
  clearTimeout(quoteTimer); quoteTimer = undefined;
  if (paused || !foregroundReadAllowed() || !owns(version, accountKey)) return;
  const source = sourceAccess('quote', method);
  if (source.status === 'denied' || source.status === 'changed') return;
  const until = source.status === 'limited' ? source.retryNotBefore : 0;
  quoteTimer = setTimeout(() => {
    if (owns(version, accountKey) && !paused && foregroundReadAllowed()) void select(method, undefined, true);
  }, Math.max(delay, until - Date.now(), cooldown(QUOTES) - Date.now()));
}
function acceptQuoteContext(check: PurchaseContextCheck, expected: PurchasePaymentContext): boolean {
  if (check === 'changed') throw new Error('PURCHASE_CONTEXT_CHANGED');
  if (check === 'abandoned') { finish(null); return false; }
  if (check === 'wallet-required') {
    finish(null);
    expected.onTrialWalletRequired?.();
    return false;
  }
  return true;
}
function readExternalQuote(expected: PurchasePaymentContext, method: ExternalPaymentMethod) {
  return expected.kind === 'TRIAL_CONVERT' && expected.onTrialRefusal
    ? api.trialQuote(method, expected.payload) : api.quote(expected.kind, method, expected.payload);
}
/** Initial and permission-recovery quotes have the same server answers. Only the owner of an unsent choice may act on them. */
function quoteFailure(cause: ApiError, expected: PurchasePaymentContext, method: ExternalPaymentMethod): QuoteFailure {
  const sheet = (action: QuoteSheetAnswer['action']): QuoteSheetAnswer => ({ kind: 'sheet', method, action });
  if (cause.purchaseIntentNo && expected.kind !== 'ORDER_PAY') return { kind: 'original', intentNo: cause.purchaseIntentNo };
  if (usdtTopupRefusal(cause, expected.kind, method)) return sheet('topup');
  const notice = paymentRefusalNotice(cause, expected.kind);
  if (notice) return notice === 'rejectEligibilityUnavailable' ? { kind: 'unavailable', notice } : sheet(notice);
  if (expected.kind === 'TRADE_IN' && expected.onTradeinSourceConflict && isApiRefusal(cause, 409, 'TRADEIN_SOURCE_VERSION_CONFLICT'))
    return { kind: 'requote', message: cause.message };
  const replacement = expected.kind === 'TRADE_IN' || expected.kind === 'CAPACITY_REPLACE';
  const reason = replacement && tradeinPaymentRejection(cause, 'external');
  if (reason) return { kind: 'rejected', reason };
  if (channelUnavailable(cause, method)) return sheet('channel');
  if (isReadAuthorizationDenial(cause)) return { kind: 'denied', cause };
  const status = cause.kind === 'business' ? cause.code : cause.status;
  if (cause.kind === 'network' || status === 408 || status === 429 || (status ?? 0) >= 500) return { kind: 'unavailable' };
  return sheet(ORDER_REFUSALS[cause.message] ?? 'changed');
}
async function applyQuoteSheetAnswer({ action, method }: QuoteSheetAnswer, version: number, accountKey: string) {
  if (action === 'topup') return redirectUsdtTopup(method, version, accountKey);
  if (action === 'channel') {
    hideChannel(method);
    reconcileChannel();
    if (method === 'HDPAY_BANK' && state.kind === 'TRIAL_CONVERT') toast.warn(purchasePaymentCopy(useLocaleStore().code).bankUnavailableThisTime);
  } else if (action === 'changed') state.notice = action;
  else conclude(action);
}
async function select(method: PurchaseMethod, step?: PurchaseStep, refresh = false) {
  if (frozenOrderPayment(state.kind, state.accountKey) || state.busy || state.pending || state.originalRecovery || state.concluded || !context) return;
  if (state.walletOnly && method !== 'WALLET') return;
  if (method === 'WALLET' && !canOperate('method', method)) return;
  if (method !== 'WALLET') {
    if (paused || !foregroundReadAllowed() || !available(method)) return;
    if (!canOperate('quote', method) || Date.now() < cooldown(QUOTES)) {
      if (refresh) scheduleQuote(method, requestVersion, state.accountKey, READ_RECOVERY_DELAYS_MS[quoteFailures] ?? 30_000);
      return;
    }
  }
  if (state.deadlineAt !== null && state.deadlineAt <= Date.now()) { deadlinePassed(); return; }
  if (step) state.step = step;
  if (method !== state.method) {
    quoteFailures = 0; reviewedQuote = confirmedQuote = null; state.retryNotice = '';
    state.quote = null; state.quoteAccess = { status: 'pending' };
  }
  state.method = method; state.canResubmit = false;
  state.confirming = false;
  clearTimeout(quoteTimer);
  const version = ++requestVersion, accountKey = state.accountKey, expected = context;
  if (method === 'WALLET') { state.loading = false; state.retrying = false; return; }
  if (usdtTopupStep(expected.kind) && orderTopupMethod(method)) {
    state.loading = false;
    if (expected.kind !== 'ORDER_PAY') void refreshTrialDue(expected, method, version, accountKey);
    return;
  }
  state.loading = true;
  try {
    const before = expected.checkCurrent ? await expected.checkCurrent(method) : expected.current() ? 'current' : 'changed';
    if (!owns(version, accountKey) || paused || !canOperate('quote', method) || !acceptQuoteContext(before, expected)) return;
    const quote = await readExternalQuote(expected, method);
    if (!owns(version, accountKey)) return;
    if ('status' in quote) {
      if (method === 'HDPAY_BANK' && trialBankRefused(quote)) {
        hideChannel(method);
        returnToMethods();
        toast.warn(purchasePaymentCopy(useLocaleStore().code).bankUnavailableThisTime);
      } else finishTrialRefusal(quote);
      return;
    }
    const after = expected.checkCurrent ? await expected.checkCurrent(method) : expected.current() ? 'current' : 'changed';
    if (!owns(version, accountKey) || !canOperate('quote', method) || !acceptQuoteContext(after, expected)) return;
    if (!isVisiblePayment(quote)) { finish(null); return; }
    // A trial's offset grows with accrual under one quote version, so only its rise needs a new confirmation.
    const amountChanged = expected.kind === 'TRIAL_CONVERT' ? Number(quote.subtotalUsdt) > Number(expected.amount) : formatAmount(quote.subtotalUsdt) !== formatAmount(expected.amount);
    if (quote.kind !== expected.kind || quote.paymentMethod !== method || amountChanged) throw new Error('PURCHASE_CONTEXT_CHANGED');
    readFailures.delete(QUOTES);
    state.quote = quote; state.quoteAccess = paymentAccessReady;
    quoteFailures = 0; state.retryNotice = ''; state.retrying = false;
    const reviewed = confirmedQuote ?? reviewedQuote;
    if (reviewed && !samePaymentTerms(reviewed, quote)) {
      confirmedQuote = null; state.notice = 'quoteChanged'; reviewedQuote = quote;
    } else reviewedQuote = reviewed ?? quote;
    if (quote.deadlineAt) state.deadlineAt = Date.parse(quote.deadlineAt);
    // Swap in a fresh quote 30 s before this one lapses.
    // (setTimeout fires at once beyond 2^31-1 ms, so far-off expiries are capped.)
    scheduleQuote(method, version, accountKey, Math.min(2147483647, Math.max(1000, Date.parse(quote.expiresAt) - Date.now() - 30000)));
  } catch (error) {
    if (!owns(version, accountKey)) return;
    if (expected.scopeCurrent?.() === false) { finish(null); return; }
    const cause = asApiError(error);
    if (expected.kind === 'ORDER_PAY' && orderTrialConversionRequired(cause)) {
      finishOrderTrialRefusal();
      return;
    }
    if (expected.kind === 'TRIAL_CONVERT'
        && isApiRefusal(cause, 409, 'ZERO_PAYMENT_REQUIRES_WALLET', 'TRIAL_PAYMENT_AMOUNT_REQUIRES_WALLET')) {
      if (expected.onTrialRefusal) finishTrialRefusal({ status: 'refused', action: 'wallet' });
      else { finish(null); expected.onTrialWalletRequired?.(); }
      return;
    }
    const answer = quoteFailure(cause, expected, method);
    state.retryNotice = answer.kind === 'unavailable' ? answer.notice ?? '' : '';
    if (error instanceof Error && error.message === 'PURCHASE_CONTEXT_CHANGED') { state.notice = 'changed'; return; }
    if (answer.kind === 'sheet') return await applyQuoteSheetAnswer(answer, version, accountKey);
    if (answer.kind === 'original') {
      state.originalRecovery = { intentNo: answer.intentNo, kind: expected.kind, fingerprint: fingerprint(expected), summary: expected.summary };
      await query();
      return;
    }
    if (answer.kind === 'requote') {
      finish(null);
      expected.onTradeinSourceConflict?.();
      return;
    }
    if (answer.kind === 'rejected') {
      if (expected.tradeinKey) releasePurchaseCallerRecord(accountKey, expected.kind, expected.tradeinKey);
      expected.onReplacementRefused?.(answer.reason);
      conclude(answer.reason);
      return;
    }
    if (answer.kind === 'denied') {
      rememberReadFailure(QUOTES, fingerprint(expected), cause, 'POST');
      enforceDenial(cause, QUOTES);
      return;
    }
    state.quoteAccess = rememberReadFailure(QUOTES, fingerprint(expected), cause, 'POST');
    if (state.quoteAccess.status === 'denied') state.quoteAccess = { status: 'transient' };
    state.retrying = true;
    scheduleQuote(method, version, accountKey, READ_RECOVERY_DELAYS_MS[quoteFailures] ?? 30_000);
    quoteFailures++;
  } finally { if (owns(version, accountKey)) state.loading = false; }
}
/** An order past its deadline can no longer be paid; other purchases get a fresh quote and deadline from their own page. */
function deadlinePassed() { state.retryNotice = ''; if (state.kind === 'ORDER_PAY') conclude('orderExpired'); else state.notice = 'changed'; }
function choose(option: 'WALLET' | 'HDPAY_BANK' | 'USDT') {
  if (!state.open || state.originalRecovery) return;
  if (option === 'WALLET') { void select('WALLET', 'methods'); return; }
  if (option === 'HDPAY_BANK') { void select('HDPAY_BANK', 'bank'); return; }
  const methods = usdtTopupStep() ? ['CREGIS_USDT_BSC', 'CREGIS_USDT_ERC20'] as const : ['CREGIS_USDT_ERC20', 'CREGIS_USDT_BSC'] as const;
  const network = methods.find(method => canOperate('quote', method));
  if (network) void select(network, 'network');
}
function samePaymentTerms(left: PurchaseQuote, right: PurchaseQuote) {
  const amountAllowed = left.kind === 'TRIAL_CONVERT' ? Number(right.totalUsdt) <= Number(left.totalUsdt)
    : formatAmount(left.totalUsdt) === formatAmount(right.totalUsdt);
  return left.paymentMethod === right.paymentMethod && amountAllowed
    && left.feePolicyVersion === right.feePolicyVersion;
}
/** 前往付款: a short deadline warns first, then the pre-payment reminder; the intent is created only after the reminder. */
function proceed() {
  if (!state.open || !state.quote || confirmationBlocked()) return;
  confirmedQuote = state.quote;
  state.notice = state.deadlineAt !== null && state.deadlineAt - Date.now() < SHORT_DEADLINE_MS ? 'timeShort' : 'reminder';
}

function continueAfterTimeWarning() {
  if (state.notice === 'timeShort' && !confirmationBlocked()) state.notice = 'reminder';
}
function originalFromConflict(recovery: NonNullable<typeof state.originalRecovery>, intent: PurchasePaymentIntent, legacyTrialExpiry?: boolean): PendingExternal {
  const [, payload, claimNo] = JSON.parse(recovery.fingerprint) as [PurchaseKind, Record<string, unknown>, string?];
  if (intent.kind === 'TRIAL_CONVERT') payload.expectedAmountUsdt = intent.subtotalUsdt;
  else if (intent.businessAmountUsdt) payload.expectedPayableUsdt = intent.businessAmountUsdt;
  return { ...recovery, fingerprint: JSON.stringify(claimNo ? [recovery.kind, payload, claimNo] : [recovery.kind, payload]), claimNo,
    legacyTrialExpiry, commandKey: intent.commandKey, paymentQuoteId: intent.paymentQuoteId, lookupOnly: true,
    startedAt: intent.createdAt ? Date.parse(intent.createdAt) : undefined };
}
async function query(refreshTrialIntent = false) {
  const pending = state.pending;
  const recovery = state.originalRecovery;
  const topupIntent = state.orderTopupIntent;
  if (!state.open || paused || !foregroundReadAllowed() || !(pending || recovery) || state.busy || paymentReadFinished()) return;
  const access = sourceAccess('intent');
  if (access.status === 'denied' || access.status === 'changed') return;
  const ownerAccess = context?.canAccess?.('intent', state.method) ?? resumeAccess?.canAccess?.('intent', state.method);
  if (ownerAccess && ownerAccess.status !== 'ready') {
    schedule(requestVersion, state.accountKey, false);
    return;
  }
  if (state.reading) {
    if (refreshTrialIntent && pending?.kind === 'TRIAL_CONVERT' && pending.intentNo) activeTrialRefreshPending = true;
    return;
  }
  const version = requestVersion, accountKey = state.accountKey;
  const readCurrent = () => owns(version, accountKey) && !state.concluded
    && (context?.canAccess?.('intent', state.method) ?? resumeAccess?.canAccess?.('intent', state.method) ?? paymentAccessReady).status === 'ready';
  activeReadScope = topupIntent ? intentScope('ORDER_PAY', topupIntent.intentNo)
    : recovery ? intentScope(recovery.kind, recovery.intentNo) : pending ? originalScope(pending) : '';
  const snapshot = pending?.lookupOnly === true && !(refreshTrialIntent && pending.kind === 'TRIAL_CONVERT');
  const path = topupIntent ? intentPath(topupIntent.intentNo, true) : recovery ? intentPath(recovery.intentNo, true)
    : pending?.intentNo ? intentPath(pending.intentNo, snapshot) : pending ? findPath(pending.kind, pending.commandKey) : '';
  if (path && Date.now() < cooldown(path)) { schedule(version, accountKey, false); return; }
  let failed = false;
  state.reading = true;
  try {
    if (topupIntent && pending) {
      const intent = await readNumberedIntent('ORDER_PAY', topupIntent.intentNo, true, readCurrent, false, state.orderNo);
      if (!readCurrent()) return;
      if (!intent || intent.intentNo !== topupIntent.intentNo || intent.kind !== 'ORDER_PAY' || intent.paymentMethod !== topupIntent.paymentMethod) {
        throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
      }
      if (intent.status === 'DELIVERED' || intent.fulfilmentStatus === 'DELIVERED') {
        const orderNo = state.orderNo;
        finish(null);
        if (orderNo) void replaceWithOrder(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`);
        return;
      }
      state.intent = intent;
      state.pending = { ...pending, intentNo: intent.intentNo, paymentMethod: intent.paymentMethod, network: intent.network };
      if (intent.deadlineAt) state.deadlineAt = Date.parse(intent.deadlineAt);
      return;
    }
    if (recovery) {
      let intent = await readNumberedIntent(recovery.kind, recovery.intentNo, true, readCurrent);
      if (!readCurrent()) return;
      if (!intent) {
        // The 409 only names the intent. A locally known key is usable only for that same intent.
        const original = Object.values(rows(accountKey).records)
          .find(row => row.intentNo === recovery.intentNo && row.kind === recovery.kind);
        if (original) {
          const result = await readOriginal(findPath(original.kind, original.commandKey), activeReadScope,
            () => api.find(original.kind, original.commandKey), readCurrent);
          if (!readCurrent()) return;
          if (result?.status === 'processing') {
            state.canResubmit = false;
            return;
          }
          intent = result;
        }
      }
      if (!owns(version, accountKey) || state.concluded) return;
      if (intent && (intent.intentNo !== recovery.intentNo || intent.kind !== recovery.kind)) {
        throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
      }
      if (intent && !isVisiblePayment(intent)) {
        if (pending) hideOriginalPayment(accountKey, pending, intent);
        finish(null);
        return;
      }
      if (pending && pending.commandKey !== intent?.commandKey) releaseUncreatedPayment(pending, accountKey);
      state.retrying = false;
      if (intent) {
        const original = originalFromConflict(recovery, intent, context?.legacyTrialExpiry);
        if (context) {
          const caller = activeChoice;
          resumeAccess = context;
          context = null;
          state.coldResume = true;
          waitForResumedChoice();
          caller?.resolve(null);
        }
        openCashierOnReady = false;
        accept(intent, original);
      } else conclude('originalUnavailable');
      state.originalRecovery = null;
      return;
    }
    if (!pending) return;
    const checkoutRead = checkoutIntentRead;
    const trialLookup = pending.kind === 'TRIAL_CONVERT' && !pending.intentNo
      ? await findTrialIntent(pending, readCurrent) : undefined;
    const result = trialLookup ? trialLookup.result
      : await (checkoutRead?.accountKey === accountKey && checkoutRead.commandKey === pending.commandKey ? checkoutRead.result
        : readIntent(pending, readCurrent, snapshot));
    if (!readCurrent() || deniedSource(activeReadScope)) return;
    if (result?.status === 'processing') {
      state.canResubmit = false;
      return;
    }
    if (result?.status === 'refused') {
      if (trialBankRefusedFor(pending, result))
        finishBankCreateRefusal(pending, accountKey);
      else finishTrialRefusal(result, pending);
      return;
    }
    if (result) {
      state.canResubmit = false;
      accept(result, pending);
    }
    else if (bankCreateWasRefused(pending)) {
      finishBankCreateRefusal(pending, accountKey);
    }
    else if (pending.trialCreateRefusal) {
      const owner = context;
      if (pending.structuredTrialRefusals || !owner) finishTrialRefusal(pending.trialCreateRefusal, pending);
      else {
        releaseUncreatedPayment(pending, accountKey);
        if (!owner.current()) finish(null);
        else {
          Object.assign(state, { reading: false, cashier: false, deadlineAt: owner.deadlineAt ?? null });
          if (available(state.method)) await select(state.method); else reconcileChannel();
        }
      }
    }
    else if (pending.useOrderTopup) {
      const method = pending.paymentMethod ?? state.method;
      releaseUncreatedPayment(pending, accountKey);
      await redirectUsdtTopup(method, version, accountKey);
    }
    else if (pending.quotaRefusal) {
      releaseUncreatedPayment(pending, accountKey);
      conclude(pending.quotaRefusal);
    }
    else if (pending.kind === 'TRIAL_CONVERT' && !pending.intentNo) {
      if (canReleaseUncreatedTrialPayment(pending, trialLookup?.notFoundAt)) {
        finishUncreatedTrialPayment(pending, accountKey);
        finish(null);
      } else {
        state.canResubmit = !pending.lookupOnly;
      }
    }
    else if (pending.intentNo || pending.lookupOnly) gone(pending, accountKey);
    else {
      state.canResubmit = !pending.lookupOnly;
    }
  } catch {
    failed = true;
    if (owns(version, accountKey) && !state.concluded && pending?.quotaRefusal && !deniedSource(activeReadScope)) conclude(pending.quotaRefusal);
  }
  finally {
    if (owns(version, accountKey)) {
      state.reading = false;
      if (activeTrialRefreshPending) {
        activeTrialRefreshPending = false;
        const priorAccess = sourceAccess('intent');
        if (priorAccess.status === 'ready') void query(true);
        else schedule(version, accountKey, failed);
      } else schedule(version, accountKey, failed);
    }
  }
}
function rememberBankCreateRefusal(pending: PendingExternal) {
  const readOnly = { ...pending, lookupOnly: true, bankChannelRefused: true } as const;
  state.pending = readOnly;
  try { save(readOnly); } catch { /* Keep the original key read-only for this session. */ }
}

function retryOriginal() {
  if (state.canResubmit && !state.reading && canOperate('intent') && canOperate('submit')) void submitOriginal(true);
}
/** Resubmits the original quote under the original key; the server applies it at most once. */
async function submitOriginal(manualRetry = false) {
  const pending = state.pending;
  if (!pending || !canOperate('intent') || !canOperate('submit') || state.busy || state.reading || state.concluded) return;
  if (state.originalRecovery || pending.intentNo || pending.lookupOnly || bankCreateWasRefused(pending) || pending.quotaRefusal || pending.useOrderTopup) return query();
  const version = requestVersion, accountKey = state.accountKey;
  const retryingUnknownTrial = pending.kind === 'TRIAL_CONVERT' && manualRetry;
  let failed = false, requote = false, lookup = false;
  Object.assign(state, { busy: true, canResubmit: false, retryNotice: '' });
  try {
    const intent = await (pending.structuredTrialRefusals ? api.trialCreate(pending.paymentQuoteId, pending.commandKey)
      : api.create(pending.paymentQuoteId, pending.commandKey));
    if (owns(version, accountKey) && !state.concluded && canOperate('intent')) {
      state.retryNotice = '';
      if (intent.status !== 'refused') accept(intent, pending);
      else if (intent.action === 'original') finishTrialRefusal(intent, pending);
      else {
        // A definite quote refusal follows the server's same-key replay check.
        if (trialBankRefusedFor(pending, intent)) rememberBankCreateRefusal(pending);
        else if (!retryingUnknownTrial || intent.action === 'review' && isTerminalTrialRequote(intent.reasonCode))
          rememberTrialCreateRefusal(pending, intent);
        lookup = true;
      }
    }
  } catch (error) {
    failed = true;
    if (owns(version, accountKey) && !state.concluded) {
      // A definite HTTP/business refusal before an intent exists permits a new review;
      // ambiguous transport outcomes keep the original key and quote for read-only query.
      const cause = asApiError(error);
      if (pending.kind === 'ORDER_PAY' && !pending.intentNo && orderTrialConversionRequired(cause)) {
        // The backend returns an accepted intent before this refusal check.
        releaseUncreatedPayment(pending, accountKey);
        finishOrderTrialRefusal();
        return;
      }
      if (pending.kind === 'TRIAL_CONVERT' && isApiRefusal(error, 409, 'TRIAL_PAYMENT_AMOUNT_REQUIRES_WALLET')) {
        rememberTrialCreateRefusal(pending, { status: 'refused', action: 'review', reasonCode: cause.message });
        lookup = true;
        return;
      }
      if (isReadAuthorizationDenial(error) && !paymentRefusalNotice(cause, pending.kind)) {
        enforceDenial(error);
        return;
      }
      if (usdtTopupRefusal(cause, pending.kind, pending.paymentMethod ?? state.method)) {
        const readOnly = { ...pending, useOrderTopup: true };
        state.pending = readOnly;
        lookup = true;
        try { save(readOnly); } catch { /* Keep the original key and read-only recovery in this session. */ }
        return;
      }
      if (cause.purchaseIntentNo && pending.kind !== 'ORDER_PAY') {
        state.originalRecovery = { intentNo: cause.purchaseIntentNo, kind: pending.kind, fingerprint: pending.fingerprint, summary: pending.summary };
        Object.assign(state, { retrying: false, retryNotice: '' });
        lookup = true;
        return;
      }
      const paymentRefusal = paymentRefusalNotice(cause, pending.kind);
      state.retryNotice = '';
      if (paymentRefusal === 'rejectEligibilityUnavailable') {
        state.retryNotice = paymentRefusal;
        return;
      }
      const replacement = pending.kind === 'TRADE_IN' || pending.kind === 'CAPACITY_REPLACE';
      const replacementRefusal = replacement && tradeinPaymentRejection(cause, 'external');
      if (replacementRefusal) {
        // An existing intent is returned before the replacement precheck. This response ends the saved create attempt.
        releasePurchaseCallerRecord(accountKey, pending.kind, pending.commandKey);
        release(pending, accountKey, state.orderNo);
        releaseListeners.forEach(listener => listener(accountKey, pending.commandKey));
        Object.assign(state, { pending: null, quote: null, intent: null });
        context?.onReplacementRefused?.(replacementRefusal);
        conclude(replacementRefusal);
        return;
      }
      if (replacement && isApiRefusal(cause, 503, TRADEIN_RUNTIME_RECOVERING)) {
        // Keep checking for the original intent while the precheck recovers.
        return;
      }
      if (isApiRefusal(cause, 409, 'PURCHASE_PAYMENT_QUOTE_ALREADY_USED')
          || pending.kind === 'TRIAL_CONVERT' && isApiRefusal(cause, 409, 'IDEMPOTENCY_KEY_CONFLICT')) {
        // Another command owns this quote. Never retry its POST; only the server's own not-found releases this one.
        const readOnly = { ...pending, lookupOnly: true };
        state.pending = readOnly; lookup = true;
        try { save(readOnly); } catch { /* Keep read-only recovery for this session even if storage fails. */ }
        return;
      }
      const method = pending.paymentMethod ?? state.method;
      if (method === 'HDPAY_BANK' && channelUnavailable(cause, method)
          || !pending.paymentMethod && !pending.network && (bankConfigurationUnavailable(cause)
            || pending.kind === 'TRIAL_CONVERT' && isApiRefusal(cause, 503, 'PURCHASE_PAYMENT_FEES_NOT_CONFIGURED'))) {
        rememberBankCreateRefusal(pending);
        lookup = true;
        return;
      }
      if (retryingUnknownTrial) {
        const status = cause.message === 'PURCHASE_PAYMENT_QUOTE_NOT_FOUND' ? 404 : 409;
        if (isTerminalTrialRequote(cause.message) && isApiRefusal(cause, status, cause.message))
          rememberTrialCreateRefusal(pending, { status: 'refused', action: 'review', reasonCode: cause.message });
        lookup = true;
        return;
      }
      const unavailable = channelUnavailable(cause, pending.paymentMethod ?? state.method);
      const rejectedQuote = unavailable || cause.kind === 'http' && cause.status === cause.code
        && (cause.status === 409 && ['PURCHASE_PAYMENT_FEE_POLICY_CHANGED', 'PURCHASE_PAYMENT_QUOTE_EXPIRED', 'PURCHASE_PAYMENT_PRICING_CHANGED', 'PURCHASE_PAYMENT_EXISTING_INTENT_REQUIRED', 'ORDER_NOT_PAYABLE', 'ORDER_PAYMENT_EXPIRED', ...TRIAL_REFUSALS].includes(cause.message)
          || cause.status === 404 && (cause.message === 'ORDER_NOT_FOUND'
            || pending.kind === 'TRIAL_CONVERT' && cause.message === 'PURCHASE_PAYMENT_QUOTE_NOT_FOUND'));
      const definiteRefusal = !pending.intentNo && (paymentRefusal || rejectedQuote || cause.kind === 'business'
        && !/^(?:IDEMPOTENCY_|PAYMENT_COMMAND_)|UNKNOWN|PROCESSING/.test(cause.message));
      if (definiteRefusal) {
        // These answers are final for this purchase: a new quote could only repeat them or fall back into retrying.
        // Another open payment ends every kind of purchase here; it must not fall back to quoting again.
        const refusal = paymentRefusal ?? (pending.kind === 'ORDER_PAY' || cause.message === 'PURCHASE_PAYMENT_EXISTING_INTENT_REQUIRED'
          ? ORDER_REFUSALS[cause.message] : TRIAL_REFUSALS.includes(cause.message) ? 'changed' : undefined);
        if (paymentRefusal) {
          // Remember the refusal across reloads until the original-key lookup has an answer.
          const readOnly = { ...pending, quotaRefusal: paymentRefusal };
          state.pending = readOnly;
          try { save(readOnly); } catch { /* Keep read-only recovery for this session even if storage fails. */ }
        }
        let existing: Awaited<ReturnType<typeof api.find>>;
        const current = () => owns(version, accountKey) && canOperate('intent');
        try { existing = await readOriginal(findPath(pending.kind, pending.commandKey), originalScope(pending),
          () => api.find(pending.kind, pending.commandKey), current); }
        catch {
          // Only a read can prove no intent exists: the record stays, and the refusal still stands for the user.
          if (owns(version, accountKey)) {
            if (refusal) conclude(refusal);
          }
          return;
        }
        if (!owns(version, accountKey)) return;
        if (existing?.status === 'processing') {
          state.canResubmit = false;
          lookup = true;
          return;
        }
        if (existing) accept(existing, pending);
        else {
          // A definite refusal plus a successful empty lookup releases the caller's matching unknown command too.
          releaseUncreatedPayment(pending, accountKey);
          if (refusal) { conclude(refusal); return; }
          if (unavailable) hideChannel(pending.paymentMethod ?? (state.method as ExternalPaymentMethod));
          // A cold resume has no caller to quote again; return through the existing order exit.
          if (state.coldResume) {
            const networkPaused = usdtNetworkPaused(cause, method);
            if (networkPaused) state.pausedPaymentMethod = pending.paymentMethod ?? null;
            conclude(networkPaused ? 'networkPaused' : 'changed');
          }
          else if (context && !context.current()) finish(null);
          else requote = true;
        }
      }
    }
  } finally {
    if (owns(version, accountKey)) {
      state.busy = false;
      if (requote) { if (available(state.method)) void select(state.method); else reconcileChannel(); }
      else if (lookup) void query();
      else schedule(version, accountKey, failed);
    }
  }
}
async function confirm() {
  if (!state.open) return;
  const expected = context, accountKey = state.accountKey;
  if (!expected || confirmationBlocked() || account() !== accountKey) return;
  if (expected.checkCurrent) {
    const version = requestVersion, notice = state.notice;
    state.confirming = true;
    try {
      const check = await expected.checkCurrent(state.method);
      if (!owns(version, accountKey) || state.notice !== notice) return;
      if (check === 'changed') { state.notice = 'changed'; return; }
      if (!acceptQuoteContext(check, expected)) return;
    } catch (cause) {
      if (owns(version, accountKey) && isReadAuthorizationDenial(cause)) enforceDenial(cause);
      else if (owns(version, accountKey)) state.quoteAccess = paymentReadFailure(cause, QUOTES, 'POST');
      return;
    } finally {
      if (owns(version, accountKey)) state.confirming = false;
    }
  } else if (!expected.current()) { state.notice = 'changed'; return; }
  if (!canOperate('submit')) return;
  if (state.method === 'WALLET') { finish({ method: 'WALLET' }); return; }
  const quote = state.quote;
  if (quote?.deadlineAt && Date.parse(quote.deadlineAt) <= Date.now()) { deadlinePassed(); return; }
  if (!quote || Date.parse(quote.expiresAt) <= Date.now()) { confirmedQuote = null; state.notice = ''; void select(state.method); return; }
  // A new id is silent. Trials keep the confirmed ceiling; other purchases require the reviewed amount exactly.
  if (state.notice !== 'reminder' || !confirmedQuote || !samePaymentTerms(confirmedQuote, quote)) {
    confirmedQuote = null; state.notice = 'quoteChanged'; return;
  }
  state.notice = ''; confirmedQuote = null;
  const scope = fingerprint(expected);
  const commandKey = expected.commandKey?.() ?? acquireAccountCommandKey(KEYS, state.accountKey, scope, 'purchase');
  openCashierOnReady = quote.paymentMethod === 'HDPAY_BANK';
  clearTimeout(quoteTimer);
  const original = rows(state.accountKey).records[commandKey];
  if (original) { state.pending = original; await query(); return; }
  const orderDeadlineAt = expected.kind === 'ORDER_PAY'
    ? (quote.deadlineAt ? Date.parse(quote.deadlineAt) : expected.deadlineAt ?? undefined) : undefined;
  const pending = { fingerprint: scope, kind: expected.kind, commandKey, paymentQuoteId: quote.paymentQuoteId,
    paymentMethod: quote.paymentMethod, network: quote.network, summary: expected.summary, startedAt: Date.now(), orderDeadlineAt,
    ...(expected.kind === 'TRIAL_CONVERT' ? { quoteExpiresAt: Date.parse(quote.expiresAt) } : {}),
    claimNo: expected.claimNo, legacyTrialExpiry: expected.legacyTrialExpiry, structuredTrialRefusals: !!expected.onTrialRefusal };
  save(pending); state.pending = pending; activeReadScope = originalScope(pending);
  if (pending.kind === 'TRIAL_CONVERT' && pending.claimNo)
    expected.onTrialSubmit?.({ claimNo: pending.claimNo, key: commandKey });
  await submitOriginal();
}
/** After a failed bank attempt: retire that intent and its key, then start a fresh choice.
 *  Only a key this flow can renew (its own, or the order's payment key) continues here; any other
 *  caller-owned key ends the flow so that page starts a new purchase. */
async function restart(step: 'bank' | 'methods') {
  const pending = state.pending;
  // A local countdown or failed read never authorizes replacing an intent.
  if (!pending || !canOperate('intent') || state.busy || !isUnpaidPaymentTerminal(state.intent, hasLegacyTrialExpiry(pending))) return;
  const orderNo = state.orderNo;
  if (!context && !orderNo) { finish(null); return; }
  const orderKey = release(pending, state.accountKey, orderNo);
  // A reloaded dialog has no business callback. Re-read the original order and
  // its command before it may offer another payment, including promoted orders.
  if (!context) {
    finish(null);
    void navReplace(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}&pay=1`);
    return;
  }
  if (!orderKey && context.commandKey) { finish(null); return; }
  if (step === 'bank') state.bankPolicyNeedsRefresh = true;
  Object.assign(state, { pending: null, intent: null, quote: null, notice: '', cashier: false });
  returnToMethods();
  if (step !== 'bank') return;
  const version = requestVersion, accountKey = state.accountKey, currentPolicy = policyVersion;
  const inFlight = policyRead;
  if (inFlight) await inFlight;
  if (!state.open || policyVersion !== currentPolicy || account() !== accountKey) return;
  await loadPolicy(true, true);
  if (owns(version, accountKey) && canOperate('quote', 'HDPAY_BANK')) void select('HDPAY_BANK', 'bank');
}
function choosePaymentMethodAgain() {
  if (state.notice !== 'originalUnavailable' || !canOperate('open') || !context || state.accountKey !== account()) return;
  Object.assign(state, { notice: '', concluded: false, quote: null, deadlineAt: context.deadlineAt ?? null });
  choose('WALLET');
}
function open(value: Pick<PurchasePaymentContext, 'summary' | 'kind' | 'payload' | 'orderNo' | 'image' | 'deadlineAt' | 'walletOnly'> & { amount?: number | string }, pending: PendingExternal | null) {
  watchReadOwner();
  const accountKey = account();
  accountBindingEpoch = useApp().accountBindingEpoch;
  stopTimers(); requestVersion++; policyVersion++; quoteFailures = pollFailures = 0; paused = false; openCashierOnReady = false;
  activeTrialRefreshPending = false;
  policyRead = null; policyFailures = 0;
  feePolicy = null; refusedMethods.clear();
  activeReadScope = pending ? originalScope(pending) : '';
  reviewedQuote = confirmedQuote = null;
  const productNo = value.kind === 'TRIAL_CONVERT' ? value.payload.productNo : value.payload.targetProductNo;
  Object.assign(state, { coldResume: context === null, accountKey, summary: value.summary, amount: value.amount ?? '', method: pending?.paymentMethod ?? 'WALLET', step: 'methods', kind: value.kind,
    orderNo: value.orderNo ?? '', productNo: typeof productNo === 'string' ? productNo.trim() : '', image: value.image ?? '', deadlineAt: value.deadlineAt ?? null,
    policy: null, walletOnly: value.walletOnly === true, orderPayUsdtRoute: null, purchaseUsdtRoutes: {}, bankPolicyNeedsRefresh: false, notice: '', retryNotice: '', cashier: false,
    pausedPaymentMethod: null, quote: null, quoteAccess: { status: 'pending' }, intent: null, pending, originalRecovery: null, orderTopupIntent: null,
    loading: false, retrying: false, reading: false, confirming: false, busy: false, canResubmit: false, concluded: false, open: true });
}
export function requestPurchasePayment(value: PurchasePaymentContext): Promise<PurchaseChoice | null> {
  if (frozenOrderPayment(value.kind, account())
      || value.kind === 'ORDER_PAY' && value.orderNo && orderPaymentReadDenial(value.orderNo)) return Promise.resolve(null);
  const entry = value.canAccess?.('open', 'WALLET') ?? paymentAccessReady;
  if (entry.status !== 'ready') {
    if (entry.status === 'denied') value.onReadDenied?.({ cause: entry.cause, accountKey: account(),
      kind: value.kind, orderNo: value.orderNo, claimNo: value.claimNo, commandKey: value.tradeinKey });
    return Promise.resolve(null);
  }
  if (state.open) throw new Error('PURCHASE_PAYMENT_ALREADY_OPEN');
  const records = rows(account()).records;
  const scope = fingerprint(value);
  const refused = value.refusedPaymentKey ? records[value.refusedPaymentKey] : undefined;
  if (refused && !isVisiblePayment(refused)) return Promise.resolve(null);
  const existing = value.refusedPaymentKey ? refused : Object.values(records).find(row => {
    if (!isVisiblePayment(row) || row.kind !== value.kind || isExpiredPaymentRecord(row) || row.lastStatus === 'REFUNDED'
        || row.lastStatus === 'DELIVERED' && row.validated || isReleasedLateTrialPayment(row)) return false;
    if (row.fingerprint === scope) return true;
    const sku = value.payload.productNo;
    return row.kind === 'TRIAL_CONVERT' && value.claimNo && typeof sku === 'string' && purchaseRecordPayload(row).productNo === sku
      && (paymentRecordClaimNo(row) === value.claimNo || !paymentRecordClaimNo(row) && legacyTrialExternalMatches(account(), row.commandKey, value.claimNo, sku));
  });
  if (value.refusedPaymentKey && (!existing?.quotaRefusal || existing.fingerprint !== scope)) throw new Error('ORIGINAL_PAYMENT_MISMATCH');
  const existingDenial = existing && deniedSource(originalScope(existing));
  if (existingDenial) {
    value.onReadDenied?.({ cause: existingDenial.cause, source: existingDenial.path, accountKey: account(),
      kind: value.kind, orderNo: value.orderNo, claimNo: value.claimNo, intentNo: existing?.intentNo,
      commandKey: existing?.commandKey });
    return Promise.resolve(null);
  }
  context = value;
  open(value, existing && value.legacyTrialExpiry !== undefined ? { ...existing, legacyTrialExpiry: value.legacyTrialExpiry } : existing ?? null);
  const result = waitForChoice();
  if (existing) void query();
  else if (value.kind === 'TRADE_IN' && value.recoveredQuoteAnswer) {
    const answer = value.recoveredQuoteAnswer;
    state.method = answer.method;
    state.step = answer.method === 'HDPAY_BANK' ? 'bank' : 'network';
    void applyQuoteSheetAnswer(answer, requestVersion, state.accountKey);
    if (answer.action === 'channel') void loadPolicy();
  } else void loadPolicy();
  return result;
}
type DeliveredPayment = Extract<PurchaseChoice, { method: 'EXTERNAL' }>;
type CheckoutCapacityResume = PurchasePaymentAccess & { onDelivered: (result: DeliveredPayment) => void; onExpired: () => void };
async function resume(pending: PendingExternal, checkout?: CheckoutCapacityResume, refreshed?: PurchasePaymentIntent, onTerminalDismiss?: () => void, access: PurchasePaymentAccess | undefined = checkout) {
  if (state.open || !resumeAllowed(pending) || !isVisiblePayment(pending)) return;
  const trialAccess: PurchasePaymentAccess | undefined = pending.kind === 'TRIAL_CONVERT' ? {
    canAccess: () => {
      const trial = useFreeTrial();
      return trial.stateReadDenied ? trial.stateAccess : paymentAccessReady;
    },
  } : undefined;
  access ??= trialAccess;
  const permission = access?.canAccess?.('intent', pending.paymentMethod ?? 'WALLET') ?? paymentAccessReady;
  if (permission.status !== 'ready') return;
  context = null;
  resumeAccess = access;
  const payload = JSON.parse(pending.fingerprint)[1] as Record<string, unknown>;
  open({ summary: pending.summary, kind: pending.kind, payload, orderNo: pending.kind === 'ORDER_PAY' && typeof payload.orderNo === 'string' ? payload.orderNo : undefined }, pending);
  waitForResumedChoice(checkout, onTerminalDismiss);
  if (refreshed) {
    accept(refreshed, pending);
    schedule(requestVersion, state.accountKey, false);
  } else await query(pending.kind === 'TRIAL_CONVERT');
}
function openOrderTopupIntent(orderNo: string, summary: string, intent: OrderTopupIntent,
  access: OrderTopupPaymentAccess, network: OrderTopupNetwork) {
  if (state.open || frozenOrderPayment('ORDER_PAY', account())) return;
  const scope = intentScope('ORDER_PAY', intent.intentNo);
  const permission = access.canAccess?.('intent', intent.paymentMethod) ?? paymentAccessReady;
  if (permission.status !== 'ready' || deniedSource(scope)
    || intent.paymentMethod !== 'HDPAY_BANK' && depositPolicy().access.status === 'denied') return;
  resumeAccess = access;
  const payload = { orderNo };
  const value = { summary, kind: 'ORDER_PAY' as const, payload, orderNo };
  open(value, { fingerprint: fingerprint({ ...value, amount: '', current: () => true }), kind: value.kind,
    commandKey: '', paymentQuoteId: '', paymentMethod: intent.paymentMethod, summary, lookupOnly: true });
  topupNetwork = network;
  readTopupIntent = access.currentIntent;
  state.orderTopupIntent = intent; activeReadScope = scope;
  void query();
}
function waitForResumedChoice(checkout?: CheckoutCapacityResume, onTerminalDismiss?: () => void) {
  // No active purchase callback after reload. A delivered intent returns to the original order.
  const trial = state.kind === 'TRIAL_CONVERT';
  void waitForChoice(checkout?.onExpired, onTerminalDismiss).then(result => {
    if (result?.method !== 'EXTERNAL' || !result.receipt || typeof result.receipt !== 'object') return;
    acknowledgePurchasePayment(result);
    if (checkout) { checkout.onDelivered(result); return; }
    if (trial) return; // The trial result is delivered through its visible page or App.
    const orderNo = (result.receipt as { orderNo?: unknown }).orderNo;
    if (typeof orderNo === 'string' && orderNo) void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`);
  });
}
/** Open the original payment and hand final results back to its owning checkout. */
export function resumeCheckoutCapacityPayment(accountKey: string, kind: 'CAPACITY_KEEP' | 'CAPACITY_REPLACE',
  commandKey: string, intentNo: string | undefined, checkout: CheckoutCapacityResume): boolean {
  if (state.open || accountKey !== account()) return false;
  const pending = pendingPayments().find(row => row.commandKey === commandKey && row.kind === kind && !deniedSource(originalScope(row)));
  if (!pending || intentNo && pending.intentNo && pending.intentNo !== intentNo) return false;
  void resume(intentNo ? { ...pending, intentNo } : pending, checkout);
  return true;
}

/** A trial's state names its original intent even on a device that never opened the payment. */
export async function resumeTrialPurchasePayment(
  paymentNo: string,
  claimNo: string,
  productNo: string,
  summary: string,
  current: () => boolean,
  checkout: CheckoutCapacityResume,
): Promise<void> {
  if (state.open || !current()) return;
  const eligible = () => current() && (checkout.canAccess?.('intent', 'WALLET') ?? paymentAccessReady).status === 'ready';
  if (!eligible()) return;
  const intent = await readNumberedIntent('TRIAL_CONVERT', paymentNo, false, eligible);
  if (!current() || state.open) return;
  if (!intent || intent.intentNo !== paymentNo || intent.kind !== 'TRIAL_CONVERT' || intent.claimNo && intent.claimNo !== claimNo)
    throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
  if (isUnpaidPaymentTerminal(intent) || intent.trialPurchaseOutcome === 'LATE_PAYMENT_REVIEW') { checkout.onExpired(); return; }
  await resumeTrialIntent(intent, claimNo, productNo, summary, checkout);
}

/** Explicit recovery links read the authenticated original without refreshing the provider. */
export async function readTrialPurchasePayment(paymentNo: string, claimNo: string, options?: { current?: () => boolean; recoverDenied?: boolean }) {
  const scope = intentScope('TRIAL_CONVERT', paymentNo);
  const denied = deniedSource(scope);
  const snapshot = !denied || denied.path === intentPath(paymentNo, true);
  const accountKey = account(), binding = useApp().accountBindingEpoch;
  const current = () => account() === accountKey && useApp().accountBindingEpoch === binding && (options?.current?.() ?? true);
  const intent = await readNumberedIntent('TRIAL_CONVERT', paymentNo, snapshot, current, options?.recoverDenied);
  if (!current()) return null;
  return intent?.intentNo === paymentNo && intent.kind === 'TRIAL_CONVERT' && intent.claimNo === claimNo ? intent : null;
}

export async function showTerminalTrialPurchasePayment(intent: PurchasePaymentIntent, claimNo: string, productNo: string, summary: string, onDismiss: () => void) {
  if (state.open || !isVisiblePayment(intent)
      || (!intent.trialPurchaseOutcome && intent.refundStatus !== 'REFUNDED')) return false;
  await resumeTrialIntent(intent, claimNo, productNo, summary, undefined, onDismiss);
  return true;
}

async function resumeTrialIntent(intent: PurchasePaymentIntent, claimNo: string, productNo: string, summary: string, checkout?: CheckoutCapacityResume, onTerminalDismiss?: () => void) {
  const paymentNo = intent.intentNo;
  const existing = rows(account()).records[intent.commandKey];
  await resume(existing?.kind === 'TRIAL_CONVERT' && (!existing.intentNo || existing.intentNo === paymentNo) ? { ...existing, intentNo: paymentNo } : {
    fingerprint: JSON.stringify(['TRIAL_CONVERT', { productNo, expectedAmountUsdt: intent.subtotalUsdt }, claimNo]),
    kind: intent.kind, commandKey: intent.commandKey, paymentQuoteId: intent.paymentQuoteId,
    intentNo: paymentNo, paymentMethod: intent.paymentMethod, network: intent.network, summary, claimNo, lookupOnly: true,
  }, checkout, intent, onTerminalDismiss);
}
// The App runtime keeps a page's query on $page.options; H5 also sets options.
function pageQuery(page: unknown) {
  const value = page as { options?: Record<string, string>; $page?: { options?: Record<string, string> } } | undefined;
  return value?.options ?? value?.$page?.options;
}
function onOrderPage(orderNo: string) {
  const pages = getCurrentPages(), top = pages[pages.length - 1] as { route?: string } | undefined;
  return top?.route === 'pages/store/order-detail' && pageQuery(top)?.id === orderNo;
}
function activeDenial() {
  if (!state.open || state.accountKey !== account() || accountBindingEpoch !== useApp().accountBindingEpoch) return;
  const phase = state.pending || state.originalRecovery || state.orderTopupIntent ? 'intent'
    : state.step === 'methods' ? 'open' : 'quote';
  const source = sourceAccess(phase);
  if (source.status === 'denied') return source;
  if (phase === 'quote' && source.status === 'ready' && state.method !== 'WALLET') {
    const fees = readFailures.get(CHANNEL_POLICY)?.access;
    if (fees?.status === 'denied') return fees;
  }
  if (phase === 'open' && state.method === 'WALLET') {
    const wallet = sourceAccess('method', 'WALLET');
    if (wallet.status === 'denied') return wallet;
  }
}
/** A quote conflict can refer to another client's command. Never look up the local placeholder as that payment. */
async function recoverTradeinOriginal(accountKey: string, checkout: CheckoutTradeinRecovery, summary: string,
  current: () => boolean, recoverDenied: boolean, showPayment: boolean) {
  const link = checkout.tradeinOriginal;
  if (!link) return;
  const binding = useApp().accountBindingEpoch;
  const applies = () => accountKey === account() && binding === useApp().accountBindingEpoch && current() && !state.open;
  const intent = await readNumberedIntent('TRADE_IN', link.intentNo, true, applies, recoverDenied);
  if (!applies() || !intent || !isVisiblePayment(intent)) return;
  if (link.commandKey && link.commandKey !== intent.commandKey) throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
  const expectedPayableUsdt = intent.businessAmountUsdt ?? intent.subtotalUsdt;
  const payableUsdt = Number(expectedPayableUsdt);
  if (!link.commandKey || link.payableUsdt !== payableUsdt)
    rememberCheckoutOrder(accountKey, { ...checkout, tradeinOriginal: { ...link, commandKey: intent.commandKey, payableUsdt } });
  const payload = { sourceDeviceId: checkout.tradeinQuote.sourceDeviceId, targetProductNo: checkout.productNo, expectedPayableUsdt };
  const pending: PendingExternal = { ...originalFromConflict({ kind: 'TRADE_IN', intentNo: link.intentNo,
    fingerprint: JSON.stringify(['TRADE_IN', payload]), summary }, intent), tradeinCheckoutKey: checkout.commandKey };
  if (!resumeAllowed(pending)) return;
  if (showPayment || !link.commandKey || intent.status === 'DELIVERED' || intent.fulfilmentStatus === 'DELIVERED')
    await resume(pending, undefined, intent);
  else projectPassivePayment(accountKey, pending, intent);
}
async function retryDeniedQuote(expected: PurchasePaymentContext, method: ExternalPaymentMethod): Promise<true | QuoteFailure> {
  try {
    await readExternalQuote(expected, method);
    return true;
  } catch (error) {
    if (expected.kind !== 'TRADE_IN') throw error;
    const cause = asApiError(error);
    const answer = quoteFailure(cause, expected, method);
    if (answer.kind === 'denied' || answer.kind === 'unavailable') throw error;
    // The original sheet is gone: a changed amount needs a fresh trade-in review, not a stale price notice.
    if (answer.kind === 'rejected' && cause.message === 'TRADEIN_QUOTE_CHANGED') return { kind: 'requote', message: cause.message };
    return answer;
  }
}
function enforceDenial(cause = activeDenial()?.cause, deniedPath?: string) {
  if (!state.open || !cause || state.accountKey !== account() || accountBindingEpoch !== useApp().accountBindingEpoch) return;
  const { orderNo, accountKey, kind, pending, intent, orderTopupIntent, originalRecovery, productNo } = state;
  const binding = accountBindingEpoch;
  const onOrderReadDenied = context?.onOrderReadDenied;
  const onReadDenied = context?.onReadDenied ?? resumeAccess?.onReadDenied;
  const claimNo = pending ? paymentRecordClaimNo(pending) : context?.claimNo;
  const intentNo = intent?.intentNo ?? pending?.intentNo ?? orderTopupIntent?.intentNo ?? originalRecovery?.intentNo;
  const source = deniedPath ?? deniedSource(activeReadScope)?.path;
  const method = state.method;
  const expected = context;
  const recoverQuote: PurchasePaymentReadDenial['recoverQuote'] = source === QUOTES && method !== 'WALLET' && expected ? async () => {
    const scope = fingerprint(expected);
    const current = () => accountKey === account() && useApp().accountBindingEpoch === binding
      && (expected.scopeCurrent?.() ?? true);
    try {
      if (Date.now() < cooldown(QUOTES)) return false;
      // Only an answered permission check clears the previous denial in readOriginal.
      const result = await readOriginal(QUOTES, scope, () => retryDeniedQuote(expected, method), current, true, 'POST');
      return current() && !deniedSource(scope) ? result : false;
    } catch (error) {
      if (!current() || expected.kind !== 'TRADE_IN') return false;
      const answer = quoteFailure(asApiError(error), expected, method);
      return answer.kind === 'denied' || answer.kind === 'unavailable' ? answer : false;
    }
  } : undefined;
  const denial: PurchasePaymentReadDenial = {
    cause, source, accountKey, kind, orderNo: orderNo || undefined, claimNo: claimNo ?? undefined, intentNo,
    commandKey: pending?.commandKey || context?.tradeinKey, network: topupNetwork ?? intent?.network ?? pending?.network ?? undefined,
    recoverQuote,
  };
  if (activeChoice) activeChoice.denial = cause;
  finish(null, true);
  Object.assign(state, { intent: null, orderTopupIntent: null, pending: null, quote: null, originalRecovery: null });
  if (onReadDenied) { onReadDenied(denial); return; }
  if (orderNo && onOrderReadDenied && (orderApi.listDenial() || orderPaymentReadDenial(orderNo))) { onOrderReadDenied(orderNo); return; }
  const hasOrderDetailDenial = orderNo && orderPaymentReadDenial(orderNo)?.cause === cause && onOrderPage(orderNo);
  if (!orderApi.listDenial() && !hasOrderDetailDenial) {
    const copy = getT();
    toast.warn(geoPolicyUserMessage(cause, copy.geoPolicy) || copy.rewards.readDenied);
  }
  queueMicrotask(() => {
    if (account() !== accountKey || useApp().accountBindingEpoch !== binding) return;
    if (orderNo && !orderTopupIntent && !onOrderPage(orderNo))
      void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`);
    else if (kind === 'TRIAL_CONVERT' && claimNo && intentNo && productNo) {
      const pages = getCurrentPages();
      const page = pages[pages.length - 1] as { route?: string } | undefined;
      if (page?.route !== 'pages/store/checkout' || pageQuery(page)?.trialPayment !== intentNo)
        void navTo(`/pages/store/checkout?${new URLSearchParams({source: 'trial', product: productNo, trialPayment: intentNo})}`);
    }
  });
}
watch(() => state.open ? depositPolicy() : null, policy => { if (policy && state.open) projectPolicy(); });
watch(activeDenial, denied => { if (denied) enforceDenial(denied.cause); }, { flush: 'sync' });
watch(intentGuidanceAllowed, allowed => { if (!allowed && state.cashier) state.cashier = false; }, { flush: 'sync' });
let watchingReadOwner = false;
const readOwnerScope = effectScope(true);
function watchReadOwner() {
  if (watchingReadOwner) return;
  watchingReadOwner = true;
  readOwnerScope.run(() => watch(() => [account(), useApp().accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    if (state.open) finish(null, true);
    readFailures.clear(); originalReadFlights.clear(); lastPermissionRead.clear();
  }, { flush: 'sync' }));
}

export function originalPurchaseReadDenied(kind: PurchaseKind, intentNo: string) {
  return deniedSource(intentScope(kind, intentNo))?.cause;
}
export async function recoverOriginalPurchaseRead(kind: PurchaseKind, intentNo: string, current: () => boolean) {
  const denied = deniedSource(intentScope(kind, intentNo));
  if (!denied) return true;
  if (!current() || Date.now() < cooldown(denied.path)) return false;
  const snapshot = denied.path === intentPath(intentNo, true);
  if (!snapshot && denied.path !== intentPath(intentNo)) return false;
  try {
    await readNumberedIntent(kind, intentNo, snapshot, current, true);
    return current() && !deniedSource(intentScope(kind, intentNo));
  } catch { return false; }
}

function wake() {
  paused = false;
  if (!state.open || !foregroundReadAllowed()) return;
  if (state.pending || state.originalRecovery || state.orderTopupIntent) {
    if (state.method !== 'WALLET' && state.method !== 'HDPAY_BANK' && depositPolicy().access.status === 'denied')
      void readDepositPolicy(true);
    void query();
    return;
  }
  const refreshTopupPolicy = topupPolicyRefreshPending;
  topupPolicyRefreshPending = false;
  void loadPolicy(refreshTopupPolicy, true).then(() => {
    if (!state.open || state.concluded || state.loading || state.busy || state.pending || paused || !foregroundReadAllowed()) return;
    if (trialDueCheckPending && context?.kind === 'TRIAL_CONVERT' && state.step === 'network'
        && purchaseTopupRouted() && orderTopupMethod(state.method)) {
      void refreshTrialDue(context, state.method, requestVersion, state.accountKey);
    } else if (state.method !== 'WALLET' && !usdtTopupStep()) void select(state.method, undefined, true);
  });
}
export function usePurchasePayment() {
  watchReadOwner();
  return { state, select, choose, proceed, confirm, continueAfterTimeWarning, confirmationAccess, confirmationBlocked,
    intentForGuidance, intentGuidanceAllowed, query, retryOriginal, restart, choosePaymentMethodAgain, loadPolicy, close: () => finish(null), dismissRoutedTerminalTrialPayment,
    back: () => {
      if (!state.open || state.originalRecovery || state.pending || state.busy) return;
      requestVersion++; clearTimeout(quoteTimer); quoteTimer = undefined;
      Object.assign(state, { step: 'methods', method: 'WALLET', quote: null, loading: false, confirming: false, retrying: false });
    }, available, methodOffered, usdtOffered, operationAccess, sourceAccess, canOperate,
    resumeAllowed, goOrderTopup, goTopup, openOrderTopupIntent, usdtTopupStep: () => usdtTopupStep(), topupAmount,
    notify: (notice: PurchaseNotice) => { state.notice = notice; },
    openCashier: () => { if (state.open && canOperate('intent')
      && state.intent?.paymentUrl && purchasePaymentTiming(intentForGuidance(), Date.now(), state.deadlineAt).canPay) state.cashier = true; },
    closeCashier: () => { state.cashier = false; paused = false; if (!state.busy) void query(); },
    confirmCashierPayment: () => { if (state.open && canOperate('intent')) { state.cashier = false; paused = false; void query(true); } },
    legacyTrialExpiry: () => hasLegacyTrialExpiry(state.pending),
    pause: () => { paused = true; stopTimers(); },
    wake,
    topup: (shortfall: number) => {
      if (!canOperate('topup', 'WALLET')) return;
      const currentShortfall = walletShortfall();
      if (currentShortfall === null || currentShortfall !== shortfall || currentShortfall <= 0) return;
      const href = purchaseTopupHref(currentShortfall);
      if (href) closeAndNavigate(href);
    },
    // Every close at the top of a payment page ends on the store home (user 2026-11-22); records and the bar stay.
    leaveToStore: () => closeAndNavigate('/pages/store/store'),
    openOrders: () => closeAndNavigate('/pages/store/orders'),
    openOrder: () => { const orderNo = state.orderNo; if (orderNo && !onOrderPage(orderNo)) closeAndNavigate(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`, true); else finish(null); },
    support: () => closeAndNavigate('/pages/me/support'),
    openConditions,
    reorder: () => { const again = context?.reorder, orderNo = state.orderNo; finish(null); if (again) again(); else if (orderNo && !onOrderPage(orderNo)) void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`); },
    pending: pendingPayments, unsettledCheckoutPayments, resume, recoverTradeinOriginal,
    resumeDismissed: (row: PendingExternal) => dismissedResume.has(resumeKey(row)),
    dismissResume: (rows: PendingExternal[]) => { rows.forEach(row => dismissedResume.add(resumeKey(row))); },
    records: () => { try { return displayRecords(); } catch { return []; } },
    viewOrder: () => { const intent = state.intent, pending = state.pending; if (!intent?.receipt || !pending) return; const orderNo = validatePurchasePaymentReceipt(pending.kind, JSON.parse(pending.fingerprint)[1], intent.receipt); finish(null); void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`); },
  };
}
export function acknowledgePurchasePayment(result: Extract<PurchaseChoice, { method: 'EXTERNAL' }>) {
  try {
    const pending = rows(result.accountKey).records[result.commandKey];
    if (pending) {
      closeTrialPaymentCaller(pending, result.accountKey);
      save({ ...pending, validated: true, businessDelivered: true }, result.accountKey);
    }
  } catch {
    toast.error(getT().errors.billMissingTitle);
  }
}

export function purchaseRecordPayload(row: PendingExternal): Record<string, unknown> {
  try {
    const payload: unknown = JSON.parse(row.fingerprint)[1];
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) return payload as Record<string, unknown>;
  } catch { /* An unreadable local record has no purchase fields to display. */ }
  return {};
}

function paymentRecordClaimNo(row: PendingExternal): string | undefined {
  if (row.claimNo) return row.claimNo;
  try {
    const claim: unknown = JSON.parse(row.fingerprint)[2];
    return typeof claim === 'string' ? claim : undefined;
  } catch { return undefined; }
}

function hasLegacyTrialExpiry(row: PendingExternal | null): boolean {
  if (row?.kind !== 'TRIAL_CONVERT') return false;
  const options = useTrialPurchaseOptions();
  if (options.claimNo && options.claimNo === paymentRecordClaimNo(row)) {
    if (options.current.status === 'unsupported') return true;
    if (options.current.status === 'ready' || options.current.status === 'not-convertible') return false;
  }
  return row.legacyTrialExpiry === true;
}

function isExpiredPaymentRecord(row: PendingExternal): boolean {
  return row.lastStatus === 'EXPIRED' && (row.kind !== 'TRIAL_CONVERT' || row.expiryConfirmed === true
    || row.trialPurchaseOutcome === 'UNPAID_TERMINAL');
}

export function isUnfinishedPurchaseRecord(row: PendingExternal): boolean {
  return !row.validated && !row.businessDelivered && !row.quotaRefusal && !isReleasedLateTrialPayment(row)
    && !isExpiredPaymentRecord(row) && row.lastStatus !== 'DELIVERED' && row.lastStatus !== 'REFUNDED';
}

export function isReleasedLateTrialPayment(row: PendingExternal): boolean {
  return row.kind === 'TRIAL_CONVERT' && row.trialPurchaseOutcome === 'LATE_PAYMENT_REVIEW' && row.lastStatus === 'MANUAL_REVIEW';
}

function isOrderPaymentDiscoveryOnly(row: PendingExternal): boolean {
  return row.kind === 'ORDER_PAY' && !!row.lookupOnly && row.startedAt === undefined && row.resumedOnThisDevice !== true;
}

/** Orders shows discovered order payments and checks their expiry after an explicit local resume. */
export function isOrdersPurchaseRecord(row: PendingExternal): boolean {
  if (row.kind === 'ORDER_PAY') return !isOrderPaymentDiscoveryOnly(row);
  return !row.lookupOnly || row.startedAt !== undefined || !!row.intentNo;
}

export function orderPaymentDeadline(row: PendingExternal, order?: Pick<Order, 'expiresAt' | 'placedAt'>): number | undefined {
  if (row.orderDeadlineAt !== undefined && Number.isFinite(row.orderDeadlineAt)) return row.orderDeadlineAt;
  const deadlineAt = purchaseRecordPayload(row).deadlineAt;
  const time = typeof deadlineAt === 'string' ? Date.parse(deadlineAt) : deadlineAt;
  if (typeof time === 'number' && Number.isFinite(time)) return time;
  if (order) return order.expiresAt ?? order.placedAt + 30 * 60_000;
}

/** Keep the expired order's facts before B81 can remove it from later reads. */
export function rememberOrderPaymentBeforeHide(accountKey: string, order: Order) {
  if (accountKey !== account()) return;
  try {
    for (const row of displayRecords()) {
      if (row.kind !== 'ORDER_PAY' || row.lastStatus !== 'EXPIRED' || !row.intentNo || row.validated || row.businessDelivered
        || !isOrdersPurchaseRecord(row) || purchaseRecordPayload(row).orderNo !== order.id) continue;
      save({ ...row, orderDeadlineAt: orderPaymentDeadline(row, order),
        hiddenOrder: { sku: order.lineItems?.[0]?.sku ?? order.productId, total: order.total, placedAt: order.placedAt } }, accountKey);
    }
  } catch {
    toast.error(getT().errors.txNotSavedTitle);
  }
}

/** An order with a known unfinished payment cannot be hidden, even during confirmation. */
export function hasUnfinishedOrderPayment(accountKey: string, orderNo: string): boolean {
  state.revision;
  try {
    const expired = unsavedExpiries.get(accountKey);
    return Object.values(rows(accountKey).records).some(row => row.kind === 'ORDER_PAY'
      && isUnfinishedPurchaseRecord(row) && expired?.get(row.commandKey) !== row.kind
      && purchaseRecordPayload(row).orderNo === orderNo);
  } catch {
    return true;
  }
}

/** The order detail asks whether this order already has an external payment underway. */
export function pendingOrderPayment(accountKey: string, orderNo: string, knownOnly = false): PendingExternal | null {
  try {
    const records = Object.values(rows(accountKey).records).filter(row => row.kind === 'ORDER_PAY' && isVisiblePayment(row) && JSON.parse(row.fingerprint)[1]?.orderNo === orderNo
      && !row.quotaRefusal && !['EXPIRED', 'DELIVERED', 'REFUNDED'].includes(row.lastStatus ?? '') && !row.businessDelivered
      && (row.lastStatus !== 'MANUAL_REVIEW' || row.lookupOnly && !!row.intentNo));
    return records.find(row => row.intentNo) ?? (knownOnly ? null : records[0] ?? null);
  } catch { return null; }
}

export function orderPaymentReadDenial(orderNo: string) {
  for (const [path, failure] of readFailures) {
    if (failure.access.status === 'denied' && failure.order?.orderNo === orderNo)
      return { path, cause: failure.cause, intentNo: failure.order.intentNo, retryNotBefore: cooldown(path) };
  }
}

export function orderPaymentDiscoveryRetryNotBefore(orderNo: string): number {
  return cooldown(orderIntentPath(orderNo));
}

function orderReadDeniedFor(row: PendingExternal) {
  if (row.kind !== 'ORDER_PAY') return false;
  const orderNo = purchaseRecordPayload(row).orderNo;
  return typeof orderNo === 'string' && !!orderPaymentReadDenial(orderNo);
}

function resumeAllowed(row: PendingExternal) {
  return !frozenOrderPayment(row.kind, account()) && !deniedSource(originalScope(row)) && !orderReadDeniedFor(row)
    && (row.kind !== 'TRIAL_CONVERT' || !useFreeTrial().stateReadDenied);
}

function rememberDiscoveredOrderPayment(accountKey: string, orderNo: string, summary: string, intent: PurchasePaymentIntent) {
  save({ fingerprint: JSON.stringify(['ORDER_PAY', { orderNo }]), kind: intent.kind, commandKey: intent.commandKey,
    paymentQuoteId: intent.paymentQuoteId, paymentMethod: intent.paymentMethod, network: intent.network, intentNo: intent.intentNo,
    summary, lastStatus: intent.refundStatus === 'REFUNDED' ? 'REFUNDED' : intent.status, lookupOnly: true }, accountKey);
}

/** A permission event retries the read that was refused, with the order's original association intact. */
export async function recoverOrderPaymentRead(accountKey: string, orderNo: string, summary: string, current: () => boolean): Promise<boolean> {
  const denial = orderPaymentReadDenial(orderNo);
  if (!denial) return true;
  if (!current() || Date.now() < denial.retryNotBefore) return false;
  if (denial.path === orderIntentPath(orderNo)) {
    await discoverOrderPayment(accountKey, orderNo, summary, current, true);
    return current() && !orderPaymentReadDenial(orderNo);
  }
  const { intentNo, path } = denial;
  if (!intentNo) return false;
  const snapshot = path === intentPath(intentNo, true);
  if (!snapshot && path !== intentPath(intentNo)) return false;
  const binding = useApp().accountBindingEpoch;
  const sourceCurrent = orderApi.captureListRead();
  const readCurrent = () => account() === accountKey && useApp().accountBindingEpoch === binding && sourceCurrent() && current();
  if (!readCurrent()) return false;
  try {
    const record = Object.values(rows(accountKey).records).find(row => row.kind === 'ORDER_PAY'
      && row.intentNo === intentNo && purchaseRecordPayload(row).orderNo === orderNo);
    const intent = await readOriginal(path, intentScope('ORDER_PAY', intentNo), async () => {
      const result = await (snapshot ? api.snapshot(intentNo) : api.get(intentNo));
      if (result && (result.intentNo !== intentNo || result.kind !== 'ORDER_PAY')) throw new Error('PURCHASE_PAYMENT_RESPONSE_INVALID');
      if (record && result) matches(result, record);
      return result;
    }, readCurrent, true, 'GET', { orderNo, intentNo });
    if (!readCurrent() || orderPaymentReadDenial(orderNo)) return false;
    if (record) {
      const deliveredOrder = projectPassivePayment(accountKey, record, intent);
      if (deliveredOrder) await useOrders().reconcileRemoteOrder(deliveredOrder, readCurrent);
    } else if (intent && isVisiblePayment(intent) && intent.status !== 'EXPIRED' && intent.status !== 'DELIVERED') {
      rememberDiscoveredOrderPayment(accountKey, orderNo, summary, intent);
    }
    return readCurrent();
  } catch { return false; }
}

/** Attach the server's original payment to this order for the existing resume action. */
export async function discoverOrderPayment(accountKey: string, orderNo: string, summary: string, current: () => boolean, recoverDenied = false): Promise<'active' | 'none' | 'unavailable'> {
  const binding = useApp().accountBindingEpoch;
  const sourceCurrent = orderApi.captureListRead();
  const readCurrent = () => account() === accountKey && useApp().accountBindingEpoch === binding && sourceCurrent() && current();
  const path = orderIntentPath(orderNo);
  const denial = orderPaymentReadDenial(orderNo);
  if (!readCurrent() || denial && (!recoverDenied || denial.path !== path)) return 'unavailable';
  let active = false;
  try {
    const intentNo = await readOriginal(path, path, () => api.activeByOrder(orderNo), readCurrent, recoverDenied, 'GET', { orderNo });
    if (!readCurrent()) return 'unavailable';
    if (!intentNo) return 'none';
    active = true;
    if (pendingOrderPayment(accountKey, orderNo, true)?.intentNo === intentNo) return 'active';
    const intent = await readNumberedIntent('ORDER_PAY', intentNo, false, readCurrent, false, orderNo);
    if (readCurrent() && intent && !isVisiblePayment(intent)) return 'none';
    if (readCurrent() && intent?.intentNo === intentNo && intent.kind === 'ORDER_PAY'
        && intent.status !== 'EXPIRED' && intent.status !== 'DELIVERED') {
      rememberDiscoveredOrderPayment(accountKey, orderNo, summary, intent);
    }
  } catch {
    // Discovery is silent. A failed lookup cannot declare the original payment absent.
  }
  return active && readCurrent() ? 'active' : 'unavailable';
}
