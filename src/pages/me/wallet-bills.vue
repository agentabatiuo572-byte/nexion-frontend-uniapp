<!--
  Wallet Bills — bills & income statistics (P-33). Asset switch (USDT / UVT),
  this month's earnings with today / this week / all-time from the home
  earnings periods, filters (all / income / spending), day-grouped
  ledger rows from the server pager, and a detail sheet for rows that have no
  page of their own (withdrawals open tracking, on-chain top-ups open the tx
  page). Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me" :scroll-load-key="`${asset}:${tab}:${app.accountBindingEpoch}`" @scroll-load-more="scrollPager.loadMoreManually()">
    <view class="bills-page">
      <SubPageHeader :back="ledgerBizNo ? '/pages/me/rewards-list?cat=promotion' : '/pages/me/me'" :title="t.bills.title" />

      <template v-if="!ledgerBizNo">
        <GlassSegments :label="t.bills.assetGroupLabel" semantics="radio" v-model="asset" :options="assetOptions" class="bills-assets" />

        <view class="bills-overview" data-testid="bills-overview">
          <text class="bills-overview__label">{{ fmt(t.bills.overviewMonth, { asset: platformDisplayText(asset) }) }}</text>
          <view class="bills-overview__amount nx-num-amount">
            <template v-if="overviewMonth !== null && !visibility.hidden">
              <text v-if="asset === 'USDT'" class="bills-overview__minor bills-overview__currency">$</text><text>{{ splitAmount(overviewMonth).whole }}</text><text class="bills-overview__minor">{{ splitAmount(overviewMonth).cents }}</text>
            </template>
            <text v-else>{{ overviewMonth === null ? "—" : visibility.mask("0") }}</text>
          </view>
          <view class="bills-overview__stats">
            <view v-for="stat in overviewStats" :key="stat.label" class="bills-overview__stat">
              <text class="bills-overview__stat-label">{{ stat.label }}</text>
              <text class="bills-overview__stat-value nx-num-metric">{{ stat.value }}</text>
            </view>
          </view>
        </view>

        <view class="bills-filters" role="radiogroup" :aria-label="t.bills.tabGroupLabel">
          <view v-for="(value, index) in TABS" :key="value" class="bills-filter nx-bills-type-radio" :class="{ 'bills-filter--on': tab === value }" role="radio" :aria-checked="tab === value" :tabindex="tab === value ? 0 : -1"
            @click="tab = value" @keydown.enter.prevent="tab = value" @keydown.space.prevent="tab = value" @keydown.right.prevent="moveTab(index, 1)" @keydown.left.prevent="moveTab(index, -1)">
            <text>{{ tabLabel(value) }}</text>
          </view>
        </view>
      </template>

      <!-- A receipt lookup is the whole page: one 重新加载. The ordinary list keeps its overview and shows the
           unknown placeholder while it recovers on its own (03 §3.5.2). -->
      <EmptyState v-if="initialError && ledgerBizNo" kind="recoverable-error" page :title="activePager.readDenied ? t.rewards.readDenied : t.wallet.lookupUnavailable" :cta-label="t.ui.reload" @cta="refreshLedger" />
      <view v-else-if="activePager.readDenied || initialError" :style="loadingStyle"><text>{{ activePager.readDenied ? t.rewards.readDenied : "—" }}</text></view>

      <!-- Empty -->
      <view v-else-if="initialLoading" :style="loadingStyle" role="status" aria-live="polite" aria-busy="true"><text>{{ t.wallet.loadingTransactions }}</text></view>
      <!-- 空态按当前筛选说人话(zentao #220):「支出」筛到空时不能说「充值和到账」——
           那是收入语义,会让用户以为筛选没生效。 -->
      <EmptyState v-else-if="filtered.length === 0" kind="empty-list" :title="t.empty.billsTitle" :desc="emptyDesc" />

      <!-- Day-grouped list -->
      <view v-else class="bills-list" :class="{ 'bills-list--entries': listHasEntries }">
        <view v-for="(g, gi) in grouped" :key="g.key" class="bills-day">
          <!-- One unit for the whole list: written once over the amount column, not on every row. -->
          <view class="bills-day__head"><text class="bills-day__label">{{ g.label }}</text><text v-if="listUnit && gi === 0" class="bills-day__unit">{{ listUnit }}</text></view>
          <view class="bills-day__group">
            <view
              v-for="b in g.rows"
              :key="b.id"
              class="bills-row"
              :class="{ 'bills-row--clawback': b.type === 'clawback' }"
              role="button"
              tabindex="0"
              :aria-label="billAria(b)"
              @click.stop="openBill(b)"
              @keydown.enter.self.prevent="openBill(b)"
              @keydown.space.self.prevent="openBill(b)"
            >
              <NxIconTile class="bills-row__icon" :tone="BILL_TILE[b.type]" size="s">
                <BillTypeIcon :type="b.type" color="currentColor" />
              </NxIconTile>
              <view class="bills-row__copy">
                <view class="bills-row__title-row">
                  <text class="bills-row__title">{{ billTitle(b) }}</text>
                  <NxTag v-if="b.status !== 'posted' && !b.registrationGiftHoldState" :tone="statusTag(b).tone" :label="statusTag(b).label" />
                </view>
                <!-- Memo and time flow together and wrap; a reference gets its own line, ellipsized in the middle. -->
                <view :class="b.memoKey === 'learningReward' || b.type === 'clawback' ? '' : 'bills-row__sub--line'" class="bills-row__sub">
                  <text v-if="!namedByMemo(b)" class="bills-row__memo">{{ billSource(b) }}</text>
                  <text class="bills-row__dot">{{ namedByMemo(b) ? '' : '\u00A0·\u00A0' }}{{ fmtClock(b.ts) }}</text>
                </view>
                <NxCodeValue v-if="b.ref && b.memoKey !== 'learningReward' && b.type !== 'refund'" class="bills-row__code" :value="b.ref" :label="t.bills.detailRef" :copyable="false" />
                <view v-if="b.type === 'refund' && b.ref" class="flex items-center" @click.stop>
                  <NxCodeValue class="bills-row__code" :value="b.ref" :label="t.orders.orderIdLabel" />
                </view>
                <text v-if="b.memoKey === 'learningReward' && b.ref" class="block active:opacity-70" style="color: var(--v5-ink-3); font-size: 12px; margin-top: 4px" role="button" tabindex="0" :aria-label="sourceRefOpen === b.id ? t.rewards.hideSourceId : t.rewards.showSourceId" @click.stop="toggleSourceRef(b.id)"  @keydown.enter.stop.prevent="toggleSourceRef(b.id)" @keydown.space.stop.prevent="toggleSourceRef(b.id)">{{ sourceRefOpen === b.id ? t.rewards.hideSourceId : t.rewards.showSourceId }}</text>
                <NxCodeValue v-if="sourceRefOpen === b.id && b.memoKey === 'learningReward' && b.ref" full :value="b.ref" :label="t.bills.detailRef" :copyable="false" style="color: var(--v5-ink-3); font-size: 12px" />
              </view>
              <view class="bills-row__figure">
                <view class="bills-row__amount" :class="{ 'bills-row__amount--in': !isDebit(b) }">
                  <text>{{ isDebit(b) ? "−" : "+" }}{{ fmtAmount(b) }}</text>
                  <text v-if="!listUnit" class="bills-row__unit">{{ platformDisplayText(b.symbol) }}</text>
                </view>
                <!-- 03 §3.8: a list row's status sits under its amount as 12/16 status text; a held welcome gift reads as usable after the first order. -->
                <text v-if="b.registrationGiftHoldState === 'FROZEN'" class="bills-row__hold">{{ t.bills.statusGiftHeld }}</text>
                <text v-if="b.balanceAfter !== undefined && b.symbol === 'USDT'" class="bills-row__balance tabular-nums" :class="{ 'bills-balance--debt': b.balanceAfter < 0 }">{{ runningBalanceLabel(b) }}</text>
              </view>
              <!-- 03 §3.1, §3.5: a row that opens another page ends in the list-row chevron (disabled ink); a row that only opens the detail sheet has none. -->
              <view v-if="billClickable(b)" class="bills-row__chevron" aria-hidden="true"><NxIcon name="chevron-right" :size="16" /></view>
            </view>
          </view>
        </view>
        <view ref="scrollAnchor" style="height: 1px" />
        <view v-if="fundsServerEnabled && activePager.loadingMore" :style="loadingStyle" role="status" aria-live="polite" aria-busy="true"><text>{{ t.wallet.loadingTransactions }}</text></view>
        <view v-if="showManualLoadMore" class="inline-flex items-center active:opacity-70" :style="manualLoadMoreStyle" role="button" tabindex="0" @click="loadMore">
          <text>{{ t.receipt.loadMore }}</text>
        </view>
        <text v-else-if="listEnded" class="bills-end">{{ t.bills.listEnd }}</text>
      </view>
    </view>

    <view v-if="detail" class="bills-sheet-root">
      <view class="bills-sheet-scrim nx-sheet-fade-in" @click="detail = null" />
      <view class="nx-glass-sheet nx-sheet-slide-up bills-sheet" role="dialog" aria-modal="true" :aria-label="billTitle(detail)" data-testid="bills-detail">
        <view class="bills-sheet__handle" aria-hidden="true" />
        <view class="bills-sheet__head">
          <NxIconTile class="bills-sheet__icon" :tone="BILL_TILE[detail.type]" size="l"><BillTypeIcon :type="detail.type" color="currentColor" /></NxIconTile>
          <text class="bills-sheet__type">{{ billTitle(detail) }}</text>
          <view class="bills-sheet__amount" :class="{ 'bills-sheet__amount--in': !isDebit(detail) }">
            <text class="nx-num-amount">{{ isDebit(detail) ? "−" : "+" }}{{ fmtAmount(detail) }}</text>
            <text class="bills-sheet__unit">{{ platformDisplayText(detail.symbol) }}</text>
          </view>
        </view>
        <view class="bills-sheet__facts">
          <view class="bills-sheet__fact"><text>{{ t.bills.detailType }}</text><text class="bills-sheet__value">{{ billTitle(detail) }}</text></view>
          <view class="bills-sheet__fact"><text>{{ t.bills.detailTime }}</text><text class="bills-sheet__value tabular-nums">{{ fmtTime(detail.ts) }}</text></view>
          <view class="bills-sheet__fact"><text>{{ t.bills.detailSource }}</text><text class="bills-sheet__value">{{ billSource(detail) }}</text></view>
          <view class="bills-sheet__fact"><text>{{ t.bills.detailStatus }}</text><NxTag :tone="statusTag(detail).tone" :label="statusTag(detail).label" :wrap="detail.registrationGiftHoldState === 'FROZEN'" /></view>
          <view v-if="detail.ref" class="bills-sheet__fact bills-sheet__fact--code"><text>{{ t.bills.detailRef }}</text><NxCodeValue :value="detail.ref" :label="t.bills.detailRef" fill /></view>
          <view v-if="detail.balanceAfter !== undefined && detail.symbol === 'USDT'" class="bills-sheet__fact"><text>{{ t.bills.runningBalance }}</text><text class="bills-sheet__value tabular-nums" :class="{ 'bills-balance--debt': detail.balanceAfter < 0 }">{{ formatWalletBillBalance(detail.balanceAfterExact, detail.balanceAfter, detail.symbol, dateLocale()) }}</text></view>
        </view>
        <view class="bills-sheet__close" role="button" tabindex="0" @click="detail = null" @keydown.enter.prevent="detail = null" @keydown.space.prevent="detail = null"><LiquidGlass :radius="24" tone="control" /><text>{{ t.bills.detailClose }}</text></view>
      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { toast } from "@/store/ui";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { platformDisplayText } from "@/lib/brand-copy";

import { computed, nextTick, onBeforeUnmount, ref, watch, type CSSProperties } from "vue";
import type { WalletLedgerPager } from "@/store/wallet-ledger-pager";
import { onLoad, onShow, onHide } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import EmptyState from "@/components/empty-state.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import BillTypeIcon from "@/components/me/bill-type-icon.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import GlassSegments from "@/components/glass-segments.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { walletBillClockLabel, walletBillDayKey, walletBillDayLabel, walletBillTimeLabel } from "@/lib/wallet-bill-date";
import { WALLET_BILL_TYPE_COLOR, formatWalletBillAmount, formatWalletBillBalance, resolveWalletBillMemo, walletBillTypeTint } from "@/lib/wallet-bill-display";
import { useCourseRewardTitles } from "@/composables/use-course-reward-titles";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { useBills, type Bill, type BillType, type BillStatus } from "@/store/bills";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useDataVisibility } from "@/store/data-visibility";
import { mockServerNow } from "@/store/server-time";
import { navTo, takeNavigationQuery } from "@/lib/route";
import { fundsServerEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { useManualScrollLoadMore } from "@/composables/use-manual-scroll-load-more";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { formatGroupedAmount } from "@/lib/amount-display";

const t = useT();
const app = useApp();
const auth = useAuth();
const visibility = useDataVisibility();
const billsStore = useBills();
const courseTitles = useCourseRewardTitles();
const sourceRefOpen = ref("");
watch(() => app.accountBindingEpoch, () => { sourceRefOpen.value = ""; detail.value = null; });
const ledgerBizNo = ref("");
const locatingReceipt = ref(false);
let lookupGeneration = 0;
const visible = ref(false);
let releaseActiveRefresh = () => {};

type Tab = "all" | "in" | "out";
const TABS: Tab[] = ["all", "in", "out"];
const tab = ref<Tab>("all");
const asset = ref<"USDT" | "UVT">("USDT");
onLoad(options => {
  const query = new URLSearchParams(takeNavigationQuery("/pages/me/wallet-bills"));
  ledgerBizNo.value = String(options?.ledgerBizNo ?? query.get("ledgerBizNo") ?? "").trim();
  // Entries such as the home income list preset a filter and asset (?filter=in&asset=UVT).
  const filter = String(options?.filter ?? query.get("filter") ?? "");
  if ((TABS as string[]).includes(filter)) tab.value = filter as Tab;
  const presetAsset = String(options?.asset ?? query.get("asset") ?? "");
  if (presetAsset === "USDT" || presetAsset === "UVT") asset.value = presetAsset;
});
const remoteSessionReady = computed(() => binarySessionReady({
  remote: fundsServerEnabled,
  authenticated: auth.isAuthenticated,
  accountId: auth.accountId,
  appAccountKey: app.accountKey,
  sessionUserId: sessionVault.read()?.user.userId ?? null,
}));

// A receipt lookup searches the whole ledger; otherwise one pager per asset and filter.
const activePager = computed(() => ledgerBizNo.value ? billsStore.getLedger() : billsStore.getLedger({
  asset: asset.value,
  ...(tab.value === "in" ? { direction: "IN" as const } : tab.value === "out" ? { direction: "OUT" as const } : {}),
}));
// 空态描述跟筛选走(zentao #220)。「支出」筛到空时不能复用收入口径的
// 「每一笔充值和到账都会记在这里」—— 充值/到账是进账,与当前筛选自相矛盾。
const emptyDesc = computed(() => ledgerBizNo.value ? t.value.promotion.unknown : tab.value === "out" ? t.value.empty.billsOutDesc
  : tab.value === "in" ? t.value.empty.billsInDesc
    : t.value.empty.billsDesc);
const scrollAnchor = ref<unknown>(null);

async function refreshLedger() {
  if (!fundsServerEnabled || !remoteSessionReady.value || !visible.value || !foregroundReadAllowed()) return;
  const request = ++lookupGeneration, account = app.accountKey, epoch = app.accountBindingEpoch;
  const current = () => visible.value && request === lookupGeneration && account === app.accountKey && epoch === app.accountBindingEpoch;
  locatingReceipt.value = Boolean(ledgerBizNo.value);
  try {
    await activePager.value.refresh();
    while (current() && ledgerBizNo.value && !activePager.value.rows.some(b => b.ledgerBizNo === ledgerBizNo.value)
        && activePager.value.hasMore && !activePager.value.error) await activePager.value.loadMore();
  } catch { /* pager owns recoverable state */ }
  finally { if (current()) locatingReceipt.value = false; }
}
useAutoRecovery({ failed: () => fundsServerEnabled && app.homeTruthStatus === "error" && app.homeTruthTransientFailure, retry: () => app.refreshHomeTruth(), retryNotBefore: app.homeTruthRetryNotBefore });
useAutoRecovery({
  failed: () => fundsServerEnabled && !locatingReceipt.value && !activePager.value.loadingMore
    && !activePager.value.readDenied && (activePager.value.status === "error" || (!!ledgerBizNo.value && !!activePager.value.error && activePager.value.status !== "loading")),
  retry: refreshLedger,
  retryNotBefore: () => activePager.value.retryNotBefore(),
});
async function loadMore() {
  if (!fundsServerEnabled || !remoteSessionReady.value || !visible.value || !foregroundReadAllowed() || locatingReceipt.value) return;
  try { await activePager.value.loadMore(); } catch { toast.error(t.value.walletV3.submitReasonServiceUnavailable); }
}
function invalidateReceiptLookup() { visible.value = false; lookupGeneration++; locatingReceipt.value = false; releaseActiveRefresh(); }
onShow(() => {
  visible.value = true;
  releaseActiveRefresh();
  // Deep-link receipt lookup may paginate. The idle read stays within the visible ledger resource.
  releaseActiveRefresh = registerActivePageRefresh(() => ledgerBizNo.value || activePager.value.status === "error" && !activePager.value.readDenied ? undefined : refreshLedger(), "pages/me/wallet-bills");
});
watch(() => visible.value && foregroundReadAllowed(), (allowed) => {
  if (!allowed) return;
  void refreshLedger();
  if (app.homeTruthStatus === "idle" || app.homeTruthStatus === "error") void app.refreshHomeTruth();
});
onHide(invalidateReceiptLookup);
onBeforeUnmount(invalidateReceiptLookup);
watch([tab, asset], () => { void refreshLedger(); });
// Cookie restore and same-page account rebind both reset the active ledger.
watch([remoteSessionReady, () => app.accountBindingEpoch], ([ready, epoch], [wasReady, previousEpoch]) => {
  lookupGeneration++; locatingReceipt.value = false;
  if (ready && foregroundReadAllowed() && (!wasReady || epoch !== previousEpoch)) void refreshLedger();
});
const scrollPager = useManualScrollLoadMore(scrollAnchor, {
  enabled: () => fundsServerEnabled && !ledgerBizNo.value && !activePager.value.error,
  hasMore: () => activePager.value.hasMore,
  loading: () => activePager.value.loadingMore || activePager.value.status === "loading",
  loadMore,
});
const initialLoading = computed(() => locatingReceipt.value || (fundsServerEnabled && !activePager.value.rows.length
  && (!remoteSessionReady.value || !activePager.value.hasSnapshot && (activePager.value.status === "idle" || activePager.value.status === "loading"))));
const initialError = computed(() => fundsServerEnabled && ((Boolean(ledgerBizNo.value) && Boolean(activePager.value.error))
  || (activePager.value.status === "error" && !activePager.value.hasSnapshot)));
const refreshErrorWithRows = computed(() => fundsServerEnabled && activePager.value.status === "error" && activePager.value.rows.length > 0);
const appendError = computed(() => fundsServerEnabled && activePager.value.status === "ready" && activePager.value.rows.length > 0 && Boolean(activePager.value.error));
const showManualLoadMore = computed(() => fundsServerEnabled && !ledgerBizNo.value && activePager.value.hasSnapshot && activePager.value.hasMore && !activePager.value.loadingMore);
const listEnded = computed(() => !ledgerBizNo.value && (!fundsServerEnabled || (activePager.value.status === "ready" && !activePager.value.hasMore && !activePager.value.error)));

// Overview: the home earnings periods for the selected asset (USDT or UVT).
const assetOptions = computed(() => (["USDT", "UVT"] as const).map(value => ({ value, label: platformDisplayText(value) })));
const periodValue = (period: "today" | "week" | "month" | "all") => {
  const value = app.homeTruth?.earnings[period][asset.value === "USDT" ? "usdt" : "nex"];
  return value === null || value === undefined ? null : value;
};
const overviewMonth = computed(() => periodValue("month"));
const overviewStats = computed(() => ([["today", t.value.bills.overviewToday], ["week", t.value.bills.overviewWeek], ["all", t.value.bills.overviewAll]] as const)
  .map(([period, label]) => {
    const value = periodValue(period);
    const text = value === null ? "—" : `${asset.value === "USDT" ? "$" : ""}${formatGroupedAmount(value)}`;
    return { label, value: value === null ? text : visibility.mask(text) };
  }));
function splitAmount(value: number): { whole: string; cents: string } {
  const [whole, cents] = formatGroupedAmount(value).split(".");
  return { whole, cents: cents === undefined ? "" : `.${cents}` };
}

const TYPE_COLOR = WALLET_BILL_TYPE_COLOR;
const BILL_TILE = { earn: "teal", refer: "coral", bonus: "amber", topup: "device", withdraw: "muted", purchase: "purple", refund: "teal", swap: "purple", verification: "teal", stake: "amber", unstake: "muted", achievement: "amber", clawback: "sky", other: "muted" } as const;
function typeColor(type: BillType): string {
  return TYPE_COLOR[type];
}

// 🔴 每条流水后的余额由**服务端复式账本**下发(Bill.balanceAfter),前端不推算。
//
// 这里曾试过两种推算,两种都错,根因同一个:**账单不是完整账本**。
//  · 从 0 正向累加 → 补不齐那些「改了余额却不写账单」的路径(收益按 tick 累加、赠金释放),
//    实测账单写「余额 $60.31」而钱包写「$24,826.56」,用户以为钱被吞了;
//  · 以真实余额为锚往回倒推 → 又踩反方向:注册赠金进「待审核」桶时只加桶不动余额,
//    账单却无条件写了一行,倒推把它当已入账 → 那行以下每一行偏 $5;
//    而且筛选态(只看支出)下相邻两行之间隔着看不见的行,实测「每笔支出后余额还在涨」。
//
// 结论:两个方向都漏 = 这条路线本身不成立,给 Bill 加个「动没动余额」的字段也只堵一半。
// 判据回到本工程自己的规矩:**指不出单源的数字,要么接单源,要么别显示**。
// mock 期 balanceAfter 恒为 undefined → 这一列不渲染;接上真后端自动出现,零改动。
// Rows repeat their unit only when the list mixes assets (a receipt lookup across the ledger).
const listUnit = computed(() => { const units = new Set(filtered.value.map((b) => b.symbol)); return units.size === 1 ? platformDisplayText([...units][0]) : ""; });
// When any row opens a page, every row keeps the chevron column so the amounts share one right edge (01 §1.3).
const listHasEntries = computed(() => filtered.value.some(billClickable));
const filtered = computed<Bill[]>(() => {
  if (ledgerBizNo.value) return activePager.value.rows.filter(b => !b.hiddenNetwork && b.ledgerBizNo === ledgerBizNo.value);
  if (fundsServerEnabled) return activePager.value.rows.filter(b => !b.hiddenNetwork);
  const ofAsset = billsStore.bills.filter(b => b.symbol === asset.value && isVisibleUsdtNetwork(b.network ?? billNetwork(b)));
  if (tab.value === "all") return ofAsset;
  if (tab.value === "in") return ofAsset.filter((b) => b.amount > 0);
  return ofAsset.filter((b) => b.amount < 0);
});

const grouped = computed<Array<{ key: string; label: string; rows: Bill[] }>>(() => {
  const map = new Map<string, Bill[]>();
  for (const b of filtered.value) {
    const key = walletBillDayKey(b.ts);
    const arr = map.get(key) ?? [];
    arr.push(b);
    map.set(key, arr);
  }
  const locale = dateLocale(), now = mockServerNow();
  const words = { today: t.value.bills.dayToday, yesterday: t.value.bills.dayYesterday };
  return Array.from(map.entries()).map(([key, rows]) => ({ key, label: walletBillDayLabel(rows[0].ts, locale, now, words), rows }));
});

function typeLabel(type: BillType): string {
  const key = `type${type.charAt(0).toUpperCase()}${type.slice(1)}` as keyof typeof t.value.bills;
  return t.value.bills[key] as string;
}
// A posted debit (clawback, withdrawal, purchase) reads as done: several languages' "posted" word means money came in.
function statusLabel(s: BillStatus, debit = false): string {
  if (s === "posted") return debit ? t.value.bills.statusDone : t.value.bills.statusPosted;
  if (s === "pending") return t.value.bills.statusPending;
  return t.value.bills.statusFailed;
}
// Row 14 of the H8 copy table. A held welcome gift is usable after the first order. Once released, this hold row is the
// part already moved to the wallet (the release has its own credit row), so it no longer reads as pending.
function statusTag(b: Bill): { tone: "success" | "warning" | "danger"; label: string } {
  if (b.registrationGiftHoldState === "FROZEN") return { tone: "warning", label: t.value.bills.statusGiftHeld };
  return { tone: b.status === "posted" ? "success" : b.status === "pending" ? "warning" : "danger", label: statusLabel(b.status, isDebit(b)) };
}
/**
 * 账单文案:有 memoKey 就**渲染时翻译**,没有才回落到写入时那句(存量 / 未迁移调用方)。
 * 之前种子行是英文硬串,越南语用户会在同一个列表里看到中文表头 + 英文摘要 + 越南语新行,三种语言。
 */
function billMemo(b: Bill): string {
  return resolveWalletBillMemo(b, t.value.bills.memo as Record<string, string>, courseTitles.value);
}
/** B235 rule 7 / B243: a leg from a later payout names it, in the tracking page's words; payout 1 and older rows stay as they are. */
function billSource(b: Bill): string {
  const memo = billMemo(b);
  return b.payoutAttemptNo !== undefined && b.payoutAttemptNo > 1
    ? `${memo}\u00A0· ${fmt(t.value.wallet.payoutRound, { n: b.payoutAttemptNo })}` : memo;
}
function toggleSourceRef(id: string) { sourceRefOpen.value = sourceRefOpen.value === id ? "" : id; }
function isDebit(b: Bill): boolean {
  return b.amountExact === undefined ? b.amount < 0 : b.amountExact.startsWith("-");
}
function runningBalanceLabel(b: Bill): string {
  return `${t.value.bills.runningBalance} ${formatWalletBillBalance(b.balanceAfterExact, b.balanceAfter!, b.symbol, dateLocale())}`;
}
function fmtAmount(b: Bill): string {
  return formatWalletBillAmount(b.amountExact, b.amount, b.symbol, dateLocale(), b.chainTopup);
}
function fmtTime(ts: number): string {
  return walletBillTimeLabel(ts, dateLocale());
}
function fmtClock(ts: number): string {
  return walletBillClockLabel(ts);
}
// Named rewards use the memo for the title and skip the duplicate line below it.
const namedByMemo = (b: Bill) => b.memoKey === "vrankSalary" || b.registrationGiftHoldState === "FROZEN";
function billTitle(b: Bill): string {
  return namedByMemo(b) ? billMemo(b) : typeLabel(b.type);
}
function billAria(b: Bill): string {
  // 用 billMemo(渲染时翻译)而不是写入时冻结语言的 raw memo —— 切语言后读屏不再旧语直出
  // A held welcome gift reads its condition too: the row shows it under the amount (03 §3.8).
  const held = b.registrationGiftHoldState === "FROZEN" ? t.value.bills.statusGiftHeld : "";
  // The row's name replaces its visible content, so it reads the signed amount and unit, also where the list writes the unit once (03 §3.6.1).
  const amount = `${isDebit(b) ? "−" : "+"}${fmtAmount(b)}\u00A0${platformDisplayText(b.symbol)}`;
  return [billTitle(b), namedByMemo(b) ? "" : billSource(b), held, amount, b.ref].filter(Boolean).join(" ");
}
function billClickable(b: Bill): boolean {
  if (b.type === "withdraw" || b.type === "refund") return !!b.ref;
  if (b.chainTopup) return true;
  return false;
}
const detail = ref<Bill | null>(null);
let detailSource: WalletLedgerPager | null = null;
watch(() => {
  const bill = detail.value;
  if (!bill || !detailSource) return false;
  return detailSource.readDenied || (bill.registrationGiftHoldState === "FROZEN"
    && !detailSource.rows.some(row => row.id === bill.id));
}, hidden => {
  if (hidden) detail.value = null;
});
useDialogA11y(computed(() => detail.value !== null), ".bills-sheet", () => { detail.value = null; });
function openBill(b: Bill) {
  if (b.registrationGiftHoldState === "RELEASED") return;
  if (billClickable(b)) goBill(b);
  else {
    detailSource = fundsServerEnabled ? activePager.value : null;
    detail.value = b;
  }
}
function goBill(b: Bill) {
  if (b.type === "withdraw") {
    // ref = 提现单号(USDT 主行与 NEX 燃烧行同 ref);追踪页按单号显示,查无此单走空态
    if (b.ref) navTo(`/pages/me/wallet-withdraw-tracking?id=${b.ref}`);
    return;
  }
  if (b.type === "refund") {
    if (b.ref) void navTo(`/pages/store/order-detail?id=${encodeURIComponent(b.ref)}`);
    return;
  }
  if (b.chainTopup) void navTo(`/pages/tx/hash?src=deposit&billId=${encodeURIComponent(b.id)}`);
}

/**
 * 从账单 memo 里认出链(存量条目的 memo 带 `USDT-TRC20` 这类网络标识)。认不出就不认。
 * ⚠️ 必须返回**大写**:tx 页的 NET_LINES 键是 TRC20 / ERC20 / BEP20,且它用 `options.net in NET_LINES`
 * 做白名单校验 —— 传小写会被静默丢弃,参数「传了」但没生效,退化成随机编数(这类假修最难发现)。
 */
function billNetwork(b: Bill): string | null {
  const m = /USDT-(TRC20|ERC20|BEP20)/i.exec(b.memo);
  return m ? m[1].toUpperCase() : null;
}

function tabLabel(tb: Tab): string {
  if (tb === "all") return t.value.bills.tabAll;
  if (tb === "in") return t.value.bills.tabIn;
  return t.value.bills.tabOut;
}
/** 筛选单选组的左右方向键:移一格并选上,焦点跟到新选中项(roving tabindex 的标准行为)。 */
function moveTab(index: number, delta: number): void {
  const next = TABS[(index + delta + TABS.length) % TABS.length];
  if (!next || next === tab.value) return;
  tab.value = next;
  void nextTick(() => {
    if (typeof document === "undefined") return;
    document.querySelector<HTMLElement>('.nx-bills-type-radio[tabindex="0"]')?.focus();
  });
}

// ── styles ──
const ledgerErrorStyle: CSSProperties = {
  margin: "0 16px 12px",
  padding: "12px",
  borderRadius: "12px",
  background: "color-mix(in srgb, var(--v5-danger) 10%, transparent)",
  color: "var(--v5-danger)",
  fontSize: "12px",
};
const loadingStyle: CSSProperties = { margin: "0 16px", padding: "32px", textAlign: "center", color: "var(--v5-ink-3)" };
const appendErrorStyle: CSSProperties = {
  marginTop: "8px", padding: "10px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", color: "var(--v5-danger)", fontSize: "12px",
};
const manualLoadMoreStyle: CSSProperties = {
  minHeight: "40px", margin: "4px 0 0", padding: "0 14px", borderRadius: "999px", background: "var(--v5-surface)", color: "var(--v5-ink-2)", fontSize: "12px",
};
function iconChipStyle(type: BillType): CSSProperties {
  return { background: walletBillTypeTint(type) };
}
</script>

<style scoped>
.bills-page { color: var(--v5-ink); padding-bottom: 24px; }
.bills-assets { margin: 0 16px 16px; }
.bills-overview { display:flex;flex-direction:column;gap:var(--v5-space-1);margin:0 16px 16px;padding:var(--ui-space-inset-hero);border:1px solid var(--v5-border);border-radius:var(--ui-radius-surface);background:var(--v5-surface); }
.bills-overview__label { font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);color:var(--v5-ink-3); }
.bills-overview__amount { display:flex;align-items:baseline;font-size:var(--ui-type-wallet-amount);font-weight:var(--ui-type-wallet-amount-weight);line-height:var(--ui-type-wallet-amount-lh);letter-spacing:-.02em; }
.bills-overview__minor { color:var(--v5-ink-3); }
.bills-overview__currency { font-size:max(12px,.55em); }
.bills-overview__stats { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--ui-space-inline);margin-top:var(--ui-space-inline);padding-top:16px;border-top:1px solid var(--v5-border); }
.bills-overview__stat { display:flex;flex-direction:column;gap:var(--v5-space-1);min-width:0; }
.bills-overview__stat-label { font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-3); }
.bills-overview__stat-value { overflow:hidden;font-size:15px;font-weight:500;line-height:20px;text-overflow:ellipsis;white-space:nowrap; }
/* Chips keep one line; when the labels do not fit (long languages at 320) the row scrolls sideways. */
.bills-filters { display:flex;gap:var(--v5-space-1);margin:-6px 0 10px;padding:6px 16px;overflow-x:auto;scrollbar-width:none; }
.bills-filters::-webkit-scrollbar { display:none; }
.bills-filter { display:inline-flex;flex-shrink:0;white-space:nowrap;align-items:center;justify-content:center;height:32px;padding:0 12px;border-radius:999px;font:500 13px/18px var(--font-v5);color:var(--v5-ink-3);cursor:pointer; }
.bills-filter::after { content:"";position:absolute;inset:-6px 0; }
.bills-filter { position:relative; }
.bills-filter--on { background:color-mix(in srgb,var(--v5-ink) 10%,transparent);color:var(--v5-ink); }
.bills-filter:focus-visible { outline:2px solid var(--v5-brand);outline-offset:2px; }
.bills-list { margin: 0 16px 12px; }
.bills-day { margin-bottom: var(--ui-space-inset); }
.bills-day__head { display:flex;align-items:baseline;justify-content:space-between;gap:var(--v5-space-3); }
/* The unit's right edge is the amounts' right edge: the row's 16px inset and the group's 1px border, plus the chevron column where the list has one. */
.bills-day__unit { padding:0 calc(16px + 1px) 8px 4px;font:500 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-3); }
.bills-day__label { display:block;padding:0 4px 8px;font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-3); }
.bills-day__group { overflow:hidden;border:1px solid var(--v5-border);border-radius:var(--ui-radius-surface);background:var(--v5-surface); }
/* The name column keeps at least 104px (a long one-word type label). The figure column grows only while the name keeps
   150px, so the running balance wraps under its label before it takes width from the name (10.3); an amount wider than
   that still sets the column, and the name gives way down to 104px. */
.bills-row { display:grid;grid-template-columns:32px minmax(104px,1fr) fit-content(calc(100% - 32px - 2 * var(--ui-space-inline) - 150px));align-items:center;column-gap:var(--ui-space-inline);min-height:64px;box-sizing:border-box;padding:var(--ui-space-inline) 16px;cursor:pointer; }
.bills-row + .bills-row { border-top:1px solid var(--v5-border); }
.bills-row:active { background:var(--v5-surface-2); }
.bills-row:focus-visible { outline:2px solid var(--v5-brand);outline-offset:-2px; }
.bills-row__icon { display:grid;place-items:center;width:32px;height:32px;border-radius:10px; }
.bills-row__copy { display:flex;flex-direction:column;min-width:0; }
.bills-row__title-row { display:flex;align-items:center;gap:var(--v5-space-2);min-width:0; }
/* Names take up to two lines, then ellipsis; the bill detail opened from the row shows them in full. */
.bills-row__title { display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font:var(--ui-type-message-title-weight) var(--ui-type-message-title)/var(--ui-type-message-title-lh) var(--font-v5);overflow-wrap:break-word; }
/* A clawback title is longer than most: it may take two lines, and the figure column gives way before the copy does. */
.bills-row--clawback { grid-template-columns:32px minmax(0,1fr) fit-content(45%); }
/* Rows that open a page end in the shared list-row chevron (nx-list-row: 16px, --v5-ink-4); the column is kept on every row of such a list. */
.bills-list--entries .bills-row { grid-template-columns:32px minmax(104px,1fr) fit-content(calc(100% - 32px - 16px - 3 * var(--ui-space-inline) - 150px)) 16px; }
.bills-list--entries .bills-day__unit { padding-right:calc(16px + 1px + 16px + var(--ui-space-inline)); }
.bills-list--entries .bills-row--clawback { grid-template-columns:32px minmax(0,1fr) fit-content(45%) 16px; }
.bills-row__chevron { display:grid;color:var(--v5-ink-4); }
.bills-row--clawback .bills-row__title { white-space:normal; }
.bills-row--clawback .bills-row__balance { text-align:right; }
.bills-row__sub { font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-3); }
/* uni-text sets white-space: pre-line on itself, so a nowrap parent alone does not keep the line whole. */
/* Memo and time flow as one text and wrap by word, so the time is never cut off. The separator is tied to the time with
   no-break spaces and the time keeps one line, so "· 15:15" stays with the word before it and never opens or ends a line. */
.bills-row__sub--line { display:block;overflow-wrap:break-word; }
.bills-row__dot { white-space:nowrap; }
.bills-row__figure { display:flex;flex-direction:column;align-items:flex-end;gap:2px;margin-left:var(--v5-space-1); }
.bills-row__amount { display:flex;align-items:baseline;gap:var(--v5-space-1);font:500 15px/22px var(--font-v5);font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--v5-ink); }
.bills-row__amount--in { color:var(--v5-success-ink); }
.bills-row__unit { font:500 12px/16px var(--font-v5);color:var(--v5-ink-3); }
.bills-row__hold { max-width:128px;font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);color:var(--v5-warning-ink);text-align:right;overflow-wrap:break-word;text-wrap:balance; }
.bills-row__balance { font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-3);text-align:right; }
/* A balance below zero is a wallet debt: same place and alignment, amber ink. */
.bills-row__balance.bills-balance--debt, .bills-sheet__value.bills-balance--debt { color:var(--v5-warning-ink); }
.bills-end { display:block;padding:0 0 4px;text-align:center;font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);color:var(--v5-ink-4); }
.bills-sheet-root { position:fixed;inset:0;z-index:790;display:flex;align-items:flex-end; }
.bills-sheet-scrim { position:absolute;inset:0;background:var(--v5-bg-color-mask); }
.bills-sheet { position:relative;display:flex;flex-direction:column;gap:var(--ui-space-inset);width:100%;box-sizing:border-box;padding:var(--v5-space-2) 16px var(--nx-overlay-bottom);border-radius:var(--nx-glass-radius) var(--nx-glass-radius) 0 0;background:var(--nx-glass-fill);box-shadow:var(--nx-glass-edge); }
.bills-sheet__handle { align-self:center;width:36px;height:4px;border-radius:999px;background:color-mix(in srgb,var(--v5-ink) 18%,transparent); }
.bills-sheet__head { display:flex;flex-direction:column;align-items:center;gap:var(--v5-space-2);padding:var(--v5-space-2) 0 6px; }
.bills-sheet__icon { display:grid;place-items:center;width:48px;height:48px;border-radius:14px; }
.bills-sheet__type { font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);color:var(--v5-ink-3); }
.bills-sheet__amount { display:flex;align-items:baseline;gap:10px;font-size:var(--ui-type-wallet-amount);font-weight:var(--ui-type-wallet-amount-weight);line-height:var(--ui-type-wallet-amount-lh);color:var(--v5-ink); }
.bills-sheet__amount--in { color:var(--v5-success-ink); }
.bills-sheet__unit { font:500 14px/20px var(--font-v5);color:var(--v5-ink-3); }
.bills-sheet__facts { display:flex;flex-direction:column;border-radius:var(--ui-radius-surface);background:var(--v5-surface-2); }
.bills-sheet__fact { display:flex;align-items:center;justify-content:space-between;gap:var(--ui-space-inset);min-height:48px;box-sizing:content-box;padding:0 16px;font:400 14px/20px var(--font-v5);color:var(--v5-ink-3); }
.bills-sheet__fact + .bills-sheet__fact { border-top:1px solid var(--v5-border); }
.bills-sheet__value { min-width:0;font-weight:400;text-align:right;color:var(--v5-ink);overflow-wrap:break-word; }
.bills-sheet__fact--code > text:first-child { min-width:0; }
.bills-row__code { color:var(--v5-ink-3);font-size:12px;line-height:18px; }
.bills-sheet__close { position:relative;isolation:isolate;display:grid;place-items:center;min-height:48px;border-radius:24px;color:var(--v5-ink);font:var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5);cursor:pointer; }
.bills-sheet__close > text { position:relative;z-index:1; }
</style>
