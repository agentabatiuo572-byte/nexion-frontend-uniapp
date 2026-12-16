<template>
  <AppChassis active="team">
    <RewardPageSurface>
    <view class="pb-6" style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/team/team" :title="t.headerTitles.teamCommissions" />

      <view class="px-4" style="display: flex; flex-direction: column; gap: 12px">
        <EmptyState
          v-if="remoteApiEnabled && !ledger && (commission.eventsStatus === 'error' || ledgerReloading)"
          kind="recoverable-error"
          page
          title-id="commissions-result"
          :title="commission.eventsDenial ? (geoPolicyUserMessage(commission.eventsDenial, t.geoPolicyShort) || t.rewards.readDeniedShort) : t.network.projectionErrorTitle"
          :cta-label="t.ui.reload"
          :cta-busy="ledgerReloading"
          :cta-disabled="ledgerCooling && !ledgerReloading"
          :cta-note="ledgerCooling && !ledgerReloading && !commission.eventsDenial ? t.ui.refreshFailed : undefined"
          @cta="reloadLedger"
        >
          <NxButton v-if="commission.eventsDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </EmptyState>
        <!-- No ledger yet (first read or a re-read): a still placeholder in the loaded layout, not the empty art (03 §3.4).
             The empty state below is only for a read that succeeded with no rows. -->
        <view v-else-if="remoteApiEnabled && !ledger" class="commission-loading" role="status" aria-busy="true" :aria-label="t.network.projectionLoadingTitle">
          <view class="commission-loading__hero nx-tint" aria-hidden="true">
            <view class="commission-loading__rules" />
            <view class="commission-loading__bar commission-loading__bar--label" />
            <view class="commission-loading__bar commission-loading__bar--amount" />
            <view class="commission-loading__bar commission-loading__bar--uvt" />
            <view class="commission-loading__bar commission-loading__bar--split" />
            <view class="commission-loading__summary">
              <view v-for="n in 2" :key="n"><view class="commission-loading__bar commission-loading__bar--caption" /><view class="commission-loading__bar commission-loading__bar--value" /><view class="commission-loading__bar commission-loading__bar--caption" /></view>
            </view>
            <view class="commission-loading__lifetime"><view class="commission-loading__bar commission-loading__bar--caption" /><view class="commission-loading__bar commission-loading__bar--total" /></view>
          </view>
          <view class="commission-loading__filter" aria-hidden="true"><view class="commission-loading__bar commission-loading__bar--caption" /><view class="commission-loading__pill" /></view>
          <view class="commission-loading__day" aria-hidden="true">
            <view class="commission-loading__bar commission-loading__bar--day" />
            <view class="commission-day__card">
              <view v-for="n in 3" :key="n" class="commission-loading__row">
                <view class="commission-loading__icon" />
                <view class="commission-loading__lines"><view class="commission-loading__bar commission-loading__bar--name" /><view class="commission-loading__bar commission-loading__bar--meta" /></view>
                <view class="commission-loading__bar commission-loading__bar--row-amount" />
              </view>
            </view>
          </view>
        </view>
        <template v-if="!remoteApiEnabled || ledger !== null">

        <RewardHero class="commission-overview nx-tint" kind="ledger" panel :label="designCopy.monthRewards">
          <text class="reward-amount"><text v-if="monthAmount.currency" class="reward-amount__currency">$</text>{{ monthAmount.integer }}<text v-if="monthAmount.fraction" class="reward-amount__fraction">.{{ monthAmount.fraction }}</text></text>
          <text class="block reward-income-uvt">{{ (monthTotals.nex ?? 0) > 0 && !visibility.hidden ? '+' : '' }}{{ assetTotal(monthTotals.nex, 'uvt') }}</text>
          <view v-if="settlementSplit" class="commission-split" aria-hidden="true"><view :style="{ flexGrow: settlementSplit.unlocked }" /><view :style="{ flexGrow: settlementSplit.cooling }" /></view>
          <view class="reward-income-summary">
            <view>
              <text class="block reward-caption">{{ t.directReferral.creditedTotal }}</text>
              <text class="block reward-income-summary__amount">${{ assetNumber('unlockedUSDT', commission.unlockedUSDT()) }}</text>
              <text class="block reward-caption">{{ assetNumber('unlockedNEX', commission.unlockedNEX()) }} UVT</text>
            </view>
            <view>
              <text class="block reward-caption">{{ t.commissions.cooling }}</text>
              <text class="block reward-income-summary__amount">${{ assetNumber('coolingUSDT', commission.coolingUSDT()) }}</text>
              <text class="block reward-caption">{{ coolingOverviewText }}</text>
            </view>
          </view>
          <view class="reward-income-lifetime"><text>{{ designCopy.totalEarned }}</text><view class="reward-income-lifetime__amounts"><text>{{ assetTotal(lifetimeTotals.usdt, 'usdt') }}</text><text>{{ assetTotal(lifetimeTotals.nex, 'uvt') }}</text></view></view>
          <template #footer><view class="commission-overview__rules nx-commissions-focusable" role="link" tabindex="0" :aria-label="t.commissions.howItWorksEntry" @click="go('/pages/team/commissions-how')" @keydown.enter.prevent="go('/pages/team/commissions-how')"><text>{{ t.commissions.howItWorksEntry }}</text><NxIcon name="chevron-right" /></view></template>
        </RewardHero>
        <!-- A refresh failed after the ledger was confirmed: amounts and groups stay, with the warning line the records pages use (03 §3.4). -->
        <view v-if="ledgerRetained" class="commission-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedTotals }}</text></view>

        <view class="commission-filter-bar">
          <text>{{ filterCopy.title }}</text>
          <view class="commission-filter-trigger" role="button" tabindex="0" aria-haspopup="dialog" :aria-expanded="filterOpen" @click="filterOpen = true" @keydown.enter.prevent="filterOpen = true" @keydown.space.prevent="filterOpen = true">
            <view class="commission-filter-trigger__surface nx-frosted-button"><text>{{ selectedFilterLabel }}</text><NxIcon name="chevron-down" :size="16" /></view>
          </view>
        </view>

        <view v-if="filter !== 'all'" class="commission-filter-summary"><text>{{ t.commissions.kind[filter] }}</text><text class="commission-filter-summary__value">{{ visibility.mask(formatAmount(byKind[filter]?.usdt)) }}&nbsp;USDT · {{ visibility.mask(formatAmount(byKind[filter]?.nex)) }}&nbsp;UVT</text></view>

        <EmptyState v-if="filtered.length === 0 && !hasMoreEvents" :kind="filter === 'all' ? 'empty-list' : 'no-filter-results'" :title="filter === 'all' ? t.empty.commissionsTitle : t.empty.filterTitle" :desc="filter === 'all' ? t.empty.commissionsDesc : t.empty.filterDesc" />
        <view v-if="filtered.length > 0" class="commission-days">
          <view v-for="day in eventDays" :key="day.key" class="commission-day">
            <text class="commission-day__label">{{ day.label }}</text>
            <view class="commission-day__card">
            <view
              v-for="(e, i) in day.events"
              :key="e.id"
              class="flex items-center reward-income-event"
              :style="eventRowStyle(i === day.events.length - 1)"
            >
              <NxIconTile :tone="KIND[e.kind].tone" size="s"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="(p, pi) in KIND[e.kind].paths" :key="pi" :d="p" /></svg></NxIconTile>
              <view class="flex-1 min-w-0">
                <view class="commission-event-title">
                  <text class="commission-event-title__name">{{ eventTitle(e) }}</text>
                  <NxTag v-if="e.layer" :tone="e.layer === 1 ? 'brand' : 'neutral'">{{ e.layer === 1 ? t.commissions.directBadge : t.commissions.extendedBadge }}</NxTag>
                </view>
                <template v-if="e.kind === 'vrank_salary'">
                  <text v-if="e.salaryMonth && e.salaryRank" class="block" :style="eventMetaStyle">{{ salarySubtitle(e.salaryMonth, e.salaryRank) }}</text>
                </template>
                <text v-else class="block" :style="eventMetaStyle">{{ eventMeta(e) }}</text>
                <view v-for="code in eventCodes(e)" :key="code.label" class="commission-code"><text class="commission-code__label">{{ code.label }}</text><NxCodeValue class="commission-code__value" :value="code.value" :label="code.label" /></view>
              </view>
              <view class="text-right" style="max-width: 48%; overflow-wrap: break-word">
                <text v-if="e.amountUSDT > 0" class="block nx-num-amount" :style="commissionAmountStyle(e, 'usdt')">{{ commissionAmountLabel(e) }}<text class="commission-unit">{{ '\u00A0' }}USDT</text></text>
                <text v-if="e.amountNEX > 0" class="block nx-num-amount" :style="commissionAmountStyle(e, 'uvt')">{{ commissionNexLabel(e) }}<text :class="{ 'commission-uvt-unit': !(e.amountUSDT > 0) }">{{ '\u00A0' }}UVT</text></text>
                <text v-if="e.status === 'cooling'" class="block commission-status" :style="{ color: 'var(--v5-warning-ink)' }">{{ t.myRank.cooling }}</text>
                <text v-else-if="e.status === 'unlocked'" class="block commission-status" :style="{ color: 'var(--v5-success-ink)' }">{{ t.myRank.credited }}</text>
                <text v-else-if="e.status === 'withdrawn'" class="block commission-status" :style="{ color: 'var(--v5-ink-3)' }">{{ t.commissions.withdrawnTag }}</text>
                <text v-else-if="e.status === 'frozen'" class="block commission-status" :style="{ color: 'var(--v5-warning-ink)' }">{{ t.commissions.frozenTag }}</text>
                <text v-else-if="e.status === 'reversed'" class="block commission-status" :style="{ color: 'var(--v5-danger)' }">{{ t.commissions.reversedTag }}</text>
                <text v-else-if="e.status === 'rejected'" class="block commission-status" :style="{ color: 'var(--v5-danger)' }">{{ t.commissions.rejectedTag }}</text>
                <text v-else-if="e.status === 'waiting_calculation'" class="block commission-status" style="color: var(--v5-warning-ink)">{{ t.directReferral.waitingCalculation }}</text>
                <text v-else-if="e.status === 'recovery_pending'" class="block commission-status" style="color: var(--v5-warning-ink)">{{ t.directReferral.recoveryPending }}</text>
                <text v-if="e.status === 'recovery_pending' && e.recoveryPendingUSDT !== undefined && e.recoveryPendingNEX !== undefined" class="block commission-status" style="color: var(--v5-warning-ink)">{{ fmt(t.directReferral.pendingAmounts, { usdt: visibility.mask(formatAmount(e.recoveryPendingUSDT)), nex: visibility.mask(formatAmount(e.recoveryPendingNEX)) }) }}</text>
              </view>
            </view>
            </view>
          </view>
        </view>
            <view
              v-if="hasMoreEvents"
              class="reward-cta reward-cta--wide"
              role="button"
              :tabindex="commission.eventsStatus !== 'ready' || commission.eventsLoadMoreStatus === 'loading' ? -1 : 0"
              :aria-disabled="commission.eventsStatus !== 'ready' || commission.eventsLoadMoreStatus === 'loading'"
              :aria-busy="commission.eventsLoadMoreStatus === 'loading'"
              @click="loadMoreEvents"
              @keydown="activateLoadMore"
            >
              <text>{{ t.unilevel.loadMore }}</text>
            </view>
        </template>
      </view>
    </view>
    <NxSheet :open="filterOpen" :title="filterCopy.title" @close="filterOpen = false">
      <view class="commission-filter-options">
        <view v-for="option in filterOptions" :key="option.value" class="commission-filter-option" :class="{ 'commission-filter-option--selected nx-frosted-button': filter === option.value }" role="button" tabindex="0" :aria-pressed="filter === option.value" :aria-label="option.fullLabel" @click="selectFilter(option.value)" @keydown.enter.prevent="selectFilter(option.value)" @keydown.space.prevent="selectFilter(option.value)">
          <text>{{ option.label }}</text><text class="commission-filter-option__count">{{ visibility.mask(option.count ?? '—') }}</text>
        </view>
      </view>
    </NxSheet>
    </RewardPageSurface>
  </AppChassis>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { formatAmount, formatGroupedAmount } from "@/lib/amount-display";
import { teamRedesignCopy } from "@/i18n/team-redesign";
import { navTo } from "@/lib/route";
import NxButton from "@/components/ui/nx-button.vue";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { ref, computed, watch, onMounted, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { toast } from "@/store/ui";
import AppChassis from "@/components/app-chassis.vue";
import RewardHero from "@/components/team/reward-compact-hero.vue";
import RewardPageSurface from "@/components/team/reward-page-surface.vue";
import EmptyState from "@/components/empty-state.vue";
import { useNow } from "@/composables/use-now";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxSheet from "@/components/ui/nx-sheet.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import { commissionFilterCopy } from '@/i18n/commission-filter-copy';
import { useApp } from '@/store/app';
import { useAuth } from '@/store/auth';
import { useLocaleStore } from '@/store/locale';
import { useDataVisibility } from '@/store/data-visibility';
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { formatTrialDate } from "@/lib/trial-date";
import { salaryDates } from "@/lib/rank-salary-view";
import { useCommission, type CommissionEvent, type CommissionKind } from "@/store/commission";
import { apiRuntimeConfig, remoteApiEnabled } from "@/api/runtime";
import { uiLocale } from "@/i18n";

const t = useT();
const commission = useCommission();
const app = useApp();
const auth = useAuth();
const locale = useLocaleStore();
const designCopy = computed(() => teamRedesignCopy(locale.code));
const visibility = useDataVisibility();
const displayEnvironment = [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
let environmentInvalidated = false;
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => { environmentInvalidated = true; }, { flush: 'sync' });
const displayEnvironmentCurrent = () => !environmentInvalidated && displayEnvironment[0] === apiRuntimeConfig.environment && displayEnvironment[1] === apiRuntimeConfig.baseUrl;
const ledgerPresentation = ref<NonNullable<typeof commission.eventsEvidence> | null>(null);
let rejectedledgerSource: NonNullable<typeof commission.eventsEvidence> | null = null;
watch(() => [commission.eventsStatus, commission.eventsEvidence] as const, ([status, value]) => {
  if (!value) ledgerPresentation.value = null;
  else if ((status === 'ready' || commission.eventsTransientFailure) && auth.isAuthenticated
    && displayEnvironmentCurrent() && value !== rejectedledgerSource) ledgerPresentation.value = value;
}, { immediate: true, flush: 'sync' });
let pageVisible = false;
const ledgerOwner = () => [app.accountKey, app.accountBindingEpoch, auth.isAuthenticated, locale.code, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
watch(ledgerOwner, () => {
  rejectedledgerSource = commission.eventsEvidence; ledgerPresentation.value = null;
}, { flush: 'sync' });
watch(ledgerOwner, () => {
  if (pageVisible && auth.isAuthenticated && displayEnvironmentCurrent()) void commission.ensureCanonicalEvents();
});
const ledger = computed(() => ledgerPresentation.value);
// The store keeps the confirmed ledger through a temporary failure until a fresh read succeeds.
// The page result's 重新加载 keeps the result with a busy state while it reads, and is grey with the reason inside the
// ledger read's cooldown (03 §3.4, R5).
const ledgerReloading = ref(false);
const ledgerClock = useNow();
const ledgerCooling = computed(() => { void ledgerClock.value; return Date.now() < commission.eventsRetryNotBefore(); });
function reloadLedger() {
  ledgerReloading.value = true;
  void Promise.resolve(commission.recoverDeniedEvents()).finally(() => { ledgerReloading.value = false; });
}
useAutoRecovery({
  failed: () => remoteApiEnabled && commission.eventsStatus === "error" && !commission.eventsDenial,
  denied: () => remoteApiEnabled && !!commission.eventsDenial,
  retry: () => commission.refreshCanonicalEvents(),
  retryOnPullOrReconnect: () => commission.recoverDeniedEvents(),
  retryNotBefore: commission.eventsRetryNotBefore,
});
const ledgerRetained = computed(() => remoteApiEnabled && ledger.value !== null && commission.eventsReadFailed && commission.eventsTransientFailure);

type Filter = "all" | CommissionKind;
const filter = ref<Filter>("all");
const filterOpen = ref(false);
const filterCopy = computed(() => commissionFilterCopy(locale.code));
const selectedFilterLabel = computed(() => filter.value === 'all' ? filterCopy.value.all : kindFilterLabel(filter.value));
function selectFilter(value: Filter) { filter.value = value; filterOpen.value = false; }
function kindFilterLabel(kind: CommissionKind) {
  return kind === 'vrank_salary' ? t.value.commissions.kind.vrank_salary : filterCopy.value.kinds[kind];
}

const KIND_ORDER: CommissionKind[] = ["direct_purchase", "direct_device_earning", "unilevel", "binary", "peer", "cultivation", "leadership", "genesis", "promotion", "vrank_salary", "other"];

// Record icons are the shared NxIconTile (01 §1.3), one tone per business, the same as on the team reward pages:
// purchases sky and device earnings device (unilevel.vue), team balance device (team.vue, binary.vue); pools and rank rewards
// amber (01 §1.1.2), the friend rank-up reward coral: no bright-green tile (01 §1.3) and no UVT purple off UVT marks.
interface KindSpec {
  tone: "device" | "amber" | "coral" | "sky" | "muted";
  paths: string[];
}
const GENERIC_REWARD_ICON: KindSpec = { tone: "muted", paths: ["M4 4h16v16H4z", "M8 12h8"] };
const KIND: Record<CommissionKind, KindSpec> = {
  direct_purchase: { tone: "sky", paths: ["M3 3h2l3 12h11l2-8H6", "M9 20h.01M18 20h.01"] },
  direct_device_earning: { tone: "device", paths: ["M4 3h16v14H4z", "M8 21h8M12 17v4"] },
  unilevel: { tone: "sky", paths: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"] },
  binary: { tone: "device", paths: ["M13 2 4.5 13.5H11l-1 8.5L19.5 10H13z"] },
  peer: { tone: "coral", paths: ["m11 17 2 2a1 1 0 1 0 3-3", "m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4", "M21 3v9h-9"] },
  cultivation: { tone: "coral", paths: ["M7 20h10", "M10 20c5.5-2.5.8-6.4 3-10", "M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z", "M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"] },
  leadership: { tone: "amber", paths: ["m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zM5 20h14"] },
  promotion: { tone: "amber", paths: ["M12 3v18M5 10l7-7 7 7"] },
  // Monthly reward (DESIGN 第 9 节 glyph-salary): amber, the reward hue (01 §1.1.2).
  vrank_salary: { tone: "amber", paths: ["M6.5 5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z", "M3.5 10h17M8 3v4M16 3v4", "M12 13a2 2 0 1 0 0 4 2 2 0 1 0 0-4z"] },
  other: GENERIC_REWARD_ICON,
  genesis: { tone: "amber", paths: ["M6 3h12l4 6-10 13L2 9z", "M11 3 8 9l4 13 4-13-3-6", "M2 9h20"] },
};

onMounted(() => {
  commission.unlockMatured();
});
onShow(() => { pageVisible = true; if (remoteApiEnabled) void commission.refreshCanonicalEvents(); });
onHide(() => { pageVisible = false; });

const events = computed(() => remoteApiEnabled ? ledger.value?.events ?? [] : commission.events);
const byKind = computed(() => remoteApiEnabled ? ledger.value?.aggregate.byKind ?? commission.byKind() : commission.byKind());
// The month amount with a small grey currency sign and cents, like the team page hero.
const monthAmount = computed(() => {
  const text = assetTotal(monthTotals.value.usdt, 'usdt'), dot = text.lastIndexOf('.');
  return text.startsWith('$') && dot > 0 ? { currency: '$', integer: text.slice(1, dot), fraction: text.slice(dot + 1) } : { currency: '', integer: text, fraction: '' };
});
// "Today" or the weekday beside each local date; weekday names avoid Intl so they survive without it.
// The newer languages use CLDR 48 short weekday names.
const DAY_LABEL_TODAY = { zh: "今天", en: "Today", vi: "Hôm nay", id: "Hari ini", ms: "Hari ini", fil: "Ngayon", ru: "Сегодня", kk: "Бүгін", uz: "Bugun" };
const DAY_LABEL_WEEKDAYS = {
  zh: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  vi: ["CN", "T2", "T3", "T4", "T5", "T6", "T7"],
  id: ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"],
  ms: ["Ahd", "Isn", "Sel", "Rab", "Kha", "Jum", "Sab"],
  fil: ["Lin", "Lun", "Mar", "Miy", "Huw", "Biy", "Sab"],
  ru: ["вс", "пн", "вт", "ср", "чт", "пт", "сб"],
  kk: ["жс", "дс", "сс", "ср", "бс", "жм", "сб"],
  uz: ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"],
};
function dayLabel(ts: number): string {
  const date = formatTrialDate(ts, dateLocale()), at = new Date(ts);
  if (typeof ts !== "number" || !Number.isFinite(ts) || !Number.isFinite(at.getTime())) return date;
  const now = new Date();
  if (at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate())
    return `${DAY_LABEL_TODAY[uiLocale(locale.code)]} · ${date}`;
  return `${date} · ${DAY_LABEL_WEEKDAYS[uiLocale(locale.code)][at.getDay()]}`;
}
// Records group under their local date; the formatter falls back safely without Intl.
const eventDays = computed(() => {
  const days: { key: string; label: string; events: CommissionEvent[] }[] = [];
  for (const e of filtered.value) {
    const label = dayLabel(e.ts);
    const day = days.find(item => item.key === label);
    if (day) day.events.push(e); else days.push({ key: label, label, events: [e] });
  }
  return days;
});
// Settled vs pending share of the lifetime amounts, drawn as one bar.
const settlementSplit = computed(() => {
  if (visibility.hidden || (remoteApiEnabled && !ledger.value)) return null;
  const unlocked = Math.max(0, commission.unlockedUSDT()), cooling = Math.max(0, commission.coolingUSDT());
  return unlocked + cooling > 0 ? { unlocked, cooling } : null;
});
const filtered = computed(() =>
  filter.value === "all" ? events.value : events.value.filter((e) => e.kind === filter.value),
);
const hasMoreEvents = computed(() => remoteApiEnabled && ledger.value !== null && ledger.value.events.length < ledger.value.totalRows);
// Read canonical totals directly so a missing asset remains unknown instead of
// inheriting a store helper's zero fallback. Never total the current page.
const monthTotals = computed(() => remoteApiEnabled
  ? { usdt: ledger.value?.aggregate.monthUSDT, nex: ledger.value?.aggregate.monthNEX }
  : { usdt: commission.monthUSDT(), nex: commission.monthNEX() });
const lifetimeTotals = computed(() => remoteApiEnabled
  ? { usdt: ledger.value?.aggregate.totalUSDT, nex: ledger.value?.aggregate.totalNEX }
  : { usdt: commission.totalUSDTLifetime(), nex: commission.totalNEXLifetime() });
function assetNumber(key: 'unlockedUSDT' | 'unlockedNEX' | 'coolingUSDT', mock: number): string {
  const value = remoteApiEnabled ? ledger.value?.aggregate[key] : mock;
  return visibility.mask(typeof value === 'number' && Number.isFinite(value) ? formatAmount(value) : '—');
}
function assetTotal(value: number | null | undefined, asset: 'usdt' | 'uvt'): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return asset === 'uvt' ? `${visibility.mask('—')} UVT` : `${visibility.mask('—')} USD`;
  return asset === 'usdt' ? `$${visibility.mask(formatAmount(value))}` : `${visibility.mask(formatAmount(value))} UVT`;
}
async function loadMoreEvents() {
  if (commission.eventsStatus !== 'ready' || !hasMoreEvents.value || commission.eventsLoadMoreStatus === 'loading') return;
  await commission.loadMoreCanonicalEvents();
  if (commission.eventsLoadMoreStatus === "error") toast.error(t.value.network.projectionErrorDesc);
}

const coolingOverviewText = computed(() => {
  if (remoteApiEnabled) {
    const next = ledger.value?.aggregate.nextUnlockAt;
    return next == null ? "—" : fmt(designCopy.value.earliestCredit, { n: Math.max(0, Math.ceil((next - Date.now()) / 86400000)) });
  }
  const next = events.value
    .filter((event) => event.status === "cooling" && Number.isFinite(event.unlockAt))
    .sort((a, b) => a.unlockAt - b.unlockAt)[0];
  if (!next) return remoteApiEnabled ? "—" : t.value.commissions.unlocksIn30d;
  const days = Math.max(0, Math.ceil((next.unlockAt - Date.now()) / 86400000));
  return fmt(designCopy.value.earliestCredit, { n: days });
});

const noKindText = computed(() =>
  fmt(t.value.commissions.noKindEvents, { kind: t.value.commissions.kind[filter.value as CommissionKind] }),
);

// The monthly reward has no source user. Every other row leads with the person.
function eventTitle(e: CommissionEvent): string {
  return e.kind === "vrank_salary" ? t.value.commissions.kind.vrank_salary : e.sourceUserName;
}
function salarySubtitle(month: string, rank: string): string {
  const dates = salaryDates(locale.code);
  return visibility.mask(dates.sentence(fmt(t.value.myRank.monthRank, { m: dates.month(month), r: rank })));
}
function eventMeta(e: CommissionEvent): string {
  const kindLabel = t.value.commissions.kind[e.kind];
  const order = !e.sourceRef && e.orderAmountUSD ? ` · ${t.value.commissions.orderPrefix}${visibility.mask(formatGroupedAmount(e.orderAmountUSD))}` : "";
  return `${kindLabel}${order}`;
}
// Receipt, order and device numbers are long codes: each gets its own label | code line (NxCodeValue) instead of breaking inside the meta sentence.
function eventCodes(e: CommissionEvent): { label: string; value: string }[] {
  const codes: { label: string; value: string }[] = [];
  if (e.sourceRef) codes.push({ label: e.kind === "direct_purchase" ? t.value.directReferral.order : t.value.directReferral.receipt, value: e.sourceRef });
  if (e.sourceDeviceId) codes.push({ label: `${t.value.directReferral.device}:`, value: e.sourceDeviceId });
  return codes;
}

// DESIGN 11.2-12: team reward rows write the currency as USDT, not $.
function commissionAmountLabel(e: CommissionEvent): string {
  // The unit is rendered after the label in the 12/16 auxiliary-figure role (01 §1.2: units of figures under 30px).
  const amount = visibility.mask(formatGroupedAmount(e.amountUSDT, "full"));
  if (e.status === "reversed") return `−${amount}`;
  if (e.status === "frozen" || e.status === "rejected" || e.status === "recovery_pending") return amount;
  return `+${amount}`;
}

function commissionNexLabel(e: CommissionEvent): string {
  // The unit is rendered after the label, so a UVT main figure can colour it (01 §1.1.1 rule 4).
  const amount = visibility.mask(formatGroupedAmount(e.amountNEX, "full"));
  if (e.status === "reversed") return `−${amount}`;
  if (e.status === "frozen" || e.status === "rejected" || e.status === "recovery_pending") return amount;
  return `+${amount}`;
}

function commissionAmountStyle(e: CommissionEvent, asset: "usdt" | "uvt"): CSSProperties {
  const color = e.status === "rejected"
    ? "var(--v5-danger)"
    : e.status === "frozen"
      ? "var(--v5-ink-2)"
      : e.status === "reversed"
        ? "var(--v5-ink-4)"
        : "var(--v5-ink)";
  // A row whose only amount is UVT shows it as the row's main figure, the same as a USDT amount (01 §1.2, 10.1).
  const main = asset === "usdt" || !(e.amountUSDT > 0);
  // Credited and pending money reads in the brand colour; settled-out or held rows stay neutral.
  // A UVT figure stays in its status colour: plain UVT numbers keep the main ink (01 §1.1.1 rule 4).
  const live = asset === "usdt" && color === "var(--v5-ink)" && ["unlocked", "cooling", "waiting_calculation"].includes(e.status);
  const uvt = e.status === "frozen" ? "var(--v5-brand-2-ink)" : "var(--v5-ink-3)";
  // Montserrat amounts (01 §1.2): USDT in the in-card main-figure role, the UVT line in the auxiliary-figure role (10.1).
  const role = main ? "card-figure" : "meta";
  return { fontSize: `var(--ui-type-${role})`, lineHeight: `var(--ui-type-${role}-lh)`, fontWeight: `var(--ui-type-${role}-weight)` as CSSProperties["fontWeight"], color: live ? "var(--v5-brand)" : main ? color : uvt };
}

function go(url: string) {
  navTo(url);
}

// Reward summary cards double as filter controls: name them with the kind label
// + current amount/count so a screen reader hears what the tile selects.
function kindCardLabel(k: CommissionKind): string {
  const bucket = byKind.value[k];
  return `${t.value.commissions.kind[k]} · ${visibility.mask(formatAmount(bucket?.usdt))} · ${visibility.mask(bucket?.count ?? '—')} ${t.value.commissions.events}`;
}

function activateLoadMore(event: KeyboardEvent) {
  if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  loadMoreEvents();
}
// Transparent hairline group — border-top opens the group, rows separate with hairlines.
function eventRowStyle(isLast: boolean): CSSProperties {
  return {
    minHeight: "68px",
    padding: "12px 0",
    gap: "12px",
    borderBottom: isLast ? "none" : "1px solid var(--v5-border)",
  };
}
const eventMetaStyle: CSSProperties = { fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)", color: "var(--v5-ink-3)", marginTop: "2px" };


const filterBuckets = computed(() => remoteApiEnabled ? ledger.value?.aggregate.byKind : byKind.value);
const filterOptions = computed(() => [
  { value: "all" as Filter, label: filterCopy.value.all, fullLabel: t.value.commissions.all, count: remoteApiEnabled ? ledger.value?.totalRows : commission.events.length },
  ...KIND_ORDER.filter(value => {
    const count = filterBuckets.value?.[value]?.count;
    if (count !== undefined) return count > 0;
    // Keep the existing availability rules until a scoped ledger supplies counts.
    return !["vrank_salary", "peer", "leadership", "cultivation"].includes(value);
  }).map(value => ({ value, label: kindFilterLabel(value), fullLabel: t.value.commissions.kind[value], count: filterBuckets.value?.[value]?.count })),
]);
const filterOptionsConfirmed = computed(() => !remoteApiEnabled || (
  ledger.value !== null && commission.eventsStatus === "ready" && commission.eventsLoadMoreStatus === "idle" && !hasMoreEvents.value
));
watch([filter, filterOptions, filterOptionsConfirmed], ([selected, options, confirmed]) => {
  if (confirmed && selected !== "all" && !options.some(option => option.value === selected)) selectFilter("all");
});
</script>

<style scoped>
/* Retained-ledger line: note role, auxiliary ink, 8px under the hero (03 §3.4, 10.1). */
.commission-retained { display: flex; align-items: flex-start; gap: 8px; margin-top: calc(-1 * var(--v5-space-1)); padding: 0 var(--v5-space-1); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.commission-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.commission-overview.reward-hero--panel { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-soft); position: relative; box-sizing: border-box; border: 0; padding: 20px; border-radius: 28px; }
.commission-overview :deep(.reward-hero__art) { display: none; }
.commission-overview__rules { position: absolute; right: 12px; top: 10px; display: flex; align-items: center; justify-content: center; gap: 4px; box-sizing: border-box; min-width: 44px; min-height: 44px; padding: 0 10px; color: var(--v5-ink-2); font: 600 12px/16px var(--font-v5); isolation: isolate; }
.commission-overview__rules::before { content: ""; position: absolute; inset: 8px 0; z-index: -1; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.reward-income-uvt { margin-top: 2px; font: 500 14px/18px var(--font-metric); color: var(--v5-brand); font-variant-numeric: tabular-nums; }
.commission-overview .reward-amount { font: 600 44px/48px var(--font-amount); letter-spacing: -.03em; }
.reward-amount__currency { margin-right: 2px; font-size: 18px; color: var(--v5-ink-3); }
.reward-amount__fraction { color: var(--v5-ink-3); }
.reward-income-summary > view > text:first-child::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; vertical-align: middle; background: var(--v5-brand); }
.reward-income-summary > view + view > text:first-child::before { background: var(--v5-warning); }
.reward-income-summary > view + view > text:last-child { color: var(--v5-warning-ink); }
.reward-income-summary > view:first-child > text:last-child { font-family: var(--font-metric); }
.reward-income-lifetime__amounts > text + text::before { content: "· "; }
/* Data-visual entrance (DS-29): the split reveals left to right once its data arrives. Its segments are
   flex shares, so the bar is uncovered rather than grown from width 0. */
.commission-split { display: flex; gap: 3px; height: 8px; margin-top: 14px; animation: commission-split-grow 1400ms cubic-bezier(0.16, 1, 0.3, 1) both; }
@keyframes commission-split-grow { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@media (prefers-reduced-motion: reduce) { .commission-split { animation: none; } }
.commission-split > view { min-width: 4px; border-radius: 999px; background: var(--v5-brand); }
.commission-split > view + view { background: var(--v5-warning); }
.reward-income-summary { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 12px; margin-top: 14px; }
.reward-income-summary__amount { margin: 2px 0; font: 600 17px/22px var(--font-metric); font-variant-numeric: tabular-nums; }
.reward-income-lifetime { display: flex; justify-content: space-between; gap: var(--ui-space-inline); margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--v5-border); font-size: 12px; color: var(--v5-ink-3); }
.reward-income-lifetime__amounts { display: flex; gap: 6px; text-align: right; font-family: var(--font-metric); color: var(--v5-ink-2); font-variant-numeric: tabular-nums; }
.commission-days { display: flex; flex-direction: column; gap: var(--v5-space-4); }
/* First-load placeholder (03 §3.4): the loaded hero, filter row and one day card at their own sizes, with still
   neutral bars in place of the figures. No shimmer: idle and unknown states stay still (07, design-rules). */
.commission-loading { display: flex; flex-direction: column; gap: 12px; }
.commission-loading__hero { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-soft); position: relative; display: flex; flex-direction: column; align-items: flex-start; box-sizing: border-box; padding: 20px; border-radius: 28px; }
/* Flex columns, so the bars' margins add up instead of collapsing. */
.commission-loading__summary > view, .commission-loading__lines { display: flex; flex-direction: column; }
.commission-loading__bar { height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
/* Each bar sits on the line of the figure it stands for, so the hero keeps the loaded height (label 20, amount 58,
   UVT 18, split 8, summary 19 + 26 + 19, lifetime 31). */
.commission-loading__bar--label { width: 72px; height: 12px; margin: 4px 0; }
.commission-loading__bar--amount { width: 156px; height: 36px; margin: 19px 0 11px; border-radius: 12px; }
.commission-loading__bar--uvt { width: 96px; height: 12px; margin: 4px 0 3px; }
.commission-loading__bar--split { align-self: stretch; height: 8px; margin-top: 14px; }
.commission-loading__bar--caption { width: 64px; margin: 3px 0; }
.commission-loading__summary .commission-loading__bar--caption { margin: 5px 0 4px; }
.commission-loading__bar--value { width: 96px; height: 16px; margin: 5px 0; }
.commission-loading__lifetime .commission-loading__bar { margin: 4px 0; }
.commission-loading__bar--total { width: 120px; }
.commission-loading__bar--day { width: 48px; margin: 3px 4px; }
.commission-loading__bar--name { width: 96px; height: 12px; margin: 4px 0; }
.commission-loading__bar--meta { width: 140px; margin: 3px 0; }
.commission-loading__bar--row-amount { width: 64px; height: 12px; }
.commission-loading__rules { position: absolute; right: 12px; top: 18px; width: 84px; height: 28px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.commission-loading__summary { align-self: stretch; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 14px; }
.commission-loading__lifetime { align-self: stretch; display: flex; justify-content: space-between; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--v5-border); }
.commission-loading__filter { display: flex; align-items: center; justify-content: space-between; min-height: 44px; }
.commission-loading__pill { width: 88px; height: 32px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.commission-loading__day { display: flex; flex-direction: column; gap: var(--v5-space-2); }
.commission-loading__row { display: flex; align-items: center; gap: 12px; min-height: 68px; box-sizing: border-box; padding: 12px 0; }
.commission-loading__row + .commission-loading__row { border-top: 1px solid var(--v5-border); }
.commission-loading__icon { flex: none; width: 36px; height: 36px; border-radius: 12px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.commission-loading__lines { flex: 1; min-width: 0; }
.commission-code { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4px; margin-top: 2px; font-size: 12px; line-height: 16px; color: var(--v5-ink-3); }
.commission-code__label { flex: 0 1 auto; min-width: 0; overflow-wrap: break-word; }
.commission-code__value { min-width: 11ch; font-size: 12px; line-height: 16px; color: var(--v5-ink-3); }
.commission-day { display: flex; flex-direction: column; gap: var(--v5-space-2); }
.commission-day__label { padding: 0 4px; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.commission-day__card { padding: 0 var(--ui-space-inset); border-radius: 24px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
/* Record title: list-title role; the name wraps in full (03 §3.6.1) and the 好友／团队 NxTag follows it, onto the next line when it has no room. */
/* UVT unit on a UVT main figure: UVT ink (01 §1.1.1 rule 4). */
/* Units of figures under 30px use the auxiliary-figure role 12/16 (01 §1.2 amount composition). */
.commission-uvt-unit { color: var(--v5-nex-ink); font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); font-weight: 500; }
.commission-unit { color: var(--v5-ink-3); font-family: var(--font-v5); font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); font-weight: 500; }
/* Row status under the amount: 12/16 status text in the 03 §3.8 colour (10 §10.1 辅助数值). */
.commission-status { margin-top: 2px; font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.commission-event-title { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-width: 0; }
.commission-event-title__name { min-width: 0; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.reward-income-event { align-items: center; }
/* Field name muted, amount in the main ink (01 §1.1.1 pairing 1). */
.commission-filter-summary { display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;color:var(--v5-ink-3);font:400 12px/16px var(--font-v5); }
.commission-filter-summary__value { color:var(--v5-ink);font-variant-numeric:tabular-nums; }
.commission-filter-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--v5-ink-3); font-size: var(--ui-type-list-subtitle); }
/* Neutral glass S (03 §3.1): 32px visible capsule inside a 44px hit row, compact button role. */
.commission-filter-trigger { display: flex; align-items: center; min-height: 44px; max-width: 70%; cursor: pointer; }
.commission-filter-trigger__surface { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; min-height: 32px; box-sizing: border-box; padding: 6px 12px; border-radius: 999px; font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); }
.commission-filter-trigger__surface svg { flex: none; }
.commission-filter-trigger:active .commission-filter-trigger__surface { transform: scale(.98); }
/* Two options per row; an option whose label does not fit half the width (ru «Сотрудничество») takes a full row instead of breaking mid-word. */
.commission-filter-options { display: flex; flex-wrap: wrap; gap: 8px; }
/* Fills the free half beside an odd last option, so regular options stay half width while a long one grows to the full row. */
.commission-filter-options::after { content: ""; flex: 1 0 calc(50% - 4px); height: 0; margin-top: -8px; }
/* Option chips (design-rules): unselected flat ink 6% without rim or blur; selected is brand liquid glass,
   the shared frosted material with the brand 14% fill and brand text, as the Earn device chips. */
.commission-filter-option { flex: 1 0 calc(50% - 4px); min-width: -webkit-fit-content; min-width: fit-content; max-width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; min-height: 44px; box-sizing: border-box; border-radius: 999px; color: var(--v5-ink-2); font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); overflow-wrap: break-word; cursor: pointer; }
.commission-filter-option:not(.commission-filter-option--selected) { background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.commission-filter-option:active { transform: scale(.98); }
.commission-filter-option--selected { --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent); --ui-button-ink: var(--v5-brand); --ui-button-solid: color-mix(in srgb, var(--v5-brand) 12%, var(--v5-surface)); color: var(--v5-brand); }
.commission-filter-option__count { flex: none; font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); font-variant-numeric: tabular-nums; }
.commission-filter-trigger:focus-visible, .commission-filter-option:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
/* Keyboard focus must be visible on the self-drawn tiles/pills — they are
   focusable now (role+tabindex), and without this the focus ring is the
   browser default outline clipped by the scroll-view on the pill row. */
.nx-commissions-focusable:focus-visible,
.nx-commissions-pill:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
  border-radius: 12px;
}
</style>
