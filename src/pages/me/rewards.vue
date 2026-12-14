<!--
  My Rewards L1 (我的奖励 · 类别汇总) — me sub-page. OKX-rewards-hub-style
  stat cards (owner-directed 2026-07-09): hero benefit line, then one big
  surface card per category — category name, LARGE value (vouchers = available
  count; USDT/NEX = reward totals), one-line purpose description, and a
  round arrow affordance. Whole card taps into the L2 records page
  /me/rewards/list?cat=… (pages/me/rewards-list).

  Opening this page writes the rewards-seen watermark (clears the reward half
  of the Me-entry unread dot; the voucher half stays until used/expired).

  Voucher counts come from the voucher store. Remote reward totals come from
  GET /api/app/wallet/bills/summary; only mock mode sums local reward bills.
  All-zero keeps the three cards (big zeros) + hint line.
  Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <view style="color: var(--v5-ink); padding-bottom: 24px">
      <SubPageHeader back="/pages/me/me" :title="t.rewards.title" />

      <text class="block" :style="heroStyle">{{ t.rewards.heroTitle }}</text>
      <!-- A refused summary is a result in place with its next step (R4), as the records page: warning icon, the line, 联系客服 ›. -->
      <view v-if="bills.summaryDenied" class="reward-retained reward-retained--result" role="status">
        <svg class="reward-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
        <text class="reward-retained__text">{{ t.rewards.readDeniedShort }}</text>
        <NxButton class="reward-retained__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
      </view>
      <!-- A refresh failed after totals were confirmed: the money stays, with the retained line (03 §3.4, R2) in the records page's
           form: warning icon and one line, no button. -->
      <view v-else-if="bills.summaryShowingRetained && displayUsdtTotal !== null" class="reward-retained" role="status">
        <svg class="reward-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
        <text>{{ t.rewards.retainedTotals }}</text>
      </view>

      <view class="reward-grid">
        <view v-for="c in displayCats" :key="c.key" class="reward-tile" :class="[`reward-tile--${c.key}`, {'nx-tint': c.key === 'usdt'}]" role="button" tabindex="0" :aria-label="c.label" @click="openCat(c.key)">
          <view v-if="c.key === 'promotion'" class="reward-gift reward-gift--object" aria-hidden="true"><NxObjectIcon kind="gift" /></view>
          <view class="reward-tile__body">
            <text class="reward-tile__title">{{ c.label }}</text>
            <view v-if="c.big" class="reward-tile__amount"><text class="reward-value"><template v-if="c.key === 'usdt' && c.big.startsWith('$')"><text class="amount-cur">$</text>{{ c.big.slice(1).split('.')[0] }}<text class="amount-dec">{{ c.big.includes('.') ? '.' + c.big.split('.')[1] : '' }}</text></template><template v-else>{{ c.big }}</template></text><text class="reward-tile__unit" :class="{'reward-voucher-unit': c.key === 'voucher'}">{{ c.unit }}</text></view>
            <view v-if="c.key === 'voucher'" class="reward-perf" aria-hidden="true" />
            <text class="reward-tile__desc">{{ c.desc }}</text>
          </view>
          <view v-if="c.key === 'usdt' || c.key === 'promotion'" class="reward-arrow" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6" /></svg></view>
        </view>
      </view>

      <!-- All-zero guidance — cards stay rendered (stable IA), hint explains where rewards come from. -->
      <text v-if="allZero" class="block" :style="hintStyle">{{ t.rewards.emptyHint }}</text>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { formatAmount, formatGroupedAmount } from "@/lib/amount-display";
import { storeToRefs } from "pinia";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch, type CSSProperties } from "vue";
import { onShow, onHide } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import {
  getGiftOptionalCopy,
  normalizeGiftCode,
  selectGiftPluralTemplate,
  splitSpinTicketDisplay,
  GIFT_CODE_INLINE_ERROR_KINDS,
} from "@/components/gift-code/types";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { useLocaleStore } from "@/store/locale";
import { useVoucher } from "@/store/voucher";
import { isSingleSkuVoucher, type VoucherDef } from "@/mock/vouchers";
import { useVoucherTargetAvailability } from "@/composables/use-voucher-target-availability";
import { useBills, isRewardBill } from "@/store/bills";
import { useRewardsSeen } from "@/store/rewards-seen";
import { useApp } from "@/store/app";
import { toast } from "@/store/ui";
import { navTo } from "@/lib/route";
import { getProductMedia } from "@/lib/product-media";
import { displayTimestamp, formatDayMonth, formatDisplayDate, formatDisplayTime } from "@/lib/display-date";
import { useGiftCode } from "@/store/gift-code";
import type { GiftCodeRecordItem, GiftCodeRewardDevice as GiftCodeRecordDevice } from "@/api/gift-code-api";
import { apiRuntimeConfig, fundsServerEnabled, giftCodeApi, remoteApiEnabled } from "@/api/runtime";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { protectedReadReady } from "@/lib/protected-read-ready";
import type { RewardsCat } from "./course-reward-link";

const t = useT();
const locale = useLocaleStore();
const voucher = useVoucher();
const bills = useBills();
const rewardsSeen = useRewardsSeen();
const app = useApp();
const gift = useGiftCode();
const rewardViewActive = ref(false);
let rewardViewRequest = 0;
let releaseActiveRefresh = () => {};
function invalidateRewardView() {
  rewardViewActive.value = false;
  rewardViewRequest++;
  releaseActiveRefresh();
}
onHide(invalidateRewardView);
onUnmounted(invalidateRewardView);

const voucherReadFailed = computed(() => remoteApiEnabled && voucher.remoteStatus === "error");
const billsReadFailed = computed(() => fundsServerEnabled && bills.summaryStatus === "error");
const voucherRecovery = useAutoRecovery({ failed: () => voucherReadFailed.value && !voucher.remoteDenial, retry: () => voucher.refreshRemote(), retryNotBefore: voucher.retryNotBefore });
const billsRecovery = useAutoRecovery({ failed: () => billsReadFailed.value && !bills.summaryDenied, retry: refreshBillsSummary, retryNotBefore: bills.summaryRetryNotBefore });

async function refreshBillsSummary(force = false) {
  const accountKey = app.accountKey;
  if (fundsServerEnabled && !protectedReadReady(accountKey)) return;
  const accountScope = remoteAccountScope.snapshot();
  const request = ++rewardViewRequest;
  if (fundsServerEnabled) await bills.refreshSummary({ force });
  if (rewardViewActive.value && request === rewardViewRequest && remoteAccountScope.isCurrent(accountScope)
      && accountKey === app.accountKey && (!fundsServerEnabled || bills.summaryStatus === "ready")) {
    if (!fundsServerEnabled || bills.summary?.asOf !== rewardsSeen.seenAt) rewardsSeen.markSeen();
  }
}

function refreshRewardSummary(retryFailed = true) {
  const voucherRead = voucher.remoteDenial ? undefined : voucherReadFailed.value
    ? retryFailed ? voucherRecovery.retry() : undefined
    : remoteApiEnabled && voucher.remoteStatus !== "loading" ? voucher.refreshRemote() : undefined;
  const billsRead = bills.summaryDenied ? refreshBillsSummary() : billsReadFailed.value
    ? retryFailed ? billsRecovery.retry() : undefined
    : bills.summaryStatus !== "loading" || retryFailed ? refreshBillsSummary() : undefined;
  const recordsRead = gift.recordsStatus === "error"
    ? retryFailed ? recordsRecovery.retry() : undefined
    : gift.refreshRecords();
  return Promise.allSettled([voucherRead, billsRead, recordsRead]);
}
const recordsRecovery = useAutoRecovery({
  failed: () => gift.recordsStatus === "error",
  retry: () => gift.refreshRecords(),
  retryNotBefore: giftCodeApi.retryNotBefore,
});
useBoundAccountRead({
  visible: rewardViewActive,
  perVisit: true,
  read: () => refreshRewardSummary(),
});
onShow(() => {
  rewardViewActive.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(() => refreshRewardSummary(false), "pages/me/rewards");
});

const voucherReady = computed(() => !remoteApiEnabled || voucher.remoteStatus === "ready");
const remoteExpiredCount = computed<number | null>(() => voucherReady.value ? voucher.expiredVouchers.length : null);
// Keep confirmed rows across voucher re-reads so the count can still follow the product catalog.
const lastClaimedVouchers = shallowRef<VoucherDef[] | null>(null);
watch(() => voucherReady.value ? voucher.claimedUnused : null,
  (rows) => { if (rows !== null) lastClaimedVouchers.value = rows; }, { immediate: true });
const claimedVouchers = computed(() => voucherReady.value ? voucher.claimedUnused : lastClaimedVouchers.value);
const voucherTargetRestriction = useVoucherTargetAvailability(() => claimedVouchers.value?.some(isSingleSkuVoucher) ?? false);
const availableCount = computed(() => claimedVouchers.value?.filter(row => !voucherTargetRestriction(row)).length ?? null);
const lastExpiredCount = ref<number | null>(null);
watch(remoteExpiredCount, (value) => { if (value !== null) lastExpiredCount.value = value; }, { immediate: true });
const expiredCount = computed(() => remoteExpiredCount.value ?? lastExpiredCount.value);
watch(() => voucher.remoteDenial, denial => {
  if (!denial) return;
  lastClaimedVouchers.value = null;
  lastExpiredCount.value = null;
}, { immediate: true, flush: "sync" });

// Reward totals per symbol — same reward-family predicate as the dot and
// the L2 records (bills.ts isRewardBill, single source).
function creditedTotal(symbol: "USDT" | "UVT"): number {
  return bills.bills.reduce((sum, b) => (isRewardBill(b) && b.symbol === symbol ? sum + b.amount : sum), 0);
}
const usdtTotal = computed(() => creditedTotal("USDT"));
const nexTotal = computed(() => creditedTotal("UVT"));
const summaryReady = computed(() => !fundsServerEnabled || bills.summaryStatus === "ready");
const displayUsdtTotal = computed(() =>
  fundsServerEnabled ? bills.summaryForDisplay?.rewardsUsdt ?? null : usdtTotal.value,
);
const displayNexTotal = computed(() =>
  fundsServerEnabled ? bills.summaryForDisplay?.rewardsNex ?? null : nexTotal.value,
);

watch([
  () => app.accountKey, () => app.accountBindingEpoch,
  () => apiRuntimeConfig.environment, () => apiRuntimeConfig.baseUrl,
], () => {
  lastClaimedVouchers.value = null;
  lastExpiredCount.value = null;
}, { flush: "sync" });
const voucherReadFailedWithoutData = computed(() => voucherReadFailed.value && availableCount.value === null);
const billsReadFailedWithoutData = computed(() => billsReadFailed.value && displayUsdtTotal.value === null);

const {
  state: giftCodeSheetState, input: giftCodeInput, rejection: giftCodeRejection, result: giftCodeResult,
  recordsStatus: giftCodeRecordsStatus, records: giftCodeRecords, hasMore: giftCodeHasMore,
  loadingMore: giftCodeLoadingMore, reloading: giftCodeReloading,
} = storeToRefs(gift);
const giftCodeSheetOpen = ref(false);
const giftCodeEntryUnconfirmed = computed(() => gift.state === "unconfirmed" && !giftCodeSheetOpen.value);
let returningFromDevices = false;

function openGiftCodeSheet() {
  gift.checkDeadlines();
  giftCodeSheetOpen.value = true;
}

function canCloseGiftCodeSheet() {
  return gift.state !== "submitting";
}

function closeGiftCodeSheet() {
  if (!canCloseGiftCodeSheet()) return;
  giftCodeSheetOpen.value = false;
  gift.close();
}

onShow(() => {
  gift.checkDeadlines();
  if (returningFromDevices) {
    returningFromDevices = false;
    openGiftCodeSheet();
  }
});
onUnmounted(closeGiftCodeSheet);

function onGiftCodeInput(value: string) {
  if (!giftCodeSheetOpen.value || gift.state !== "form") return;
  gift.input = normalizeGiftCode(value);
  if (gift.rejection && GIFT_CODE_INLINE_ERROR_KINDS.has(gift.rejection.kind)) gift.rejection = null;
}

function onGiftCodePaste() {
  const scope = remoteAccountScope.snapshot();
  uni.getClipboardData({
    success: ({ data }) => {
      if (remoteAccountScope.isCurrent(scope) && data) onGiftCodeInput(data);
    },
    fail: () => {},
  });
}

function onGiftCodeClear() {
  onGiftCodeInput("");
}

// One fleet snapshot supplies both balances and the device list.
const giftFleetPending = ref(false);
async function refreshGiftFleet() {
  const scope = remoteAccountScope.snapshot();
  const refreshed = await app.refreshRemoteFleet(undefined, { force: true });
  if (remoteAccountScope.isCurrent(scope)) giftFleetPending.value = !refreshed;
}
const fleetRecovery = useAutoRecovery({
  failed: () => giftFleetPending.value && app.remoteWalletAccess.status !== "denied",
  retry: refreshGiftFleet,
  retryNotBefore: app.fleetRetryNotBefore,
});

async function sendGiftCode(retry: boolean) {
  if (!giftCodeSheetOpen.value) return;
  const scope = remoteAccountScope.snapshot();
  try {
    if (!await gift.send(retry) || !remoteAccountScope.isCurrent(scope)) return;
  } catch {
    toast.error(t.value.errors.txNotSavedTitle);
    return;
  }
  // Start all independent reads on the receipt, even if the result is dismissed immediately.
  recordsRecovery.restartBackoff();
  billsRecovery.restartBackoff();
  fleetRecovery.restartBackoff();
  void Promise.allSettled([gift.refreshRecords(true), refreshBillsSummary(true), refreshGiftFleet()]);
}

function onGiftCodeSubmit(code: string) {
  if (gift.state !== "form" || !code || code !== gift.input) return;
  void sendGiftCode(false);
}

function onGiftCodeRetry() {
  void sendGiftCode(true);
}

async function openGiftCodeDevices() {
  if (gift.state !== "slot-full") return;
  giftCodeSheetOpen.value = false;
  gift.state = "form";
  returningFromDevices = true;
  if (!await navTo("/pages/me/devices") && returningFromDevices) {
    returningFromDevices = false;
    openGiftCodeSheet();
  }
}

function cancelGiftCodeSlotFull() {
  if (gift.state !== "slot-full") return;
  gift.state = "form";
  openGiftCodeSheet();
}

async function onLoadMoreGiftCodeRecords() {
  try {
    await gift.loadMore();
  } catch {
    toast.warn(t.value.ui.loadMoreFailed);
  }
}

function hasNonDeviceRewards(rec: GiftCodeRecordItem): boolean {
  return Boolean(rec.rewards.usdt || rec.rewards.uvt || rec.rewards.spinTickets);
}

function maskedCodeParts(raw: string | null | undefined): { prefix: string; mask: string; suffix: string } {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return { prefix: "—", mask: "", suffix: "" };
  const match = /^([A-Za-z0-9]{4})\s*([·•*.…-]+)\s*([A-Za-z0-9]{4})$/.exec(value);
  if (!match) return { prefix: value, mask: "", suffix: "" };
  return { prefix: match[1], mask: "····", suffix: match[3] };
}

function formatGiftRecordAmount(value: string | number | null | undefined): string {
  const formatted = formatGroupedAmount(value, "full");
  return formatted === "-" ? "—" : formatted;
}

function spinTicketParts(rawCount: number | null | undefined): { before: string; count: string; after: string } {
  return splitSpinTicketDisplay(rawCount, t.value.giftCode, locale.code);
}

function formatGiftRecordTime(value: string | number | null | undefined): string {
  const timestamp = displayTimestamp(value);
  if (timestamp === null) return "—";
  const time = formatDisplayTime(timestamp);
  if (time === "—") return "—";
  const date = new Date(timestamp);
  const lang = locale.code;
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const sameYear = date.getFullYear() === new Date().getFullYear();
  if (!sameYear) return `${formatDisplayDate(timestamp, lang)} ${time}`;
  const dotted = lang === "ru" || lang === "kk" || lang === "uz";
  try {
    const tag = dateLocale();
    if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
      const formatted = new Intl.DateTimeFormat(tag, { month: "short", day: "numeric" }).format(date);
      if (formatted && !/\bM\d+\b/.test(formatted)) {
        const compact = formatted.replace(/\s+/g, "\u00A0");
        return dotted ? `${compact}, ${time}` : `${compact} ${time}`;
      }
    }
  } catch { /* Fallback to numeric day-month below when native Intl is incomplete. */ }
  const fallback = formatDayMonth(month, day, lang);
  return dotted ? `${fallback}, ${time}` : `${fallback} ${time}`;
}

function hasDeviceDetailTarget(device: GiftCodeRecordDevice): boolean {
  const id = device.deviceId;
  return id != null && String(id).trim().length > 0;
}

function giftTrialDeviceName(device: GiftCodeRecordDevice): string {
  const name = typeof device.productName === "string" ? device.productName.trim() : "";
  return name || "—";
}

function giftTrialDeviceImage(device: GiftCodeRecordDevice): string | null {
  return getProductMedia(device.productNo ?? device.productCode)?.src ?? null;
}

function giftTrialDeviceMeta(device: GiftCodeRecordDevice): string[] {
  const parts: string[] = [];
  if (typeof device.trialDays === "number" && Number.isFinite(device.trialDays)) {
    parts.push(fmt(selectGiftPluralTemplate(t.value.giftCode, "trialDays", device.trialDays, locale.code), { n: device.trialDays }));
  }
  if (device.state === "ACTIVE") {
    const ends = formatGiftRecordTime(device.endsAt);
    const endsTpl = parts.length > 0
      ? (getGiftOptionalCopy(t.value.giftCode, "endsAtInline") ?? t.value.giftCode.endsAt)
      : t.value.giftCode.endsAt;
    parts.push(ends === "—" ? "—" : fmt(endsTpl, { time: ends }));
  } else if (device.state === "ENDED") {
    const endedLabel = parts.length > 0
      ? (getGiftOptionalCopy(t.value.giftCode, "trialEndedShort") ?? t.value.giftTrial.endedTitle)
      : t.value.giftTrial.endedTitle;
    parts.push(endedLabel);
  } else {
    parts.push("—");
  }
  return parts;
}

function openGiftTrialDevice(device: GiftCodeRecordDevice) {
  if (!hasDeviceDetailTarget(device)) return;
  void navTo(`/pages/earn/device-detail?id=${encodeURIComponent(String(device.deviceId).trim())}`);
}

defineExpose({
  voucherReadFailedWithoutData,
  billsReadFailedWithoutData,
  giftCodeEntryUnconfirmed,
  giftCodeRecordsStatus,
  giftCodeRecords,
  giftCodeHasMore,
  giftCodeLoadingMore,
  giftCodeSheetOpen,
  giftCodeSheetState,
  giftCodeInput,
  giftCodeRejection,
  giftCodeResult,
});

const allZero = computed(
  () => summaryReady.value && voucherReady.value && availableCount.value === 0 && expiredCount.value === 0 && displayUsdtTotal.value === 0 && displayNexTotal.value === 0,
);

interface CatCard {
  key: RewardsCat;
  label: string;
  big: string;
  unit: string;
  desc: string;
}

const cats = computed<CatCard[]>(() => [
  {
    key: "voucher",
    label: t.value.rewards.catVouchers,
    big: availableCount.value === null ? "—" : String(availableCount.value),
    unit: t.value.rewards.unitVouchers,
    // Expired stock replaces the purpose line — the more actionable fact.
    desc: expiredCount.value !== null && expiredCount.value > 0 ? fmt(t.value.rewards.expiredCount, { n: expiredCount.value }) : t.value.rewards.catVouchersDesc,
  },
  {
    key: "usdt",
    label: t.value.rewards.catUsdt,
    big: displayUsdtTotal.value === null ? "—" : `$${formatAmount(displayUsdtTotal.value)}`,
    unit: "USDT",
    desc: t.value.rewards.catUsdtDesc,
  },
  {
    key: "uvt",
    label: t.value.rewards.catNex,
    big: displayNexTotal.value === null ? "—" : formatAmount(displayNexTotal.value),
    unit: "UVT",
    desc: t.value.rewards.catNexDesc,
  },
  {
    key: "promotion",
    label: t.value.promotion.rewardCategory,
    big: "",
    unit: "",
    desc: t.value.promotion.rewardCategoryDesc,
  },
]);

function openSupport() { void navTo("/pages/support/messages"); }
function openCat(cat: RewardsCat) {
  navTo(`/me/rewards/list?cat=${cat}`);
}

const animatedUsdt = ref<number | null>(null);
const animatedUvt = ref<number | null>(null);
let rewardFrame = 0;
let animateRewardsMounted = false;
let animatedRewardScope = '';
function animateRewardAmounts() {
  if (!animateRewardsMounted || displayUsdtTotal.value === null || displayNexTotal.value === null) return;
  const scope = `${app.accountKey}:${app.accountBindingEpoch}`;
  if (animatedRewardScope === scope) return;
  animatedRewardScope = scope;
  if (typeof requestAnimationFrame === 'undefined' || typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const usdt = displayUsdtTotal.value, uvt = displayNexTotal.value;
  const started = performance.now();
  const step = (now: number) => {
    const p = Math.max(0, Math.min(1, (now - started) / 900)), eased = 1 - Math.pow(1 - p, 3);
    animatedUsdt.value = usdt * eased; animatedUvt.value = uvt * eased;
    if (p < 1) rewardFrame = requestAnimationFrame(step);
    else { animatedUsdt.value = null; animatedUvt.value = null; }
  };
  rewardFrame = requestAnimationFrame(step);
}
onMounted(() => { animateRewardsMounted = true; animateRewardAmounts(); });
watch([displayUsdtTotal, displayNexTotal], ([usdt, nex]) => {
  if (usdt === null || nex === null) stopRewardAnimation();
  else animateRewardAmounts();
}, { flush: "sync" });
function stopRewardAnimation() {
  if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(rewardFrame);
  animatedUsdt.value = null; animatedUvt.value = null;
}
onHide(stopRewardAnimation);
onUnmounted(stopRewardAnimation);
watch(() => [app.accountKey, app.accountBindingEpoch], stopRewardAnimation, {flush: 'sync'});
const displayCats = computed(() => ['usdt', 'uvt', 'voucher', 'promotion'].map(key => {
  const card = cats.value.find(c => c.key === key)!;
  return {...card, big: key === 'usdt' && animatedUsdt.value !== null ? `$${formatAmount(animatedUsdt.value)}`
    : key === 'uvt' && animatedUvt.value !== null ? formatAmount(animatedUvt.value) : card.big};
}));


watch(() => [app.accountKey, app.accountBindingEpoch], () => {
  rewardViewRequest++;
  giftCodeSheetOpen.value = false;
  giftFleetPending.value = false;
  returningFromDevices = false;
}, { flush: "sync" });

// ── styles ── (stat-card identity — filled surface, no border, big value as
// the visual hero; round ink circle = the rest-state affordance, OKX idiom)
const heroStyle: CSSProperties = {
  margin: "4px 20px 16px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-hero-title)",
  fontWeight: "var(--ui-type-hero-title-weight)" as CSSProperties["fontWeight"],
  lineHeight: "var(--ui-type-hero-title-lh)",
  color: "var(--v5-ink)",
};
const cardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  margin: "0 16px 12px",
  padding: "16px",
  gap: "12px",
  background: "var(--nx-glass-fill)",
  borderRadius: "var(--nx-glass-radius)",
};
const catTitleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  fontWeight: 500,
  color: "var(--v5-ink)",
};
const bigNumStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "34px",
  fontWeight: 600,
  lineHeight: 1.1,
  letterSpacing: "-0.02em",
  color: "var(--v5-ink)",
};
const unitStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  fontWeight: 500,
  color: "var(--v5-ink-3)",
};
const descStyle: CSSProperties = {
  marginTop: "8px",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
  textWrap: "pretty",
} as CSSProperties;
// Inverted ink circle — theme-safe high-contrast affordance (bg token flips
// with the theme, so dark = light circle / light = dark circle, OKX-style).
const circleStyle: CSSProperties = {
  width: "38px",
  height: "38px",
  borderRadius: "var(--v5-radius-full)",
  background: "var(--v5-ink)",
};
const hintStyle: CSSProperties = {
  margin: "8px 24px 0",
  textAlign: "center",
  fontSize: "var(--ui-type-note)",
  color: "var(--v5-ink-3)",
  lineHeight: "var(--ui-type-note-lh)",
};


</script>

<style scoped>
/* Retained line (03 §3.4; design rules: incomplete-read notices in the warning colour with an icon), as the records page: 辅助说明 role. */
.reward-retained { display: flex; align-items: flex-start; gap: 8px; margin: calc(-1 * var(--v5-space-3)) var(--v5-space-5) var(--v5-space-4); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.reward-retained__icon { flex: none; margin-top: 2px; }
/* The refused result keeps the icon, puts the line in main ink and 联系客服 › at the right (03 §3.1 文字链接). */
.reward-retained--result { align-items: center; min-height: 44px; }
.reward-retained--result .reward-retained__icon { margin-top: 0; }
.reward-retained__text { flex: 1; min-width: 0; color: var(--v5-ink); }
.reward-retained__support { flex: none; }
.reward-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: var(--v5-space-3); margin: 0 16px; }
.reward-tile { position: relative; padding: var(--v5-space-4); border-radius: var(--ui-radius-surface); color: var(--v5-ink); cursor: pointer; animation: reward-enter 480ms cubic-bezier(.16,1,.3,1) both; }
.reward-tile:not(.nx-tint) { background: var(--v5-surface); }
.reward-tile:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
.reward-tile__title { display: block; font: var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5); }
.reward-tile__amount { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-top: var(--v5-space-2); font: 500 28px/34px var(--font-amount); letter-spacing: -.02em; }
.reward-tile__unit { font: 500 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.reward-tile__desc { display: block; margin-top: 6px; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3); overflow-wrap: break-word; }
/* The USDT card keeps its coral corner light as one uniform tint (.nx-tint). */
.reward-tile--usdt { --nx-tint: var(--v5-brand-2); grid-column: 1 / -1; padding: 18px; }
.reward-tile--usdt .reward-tile__amount { font-size: 40px; line-height: 48px; margin-top: 6px; padding-right: 28px; }
.reward-arrow { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 50%; }
.reward-tile--usdt .reward-arrow { position: absolute; top: 14px; right: 14px; color: var(--v5-ink-2); }
.reward-tile--uvt, .reward-tile--voucher { min-height: 168px; box-sizing: border-box; animation-delay: 70ms; }
.reward-tile--uvt { box-shadow: inset 0 1px 0 var(--v5-nex); }.reward-tile--uvt .reward-tile__amount, .reward-tile--uvt .reward-tile__unit { color: var(--v5-nex); }
.reward-tile--voucher::before, .reward-tile--voucher::after { content: ''; position: absolute; top: 50%; width: 20px; height: 20px; border-radius: 50%; background: var(--v5-bg); transform: translateY(-50%); left: -10px; }.reward-tile--voucher::after { left: auto; right: -10px; }
.reward-tile--voucher .reward-tile__amount { font: 500 32px/38px var(--font-metric); }
.reward-perf { margin: var(--v5-space-3) -4px 10px; border-top: 1.5px dashed var(--v5-border-strong); }
.reward-tile--promotion { grid-column: 1 / -1; display: flex; align-items: center; gap: 14px; animation-delay: 140ms; }.reward-tile__body { flex: 1; min-width: 0; }
.reward-gift { display: grid; place-items: center; flex: none; width: 56px; height: 56px; border-radius: 18px; color: var(--v5-nex); background: color-mix(in srgb,var(--v5-nex) 18%,transparent); }
.reward-gift--object { background: none; padding: 2px; }
@keyframes reward-enter { from { transform: translateY(12px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .reward-tile { animation: none; } }

/* Approved growth board geometry and material. */
 .amount-cur { font-size:.55em; color:var(--v5-ink-3); margin-right:2px; letter-spacing:0; }.amount-dec { color:var(--v5-ink-3); }
.reward-tile { box-shadow:var(--v5-glass-shadow); }
.reward-tile--usdt { box-shadow:var(--ui-tint-edge-shadow); padding:18px; }
.reward-tile--uvt { box-shadow:var(--v5-glass-shadow); }
.reward-tile--uvt::before { content:''; position:absolute; inset:0; border-radius:inherit; padding:1.5px; background:conic-gradient(from 210deg,transparent 0 45%,color-mix(in srgb,var(--v5-warning) 85%,transparent) 70%,transparent 92%); -webkit-mask:linear-gradient(var(--v5-ink) 0 0) content-box,linear-gradient(var(--v5-ink) 0 0); -webkit-mask-composite:xor; mask-composite:exclude; pointer-events:none; }
.reward-tile--voucher .reward-tile__amount { font-family:var(--font-amount); }
.reward-tile--promotion .reward-arrow { color:var(--v5-ink-4); }.reward-tile--promotion .reward-arrow svg { width:16px; height:16px; }
.reward-tile--usdt .reward-tile__amount { margin-top:6px; }.reward-tile--usdt .reward-tile__desc { margin-top:4px; }


.reward-tile--uvt .reward-tile__amount,.reward-tile--uvt .reward-tile__unit {color:var(--v5-nex-ink);}

.reward-tile__amount { font-variant-numeric:tabular-nums; }
.reward-tile__unit { letter-spacing:0; }


.reward-tile--promotion .reward-tile__desc { margin-top:1px; }
.reward-tile--promotion .reward-arrow { margin-right:-8px; }
.reward-voucher-unit { font-weight:400; }

</style>
