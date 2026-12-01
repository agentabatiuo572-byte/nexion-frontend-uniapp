<!--
  Receipts — ported from Nexion-prototype/app/(main)/me/receipts/page.tsx.
  Remote mode separates Proof-of-Compute from VietQR top-up receipts and keeps
  loading, error, empty, and pagination state scoped to the selected kind.
  Local fallback is a Proof-of-Compute receipt list with horizontally-scrollable
  category tabs (All / IG / VG / LL / FT / EM / SP / KY), a clear-all action,
  and a month-agnostic row list that opens the ReceiptModal detail.
  clear →
  confirm() (destructive). Long-press a row copies its signature (uni.
  setClipboardData, P-028). SetPageHeader → SubPageHeader. Wrapped in
  <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <view style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/me/me" :title="remoteReceiptsMode ? t.receipt.pageTitle : t.receipt.title" />

      <view v-if="remoteReceiptsMode" style="margin: 0 16px">
        <!-- 收益凭证／充值收据 swap the whole page under one umbrella title (收据), with no main switch above them, so this is the main switch
             (03 §3.7): the shared GlassSegments glass track with a flat well; tab semantics, arrow keys and focus come with it. -->
        <GlassSegments :label="t.receipt.kindGroupLabel" :model-value="remoteReceiptKind" :options="remoteKindOptions" style="margin-bottom: 12px" @select="selectRemoteReceiptKind" />
        <EmptyState
          v-if="showRemoteReceiptInitialError"
          kind="recoverable-error" page
          :title="receiptDenial || t.empty.errorTitle"
          :desc="receiptDenial ? undefined : t.empty.errorDesc"
          title-id="receipts-result"
          :cta-disabled="receiptInitialCooling"
          :cta-busy="receiptReadBusy"
          :cta-note="receiptInitialCooling && !receiptDenial ? t.topupChrome.depositReadRetrying : undefined"
          :cta-label="t.ui.reload"
          emphasis
          @cta="retryRemoteReceipts"
        />
        <!-- An empty list offers its next step (03 §3.4 空数据): top-up for deposits, Earn for earnings; EmptyState draws it as neutral glass M (03 §3.1). -->
        <EmptyState v-else-if="remoteReceiptConfirmedEmpty" kind="empty-list" :title="remoteReceiptEmptyTitle" :desc="remoteReceiptEmptyHint"
          :cta-label="remoteReceiptKind === 'deposit' ? t.me.topup : t.tabs.earn" @cta="navTo(remoteReceiptKind === 'deposit' ? '/pages/me/wallet-topup' : '/pages/earn/earn')" />
        <!-- First read with nothing to show yet (03 §3.4). Past the failure and empty branches, no items means the selected tab's
             first read is pending: compute is loading, deposit is idle until the account binds and then loading. Still rows at a
             loaded row's size where the rows land, so the list does not jump when they arrive; no shimmer. Same placeholder as
             the service and notification lists; screen readers hear 加载中. Both kinds share one row shape: title and subtitle
             on the left, the amount and a 12/16 line on the right. -->
        <view v-else-if="remoteReceiptItems.length === 0" class="receipts-skeleton" :style="remoteListStyle" role="status" aria-live="polite" data-placeholder="receipts">
          <text class="nx-sr-only">{{ t.help.loadingMore }}</text>
          <view v-for="n in 5" :key="n" class="flex items-center" :style="rowStyle(n - 1, 5)" aria-hidden="true">
            <view class="flex-1 min-w-0">
              <view class="receipts-skeleton__line receipts-skeleton__line--title" :style="rowTitleStyle">&#8203;</view>
              <view class="receipts-skeleton__line receipts-skeleton__line--sub" :style="rowSubStyle">&#8203;</view>
            </view>
            <view class="shrink-0 receipts-skeleton__end" style="margin-left: 8px">
              <view class="receipts-skeleton__line receipts-skeleton__line--amount" :style="computeAmountStyle">&#8203;</view>
              <view class="receipts-skeleton__line receipts-skeleton__line--date" :style="rowDateStyle">&#8203;</view>
            </view>
          </view>
        </view>
        <template v-else>
        <!-- Rows kept from the last confirmed read while a re-read fails: one line above them, no button (03 §3.4, R2). -->
        <view v-if="selectedReceiptsRetained" class="receipts-retained" role="status">
          <svg class="receipts-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
          <text>{{ t.rewards.retainedData }}</text>
        </view>
        <!-- Every deposit amount is USDT: the unit heads the amount column once, each row reads it (03 §3.6.1), as 最近充值. -->
        <view v-if="remoteReceiptKind === 'deposit'" class="receipts-unit-head" aria-hidden="true"><text>{{ t.topupFlow.unitHead }}</text></view>
        <view :style="remoteListStyle" data-receipts-list>
          <template v-if="remoteReceiptKind === 'compute'">
            <view
              v-for="(r, i) in remoteComputeReceiptItems"
              :key="`compute:${r.receiptNo}`"
              class="flex items-center active:opacity-80"
              :style="rowStyle(i, remoteComputeReceiptItems.length)"
              role="button"
              tabindex="0"
              :aria-label="computeRowLabel(r)"
              @click.stop="openRemoteComputeReceipt(r)"

              @keydown.enter.stop.prevent="openRemoteComputeReceipt(r)" @keydown.space.stop.prevent="openRemoteComputeReceipt(r)"
            >
              <view class="flex-1 min-w-0">
                <!-- The shown number, middle-ellipsized with its last 6 kept (03 §3.6.1); the row's label carries it whole. -->
                <NxCodeValue :value="r.displayReceiptNo || r.receiptNo" label="" :copyable="false" :style="rowTitleStyle" />
                <text class="block" style="display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: break-word" :style="rowSubStyle">{{ receiptLine(computeTaskLine(r)) }}</text>
              </view>
              <!-- Each credited asset on its own line, same figure role as the message row (04.5, 10.1). -->
              <view class="text-right shrink-0" style="margin-left: 8px">
                <text v-for="amount in creditedAmounts(r.rewardUsdt, r.rewardNex)" :key="amount.unit" class="block" :style="computeAmountStyle">{{ amount.sign }}{{ amount.value }}&nbsp;<text :style="computeUnitStyle">{{ amount.unit }}</text></text>
                <text class="block" :style="rowDateStyle">{{ shortDate(r.completedAt) }}</text>
              </view>
            </view>
          </template>
          <template v-if="remoteReceiptKind === 'deposit'">
            <view v-for="(row, i) in remoteVietQrRows" :key="row.receipt.receiptNo" class="flex items-center" :style="rowStyle(i, remoteVietQrRows.length)">
              <view class="flex-1 min-w-0">
                <!-- Receipt and payment numbers are long codes: middle ellipsis keeping the last 6, full text for screen readers
                     (03 §3.6.1). The date keeps its whole text; the payment number gives way first. -->
                <NxCodeValue :value="row.receipt.receiptNo" label="" :copyable="false" :style="rowTitleStyle" />
                <view class="flex items-center min-w-0" :style="rowSubStyle">
                  <NxCodeValue :value="row.receipt.intentNo" label="" :copyable="false" :style="rowSubCodeStyle" />
                  <text :style="rowSubTailStyle"><text aria-hidden="true" style="color: var(--v5-ink-4); margin: 0 4px">·</text>{{ shortDate(row.receipt.createdAt) }}</text>
                </view>
              </view>
              <!-- The amount in the card-figure role like a compute row (01 §1.2, 10.1), digits only under the column's unit; the
                   status under it in 12/16 status text by the 03 §3.8 mapping, as the top-up page's deposit rows. -->
              <view class="text-right shrink-0" style="margin-left: 8px">
                <text class="block" :style="remoteAmountStyle(row.credited)">{{ row.amount }}<text v-if="row.credited" class="nx-sr-only">&nbsp;USDT</text></text>
                <text class="block" :style="remoteStatusStyle(row.tone)">{{ row.status }}</text>
              </view>
            </view>
          </template>
        </view>
        </template>
        <!-- 加载更多 is an in-place text button (03 §3.1): brand, no arrow, 44px target; busy shows NxButton's spinner. A tap while a
             page read cools down still reaches the handler, which answers with the one load-more toast (03 §3.5.2 分页). -->
        <view v-if="remoteReceiptHasMore && !showRemoteReceiptInitialError" class="flex justify-center" style="margin: 12px 0 16px" data-receipts-more>
          <NxButton variant="text" size="small" :label="t.receipt.loadMore" :busy="remoteMoreLoading" :busy-label="t.help.loadingMore" @click="loadSelectedMoreRemoteReceipts" />
        </view>
      </view>

      <!-- Tabs + clear-all -->
      <view v-if="!remoteReceiptsMode" class="flex items-center" :style="tabsRowStyle">
        <GlassSegments :label="t.receipt.categoryGroupLabel" v-model="tab" :options="categoryOptions" layout="scroll" class="flex-1 min-w-0"  />
        <view v-if="receipts.length > 0" class="grid place-items-center shrink-0 active:opacity-70" :style="clearBtnStyle" role="button" tabindex="0" :aria-label="t.receipt.clearAll" @click="handleClearAll" @keydown.enter.prevent="handleClearAll" @keydown.space.prevent="handleClearAll">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-3)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" x2="10" y1="11" y2="17" /><line x1="14" x2="14" y1="11" y2="17" /></svg>
        </view>
      </view>

      <!-- Empty -->
      <EmptyState v-if="!remoteReceiptsMode && filtered.length === 0" kind="empty-list" :title="t.empty.listTitle" :desc="t.empty.listDesc" />

      <!-- List -->
      <view v-else-if="!remoteReceiptsMode" :style="listStyle">
        <view
          v-for="(r, i) in visibleReceipts"
          :key="`${r.signature}-${i}`"
          class="flex items-center active:opacity-80"
          :style="rowStyle(i)"
          role="button"
          tabindex="0"
          :aria-label="`${r.model} ${typeLabel(r)}`"
          @click="open = r"

          @keydown.enter.prevent="open = r" @keydown.space.prevent="open = r"
          @longpress="copySig(r)"
        >
          <view class="grid place-items-center shrink-0" :style="rowIconStyle(r)">
            <ReceiptCatIcon :category="r.category" :color="r.category === 'KY' ? 'var(--v5-brand-2)' : 'var(--v5-brand)'" />
          </view>
          <view class="flex-1 min-w-0">
            <view class="truncate" :style="rowTitleStyle">
              <text>{{ r.model }}</text>
              <text style="color: var(--v5-ink-4); margin: 0 4px">·</text>
              <text style="color: var(--v5-ink-3)">{{ typeLabel(r) }}</text>
            </view>
            <view class="truncate" :style="rowSubStyle">
              <text>{{ r.client }}</text>
              <text style="color: var(--v5-ink-4); margin: 0 4px">·</text>
              <text class="font-mono-tabular tabular-nums">#{{ r.id }}</text>
            </view>
          </view>
          <view class="text-right shrink-0" style="margin-left: 8px">
            <text class="block tabular-nums" :class="{ 'nx-before-check': r.category === 'KY' }" :style="rowAmountStyle(r)">{{ rowAmount(r) }}</text>
            <text class="block" :style="rowDateStyle">{{ shortDate(r.settledAt) }}</text>
          </view>
        </view>
      </view>

      <!-- Always mounted (even while empty) so the observer below attaches at
           first mount rather than missing it if this tab starts with 0 items. -->
      <view v-if="!remoteReceiptsMode" ref="loadMoreSentinel" style="height: 1px" />


    </view>
    <template #pageFixed>
      <ReceiptModal :receipt="open" :title="remoteReceiptsMode ? earningCopy.receiptTitle : undefined" :state="linkedReceiptDetail?.state ?? 'ready'" @close="closeReceiptDetail" />
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { displayTimestamp, formatDisplayDate, formatDisplayTime } from "@/lib/display-date";
import { receiptLine } from "@/lib/receipt-line";
import { creditedAmounts, formatAmount, formatTruncatedAmount } from "@/lib/amount-display";
import { computed, nextTick, ref, watchEffect, watch, onUnmounted, type CSSProperties } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import EmptyState from "@/components/empty-state.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import ReceiptCatIcon from "@/components/me/receipt-cat-icon.vue";
import ReceiptModal from "@/components/me/receipt-modal.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { workloadLabel } from "@/lib/workload-label";
import { useReceipts, filterByCategory } from "@/store/receipts";
import type { Receipt, ReceiptCategory } from "@/mock/receipt";
import { confirm, toast } from "@/store/ui";
import { useScrollGrowProgress } from "@/composables/use-scroll-grow-progress";
import { isReceiptUnavailable } from "@/lib/earning-receipt-status";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { apiClient, apiRuntimeConfig, remoteApiEnabled, sessionVault, taskAssignmentApi } from "@/api/runtime";
import type { CanonicalComputeReceipt, CanonicalComputeReceiptSummary } from "@/api/task-assignment-api";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import { earningCreditCopy } from "@/i18n/earning-credit";
import { uiLocale } from "@/i18n";
import { useLocaleStore } from "@/store/locale";
import { useDeposits, type ServerReceiptListItem } from "@/store/deposits";
import { useApp } from "@/store/app";
import { navTo, takeNavigationQuery } from "@/lib/route";
import NxButton from "@/components/ui/nx-button.vue";

import { presentVietQrReceipt, type VietQrReceiptStatusKey } from "@/lib/vietqr-receipt-presentation";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { hasVisiblePullRefresh, registerActivePageRefresh } from "@/lib/active-page-refresh";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { appReadForeground, documentReadVisible, foregroundReadAllowed } from "@/lib/foreground-read";
import { useMeEntryRead } from "@/composables/use-me-entry-read";
import { latestMeReceipt } from "@/lib/me-entry-facts";
import { rememberMeReceiptSummary } from "@/lib/me-receipt-summary";
import { useMeEntrySeen } from "@/store/me-entry-seen";
import { createReceiptsPageRequestFence } from "./receipts-page-request-fence";
import { canLoadRemoteComputeMore } from "./receipts-page-pagination";

type Tab = "ALL" | ReceiptCategory;
type RemoteReceiptKind = "compute" | "deposit";
const TAB_ORDER: Tab[] = ["ALL", "IG", "VG", "LL", "FT", "EM", "SP", "KY"];
const REMOTE_RECEIPT_KINDS: RemoteReceiptKind[] = ["compute", "deposit"];
// One screen's worth per load — reduces initial render + (future) server load.
const PAGE_SIZE = 10;

const t = useT();
const computeCopy = useComputeV2Copy();
const locale = useLocaleStore();
// One receipt opened on this page is titled with the page's own name (收益凭证), whatever its execution mode.
const earningCopy = computed(() => earningCreditCopy[uiLocale(locale.code)]);
const app = useApp();
const depositsStore = useDeposits();
const receiptsPageFence = createReceiptsPageRequestFence(
  () => app.accountKey,
  () => app.accountBindingEpoch,
);
// Remote mode owns the entire receipt surface. Never construct
// the local store in a remote session: its setup reads account-scoped localStorage.
const remoteReceiptsMode = remoteApiEnabled;
const remoteReceiptKind = ref<RemoteReceiptKind>("compute");
const remoteComputeReceiptItems = ref<CanonicalComputeReceiptSummary[]>([]);
const remoteComputeReceiptNextOffset = ref<number | null>(null);
const remoteComputeReceiptNextCursor = ref<string | null>(null);
const remoteComputeReceiptLoading = ref(remoteReceiptsMode);
const remoteComputeInitialLoading = ref(remoteReceiptsMode);
const remoteComputeReceiptStatus = ref<"loading" | "ready" | "error">(
  remoteReceiptsMode ? "loading" : "ready",
);
const computeFirstFailure = ref<unknown>(null);
const computeDenial = ref<unknown>(null);
const computeFirstRetryAt = ref(0);
let computeMoreRetryAt = 0;
let detailRetryAt = 0;
const remoteComputeMoreLoading = ref(false);
let computeReceiptRead: { append: boolean; result: Promise<boolean> } | null = null;
const remoteDepositMoreLoading = ref(false);
const remoteVietQrReceiptItems = computed<ServerReceiptListItem[]>(() => depositsStore.remoteReceipts);
const remoteVietQrInitialLoading = computed(() => depositsStore.remoteReceiptInitialReading);
const remoteReceiptItems = computed(() => remoteReceiptKind.value === "compute"
  ? remoteComputeReceiptItems.value
  : remoteVietQrReceiptItems.value);
const remoteReceiptLoading = computed(() => remoteReceiptKind.value === "compute"
  ? remoteComputeReceiptLoading.value
  : remoteVietQrInitialLoading.value);
const remoteReceiptInitialStatus = computed(() => remoteReceiptKind.value === "compute"
  ? remoteComputeReceiptStatus.value
  : depositsStore.remoteReceiptInitialStatus);
const remoteMoreLoading = computed(() => remoteReceiptKind.value === "compute"
  ? remoteComputeMoreLoading.value
  : remoteDepositMoreLoading.value);
const remoteReceiptHasMore = computed(() => remoteReceiptKind.value === "compute"
  ? remoteComputeReceiptNextCursor.value !== null || remoteComputeReceiptNextOffset.value !== null
  : depositsStore.remoteReceiptNextOffset !== null);
const remoteReceiptConfirmedEmpty = computed(() => remoteReceiptItems.value.length === 0 && (remoteReceiptKind.value === "compute"
  ? remoteReceiptInitialStatus.value === "ready" : depositsStore.remoteReceiptConfirmedEmpty === true));
const showRemoteReceiptInitialError = computed(() => remoteReceiptInitialStatus.value === "error"
  && remoteReceiptItems.value.length === 0 && !remoteReceiptConfirmedEmpty.value);
const viewingDeposit = () => remoteReceiptsMode && receiptPageVisible.value && remoteReceiptKind.value === "deposit";
const receiptDenial = computed(() => {
  const cause = remoteReceiptKind.value === "compute" ? computeDenial.value
    : depositsStore.remoteReceiptInitialFailure?.kind === "denied" ? depositsStore.remoteReceiptInitialFailure.cause : null;
  return cause ? geoPolicyUserMessage(cause, t.value.geoPolicy) ?? t.value.rewards.readDenied : "";
});
const selectedReceiptsRetained = computed(() => remoteReceiptKind.value === "deposit" ? depositsStore.remoteReceiptRetained
  : remoteComputeReceiptItems.value.length > 0 && isTransientReadFailure(computeFirstFailure.value));
const receiptReadBusy = computed(() => manualReloading.value);
const manualReloading = ref(false);
const receiptClock = ref(Date.now());
const depositInitialRetryAt = computed(() => depositsStore.remoteReceiptInitialRetryAt);
const receiptInitialCooling = computed(() => (remoteReceiptKind.value === "compute" ? computeFirstRetryAt.value
  : depositInitialRetryAt.value) > receiptClock.value);
const depositMoreCooling = computed(() => remoteReceiptKind.value === "deposit"
  && depositsStore.remoteReceiptMoreRetryAt > receiptClock.value);
useVisibleInterval(() => { receiptClock.value = Date.now(); }, 1000, () => receiptInitialCooling.value || depositMoreCooling.value);
const remoteReceiptEmptyTitle = computed(() => remoteReceiptKind.value === "compute"
  ? computeCopy.value.emptyReceipts
  : t.value.receipt.depositEmptyTitle);
const remoteReceiptEmptyHint = computed(() => remoteReceiptKind.value === "compute"
  ? computeCopy.value.receiptsHint
  : t.value.receipt.depositEmptyHint);
const receiptsStore = remoteReceiptsMode ? null : useReceipts();
const tab = ref<Tab>("ALL");
const open = ref<Receipt | CanonicalComputeReceipt | null>(null);
type LinkedReceiptDetail = { receiptNo: string; state: "loading" | "failed" | "unavailable" };
const linkedReceiptDetail = ref<LinkedReceiptDetail | null>(null);
const pendingDirectReceiptNo = ref<string | null>(null);
const directReceiptFailed = ref(false);
let receiptRequestEpoch = 0;
let linkedReceiptNo: string | null = null;
const initialAccountEpoch = app.accountBindingEpoch;
const visibleCount = ref(PAGE_SIZE);
watch(tab, () => { visibleCount.value = PAGE_SIZE; });

const receipts = computed(() => receiptsStore?.receipts ?? []);
const filtered = computed(() => filterByCategory(receipts.value, tab.value));
const visibleReceipts = computed(() => filtered.value.slice(0, visibleCount.value));
const hasMore = computed(() => visibleCount.value < filtered.value.length);

// A deposit row's view. The amount is digits only under the column's USDT head, cut to two decimals as on the top-up pages
// (06 金额: display only); a receipt that is not credited shows "—". The status tone follows 03 §3.8: credited success, still
// open (pending review, return in progress, unconfirmed) warning, returned and cancelled neutral.
type DepositStatusTone = "success" | "warning" | "muted";
const DEPOSIT_STATUS_TONE: Record<VietQrReceiptStatusKey, DepositStatusTone> = {
  credited: "success", review: "warning", returnPending: "warning", unknown: "warning", returned: "muted", cancelled: "muted",
};
const remoteVietQrRows = computed(() => remoteVietQrReceiptItems.value.map((receipt: ServerReceiptListItem) => {
  const presentation = presentVietQrReceipt(receipt.status, receipt.creditedUsdt);
  return {
    receipt,
    credited: presentation.credited,
    amount: presentation.credited ? `+${formatTruncatedAmount(receipt.creditedUsdt)}` : "—",
    status: t.value.receipt.vietQrStatus[presentation.statusKey],
    tone: DEPOSIT_STATUS_TONE[presentation.statusKey],
  };
}));

const receiptPageVisible = ref(false);
const receiptEntryRead = useMeEntryRead(() => receiptPageVisible.value);
const entrySeen = useMeEntrySeen();
let pendingReceiptSeen: (() => void) | null = null;
let receiptPageRequestEpoch = 0;

function confirmVisibleReceiptList(): void {
  if (open.value || linkedReceiptDetail.value || linkedReceiptNo || remoteComputeInitialLoading.value
    || remoteReceiptKind.value !== "compute") return;
  const confirm = pendingReceiptSeen;
  pendingReceiptSeen = null;
  confirm?.();
}

watch([open, linkedReceiptDetail], confirmVisibleReceiptList, { flush: "post" });
watch([appReadForeground, documentReadVisible], ([foreground, visible]) => {
  if (!foreground || !visible) pendingReceiptSeen = null;
});

function loadRemoteComputeReceipts(offset: number, append: boolean, cursor: string | null = null): Promise<boolean> {
  if (computeReceiptRead) {
    return !append && !computeReceiptRead.append ? computeReceiptRead.result : Promise.resolve(false);
  }
  if (!remoteReceiptsMode || !receiptsPageFence.isVisible() || !protectedReadReady(app.accountKey)
    || remoteComputeReceiptLoading.value || Date.now() < (append ? computeMoreRetryAt : computeFirstRetryAt.value)) return Promise.resolve(false);
  const result = readRemoteComputeReceipts(offset, append, cursor).finally(() => {
    if (computeReceiptRead?.result === result) computeReceiptRead = null;
  });
  computeReceiptRead = { append, result };
  return result;
}

async function readRemoteComputeReceipts(offset: number, append: boolean, cursor: string | null): Promise<boolean> {
  const requestEpoch = ++receiptPageRequestEpoch;
  const requestScope = receiptsPageFence.capture("compute");
  const expectedAccountKey = app.accountKey;
  const expectedBindingEpoch = app.accountBindingEpoch;
  const current = () => requestEpoch === receiptPageRequestEpoch && receiptsPageFence.isCurrent(requestScope)
    && expectedAccountKey === app.accountKey && expectedBindingEpoch === app.accountBindingEpoch;
  const seenRead = !append ? receiptEntryRead.capture("receipts") : null;
  if (!append) {
    pendingReceiptSeen = null;
    remoteComputeInitialLoading.value = true;
  }
  remoteComputeReceiptLoading.value = true;
  try {
    const page = await taskAssignmentApi.receipts(offset, 20, cursor);
    if (!current()) return false;
    if (append && cursor !== null && page.nextCursor === cursor) {
      throw new Error("TASK_RECEIPT_CURSOR_NOT_ADVANCING");
    }
    remoteComputeReceiptItems.value = append
      ? [...remoteComputeReceiptItems.value, ...page.items]
      : page.items;
    remoteComputeReceiptNextOffset.value = page.nextOffset;
    remoteComputeReceiptNextCursor.value = page.nextCursor;
    computeMoreRetryAt = 0;
    if (!append) {
      remoteComputeReceiptStatus.value = "ready";
      computeDenial.value = computeFirstFailure.value = null;
      computeFirstRetryAt.value = 0;
    }
    if (seenRead?.current()) {
      const latestAt = latestMeReceipt(page.items);
      rememberMeReceiptSummary(latestAt);
      pendingReceiptSeen = () => {
        if (seenRead.current() && receiptsPageFence.isCurrent(requestScope)) {
          entrySeen.record("receipts", latestAt, seenRead.scope, true);
        }
      };
    }
    return true;
  } catch (cause) {
    if (!current()) return false;
    const retryAt = isHttpReadRateLimit(cause) ? Date.now() + (cause.retryAfterMs ?? 30_000) : 0;
    if (isReadAuthorizationDenial(cause)) {
      computeDenial.value = cause;
      computeFirstFailure.value = null;
      remoteComputeReceiptStatus.value = "error";
      remoteComputeReceiptItems.value = [];
      remoteComputeReceiptNextOffset.value = remoteComputeReceiptNextCursor.value = null;
      pendingReceiptSeen = null;
      rememberMeReceiptSummary(null);
      closeReceiptDetail();
    } else if (append) {
      computeMoreRetryAt = retryAt;
      toast.error(t.value.ui.loadMoreFailed);
    } else {
      computeFirstRetryAt.value = retryAt;
      receiptClock.value = Date.now();
      if (!computeDenial.value) computeFirstFailure.value = cause;
      if (!isTransientReadFailure(cause) || remoteComputeReceiptStatus.value !== "ready") {
        remoteComputeReceiptStatus.value = "error";
      }
    }
    return false;
  } finally {
    if (current()) {
      remoteComputeReceiptLoading.value = false;
        if (!append) {
          remoteComputeInitialLoading.value = false;
          await nextTick();
          confirmVisibleReceiptList();
        }
      }
  }
}

async function loadSelectedMoreRemoteReceipts(): Promise<void> {
  if (!remoteReceiptsMode || remoteMoreLoading.value || !receiptsPageFence.isVisible()) return;
  if (remoteReceiptKind.value === "compute") {
    if (!canLoadRemoteComputeMore({
      initialLoading: remoteComputeInitialLoading.value,
      moreLoading: remoteComputeMoreLoading.value,
      nextOffset: remoteComputeReceiptNextOffset.value,
      nextCursor: remoteComputeReceiptNextCursor.value,
    })) return;
    const cursor = remoteComputeReceiptNextCursor.value;
    const offset = remoteComputeReceiptNextOffset.value;
    if (offset === null && cursor === null) return;
    if (Date.now() < computeMoreRetryAt) { toast.error(t.value.ui.loadMoreFailed); return; }
    const requestScope = receiptsPageFence.capture("compute-more");
    remoteComputeMoreLoading.value = true;
    try {
      await loadRemoteComputeReceipts(offset ?? 0, true, cursor);
    } finally {
      if (receiptsPageFence.isCurrent(requestScope)) remoteComputeMoreLoading.value = false;
    }
    return;
  }
  if (depositsStore.remoteReceiptNextOffset === null) return;
  if (depositMoreCooling.value) { toast.error(t.value.ui.loadMoreFailed); return; }
  const requestScope = receiptsPageFence.capture("deposit-more");
  remoteDepositMoreLoading.value = true;
  try {
    const result = await depositsStore.loadMoreRemoteVietQrReceipts(viewingDeposit);
    if (result === "failed" && receiptsPageFence.isCurrent(requestScope)) toast.error(t.value.ui.loadMoreFailed);
  } finally {
    if (receiptsPageFence.isCurrent(requestScope)) remoteDepositMoreLoading.value = false;
  }
}

async function retryRemoteReceipts(): Promise<void> {
  if (manualReloading.value || remoteReceiptLoading.value || remoteMoreLoading.value || receiptInitialCooling.value) return;
  manualReloading.value = true;
  try {
    if (remoteReceiptKind.value === "compute") await loadRemoteComputeReceipts(0, false);
    else if (viewingDeposit()) await depositsStore.refreshRemoteVietQrReceipts({ visible: viewingDeposit, reauthorize: true });
  } finally {
    manualReloading.value = false;
  }
}

const viewingCompute = () => remoteReceiptsMode && receiptPageVisible.value && remoteReceiptKind.value === "compute";
useAutoRecovery({
  active: viewingCompute,
  failed: () => !!computeFirstFailure.value && !computeDenial.value && !remoteReceiptLoading.value && !remoteMoreLoading.value,
  retry: () => loadRemoteComputeReceipts(0, false),
  retryNotBefore: () => computeFirstRetryAt.value,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
  pullManagedByPage: true,
});
watch(viewingCompute, (visible, _previous, onCleanup) => {
  if (!visible) return;
  onCleanup(registerActivePageRefresh(async () => {
    const scope = receiptsPageFence.capture("compute-refresh");
    const pending = computeReceiptRead;
    if (pending?.append) {
      await pending.result;
      if (!receiptsPageFence.isCurrent(scope)) return;
      if (computeDenial.value) throw new Error("COMPUTE_RECEIPTS_READ_FAILED");
    }
    if (!(await loadRemoteComputeReceipts(0, false))) throw new Error("COMPUTE_RECEIPTS_READ_FAILED");
  }, "pages/me/receipts"));
}, { flush: "post" });
watch(foregroundReadAllowed, (allowed, previous) => {
  if (allowed && !previous && viewingCompute() && computeDenial.value) void loadRemoteComputeReceipts(0, false);
});

useAutoRecovery({
  active: viewingDeposit,
  failed: () => !!depositsStore.remoteReceiptInitialFailure && !receiptDenial.value
    && !remoteVietQrInitialLoading.value && !remoteDepositMoreLoading.value,
  retry: () => depositsStore.refreshRemoteVietQrReceipts({ visible: viewingDeposit, preserveLoadedPages: true }),
  retryNotBefore: () => depositInitialRetryAt.value,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
  pullManagedByPage: true,
});
// While a known bank payment is pending, refresh the independent receipt history; failures belong to recovery.
useVisibleInterval(() => {
  if (depositsStore.remoteReceiptInitialFailure) return;
  void depositsStore.refreshRemoteVietQrReceipts({ visible: viewingDeposit, preserveLoadedPages: true });
}, 3000, () => viewingDeposit() && foregroundReadAllowed() && !receiptDenial.value
  && depositsStore.hasPendingRemoteVietQrWork());

watch(viewingDeposit, (visible, _previous, onCleanup) => {
  if (!visible) return;
  onCleanup(registerActivePageRefresh(async () => {
    const result = await depositsStore.refreshRemoteVietQrReceipts({ visible: viewingDeposit, reauthorize: true });
    if (result !== "confirmed") throw new Error("VIETQR_RECEIPTS_READ_FAILED");
  }, "pages/me/receipts"));
}, { flush: "post" });

useAutoRecovery({
  active: () => linkedReceiptDetail.value !== null || pendingDirectReceiptNo.value !== null,
  failed: () => linkedReceiptDetail.value?.state === "failed" || directReceiptFailed.value,
  retry: () => pendingDirectReceiptNo.value ? readRemoteComputeReceipt(pendingDirectReceiptNo.value) : readLinkedReceipt(),
  retryNotBefore: () => detailRetryAt,
  repeatMs: 30_000,
});

function loadSelectedRemoteReceipts(): void {
  // After an H5 reload the session is restored after the page shows; the account watch reads once it is bound.
  if (!remoteReceiptsMode || !receiptsPageFence.isVisible() || !protectedReadReady(app.accountKey)) return;
  if (remoteReceiptKind.value === "compute") void loadRemoteComputeReceipts(0, false);
}

watch([viewingDeposit, foregroundReadAllowed, () => app.accountBindingEpoch], ([visible, allowed, epoch], previous) => {
  if (!visible || !allowed) return;
  const reauthorize = !!previous && (previous[2] !== epoch || (!previous[1] && previous[0]) || depositVisitResumed);
  depositVisitResumed = false;
  void depositsStore.refreshRemoteVietQrReceipts({ visible: viewingDeposit, reauthorize });
}, { flush: "post" });

function selectRemoteReceiptKind(kind: RemoteReceiptKind): void {
  if (remoteReceiptKind.value === kind) return;
  closeReceiptDetail();
  invalidateRemoteReceiptsPage();
  remoteReceiptKind.value = kind;
  if (kind === "compute") loadSelectedRemoteReceipts();
}
function openRemoteComputeReceipt(task: CanonicalComputeReceiptSummary): Promise<void> {
  closeReceiptDetail();
  pendingDirectReceiptNo.value = task.receiptNo;
  directReceiptFailed.value = false;
  detailRetryAt = 0;
  return readRemoteComputeReceipt(task.receiptNo);
}

function closeReceiptDetail(): void {
  receiptRequestEpoch += 1;
  linkedReceiptDetail.value = null;
  pendingDirectReceiptNo.value = null;
  directReceiptFailed.value = false;
  open.value = null;
}

async function readRemoteComputeReceipt(receiptNo: string, linked?: LinkedReceiptDetail): Promise<void> {
  if (!remoteReceiptsMode || !receiptsPageFence.isVisible() || !protectedReadReady(app.accountKey)) return;
  const retryAt = apiClient.readCooldownUntil?.(`/api/tasks/receipts/${encodeURIComponent(receiptNo)}`) ?? 0;
  if (Date.now() < retryAt) {
    detailRetryAt = retryAt;
    if (linked) linked.state = "failed";
    else directReceiptFailed.value = true;
    return;
  }
  const requestEpoch = ++receiptRequestEpoch;
  const requestScope = receiptsPageFence.capture("detail");
  const isCurrent = () => requestEpoch === receiptRequestEpoch && receiptsPageFence.isCurrent(requestScope)
    && (!linked || foregroundReadAllowed());
  try {
    const detail = await taskAssignmentApi.receipt(receiptNo);
    if (!isCurrent()) return;
    detailRetryAt = 0;
    open.value = detail;
    if (linked) linkedReceiptDetail.value = null;
    else {
      pendingDirectReceiptNo.value = null;
      directReceiptFailed.value = false;
    }
  } catch (cause) {
    if (!isCurrent()) return;
    if (isHttpReadRateLimit(cause)) detailRetryAt = Date.now() + (cause.retryAfterMs ?? 30_000);
    if (isReadAuthorizationDenial(cause)) open.value = null;
    if (!linked) {
      directReceiptFailed.value = isTransientReadFailure(cause);
      if (!directReceiptFailed.value) {
        pendingDirectReceiptNo.value = null;
        toast.error(t.value.wallet.receiptsUnavailableTitle, t.value.wallet.receiptsUnavailableBody);
      }
      return;
    }
    linked.state = isReceiptUnavailable(cause) || isReadAuthorizationDenial(cause) ? "unavailable" : "failed";
    if (linked.state === "failed") throw cause;
  }
}

async function readLinkedReceipt(): Promise<void> {
  const linked = linkedReceiptDetail.value;
  if (linked && foregroundReadAllowed()) await readRemoteComputeReceipt(linked.receiptNo, linked);
}

watch(foregroundReadAllowed, allowed => {
  if (allowed && linkedReceiptDetail.value?.state === "loading") {
    void readLinkedReceipt().catch(() => { /* The failed state starts shared read recovery. */ });
  }
});

function openLinkedReceipt(): void {
  if (!linkedReceiptNo || !remoteReceiptsMode || !receiptsPageFence.isVisible()
    || app.accountKey === "default" || !sessionVault.read()) return;
  linkedReceiptDetail.value = { receiptNo: linkedReceiptNo, state: "loading" };
  linkedReceiptNo = null;
  void readLinkedReceipt().catch(() => { /* The failed state starts shared read recovery. */ });
}

watch(
  () => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const,
  ([accountKey, epoch], previous) => {
    if (!remoteReceiptsMode) return;
    // A cold H5 entry can load before the first authenticated binding.
    if (previous && !(previous[0] === "default" && accountKey !== "default" && epoch === initialAccountEpoch + 1)) {
      linkedReceiptNo = null;
    }
    // The deposits store resets and starts its own read during the synchronous bind.
    invalidateRemoteReceiptsPage(false);
    remoteComputeReceiptItems.value = [];
    remoteComputeReceiptStatus.value = remoteReceiptsMode ? "loading" : "ready";
    computeDenial.value = computeFirstFailure.value = null;
    computeFirstRetryAt.value = computeMoreRetryAt = detailRetryAt = 0;
    remoteComputeReceiptNextOffset.value = null;
    remoteComputeReceiptNextCursor.value = null;
    if (receiptsPageFence.isVisible()) {
      if (remoteReceiptKind.value === "compute") loadSelectedRemoteReceipts();
      openLinkedReceipt();
    }
  },
  { immediate: true },
);

function invalidateRemoteReceiptsPage(invalidateDepositReads = true): void {
  pendingReceiptSeen = null;
  closeReceiptDetail();
  receiptPageRequestEpoch += 1;
  receiptsPageFence.invalidate();
  computeReceiptRead = null;
  remoteComputeMoreLoading.value = false;
  remoteDepositMoreLoading.value = false;
  remoteComputeReceiptLoading.value = false;
  remoteComputeInitialLoading.value = false;

  if (invalidateDepositReads) depositsStore.invalidateRemoteVietQrReceiptReads();
}

onLoad((options) => {
  const pending = new URLSearchParams(takeNavigationQuery("/pages/me/receipts"));
  linkedReceiptNo = (options?.receiptNo ?? pending.get("receiptNo"))?.trim() || null;
  remoteReceiptKind.value = !linkedReceiptNo && (options?.kind ?? pending.get("kind")) === "deposit" ? "deposit" : "compute";
  openLinkedReceipt();
});

let depositVisitResumed = false;
let receiptsShownOnce = false;
onShow(() => {
  if (!remoteReceiptsMode) return;
  depositVisitResumed = receiptsShownOnce && remoteReceiptKind.value === "deposit";
  receiptsShownOnce = true;
  receiptsPageFence.show();
  receiptPageVisible.value = true;
  if (remoteReceiptKind.value === "compute") loadSelectedRemoteReceipts();
  openLinkedReceipt();
});

onHide(() => {
  if (!remoteReceiptsMode) return;
  receiptPageVisible.value = false;
  linkedReceiptNo = null;
  receiptsPageFence.hide();
  invalidateRemoteReceiptsPage();
});

onUnmounted(() => {
  if (!remoteReceiptsMode) return;
  receiptPageVisible.value = false;
  linkedReceiptNo = null;
  receiptsPageFence.hide();
  invalidateRemoteReceiptsPage();
});

// Sentinel row (always mounted so the observer attaches from the start —
// hasMore can flip true later as receipts arrive) sits at the list end;
// watchEffect re-checks on every dependency change, not just inView flips,
// so a tab/data change that leaves the sentinel already in view still loads.
// ponytail: on a viewport tall enough to fit >1 page of rows, this can load
// several pages back-to-back before the sentinel actually scrolls out of
// view (Vue's reactive re-run can outrun the browser's next real
// intersection check). Harmless on real phone viewports (one page ≈ one
// screen); if a very tall/tablet viewport needs a hard one-page-per-scroll
// cap, gate the bump behind a nextTick() + rAF pair before re-checking.
// ponytail: useScrollGrowProgress falls back to inView=true when
// IntersectionObserver is unavailable (its other 20 call sites are cosmetic
// scroll-in animations, where "show the final state" is a safe default) —
// here that fallback means pagination silently no-ops and every matching
// receipt renders at once instead of erroring. Modern App-webview targets
// (WKWebView/Android System WebView) support IntersectionObserver, so this
// should stay latent; if it ever fires for real, the fix is a local
// capability check in this file, not changing the shared composable's
// default for its other 20 cosmetic consumers.
const { elRef: loadMoreSentinel, inView: loadMoreInView } = useScrollGrowProgress({ threshold: 0 });
watchEffect(() => {
  if (loadMoreInView.value && hasMore.value) {
    visibleCount.value = Math.min(filtered.value.length, visibleCount.value + PAGE_SIZE);
  }
});

const counts = computed<Record<Tab, number>>(() => {
  const c: Record<Tab, number> = { ALL: receipts.value.length, IG: 0, VG: 0, LL: 0, FT: 0, EM: 0, SP: 0, KY: 0 };
  for (const r of receipts.value) c[r.category] += 1;
  return c;
});

/** roving tabindex 的标准行为:左右方向键移一格并选上,焦点跟到新选中项。 */
function moveCategoryTab(index: number, delta: number): void {
  const next = TAB_ORDER[(index + delta + TAB_ORDER.length) % TAB_ORDER.length];
  if (!next) return;
  tab.value = next;
  void nextTick(() => {
    if (typeof document === "undefined") return;
    document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  });
}

function tabLabel(c: Tab): string {
  const map: Record<Tab, string> = {
    ALL: t.value.receipt.tabAll,
    IG: t.value.receipt.catIG,
    VG: t.value.receipt.catVG,
    LL: t.value.receipt.catLL,
    FT: t.value.receipt.catFT,
    EM: t.value.receipt.catEM,
    SP: t.value.receipt.catSP,
    KY: t.value.receipt.catKY,
  };
  return map[c];
}

// A refused read withdraws the rows and any open receipt (R4). Focus that sat in them or in the receipt sheet, or was lost to
// the page, lands on the page's result once the sheet has handed focus back, not on the page title it falls back to
// (03 §3.5), as the bank pane's result; focus elsewhere (the switch) stays put.
watch(receiptDenial, (denial) => {
  if (!denial || typeof document === "undefined") return;
  const held = document.activeElement;
  const withdrawn = !held || held === document.body || !!held.closest('[aria-modal="true"], [data-receipts-list], [data-receipts-more]');
  void nextTick(() => requestAnimationFrame(() => {
    const active = document.activeElement;
    if (!withdrawn && active && active !== document.body && active.isConnected) return;
    document.getElementById("receipts-result")?.focus({ preventScroll: true });
  }));
}, { flush: "sync" });
function remoteReceiptKindLabel(kind: RemoteReceiptKind): string {
  return kind === "compute" ? computeCopy.value.taskReceipt : t.value.receipt.depositTab;
}
const remoteKindOptions = computed(() => REMOTE_RECEIPT_KINDS.map((kind) => ({ value: kind, label: remoteReceiptKindLabel(kind) })));

async function handleClearAll() {
  const ok = await confirm({
    title: t.value.receipt.clearAll,
    message: t.value.receipt.clearConfirm,
    danger: true,
    icon: "danger",
  });
  if (ok) {
    const n = receipts.value.length;
    receiptsStore?.clear();
    toast.success(t.value.receipt.clearAll, fmt(t.value.receipt.clearedToast, { n }));
  }
}

// Receipts persist, so the baked English `r.type` is resolved from `category`
// at render instead — see lib/workload-label.ts.
function typeLabel(r: Receipt): string {
  return workloadLabel(t.value, r.category);
}

function copySig(r: Receipt) {
  uni.setClipboardData({ data: r.signature, showToast: false, fail: () => {} });
  toast.success(t.value.receipt.sigCopied, r.signature.substring(0, 16) + "...");
}

function rowAmount(r: Receipt): string {
  return r.category === "KY" ? formatAmount(r.netPaid) : `+${formatAmount(r.netPaid)}`;
}
function computeTaskLine(r: CanonicalComputeReceiptSummary): string {
  // The page is already 收益凭证, so a compute row shows only its model (no second name for the same receipt).
  return r.executionMode === "SIMULATED" ? (r.taskName || computeCopy.value.taskReceipt) : r.model;
}
// The row shows a shortened receipt number and clamps the job line to two lines (the detail shows both in full);
// screen readers get the full text (03 §3.6.1).
function computeRowLabel(r: CanonicalComputeReceiptSummary): string {
  return [r.displayReceiptNo || r.receiptNo, computeTaskLine(r), ...creditedAmounts(r.rewardUsdt, r.rewardNex).map(a => `${a.sign}${a.value}\u00a0${a.unit}`), shortDate(r.completedAt)].join(", ");
}
function shortDate(ts: number | string): string {
  const timestamp = displayTimestamp(ts);
  if (timestamp === null) return "—";
  const sameDay = new Date(timestamp).toDateString() === new Date().toDateString();
  return sameDay ? formatDisplayTime(timestamp) : formatDisplayDate(timestamp, dateLocale());
}

// ── styles ──
const tabsRowStyle: CSSProperties = { margin: "0 16px 12px", gap: "8px" };
function tabPillStyle(c: Tab): CSSProperties {
  const on = tab.value === c;
  // Filter chip — filled tint (active) vs L1 surface (idle), no border: the fill
  // + text color is the single visual difference (V5 chip idiom).
  return {
    height: "44px",
    padding: "0 16px",
    borderRadius: "999px",
    gap: "4px",
    // 未选中原 surface-2 与页面底同色不可辨(亮色 ΔE 2.2),胶囊直接坐在页面底上 → 改 L1
    background: on ? "color-mix(in srgb, var(--v5-brand) 15%, transparent)" : "var(--v5-surface)",
  };
}
function tabLabelStyle(c: Tab): CSSProperties {
  const on = tab.value === c;
  return { fontSize: "12px", fontWeight: 500, color: on ? "var(--v5-brand)" : "var(--v5-ink-3)" };
}
const tabCountStyle: CSSProperties = { fontSize: "12px", opacity: 0.7 };
const clearBtnStyle: CSSProperties = { width: "44px", height: "44px", borderRadius: "999px" };

// Empty state — dashed outline hint, no fill (V5 empty-state idiom).
const emptyStyle: CSSProperties = {
  margin: "0 16px",
  border: "1px dashed var(--v5-border-strong)",
  borderRadius: "16px",
  padding: "32px",
  textAlign: "center",
};
const emptyTitleStyle: CSSProperties = { marginTop: "12px", fontSize: "var(--ui-type-list-subtitle)", color: "var(--v5-ink-2)" };
const emptyHintStyle: CSSProperties = { marginTop: "6px", fontSize: "12px", color: "var(--v5-ink-3)", lineHeight: 1.625 };

// De-carded: transparent hairline group (earnings-ledger idiom). The surface +
// outer border was redundant boundary weight — rows are already hairline-split.
// border-top opens the group; 2px optical inset aligns rows under the gutter.
const listStyle: CSSProperties = {
  margin: "0 16px",
  padding: "0 2px",
  borderTop: "1px solid var(--v5-border)",
};
// Remote rows sit inside the page's 16px gutter, so the list adds no inset of its own and lines up with the switch (01 §1.3).
const remoteListStyle: CSSProperties = { borderTop: "1px solid var(--v5-border)" };
// A hairline between rows (not after the last); count is the rendered list's length.
function rowStyle(i: number, count = visibleReceipts.value.length): CSSProperties {
  return {
    gap: "12px",
    padding: "12px 0",
    borderBottom: i < count - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
function rowIconStyle(r: Receipt): CSSProperties {
  return {
    width: "36px",
    height: "36px",
    borderRadius: "8px",
    background:
      r.category === "KY"
        ? "color-mix(in srgb, var(--v5-brand-2) 15%, transparent)"
        : "color-mix(in srgb, var(--v5-brand) 10%, transparent)",
  };
}
// Row text in the 10.1 roles: list title in main ink, list subtitle and time in the auxiliary ink, 4px under the title (01 §1.1.1).
const rowTitleStyle: CSSProperties = {
  fontSize: "var(--ui-type-list-title)", lineHeight: "var(--ui-type-list-title-lh)",
  fontWeight: "var(--ui-type-list-title-weight)" as CSSProperties["fontWeight"], color: "var(--v5-ink)",
};
const rowSubStyle: CSSProperties = {
  marginTop: "4px", fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)",
  fontWeight: "var(--ui-type-list-subtitle-weight)" as CSSProperties["fontWeight"], color: "var(--v5-ink-3)",
};
const rowSubCodeStyle: CSSProperties = {
  fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)", color: "var(--v5-ink-3)",
};
const rowSubTailStyle: CSSProperties = { flexShrink: 0, whiteSpace: "nowrap", color: "var(--v5-ink-3)" };
function rowAmountStyle(r: Receipt): CSSProperties {
  return {
    fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
    fontSize: "13px",
    fontWeight: 600,
    color: "var(--v5-brand)",
  };
}
const rowDateStyle: CSSProperties = {
  marginTop: "4px", fontSize: "var(--ui-type-meta)", lineHeight: "var(--ui-type-meta-lh)",
  fontWeight: "var(--ui-type-meta-weight)" as CSSProperties["fontWeight"], color: "var(--v5-ink-3)",
};
// Compute receipt amounts: card figure in Montserrat and the success colour, unit as the auxiliary figure (10.1).
const computeAmountStyle: CSSProperties = {
  whiteSpace: "nowrap", color: "var(--v5-success-ink)", fontFamily: "var(--font-amount)", fontVariantNumeric: "tabular-nums",
  fontSize: "var(--ui-type-card-figure)", lineHeight: "var(--ui-type-card-figure-lh)", fontWeight: "var(--ui-type-card-figure-weight)" as CSSProperties["fontWeight"],
};
const computeUnitStyle: CSSProperties = {
  whiteSpace: "nowrap", color: "var(--v5-ink-3)", fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-meta)", lineHeight: "var(--ui-type-meta-lh)", fontWeight: "var(--ui-type-meta-weight)" as CSSProperties["fontWeight"],
};
// A credited deposit takes the success colour like a compute credit (01 §1.2 到账状态才换语义色, 03 §3.8 已到账 → 成功);
// one not credited shows "—" in the auxiliary ink.
function remoteAmountStyle(credited: boolean): CSSProperties {
  return { ...computeAmountStyle, color: credited ? "var(--v5-success-ink)" : "var(--v5-ink-3)" };
}
// Status text under a list row's amount: 12/16, coloured by the 03 §3.8 mapping, no pill (neutral reads in ink-3, not ink-4).
const DEPOSIT_STATUS_INK: Record<DepositStatusTone, string> = {
  success: "var(--v5-success-ink)", warning: "var(--v5-warning-ink)", muted: "var(--v5-ink-3)",
};
function remoteStatusStyle(tone: DepositStatusTone): CSSProperties {
  return { ...rowDateStyle, whiteSpace: "nowrap", color: DEPOSIT_STATUS_INK[tone] };
}

import GlassSegments from "@/components/glass-segments.vue";
const categoryOptions = computed(() => TAB_ORDER.map(value => ({ value, label: tabLabel(value), count: counts.value[value] || undefined })));
</script>

<style scoped>
/* First-read placeholder rows (03 §3.4): each line keeps its loaded line's text style, so a zero-width character gives it that
   line's height in every tier, and a still neutral bar sits on it (no shimmer). Same bars as the service list. */
/* Kept-rows notice (03 §3.4; design rules: incomplete-read notices in the warning colour with an icon): 辅助说明 role. */
.receipts-retained { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.receipts-retained__icon { flex: none; margin-top: 2px; }
/* The deposit list's unit, once over the amount column (03 §3.6.1): auxiliary figure 12/16, right-aligned, 8px above the list. */
.receipts-unit-head { display: flex; justify-content: flex-end; margin-bottom: 8px; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space: nowrap; }
.receipts-skeleton { pointer-events: none; }
.receipts-skeleton__line { display: flex; align-items: center; }
.receipts-skeleton__line::before { content: ""; flex: none; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.receipts-skeleton__end .receipts-skeleton__line { justify-content: flex-end; }
.receipts-skeleton__line--title::before { width: 56%; }
.receipts-skeleton__line--sub::before { width: 36%; }
.receipts-skeleton__line--amount::before { width: 72px; }
.receipts-skeleton__line--date::before { width: 44px; }
</style>
