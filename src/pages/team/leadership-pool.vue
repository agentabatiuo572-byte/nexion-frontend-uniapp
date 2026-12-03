<template>
  <AppChassis active="team">
    <RewardPageSurface>
    <view class="pb-6 nx-viz-motion" style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/team/team" :title="t.teamV3.weeklyPool" :action-label="t.pool.howItWorksEntry" :action="openRules" />

      <view class="pool-content">


        <EmptyState v-if="remoteApiEnabled && !remotePool && (remoteState === 'error' || remoteState === 'hold')" kind="recoverable-error" page title-id="pool-result" :title="poolDenial ? (geoPolicyUserMessage(poolDenial, t.geoPolicyShort) || t.rewards.readDeniedShort) : remoteState === 'hold' ? t.pool.settlementHold : t.pool.loadError" :cta-label="remoteState === 'hold' ? t.pool.retry : t.ui.reload" :cta-busy="poolReloading" :cta-disabled="poolCooling && !poolReloading" :cta-note="poolCooling && !poolReloading && remoteState === 'error' && !poolDenial ? t.ui.refreshFailed : undefined" @cta="retryRemotePool">
          <NxButton v-if="poolDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </EmptyState>
        <template v-else>
        <view class="pool-hero nx-tint">
          <view class="pool-share">
            <view ref="shareRingRef" class="pool-ring" :class="{ 'pool-ring--capped': !visibility.hidden && !(remoteApiEnabled && !remotePool) && myShare > 0 }" :style="{ '--nx-viz-ring': shareRingInView === false || visibility.hidden || (remoteApiEnabled && !remotePool) ? 0 : Math.min(100, Math.max(0, myShare * 100)), transition: shareRingInView === false || visibility.hidden ? 'none' : VIZ_RING_TRANSITION }"><view class="pool-ring__hole"><text class="pool-ring__pct">{{ visibility.mask(shareLabel) }}</text><text class="pool-ring__label">{{ t.pool.myShare }}</text></view></view>
            <view class="pool-share__copy">
              <text class="pool-label">{{ locale.code === "zh" ? "本周预估奖励" : t.pool.projectedDividend }}</text>
              <text class="reward-amount nx-num-amount"><text v-if="!remoteApiEnabled || remotePool" class="pool-dollar">$</text>{{ projectedAmountParts[0] }}<text v-if="projectedAmountParts[1]" class="pool-decimals">.{{ projectedAmountParts[1] }}</text></text>
              <text class="pool-share__note">{{ t.pool.weekPool }} {{ remoteApiEnabled && !remotePool ? '—' : '$' + formatFinanceAmount(currentWeekPoolUSDT) }}</text>
            </view>
          </view>
          <view class="pool-payout"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><text>{{ payoutParts[0] }}</text><text v-if="payoutParts[1]" class="pool-payout__days nx-num-metric">{{ payoutParts[1] }}</text><text>{{ payoutParts[2] }}</text></view>
        </view>
        <!-- A refresh failed after this week's pool was confirmed: the amounts stay with one warning line, no button (03 §3.4, R2/R3). -->
        <view v-if="remoteApiEnabled && remotePool && remoteState === 'error'" class="pool-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>

        <view class="pool-personal" :style="statusStyle">
          <template v-if="remoteApiEnabled && !remotePool">
            <text class="block font-mono-tabular" :style="statusCapStyle('var(--v5-ink-2)')">{{ t.pool.projectedDividend }}</text>
            <text class="block font-display tabular-nums" :style="projectedStyle">{{ visibility.mask('—') }}</text>
          </template>
          <template v-else-if="unlocked">
            <view class="pool-votes-heading"><text>{{ t.pool.yourVotes }}</text><text class="nx-num-metric">{{ visibility.mask(myVotes) }} / {{ visibility.mask(totalVotes) }}</text></view>
            <!-- One dot per vote (mine first), only while the count stays readable. -->
            <view v-if="!visibility.hidden && totalVotes > 0 && totalVotes <= 60" ref="voteDotsRef" class="pool-dots" aria-hidden="true">
              <view v-for="n in totalVotes" :key="n" class="pool-dot nx-viz-light" :class="{ 'pool-dot--mine': n <= myVotes }" :style="{ animation: voteDotsInView === false ? 'none' : undefined, opacity: voteDotsInView === false ? 0 : undefined, animationDelay: `${Math.min((n - 1) * 40, 480)}ms` }" />
            </view>
            <view class="pool-participation">
              <VBadgeIcon v-if="!visibility.hidden" :v="myRank" :size="36" /><text v-else>{{ visibility.mask('') }}</text>
              <view class="pool-participation__copy"><text class="pool-participation__rank">{{ t.rank.currentRank }} {{ visibility.mask('V' + myRank) }}</text><text class="pool-share__note">{{ auditCopy.qualified }}</text></view>
              <text v-if="myVotes > 0 && !visibility.hidden" class="pool-participated">{{ t.pool.participated }}</text>
            </view>
            <text v-if="!visibility.hidden && myVotes === 0" class="block" :style="lockedSubStyle">{{ auditCopy.qualified }} · {{ auditCopy.noVotes }}</text>
          </template>
          <template v-else>
            <text class="block font-mono-tabular" :style="statusCapStyle('var(--v5-ink-3)')">{{ t.pool.locked }}</text>
            <text class="block" :style="lockedHeadStyle">
              <text>{{ requiresUnlockRankParts[0] }}</text>
              <text :style="{ color: 'var(--v5-ink)', fontWeight: 600 }">{{ requiresUnlockRankParts[1] }}</text>
              <text>{{ requiresUnlockRankParts[2] }}</text>
            </text>
            <text class="block" :style="lockedSubStyle">{{ currentlyVText }}</text>
            <view class="pool-action" style="margin-top: 14px" role="button" tabindex="0" @click="go('/pages/team/rank')" @keydown.enter.prevent="go('/pages/team/rank')" @keydown.space.prevent="go('/pages/team/rank')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-on-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17" /><polyline points="16 7 22 7 22 13" /></svg>
              <text>{{ pathCtaText }}</text>
            </view>
          </template>
        </view>

        <view v-if="poolHistory.length > 0" :style="pastGroupStyle">
          <text class="block" :style="pastHeadStyle">{{ t.pool.pastPools }}</text>
          <view
            v-for="(h, i) in poolHistory"
            :key="h.weekId"
            class="pool-history-row"
            :style="historyRowStyle(i === poolHistory.length - 1)"
          >
            <view class="pool-record-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 5 4 5 5-7 5 7 4-5-3 13H6zM7 21h10" /></svg></view>
            <view>
              <text class="block" :style="{ fontSize: 'var(--ui-type-list-title)', color: 'var(--v5-ink)' }">{{ h.weekId }}</text>
              <text v-if="poolTotalText(h)" class="block font-mono-tabular" :style="{ fontSize: '12px', color: 'var(--v5-ink-3)' }">{{ poolTotalText(h) }}</text>
            </view>
            <text class="pool-record-amount nx-num-metric">{{ visibility.mask(historyAmount(h.payoutUSDT)) }}</text>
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
import { useDataVisibility } from "@/store/data-visibility";
import { useScrollGrowProgress, VIZ_RING_TRANSITION } from "@/composables/use-scroll-grow-progress";
import { formatFinanceAmount } from "@/lib/finance-amount-display";
import { navTo } from "@/lib/route";
import { computed, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onShow, onHide } from "@dcloudio/uni-app";
import EmptyState from "@/components/empty-state.vue";
import { useNow } from "@/composables/use-now";
import AppChassis from "@/components/app-chassis.vue";
import RewardPageSurface from "@/components/team/reward-page-surface.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import VBadgeIcon from "@/components/team/v-badge-icon.vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { useLeadershipPool, V_VOTES, type LeadershipPayout } from "@/store/leadership-pool";
import { useVRank, type VRank } from "@/store/v-rank";
import { rankLabel, rankTitle } from "@/lib/v-rank-copy";
import { networkReauditCopy } from "@/i18n/network-reaudit";
import { useLocaleStore } from "@/store/locale";
import { apiRuntimeConfig, remoteApiEnabled, teamInsightsApi } from "@/api/runtime";
import type { TeamLeadershipPoolSnapshot } from "@/api/team-insights-api";
import { isReadAuthorizationDenial, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import NxButton from "@/components/ui/nx-button.vue";
import { leadershipPoolReadFailure } from "@/lib/leadership-pool-state";
import { createPayoutClock } from "@/lib/payout-clock";
import { useAuth } from '@/store/auth';
import { useApp } from "@/store/app";
import { leadershipMainRows } from "@/lib/leadership-pool-main";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { runPassiveTabRead } from "@/lib/passive-tab-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import {
  captureRuntimeRevision,
  isCurrentRuntimeRevision,
  subscribeRuntimeRevision,
} from "@/api/order-api";

const t = useT();
const visibility = useDataVisibility();
const { elRef: shareRingRef, inView: shareRingInView } = useScrollGrowProgress();
const { elRef: voteDotsRef, inView: voteDotsInView } = useScrollGrowProgress();
const app = useApp();
const auth = useAuth();
const readEnvironment = [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
let environmentInvalidated = false;
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => { environmentInvalidated = true; }, { flush: 'sync' });
const environmentCurrent = () => !environmentInvalidated && readEnvironment[0] === apiRuntimeConfig.environment && readEnvironment[1] === apiRuntimeConfig.baseUrl;
const vState = useVRank();
const pool = useLeadershipPool();
const rankPresentation = ref<typeof vState.ladder | null>(null);
let rejectedRankSource: typeof vState.ladder | null = null;
watch(() => [vState.remoteReady, vState.remoteError, vState.ladder] as const, ([ready, error, rows]) => {
  if (error) { rankPresentation.value = null; rejectedRankSource = rows; }
  else if (ready && rows !== rejectedRankSource && auth.isAuthenticated && environmentCurrent()) rankPresentation.value = rows;
}, { immediate: true, flush: 'sync' });
const rankDisplayReady = computed(() => rankPresentation.value !== null);
const poolRules = ref<Pick<TeamLeadershipPoolSnapshot, 'unlockRank' | 'injectRate'> | null>(null);
const remotePool = ref<TeamLeadershipPoolSnapshot | null>(null);
const remoteState = ref<"loading" | "ready" | "error" | "hold">(remoteApiEnabled ? "loading" : "ready");
let poolRetryAt = 0;
let poolReading = false;
let remoteRequest = 0;
let mounted = true;
let pageVisible = false;
const now = ref(Date.now());
const payoutClock = createPayoutClock({
  tick: (value) => { now.value = value; },
  nextPayoutAt: () => remoteApiEnabled ? Date.parse(remotePool.value?.nextPayoutAt ?? "") : NaN,
  refresh: () => {
    // Display expiry only; this existing wall-clock hint never settles or grants anything.
    remotePool.value = null;
    return loadRemotePool();
  },
});

const myRank = computed(() => (remoteApiEnabled ? remotePool.value?.myRank ?? 0 : vState.myRank) as VRank);
const poolUnlockRank = computed(() => (remoteApiEnabled ? remotePool.value?.unlockRank ?? poolRules.value?.unlockRank ?? 3 : 3) as VRank);
// Rank eligibility and this period's allocation are separate facts.
const unlocked = computed(() => myRank.value >= poolUnlockRank.value);
const dist = computed(() => {
  if (!remoteApiEnabled) return pool.globalVDistribution;
  const result = {} as Record<VRank, number>;
  for (let rank = 0; rank <= 12; rank += 1) result[rank as VRank] = 0;
  for (const row of remotePool.value?.distribution ?? []) result[row.vRank as VRank] = row.people;
  return result;
});
const configuredVotes = computed(() => new Map((rankPresentation.value ?? []).map((row) => [row.v, row.leadershipVotes])));
const currentWeekPoolUSDT = computed(() => remoteApiEnabled ? remotePool.value?.currentWeekPoolUSDT ?? 0 : pool.currentWeekPoolUSDT);
const totalVotes = computed(() => remoteApiEnabled ? remotePool.value?.totalVotes ?? 0 : pool.totalVotes());
const myVotes = computed(() => remoteApiEnabled ? remotePool.value?.myVotes ?? 0 : pool.myVotes(vState.myRank));
const myShare = computed(() => remoteApiEnabled ? remotePool.value?.mySharePct ?? 0 : pool.mySharePct(vState.myRank));
const projectedPayout = computed(() => remoteApiEnabled ? remotePool.value?.projectedPayoutUSDT ?? 0 : pool.myProjectedPayout(vState.myRank));
const projectedAmountParts = computed(() => visibility.mask(remoteApiEnabled && !remotePool.value ? '—' : formatFinanceAmount(projectedPayout.value)).split('.'));
const nextPayoutTs = computed(() => remoteApiEnabled ? Date.parse(remotePool.value?.nextPayoutAt ?? "") || Date.now() : pool.nextPayoutTs());
const poolHistory = computed<LeadershipPayout[]>(() => remoteApiEnabled
  ? (remotePool.value?.history ?? []).map((item) => ({ weekId: item.weekId, weekStartTs: 0,
      poolUSDT: 0, myVotes: myVotes.value, totalVotes: totalVotes.value,
      mySharePct: myShare.value, payoutUSDT: item.payoutUSDT }))
  : pool.history);
const daysToPayout = computed(() => Math.max(0, Math.ceil((nextPayoutTs.value - now.value) / 86400000)));

const weeklyDescText = computed(() => {
  if (remoteApiEnabled && !remotePool.value) return "—";
  const n = `${daysToPayout.value}${t.value.pool.daysShort}`;
  return fmt(t.value.pool.weeklyDesc, { n });
});
// The day count stands out in the countdown pill; the sentence around it stays localized.
const payoutParts = computed(() => {
  const days = String(daysToPayout.value), text = weeklyDescText.value, i = text === "—" ? -1 : text.indexOf(days);
  return i < 0 ? [text, "", ""] : [text.slice(0, i), days, text.slice(i + days.length)];
});
const locale = useLocaleStore();
const auditCopy = computed(() => networkReauditCopy(locale.code));
const shareLabel = computed(() => totalVotes.value > 0 && Number.isFinite(myShare.value)
  ? `${(myShare.value * 100).toLocaleString(locale.code, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%` : '—');
const rankReady = computed(() => rankDisplayReady.value);
const poolUnlockRankLabel = computed(() => rankReady.value ? rankLabel(poolUnlockRank.value, locale.code, rankPresentation.value ?? []) : "—");
const requiresUnlockRankParts = computed(() => {
  const sentence = fmt(t.value.pool.requiresUnlockRank, { rank: poolUnlockRankLabel.value });
  const i = sentence.indexOf(poolUnlockRankLabel.value);
  if (i >= 0) return [sentence.slice(0, i), poolUnlockRankLabel.value, sentence.slice(i + poolUnlockRankLabel.value.length)];
  return [sentence, "", ""];
});
const currentlyVText = computed(() => fmt(t.value.pool.currentlyUnlockRank, {
  n: visibility.mask(myRank.value), title: visibility.mask(rankTitle(myRank.value, locale.code, rankPresentation.value ?? [])), rank: poolUnlockRankLabel.value,
}));
const pathCtaText = computed(() => fmt(t.value.pool.seePathUnlockRank, { rank: poolUnlockRankLabel.value }));
const totalPeopleText = computed(() =>
  fmt(t.value.pool.totalPeople, { n: Object.values(dist.value).reduce((a, b) => a + b, 0).toLocaleString() }),
);

const voteRows = computed(() => {
  const ranks = Array.from({ length: 13 - poolUnlockRank.value }, (_, index) =>
    (poolUnlockRank.value + index) as VRank);
  const canonicalRows = remoteApiEnabled
    ? leadershipMainRows(remotePool.value ?? { totalVotes: 0, distribution: [] }, myRank.value, ranks, configuredVotes.value)
    : [];
  const canonicalByRank = new Map(canonicalRows.map((row) => [row.rank, row]));
  return ranks.map((v) => {
    const canonical = canonicalByRank.get(v);
    const count = remoteApiEnabled ? canonical?.people ?? 0 : dist.value[v] ?? 0;
    const votes = remoteApiEnabled ? canonical?.votes ?? null : V_VOTES[v];
    const shareOfPool = remoteApiEnabled
      ? (canonical?.sharePct ?? 0) / 100
      : totalVotes.value > 0 ? (count * V_VOTES[v]) / totalVotes.value : 0;
    return {
      v,
      label: rankLabel(v, locale.code, rankPresentation.value ?? []),
      isMine: remoteApiEnabled ? canonical?.isMine === true : v === vState.myRank,
      peopleVotes: fmt(t.value.pool.peopleVotesEa, { count: count.toLocaleString(), votes: votes ?? "—" }),
      shareOfPool,
      perPerson: formatFinanceAmount((currentWeekPoolUSDT.value * shareOfPool) / Math.max(count, 1)),
    };
  });
});

function poolTotalText(h: LeadershipPayout): string {
  if (remoteApiEnabled && h.poolUSDT <= 0) return "";
  return fmt(t.value.pool.poolTotalShort, { k: formatFinanceAmount(h.poolUSDT / 1000), n: visibility.mask(h.totalVotes.toLocaleString()) });
}

function openRules() {
  go('/pages/team/leadership-pool-how');
}
function go(url: string) {
  navTo(url);
}
function historyAmount(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  return `${value > 0 ? '+' : ''}$${formatFinanceAmount(value)}`;
}
// 重新加载 shows its own busy state and stays grey with the reason until the shared cooldown ends (03 §3.4, R5).
const poolDenial = ref<unknown>();
const poolReloading = ref(false);
const poolClock = useNow();
const poolCooling = computed(() => { void poolClock.value; return Date.now() < poolRetryAt; });
function retryRemotePool() {
  if (remoteState.value === 'loading') return;
  poolReloading.value = true;
  void loadRemotePool(true, false, true).finally(() => { poolReloading.value = false; });
}

async function loadRemotePool(refreshRank = true, passive = false, allowDenied = false) {
  if (!remoteApiEnabled || !mounted || !pageVisible || !auth.isAuthenticated || !environmentCurrent()
    || !protectedReadReady(app.accountKey) || poolReading || (poolDenial.value && !allowDenied) || Date.now() < poolRetryAt) return;
  const request = ++remoteRequest;
  const accountKey = app.accountKey;
  const accountScope = captureAccountScope();
  const runScope = captureRuntimeRevision();
  const readLocale = locale.code;
  if (refreshRank) void vState.refreshCanonicalVRank();
  poolReading = true;
  if (remoteState.value !== "error") remoteState.value = "loading";
  const current = () => mounted && pageVisible && request === remoteRequest && accountKey === app.accountKey
    && isCurrentAccountScope(accountScope) && isCurrentRuntimeRevision(runScope)
    && auth.isAuthenticated && readLocale === locale.code && environmentCurrent();
  try {
    const snapshot = await (passive
      ? runPassiveTabRead("leadership-pool-detail", () => teamInsightsApi.leadershipPool(), runScope)
      : teamInsightsApi.leadershipPool());
    if (!current()) return;
    now.value = Date.now();
    remotePool.value = snapshot;
    poolRules.value = { unlockRank: snapshot.unlockRank, injectRate: snapshot.injectRate };
    poolRetryAt = 0;
    poolDenial.value = undefined;
    remoteState.value = "ready";
  } catch (cause) {
    if (!current()) return;
    if (isReadAuthorizationDenial(cause)) poolDenial.value = cause;
    const failure = leadershipPoolReadFailure(cause);
    if (!failure.retainSnapshot) {
      remotePool.value = null;
      poolRules.value = null;
    }
    poolRetryAt = readRateLimitDeadline(cause);
    remoteState.value = failure.state;
  } finally {
    if (request === remoteRequest) poolReading = false;
  }
}

const poolOwner = () => [app.accountKey, app.accountBindingEpoch, auth.isAuthenticated, locale.code, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
watch(poolOwner, () => {
  if (!remoteApiEnabled) return;
  remoteRequest += 1; remotePool.value = null; poolRules.value = null; poolRetryAt = 0; poolDenial.value = undefined; poolReading = false; remoteState.value = 'loading';
  rejectedRankSource = vState.ladder; rankPresentation.value = null;
}, { flush: 'sync' });
const poolReadRevision = ref(0);
watch(() => [...poolOwner(), poolReadRevision.value], () => { void loadRemotePool(true, true); });
const unsubscribePoolRun = subscribeRuntimeRevision(() => {
  if (!remoteApiEnabled || !mounted) return;
  remoteRequest += 1;
  poolReading = false;
  poolReadRevision.value += 1;
});
onShow(() => {
  pageVisible = true;
  if (vState.readDenial) void vState.recoverDeniedRead();
  if (remoteApiEnabled) {
    if (remotePool.value && Date.parse(remotePool.value.nextPayoutAt) <= Date.now()) remotePool.value = null;
    void loadRemotePool(true, true);
  }
  payoutClock.start();
});
onHide(() => {
  pageVisible = false;
  remoteRequest += 1;
  poolReading = false;
  payoutClock.stop();
});
onUnmounted(() => {
  pageVisible = false;
  payoutClock.stop();
  unsubscribePoolRun();
  mounted = false;
  remoteRequest += 1;
  remotePool.value = null;
});

const statusStyle: CSSProperties = {
  padding: "var(--v5-space-4)",
};
function statusCapStyle(color: string): CSSProperties {
  return { fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)", color };
}
const projectedStyle: CSSProperties = { marginTop: "8px", fontSize: "var(--ui-type-page-title)", fontWeight: 600, lineHeight: "var(--ui-type-page-title-lh)", color: "var(--v5-ink)" };
const statLabelStyle: CSSProperties = { fontSize: "12px", color: "var(--v5-ink-3)" };
const statValueStyle: CSSProperties = { fontSize: "var(--ui-type-list-title)", fontWeight: 500, color: "var(--v5-ink)", marginTop: "2px" };
const lockedHeadStyle: CSSProperties = { marginTop: "8px", fontSize: "var(--ui-type-body)", color: "var(--v5-ink)" };
// SKILL leading-snug = 1.375 (原版 .mt-1.5 text-[12px] leading-snug; was 1.45)
const lockedSubStyle: CSSProperties = { marginTop: "6px", fontSize: "12px", color: "var(--v5-ink-3)", lineHeight: 1.375 };
// Transparent hairline group (form a) — border-top opens the group, rows keep
// their hairlines, content sits on the 2px optical inset.
const pastGroupStyle: CSSProperties = {};
const pastHeadStyle: CSSProperties = { padding: "0 0 12px", fontSize: "var(--ui-type-section)", lineHeight: "var(--ui-type-section-lh)", fontWeight: 600, color: "var(--v5-ink)" };
function historyRowStyle(isLast: boolean): CSSProperties {
  return { padding: "12px 16px", borderBottom: isLast ? "none" : "1px solid var(--v5-border)" };
}
useAutoRecovery({
  failed: () => remoteApiEnabled && remoteState.value === "error" && !poolDenial.value,
  denied: () => remoteApiEnabled && !!poolDenial.value,
  retry: () => loadRemotePool(false),
  retryOnPullOrReconnect: () => loadRemotePool(false, false, true),
  retryNotBefore: () => poolRetryAt,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && !!vState.remoteError && !vState.readDenial,
  denied: () => !!vState.readDenial,
  retry: () => vState.refreshCanonicalVRank(),
  retryOnPullOrReconnect: vState.recoverDeniedRead,
  retryNotBefore: vState.retryNotBefore,
});
</script>

<style scoped>
.pool-retained { display: flex; align-items: flex-start; gap: 8px; margin-top: var(--ui-space-inline); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.pool-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.pool-content { display: flex; flex-direction: column; gap: var(--v5-space-4); padding: var(--v5-space-3) var(--v5-space-5) var(--v5-space-6); }
.pool-hero { --nx-tint: var(--v5-warning); position: relative; padding: var(--v5-space-5); border-radius: 28px; }
.pool-label { color: var(--v5-ink); font-size: 13px; line-height: 18px; font-weight: 600; }
.pool-hero .reward-amount { display: block; margin: var(--v5-space-1) 0 6px; font-size: 32px; line-height: 40px; font-weight: 500; letter-spacing: -.03em; overflow-wrap: break-word; }
.pool-dollar { margin-right: 2px; font-size: 18px; color: var(--v5-ink-3); }
.pool-decimals { color: var(--v5-ink-3); }
.pool-payout { display: flex; align-items: center; gap: var(--v5-space-2); min-height: 44px; margin-top: var(--v5-space-4); padding: var(--ui-space-row-y) var(--v5-space-4); border-radius: 16px; background: var(--v5-surface-2); color: var(--v5-ink); font-size: 14px; font-weight: 600; }
.pool-payout > svg, .pool-payout > .nx-native-svg { color: var(--v5-warning); flex: none; }
.pool-payout__days { font-size: 18px; line-height: 22px; font-weight: 700; }
/* Personal share (P-41): ring for my share, dot grid for votes, amber accent (01 §1.1.2: pool amber, UVT purple only on UVT marks) (DS-28/29). */
.pool-personal { padding: var(--v5-space-4); border-radius: 24px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
.pool-share { display: flex; align-items: center; gap: var(--v5-space-4); }
.pool-ring { display: grid; place-items: center; flex: none; width: 132px; height: 132px; border-radius: 999px; background: conic-gradient(var(--v5-warning) calc(var(--nx-viz-ring) * 1%), var(--v5-surface-3) 0); }
/* Round arc ends: a dot at the start and one at the current end of the share arc. */
@supports (width: calc(sin(1deg) * 1px)) {
  .pool-ring--capped { background: radial-gradient(circle at calc(50% + sin(calc(var(--nx-viz-ring) * 3.6deg)) * 60px) calc(50% - cos(calc(var(--nx-viz-ring) * 3.6deg)) * 60px), var(--v5-warning) 5.5px, transparent 6px), radial-gradient(circle at 50% 6px, var(--v5-warning) 5.5px, transparent 6px), conic-gradient(var(--v5-warning) calc(var(--nx-viz-ring) * 1%), var(--v5-surface-3) 0); }
}
.pool-ring__hole { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 108px; height: 108px; border-radius: 999px; background: var(--v5-surface); }
.pool-ring__pct { font: 600 20px/28px var(--font-metric); color: var(--v5-ink); }
.pool-ring__label { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); color: var(--v5-ink-3); }
.pool-share__copy { display: flex; flex-direction: column; gap: var(--v5-space-1); min-width: 0; }
.pool-share__note { font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); }
.pool-votes-heading { display: flex; justify-content: space-between; align-items: center; gap: var(--v5-space-3); color: var(--v5-ink); font-size: 15px; line-height: 20px; font-weight: 600; }
.pool-votes-heading > text:last-child { color: var(--v5-ink-3); font-size: 14px; }
.pool-participation { display: flex; align-items: center; gap: var(--ui-space-row-y); margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--v5-border); }
.pool-participation__copy { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.pool-participation__rank { color: var(--v5-ink); font-size: 14px; line-height: 20px; font-weight: 600; }
.pool-participated { flex: none; padding: var(--v5-space-1) var(--ui-space-row-y); border-radius: 999px; background: color-mix(in srgb, var(--v5-brand) 16%, transparent); color: var(--v5-brand); font-size: 12px; line-height: 16px; font-weight: 500; }
.pool-dots { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 6px; margin-top: var(--ui-space-inset); }
.pool-dot { aspect-ratio: 1; border-radius: 4px; background: var(--v5-surface-3); }
.pool-dot--mine { background: var(--v5-warning); }
.pool-history-row { display: flex; align-items: center; justify-content: space-between; gap: var(--v5-space-3); min-height: 64px; padding: 0 var(--ui-space-inset); background: var(--v5-surface); }
.pool-history-row:first-of-type { border-radius: var(--ui-radius-surface) var(--ui-radius-surface) 0 0; }
.pool-history-row:last-of-type { border-radius: 0 0 var(--ui-radius-surface) var(--ui-radius-surface); }
.pool-history-row:only-of-type { border-radius: var(--ui-radius-surface); }
.pool-history-row > view { flex: 1; min-width: 0; }
.pool-history-row > .pool-record-icon { display: grid; place-items: center; flex: 0 0 36px; width: 36px; height: 36px; border-radius: 12px; color: var(--v5-warning); background: color-mix(in srgb, var(--v5-warning) 16%, transparent); }
.pool-record-amount { color: var(--v5-brand); font-size: var(--ui-type-list-title); line-height: var(--ui-type-list-title-lh); font-weight: 600; }
.pool-history-row > text { max-width: 52%; text-align: right; overflow-wrap: break-word; }
.pool-action { display: inline-flex; align-items: center; justify-content: space-between; gap: var(--v5-space-3); min-height: 44px; color: var(--v5-ink-2); font-size: var(--ui-type-button); line-height: var(--ui-type-button-lh); }
.pool-action > svg, .pool-action > .nx-native-svg { display: none; }
.pool-action > text { color: inherit !important; }
.pool-action::after { content: ""; flex: none; width: 1em; height: 1em; background: currentColor; -webkit-mask: var(--nx-glyph-arrow-right) center / contain no-repeat; mask: var(--nx-glyph-arrow-right) center / contain no-repeat; }
.pool-read-state { padding-block: 18px; border-top: 1px solid var(--v5-border); }
.pool-read-state .pool-action { font: 600 13px/20px var(--font-v5); }
[role="button"]:focus-visible, [role="link"]:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
@media (max-width: 374px) { .pool-content { padding-inline: var(--v5-space-4); gap: var(--v5-space-6); } .pool-hero { padding-inline: 14px; } .pool-share { gap: var(--v5-space-3); } .pool-ring { width: 108px; height: 108px; } .pool-ring__hole { width: 88px; height: 88px; } .pool-ring__pct { font-size: 18px; } .pool-hero .reward-amount { font-size: 28px; line-height: 36px; } }
</style>
