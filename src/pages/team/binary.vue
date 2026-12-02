<template>
  <AppChassis active="team">
    <RewardPageSurface>
      <view class="pb-6 nx-viz-motion" style="color: var(--v5-ink)">
        <SubPageHeader back="/pages/team/team" :title="t.headerTitles.teamBinary" :subtitle="t.headerSubtitles.teamBinary" />
        <view class="binary-content">
          <view ref="comparisonRef">
          <EmptyState v-if="remoteApiEnabled && (pageState.primary === 'error' || (binaryReloading && !snapshot))" kind="recoverable-error"
            title-id="binary-result" :title="commission.binaryDenial ? (geoPolicyUserMessage(commission.binaryDenial, t.geoPolicyShort) || t.rewards.readDeniedShort) : t.network.projectionErrorTitle" :cta-label="t.ui.reload"
            :cta-busy="binaryReloading" :cta-disabled="binaryCooling && !binaryReloading"
            :cta-note="binaryCooling && !binaryReloading && !commission.binaryDenial ? t.ui.refreshFailed : undefined"
            page @cta="retryCanonicalData(true)">
            <NxButton v-if="commission.binaryDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
          </EmptyState>
          <view v-else-if="remoteApiEnabled && pageState.primary === 'loading' && !snapshot" class="binary-loading"
            role="status" aria-live="polite" aria-busy="true" />
            <view v-if="pageState.primary === 'ready' || (pageState.primary === 'loading' && snapshot !== null)" class="binary-comparison-section">
            <!-- Both groups' volumes, the estimate and the recent rewards come from one kept snapshot while a refresh fails:
                 one warning line above them, no button (03 §3.4, R2/R3). -->
            <view v-if="recentStale" class="binary-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
            <view class="binary-hero nx-tint">
              <view class="binary-hero-heading">
                <text class="binary-label">{{ binaryCopy.contributions }}</text>
                <view class="binary-rule-link nx-card-link" role="link" tabindex="0" :aria-label="t.binary.howItWorksEntry"
                  @click="go('/pages/team/binary-how')" @keydown.enter.prevent="go('/pages/team/binary-how')" @keydown.space.prevent="go('/pages/team/binary-how')"><text class="nx-after-chevron">{{ binaryCopy.rules }}</text></view>
              </view>
              <view class="binary-comparison" :class="{ 'binary-comparison--wide': volumeSizes.includes('binary-points--longest') }">
                <view v-for="(wing, index) in wings" :key="wing.key" class="binary-contribution">
                  <view class="binary-group-heading"><NxTag v-if="!visibility.hidden && leftMonthVol !== rightMonthVol" :tone="wing.isWeak ? 'sky' : 'neutral'">{{ wing.isWeak ? t.binary.weakBadge : t.binary.strongBadge }}</NxTag></view>
                  <view class="binary-contribution-track" aria-hidden="true"><view v-if="contributionWidths && !visibility.hidden" class="binary-contribution-fill" :class="{ 'binary-contribution-fill--other': index === 1 }" :style="{ height: (comparisonInView === false ? 0 : contributionWidths[index]) + '%', transition: comparisonInView === false ? 'none' : VIZ_GROW_HEIGHT_TRANSITION, transitionDelay: comparisonInView === false ? '0ms' : vizStagger(index, 120) }" /></view>
                  <text class="binary-group-name">{{ wing.name }}</text>
                  <text class="binary-points tabular-nums" :class="[volumeSizes[index], { 'binary-points--probe': volumesStacked }]">{{ visibility.mask(formatFinanceAmount(wing.monthVol)) }}<text v-if="!visibility.hidden" class="binary-unit">&nbsp;USDT</text></text>
                  <text v-if="wing.count !== null" class="binary-note">{{ wingMembersText(wing.count) }}</text>
                </view>
                <view class="binary-rate"><text class="binary-rate__value nx-num-metric">×{{ rateLabel }}%</text><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H11l-1 8.5L19.5 10H13z" /></svg><text class="binary-note">{{ t.binary.weakBadge }}</text></view>
              </view>
              <view v-if="volumesStacked" class="binary-volume-rows">
                <view v-for="wing in wings" :key="wing.key" class="binary-volume-row"><text class="binary-volume-name">{{ wing.name }}</text><text class="binary-volume-amount tabular-nums">{{ formatFinanceAmount(wing.monthVol) }}<text class="binary-unit">&nbsp;USDT</text></text></view>
              </view>
              <view class="binary-estimate"><text class="binary-label">{{ estimateText }}</text><text v-if="settlementNotDue" class="binary-estimate-status">{{ t.binary.settlesOnPayoutDay }}</text><text v-else class="reward-amount nx-num-amount" :class="estimateSize">{{ estimateAmountParts[0] }}<text v-if="estimateAmountParts[1]" class="binary-decimals">.{{ estimateAmountParts[1] }}</text><text v-if="!visibility.hidden" class="binary-unit">&nbsp;USDT</text></text></view>
            </view>
              <view class="reward-binary-basis">
                <text class="binary-note">{{ formulaText }}</text>
                <text class="binary-note">{{ gapHintText }}</text>
              </view>
            </view>
          </view>

          <template v-if="pageState.primary === 'ready' || (pageState.primary === 'loading' && snapshot !== null)">
            <view v-if="blocked" class="binary-notice" :style="blockedStyle">
              <svg v-if="settlementNotDue" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
              <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4m0 4h.01"/></svg>
              <view class="binary-notice-copy">
                <text class="binary-notice-title">{{ blockedTitleText }}</text>
                <text class="binary-note">{{ blockedDetailText }}</text>
                <view v-if="showGrowthRecoveryCta" class="binary-invite-link nx-card-link" role="link" tabindex="0"
                  @click="go('/pages/team/team')" @keydown.enter.prevent="go('/pages/team/team')" @keydown.space.prevent="go('/pages/team/team')"><text class="nx-after-arrow">{{ t.binary.inviteCta }}</text></view>
              </view>
            </view>

            <view v-if="wings.some(wing => wing.top) || !memberDetailsReadable" class="binary-leaders">
              <text class="binary-section-title">{{ binaryCopy.leadingMembers }}</text>
              <view class="reward-wings">
                <view v-for="wing in wings" :key="wing.key" class="reward-wing" :style="wingStyle(wing.isWeak)">
                  <view v-if="wing.top" class="reward-wing-member" :style="topMemberStyle">
                      <view class="reward-wing-member__facts">
                        <VBadge v-if="!visibility.hidden" class="reward-wing-member__rank" :v="wing.top.vRank" size="lg" :show-title="false" />
                        <text v-else class="reward-wing-member__rank">{{ visibility.mask('') }}</text>
                        <view class="reward-wing-member__body">
                        <text class="binary-label">{{ wing.name }}{{ binaryCopy.leads }}</text>
                        <text class="reward-wing-member__name">{{ visibility.mask(wing.top.name) }}</text>
                        <text class="reward-wing-member__points nx-num-metric">{{ visibility.mask(formatComputePoints(wing.top.monthComputePoints, locale.code)) }}</text>
                        </view>
                      </view>
                  </view>
                  <template v-else><text class="binary-label">{{ wing.name }}</text><text class="binary-note">—</text></template>
                </view>
              </view>
            </view>

            <view v-if="recentBinaries.length > 0" class="binary-recent" :style="recentBlockStyle">
              <text class="binary-section-title" :style="recentCapStyle">{{ t.binary.recentMatches }}</text>
              <view class="binary-recent-card" :style="recentGroupStyle">
                <view v-if="!visibility.hidden" class="binary-recent-unit" aria-hidden="true"><text>USDT</text></view>
                <view v-for="(e, i) in recentBinaries" :key="e.id" class="binary-recent-row" :style="recentRowStyle(i === recentBinaries.length - 1)">
                  <NxIconTile tone="device" size="s"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H11l-1 8.5L19.5 10H13z" /></svg></NxIconTile>
                  <view class="binary-recent-source"><text class="binary-record-name">{{ t.commissions.kind.binary }}</text><text class="binary-note">{{ formatTrialDate(e.ts, dateLocale()) }}</text></view>
                  <view class="reward-match-amount"><text class="binary-record-value nx-num-metric" :style="{ color: binaryAmountColor(e.status) }">{{ visibility.mask(binaryAmountLabel(e)) }}<text v-if="!visibility.hidden" class="nx-sr-only"> USDT</text></text><text v-if="'amountNEX' in e" class="binary-record-uvt">{{ visibility.mask(formatFinanceAmount(e.amountNEX)) }} UVT</text><text v-if="binaryStatusLabel(e.status)" class="binary-record-status" :style="{ color: binaryStatusColor(e.status) }">{{ binaryStatusLabel(e.status) }}</text></view>
                </view>
              </view>
            </view>
          </template>
        </view>
      </view>
    </RewardPageSurface>
  </AppChassis>
</template>
<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useScrollGrowProgress, VIZ_GROW_HEIGHT_TRANSITION, vizStagger } from "@/composables/use-scroll-grow-progress";
import { useDataVisibility } from "@/store/data-visibility";
import { formatFinanceAmount } from "@/lib/finance-amount-display";
import { formatGroupedAmount } from "@/lib/amount-display";
import { formatComputePoints } from "@/i18n/compute-points";
import { useLocaleStore } from "@/store/locale";
import { computed, getCurrentInstance, inject, nextTick, onMounted, ref, watch, type CSSProperties } from "vue";
import { CHASSIS_QUERY_SCOPE } from "@/composables/use-loops-in-view";
import AppChassis from "@/components/app-chassis.vue";
import RewardPageSurface from "@/components/team/reward-page-surface.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import EmptyState from "@/components/empty-state.vue";
import { useNow } from "@/composables/use-now";
import VBadge from "@/components/team/v-badge.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { formatTrialDate } from "@/lib/trial-date";
import { useNetwork, type NetworkMember } from "@/store/network";
import { useCommission } from "@/store/commission";
import { useProductPhase } from "@/composables/use-product-phase";
import { BINARY_SETTLE_PERIOD, SETTLE_PERIOD_DAYS } from "@/lib/binary-settlement";
import { apiRuntimeConfig, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { navTo } from "@/lib/route";
import NxButton from "@/components/ui/nx-button.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { binaryPageState } from "@/lib/binary-page-state";
import { binaryBlockedGuidance } from "@/lib/binary-blocked-guidance";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { createScopedReadCoalescer } from "@/lib/binary-read-coalescer";
import { captureRuntimeRevision } from "@/api/order-api";
import { useAuth } from "@/store/auth";
import { useApp } from "@/store/app";
import { uiLocale } from "@/i18n";

const t = useT();
const visibility = useDataVisibility();
const network = useNetwork();
const commission = useCommission();
const phase = useProductPhase();
const auth = useAuth();
const app = useApp();
const locale = useLocaleStore();
const { elRef: comparisonRef, inView: comparisonInView } = useScrollGrowProgress();
const canonicalReadCoalescer = createScopedReadCoalescer();
const binaryCopy = computed(() => ({
  zh: { rules: '玩法说明', contributions: '本月两组订单额', leadingMembers: '各组领先成员', leads: '领先' },
  en: { rules: 'How it works', contributions: 'This month’s group volume', leadingMembers: 'Top members by group', leads: ' lead' },
  vi: { rules: 'Cách nhận thưởng', contributions: 'Doanh số hai nhóm tháng này', leadingMembers: 'Thành viên dẫn đầu mỗi nhóm', leads: ' dẫn đầu' },
  id: { rules: 'Cara kerja', contributions: 'Volume grup bulan ini', leadingMembers: 'Anggota teratas per grup', leads: ' #1' },
  ms: { rules: 'Cara ia berfungsi', contributions: 'Nilai pesanan bulan ini', leadingMembers: 'Ahli teratas ikut kumpulan', leads: ' #1' },
  fil: { rules: 'Paano ito gumagana', contributions: 'Benta ngayong buwan', leadingMembers: 'Nangungunang miyembro bawat grupo', leads: ' #1' },
  ru: { rules: 'Как это работает', contributions: 'Заказы групп за месяц', leadingMembers: 'Лидеры групп', leads: ': топ' },
  kk: { rules: 'Түсіндірме', contributions: 'Айлық тапсырыс сомасы', leadingMembers: 'Топтағы үздік мүшелер', leads: ' үздігі' },
  uz: { rules: 'Qanday ishlaydi', contributions: 'Oylik guruh hajmi', leadingMembers: 'Guruhlar boʻyicha yetakchilar', leads: ' lideri' },
})[uiLocale(locale.code)]);

const displayEnvironment = [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
let environmentInvalidated = false;
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => { environmentInvalidated = true; }, { flush: 'sync' });
const displayEnvironmentCurrent = () => !environmentInvalidated && displayEnvironment[0] === apiRuntimeConfig.environment && displayEnvironment[1] === apiRuntimeConfig.baseUrl;
const snapshotPresentation = ref<NonNullable<typeof commission.binarySnapshot> | null>(null);
let rejectedsnapshotSource: NonNullable<typeof commission.binarySnapshot> | null = null;
watch(() => [commission.binaryStatus, commission.binarySnapshot, commission.binaryTransientFailure] as const, ([status, value, transient]) => {
  // Read the settled store state so a successful retry can replace the retained snapshot.
  // A temporary read failure keeps the confirmed snapshot on screen while recovery reads again (03 §3.4).
  const retained = status === 'error' && transient && value !== null;
  if (!value || (status === 'error' && !retained)) { snapshotPresentation.value = null; rejectedsnapshotSource = value; }
  else if ((status === 'ready' || retained) && auth.isAuthenticated && displayEnvironmentCurrent() && value !== rejectedsnapshotSource) snapshotPresentation.value = value;
}, { immediate: true });
watch(() => [app.accountKey, app.accountBindingEpoch, auth.isAuthenticated, locale.code, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => {
  rejectedsnapshotSource = commission.binarySnapshot; snapshotPresentation.value = null;
  if (auth.isAuthenticated && displayEnvironmentCurrent()) void retryCanonicalData();
}, { flush: 'sync' });
const snapshot = computed(() => commission.binaryStatus === 'error' && !commission.binaryTransientFailure ? null : snapshotPresentation.value);
const remoteSessionReady = computed(() => binarySessionReady({
  remote: remoteApiEnabled,
  authenticated: auth.isAuthenticated,
  accountId: auth.accountId,
  appAccountKey: app.accountKey,
  sessionUserId: sessionVault.read()?.user.userId ?? null,
}));
const pageState = computed(() => binaryPageState({
  remote: remoteApiEnabled,
  // A retained snapshot shows as content; only a page with nothing to show gets the single reload.
  binaryStatus: commission.binaryStatus === 'error' && snapshot.value !== null ? 'ready' : commission.binaryStatus,
  networkStatus: network.remoteStatus,
}));
// Member details read once stay through a temporary failure and its retries (03 §3.4); a rejected read or an account or
// environment change clears the network snapshot, so nothing from before comes back.
const memberDetailsReadable = computed(() => pageState.value.memberDetails === 'ready'
  || (network.hasRemoteSnapshot && (pageState.value.memberDetails === 'loading' || network.remoteTransientFailure)));
const remoteTrackA = computed(() => snapshot.value?.trackA ?? 0);
const remoteTrackB = computed(() => snapshot.value?.trackB ?? 0);
const settlePeriod = computed(() => remoteApiEnabled ? snapshot.value?.settlePeriod ?? "monthly" : BINARY_SETTLE_PERIOD);
const settleDays = computed(() => SETTLE_PERIOD_DAYS[settlePeriod.value]);
const MIN_THRESHOLD = computed(() => remoteApiEnabled ? snapshot.value?.threshold ?? 0 : 1000);
const MATCH_RATE = computed(() => remoteApiEnabled ? snapshot.value?.matchRate ?? 0 : 0.1);
const rateLabel = computed(() => (MATCH_RATE.value * 100).toLocaleString(dateLocale(), { maximumFractionDigits: 8 }));
const DAILY_CAP = computed(() => remoteApiEnabled ? snapshot.value?.dailyCap ?? 0 : phase.value.binaryDailyCapUSD);
const sides = computed(() => network.byBinary());
const leftMonthVol = computed(() => remoteApiEnabled ? remoteTrackA.value : network.leftVolumeMonth());
const rightMonthVol = computed(() => remoteApiEnabled ? remoteTrackB.value : network.rightVolumeMonth());
// Visual scale uses the same raw group volume; it does not calculate rewards.
const contributionWidths = computed(() => {
  const maximum = Math.max(leftMonthVol.value, rightMonthVol.value);
  return maximum > 0 ? [leftMonthVol.value / maximum * 100, rightMonthVol.value / maximum * 100] : [0, 0];
});
const weakSide = computed(() => (leftMonthVol.value <= rightMonthVol.value ? "left" : "right"));
const weakVol = computed(() => Math.min(leftMonthVol.value, rightMonthVol.value));
const strongVol = computed(() => Math.max(leftMonthVol.value, rightMonthVol.value));
// 非远端演示估算按周期业绩和配置比例计算，封顶 = 日封顶 × 周期天数。
// 正式远端直接读取服务端估算；公式比例来自同一快照，不在页面重算奖金。
const periodMatch = computed(() => {
  if (remoteApiEnabled) return snapshot.value?.estimatedAmountUsdt ?? 0;
  const factor = settleDays.value / 30;
  return Math.min(weakVol.value * factor * MATCH_RATE.value, DAILY_CAP.value * settleDays.value);
});
// A non-zero estimate under 0.01 reads "<0.01", never 0.00; a true zero stays 0.00.
const estimateAmountParts = computed(() => visibility.mask(periodMatch.value > 0 && periodMatch.value < 0.01 ? "<0.01" : formatFinanceAmount(periodMatch.value)).split('.'));
// Long estimates step down so the full amount and its unit stay on one line (01 §1.2); a masked value keeps the base size (03 §3.10).
const estimateSize = computed(() => {
  if (visibility.hidden) return "";
  const length = estimateAmountParts.value.join(".").length;
  return length >= 12 ? "reward-amount--longest" : length >= 10 ? "reward-amount--long" : "";
});
// Both groups qualified, payout day not reached: the server gives no estimate, so the amount slot shows a status line.
const settlementNotDue = computed(() => remoteApiEnabled && snapshot.value?.blockedReason === "F3_SETTLEMENT_NOT_DUE");
const blocked = computed(() => remoteApiEnabled
  ? Boolean(snapshot.value?.blockedReason)
  : leftMonthVol.value < MIN_THRESHOLD.value || rightMonthVol.value < MIN_THRESHOLD.value);

const recentBinaries = computed(() =>
  remoteApiEnabled
    ? (snapshot.value?.recentMatches ?? []).map((match) => ({
      id: match.id, sourceUserName: match.id, amountUSDT: match.amountUsdt, ts: match.createdAt, status: match.status,
    }))
    : commission.events.filter((e) => e.kind === "binary").slice(0, 5),
);
// Recorded rewards are fund amounts: a snapshot kept through a temporary failure says so in one line, without a button (03 §3.4).
const recentStale = computed(() => commission.binaryTransientFailure && snapshot.value !== null);
const spilloverCount = computed(() => remoteApiEnabled ? snapshot.value?.autoPlacedMembers ?? 0 : network.members.filter((m) => m.isSpillover).length);

// Older backends omit the snapshot totals. A network group reaching layer 7 may have deeper members.
function fallbackGroupCount(members: NetworkMember[]): number | null {
  return memberDetailsReadable.value && !members.some((member) => member.layer >= 7) ? members.length : null;
}

function topOf(members: NetworkMember[]): NetworkMember | undefined {
  return [...members].sort((a, b) => (b.monthComputePoints ?? -1) - (a.monthComputePoints ?? -1))[0];
}

function groupCount(total: number | undefined, members: NetworkMember[]): number | "—" | null {
  if (total === 0 && memberDetailsReadable.value && members.length > 0) return "—";
  return total ?? fallbackGroupCount(members);
}

interface Wing {
  key: string;
  name: string;
  count: number | "—" | null;
  monthVol: number;
  isWeak: boolean;
  color: string;
  top: NetworkMember | undefined;
}
const wings = computed<Wing[]>(() => [
  {
    key: "left",
    name: t.value.binary.leftWing,
    count: groupCount(snapshot.value?.trackATotalMembers, sides.value.left),
    monthVol: leftMonthVol.value,
    isWeak: leftMonthVol.value !== rightMonthVol.value && weakSide.value === "left",
    color: "var(--v5-ink)",
    top: memberDetailsReadable.value ? topOf(sides.value.left) : undefined,
  },
  {
    key: "right",
    name: t.value.binary.rightWing,
    count: groupCount(snapshot.value?.trackBTotalMembers, sides.value.right),
    monthVol: rightMonthVol.value,
    isWeak: leftMonthVol.value !== rightMonthVol.value && weakSide.value === "right",
    color: "var(--v5-ink)",
    top: memberDetailsReadable.value ? topOf(sides.value.right) : undefined,
  },
]);

// Long volumes step down so the full number stays on one line with its unit (01 §1.2). Masked values keep one size,
// so the dots do not reveal the amount range (03 §3.10).
const volumeSizes = computed(() => wings.value.map((wing) => {
  if (visibility.hidden) return "";
  const length = formatFinanceAmount(wing.monthVol).length;
  return length >= 12 ? "binary-points--longest" : length >= 10 ? "binary-points--long" : "";
}));
// An amount and its unit wider than its column, at its smallest step, moves both amounts to full-width rows under the bars
// (10 §10.2). Measured on screen, so the real font and width decide, not a digit count. The column amount stays as an
// invisible probe so the check also runs once the rows show. Hidden stats never switch: the layout must not reveal the
// amount range (03 §3.10).
const volumeQueryScope = inject(CHASSIS_QUERY_SCOPE, null) ?? getCurrentInstance()?.proxy ?? null;
const volumesWide = ref(false);
const volumesStacked = computed(() => !visibility.hidden && volumesWide.value);
function measureVolumes() {
  const query = volumeQueryScope ? uni.createSelectorQuery().in(volumeQueryScope) : uni.createSelectorQuery();
  query.selectAll(".binary-contribution").boundingClientRect();
  query.selectAll(".binary-points").boundingClientRect();
  query.exec((res: UniApp.NodeInfo[][]) => {
    const [columns, amounts] = res;
    volumesWide.value = amounts.some((amount, index) => (amount.width ?? 0) > (columns[index]?.width ?? Infinity) + 0.5);
  });
}
watch(() => [pageState.value.primary, leftMonthVol.value, rightMonthVol.value, visibility.hidden] as const, () => { void nextTick(measureVolumes); }, { immediate: true });

// 结算周期文案 + 数字据后台同源配置派生(默认每月),消除「页面暗示日结」与「每月结算」矛盾,
// 并让 hero 预计金额随结算周期联动(数字 periodMatch + 标签 {period} + 节奏 {freq} 三者一致)。
const periodFreqLabel = computed(() => t.value.binary.settlePeriodLabel[settlePeriod.value]);
const estimateText = computed(() =>
  fmt(t.value.binary.estimate, { period: t.value.binary.periodEstimateLabel[settlePeriod.value] }),
);
const gapHintText = computed(() => fmt(t.value.binary.gapHint, { freq: periodFreqLabel.value }));
const formulaText = computed(() =>
  fmt(t.value.binary.formula, {
    rate: (MATCH_RATE.value * 100).toLocaleString(dateLocale(), { maximumFractionDigits: 8 }),
    cap: formatFinanceAmount(DAILY_CAP.value),
    freq: periodFreqLabel.value,
  }),
);
const blockedGuidance = computed(() => binaryBlockedGuidance({
  remote: remoteApiEnabled,
  blocked: blocked.value,
  reason: snapshot.value?.blockedReason,
}));
const blockedTitleText = computed(() => t.value.binary[blockedGuidance.value.titleKey]);
const showGrowthRecoveryCta = computed(() => blockedGuidance.value.showInviteOptions);
// Below threshold the description names the threshold (a public rule, shown under hidden stats too); the entry below is the next step.
const blockedDetailText = computed(() => showGrowthRecoveryCta.value
  ? fmt(t.value.binary.thresholdNotMetDetail, { amount: `${formatGroupedAmount(MIN_THRESHOLD.value, 6)}\u00A0USDT` })
  : t.value.binary.blockReasons[snapshot.value?.blockedReason as keyof typeof t.value.binary.blockReasons]
    ?? t.value.binary.blockReasons.UNKNOWN,
);
const spilloverTitleText = computed(() =>
  fmt(t.value.binary.spilloverTitle, { n: spilloverCount.value }),
);
function wingMembersText(n: number | "—"): string {
  // An unknown group total reads as the bare missing mark (06 缺失指标), never "— 位成员"; hidden stats keep one masked line for both groups.
  if (n === "—" && !visibility.hidden) return "—";
  return fmt(t.value.binary.monthVolMembers, { n: visibility.mask(n) });
}

function go(url: string) {
  navTo(url);
}

function binaryAmountLabel(event: { amountUSDT: number; status?: string }): string {
  // Recorded rewards keep the ledger's precision without trailing zeros, like the commission list.
  const amount = formatGroupedAmount(event.amountUSDT, "full");
  if (event.status === "reversed") return `−${amount}`;
  if (event.status === "frozen" || event.status === "rejected") return amount;
  return `+${amount}`;
}

function binaryStatusLabel(status?: string): string {
  if (status === "cooling") return t.value.commissions.cooling;
  if (status === "unlocked") return t.value.commissions.readyTag;
  if (status === "withdrawn") return t.value.commissions.withdrawnTag;
  if (status === "frozen") return t.value.commissions.frozenTag;
  if (status === "reversed") return t.value.commissions.reversedTag;
  if (status === "rejected") return t.value.commissions.rejectedTag;
  return "";
}

// Status line under the amount: the shared status mapping (03 §3.8), as on the reward details list.
function binaryStatusColor(status?: string): string {
  if (status === "unlocked") return "var(--v5-success-ink)";
  if (status === "cooling" || status === "frozen") return "var(--v5-warning-ink)";
  if (status === "reversed" || status === "rejected") return "var(--v5-danger)";
  return "var(--v5-ink-3)";
}

function binaryAmountColor(status?: string): string {
  if (status === "rejected") return "var(--v5-danger)";
  if (status === "frozen") return "var(--v5-ink-2)";
  if (status === "reversed") return "var(--v5-ink-4)";
  return "var(--v5-brand)";
}

// 重新加载: busy while it reads, grey with the reason inside the binary read's cooldown (03 §3.4, R5).
const binaryReloading = ref(false);
const binaryClock = useNow();
const binaryCooling = computed(() => { void binaryClock.value; return Date.now() < commission.binaryRetryNotBefore(); });
function retryCanonicalData(allowDenied = false): void {
  if (!remoteSessionReady.value) return;
  binaryReloading.value = true;
  const scope = {
    accountKey: app.accountKey,
    accountBindingEpoch: app.accountBindingEpoch,
    runtime: captureRuntimeRevision(),
  };
  void canonicalReadCoalescer.run(scope, () => Promise.all([
    allowDenied ? commission.recoverDeniedBinary() : commission.refreshCanonicalBinary(),
    allowDenied ? network.recoverDeniedRead() : network.refreshCanonicalNetwork(),
  ]).then(() => undefined)).finally(() => { binaryReloading.value = false; });
}


watch(remoteSessionReady, (ready, wasReady) => {
  if (ready && !wasReady) retryCanonicalData();
}, { immediate: true, flush: "post" });

onMounted(() => {
  // The projection owns rule/settlement aggregates; the network projection
  // owns the actual A/B members shown inside each wing.
  if (remoteApiEnabled) retryCanonicalData();
});

async function refreshVisibleBinary() {
  if (!remoteSessionReady.value || !displayEnvironmentCurrent()) return;
  // AppChassis already retries failed sections through their recovery registrations.
  await Promise.all([
    commission.binaryStatus === "error" ? undefined : commission.refreshCanonicalBinary(),
    network.remoteStatus === "error" ? undefined : network.refreshCanonicalNetwork(),
  ]);
}

let releaseActiveRefresh = () => {};
onShow(() => {
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(refreshVisibleBinary, "pages/team/binary");
  if (remoteApiEnabled) retryCanonicalData();
});
onHide(() => releaseActiveRefresh());
onUnload(() => releaseActiveRefresh());

const blockedStyle: CSSProperties = { padding: "16px 0", gap: "10px" };
function wingStyle(_isWeak: boolean): CSSProperties { return { padding: "14px 0" }; }
const topMemberStyle: CSSProperties = {};
const memberReadErrorStyle: CSSProperties = { gap: "12px" };
const recentBlockStyle: CSSProperties = {};
const recentCapStyle: CSSProperties = { marginBottom: "12px" };
const recentGroupStyle: CSSProperties = {};
function recentRowStyle(isLast: boolean): CSSProperties {
  return { padding: "14px 0", gap: "12px", borderBottom: isLast ? "none" : "1px solid var(--v5-border)" };
}
useAutoRecovery({
  failed: () => remoteSessionReady.value && commission.binaryStatus === "error" && !commission.binaryDenial,
  denied: () => remoteSessionReady.value && !!commission.binaryDenial,
  retry: () => remoteSessionReady.value ? commission.refreshCanonicalBinary() : Promise.resolve(),
  retryOnPullOrReconnect: () => remoteSessionReady.value ? commission.recoverDeniedBinary() : Promise.resolve(),
  retryNotBefore: commission.binaryRetryNotBefore,
});
useAutoRecovery({
  failed: () => remoteSessionReady.value && network.remoteStatus === "error" && !network.readDenial,
  denied: () => remoteSessionReady.value && !!network.readDenial,
  retry: () => remoteSessionReady.value ? network.refreshCanonicalNetwork() : Promise.resolve(false),
  retryOnPullOrReconnect: () => remoteSessionReady.value ? network.recoverDeniedRead() : Promise.resolve(false),
  retryNotBefore: network.retryNotBefore,
});
</script>

<style scoped>
.binary-content { display: flex; flex-direction: column; gap: 28px; padding: var(--v5-space-3) var(--v5-space-5) var(--v5-space-6); }
.binary-loading { height: 156px; border-radius: 20px; background: var(--v5-surface-2); }
.binary-hero { --nx-tint: var(--ui-device-ink); padding: var(--v5-space-2) var(--v5-space-4) var(--v5-space-4); border-radius: 28px; }
.binary-hero-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--v5-space-4); }
.binary-label { display: block; font-size: var(--ui-type-list-subtitle); line-height: var(--ui-type-list-subtitle-lh); color: var(--v5-ink-3); }
.binary-hero-heading > .binary-label { flex: 1; min-width: 0; }
.binary-rule-link { display: flex; align-items: center; justify-content: flex-end; min-width: 44px; min-height: 44px; flex: 0 0 auto; }
.binary-estimate { display: flex; align-items: center; justify-content: space-between; gap: var(--v5-space-3); margin-top: var(--v5-space-4); padding: 14px var(--v5-space-4); border-radius: 18px; background: color-mix(in srgb, var(--ui-device-ink) 10%, var(--v5-surface-2)); }
/* Beside a long estimate the label wraps without leaving one word alone on its last line (BUG-748 #12). */
.binary-estimate .binary-label { flex: 1; min-width: 0; color: var(--v5-ink-3); text-wrap: balance; }
.binary-hero .reward-amount { margin: 0; max-width: 68%; font-size: 30px; line-height: 38px; font-weight: 500; letter-spacing: -.03em; overflow-wrap: break-word; }
/* From 100,000.00 the page-title role, from 1,000,000.00 the overview-title role, so the unit never wraps under the number. */
.binary-hero .reward-amount.reward-amount--long { font-size: var(--ui-type-page-title); }
.binary-hero .reward-amount.reward-amount--longest { font-size: var(--ui-type-hero-title); }
.binary-estimate-status { flex: 0 1 auto; max-width: 60%; text-align: right; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.binary-unit { font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); letter-spacing: 0; color: var(--v5-ink-3); }
.binary-decimals { color: var(--v5-ink-3); }
.binary-section-title { display: block; font-size: var(--ui-type-section); line-height: var(--ui-type-section-lh); font-weight: 600; color: var(--v5-ink); }
.binary-note { display: block; color: var(--v5-ink-3); font-size: var(--ui-type-description); line-height: var(--ui-type-description-lh); overflow-wrap: break-word; }
.binary-notice { display: flex; align-items: flex-start; border-bottom: 1px solid var(--v5-border); margin-top: -12px; }
.binary-notice > svg, .binary-notice > .nx-native-svg { flex: 0 0 18px; color: var(--v5-warning); margin-top: 2px; }
.binary-notice-copy { min-width: 0; flex: 1; }
.binary-notice-title { display: block; font-weight: 500; font-size: var(--ui-type-list-title); line-height: var(--ui-type-list-title-lh); margin-bottom: 6px; }
.binary-invite-link { margin-top: var(--v5-space-2); color: var(--v5-brand); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
.binary-comparison { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 56px; margin-top: 6px; padding: 0 var(--v5-space-3); }
.binary-contribution { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; text-align: center; }
.binary-group-heading { display: flex; align-items: center; justify-content: center; min-height: 24px; }
/* Group name is the field name, the volume its value (01 §1.1.1): list-subtitle role in auxiliary ink over a list-title-sized figure. */
.binary-group-name { color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.binary-points { display: block; color: var(--v5-ink); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-metric); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* Long volumes step down so the full number stays on one line with its unit (01 §1.2): from 100,000.00 the inline-figure
   role, from 1,000,000.00 the meta role, and the columns drop their side padding to give the number the room. */
.binary-points--long { font-size: var(--ui-type-inline-figure); }
.binary-points--longest { font-size: var(--ui-type-meta); }
.binary-comparison--wide { padding-inline: 0; }
.binary-points--probe { position: absolute; left: 0; top: 0; visibility: hidden; pointer-events: none; }
/* Amounts too wide for the columns: one full-width row per group, name | amount (01 §1.1.1), amount and unit on one line. */
.binary-volume-rows { display: flex; flex-direction: column; gap: var(--v5-space-2); margin-top: var(--v5-space-3); }
.binary-volume-row { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; column-gap: var(--v5-space-3); }
.binary-volume-name { color: var(--v5-ink-3); font: 400 var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.binary-volume-amount { margin-left: auto; white-space: nowrap; color: var(--v5-ink); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-metric); font-variant-numeric: tabular-nums; }
.binary-contribution-track { position: relative; width: 64px; height: 150px; margin: var(--v5-space-1) 0; border-radius: 18px; background: var(--v5-surface-3); box-shadow: inset 0 0 0 1px var(--v5-border); overflow: hidden; }
.binary-contribution-fill { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 18px; background: linear-gradient(180deg, var(--v5-brand), color-mix(in srgb, var(--v5-brand) 25%, transparent)); }
.binary-contribution-fill--other { background: linear-gradient(180deg, var(--ui-device-ink), color-mix(in srgb, var(--ui-device-ink) 25%, transparent)); }
/* The rate is an inline figure in main ink (01 §1.1.1 rule 4, 10.1); the bolt keeps the page's device hue. */
.binary-rate { position: absolute; left: 50%; top: 132px; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; width: 72px; color: var(--ui-device-ink); text-align: center; overflow-wrap: break-word; }
.binary-rate__value { color: var(--v5-ink); font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); }
.binary-rate .binary-note { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); }
.reward-binary-basis { display: flex; flex-direction: column; gap: var(--v5-space-1); margin-top: var(--v5-space-3); padding-inline: var(--v5-space-1); }
.binary-member-recovery { display: flex; align-items: center; justify-content: space-between; }
.binary-member-recovery > .binary-note { flex: 1; }
.binary-member-recovery > .binary-text-action { flex: none; font: 500 13px/18px var(--font-v5); }
.reward-wings { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: var(--v5-space-3); margin-top: var(--v5-space-3); }
.reward-wing { min-width: 0; padding: var(--v5-space-4) !important; border-radius: 24px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
.reward-wing-member__body { min-width: 0; }
.reward-wing-member__body > .binary-label { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); }
.reward-wing-member__name { display: block; font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.reward-wing-member__facts { display: flex; align-items: center; gap: var(--ui-space-row-y); min-width: 0; }
.reward-wing-member__rank { flex: none; }
.reward-wing-member__rank :deep(.nx-vbadge__level) { display: none; }
.reward-wing-member__points { display: block; max-width: 100%; overflow-wrap: break-word; color: var(--v5-ink-3); font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); }
/* Stale-data line: warning colour with an icon, auxiliary description role; 4px under the title, 12px above the list. */
.binary-retained { display: flex; align-items: flex-start; gap: 8px; margin-bottom: var(--ui-space-inline); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.binary-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.binary-recent-card { padding: 0 var(--v5-space-4); border-radius: 24px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
.binary-recent-unit { display: flex; justify-content: flex-end; padding-top: var(--v5-space-3); font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); letter-spacing: .04em; color: var(--v5-ink-3); }
.binary-recent-row { display: flex; align-items: center; min-height: 64px; }
.binary-recent-row .binary-note { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); }
.binary-recent-source { min-width: 0; flex: 1; }
.binary-record-name { display: block; font-size: var(--ui-type-list-title); line-height: var(--ui-type-list-title-lh); font-weight: 500; overflow-wrap: break-word; margin-bottom: var(--v5-space-1); }
.binary-record-value { font-size: var(--ui-type-list-title); line-height: var(--ui-type-list-title-lh); font-weight: 500; overflow-wrap: break-word; }
.binary-record-uvt { color: var(--v5-ink-3); font: 500 12px/16px var(--font-metric); overflow-wrap: break-word; }
/* Row status under the amount: 12/16 status text, right-aligned, coloured by the status mapping (03 §3.8). */
.binary-record-status { font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }
.reward-match-amount { display: flex; flex-direction: column; align-items: flex-end; text-align: right; gap: var(--v5-space-1); max-width: 48%; }
[role="button"]:focus-visible, [role="link"]:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
@media (max-width: 374px) { .binary-content { padding-inline: var(--v5-space-4); gap: var(--v5-space-6); } .binary-hero { padding-inline: 14px; } .binary-comparison { gap: 48px; padding-inline: 0; } .reward-wing { padding: var(--v5-space-3) !important; } .binary-hero .reward-amount { font-size: 26px; } }
</style>
