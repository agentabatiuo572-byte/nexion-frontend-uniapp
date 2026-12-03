import { invalidateBeforePassiveTabRead } from "@/lib/passive-tab-read";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import { isHttpReadRateLimit, isTransientReadFailure } from "@/lib/remote-read-failure";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
/**
 * Ported from Nexion-prototype/lib/store/orders.ts
 * (zustand persist → Pinia + uni storage).
 *
 * Unified 4-stage flow for every product (UVELBox tiers + Cloud Share).
 * No shipping fiction — every device is platform-hosted in our DC, so the
 * only meaningful states are: order placed → paid → DC provisioning → live.
 *
 * ⚠️ MOCK STATE MACHINE — INCOMPLETE FOR PRODUCTION
 * Missing terminal states a real platform needs (payment_failed / expired /
 * refunded / chargeback / provisioning_failed) collapse into `cancelled` here.
 * Production: state machine + transitions live on server; client receives
 * canonical state via `GET /api/orders/:id` (no client state inference).
 */

import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { useApp } from "./app";
import type { DeviceKind } from "./types";
import { normalizeAccountKey } from "./account-cloud";
import { createAccountRowCommit } from "./account-scoped-storage";
import { beginOrderAction,clearOrderAction,readOrderAction } from '@/lib/order-command-fence';
import { ApiError, asApiError,isApiRefusal,isSettledRejection } from '@/api/errors';
import { orderApi, remoteApiEnabled } from "@/api/runtime";
import type { CanonicalOrder, CanonicalOrderStatus, OrderCloseReasonCode, OrderDeviceDelivery, OrderRefundReasonCode, RuntimeRevisionReason } from "@/api/order-api";
import type { OrderLineItem } from "@/lib/order-line-items";
import {
  captureRuntimeRevision,
  isCurrentRuntimeRevision,
  subscribeRuntimeRevision,
} from "@/api/order-api";

/** Server status is rendered verbatim in remote mode; no terminal outcome is collapsed into cancellation. */
export type OrderStatus = CanonicalOrderStatus;

export interface OrderTimelineEvent {
  status: OrderStatus;
  ts: number;
  note?: string;
}

export interface Order {
  id: string;               // ORD-20260516-1234
  productId: Exclude<DeviceKind, "phone">;
  imageUrl?: string;
  productName: string;
  quantity: number;
  /** Number of products represented by a canonical bundle order. */
  itemCount?: number;
  /** Structured server SKU lines; present for canonical bundle orders. */
  lineItems?: OrderLineItem[];
  /** Server-calculated sum of every line item before discounts. */
  subtotal: number;
  unitPrice: number;        // USDT
  discount: number;         // USDT (voucher)
  promotionDiscountUsdt?: string;
  /** FEAT-DEV02 旧机抵扣(USDT)——仅结算抵减,永不入余额;服务端同事务复算。 */
  tradeInCredit?: number;
  /** 被下架抵扣的旧设备 id(履约与审计追溯用)。 */
  tradeInDeviceId?: string;
  /** FEAT-TRIAL02 试用转化促销折扣(USDT)——与代金券分列,order-detail 分行展示。 */
  promoDiscountUSD?: number;
  /** FEAT-TRIAL02 试用抵扣金(USDT)——仅结算抵减;服务端在同一订单事务里复算并 convert。 */
  trialOffsetUSD?: number;
  /** FEAT-TRIAL05 早购立减(USDT)。 */
  earlyDiscountUSD?: number;
  /** 试用转购购后到账的 USDT / UVT 奖励;fullTerm 订单退款时随退款收回。 */
  trialReward?: { usdt: number; nex: number; reversedOnRefund: boolean };
  total: number | string;   // Promoted history preserves the server's exact decimal string.
  /** Server-reported amount actually paid incl. channel and network fees. */
  paidTotal?: string;
  promotionQuoteId?: string;
  hasPromotionActivity?: boolean;
  orderType?: string;
  paymentMethod: string;    // "usdt-trc20" etc
  status: OrderStatus;
  deviceDelivery?: OrderDeviceDelivery;
  placedAt: number;
  expiresAt?: number;
  paidAt?: number;
  activatedAt?: number;
  refundedAt?: number;
  refundAmountUsdt?: number;
  refundChannel?: string;
  refundBillNo?: string;
  refundReasonCode?: OrderRefundReasonCode;
  closeReasonCode?: OrderCloseReasonCode;
  timeline: OrderTimelineEvent[];
  deviceId?: string;        // the spawned device id once activated
  /** Canonical server data-center; null means the location is not known. */
  dataCenter: string | null;
}

export interface CreateOrderInput {
  productId: Order["productId"];
  productName: string;
  unitPrice: number;
  paymentMethod: string;
  discount?: number;
  tradeInCredit?: number;
  tradeInDeviceId?: string;
  promoDiscountUSD?: number;
  trialOffsetUSD?: number;
}

// 旧设备级单键 "nexgrid-orders-v4" 废弃(存量无账号归属,mock 可重建);订单按账号分行。
const ACCOUNTS_KEY = "nexgrid-orders-accounts-v1"; // { [accountKey]: { orders: Order[] } }

function genOrderId(): string {
  const yyyymmdd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const seq = Math.floor(1000 + Math.random() * 9000);
  return `ORD-${yyyymmdd}-${seq}`;
}

const TIMELINE: OrderStatus[] = ["placed", "paid", "provisioning", "activated"];

export function timelineFor(_productId: Order["productId"]): OrderStatus[] {
  return TIMELINE;
}

function pickDataCenter(productId: Order["productId"]): Order["dataCenter"] {
  // UVELRack (P1/P2) lives in Frankfurt, everything else in Singapore.
  return productId === "stellarrack-p1" || productId === "stellarrack-p2"
    ? "Frankfurt DC"
    : "Singapore DC";
}

function statusNote(next: OrderStatus, dc: Order["dataCenter"]): string | undefined {
  switch (next) {
    case "provisioning":
      return `Allocating rack slot in ${dc}…`;
    case "activated":
      return "Device live · joined UVEL network";
    default:
      return undefined;
  }
}

type OrdersRow = { orders: Order[] };
function parseOrdersRow(raw: unknown): OrdersRow {
  const row = raw as { orders?: unknown } | null;
  const parsed = row && Array.isArray(row.orders) ? (row.orders as Order[]) : [];
  return { orders: parsed.map((order) => ({
    ...order,
    subtotal: Number.isFinite(order.subtotal) ? order.subtotal : order.unitPrice * order.quantity,
  })) };
}

// app store optional device-CRUD surface — these actions land on useApp when the
// store/me/devices pages are ported (PORT-LEDGER app store block step 4). Until
// then this typed view lets advanceOrder() compile and degrade gracefully: the
// order still advances to "activated", just without spawning a Device.
type DeviceSpawnApp = {
  addDevice?: (kind: DeviceKind, options?: { paidPriceUsdt?: number }) => string | null;
  activateDevice?: (id: string, reservedSlots?: number) => boolean;
  discardSpawnedDevice?: (id: string) => boolean;
  devices: { id: string; activatedAt?: number | null }[];
};

export interface RemoteOrderFirstPage {
  visible: Order[];
  orders: Order[];
  canonicalOrders: CanonicalOrder[];
  nextCursor: string | null;
  filteredEmpty: boolean;
  isCurrent: () => boolean;
}

type ReadOptions = { recoverDenied?: boolean; fresh?: boolean };
type LookupOptions = ReadOptions & { firstPage?: RemoteOrderFirstPage };

export const useOrders = defineStore("orders", () => {
  // 账号维度。boot 期落 "default";账号确定后由 lib/account-scope 的
  // rebindAccountScopedStores 统一重绑(P-031 store 不互 import)。
  let boundKey = "default";
  // Any in-flight server response is scoped to this binding generation. A logout
  // or account switch must not project the prior account into the new session.
  let boundEpoch = 0;
  let refreshGeneration = 0;
  // Pages that begin their own scoped reads during session restore must be able
  // to observe the authoritative rebind. `boundKey` remains a plain closure
  // for request fences; this mirror is read-only reactive UI state.
  const boundAccountKey = ref("default");
  const boundAccountRevision = ref(0);
  const orders = ref<Order[]>([]);
  const visibleOrders = computed(() => orders.value.filter(order => isVisibleUsdtNetwork(order.paymentMethod)));
  const nextCursor = ref<string | null>(null);
  const loadingMore = ref(false);
  const failedOrderReadbacks = ref(new Map<string, string | null>());
  const lookupRateLimits = new Map<string, string>();
  const cardReadbacks = new Map<string, Promise<void>>();
  const orderLookups = new Map<string, Promise<OrderLookup>>();
  const remoteListDenial = computed(orderApi.listDenial);
  const remoteListDenied = computed(() => Boolean(remoteListDenial.value));
  const remoteListAsOf = ref<number | null>(null);
  const remoteListLoading = ref(false);
  const remoteListError = shallowRef<unknown>();
  const remoteListFailed = computed(() => !remoteListDenied.value && isTransientReadFailure(remoteListError.value));
  const listRetryNotBefore = () => orderApi.listRetryNotBefore();
  const moreRetryNotBefore = () => nextCursor.value ? orderApi.listRetryNotBefore(nextCursor.value) : 0;
  const lookupRetryNotBefore = (id: string) => {
    const cursor = lookupRateLimits.get(id);
    return Math.max(listRetryNotBefore(), cursor ? orderApi.listRetryNotBefore(cursor) : 0);
  };
  const cardRetryNotBefore = (cursor: string | null) =>
    Math.max(orderApi.listRetryNotBefore(null, 100), orderApi.listRetryNotBefore(cursor, 100));
  const readbacksRetryNotBefore = () => failedOrderReadbacks.value.size
    ? Math.min(...[...failedOrderReadbacks.value.values()].map(cardRetryNotBefore)) : 0;
  let firstPageRead: Promise<RemoteOrderFirstPage | null> | null = null;

  function invalidateOrdersForRuntimeChange(_scope: unknown, reason: RuntimeRevisionReason) {
    if (!remoteApiEnabled) return;
    refreshGeneration += 1;
    firstPageRead = null;
    orderLookups.clear();
    remoteListLoading.value = false;
    loadingMore.value = false;
    if (reason === "authority") clearRemoteList();
  }
  const unsubscribeCommerceRun = subscribeRuntimeRevision(invalidateOrdersForRuntimeChange);
  onScopeDispose(unsubscribeCommerceRun);

  /**
   * 🔴 落盘走 CAS 提交器(与 pending-checkout / deposits 同款),不再整行覆盖写(审计 R10 P0):
   * H5 多标签页各持一份内存副本、永久不同步,覆盖写 = 后写者用陈旧数组抹掉别的标签页刚落盘的已付款订单
   * (钱按增量合并保住了,单却没了 → 履约永不发生)。每次变更在**磁盘最新行**上 apply,提交结果 sync 回内存。
   * 远端档不落本地盘(状态归服务端):提交器不建、不读。
   */
  const rows = createAccountRowCommit<OrdersRow>({
    tableKey: ACCOUNTS_KEY,
    parse: parseOrdersRow,
    snapshot: () => ({ orders: orders.value }),
    sync: (row) => { orders.value = row.orders; },
  });

  /** 在磁盘最新行上改订单列表;返回提交是否成功(前置不成立 / 写失败都是 false,内存已按提交器语义处理)。 */
  function commitOrders(apply: (cur: Order[]) => Order[] | null): boolean {
    if (remoteApiEnabled) return false;
    return rows.commit((cur) => {
      const next = apply(cur.orders);
      return next ? { next: { orders: next }, result: true as const } : null;
    }).ok;
  }

  /** 账号切换重绑:装载该账号的订单行。 */
  function bindAccount(rawAccountKey: string) {
    boundKey = normalizeAccountKey(rawAccountKey);
    boundEpoch += 1;
    boundAccountKey.value = boundKey;
    boundAccountRevision.value += 1;
    refreshGeneration += 1;
    clearRemoteList();
    if (!remoteApiEnabled) orders.value = rows.bind(boundKey)?.orders ?? [];
  }
  bindAccount(boundKey); // boot 期先挂 "default";账号确定后由 rebindAccountScopedStores 重绑

  function fromCanonical(row: CanonicalOrder): Order {
    const status: OrderStatus = row.canonicalStatus;
    const timeline: OrderTimelineEvent[] = [{ status: "placed", ts: row.placedAt }];
    if (row.paidAt != null) timeline.push({ status: "paid", ts: row.paidAt });
    if (status === "provisioning") timeline.push({ status, ts: row.paidAt ?? row.placedAt });
    if (row.activatedAt != null) timeline.push({ status: "activated", ts: row.activatedAt });
    if (!["placed", "paid", "provisioning", "activated"].includes(status)) {
      timeline.push({ status, ts: row.refundedAt ?? row.activatedAt ?? row.paidAt ?? row.placedAt });
    }
    return {
      id: row.orderNo,
      productId: row.productNo as Order["productId"],
      imageUrl: row.imageUrl,
      productName: row.productName,
      quantity: row.quantity,
      ...(row.itemCount != null && { itemCount: row.itemCount }),
      ...(row.lineItems != null && { lineItems: row.lineItems }),
      subtotal: row.subtotalUsdt,
      unitPrice: row.unitPriceUsdt,
      discount: row.tradeinNo || row.trialSettlement ? 0 : row.discountUsdt,
      ...(row.promotionDiscountUsdt !== undefined && { promotionDiscountUsdt: row.promotionDiscountUsdt }),
      ...(row.trialSettlement && {
        ...(row.trialSettlement.promoDiscountUsdt > 0 && { promoDiscountUSD: row.trialSettlement.promoDiscountUsdt }),
        ...(row.trialSettlement.offsetUsdt > 0 && { trialOffsetUSD: row.trialSettlement.offsetUsdt }),
        ...(row.trialSettlement.earlyDiscountUsdt > 0 && { earlyDiscountUSD: row.trialSettlement.earlyDiscountUsdt }),
        trialReward: { usdt: row.trialSettlement.rewardUsdt, nex: row.trialSettlement.rewardNex, reversedOnRefund: row.trialSettlement.fullTerm },
      }),
      ...(row.tradeinNo && { tradeInCredit: row.discountUsdt, tradeInDeviceId: String(row.sourceDeviceId) }),
      total: row.amountUsdt,
      ...(row.paidTotalUsdt !== undefined && { paidTotal: row.paidTotalUsdt }),
      ...(row.promotionQuoteId && { promotionQuoteId: row.promotionQuoteId }),
      hasPromotionActivity: row.hasPromotionActivity,
      orderType: row.orderType,
      paymentMethod: row.paymentMethod ?? "wallet",
      status,
      ...(row.deviceDelivery && { deviceDelivery: row.deviceDelivery }),
      placedAt: row.placedAt,
      ...(row.expiresAt != null && { expiresAt: row.expiresAt }),
      ...(row.paidAt != null && { paidAt: row.paidAt }),
      ...(row.activatedAt != null && { activatedAt: row.activatedAt }),
      ...(row.refundedAt != null && { refundedAt: row.refundedAt }),
      ...(row.refundAmountUsdt != null && { refundAmountUsdt: row.refundAmountUsdt }),
      ...(row.refundChannel != null && { refundChannel: row.refundChannel }),
      ...(row.refundBillNo != null && { refundBillNo: row.refundBillNo }),
      ...(row.refundReasonCode != null && { refundReasonCode: row.refundReasonCode }),
      ...(row.closeReasonCode != null && { closeReasonCode: row.closeReasonCode }),
      ...(row.targetDeviceId != null && { deviceId: String(row.targetDeviceId) }),
      timeline,
      dataCenter: row.dataCenter,
    };
  }

  function clearRemoteList() {
    orders.value = [];
    nextCursor.value = null;
    remoteListAsOf.value = null;
    remoteListError.value = undefined;
    remoteListLoading.value = false;
    loadingMore.value = false;
    firstPageRead = null;
    failedOrderReadbacks.value.clear();
    lookupRateLimits.clear();
    cardReadbacks.clear();
    orderLookups.clear();
  }
  watch(remoteListDenial, denied => {
    if (!denied) return;
    invalidateBeforePassiveTabRead("orders");
    // Keep the running permission request joinable until it settles.
    const pending = firstPageRead;
    clearRemoteList();
    firstPageRead = pending;
  }, { flush: "sync" });

  function refreshRemote({ recoverDenied = false, fresh = false }: ReadOptions = {}): Promise<RemoteOrderFirstPage | null> {
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !foregroundReadAllowed()
      || (remoteListDenied.value && !recoverDenied)) return Promise.resolve(null);
    if (firstPageRead && (!fresh || remoteListDenied.value)) return firstPageRead;
    if (Date.now() < listRetryNotBefore()) {
      if (!remoteListDenied.value && !remoteListFailed.value) {
        remoteListError.value = new ApiError({ kind: "http", status: 429, message: "ORDER_LIST_COOLDOWN" });
      }
      return Promise.resolve(null);
    }
    invalidateBeforePassiveTabRead("orders");
    const requestBoundKey = boundKey;
    const requestEpoch = boundEpoch;
    const requestGeneration = ++refreshGeneration;
    loadingMore.value = false;
    const requestRunScope = captureRuntimeRevision();
    const current = () => boundKey === requestBoundKey && boundEpoch === requestEpoch
      && requestGeneration === refreshGeneration
      && isCurrentRuntimeRevision(requestRunScope);
    remoteListLoading.value = true;
    const read = orderApi.list(null, 20, recoverDenied).then(canonical => {
      if (!current() || remoteListDenied.value) return null;
      const readCurrent = orderApi.captureListRead();
      const firstPage = canonical.orders.map(fromCanonical);
      const visible = firstPage.filter(order => isVisibleUsdtNetwork(order.paymentMethod));
      orders.value = firstPage;
      nextCursor.value = canonical.nextCursor ?? null;
      remoteListAsOf.value = Date.now();
      remoteListError.value = undefined;
      return { visible, orders: firstPage, canonicalOrders: canonical.orders, nextCursor: nextCursor.value, filteredEmpty: firstPage.length > 0 && visible.length === 0,
        isCurrent: () => current() && readCurrent() };
    }).catch(error => {
      if (!current() || error?.message === "ORDER_LIST_READ_SUPERSEDED") return null;
      if (!remoteListDenied.value) remoteListError.value = error;
      throw error;
    }).finally(() => {
      if (firstPageRead !== read) return;
      firstPageRead = null;
      remoteListLoading.value = false;
    });
    firstPageRead = read;
    return read;
  }

  async function loadMoreRemote() {
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !foregroundReadAllowed()
      || remoteListDenied.value || remoteListLoading.value || loadingMore.value || !nextCursor.value
      || Date.now() < moreRetryNotBefore()) return;
    const cursor = nextCursor.value;
    const requestBoundKey = boundKey;
    const requestEpoch = boundEpoch;
    const requestGeneration = refreshGeneration;
    const sourceCurrent = orderApi.captureListRead();
    const requestRunScope = captureRuntimeRevision();
    const isCurrent = () => boundKey === requestBoundKey && boundEpoch === requestEpoch
      && requestGeneration === refreshGeneration
      && isCurrentRuntimeRevision(requestRunScope) && sourceCurrent();
    loadingMore.value = true;
    try {
      const canonical = await orderApi.list(cursor, 20);
      if (!isCurrent()) return;
      if (canonical.nextCursor === cursor) {
        nextCursor.value = null;
        throw new Error("ORDER_LIST_CURSOR_NOT_ADVANCING");
      }
      const known = new Set(orders.value.map((order) => order.id));
      orders.value = [
        ...orders.value,
        ...canonical.orders.map(fromCanonical).filter((order) => !known.has(order.id)),
      ];
      nextCursor.value = canonical.nextCursor ?? null;
      return isCurrent;
    } finally {
      if (isCurrent()) loadingMore.value = false;
    }
  }

  /** Reconcile a card already on screen without resetting the list's pagination. */
  function reconcileRemoteOrder(id: string, stillCurrent: () => boolean, fresh = true): Promise<void> {
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !stillCurrent() || remoteListDenied.value) return Promise.resolve();
    const queued = failedOrderReadbacks.value.get(id) ?? null;
    if (!foregroundReadAllowed() || Date.now() < cardRetryNotBefore(queued)) {
      if (getById(id)) failedOrderReadbacks.value.set(id, queued);
      return Promise.resolve();
    }
    const pending = cardReadbacks.get(id);
    if (!fresh && pending) return pending;
    const read: Promise<void> = readBackOrder(id, () => stillCurrent() && cardReadbacks.get(id) === read)
      .finally(() => { if (cardReadbacks.get(id) === read) cardReadbacks.delete(id); });
    cardReadbacks.set(id, read);
    return read;
  }

  async function readBackOrder(id: string, stillCurrent: () => boolean): Promise<void> {
    if (!getById(id)) { failedOrderReadbacks.value.delete(id); return; }
    const requestEpoch = boundEpoch;
    const sourceCurrent = orderApi.captureListRead();
    const current = () => boundEpoch === requestEpoch && sourceCurrent() && stillCurrent();
    const visited = new Set<string>();
    let cursor: string | null = null;
    try {
      do {
        const page: Awaited<ReturnType<typeof orderApi.list>> = await orderApi.list(cursor, 100);
        if (!current()) return;
        const order = page.orders.find(row => row.orderNo === id);
        if (order) {
          orders.value = orders.value.map(previous => previous.id === id ? fromCanonical(order) : previous);
          break;
        }
        cursor = page.nextCursor ?? null;
        if (!cursor || visited.has(cursor)) break;
        visited.add(cursor);
        if (!foregroundReadAllowed() || Date.now() < cardRetryNotBefore(cursor)) {
          failedOrderReadbacks.value.set(id, cursor);
          return;
        }
      } while (cursor);
      failedOrderReadbacks.value.delete(id);
    } catch (cause) {
      if (!current()) return;
      if (isTransientReadFailure(cause)) failedOrderReadbacks.value.set(id, cursor);
      throw cause;
    }
  }

  async function retryOrderReadbacks(stillVisible: () => boolean): Promise<boolean> {
    if (!protectedReadReady(boundKey) || !stillVisible() || remoteListDenied.value) return false;
    const ready = [...failedOrderReadbacks.value].filter(([, cursor]) => Date.now() >= cardRetryNotBefore(cursor));
    if (!ready.length) return false;
    await Promise.allSettled(ready.map(([id]) => reconcileRemoteOrder(id, stillVisible, false)));
    return true;
  }

  /** A null lookup was invalidated or incomplete. Only a current, exhausted lookup confirms absence. */
  type OrderLookup = { order: Order | undefined; canonicalOrder?: CanonicalOrder; isCurrent: () => boolean } | null;
  function lookupRemoteOrder(id: string, options: LookupOptions = {}): Promise<OrderLookup> {
    const inFlight = orderLookups.get(id);
    if (inFlight && !options.fresh && !options.firstPage) return inFlight;
    const read = readOrder(id, options).finally(() => {
      if (orderLookups.get(id) === read) orderLookups.delete(id);
    });
    orderLookups.set(id, read);
    return read;
  }

  async function readOrder(id: string, options: LookupOptions): Promise<OrderLookup> {
    if (!remoteApiEnabled) return { order: getById(id), isCurrent: () => true };
    if (!options.firstPage && Date.now() < (remoteListDenied.value ? listRetryNotBefore() : lookupRetryNotBefore(id))) return null;
    const first = options.firstPage ?? await refreshRemote(options);
    if (!first?.isCurrent()) return null;
    const { isCurrent } = first;
    let order = first.orders.find(row => row.id === id);
    let canonicalOrder = first.canonicalOrders.find(row => row.orderNo === id);
    let cursor = first.nextCursor;
    const visited = new Set<string>();
    while (!order && cursor) {
      if (!isCurrent() || !foregroundReadAllowed() || visited.has(cursor)) return null;
      if (Date.now() < orderApi.listRetryNotBefore(cursor)) {
        lookupRateLimits.set(id, cursor);
        return null;
      }
      visited.add(cursor);
      const pageCursor = cursor;
      try {
        const page = await orderApi.list(pageCursor);
        if (!isCurrent()) return null;
        canonicalOrder = page.orders.find(row => row.orderNo === id);
        if (canonicalOrder) order = fromCanonical(canonicalOrder);
        cursor = page.nextCursor ?? null;
      } catch (cause) {
        if (isCurrent() && isHttpReadRateLimit(cause)) lookupRateLimits.set(id, pageCursor);
        throw cause;
      }
    }
    lookupRateLimits.delete(id);
    // Preserve the shared manual cursor. Only the sought order enters the cache.
    if (order && !first.orders.some(row => row.id === id)) {
      orders.value = [...orders.value.filter(row => row.id !== id), order];
    }
    return { order, canonicalOrder, isCurrent };
  }

  async function ensureRemoteOrder(id: string, options?: LookupOptions): Promise<Order | undefined> {
    return (await lookupRemoteOrder(id, options))?.order;
  }

  async function cancelOrderRemoteResult(id: string): Promise<'cancelled' | 'payment-in-progress' | 'unconfirmed'> {
    if (!remoteApiEnabled) return cancelOrder(id) ? 'cancelled' : 'unconfirmed';
    if (remoteListDenied.value) return 'unconfirmed';
    const sourceCurrent = orderApi.captureListRead();
    const requestBoundKey = boundKey;
    const requestEpoch = boundEpoch;
    const requestRunScope = captureRuntimeRevision();
    const sameAccount = () => boundKey === requestBoundKey && boundEpoch === requestEpoch;
    const isCurrent = () => sameAccount() && isCurrentRuntimeRevision(requestRunScope) && sourceCurrent();
    const result = () => orders.value.some(item => item.id === id && item.status === 'cancelled') ? 'cancelled' : 'unconfirmed';
    const prior=readOrderAction(requestBoundKey,id);
    if (prior?.kind==='pay') return 'unconfirmed';
    try {
      const action=beginOrderAction(requestBoundKey,'cancel',id,null);
      await orderApi.cancel(id, action.key);
      if (!isCurrent()) return 'unconfirmed';
      const read = await lookupRemoteOrder(id, { fresh: true });
      if (!isCurrent()) return 'unconfirmed';
      if (!read?.isCurrent()) return 'unconfirmed';
      if (orders.value.some(item=>item.id===id&&item.status!=='placed')) clearOrderAction(requestBoundKey,id,action.key);
      return result();
    } catch (error) {
      if (!sameAccount()) return 'unconfirmed';
      if (isApiRefusal(error, 409, 'ORDER_EXTERNAL_PAYMENT_IN_PROGRESS')) {
        clearOrderAction(requestBoundKey, id, `order-cancel:${id}`);
        return 'payment-in-progress';
      }
      if (!isCurrent()) return 'unconfirmed';
      // The command may have committed before the response was lost. Read-back is
      // the only safe result for the UI; never project a local cancellation.
      try {
        if (!(await lookupRemoteOrder(id, { fresh: true }))?.isCurrent()) return 'unconfirmed';
      } catch { return 'unconfirmed'; }
      if (!isCurrent()) return 'unconfirmed';
      const latest=orders.value.find(item=>item.id===id),failure=asApiError(error);
      if (latest && (latest.status!=='placed' || (isSettledRejection(error)
          && !failure.message.startsWith('IDEMPOTENCY_') && (failure.status??0)<500)))
        clearOrderAction(requestBoundKey,id,`order-cancel:${id}`);
      return result();
    }
  }

  async function cancelOrderRemote(id: string): Promise<boolean> {
    return await cancelOrderRemoteResult(id) === 'cancelled';
  }

  /**
   * 建单并落盘。落盘失败 → 内存那条一并撤掉,返回 null:一张只活在内存里的「已付」订单会在刷新时
   * 消失,而调用方此前已经扣款 / 下架旧机 —— 必须让调用方知道并按原路退回,不能静默吞掉。
   */
  function createOrder(input: CreateOrderInput): Order | null {
    return createOrders([input])?.[0] ?? null;
  }

  /**
   * 一批建单 = **一次**落盘:全部进内存后只写一次盘,失败整批撤掉返 null —— 组合购买不存在「前几单落了、
   * 后几单没落」的半执行态(审计 R5 P1:逐单写盘中途失败,整笔退款而已落盘的单子照发设备)。
   */
  function createOrders(inputs: CreateOrderInput[]): Order[] | null {
    if (remoteApiEnabled) throw new Error("REMOTE_ORDER_CREATE_REQUIRES_SERVER_API");
    const batch = inputs.map(buildOrder);
    // 追加在**磁盘最新**列表之上(不是本标签页的内存副本):别的标签页刚建的单不会被本次落盘抹掉。
    return commitOrders((cur) => [...batch.slice().reverse(), ...cur]) ? batch : null;
  }

  function buildOrder(input: CreateOrderInput): Order {
    const {
      productId, productName, unitPrice, paymentMethod,
      discount = 0, tradeInCredit = 0, tradeInDeviceId,
      promoDiscountUSD = 0, trialOffsetUSD = 0,
    } = input;
    const id = genOrderId();
    const now = Date.now();
    const order: Order = {
      id,
      productId,
      productName,
      quantity: 1,
      subtotal: unitPrice,
      unitPrice,
      discount,
      ...(tradeInCredit > 0 && { tradeInCredit, tradeInDeviceId }),
      ...(promoDiscountUSD > 0 && { promoDiscountUSD }),
      ...(trialOffsetUSD > 0 && { trialOffsetUSD }),
      // 阶梯抵扣基数(FEAT-DEV02)吃这个净额:试用抵扣买入的设备,置换基数
      // 一并按实付算,不按目录价虚高。
      total: Math.max(0, +(unitPrice - discount - tradeInCredit - promoDiscountUSD - trialOffsetUSD).toFixed(2)),
      paymentMethod,
      // Resting state right after checkout is "paid"
      status: "paid",
      placedAt: now,
      paidAt: now,
      dataCenter: pickDataCenter(productId),
      timeline: [
        { status: "placed", ts: now, note: "Order received" },
        { status: "paid", ts: now + 1000, note: `Settled via ${paymentMethod}` },
      ],
    };
    return order;
  }

  function advanceOrder(id: string, reservedSlots = 0) {
    // 🔴 闸焊在这里而不是 tickOrders:三个驱动都从这条缝进来 —— App.vue 的 6s 轮询、
    //    订单详情页自己那条 3s 定时器(在 stopBusinessLoops 管辖之外)、下拉刷新
    //    (store/refresh.ts)。逐个驱动加判断必漏掉后两个。
    //    远端模式下履约状态与设备库存都归服务端(GET /api/orders —— orderApi.list 已在用),
    //    这里往前推一步就等于凭空发一台机器:next === "activated" 会 addDevice + activateDevice。
    if (remoteApiEnabled) return;
    const cur = orders.value.find((o) => o.id === id);
    if (!cur || cur.status === "activated" || cur.status === "cancelled") return;
    const idx = TIMELINE.indexOf(cur.status);
    if (idx < 0 || idx >= TIMELINE.length - 1) return;
    const next = TIMELINE[idx + 1];

    // When advancing INTO "activated", spawn the device synchronously so the
    // deviceId can land in the same update — every caller converges on the same
    // wire-into-Earn behaviour. (No-ops cleanly until device CRUD is on useApp.)
    let spawnedDeviceId: string | undefined = cur.deviceId;
    let activationBlocked = false;
    if (next === "activated") {
      const app = useApp() as unknown as DeviceSpawnApp;
      if (!spawnedDeviceId && typeof app.addDevice === "function") {
        if (typeof cur.total !== 'number') return; // Exact remote receipts never enter local fulfillment.
        // FEAT-DEV02:阶梯抵扣基数 = 实付净额(order.total 已扣券与置换抵扣),
        // 不是目录价——否则券/抵扣买入的设备下一跳置换基数被系统性高估。
        spawnedDeviceId = app.addDevice(cur.productId, { paidPriceUsdt: cur.total }) ?? undefined;
        // 生不出设备(落盘失败)= 这一跳不发生:不把幽灵 id 写进订单,下一 tick 整跳重试。
        if (!spawnedDeviceId) return;
      }
      if (spawnedDeviceId && typeof app.activateDevice === "function") {
        const alreadyActive = app.devices.some((d) => d.id === spawnedDeviceId && d.activatedAt !== null);
        activationBlocked = alreadyActive ? false : !app.activateDevice(spawnedDeviceId, reservedSlots);
      }
    }
    const targetStatus = next === "activated" && activationBlocked ? cur.status : next;
    const targetNote = activationBlocked
      ? "Waiting for an empty device slot"
      : statusNote(next, cur.dataCenter);

    // CAS 前置:磁盘上这张单仍是我看到的那一跳(status 相同、还没被别的标签页配上设备)。别的标签页已经推进
    // 过 → 前置不成立 → 本次不写,刚为它生的那台设备撤回(否则两个标签页各发一台);写失败同样撤回、下一 tick 重试。
    const committed = commitOrders((list) => {
      const disk = list.find((o) => o.id === id);
      if (!disk || disk.status !== cur.status || (spawnedDeviceId && !cur.deviceId && disk.deviceId)) return null;
      return list.map((o) =>
        o.id !== id
          ? o
          : {
              ...o,
              status: targetStatus,
              deviceId: spawnedDeviceId ?? o.deviceId,
              activatedAt: targetStatus === "activated" ? Date.now() : o.activatedAt,
              timeline: [
                ...o.timeline,
                { status: targetStatus, ts: Date.now(), note: targetNote },
              ],
            },
      );
    });
    if (!committed && spawnedDeviceId && !cur.deviceId) {
      // 撤回自己的落盘不再追(R5 结构反思:撤销的撤销是无穷回归)。
      const app = useApp() as unknown as DeviceSpawnApp;
      void app.discardSpawnedDevice?.(spawnedDeviceId);
    }
  }

  function markActivated(id: string, deviceId: string): boolean {
    if (remoteApiEnabled) return false;
    return commitOrders((list) => (list.some((o) => o.id === id)
      ? list.map((o) =>
          o.id === id
            ? {
                ...o,
                status: "activated",
                activatedAt: Date.now(),
                deviceId,
                timeline: [
                  ...o.timeline.filter((e) => e.status !== "activated"),
                  {
                    status: "activated",
                    ts: Date.now(),
                    note: "Device live · joined UVEL network",
                  },
                ],
              }
            : o,
        )
      : null));
  }

  // Cancel is allowed ONLY pre-payment ("placed"). Once paid, DC provisioning
  // carries financial + capacity commitments → no self-cancel (server-canonical
  // refund/support flow). No-op on any non-"placed" status.
  function cancelOrder(id: string): boolean {
    // There is no user-facing canonical cancellation command. Remote mode must
    // remain HOLD/pending rather than pretending a local mutation succeeded.
    if (remoteApiEnabled) return false;
    // 前置在磁盘最新行上复核(placed 才可取消);没落盘 = 没取消(刷新后仍是 placed),如实返 false。
    return commitOrders((list) => (list.some((o) => o.id === id && o.status === "placed")
      ? list.map((o) =>
          o.id === id && o.status === "placed"
            ? {
                ...o,
                status: "cancelled",
                timeline: [
                  ...o.timeline,
                  {
                    status: "cancelled",
                    ts: Date.now(),
                    note: "Order cancelled · refund queued",
                  },
                ],
              }
            : o,
        )
      : null));
  }

  function currentAccountKey(): string {
    return boundAccountKey.value;
  }

  /** Reactive monotonic rebind revision for page-local remote readers. */
  function currentAccountBindingRevision(): number {
    return boundAccountRevision.value;
  }

  function getById(id: string): Order | undefined {
    return orders.value.find((o) => o.id === id);
  }

  async function hideExpiredOrder(id: string): Promise<boolean> {
    if (!remoteApiEnabled || remoteListDenied.value || getById(id)?.status !== "expired") return false;
    const requestEpoch = boundEpoch;
    const sourceCurrent = orderApi.captureListRead();
    const currentAccount = () => boundEpoch === requestEpoch && sourceCurrent();
    try {
      await orderApi.hide(id, `order-hide:${id}`);
      if (!currentAccount()) return false;
      // A pre-command list response can still contain the expired row. Keep the
      // current cursor: the server accepts an owned order even after it is hidden.
      refreshGeneration += 1;
      firstPageRead = null;
      remoteListLoading.value = false;
      loadingMore.value = false;
      orders.value = orders.value.filter(order => order.id !== id || order.status !== "expired");
      failedOrderReadbacks.value.delete(id);
      return true;
    } catch (error) {
      if (currentAccount() && isApiRefusal(error, 409, "ORDER_NOT_HIDEABLE")) {
        // Reconcile the same row and let the existing read recovery retry failures.
        await reconcileRemoteOrder(id, currentAccount).catch(() => undefined);
      }
      return false;
    }
  }

  return {
    orders, visibleOrders,
    nextCursor,
    loadingMore,
    createOrder,
    createOrders,
    advanceOrder,
    markActivated,
    cancelOrder,
    cancelOrderRemote,
    cancelOrderRemoteResult,
    getById,
    hideExpiredOrder,
    bindAccount,
    currentAccountKey,
    currentAccountBindingRevision,
    refreshRemote,
    listRetryNotBefore, moreRetryNotBefore, lookupRetryNotBefore, readbacksRetryNotBefore,
    remoteListDenied, remoteListDenial, remoteListAsOf, remoteListLoading, remoteListError, remoteListFailed,
    loadMoreRemote,
    ensureRemoteOrder, lookupRemoteOrder, reconcileRemoteOrder, failedOrderReadbacks, retryOrderReadbacks,
  };
});

// ⚠️ MOCK-ONLY: client unilaterally progresses orders through provisioning with
// a Math.random()<0.45 gate. PRODUCTION: server pushes order status changes;
// client only reflects server state. `advanceOrder` spawns the device when it
// reaches "activated", so callers don't handle device wiring separately.
export function tickOrders(reservedSlots = 0) {
  if (remoteApiEnabled) return;
  const store = useOrders();
  store.orders.forEach((o) => {
    if (o.status === "cancelled" || o.status === "activated") return;
    if (Math.random() < 0.45) {
      store.advanceOrder(o.id, reservedSlots);
    }
  });
}
