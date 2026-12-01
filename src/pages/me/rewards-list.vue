<!--
  My Rewards L2 (分类记录页) — /me/rewards/list?cat=voucher|usdt|nex|promotion, reached
  from the L1 category summary (pages/me/rewards.vue).

  cat=voucher → claimed-unused voucher cards ("Use" routes per scope: single
  SKU → device detail, multi/all → mall) + expired section grayed. Catalog-
  scale data → no pagination (deliberate N/A).
  cat=usdt / nex → reward-family credits for that symbol (bills.ts
  isRewardBill, single source shared with L1 totals and the Me-entry dot),
  newest first, paginated one screen (10 rows) per load via the receipts-page
  sentinel mechanism (auto-loads when the tail sentinel scrolls into view).
  Unknown / missing cat falls back to voucher (spec ② exception 4).

  Backend-replaceable: vouchers GET /api/me/vouchers; records
  GET /api/me/bills?type=reward&symbol=USDT|NEX&cursor=&limit=10 (server-side
  cursor pagination; the mock slices the local ledger). Wrapped in <AppChassis>.
-->
<template>
  <AppChassis active="me" :scroll-load-key="`${cat}:${app.accountBindingEpoch}`" @scroll-load-more="scrollPager.loadMoreManually()">
    <view style="color: var(--v5-ink); padding-bottom: 24px">
      <SubPageHeader back="/pages/me/rewards" :title="pageTitle" />

      <PromotionRewardList v-if="cat === 'promotion'" :activity-id="activityId" :order-no="orderNo" embedded />

      <!-- ── Vouchers (ticket-style cards: value stub + perforation + body) ── -->
      <template v-else-if="cat === 'voucher'">
        <view v-if="voucherInitialLoading" :style="loadingStyle"><text>{{ t.home.networkStatUpdating }}</text></view>
        <template v-else>
          <!-- A refused voucher read leaves the page nothing to show (R4/R5, review V02): one result in the middle and the page's
               one 重新加载, busy while it reads again once (03 §3.4, §3.5.2). -->
          <EmptyState v-if="voucherDeniedText" kind="recoverable-error" page title-id="rewards-voucher-denied" :title="voucherDeniedText"
            :cta-label="t.ui.reload" :cta-busy="voucher.remoteStatus === 'loading'" @cta="reloadDeniedVouchers" />
          <view v-else-if="voucherReadError && !available.length && !expired.length" :style="loadingStyle"><text>—</text></view>
          <!-- An empty voucher wallet is a definite conclusion only after its current remote read. -->
          <EmptyState v-if="voucherKnownEmpty" kind="empty-list" :title="t.empty.rewardsTitle" :desc="t.empty.rewardsDesc" />

        <template v-else>
          <view v-if="available.length > 0">
            <text class="block" :style="secHead(true)">{{ t.rewards.secAvailable }}</text>
            <view v-for="v in available" :key="v.id" class="flex items-stretch" :style="ticketStyle">
              <view class="grid place-items-center shrink-0" :style="stubStyle(false)">
                <view style="text-align: center">
                  <text class="block font-mono-tabular" :style="stubValueStyle(false)">{{ stubValue(v) }}</text>
                  <text class="block" :style="stubLabelStyle(false)">{{ stubLabel(v) }}</text>
                </view>
              </view>
              <view class="shrink-0" :style="perfStyle">
                <view :style="notchStyle(true)" />
                <view :style="notchStyle(false)" />
              </view>
              <view class="flex-1 min-w-0 flex items-center voucher-ticket__body" style="padding: 14px; gap: 10px">
                <view class="voucher-ticket__text">
                  <text class="block voucher-ticket__wrap" :style="ticketNameStyle">{{ v.name }}</text>
                  <text class="block voucher-ticket__wrap" :style="rowSubStyle">{{ scopeText(v) }}</text>
                  <text class="block" :style="rowSubTightStyle">{{ expiryText(v) }}</text>
                  <!-- The product is no longer in the catalog: the reason ends the text beside the greyed 「去使用」, which points to it (03 §3.1 禁用). -->
                  <text v-if="voucherTargetRestriction(v)" :id="`voucher-target-${v.id}`" class="block voucher-ticket__wrap" :style="rowSubTightStyle">{{ voucherTargetRestriction(v) === 'appOnly' ? t.home.dayOneAppOnlyTag : t.voucher.targetUnavailable }}</text>
                </view>
                <NxButton :disabled="!!voucherTargetRestriction(v)" :aria-describedby="voucherTargetRestriction(v) ? `voucher-target-${v.id}` : undefined" class="shrink-0 voucher-ticket__action" variant="brand" size="small" :label="t.rewards.useCta" @click="onUse(v)" />
              </view>
            </view>
          </view>

          <view v-if="expired.length > 0">
            <text class="block" :style="secHead(available.length === 0)">{{ t.rewards.secExpired }}</text>
            <view v-for="v in expired" :key="v.id" class="flex items-stretch" :style="ticketStyle">
              <view class="grid place-items-center shrink-0" :style="stubStyle(true)">
                <view style="text-align: center">
                  <text class="block font-mono-tabular" :style="stubValueStyle(true)">{{ stubValue(v) }}</text>
                  <text class="block" :style="stubLabelStyle(true)">{{ stubLabel(v) }}</text>
                </view>
              </view>
              <view class="shrink-0" :style="perfStyle">
                <view :style="notchStyle(true)" />
                <view :style="notchStyle(false)" />
              </view>
              <view class="flex-1 min-w-0 flex items-center voucher-ticket__body" style="padding: 14px; gap: 10px">
                <view class="voucher-ticket__text">
                  <text class="block voucher-ticket__wrap" :style="ticketNameExpiredStyle">{{ v.name }}</text>
                  <text class="block voucher-ticket__wrap" :style="rowSubStyle">{{ scopeText(v) }}</text>
                </view>
                <NxTag class="voucher-ticket__action" tone="unavailable" :label="t.rewards.expiredBadge" />
              </view>
            </view>
          </view>
        </template>
        </template>
      </template>

      <!-- ── USDT / NEX reward records (paginated) ── -->
      <template v-else>
        <view class="reward-list-summary"><text class="block">{{ pageTitle }}</text><view class="reward-list-summary__amount"><text><template v-if="categoryTotal !== null"><text v-if="symbol === 'USDT'" class="amount-cur">$</text>{{ formatAmount(categoryTotal).split('.')[0] }}<text class="amount-dec">{{ '.' + formatAmount(categoryTotal).split('.')[1] }}</text></template><template v-else>—</template></text><text class="reward-list-summary__unit">{{ platformDisplayText(symbol) }}</text></view><text class="block reward-list-summary__note">{{ symbol === 'USDT' ? t.rewards.catUsdtDesc : t.rewards.catNexDesc }}</text><!-- The total kept from the last confirmed summary while its refresh recovers (03 §3.4, R2): the retained line, warning icon, no button. --><view v-if="fundsServerEnabled && bills.summaryShowingRetained && categoryTotal !== null" class="reward-list-summary__retained" role="status"><svg class="reward-list-summary__retained-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ fmt(t.rewards.retainedTotal, { asset: platformDisplayText(symbol) }) }}</text></view></view>
        <!-- A refused read is a result the user must see (03 §3.4); a temporary failure stays unknown and recovers on its own. -->
        <!-- A refused read is a result in place with its next step (R4), as the receipts and payout batches: warning icon, the
             line in main ink, 联系客服 › as a text link (03 §3.1). -->
        <view v-if="activePager.readDenied" class="reward-list-result" role="status" tabindex="-1" data-reward-list-result>
          <svg class="reward-list-result__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
          <text class="reward-list-result__text">{{ t.rewards.readDeniedShort }}</text>
          <NxButton class="reward-list-result__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
        </view>
        <view v-else-if="initialError" :style="loadingStyle"><text>—</text></view>
        <!-- First read (03 §3.4 初始加载): a loading line for screen readers and sighted users alike, no character as an icon (03 §3.6.1). -->
        <view v-else-if="initialLoading" :style="loadingStyle" role="status" aria-live="polite"><text>{{ t.help.loadingMore }}</text></view>
        <EmptyState v-else-if="recordsEmpty" kind="empty-list" :title="t.empty.rewardsTitle" :desc="fmt(t.empty.rewardsTokenDesc, { asset: platformDisplayText(symbol) })" />

        <view v-else>
          <view v-for="group in recordGroups" :key="group.month">
          <text class="reward-month">{{ group.month }}</text>
          <view :style="recordListStyle">
          <view v-for="(b, i) in group.rows" :key="b.id" class="flex items-center" :style="recordRowStyle(i, group.rows.length)">
            <view class="grid place-items-center shrink-0" :style="vIconStyle(false)">
              <svg width="18.5" height="18.5" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12v10H4V12" /><path d="M2 7h20v5H2z" /><path d="M12 22V7" /><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" /><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" /></svg>
            </view>
            <view class="flex-1 min-w-0">
              <text class="block" :style="rowTitleStyle">{{ rewardTypeLabel(b) }}</text>
              <text v-if="b.ref && b.memoKey !== 'learningReward'" class="block truncate" :style="rowSubStyle">{{ b.memo ? b.memo + ' · ' : '' }}{{ b.ref }}</text>
              <text v-else-if="b.memo" class="block" :style="rowSubStyle">{{ b.memo }}</text>
              <text v-if="courseRewardId(b)" class="block active:opacity-70 nx-after-chevron" style="color: var(--v5-brand); font-size: 12px; margin-top: var(--v5-space-1)" role="link" tabindex="0" :aria-label="t.rewards.courseDetail" @click="openCourseReward(b)">{{ t.rewards.courseDetail }}</text>
              <text v-if="b.memoKey === 'learningReward' && b.ref" class="block active:opacity-70" style="color: var(--v5-ink-3); font-size: 12px; margin-top: var(--v5-space-1)" role="button" tabindex="0" :aria-label="sourceRefOpen === b.id ? t.rewards.hideSourceId : t.rewards.showSourceId" @click="toggleSourceRef(b.id)">{{ sourceRefOpen === b.id ? t.rewards.hideSourceId : t.rewards.showSourceId }}</text>
              <NxCodeValue v-if="sourceRefOpen === b.id && b.memoKey === 'learningReward' && b.ref" full :value="b.ref" :label="t.bills.detailRef" :copyable="false" style="color: var(--v5-ink-3); font-size: 12px" />
            </view>
            <view class="text-right shrink-0" style="margin-left: var(--v5-space-2)">
              <text class="block tabular-nums" :style="rewardAmountStyle(b)" :aria-label="`${rewardAmountText(b)} ${platformDisplayText(b.symbol)}`">{{ rewardAmountText(b) }}</text>
              <text class="block reward-record-status" :style="[rowDateStyle, {color:b.status === 'posted' ? 'var(--v5-success-ink)' : 'var(--v5-ink-3)'}]">{{ rewardStatusLabel(b.status) }}</text>
              <text class="block" :style="rowDateStyle">{{ shortDate(b.ts) }}</text>
            </view>
          </view>
          </view>
          </view>
        </view>

        <!-- Mock keeps its prototype sentinel pagination; production binds only
             to an intentional downward scroll on AppChassis' real container. -->
        <view v-if="!fundsServerEnabled" ref="loadMoreSentinel" style="height: 1px" />
        <view v-else ref="scrollAnchor" style="height: 1px" />
        <!-- 加载更多 is an in-place text button (03 §3.1), as on the receipts page: brand, no arrow, 44px target; while a page loads
             (from the button or the scroll) it stays in place with NxButton's spinner (03 §3.6.1: no 「…」 as the indicator). -->
        <view v-if="showManualLoadMore || (fundsServerEnabled && activePager.loadingMore)" class="flex justify-center" style="margin: 12px 0 0">
          <NxButton variant="text" size="small" :label="t.receipt.loadMore" :busy="activePager.loadingMore" :busy-label="t.help.loadingMore" @click="loadMoreRecords" />
        </view>
      </template>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { toast } from "@/store/ui";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { formatDisplayDate } from "@/lib/display-date";
import { platformDisplayText } from "@/lib/brand-copy";

import { formatAmount } from "@/lib/amount-display";
import { formatUsd } from "@/lib/usd-display";
import { computed, ref, watch, watchEffect, type CSSProperties } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import EmptyState from "@/components/empty-state.vue";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import SubPageHeader from "@/components/sub-page-header.vue";
import PromotionRewardList from "@/components/promotion/promotion-reward-list.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { resolveWalletBillMemo } from "@/lib/wallet-bill-display";
import { useCourseRewardTitles } from "@/composables/use-course-reward-titles";
import { useVoucherTargetAvailability } from "@/composables/use-voucher-target-availability";
import { useVoucher } from "@/store/voucher";
import { useBills, isRewardBill, type Bill, type BillType } from "@/store/bills";
import { courseRewardId, rewardsListCategory, type RewardsCat } from "./course-reward-link";
import { courseRewardHref } from "@/pages/learn/course-navigation";
import { voucherScopeText } from "@/lib/voucher-sheet-authority";
import { isSingleSkuVoucher, type VoucherDef } from "@/mock/vouchers";
import { navTo, takeNavigationQuery } from "@/lib/route";
import { useScrollGrowProgress } from "@/composables/use-scroll-grow-progress";
import { useManualScrollLoadMore } from "@/composables/use-manual-scroll-load-more";
import { fundsServerEnabled, remoteApiEnabled } from "@/api/runtime";
import { useApp } from "@/store/app";
import { useLocaleStore } from "@/store/locale";
import { protectedReadReady } from "@/lib/protected-read-ready";

// Mirrors L1's RewardsCat (pages/me/rewards.vue); unknown values fall back.
// One screen's worth per load (receipts idiom — mock slices locally, real
// backend pages via cursor+limit with the same size).
const PAGE_SIZE = 10;

const t = useT();
const locale = useLocaleStore();
const app = useApp();
const voucher = useVoucher();
const bills = useBills();
const courseTitles = useCourseRewardTitles();
const sourceRefOpen = ref("");
watch(() => app.accountBindingEpoch, () => { sourceRefOpen.value = ""; });
// The voucher/reward reads are protected; on a cold H5 load they must wait for
// the cookie restore to bind this account, otherwise AUTH_REQUIRED surfaces as
// "暂时无法确认账号状态" even though the same account's summary read succeeded.
const remoteSessionReady = computed(() => {
  void app.accountBindingEpoch;
  return protectedReadReady(app.accountKey);
});
let pageVisible = false;

const cat = ref<RewardsCat>("voucher");
const activityId = ref("");
const orderNo = ref("");
onLoad((options) => {
  const query = takeNavigationQuery("/pages/me/rewards-list");
  const params = new URLSearchParams(query);
  cat.value = rewardsListCategory(options, query);
  activityId.value = String(options?.activityId ?? params.get("activityId") ?? "").trim();
  orderNo.value = String(options?.orderNo ?? params.get("orderNo") ?? "").trim();
});

const pageTitle = computed(() =>
  cat.value === "promotion" ? t.value.promotion.rewardCategory
    : cat.value === "usdt" ? t.value.rewards.catUsdt : cat.value === "uvt" ? t.value.rewards.catNex : t.value.rewards.catVouchers,
);

// ── vouchers ──
const available = computed<VoucherDef[]>(() => voucher.claimedUnused);
const voucherTargetRestriction = useVoucherTargetAvailability(() =>
  cat.value === "voucher" && remoteSessionReady.value && available.value.some(isSingleSkuVoucher));
const expired = computed<VoucherDef[]>(() => voucher.expiredVouchers);
const voucherInitialLoading = computed(() => remoteApiEnabled
  && (voucher.remoteStatus === "idle" || voucher.remoteStatus === "loading")
  && available.value.length === 0 && expired.value.length === 0);
const voucherReadError = computed(() => remoteApiEnabled && voucher.remoteStatus === "error");
const voucherKnownEmpty = computed(() => (!remoteApiEnabled || voucher.remoteStatus === "ready")
  && available.value.length === 0 && expired.value.length === 0);
function retryVouchers() { return voucher.refreshRemote(); }
const voucherDeniedText = computed(() => cat.value === "voucher" && remoteApiEnabled && voucher.remoteDenial
  ? geoPolicyUserMessage(voucher.remoteDenial, t.value.geoPolicy) || t.value.rewards.readDenied : "");
// The manual reload is one of R4's events: one permission read, no backoff.
function reloadDeniedVouchers() { void voucher.refreshRemote(true); }
useAutoRecovery({ failed: () => cat.value === "voucher" && voucherReadError.value && !voucher.remoteDenial, retry: retryVouchers, retryNotBefore: voucher.retryNotBefore });

// ── reward records (per-symbol, newest-first from the ledger) ──
const symbol = computed(() => (cat.value === "uvt" ? "UVT" : "USDT"));
const usdtRewardsPager = bills.getLedger({ asset: "USDT", category: "REWARD" });
const nexRewardsPager = bills.getLedger({ asset: "UVT", category: "REWARD" });
const activePager = computed(() => cat.value === "uvt" ? nexRewardsPager : usdtRewardsPager);
const records = computed(() => fundsServerEnabled
  ? activePager.value.rows
  : bills.bills.filter((b) => isRewardBill(b) && b.symbol === symbol.value));
const visibleCount = ref(PAGE_SIZE);
const visibleRecords = computed(() => (fundsServerEnabled ? records.value : records.value.slice(0, visibleCount.value))
  // 等级月薪的名字已在标题里，下面一行不再重复。
  .map((bill) => ({ ...bill, memo: bill.memoKey === "vrankSalary" ? "" : bill.type === "refer" && bill.status !== "posted"
    ? t.value.rewards.typeRefer
    : resolveWalletBillMemo(bill, t.value.bills.memo as Record<string, string>, courseTitles.value) })));
const hasMore = computed(() => fundsServerEnabled ? activePager.value.hasMore : visibleCount.value < records.value.length);
const scrollAnchor = ref<unknown>(null);
const initialLoading = computed(() => fundsServerEnabled && (!remoteSessionReady.value
  || !activePager.value.hasSnapshot && (activePager.value.status === "idle" || activePager.value.status === "loading")));
const initialError = computed(() => fundsServerEnabled && remoteSessionReady.value && activePager.value.status === "error" && !activePager.value.hasSnapshot);
const recordsEmpty = computed(() => records.value.length === 0
  && (!fundsServerEnabled || (remoteSessionReady.value && activePager.value.hasSnapshot)));
const refreshErrorWithRows = computed(() => fundsServerEnabled && activePager.value.status === "error" && records.value.length > 0);
const appendError = computed(() => fundsServerEnabled && activePager.value.status === "ready" && records.value.length > 0 && Boolean(activePager.value.error));
const showManualLoadMore = computed(() => fundsServerEnabled && activePager.value.hasSnapshot && activePager.value.hasMore && !activePager.value.loadingMore);

async function refreshRecords() {
  if (!fundsServerEnabled || (cat.value !== "usdt" && cat.value !== "uvt")) return;
  if (!pageVisible || !remoteSessionReady.value) return;
  try { await activePager.value.refresh(); } catch { /* the pager retains rows and exposes the error */ }
}
useAutoRecovery({
  failed: () => fundsServerEnabled && (cat.value === "usdt" || cat.value === "uvt")
    && activePager.value.status === "error" && !activePager.value.readDenied && !activePager.value.loadingMore,
  retry: refreshRecords,
  repeatMs: 30_000,
  retryNotBefore: () => activePager.value.retryNotBefore(),
});
useAutoRecovery({
  failed: () => fundsServerEnabled && (cat.value === "usdt" || cat.value === "uvt")
    && bills.summaryStatus === "error" && !bills.summaryDenied,
  retry: () => bills.refreshSummary(), retryNotBefore: bills.summaryRetryNotBefore, repeatMs: 30_000,
});
function openSupport() { void navTo("/pages/support/messages"); }
async function loadMoreRecords() {
  if (cat.value !== "usdt" && cat.value !== "uvt") return;
  if (fundsServerEnabled) {
    try { await activePager.value.loadMore(); } catch { toast.error(t.value.walletV3.submitReasonServiceUnavailable); }
    return;
  }
  if (hasMore.value) visibleCount.value = Math.min(records.value.length, visibleCount.value + PAGE_SIZE);
}
onShow(() => {
  pageVisible = true;
  void refreshRecords();
  if (cat.value === "usdt" || cat.value === "uvt") void bills.refreshSummary().catch(() => {});
  if (cat.value === "voucher") retryVouchers();
});
onHide(() => { pageVisible = false; });
// onShow can run before the cookie restore binds the account; start the
// deferred protected reads here so no page settles on an account-state error.
watch([remoteSessionReady, () => app.accountBindingEpoch], ([ready, epoch], [wasReady, previousEpoch]) => {
  if (!pageVisible || !ready || (wasReady && epoch === previousEpoch)) return;
  void refreshRecords();
  if (cat.value === "usdt" || cat.value === "uvt") void bills.refreshSummary().catch(() => {});
  if (cat.value === "voucher") retryVouchers();
});
const scrollPager = useManualScrollLoadMore(scrollAnchor, {
  enabled: () => fundsServerEnabled && (cat.value === "usdt" || cat.value === "uvt") && !activePager.value.error,
  hasMore: () => activePager.value.hasMore,
  loading: () => activePager.value.loadingMore || activePager.value.status === "loading",
  loadMore: loadMoreRecords,
});

// Tail sentinel auto-load — same mechanics (and same ponytail caveats) as
// receipts.vue: watchEffect re-checks on every dependency change.
const { elRef: loadMoreSentinel, inView: loadMoreInView } = useScrollGrowProgress({ threshold: 0 });
watchEffect(() => {
  if (!fundsServerEnabled && (cat.value === "usdt" || cat.value === "uvt") && loadMoreInView.value && hasMore.value) {
    visibleCount.value = Math.min(records.value.length, visibleCount.value + PAGE_SIZE);
  }
});

function formatDate(ms: number): string {
  return formatDisplayDate(ms, dateLocale());
}
function shortDate(ms: number): string {
  return formatDisplayDate(ms, dateLocale());
}
// Ticket stub — the denomination alone, big ("$50" / "8%"); the word ("立减"/
// "折扣"/"OFF") drops to the small label line below it.
function stubValue(v: VoucherDef): string {
  return v.type === "fixed" ? `$${formatAmount(v.amountUSD ?? 0)}` : `${v.percent ?? 0}%`;
}
function stubLabel(v: VoucherDef): string {
  return v.type === "fixed" ? t.value.rewards.stubFixed : t.value.rewards.stubPercent;
}
function scopeText(v: VoucherDef): string {
  return voucherScopeText(v, t.value.voucher);
}
function expiryText(v: VoucherDef): string {
  return v.endAt === 0 ? t.value.rewards.noExpiry : fmt(t.value.rewards.validUntil, { date: formatDate(v.endAt) });
}
function rewardTypeLabel({ type, memoKey }: { type: BillType; memoKey?: string }): string {
  // 等级月薪的账单行归在邀请奖励类里，按展示码单独叫名。
  if (memoKey === "vrankSalary") return t.value.bills.memo.vrankSalary;
  if (type === "refer") return t.value.rewards.typeRefer;
  if (type === "achievement") return t.value.rewards.typeAchievement;
  return t.value.rewards.typeBonus;
}
function rewardStatusLabel(status: Bill["status"]): string {
  if (status === "posted") return t.value.bills.statusPosted;
  if (status === "pending") return t.value.bills.statusPending;
  return t.value.bills.statusFailed;
}
function onKeyboardActivate(event: KeyboardEvent, action: () => void) { if (!event.repeat) action(); }
function toggleSourceRef(id: string) { sourceRefOpen.value = sourceRefOpen.value === id ? "" : id; }
function openCourseReward(bill: Bill) {
  const id = courseRewardId(bill);
  if (id) navTo(courseRewardHref(id));
}
function onUse(v: VoucherDef) {
  if (voucherTargetRestriction(v)) return;
  if (isSingleSkuVoucher(v)) {
    navTo(`/store/detail?id=${v.applicableSkus[0]}`);
  } else {
    navTo("/store");
  }
}

// ── styles ── (voucher card block = filled tile identity, de-card white-list;
// records = transparent hairline group, receipts idiom)
const secHeadStyle: CSSProperties = {
  margin: "22px 18px 12px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-section)",
  fontWeight: 600,
  letterSpacing: "-0.012em",
  color: "var(--v5-ink)",
};
// First visible section label drops the 22px top (page opens with it under the
// global 24px header gap).
function secHead(first: boolean): CSSProperties {
  return first ? { ...secHeadStyle, marginTop: "2px" } : secHeadStyle;
}
// ── ticket anatomy ── one standalone coupon card per voucher: value stub
// (brand tint) | perforation (dashed line + two page-bg punch notches) | body.
// overflow-hidden clips the notch circles into半圆 "bites" at the card edge.
const ticketStyle: CSSProperties = {
  margin: "0 16px 12px",
  background: "var(--v5-surface)",
  borderRadius: "var(--v5-radius-m)",
  overflow: "hidden",
  minHeight: "96px",
};
function stubStyle(dim: boolean): CSSProperties {
  return {
    width: "104px",
    padding: "14px 8px",
    background: dim ? "var(--v5-surface-2)" : "color-mix(in srgb, var(--v5-brand) 20%, transparent)",
  };
}
function stubValueStyle(dim: boolean): CSSProperties {
  return {
    fontFamily: "var(--font-v5)",
    fontSize: "26px",
    fontWeight: 600,
    lineHeight: 1.1,
    letterSpacing: "-0.02em",
    whiteSpace: "nowrap",
    color: dim ? "var(--v5-ink-4)" : "var(--v5-brand)",
  };
}
function stubLabelStyle(dim: boolean): CSSProperties {
  return {
    marginTop: "3px",
    fontSize: "12px",
    fontWeight: 500,
    color: dim ? "var(--v5-ink-4)" : "var(--v5-ink-2)",
  };
}
// Perforation column — a 0-width dashed rule the notches sit on.
const perfStyle: CSSProperties = {
  position: "relative",
  width: "0px",
  borderLeft: "1px dashed var(--v5-border-strong)",
};
function notchStyle(top: boolean): CSSProperties {
  return {
    position: "absolute",
    left: "-7.5px",
    [top ? "top" : "bottom"]: "-7px",
    width: "14px",
    height: "14px",
    borderRadius: "var(--v5-radius-full)",
    background: "var(--v5-bg)",
  } as CSSProperties;
}
const ticketNameStyle: CSSProperties = { fontSize: "var(--ui-type-list-title)", fontWeight: 500, color: "var(--v5-ink)" };
const ticketNameExpiredStyle: CSSProperties = { fontSize: "var(--ui-type-list-title)", fontWeight: 500, color: "var(--v5-ink-3)" };
const recordGroups = computed(() => {
  const groups: {month: string; rows: Bill[]}[] = [];
  for (const bill of visibleRecords.value) {
    const date = new Date(bill.ts);
    const month = Number.isFinite(date.getTime()) ? `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}` : '—';
    const previous = groups[groups.length - 1];
    if (previous?.month === month) previous.rows.push(bill);
    else groups.push({month, rows: [bill]});
  }
  return groups;
});
const recordListStyle: CSSProperties = {
  margin: "6px 16px 0",
  padding: "0",
  borderRadius: "var(--ui-radius-surface)",
  overflow: "hidden",
  background: "var(--v5-surface)",
};
function recordRowStyle(i: number, count = visibleRecords.value.length): CSSProperties {
  return {
    gap: "12px",
    padding: "10px 16px",
    minHeight: "68px",
    borderBottom: i < count - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
function vIconStyle(dim: boolean): CSSProperties {
  return {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    background: dim
      ? "var(--v5-surface-2)"
      : "color-mix(in srgb, var(--v5-brand) 20%, transparent)",
  };
}
const rowTitleStyle: CSSProperties = { fontSize: "15px", fontWeight: 500, color: "var(--v5-ink)" };
const rowSubStyle: CSSProperties = { marginTop: "3px", fontSize: "var(--ui-type-meta)", color: "var(--v5-ink-3)" };
const rowSubTightStyle: CSSProperties = { marginTop: "1px", fontSize: "var(--ui-type-meta)", color: "var(--v5-ink-3)", overflowWrap: "break-word" };
const rowDateStyle: CSSProperties = { fontFamily: "var(--font-metric)", marginTop: "2px", fontSize: "12px", lineHeight: "16px", color: "var(--v5-ink-3)" };
function rewardAmountText(bill: Bill): string {
  return formatUsd(bill.amountExact ?? bill.amount, bill.symbol === 'USDT' ? 'detail' : 'overview', true).replace('$', '');
}
const categoryTotal = computed<number | null>(() => {
  if (fundsServerEnabled) return (symbol.value === 'USDT' ? bills.summaryForDisplay?.rewardsUsdt : bills.summaryForDisplay?.rewardsNex) ?? null;
  return bills.bills.reduce((sum, bill) => isRewardBill(bill) && bill.symbol === symbol.value ? sum + bill.amount : sum, 0);
});
function rewardAmountSign(bill: Bill): -1 | 0 | 1 {
  const raw = String(bill.amountExact ?? bill.amount).trim();
  if (!/[1-9]/.test(raw.split(/[eE]/)[0])) return 0;
  return raw.startsWith("-") ? -1 : 1;
}
function rewardAmountStyle(bill: Bill): CSSProperties {
  const sign = rewardAmountSign(bill);
  return {
    fontFamily: "var(--font-metric)",
    fontSize: "15px",
    fontWeight: 600,
    color: sign < 0 ? "var(--v5-brand-2-ink)" : sign > 0 ? "var(--v5-brand)" : "var(--v5-ink-2)",
  };
}
const useBtnStyle: CSSProperties = {
  minHeight: "44px",
  padding: "0 13px",
  borderRadius: "var(--v5-radius-full)",
  background: "var(--v5-brand)",
};
const useBtnTextStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 600,
  color: "var(--v5-on-brand)",
};
// Empty state — de-card white-list: dashed border-strong, no fill.
const emptyStyle: CSSProperties = {
  margin: "0 16px",
  border: "1px dashed var(--v5-border-strong)",
  borderRadius: "var(--v5-radius-m)",
  padding: "32px",
  textAlign: "center",
};
const emptyTitleStyle: CSSProperties = { marginTop: "12px", fontSize: "var(--ui-type-list-subtitle)", color: "var(--v5-ink-2)" };
const emptyHintStyle: CSSProperties = { marginTop: "6px", fontSize: "12px", color: "var(--v5-ink-3)", lineHeight: 1.6 };
const remoteErrorStyle: CSSProperties = { margin: "0 16px 12px", padding: "10px 12px", borderRadius: "var(--v5-radius-s)", background: "color-mix(in srgb, var(--v5-danger) 10%, transparent)", color: "var(--v5-danger)", fontSize: "12px", gap: "12px" };
const loadingStyle: CSSProperties = { margin: "0 16px", padding: "32px", textAlign: "center", color: "var(--v5-ink-3)" };
</script>

<style scoped>
/* Voucher text wraps instead of truncating (03 §3.6.1: the full name and scope are not shown anywhere else). The text
   block's flex basis is its unwrapped width, so when it no longer fits beside the action, the action drops to its own
   line at the right and the text takes the full width (03 §3.6.1 卡片里文字＋按钮). */
.voucher-ticket__body { flex-wrap: wrap; }
.voucher-ticket__text { flex: 1 1 auto; min-width: 0; }
.voucher-ticket__wrap { overflow-wrap: break-word; }
.voucher-ticket__action { margin-left: auto; }
/* A refused read in place (R4): warning icon, the line in main ink (辅助说明 role), 联系客服 › on the right, as the payout batches. */
.reward-list-result { display:flex; align-items:center; gap:8px; min-height:44px; margin:12px 16px 0; color:var(--v5-warning-ink); }
.reward-list-result__icon { flex:none; }
.reward-list-result__text { flex:1; min-width:0; color:var(--v5-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.reward-list-result__support { flex:none; }
.reward-list-result:focus { outline:none; }
.reward-list-result:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; border-radius:8px; }
.reward-month { display:block; margin:28px 20px 8px; font:400 12px/16px var(--font-metric); color:var(--v5-ink-3); }
.reward-list-summary { margin:var(--v5-space-1) 20px 0; font:400 12px/16px var(--font-v5); color:var(--v5-ink-3); }.reward-list-summary__amount { display:flex; align-items:baseline; gap:6px; margin-top:var(--v5-space-1); font:500 32px/40px var(--font-amount); color:var(--v5-ink); }.reward-list-summary__unit { font:500 12px/16px var(--font-v5); color:var(--v5-ink-3); }.reward-list-summary__note { margin-top:0; line-height:18px; }.reward-list-summary__retained { display:flex; align-items:flex-start; gap:8px; margin-top:4px; color:var(--v5-warning-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }.reward-list-summary__retained-icon { flex:none; margin-top:2px; }

/* Approved growth board geometry and material. */
 .amount-cur { font-size:.55em; color:var(--v5-ink-3); margin-right:2px; letter-spacing:0; }.amount-dec { color:var(--v5-ink-3); }
.reward-month { font-family:var(--font-v5); }.reward-record-status { font-family:var(--font-v5) !important; text-align:right; }


.reward-list-summary { margin-top:9px; }
.reward-list-summary__amount { font-variant-numeric:tabular-nums; letter-spacing:-.02em; }

.reward-list-summary__unit { letter-spacing:0; }

</style>
