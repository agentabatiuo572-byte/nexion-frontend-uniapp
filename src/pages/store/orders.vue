<!--
  Orders list — ported from Nexion-prototype/app/(main)/store/orders/page.tsx.
  Order list from the orders store: empty state (browse-store CTA) or a list of
  status-badged cards, each navigating to order-detail (?id=). Wrapped in
  <AppChassis active="store">; back + "Orders" title live in the sticky
  chassis nav header via useSetPageHeader (title-only — no subtitle: the
  platform is IDC-hosted colocation, nothing is physically shipped to the
  user, so a "track your shipment" line doesn't apply — see 更新日志 2026-07-08).
-->
<template>
  <AppChassis active="store" :scroll-load-key="`${statusFilter}:${app.accountBindingEpoch}`" @scroll-load-more="scrollPager.loadMoreManually()">
    <!-- Chassis-nav pages (useSetPageHeader) don't get sub-page-header.vue's global
         24px .spv gap, so the nav→content breathing is supplied here once. -->
    <view style="color: var(--v5-ink); padding-top: 24px">
      <!-- First read: still placeholders in the order card's shape (03 §3.4 初始加载). -->
      <view v-if="orderPanels.mainPresentation === 'loading'" class="orders-list orders-loading" role="status" aria-busy="true" :aria-label="t.ui.loading">
        <view v-for="n in 2" :key="n" class="order-card" aria-hidden="true">
          <view class="order-card__row"><view class="orders-loading__thumb" /><view class="order-card__info"><view class="orders-loading__line" /><view class="orders-loading__line orders-loading__line--short" /></view></view>
        </view>
      </view>

      <!-- A source the server refused (R4, 03 §3.4 无权限): the result in place, naming that source, while the other
           source's rows and open payments keep their normal level below; the next step is support. -->
      <view v-if="deniedSources.length && !wholeOrdersPageUnavailable" class="orders-denied mx-4">
        <svg class="orders-denied__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
        <view class="orders-denied__copy" role="status">
          <text v-for="denied in deniedSources" :key="denied.source" class="orders-denied__title" :data-source="denied.source" role="heading" aria-level="2" tabindex="-1">{{ denied.title }}</text>
          <text v-if="orderDenialReason" class="orders-denied__desc">{{ orderDenialReason }}</text>
        </view>
        <NxButton class="orders-denied__link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
      </view>

      <!-- An empty claim requires every order source to have loaded successfully. -->
      <EmptyState
        v-if="wholeOrdersPageUnavailable || orderPanels.mainPresentation === 'empty' && !paymentCards.length && !hasMoreOrders"
        :kind="wholeOrdersPageUnavailable ? 'recoverable-error' : 'empty-list'" :page="wholeOrdersPageUnavailable" :title-id="wholeOrdersPageUnavailable ? 'orders-result' : undefined"
        :title="wholeOrdersPageUnavailable ? orderDenialMessage || t.orders.loadFailed : t.empty.ordersTitle"
        :desc="wholeOrdersPageUnavailable ? undefined : t.empty.ordersDesc"
        :cta-label="wholeOrdersPageUnavailable ? t.ui.reload : t.empty.ordersCta"
        :cta-busy="wholeOrdersPageUnavailable && reloadBusy"
        :cta-disabled="wholeOrdersPageUnavailable && reloadCooling"
        :cta-note="wholeOrdersPageUnavailable && reloadCooling && !orderDenialMessage ? t.ui.refreshFailed : undefined"
        @cta="wholeOrdersPageUnavailable ? retryOrders() : goStore()"
      />

      <!-- Order list — transparent hairline group (row cards flattened; the
           container border-top opens the group, each row keeps a divider). -->
      <GlassSegments v-if="listShown" v-model="statusFilter" :options="filterOptions" layout="scroll" selection="flat" semantics="radio" :label="t.orders.filterGroupLabel" class="orders-filters mx-4">
        <template #option="{ option }"><text class="orders-filter__label">{{ option.label }}</text><text v-if="option.value === 'pending' && pendingCount > 0" class="orders-filter__badge">{{ pendingCount }}</text></template>
      </GlassSegments>
      <!-- A source's first page failed for now and its confirmed orders stay listed: one quiet line over the list (03 §3.4, R2).
           A failed 加载更多 is a toast alone (03 §3.5.2 分页). -->
      <view v-if="listShown && ordersRetained" class="orders-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
      <text v-if="listShown && filteredCards.length === 0 && !hasMoreOrders" class="orders-filter-empty">{{ t.orders.filterEmpty }}</text>
      <!-- Order cards: machine art + status tag; the whole card opens the detail,
           the pending row's own button goes straight to payment. -->
      <view v-if="listShown && (filteredCards.length > 0)" class="orders-list">
        <template v-for="item in filteredCards" :key="item.kind === 'payment' ? item.key : item.id">
        <!-- Payments with no order card of their own (trade-in, slot capacity, trial purchase, or an order no longer awaiting
             payment) use the order card's layout; the whole card resumes that payment (user 2026-11-24). -->
        <view v-if="item.kind === 'payment'" class="order-card" role="button" tabindex="0" :aria-label="item.title + ' · ' + item.tag"
          @click="openPaymentCard(item)" @keydown.enter.prevent="!$event.repeat && openPaymentCard(item)" @keydown.space.prevent="!$event.repeat && openPaymentCard(item)">
          <view class="order-card__row">
            <LoopScope class="order-card__thumb" aria-hidden="true">
              <CatalogMachineImage class="order-card__image nx-home-art-float" :sku="item.sku" :image-url="item.imageUrl" :scope-key="item.key" />
            </LoopScope>
            <view class="order-card__info">
              <view class="order-card__top">
                <text class="order-card__title">{{ item.title }}</text>
                <NxTag :tone="item.tone" :label="item.tag" />
              </view>
              <view v-if="item.orderNo" class="order-card__meta order-card__code"><text class="order-card__code-label">{{ t.orders.orderId }}</text><NxCodeValue class="order-card__code-value" :value="item.orderNo" :label="t.orders.orderId" :copyable="false" /></view>
              <text v-else class="order-card__meta order-card__meta--wrap">{{ item.kindLabel }} · {{ item.method }}</text>
              <view class="order-card__bottom">
                <text v-if="item.startedAt !== undefined" class="order-card__date">{{ dateText(item.startedAt) }}</text>
                <CheckoutAmount class="order-card__amount" v-bind="item.amount" />
              </view>
            </view>
          </view>
        </view>
        <!-- Only an expired order swipes left to its delete action (03 §3.5); every other card keeps the same wrapper, inert. -->
        <ConversationSwipeRow v-else class="order-swipe" :class="{ 'order-swipe--live': swipeable(item) }"
          :label="commerceOrderTitle(item, locale.code) + ' · ' + item.id" :delete-label="t.orders.expiredDelete" :disabled="!swipeable(item)"
          :open="swipeOpenId === item.id" @update:open="swipeOpenId = $event ? item.id : ''" @delete="deleteTarget = item">
        <view
          class="order-card"
          :data-order-id="item.kind === 'commerce' ? item.id : undefined"
          :class="{ 'order-card--pending': item.kind === 'commerce' && item.status === 'placed', 'nx-tint': item.id === tintedPendingId }"
          :role="item.kind === 'genesis' ? undefined : 'button'"
          :tabindex="item.kind === 'genesis' ? undefined : 0"
          :aria-label="item.kind === 'genesis' ? undefined : orderCardLabel(item)"
          @click="item.kind !== 'genesis' && goOrder(item)"
        >
          <!-- A Genesis card opens the holdings overview, where this order number is not shown: only its main row
               opens it, and the order number with its copy button sits below, outside that tap area. -->
          <view class="order-card__row" :role="item.kind === 'genesis' ? 'button' : undefined" :tabindex="item.kind === 'genesis' ? 0 : undefined" :aria-label="item.kind === 'genesis' ? orderCardLabel(item) : undefined" @click="item.kind === 'genesis' && goOrder(item)">
            <LoopScope class="order-card__thumb" :class="{ 'order-card__thumb--genesis': item.kind === 'genesis' }" aria-hidden="true">
              <CatalogMachineImage v-if="item.kind === 'commerce'" class="order-card__image nx-home-art-float" :sku="item.lineItems?.[0]?.sku ?? item.productId" :image-url="orderImage(item)" :scope-key="item.id" />
              <image v-else class="order-card__image order-card__image--genesis nx-home-art-float" :src="GENESIS_MEDIA.showcase" mode="aspectFit" />
            </LoopScope>
            <view class="order-card__info">
              <view class="order-card__top">
                <text class="order-card__title">{{ commerceOrderTitle(item,locale.code) }}</text>
                <NxTag :tone="badge(item.status).tone" :label="badge(item.status).label" />
              </view>
              <view v-if="item.kind !== 'genesis'" class="order-card__meta order-card__code"><text class="order-card__code-label">{{ t.orders.orderId }}</text><NxCodeValue class="order-card__code-value" :value="item.id" :label="t.orders.orderId" :copyable="false" /></view>
              <text v-if="item.meta" class="order-card__meta">{{ item.meta }}</text>
              <view class="order-card__bottom">
                <text class="order-card__date">{{ dateText(item.placedAt) }}</text>
                <CheckoutAmount class="order-card__amount" v-bind="item.kind === 'commerce' ? commerceOrderAmount(item) : { value: item.total, currency: 'USDT' }" />
              </view>
            </view>
          </view>
          <view v-if="item.kind === 'genesis'" class="order-card__meta order-card__code order-card__code--copy"><text class="order-card__code-label">{{ t.orders.orderId }}</text><NxCodeValue class="order-card__code-value" :value="item.id" :label="t.orders.orderId" /></view>
          <view v-if="item.kind === 'commerce' && item.status === 'placed'" class="nx-card-footer order-card__pending">
            <view class="order-card__pending-copy">
              <view v-if="pendingCloseMinutes(item)" class="order-card__countdown">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                <text>{{ fmt(t.orders.pendingCloseIn, { min: pendingCloseMinutes(item)! }) }}</text>
              </view>
              <!-- The store's current status is not confirmed (R2/R3 例外): 继续支付 waits for it and says why beside it (03 §3.1 P-67). -->
              <text v-if="payBlockReason(item)" :id="'order-pay-note-' + item.id" class="order-card__pay-note">{{ payBlockReason(item) }}</text>
            </view>
            <!-- Stops the tap here so the card does not also open the plain detail. -->
            <view class="order-card__pay" @click.stop>
              <view class="nx-card-action" :class="{ 'order-card__pay-action--blocked': payBlocked(item) }" role="button" :tabindex="payBlocked(item) ? -1 : 0"
                :aria-disabled="payBlocked(item) ? 'true' : undefined" :aria-describedby="payBlockReason(item) ? 'order-pay-note-' + item.id : undefined" @click="goOrderPayment(item)" @keydown.enter.prevent="!$event.repeat && goOrderPayment(item)" @keydown.space.prevent="!$event.repeat && goOrderPayment(item)"><text>{{ t.orders.pendingContinue }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6" /></svg></view>
            </view>
          </view>
        </view>
        </ConversationSwipeRow>
        </template>
      </view>
      <view v-if="orderPanels.mainPresentation === 'list' || hasMoreOrders" class="orders-pagination mx-4">
        <view ref="scrollAnchor" style="height: 1px" />
        <!-- Load more is an in-place text button (03 §3.1), busy while its page reads; a failure is one toast (03 §3.5.2 分页). -->
        <view v-if="remoteApiEnabled && orders.nextCursor" class="orders-pagination__more">
          <NxButton variant="text" size="small" :label="t.orders.loadMore" :busy="orders.loadingMore" :busy-label="t.help.loadingMore" :disabled="commerceMoreDimmed" @click="loadMoreOrders" />
        </view>
        <view v-if="remoteApiEnabled && genesis.orderPage.cursor" class="orders-pagination__more">
          <NxButton variant="text" size="small" :label="`${t.orders.loadMore} · ${t.me.genesisNode}`" :busy="genesis.orderPage.busy" :busy-label="t.help.loadingMore" @click="loadMoreOrderPage()" />
        </view>
      </view>
    </view>
    <NxNoticeDialog :open="!!deleteTarget" :title="t.orders.expiredDeleteTitle" :body="t.orders.expiredDeleteBody" :primary="t.orders.expiredDelete" :secondary="t.ui.cancel"
      icon="trash" tone="danger" @primary="confirmDeleteExpired" @secondary="deleteTarget = null">
      <!-- The order being deleted (03 §3.5 明确对象): its full product name, and the order number as one long code (03 §3.6.1). -->
      <view v-if="deleteTarget" class="order-delete-target">
        <text class="order-delete-target__name">{{ commerceOrderTitle(deleteTarget, locale.code) }}</text>
        <view class="order-delete-target__code"><text class="order-delete-target__label">{{ t.orders.orderId }}</text><NxCodeValue class="order-delete-target__value" :value="deleteTarget.id" :label="t.orders.orderId" :copyable="false" /></view>
      </view>
    </NxNoticeDialog>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { toast } from "@/store/ui";
import { dateLocale, fmt } from "@/i18n/format";
import { commerceOrderAmount, commerceOrderTitle, commercePaymentCurrency } from "@/lib/commerce-review";
import { useLocaleStore } from "@/store/locale";
import { commerceAmount as formatAmount } from "@/lib/commerce-review";
import { computed, nextTick, ref, watch, onUnmounted, type CSSProperties } from "vue";
import { revalidateProductCatalog } from "@/store/product-catalog";
import CatalogMachineImage from "@/components/catalog-machine-image.vue";
import LoopScope from "@/components/loop-scope.vue";
import AppChassis from "@/components/app-chassis.vue";
import EmptyState from "@/components/empty-state.vue";
import GlassSegments from "@/components/glass-segments.vue";
import CheckoutAmount from "@/components/checkout/CheckoutAmount.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxButton from "@/components/ui/nx-button.vue";
import ConversationSwipeRow from "@/components/support/conversation-swipe-row.vue";
import { landFocusOnPage } from "@/composables/use-dialog-a11y";
import { frozenOrderPayment, hasUnfinishedOrderPayment, isOrdersPurchaseRecord, isReleasedLateTrialPayment, isUnfinishedPurchaseRecord, orderPaymentDeadline, orderPaymentReadDenial, purchaseRecordPayload, recoverOrderPaymentRead, refreshPendingPayments, rememberOrderPaymentBeforeHide, usePurchasePayment } from "@/store/purchase-payment";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import { checkoutFlowCopy } from "@/lib/checkout-flow-copy";
import { useDeviceSlotReplacementCopy } from "@/i18n/device-slot-replacement";
import { GENESIS_MEDIA, getProductMedia, getOrderProductMedia } from "@/lib/product-media";
import { useT } from "@/i18n/use-t";
import { formatTrialDate } from "@/lib/trial-date";
import { useMeEntryRead } from "@/composables/use-me-entry-read";
import { latestMeOrders } from "@/lib/me-entry-facts";
import { useMeEntrySeen } from "@/store/me-entry-seen";
import { useOrders, type Order, type OrderStatus } from "@/store/orders";
import { useGenesis } from "@/store/genesis";
import { genesisOrderListItems, type GenesisOrderListItem } from "@/lib/genesis-order-list";
import { useSetPageHeader } from "@/composables/use-page-header";
import { useNow } from "@/composables/use-now";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { navTo, takeNavigationQuery } from "@/lib/route";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { subscribeRuntimeRevision } from "@/api/order-api";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { binarySessionReady } from "@/lib/binary-session-ready";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import { useManualScrollLoadMore } from "@/composables/use-manual-scroll-load-more";
import {
  orderListPanels,
  orderSourceAvailability,
  remoteCommerceRequestCurrent,
} from "@/lib/remote-commerce-refresh";

const t = useT();
const locale = useLocaleStore();
const app = useApp();
const auth = useAuth();
const orders = useOrders();
const genesis = useGenesis();
async function loadMoreOrderPage() {
  const cursor = genesis.orderPage.cursor;
  if (genesis.orderPage.busy || !cursor || genesis.orderDenial) return;
  if (Date.now() < genesis.orderRetryNotBefore(cursor)) {
    toast.error(t.value.ui.loadMoreFailed);
    return;
  }
  const epoch = useApp().accountBindingEpoch;
  await genesis.loadMoreGenesisOrders();
  if (epoch === useApp().accountBindingEpoch && genesis.orderPage.error) toast.error(t.value.ui.loadMoreFailed);
}
// Cold H5 loads restore the bearer through the refresh cookie. A protected
// order read started before that returns AUTH_REQUIRED, which is what left the
// commerce and genesis panels on "暂时无法确认账号状态" until a reload.
const remoteSessionReady = computed(() => binarySessionReady({
  remote: remoteApiEnabled,
  authenticated: auth.isAuthenticated,
  accountId: auth.accountId,
  appAccountKey: app.accountKey,
  sessionUserId: sessionVault.read()?.user.userId ?? null,
}));
type CommerceOrderListItem = Order & { kind: "commerce"; meta?: string };
type OrderListItem = CommerceOrderListItem | GenesisOrderListItem;
const orderList = computed<OrderListItem[]>(() => [
  ...orders.visibleOrders.map((order): CommerceOrderListItem => ({ ...order, kind: "commerce" })),
  ...genesisOrderListItems(genesis.remoteOrders, t.value.me.genesisNode, t.value.orders.quantity),
]);
// Status categories. "To pay" matches the home to-do count (placed or payment failed).
function orderCategory(order: OrderListItem): Exclude<OrderFilter, "all"> {
  if (order.kind === "genesis") return "done";
  if (order.status === "placed" || order.status === "payment_failed") return "pending";
  if (order.status === "paid" || order.status === "provisioning") return "active";
  return order.status === "activated" || order.status === "inventory" ? "done" : "closed";
}
// Unfinished payments with no order card of their own (user 2026-11-24: Orders shows them instead of the floating bar).
const payment = usePurchasePayment();
const paymentCopy = computed(() => purchasePaymentCopy(locale.code));
const flowCopy = computed(() => checkoutFlowCopy(locale.code));
const slotCopy = useDeviceSlotReplacementCopy();
type PaymentRow = ReturnType<typeof payment.records>[number];
type PaymentCard = { kind: "payment"; key: string; row: PaymentRow; title: string; tag: string; tone: "success" | "warning"; sku?: string; imageUrl?: string; orderNo?: string; kindLabel: string; method: string; startedAt?: number; amount: { value: string | number | null; currency: "USD" | "USDT" } };
const paymentRecords = computed(() => payment.records().filter(row => !frozenOrderPayment(row.kind, app.accountKey)));
const paymentCards = computed<PaymentCard[]>(() => paymentRecords.value.flatMap((row): PaymentCard[] => {
  const releasedLateTrial = isReleasedLateTrialPayment(row);
  if (!isOrdersPurchaseRecord(row) || (!releasedLateTrial && !isUnfinishedPurchaseRecord(row))) return [];
  const payload = purchaseRecordPayload(row), c = paymentCopy.value;
  const base = { kind: "payment" as const, key: row.commandKey, row, title: row.summary,
    tag: releasedLateTrial ? c.lateTitle : row.lastStatus === "MANUAL_REVIEW" ? c.confirming : row.lastStatus === "FUNDS_CONFIRMED" ? c.received : c.waiting,
    // Money received (03 §3.8) reads as success; waiting and confirmation stay warning.
    tone: row.lastStatus === "FUNDS_CONFIRMED" ? "success" as const : "warning" as const,
    startedAt: Number.isFinite(row.startedAt) ? row.startedAt : undefined };
  const currency = commercePaymentCurrency(row.paymentMethod);
  if (row.kind === "ORDER_PAY") {
    if (typeof payload.orderNo !== "string" || orderPaymentReadDenial(payload.orderNo)) return [];
    const order = orders.getById(payload.orderNo);
    // An absent order needs the expired order facts saved at hide confirmation.
    if (order?.status === "placed") return [];
    const details = order ? { sku: order.lineItems?.[0]?.sku ?? order.productId, imageUrl: getOrderProductMedia(order.productId, order.lineItems)?.src, amount: commerceOrderAmount(order) }
      : row.hiddenOrder && { sku: row.hiddenOrder.sku, imageUrl: getOrderProductMedia(row.hiddenOrder.sku)?.src, amount: { value: row.hiddenOrder.total, currency: "USD" as const } };
    if (!details) return [];
    // A resumed original payment has no local start time; it sorts and dates by its order.
    return [{ ...base, ...details, startedAt: base.startedAt ?? order?.placedAt ?? row.hiddenOrder?.placedAt, orderNo: payload.orderNo, kindLabel: "", method: "",
      amount: row.paymentMethod ? { ...details.amount, currency } : details.amount }];
  }
  const kindLabel = row.kind === "TRADE_IN" ? t.value.search.routes.tradeIn.label : row.kind === "CAPACITY_REPLACE" ? slotCopy.value.replace
    : row.kind === "CAPACITY_KEEP" ? c.kindCapacityKeep : c.kindTrialConvert;
  const method = row.paymentMethod === "HDPAY_BANK" ? c.bank : row.paymentMethod === "CREGIS_USDT_ERC20" ? c.erc20 : row.paymentMethod === "CREGIS_USDT_TRC20" ? c.trc20 : c.bep20;
  // The amount the purchase asked for, as saved with the payment (before channel and network fees).
  const amount = payload.expectedPayableUsdt ?? payload.expectedAmountUsdt;
  const productNo = payload.targetProductNo ?? payload.productNo;
  const sku = typeof productNo === "string" ? productNo : undefined;
  return [{ ...base, sku, imageUrl: getProductMedia(sku)?.src, kindLabel, method,
    amount: { value: typeof amount === "string" || typeof amount === "number" ? amount : null, currency } }];
}));
type ListCard = OrderListItem | PaymentCard;
function cardCategory(card: ListCard) {
  if (card.kind !== "payment") return orderCategory(card);
  return isReleasedLateTrialPayment(card.row) ? "closed" : "pending";
}
function cardTime(card: ListCard) {
  return card.kind === "payment" ? card.startedAt ?? 0 : card.placedAt;
}
const filteredCards = computed(() => [...orderList.value, ...paymentCards.value]
  .filter(card => statusFilter.value === "all" || cardCategory(card) === statusFilter.value)
  .sort((a, b) => cardTime(b) - cardTime(a)));
const hasMoreOrders = computed(() => remoteApiEnabled && Boolean(orders.nextCursor || genesis.orderPage.cursor));
// A next page can still provide orders even if every card on the current page was hidden.
const listShown = computed(() => orderPanels.value.mainPresentation === "list"
  || orderPanels.value.mainPresentation !== "loading" && (paymentCards.value.length > 0 || hasMoreOrders.value));
function openPaymentCard(card: PaymentCard) {
  if (card.row.kind === "ORDER_PAY" && (!commercePaymentAllowed.value
    || (card.orderNo && orders.failedOrderReadbacks.has(card.orderNo)))) return;
  void payment.resume(card.row);
}
const pendingCount = computed(() => orderList.value.filter(order => orderCategory(order) === "pending").length
  + paymentCards.value.filter(card => cardCategory(card) === "pending").length);
const swipeOpenId = ref("");
const deleteTarget = ref<OrderListItem | null>(null);
const hidingOrderId = ref("");
function swipeable(order: OrderListItem): boolean {
  return remoteApiEnabled && !orders.remoteListDenied && order.kind === "commerce" && order.status === "expired" && order.id !== hidingOrderId.value
    && !hasUnfinishedOrderPayment(app.accountKey, order.id);
}
async function confirmDeleteExpired() {
  const id = deleteTarget.value?.id;
  deleteTarget.value = null;
  swipeOpenId.value = "";
  const order = orderList.value.find((item): item is CommerceOrderListItem => item.kind === "commerce" && item.id === id);
  if (!order || !swipeable(order) || hidingOrderId.value) return;
  const epoch = app.accountBindingEpoch;
  const commerceIds = filteredCards.value.flatMap(card => card.kind === "commerce" ? [card.id] : []);
  const at = commerceIds.indexOf(order.id);
  hidingOrderId.value = order.id;
  rememberOrderPaymentBeforeHide(app.accountKey, order);
  const hidden = await orders.hideExpiredOrder(order.id);
  if (epoch !== app.accountBindingEpoch) return;
  hidingOrderId.value = "";
  if (!hidden && !orders.remoteListDenied) toast.error(t.value.security.opFailed);
  // The swipe action that opened the dialog is gone either way (03 §3.5): focus the card now in its place (the next one,
  // or the one before when it was last), or the same card when it stays; the page title when no card is left.
  const target = hidden ? commerceIds[at + 1] ?? commerceIds[at - 1] : order.id;
  await nextTick();
  const card = target && typeof document !== "undefined"
    ? document.querySelector<HTMLElement>(`.order-card[data-order-id="${CSS.escape(target)}"]`) : null;
  if (card) card.focus({ preventScroll: true }); else landFocusOnPage();
}
// One tinted card per screen region (01 §1.1.2): only the first awaiting-payment card in the list carries the warning tint; the rest stay solid.
const tintedPendingId = computed(() => filteredCards.value.find((order): order is CommerceOrderListItem =>
  order.kind === "commerce" && order.status === "placed")?.id);
// Minutes left on an unpaid order's server deadline; null once it lapses or when unknown.
const nowSeconds = useNow();
function pendingCloseMinutes(order: OrderListItem): number | null {
  if (order.kind === "genesis" || order.status !== "placed" || order.expiresAt == null) return null;
  const left = order.expiresAt - nowSeconds.value * 1000;
  return left > 0 ? Math.ceil(left / 60000) : null;
}
const filterOptions = computed(() => ORDER_FILTERS.map(value => ({ value, label: t.value.orders.filters[value] })));
const commercePaymentAllowed = computed(() => !remoteApiEnabled || (
  orders.remoteListAsOf !== null && !orders.remoteListError && !orders.remoteListDenied && !orders.remoteListLoading));
const orderDenialMessage = computed(() => {
  const cause = orders.remoteListDenial || genesis.orderDenial;
  return cause ? geoPolicyUserMessage(cause, t.value.geoPolicy) || t.value.rewards.readDenied : "";
});
// Beside the other source's rows, each refused source is named (BUG-847 R4); a recognised region rule adds its own line.
const deniedSources = computed(() => [
  ...(orders.remoteListDenial ? [{ source: "store", title: t.value.orders.storeDenied }] : []),
  ...(genesis.orderDenial ? [{ source: "genesis", title: t.value.orders.genesisDenied }] : []),
]);
// Shown beside 联系客服, so the short region sentence (no 请联系客服).
const orderDenialReason = computed(() => geoPolicyUserMessage(orders.remoteListDenial || genesis.orderDenial, t.value.geoPolicyShort) || "");
// Kept rows of a source whose first page failed for now or is cooling down (R2/R3); manual paging never sets these flags.
// Judged on the cards the current filter actually shows (review F03): no kept card on screen, no note.
const ordersRetained = computed(() => filteredCards.value.some(card => card.kind === "genesis" ? genesis.orderFailed
  : card.kind === "commerce" && orders.remoteListFailed));
const remoteOrdersRefreshing = computed(() => orders.remoteListLoading || genesis.orderLoading);
const remoteOrderAvailability = computed(() => remoteApiEnabled ? orderSourceAvailability({
  commerce: orders.remoteListAsOf !== null,
  genesis: genesis.orderAsOf !== null,
}) : "ready");
const orderPanels = computed(() => orderListPanels({
  loading: remoteApiEnabled && !orders.remoteListError && !genesis.orderError && !orderDenialMessage.value
    && (orders.remoteListAsOf === null || genesis.orderAsOf === null)
    && (!remoteSessionReady.value || remoteOrdersRefreshing.value),
  availability: remoteOrderAvailability.value,
  orderCount: orderList.value.length,
}));
const wholeOrdersPageUnavailable = computed(() => orderPanels.value.showSourceOutage
  && !orderList.value.length && !paymentCards.value.length && !hasMoreOrders.value);
const ordersPageActive = ref(false);
const readReady = () => remoteApiEnabled && remoteSessionReady.value && ordersPageActive.value && foregroundReadAllowed();
const needsCommerce = () => orders.remoteListAsOf === null;
const needsGenesis = () => genesis.orderAsOf === null;
const reloadCooling = computed(() => {
  void nowSeconds.value;
  const deadlines = [needsCommerce() ? orders.listRetryNotBefore() : Infinity,
    needsGenesis() ? genesis.orderRetryNotBefore() : Infinity];
  return Math.min(...deadlines) > Date.now();
});
const reloadBusy = computed(() => remoteOrdersRefreshing.value);
const commerceMoreAllowed = computed(() => {
  void nowSeconds.value;
  return readReady() && !!orders.nextCursor && !orders.remoteListDenied && !orders.remoteListLoading
    && !orders.loadingMore && Date.now() >= orders.moreRetryNotBefore();
});
// The look of 加载更多: a 429 cool-down keeps it as it is (03 §3.5.2 分页); only the list's own read or an inactive page dims it
// (03 §3.1 临时互斥). The click guard stays commerceMoreAllowed in loadMoreOrders.
const commerceMoreDimmed = computed(() => {
  void nowSeconds.value;
  return !readReady() || orders.remoteListDenied || orders.remoteListLoading;
});
let releaseActiveRefresh = () => {};
let visit = 0;
watch(() => orders.remoteListDenied, denied => {
  if (!denied) return;
  deleteTarget.value = null;
  swipeOpenId.value = "";
}, { flush: "sync" });
// A refusal that removes cards with no dialog open (I02), each source on its own edge, so a second source refused after the
// first still hands focus on: focus that sat on a card this refusal removed moves to that source's refused heading, or the
// page result when the whole page became the result; focus on a card or control that is still there stays.
function landAfterRefusedCards(source: "store" | "genesis") {
  if (typeof document === "undefined") return;
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || !focused.closest(".orders-list")) return;
  // The cards leave over the next renders; follow until that card is gone (or focus moved on by itself), up to ~1s.
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== focused) return;
    if (focused.isConnected && active === focused) { if (++tries < 20) setTimeout(land, 50); return; }
    const result = wholeOrdersPageUnavailable.value ? document.getElementById("orders-result")
      : document.querySelector<HTMLElement>(`.orders-denied__title[data-source="${source}"]`);
    if (result) result.focus({ preventScroll: true }); else landFocusOnPage();
  };
  void nextTick(land);
}
watch(() => Boolean(orders.remoteListDenied), (denied, was) => { if (denied && !was) landAfterRefusedCards("store"); }, { flush: "sync" });
watch(() => Boolean(genesis.orderDenial), (denied, was) => { if (denied && !was) landAfterRefusedCards("genesis"); }, { flush: "sync" });
const ordersEntryRead = useMeEntryRead(() => ordersPageActive.value);
const entrySeen = useMeEntrySeen();
// The server reconciles historical transfers separately, without a fixed
// acceptance cutoff. Limit the client's expired-intent snapshot reads to a day.
const latePaymentReadWindow = 24 * 60 * 60_000;
const orderPaymentReadKeys = computed(() => new Set(paymentRecords.value.filter(row => {
  // Any unfinished order payment is read here, also one only discovered: it keeps the delete guard true to its status.
  if (isUnfinishedPurchaseRecord(row)) return isOrdersPurchaseRecord(row) || row.kind === "ORDER_PAY";
  // An expired order payment is read again for a late transfer even when it was only discovered (not opened) here:
  // a confirmation then shows the floating bar and keeps the expired order from being deleted.
  if (row.lastStatus !== "EXPIRED" || !row.intentNo || row.businessDelivered || row.validated) return false;
  if (row.kind === "TRIAL_CONVERT") {
    const deadline = orderPaymentDeadline(row) ?? row.startedAt;
    return deadline !== undefined && nowSeconds.value * 1000 < deadline + latePaymentReadWindow;
  }
  if (row.kind !== "ORDER_PAY") return false;
  const { orderNo } = purchaseRecordPayload(row);
  if (typeof orderNo !== "string") return false;
  const order = orders.getById(orderNo);
  if (order && order.status !== "expired") return false;
  const deadline = orderPaymentDeadline(row, order);
  return deadline !== undefined && nowSeconds.value * 1000 < deadline + latePaymentReadWindow;
}).map(row => row.commandKey)));
const watchesPayments = () => remoteSessionReady.value && orderPaymentReadKeys.value.size > 0 && !payment.state.open && foregroundReadAllowed();
useVisibleInterval(() => {
  const accountKey = app.accountKey;
  void nextTick(() => refreshPendingPayments(accountKey,
    () => ordersPageActive.value && watchesPayments(),
    row => orderPaymentReadKeys.value.has(row.commandKey), true));
}, 15000, watchesPayments);
async function recoverVisibleOrderPayments(): Promise<boolean> {
  if (!readReady() || orders.remoteListDenied) return false;
  const activeVisit = visit;
  const accountKey = app.accountKey, epoch = app.accountBindingEpoch;
  const current = () => readReady() && visit === activeVisit && app.accountKey === accountKey && app.accountBindingEpoch === epoch;
  const targets = new Map<string, string>();
  for (const order of orderList.value) {
    if (order.kind === "commerce" && orderPaymentReadDenial(order.id)) targets.set(order.id, order.productName);
  }
  for (const row of paymentRecords.value) {
    if (row.kind !== "ORDER_PAY" || !orderPaymentReadKeys.value.has(row.commandKey)) continue;
    const { orderNo } = purchaseRecordPayload(row);
    if (typeof orderNo === "string" && orderPaymentReadDenial(orderNo) && !targets.has(orderNo)) targets.set(orderNo, row.summary);
  }
  const results = await Promise.all(Array.from(targets, ([orderNo, summary]) => recoverOrderPaymentRead(accountKey, orderNo, summary, current)));
  return current() && results.every(Boolean);
}
async function readCommerce(recoverDenied = false) {
  if (!readReady()) return false;
  const seenRead = ordersEntryRead.capture("orders");
  const firstPage = await orders.refreshRemote({ recoverDenied });
  if (!firstPage?.isCurrent() || !seenRead.current()) return false;
  entrySeen.record("orders", latestMeOrders(firstPage.visible), seenRead.scope, true);
  return true;
}

const commerceRecovery = useAutoRecovery({
  active: () => ordersPageActive.value && remoteSessionReady.value,
  failed: () => orders.remoteListFailed,
  retry: readCommerce,
  retryNotBefore: orders.listRetryNotBefore,
  pullManagedByPage: true,
  eventRead: true,
});
const genesisRecovery = useAutoRecovery({
  active: () => ordersPageActive.value && remoteSessionReady.value,
  failed: () => genesis.orderFailed,
  retry: () => genesis.refreshOrders(),
  retryNotBefore: genesis.orderRetryNotBefore,
  pullManagedByPage: true,
  eventRead: true,
});
function readOrdinaryOrders() {
  if (!readReady()) return;
  if (!orders.remoteListFailed && !orders.remoteListDenied) void readCommerce().catch(() => {});
  if (!genesis.orderFailed && !genesis.orderDenial) void genesis.refreshOrders().catch(() => {});
}

async function refreshOrders(explicitPull: boolean) {
  if (!readReady()) return;
  const activeVisit = visit;
  const request = { accountKey: app.accountKey, epoch: app.accountBindingEpoch };
  const current = () => ordersPageActive.value && activeVisit === visit && remoteCommerceRequestCurrent(request, {
    accountKey: app.accountKey, epoch: app.accountBindingEpoch,
  });
  const results = await Promise.allSettled([
    explicitPull || needsCommerce() ? orders.remoteListFailed ? commerceRecovery.retry() : readCommerce(true) : true,
    explicitPull || needsGenesis() ? genesis.orderFailed ? genesisRecovery.retry() : genesis.refreshOrders(true) : true,
  ]);
  const paymentsRecovered = current() && await recoverVisibleOrderPayments();
  if (explicitPull && current() && (!paymentsRecovered || orders.remoteListDenial || orders.remoteListError || genesis.orderDenial || genesis.orderError
    || results.some(result => result.status === "rejected" || !result.value))) {
    throw new Error("ORDER_PAGE_PULL_UNAVAILABLE");
  }
}

function retryOrders() {
  if (!reloadCooling.value && !reloadBusy.value) void refreshOrders(false);
}
async function loadMoreOrders() {
  if (commerceMoreDimmed.value || orders.loadingMore || !orders.nextCursor) return;
  if (Date.now() < orders.moreRetryNotBefore()) {
    toast.error(t.value.ui.loadMoreFailed);
    return;
  }
  const activeVisit = visit;
  const request = { accountKey: app.accountKey, epoch: app.accountBindingEpoch };
  try {
    await orders.loadMoreRemote();
  } catch {
    if (ordersPageActive.value && activeVisit === visit && !orders.remoteListDenied && remoteCommerceRequestCurrent(request, {
      accountKey: app.accountKey, epoch: app.accountBindingEpoch,
    })) toast.error(t.value.ui.loadMoreFailed);
  }
}
const scrollAnchor = ref<unknown>(null);
const scrollPager = useManualScrollLoadMore(scrollAnchor, {
  enabled: () => commerceMoreAllowed.value,
  hasMore: () => Boolean(orders.nextCursor),
  loading: () => remoteOrdersRefreshing.value || orders.loadingMore,
  loadMore: loadMoreOrders,
});
onShow(() => {
  const returning = visit > 0;
  ordersPageActive.value = true;
  if (remoteSessionReady.value) void revalidateProductCatalog();
  visit += 1;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(() => refreshOrders(true));
  preserveOrdersOriginInH5();
  readOrdinaryOrders();
  if (returning) void recoverVisibleOrderPayments();
});
function leaveOrders() {
  ordersPageActive.value = false;
  visit += 1;
  releaseActiveRefresh();
}
onHide(leaveOrders);
onUnmounted(() => {
  leaveOrders();
  unsubscribeRuntimeRevision();
});
watch(() => app.accountBindingEpoch, () => {
  deleteTarget.value = null;
  swipeOpenId.value = "";
  hidingOrderId.value = "";
  readOrdinaryOrders();
});
watch(remoteSessionReady, (ready, wasReady) => {
  if (ready && !wasReady) {
    if (ordersPageActive.value) void revalidateProductCatalog();
    readOrdinaryOrders();
  }
});
watch(foregroundReadAllowed, allowed => {
  if (!allowed || !readReady()) return;
  if (orders.remoteListDenied) void readCommerce(true).then(recoverVisibleOrderPayments).catch(() => {});
  else {
    if (!orders.remoteListAsOf && !orders.remoteListFailed) void readCommerce().catch(() => {});
    void recoverVisibleOrderPayments();
  }
  if (genesis.orderDenial) void genesis.refreshOrders(true).catch(() => {});
  else if (!genesis.orderAsOf && !genesis.orderFailed) void genesis.refreshOrders().catch(() => {});
});
const unsubscribeRuntimeRevision = subscribeRuntimeRevision(() => {
  void nextTick(() => {
    if (readReady() && !orders.remoteListDenied && !orders.remoteListFailed) void readCommerce().catch(() => {});
  });
});

const ordersBackHref = ref("/store");
type OrderFilter = "all" | "pending" | "active" | "done" | "closed";
const ORDER_FILTERS: OrderFilter[] = ["all", "pending", "active", "done", "closed"];
// The entry may preselect a category (the home to-do opens "pending").
const statusFilter = ref<OrderFilter>("all");
onLoad((options) => {
  const query = new URLSearchParams(takeNavigationQuery("/pages/store/orders"));
  const from = options?.from === "me" || options?.from === "store" ? options.from : query.get("from");
  ordersBackHref.value = from === "me" ? "/me" : "/store";
  const status = options?.status ?? query.get("status");
  if ((ORDER_FILTERS as string[]).includes(status ?? "")) statusFilter.value = status as OrderFilter;
  preserveOrdersOriginInH5();
});

function preserveOrdersOriginInH5() {
  // Uni H5 can drop navigateTo's query from the visible hash. Keep the source
  // in this history entry so a refresh retains the correct cold-open fallback.
  if (typeof window !== "undefined") {
    try {
      const hash = window.location.hash;
      if (!/^#\/pages\/store\/orders(?:\?|$)/.test(hash)) return;
      const question = hash.indexOf("?");
      const query = new URLSearchParams(question < 0 ? "" : hash.slice(question + 1));
      const from = ordersBackHref.value === "/me" ? "me" : "store";
      if (query.get("from") === from || (from === "store" && !query.has("from"))) return;
      query.set("from", from);
      const path = question < 0 ? hash : hash.slice(0, question);
      window.history.replaceState(window.history.state, "", `${window.location.href.slice(0, -hash.length)}${path}?${query}`);
    } catch { /* Native runtimes have no browser history. */ }
  }
}

// Sticky chassis nav header — back + "Orders" title, no subtitle (IDC-hosted
// colocation, nothing ships to the user, so the old "track your hardware
// shipments" subtitle was retired — deliberate product decision, see
// docs/前端产品更新日志.md 2026-07-08).
useSetPageHeader(() => ({
  title: t.value.headerTitles.storeOrders,
  backHref: ordersBackHref.value,
}));

// lucide outline paths per status (Clock / CheckCircle2 / Server / Cpu / XCircle)
interface Badge {
  label: string;
  tone: "neutral" | "brand" | "success" | "warning" | "danger";
  icon: string[];
}
// Tones follow the shared NxTag mapping (design system 03 §3.8).
function badge(status: OrderStatus): Badge {
  switch (status) {
    case "placed":
      return { label: t.value.orders.statusPlaced, tone: "warning", icon: ["M12 6v6l4 2", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"] };
    case "paid":
      return { label: t.value.orders.statusPaid, tone: "brand", icon: ["M22 11.08V12a10 10 0 1 1-5.93-9.14", "m9 11 3 3L22 4"] };
    case "provisioning":
      return { label: t.value.orders.statusProvisioning, tone: "brand", icon: ["M5 2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M5 14h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z", "M6 6h.01", "M6 18h.01"] };
    case "inventory":
    case "activated":
      return { label: status === "inventory" ? t.value.orders.statusInventory : t.value.orders.statusActivated, tone: "success", icon: ["M12 20v2", "M12 2v2", "M17 20v2", "M17 2v2", "M2 12h2", "M2 17h2", "M2 7h2", "M20 12h2", "M20 17h2", "M20 7h2", "M7 20v2", "M7 2v2", "M4 8h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z", "M8 12h8"] };
    case "cancelled":
      return { label: t.value.orders.cancelStatus, tone: "neutral", icon: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "m15 9-6 6", "m9 9 6 6"] };
    case "payment_failed":
    case "provisioning_failed":
      return { label: t.value.orders.statusFailedShort, tone: "danger", icon: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "m15 9-6 6", "m9 9 6 6"] };
    case "expired":
      return { label: t.value.orders.statusExpired, tone: "neutral", icon: ["M12 6v6l4 2", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"] };
    case "refunded":
      return { label: t.value.orders.statusRefunded, tone: "neutral", icon: ["M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4"] };
    case "chargeback":
      return { label: t.value.orders.statusChargeback, tone: "danger", icon: ["M12 2v12m0 4v4m-7-5 3 3m11-3-3 3"] };
  }
}
// Use the same approved SKU main image as the storefront. A bundle shows its first line.
function orderImage(order: OrderListItem): string | undefined {
  if (order.kind === "genesis") return GENESIS_MEDIA.showcase;
  return getOrderProductMedia(order.productId, order.lineItems)?.src;
}

function dateText(ts: number): string {
  return Number.isFinite(ts) && Number.isFinite(new Date(ts).getTime())
    ? formatTrialDate(ts, dateLocale())
    : "—";
}

function goStore() {
  navTo("/store");
}
function orderCardLabel(o: OrderListItem): string {
  return `${commerceOrderTitle(o, locale.code)} ${o.id}${pendingCloseMinutes(o) ? " · " + fmt(t.value.orders.pendingCloseIn, { min: pendingCloseMinutes(o)! }) : ""}`;
}
// The card always opens the detail; only the pending row's button asks it to open payment.
function goOrder(order: OrderListItem) {
  navTo(order.kind === "genesis" ? "/pages/genesis/holder" : `/pages/store/order-detail?id=${encodeURIComponent(order.id)}&from=${ordersBackHref.value === "/me" ? "me" : "store"}`);
}
function payBlocked(order: OrderListItem): boolean {
  return remoteApiEnabled && (!commercePaymentAllowed.value || orders.failedOrderReadbacks.has(order.id) || !!orderPaymentReadDenial(order.id));
}
// The reason shows only once a read has failed; while a read is merely in flight the action only dims (03 §3.1 临时互斥).
function payBlockReason(order: OrderListItem): string {
  if (!remoteApiEnabled) return "";
  const denial = orderPaymentReadDenial(order.id);
  if (denial) return geoPolicyUserMessage(denial.cause, t.value.geoPolicy) || t.value.rewards.readDenied;
  return orders.remoteListFailed || orders.failedOrderReadbacks.has(order.id) ? flowCopy.value.continueAfterRefresh : "";
}
function goOrderPayment(order: OrderListItem) {
  if (payBlocked(order)) return;
  navTo(`/pages/store/order-detail?id=${encodeURIComponent(order.id)}&from=${ordersBackHref.value === "/me" ? "me" : "store"}&pay=1`);
}

// ─── styles ───
// Empty state — dashed outline on the page floor, no fill (whitelist idiom).
const emptyCardStyle: CSSProperties = {
  border: "1px dashed var(--v5-border-strong)",
  padding: "32px",
};
const browseBtnStyle: CSSProperties = {
  marginTop: "16px",
  height: "48px",
  padding: "0 20px",
  borderRadius: "999px",
  background: "var(--v5-brand)",
  color: "var(--v5-on-brand)",
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  fontWeight: 600,
};
</script>

<style scoped>
/* Five-way status rail without a sliding selection pill: the selected label is ink 600, others ink-3.
   Options grow to share the row; when long labels (vi/en on narrow screens) do not fit, the rail scrolls instead of overlapping. */
.orders-filters { margin-bottom: 12px; padding: 0; gap: 0; background: transparent; box-shadow: none; }
.orders-filters :deep(.nx-glass-indicator), .orders-filters :deep(.nx-glass-backdrop) { display: none; }
.orders-filters :deep(.nx-glass-option) { flex: 1 0 auto; min-height: 44px; padding: 0 6px; background: transparent; color: var(--v5-ink-3); font-weight: 500; }
.orders-filters :deep(.nx-glass-option--selected) { color: var(--v5-ink); font-weight: 500; background: transparent; }
.orders-filter__label { white-space: nowrap; font-size: var(--ui-type-segment); line-height: var(--ui-type-segment-lh); font-weight: inherit; color: inherit; }
.orders-filter__badge { min-width: 18px; height: 18px; box-sizing: border-box; margin-left: 1px; padding: 0 5px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--ui-unread-badge); color: var(--ui-unread-badge-ink); font: 600 11px/18px var(--font-v5); }
/* Order cards (DS-28): solid surface, machine art as the anchor; the pending card adds one faint warning glow. */
.orders-list { display: flex; flex-direction: column; gap: var(--ui-space-card-gap); margin: 0 16px; }
.order-card { position: relative; overflow: hidden; padding: var(--ui-space-inset); border-radius: var(--ui-radius-surface); }
/* Only what opens a page shows a pointer: the whole commerce card, or the Genesis card's main row. */
.order-card[role="button"], .order-card__row[role="button"] { cursor: pointer; }
.order-card:not(.nx-tint) { background: var(--v5-content-surface); }
[data-theme="light"] .order-card:not(.nx-tint) { box-shadow: var(--v5-glass-shadow); }
/* Awaiting payment: tinted warning on the first such card only (it used to be a corner glow). */
.order-card--pending { --nx-tint: var(--v5-warning); }.order-card:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.order-card__row { display: flex; gap: 14px; }
/* The machine is the card's main visual, with no box around it. The art keeps clear margin around the machine and its disc
   (machines span 31–83% of the art's height, racks up to 91% of its width), so a 104px art fills the 96px slot and sits 7px
   up to centre the machine; the floor shadow stays under the disc. */
.order-card__thumb { position: relative; flex: none; width: 96px; height: 80px; display: grid; place-items: center; }
.order-card__thumb::after { content: ""; position: absolute; left: 18px; right: 18px; bottom: 7px; height: 10px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, #000 55%, transparent), transparent); }
[data-theme="light"] .order-card__thumb::after { background: radial-gradient(closest-side, rgba(20,16,8,.16), transparent); }
.order-card__image { position: relative; z-index: 1; flex: none; width: 104px; height: 104px; margin-top: -14px; }
/* Genesis art is a full-bleed photo with its own floor, so it sits as an 80px rounded tile (01 §1.3 inner block radius 12). */
.order-card__image--genesis { width: 80px; height: 80px; margin-top: 0; border-radius: 12px; overflow: hidden; }
.order-card__thumb--genesis::after { content: none; }
.order-card__info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
/* A long status tag moves under the title instead of squeezing it. */
.order-card__top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
.order-card__title { flex: 1 1 96px; min-width: 0; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.order-card__meta { display: block; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--v5-ink-3); font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* Order number: one monospace line, shortened in the middle so its end stays visible; the whole row opens the order, so no separate copy button. */
.order-card__code { display: flex; align-items: baseline; gap: 4px; overflow: visible; }
.order-card__code-label { flex: none; white-space: nowrap; }
.order-card__code-value { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); color: var(--v5-ink-3); }
/* Genesis: the order-number row sits under the tappable row, aligned with the text column; its copy button has a 44px target and does not open the card. */
.order-delete-target { align-self: stretch; margin-top: var(--v5-space-4); padding: var(--v5-space-3) var(--v5-space-4); border-radius: var(--v5-radius-l); background: var(--v5-surface-2); display: flex; flex-direction: column; align-items: center; gap: var(--v5-space-1); min-width: 0; }
.order-delete-target__name { font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color: var(--v5-ink); overflow-wrap: break-word; }
.order-delete-target__code { display: flex; align-items: baseline; justify-content: center; gap: var(--v5-space-1); max-width: 100%; min-width: 0; }
.order-delete-target__label { flex: none; white-space: nowrap; font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color: var(--v5-ink-3); }
.order-delete-target__value { color: var(--v5-ink-2); }
.order-card__code--copy { align-items: center; min-height: 44px; margin: 4px 0 -10px; padding-left: 110px; cursor: default; }
.order-card__code--copy :deep(.copy-code-button) { width: 44px; height: 44px; margin: 0 -10px 0 auto; }
.order-card__row[role="button"]:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: 12px; }
/* Narrow screens: the amount drops to its own right-aligned line instead of clipping. */
.order-card__bottom { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 8px; margin-top: auto; }
.order-card__date { color: var(--v5-ink-3); font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.order-card__amount { margin-left: auto; color: var(--v5-ink); font-size: 18px; line-height: 24px; letter-spacing: -.01em; }
.order-card__amount :deep(.checkout-amount__symbol) { font-size: 12px; }
/* Unit per 01 §1.2: 12/16, 500, muted. */
.order-card__amount :deep(.checkout-amount__unit) { font: 500 12px/16px var(--font-v5); letter-spacing: 0; }
/* Shared card footer (03 §3.1 P-67): the same 16px above and below the divider and under the action. */
.order-card__pending { margin-top: var(--ui-space-inset); }
.order-card__countdown { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--v5-warning-ink); font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.order-card__pay { flex: none; margin-left: auto; }
.order-card__pending-copy { flex: 1 1 8em; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.order-card__pay-note { color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); overflow-wrap: break-word; }
/* Card action disabled (03 §3.1 P-67): 50%, no press feedback. */
.order-card__pay-action--blocked { opacity: .5; cursor: default; }
/* Payment cards: the kind and method line wraps in long languages instead of hiding its end. */
.order-card__meta--wrap { white-space: normal; overflow: visible; overflow-wrap: break-word; }
/* Every order sits in the swipe wrapper; only an expired order's wrapper clips and rounds, so the delete zone it reveals
   meets the card with a straight edge and both share the card's corners (board 我的订单 · 左滑). */
.orders-list .order-swipe { overflow: visible; }
.orders-list .order-swipe :deep(.conversation-swipe__content) { background: transparent; }
.orders-list .order-swipe--live { overflow: hidden; border-radius: var(--ui-radius-surface); }
[data-theme="light"] .orders-list .order-swipe--live { box-shadow: var(--v5-glass-shadow); }
.order-swipe--live .order-card { border-radius: 0; }
[data-theme="light"] .order-swipe--live .order-card:not(.nx-tint) { box-shadow: none; }
.order-swipe--live .order-card:focus-visible { outline-offset: -2px; }
.orders-list .order-swipe--live :deep(.conversation-swipe__delete) { inset: 0 0 0 auto; }
/* Refused source (R4): a hint line on the page floor (design-rules: warning icon, ink text), support link right, wrapping under it when narrow. */
/* Each load-more text button centred on its own line; the padding keeps its 44px target clear of the next one. */
.orders-pagination__more { display: flex; justify-content: center; padding: 14px 0; }
.orders-denied { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px; margin-bottom: 12px; }
.orders-denied__icon { flex: none; margin-top: 2px; color: var(--v5-warning-ink); }
.orders-denied__copy { flex: 1 1 160px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.orders-denied__title { color: var(--v5-ink); font: 500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.orders-denied__desc { color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.orders-denied__link { flex: none; margin-left: auto; }
/* Retained-orders line: note role, auxiliary ink, page inset; 8px above the list (03 §3.4, 10.1). */
/* Kept data after a failed read: the batch's retained line (warning icon and one line, as the bank top-up's .nx-bank-retained). */
.orders-retained { display: flex; align-items: flex-start; gap: 8px; margin: 0 16px 8px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.orders-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
/* First-read placeholders: still, in the card's own sizes (03 §3.4). */
.orders-loading { margin-bottom: 12px; }
.orders-loading__thumb { flex: none; width: 96px; height: 80px; border-radius: 12px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.orders-loading__line { height: 14px; margin-top: 8px; border-radius: 7px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.orders-loading__line--short { width: 55%; }
.orders-filter-empty { display: block; padding: 32px 16px; text-align: center; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
</style>
