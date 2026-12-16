import { productMediaUrl } from "./product-catalog-contract";
import type { ApiClient } from "./api-client";
import { ApiError } from "./errors";
import type { ApiEnvironment } from "./runtime-config";
import { parseOrderLineItems, type OrderLineItem } from "@/lib/order-line-items";
import { shallowRef } from "vue";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { isReadRefusal } from "@/lib/remote-read-failure";

export const ORDER_STATUSES = [
  "placed",
  "paid",
  "provisioning",
  "activated",
  "inventory",
  "payment_failed",
  "expired",
  "provisioning_failed",
  "refunded",
  "chargeback",
  "cancelled",
] as const;

export type CanonicalOrderStatus = typeof ORDER_STATUSES[number];

/** Backend OrderRefundReason (E4); the operator's free-text note is never sent to the App. */
export const ORDER_REFUND_REASON_CODES = [
  "USER_REQUEST",
  "DUPLICATE_PAYMENT",
  "DELIVERY_UNAVAILABLE",
  "ORDER_EXCEPTION",
  "OTHER",
] as const;

export type OrderRefundReasonCode = typeof ORDER_REFUND_REASON_CODES[number];

/** Backend OrderCloseReason (E4): why an order closed as cancelled, expired, failed or charged back. */
export const ORDER_CLOSE_REASON_CODES = [
  "USER_CANCELLED",
  "PAYMENT_TIMEOUT",
  "PAYMENT_NOT_RECEIVED",
  "PAYMENT_AMOUNT_MISMATCH",
  "PAYMENT_DISPUTED",
  // B240: a purchase payment refunded to the App balance closes its unpaid order with this reason.
  "PAYMENT_REFUNDED",
  "DELIVERY_UNAVAILABLE",
  "ORDER_EXCEPTION",
  "OTHER",
] as const;

export type OrderCloseReasonCode = typeof ORDER_CLOSE_REASON_CODES[number];

export interface OrderTrialSettlement {
  /** FULL_TERM_ON_CONVERSION takes its rewards back on refund; older rules keep them. */
  fullTerm: boolean;
  promoDiscountUsdt: number;
  offsetUsdt: number;
  earlyDiscountUsdt: number;
  rewardUsdt: number;
  rewardNex: number;
}

export interface OrderDeviceDelivery {
  activatedDeviceIds: number[];
  inventoryDeviceIds: number[];
  activatedQuantity: number;
  inventoryQuantity: number;
}

export interface CanonicalOrder {
  deviceDelivery?: OrderDeviceDelivery;
  orderNo: string;
  productId: number;
  productNo: string;
  imageUrl?: string;
  productName: string;
  quantity: number;
  subtotalUsdt: number;
  unitPriceUsdt: number;
  discountUsdt: number;
  promotionDiscountUsdt?: string;
  amountUsdt: number | string;
  promotionQuoteId?: string;
  hasPromotionActivity?: boolean;
  paymentMethod: string | null;
  /** What the user actually paid incl. channel and network fees (2-place decimal); absent until the server sends it. */
  paidTotalUsdt?: string;
  paymentStatus: string;
  orderStatus: string;
  activationStatus: string;
  canonicalStatus: CanonicalOrderStatus;
  orderType: string;
  placedAt: number;
  expiresAt: number | null;
  paidAt: number | null;
  activatedAt: number | null;
  refundedAt: number | null;
  refundAmountUsdt: number | null;
  refundChannel: string | null;
  refundBillNo: string | null;
  /** User-visible refund reason; unknown codes are dropped rather than shown raw. */
  refundReasonCode?: OrderRefundReasonCode | null;
  closeReasonCode?: OrderCloseReasonCode | null;
  /** Trial-conversion orders only: checkout discounts and the trial rewards credited. */
  trialSettlement?: OrderTrialSettlement | null;
  dataCenter: string | null;
  tradeinNo: string | null;
  sourceDeviceId: number | null;
  targetDeviceId: number | null;
  targetDeviceInstanceNo: string | null;
  paymentNo?: string | null;
  /** Bundle composition count; a bundle order's quantity is still one order. */
  itemCount: number | null;
  /** Server-authoritative composition, required for every bundle detail. */
  lineItems?: OrderLineItem[] | null;
}

export interface CanonicalOrderList {
  source: "server";
  sourceEnvironment: "PRODUCTION";
  runId: string | null;
  serverCanonical?: true;
  orders: CanonicalOrder[];
  nextCursor?: string | null;
}

export interface CreatedOrder {
  orderNo: string;
  subtotalUsdt: number;
  discountUsdt: number;
  amountUsdt: number;
  voucherId: string | null;
  voucherRedemption: { voucherId: string; grantId: string; status: "REDEEMED"; discountUsdt: number } | null;
  paymentStatus: string;
  orderStatus: string;
  idSource: "server";
}

export interface CancelledOrder {
  orderNo: string;
  orderStatus: "CANCELLED";
  paymentStatus: "CANCELLED";
  serverCanonical: true;
  source: "server";
  sourceEnvironment: "PRODUCTION";
  runId: string;
  idempotent: boolean;
}

export interface PaidOrderReceipt {
  deviceDelivery?: OrderDeviceDelivery;
  orderNo: string;
  paymentNo: string;
  paymentStatus: "PAID";
  orderStatus: "COMPLETED";
  activationStatus: "ACTIVATED" | "INVENTORY";
  canonicalStatus: "activated" | "inventory";
  amountUsdt: number;
  paymentMethod: "WALLET" | "VOUCHER" | "HDPAY_BANK" | "CREGIS_USDT_BSC" | "CREGIS_USDT_ERC20" | "CREGIS_USDT_TRC20";
  paidTotalUsdt?: string;
  walletBalanceAfterUsdt: number | null;
  idempotent: boolean;
  serverCanonical: true;
  source: "server";
  sourceEnvironment: "PRODUCTION";
  runId: "";
}

export interface CreateOrderRequest {
  productNo: string;
  quantity: number;
  voucherId?: string | null;
  idempotencyKey: string;
}

export type OrderCreateCommand =
  | { status: "PROCESSING" | "NOT_FOUND" | "UNKNOWN" }
  | { status: "FAILED"; code: number; message: string }
  | { status: "SUCCEEDED"; orderNo: string; canonicalStatus: string | null };

export interface OrderApi {
  list(beforeOrderNo?: string | null, pageSize?: number): Promise<CanonicalOrderList>;
  readList<T>(beforeOrderNo: string | null, pageSize: number, parse: (payload: unknown) => T): Promise<T>;
  listRetryNotBefore(beforeOrderNo?: string | null, pageSize?: number): number;
  listDenial(): unknown;
  captureListRead(): () => boolean;
  create(request: CreateOrderRequest & { expectedAmountUsdt: string }): Promise<CreatedOrder>;
  createCommand(idempotencyKey: string): Promise<OrderCreateCommand>;
  cancel(orderNo: string, idempotencyKey: string): Promise<CancelledOrder>;
  hide(orderNo: string, idempotencyKey: string): Promise<void>;
  pay(orderNo: string, idempotencyKey: string, authorization?: import('./payment-password-api').PaymentPasswordAuthorization): Promise<PaidOrderReceipt>;
}

const STATUS_SET = new Set<string>(ORDER_STATUSES);
let currentRuntimeRevision = 0;
export type RuntimeRevisionReason = "authority" | "catalog";
const runtimeRevisionListeners = new Set<(scope: RuntimeRevisionScope, reason: RuntimeRevisionReason) => void>();

export interface RuntimeRevisionScope {
  runId: null;
  epoch: number;
}

/** Invalidate responses captured before a catalogue or account refresh. */
export function advanceRuntimeRevision(reason: RuntimeRevisionReason | null = null, beforeNotify?: (scope: RuntimeRevisionScope) => void): void {
  currentRuntimeRevision += 1;
  const scope = captureRuntimeRevision();
  // Stamp derived display context after the epoch moves, before observers run.
  beforeNotify?.(scope);
  runtimeRevisionListeners.forEach((listener) => listener(scope, reason ?? "authority"));
}

/** Notify account-scoped stores after a canonical runtime revision changes. */
export function subscribeRuntimeRevision(
  listener: (scope: RuntimeRevisionScope, reason: RuntimeRevisionReason) => void,
): () => void {
  runtimeRevisionListeners.add(listener);
  return () => runtimeRevisionListeners.delete(listener);
}

/** Capture the current canonical runtime revision before a request. */
export function captureRuntimeRevision(): RuntimeRevisionScope {
  return { runId: null, epoch: currentRuntimeRevision };
}

/** Reject a response after the catalogue or account runtime moved on. */
export function isCurrentRuntimeRevision(scope: RuntimeRevisionScope): boolean {
  return scope.epoch === currentRuntimeRevision;
}

function invalid(): never {
  throw new ApiError({ kind: "protocol", message: "ORDER_RESPONSE_INVALID" });
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function nonEmptyString(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return invalid();
  return value.trim();
}

function trialSettlement(value: unknown): OrderTrialSettlement | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return {
    fullTerm: row.settlementPolicy === "FULL_TERM_ON_CONVERSION",
    promoDiscountUsdt: finiteNumber(row.promoDiscountUsdt ?? 0),
    offsetUsdt: finiteNumber(row.offsetUsdt ?? 0),
    earlyDiscountUsdt: finiteNumber(row.earlyDiscountUsdt ?? 0),
    rewardUsdt: finiteNumber(row.rewardUsdt ?? 0),
    rewardNex: finiteNumber(row.rewardNex ?? 0),
  };
}

function refundReasonCode(value: unknown): OrderRefundReasonCode | null {
  return typeof value === "string" && (ORDER_REFUND_REASON_CODES as readonly string[]).includes(value)
    ? value as OrderRefundReasonCode : null;
}

function closeReasonCode(value: unknown): OrderCloseReasonCode | null {
  return typeof value === "string" && (ORDER_CLOSE_REASON_CODES as readonly string[]).includes(value)
    ? value as OrderCloseReasonCode : null;
}

function nullableString(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return nonEmptyString(value);
}

function finiteNumber(value: unknown, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) return invalid();
  return value;
}

function historyAmount(source: Record<string, unknown>): number | string {
  if (typeof source.promotionQuoteId === 'string' && source.promotionQuoteId.trim()) {
    return promotionDecimal(source.amountUsdt);
  }
  return finiteNumber(source.amountUsdt);
}

function promotionDecimal(value: unknown): string {
  if(typeof value!=='string'||!/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value))return invalid();
  return value;
}

/** Optional fee-inclusive paid total: a decimal string with at most two places. */
function paidTotalUsdt(value: unknown): { paidTotalUsdt?: string } {
  if (value === undefined || value === null) return {};
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(value)) return invalid();
  return { paidTotalUsdt: value };
}

function historyNumber(source: Record<string, unknown>, field: "subtotalUsdt" | "discountUsdt"): number {
  const value=source[field];
  // Promotion overlays encode every total as a decimal string; the settled amount stays exact above.
  return typeof value==='string' && typeof source.promotionQuoteId==='string' && source.promotionQuoteId.trim()
    ? Number(promotionDecimal(value)) : finiteNumber(value);
}

function integer(value: unknown, minimum = 0): number {
  const parsed = finiteNumber(value, minimum);
  if (!Number.isSafeInteger(parsed)) return invalid();
  return parsed;
}

function nullableInteger(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return integer(value, 1);
}

function nullableTimestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return integer(value, 0);
}

function canonicalOrder(value: unknown): CanonicalOrder {
  const source = record(value);
  const status = nonEmptyString(source.canonicalStatus);
  if (!STATUS_SET.has(status)) return invalid();
  const orderType = nonEmptyString(source.orderType);
  let lineItems: OrderLineItem[] | null = null;
  if (orderType.toUpperCase() === "BUNDLE") {
    try {
      lineItems = parseOrderLineItems(source.lineItems);
    } catch {
      return invalid();
    }
  }
  const parsed: CanonicalOrder = {
    orderNo: nonEmptyString(source.orderNo),
    productId: integer(source.productId, 1),
    productNo: nonEmptyString(source.productNo),
    imageUrl: productMediaUrl(source.imageUrl),
    productName: nonEmptyString(source.productName),
    quantity: integer(source.quantity, 1),
    subtotalUsdt: historyNumber(source,"subtotalUsdt"),
    unitPriceUsdt: finiteNumber(source.unitPriceUsdt),
    discountUsdt: historyNumber(source,"discountUsdt"),
    ...(source.promotionDiscountUsdt != null && { promotionDiscountUsdt: promotionDecimal(source.promotionDiscountUsdt) }),
    amountUsdt: historyAmount(source),
    ...(source.promotionQuoteId ? { promotionQuoteId: nonEmptyString(source.promotionQuoteId) } : {}),
    ...(Array.isArray(source.rewards) && { hasPromotionActivity: source.rewards.length > 0 }),
    paymentMethod: nullableString(source.paymentMethod),
    ...paidTotalUsdt(source.paidTotalUsdt),
    paymentStatus: nonEmptyString(source.paymentStatus),
    orderStatus: nonEmptyString(source.orderStatus),
    activationStatus: nonEmptyString(source.activationStatus),
    canonicalStatus: status as CanonicalOrderStatus,
    orderType,
    placedAt: integer(source.placedAt, 0),
    expiresAt: nullableTimestamp(source.expiresAt),
    paidAt: nullableTimestamp(source.paidAt),
    activatedAt: nullableTimestamp(source.activatedAt),
    refundedAt: nullableTimestamp(source.refundedAt),
    refundAmountUsdt: source.refundAmountUsdt === null || source.refundAmountUsdt === undefined
      ? null : finiteNumber(source.refundAmountUsdt),
    refundChannel: nullableString(source.refundChannel),
    refundBillNo: nullableString(source.refundBillNo),
    refundReasonCode: refundReasonCode(source.refundReasonCode),
    closeReasonCode: closeReasonCode(source.closeReasonCode),
    trialSettlement: trialSettlement(source.trialSettlement),
    dataCenter: nullableString(source.dataCenter),
    tradeinNo: nullableString(source.tradeinNo),
    sourceDeviceId: nullableInteger(source.sourceDeviceId),
    targetDeviceId: nullableInteger(source.targetDeviceId),
    targetDeviceInstanceNo: nullableString(source.targetDeviceInstanceNo),
    itemCount: nullableInteger(source.itemCount),
    lineItems,
    ...(source.paymentNo === null || source.paymentNo === undefined
      ? {} : { paymentNo: nonEmptyString(source.paymentNo) }),
  };
  const paymentStatus = parsed.paymentStatus.toUpperCase();
  const orderStatus = parsed.orderStatus.toUpperCase();
  const activationStatus = parsed.activationStatus.toUpperCase();
  const refundFacts = [parsed.refundedAt, parsed.refundAmountUsdt, parsed.refundChannel, parsed.refundBillNo];
  const hasAnyRefundFact = refundFacts.some((value) => value !== null);
  const hasCompleteRefundFacts = parsed.refundedAt !== null
    && parsed.refundAmountUsdt !== null && parsed.refundAmountUsdt > 0
    && parsed.refundChannel !== null && parsed.refundBillNo !== null;
  const coherentStatus = (() => {
    switch (parsed.canonicalStatus) {
      case "placed":
        return paymentStatus === "PENDING" && orderStatus === "PENDING_PAYMENT"
          && activationStatus === "WAITING_PAYMENT" && parsed.paidAt === null
          && parsed.activatedAt === null && parsed.expiresAt !== null
          && parsed.expiresAt > parsed.placedAt;
      case "paid":
        return paymentStatus === "PAID" && orderStatus === "PAID"
          && activationStatus === "WAITING_PROVISIONING" && parsed.paidAt !== null
          && parsed.activatedAt === null;
      case "provisioning":
        return paymentStatus === "PAID" && (orderStatus === "PROCESSING" || orderStatus === "PROVISIONING")
          && activationStatus === "PROVISIONING" && parsed.paidAt !== null
          && parsed.activatedAt === null;
      case "activated":
        return paymentStatus === "PAID" && orderStatus === "COMPLETED"
          && activationStatus === "ACTIVATED" && parsed.paidAt !== null;
      case "inventory": {
        const orderType = parsed.orderType.toUpperCase();
        const validOrderType = orderType === "SINGLE" || orderType === "BUNDLE"
          || (orderType === "CAPACITY_KEEP" && parsed.targetDeviceId !== null)
          || (orderType === "TRADE_IN" && parsed.tradeinNo !== null
              && parsed.sourceDeviceId !== null && parsed.targetDeviceId !== null);
        return validOrderType && paymentStatus === "PAID" && orderStatus === "COMPLETED"
          && activationStatus === "INVENTORY" && parsed.paidAt !== null && parsed.activatedAt === null;
      }
      case "payment_failed":
        return paymentStatus === "FAILED" && orderStatus === "PAYMENT_FAILED"
          && activationStatus === "WAITING_PAYMENT";
      case "expired":
        return paymentStatus === "EXPIRED" && orderStatus === "EXPIRED"
          && activationStatus === "WAITING_PAYMENT";
      case "provisioning_failed":
        return paymentStatus === "PAID" && orderStatus === "PROVISIONING_FAILED"
          && activationStatus === "PROVISIONING_FAILED";
      case "refunded":
        return paymentStatus === "REFUNDED" && orderStatus === "REFUNDED"
          && activationStatus === "REFUNDED" && (!hasAnyRefundFact || hasCompleteRefundFacts);
      case "chargeback":
        return paymentStatus === "CHARGEBACK" && orderStatus === "CHARGEBACK"
          && activationStatus === "DEACTIVATED";
      case "cancelled":
        return paymentStatus === "CANCELLED" && orderStatus === "CANCELLED"
          && activationStatus === "WAITING_PAYMENT";
    }
  })();
  if (!coherentStatus) return invalid();
  const deviceDelivery = parseOrderDeviceDelivery(source);
  return deviceDelivery ? { ...parsed, deviceDelivery } : parsed;
}

function createdOrder(value: unknown): CreatedOrder {
  const source = record(value);
  if (source.idSource !== "server"
      || source.source !== undefined
      || source.sourceEnvironment !== undefined
      || source.runId !== undefined) return invalid();
  const rawRedemption = source.voucherRedemption;
  const redemption = rawRedemption === null || rawRedemption === undefined ? null : record(rawRedemption);
  const voucherRedemption = redemption === null ? null : {
    voucherId: nonEmptyString(redemption.voucherId),
    grantId: nonEmptyString(redemption.grantId),
    status: redemption.status === "REDEEMED" ? "REDEEMED" as const : invalid(),
    discountUsdt: finiteNumber(redemption.discountUsdt),
  };
  const parsed: CreatedOrder = {
    orderNo: nonEmptyString(source.orderNo),
    subtotalUsdt: finiteNumber(source.subtotalUsdt),
    discountUsdt: finiteNumber(source.discountUsdt),
    amountUsdt: finiteNumber(source.amountUsdt),
    voucherId: nullableString(source.voucherId),
    voucherRedemption,
    paymentStatus: nonEmptyString(source.paymentStatus),
    orderStatus: nonEmptyString(source.orderStatus),
    idSource: "server",
  };
  if (parsed.paymentStatus.toUpperCase() !== "PENDING"
      || parsed.orderStatus.toUpperCase() !== "PENDING_PAYMENT") {
    return invalid();
  }
  return parsed;
}

function cancelledOrder(value: unknown): CancelledOrder {
  const source = record(value);
  if (typeof source.orderNo !== "string" || !source.orderNo.trim()
      || source.orderStatus !== "CANCELLED" || source.paymentStatus !== "CANCELLED"
      || typeof source.serverCanonical !== "boolean" || source.serverCanonical !== true
      || source.source !== "server"
      || source.sourceEnvironment !== "PRODUCTION"
      || source.runId !== ""
      || typeof source.idempotent !== "boolean") return invalid();
  return { orderNo: source.orderNo.trim(), orderStatus: "CANCELLED", paymentStatus: "CANCELLED",
    serverCanonical: true, source: "server",
    sourceEnvironment: "PRODUCTION", runId: "",
    idempotent: source.idempotent };
}

function parseOrderDeviceDelivery(source: Record<string, unknown>): OrderDeviceDelivery | undefined {
  const { activatedDeviceIds, inventoryDeviceIds, activatedQuantity, inventoryQuantity } = source;
  if (activatedDeviceIds === undefined && inventoryDeviceIds === undefined
      && activatedQuantity === undefined && inventoryQuantity === undefined) return undefined;
  if (!Array.isArray(activatedDeviceIds) || !Array.isArray(inventoryDeviceIds)) return invalid();
  const activated = activatedDeviceIds.map(value => integer(value, 1));
  const inventory = inventoryDeviceIds.map(value => integer(value, 1));
  const ids = [...activated, ...inventory];
  if (ids.some(id => !Number.isSafeInteger(id)) || new Set(ids).size !== ids.length
      || activatedQuantity !== activated.length || inventoryQuantity !== inventory.length) return invalid();
  return { activatedDeviceIds: activated, inventoryDeviceIds: inventory,
    activatedQuantity: activated.length, inventoryQuantity: inventory.length };
}

export function paidOrderReceipt(value: unknown): PaidOrderReceipt {
  const source = { ...record(value) };
  if ((source.paymentMethod === 'HDPAY_BANK' || source.paymentMethod === 'CREGIS_USDT_BSC' || source.paymentMethod === 'CREGIS_USDT_ERC20' || source.paymentMethod === 'CREGIS_USDT_TRC20') && typeof source.amountUsdt === 'string') {
    if (!/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(source.amountUsdt)) return invalid();
    source.amountUsdt = Number(source.amountUsdt);
  }
  const activationStatus = source.activationStatus;
  if (activationStatus !== "ACTIVATED" && activationStatus !== "INVENTORY") return invalid();
  const canonicalStatus = activationStatus === "ACTIVATED" ? "activated" : "inventory";
  if (source.paymentStatus !== "PAID" || source.orderStatus !== "COMPLETED"
      || source.canonicalStatus !== canonicalStatus
      || source.serverCanonical !== true || source.source !== "server"
      || source.sourceEnvironment !== "PRODUCTION" || source.runId !== "") return invalid();
  const amountUsdt = finiteNumber(source.amountUsdt);
  if (amountUsdt < 0) return invalid();
  const paymentMethod = source.paymentMethod === "UVEL_WALLET" || source.paymentMethod === "WALLET"
    ? "WALLET" : source.paymentMethod === "VOUCHER" ? "VOUCHER"
      : source.paymentMethod === 'HDPAY_BANK' || source.paymentMethod === 'CREGIS_USDT_BSC' || source.paymentMethod === 'CREGIS_USDT_ERC20' || source.paymentMethod === 'CREGIS_USDT_TRC20' ? source.paymentMethod : invalid();
  if ((paymentMethod === "VOUCHER") !== (amountUsdt === 0)) return invalid();
  const walletBalanceAfterUsdt = paymentMethod === "WALLET"
    ? finiteNumber(source.walletBalanceAfterUsdt, -Infinity)
    : source.walletBalanceAfterUsdt === null ? null : invalid();
  const deviceDelivery = parseOrderDeviceDelivery(source);
  if (deviceDelivery && (deviceDelivery.inventoryQuantity > 0) !== (canonicalStatus === "inventory")) return invalid();
  return {
    ...(deviceDelivery && { deviceDelivery }),
    orderNo: nonEmptyString(source.orderNo),
    paymentNo: nonEmptyString(source.paymentNo),
    paymentStatus: "PAID",
    orderStatus: "COMPLETED",
    activationStatus,
    canonicalStatus,
    amountUsdt,
    paymentMethod,
    ...paidTotalUsdt(source.paidTotalUsdt),
    walletBalanceAfterUsdt,
    idempotent: typeof source.idempotent === "boolean" ? source.idempotent : invalid(),
    serverCanonical: true,
    source: "server",
    sourceEnvironment: "PRODUCTION",
    runId: "",
  };
}

function orderListPath(beforeOrderNo: string | null, pageSize: number): string {
  const cursor = beforeOrderNo?.trim();
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return invalid();
  return `/api/orders?${cursor ? `beforeOrderNo=${encodeURIComponent(cursor)}&` : ""}pageSize=${pageSize}`;
}

export function createOrderApi(client: ApiClient, mode: ApiEnvironment = "prod", mayRead = () => true): OrderApi {
  const denial = shallowRef<{ account: ReturnType<typeof remoteAccountScope.snapshot>; cause: unknown }>();
  let denialRevision = 0;
  subscribeRuntimeRevision((_scope, reason) => {
    if (reason !== "authority") return;
    denialRevision += 1;
    denial.value = undefined;
  });
  const listDenial = () => {
    const rejected = denial.value;
    return rejected && remoteAccountScope.isCurrent(rejected.account) ? rejected.cause : undefined;
  };
  const listRetryNotBefore = (cursor: string | null = null, pageSize = 20) =>
    client.readCooldownUntil?.(orderListPath(cursor, pageSize)) ?? 0;
  const captureListRead = () => {
    const account = remoteAccountScope.snapshot();
    const revision = denialRevision;
    const allowed = !listDenial();
    return () => allowed && remoteAccountScope.isCurrent(account) && revision === denialRevision && !listDenial();
  };
  async function readList<T>(cursor: string | null, pageSize: number, parse: (payload: unknown) => T): Promise<T> {
    if (!mayRead()) throw new ApiError({ kind: "auth", message: "ORDER_LIST_READ_SUPERSEDED" });
    const rejected = listDenial();
    if (rejected && (cursor !== null || pageSize !== 20)) throw rejected;
    const account = remoteAccountScope.snapshot();
    const revision = denialRevision;
    const sessionGuard = client.captureSessionGuard?.();
    const isCurrent = () => remoteAccountScope.isCurrent(account) && revision === denialRevision;
    const checkCurrent = () => {
      sessionGuard?.();
      if (!isCurrent()) throw new ApiError({ kind: "auth", message: "ORDER_LIST_READ_SUPERSEDED" });
    };
    let payload: unknown;
    try {
      payload = await client.request({
        path: orderListPath(cursor, pageSize),
        beforeAuthRetry: () => {
          checkCurrent();
          if (!mayRead()) throw new ApiError({ kind: "auth", message: "ORDER_LIST_READ_SUPERSEDED" });
        },
      });
    } catch (cause) {
      checkCurrent();
      if (isReadRefusal(cause)) {
        denialRevision += 1;
        denial.value = { account, cause };
      } else if (rejected) denial.value = undefined;
      throw cause;
    }
    checkCurrent();
    const result = parse(payload);
    if (rejected) denial.value = undefined;
    return result;
  }

  return {
    listDenial, captureListRead, listRetryNotBefore, readList,
    async list(beforeOrderNo = null, pageSize = 20): Promise<CanonicalOrderList> {
      return readList(beforeOrderNo, pageSize, value => {
        const payload = record(value);
        if (!Array.isArray(payload.orders)) return invalid();
        const source = nonEmptyString(payload.source);
        const sourceEnvironment = nonEmptyString(payload.sourceEnvironment);
        const rawRunId = payload.runId;
        if (payload.serverCanonical !== true) return invalid();
        const production = (mode === "dev" || mode === "prod")
          && source === "server" && sourceEnvironment === "PRODUCTION"
          && (rawRunId === null || rawRunId === undefined);
        if (!production) return invalid();
        return {
          source: "server",
          sourceEnvironment: "PRODUCTION",
          runId: null,
          serverCanonical: true,
          nextCursor: nullableString(payload.nextCursor),
          orders: payload.orders.map(canonicalOrder),
        };
      });
    },

    async create(request): Promise<CreatedOrder> {
      const productNo = request.productNo.trim();
      if (!productNo || !Number.isSafeInteger(request.quantity) || request.quantity < 1
          || !request.idempotencyKey.trim()) {
        return invalid();
      }
      return createdOrder(await client.request<unknown>({
        method: "POST",
        path: "/api/orders",
        idempotencyKey: request.idempotencyKey,
        body: {
          productNo,
          quantity: request.quantity,
          voucherId: request.voucherId ?? null,
          expectedAmountUsdt: request.expectedAmountUsdt,
        },
      }));
    },

    async createCommand(idempotencyKey): Promise<OrderCreateCommand> {
      // Match the write endpoint's Java String.trim() key rules.
      const key = idempotencyKey.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, "");
      if (!key || key.length > 128) return invalid();
      const notFound = { status: 404, code: 404, message: "ORDER_CREATE_COMMAND_NOT_FOUND" };
      try {
        return await client.request<OrderCreateCommand>({
          path: "/api/orders/commands",
          idempotencyKey: key,
          acceptedResponses: [notFound],
          parseResponseData(value, status): OrderCreateCommand {
            const payload = record(value);
            if (payload.idempotencyKey !== key) return invalid();
            if (status === 404 && payload.status === "NOT_FOUND" && payload.canRetrySameKey === true) {
              return { status: "NOT_FOUND" };
            }
            if (status !== 200 || payload.operation !== "ORDER_CREATE" || payload.canRetrySameKey !== false) return invalid();
            if ((payload.status === "PROCESSING" || payload.status === "UNKNOWN") && payload.order === null && payload.error === null) {
              return { status: payload.status };
            }
            if (payload.status === "FAILED" && payload.order === null) {
              const failure = record(payload.error);
              const code = integer(failure.code, 400);
              if (code > 599) return invalid();
              return { status: "FAILED", code, message: nonEmptyString(failure.message) };
            }
            if (payload.status === "SUCCEEDED" && payload.error === null) {
              const order = record(payload.order);
              nonEmptyString(order.orderStatus);
              return { status: "SUCCEEDED", orderNo: nonEmptyString(order.orderNo), canonicalStatus: nullableString(order.canonicalStatus) };
            }
            return invalid();
          },
        });
      } catch (error) {
        if (error instanceof ApiError && error.kind === "http" && error.status === 404 && error.message !== notFound.message) {
          return { status: "UNKNOWN" };
        }
        throw error;
      }
    },

    async cancel(orderNo, idempotencyKey): Promise<CancelledOrder> {
      const denied = listDenial();
      if (denied) throw denied;
      const normalized = orderNo.trim();
      if (!normalized || !idempotencyKey.trim()) return invalid();
      return cancelledOrder(await client.request<unknown>({
        method: "POST",
        path: `/api/orders/${encodeURIComponent(normalized)}/cancel`,
        idempotencyKey,
        retryAfterAuth: false,
      }));
    },

    async hide(orderNo, idempotencyKey): Promise<void> {
      const denied = listDenial();
      if (denied) throw denied;
      const normalized = orderNo.trim();
      if (!normalized || !idempotencyKey.trim()) return invalid();
      const result = record(await client.request<unknown>({
        method: "POST",
        path: `/api/app/orders/${encodeURIComponent(normalized)}/hide`,
        idempotencyKey,
      }));
      if (result.orderNo !== normalized || result.hidden !== true) return invalid();
    },

    async pay(orderNo, idempotencyKey, authorization): Promise<PaidOrderReceipt> {
      const denied = listDenial();
      if (denied) throw denied;
      const normalized = orderNo.trim();
      if (!normalized || !idempotencyKey.trim()) return invalid();
      const parsed = paidOrderReceipt(await client.request<unknown>({
        method: "POST",
        path: `/api/orders/${encodeURIComponent(normalized)}/pay`,
        idempotencyKey,
        body: authorization,
        retryAfterAuth: false,
      }));
      if (parsed.orderNo !== normalized) return invalid();
      return parsed;
    },
  };
}
