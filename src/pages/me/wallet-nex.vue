<!--
  Wallet NEX — ported from Nexion-prototype/app/(main)/me/wallet/nex/page.tsx.
  User-level NEX holdings detail (vs /market platform-level). Surface:
    1. Hero — NEX balance + USD value + 24h change + sparkline + view-market link
    2. Quick actions 2-cell — Buy / Sell (NEX↔USDT exchange)
    3. Position breakdown — Liquid / Compute accrual / Pending
    4. P&L card — cost basis + unrealized P&L
    5. Use NEX — Exchange to USDT / Offset withdrawal fees (NEX = 2 functions only)
    6. Recent NEX activity list (mining + commission)

  Reads app (user/devices), market (nexPriceUSDT/change24hPct/klineHourly/
  tickPrice), commission (events). tickPrice on a 3s interval (cleaned in
  onUnmounted, P-021). SSR mounted-guard dropped. Helper components inlined as
  v-for data + a local NexSparkline. SetPageHeader → SubPageHeader. Wrapped in
  <AppChassis active="me">. NEX has exactly 2 functions (exchange → USDT,
  offset withdrawal fees); NEX staking / re-invest removed (主人 2026-06-17).
-->
<template>
  <AppChassis active="me">
    <view style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/me/me" />

      <view :style="bodyStyle">
        <!-- Hero — de-carded: balance sits on the page floor, floor glow deleted. -->
        <view :style="heroStyle">
          <view>
            <text class="block" :style="heroLabelStyle">{{ t.nexWallet.holdingsLabel }}</text>
            <view class="flex items-end justify-between" style="margin-top: 10px">
              <view>
                <text class="block tabular-nums" :style="heroNumStyle">{{ balanceKnown ? fmtNum(nexBalance, 2) : "—" }}</text>
                <text class="block" :style="heroUnitStyle">UVT</text>
              </view>
              <view class="text-right">
                <text class="block tabular-nums" :style="heroUsdStyle">≈ {{ valuationKnown ? fmtUSD(usdValue) : "—" }}</text>
                <text v-if="marketAuthorityStatus === 'loading'" class="block" :style="heroChangeStyle" role="status" aria-live="polite">{{ t.wallet.loadingTransactions }}</text>
                <text v-else-if="marketAuthorityStatus === 'unavailable'" class="block" :style="heroChangeStyle">{{ t.exchange.remoteNotProvided }}</text>
                <text v-else class="block tabular-nums" :class="market.change24hAvailable && Number.isFinite(change24h) ? (isUp ? 'nx-before-caret-up' : 'nx-before-caret-down') : undefined" :style="heroChangeStyle"><text v-if="market.change24hAvailable && Number.isFinite(change24h)" class="nx-sr-only">{{ isUp ? "+" : "−" }}</text>{{ market.change24hAvailable && Number.isFinite(change24h) ? `${Math.abs(change24h).toFixed(2)}%` : "—" }} (24h)</text>
              </view>
            </view>

            <!-- sparkline -->
            <view v-if="market.change24hAvailable" class="nx-glass-card overflow-hidden" :style="sparkBoxStyle">
              <NexSparkline :data="kline" :up="isUp" />
            </view>

            <view class="inline-flex items-center active:opacity-80" :style="viewMarketStyle" role="link" tabindex="0" :aria-label="t.nexWallet.viewMarket" @click="goMarket">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .962 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.962 0z" /></svg>
              <text style="margin: 0 4px">{{ t.nexWallet.viewMarket }}</text>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
            </view>
          </view>
        </view>

        <!-- Quick actions 4-cell -->
        <view class="grid grid-cols-2" style="gap: 8px">
          <view v-for="qc in quickCells" :key="qc.label" class="nx-glass-card" :style="quickCellStyle" role="link" tabindex="0" :aria-label="qc.label" @click="navTo(qc.href)">
            <NxIconTile style="margin: 0 auto" :tone="qc.tone" size="s"><view style="display: grid" v-html="qc.icon" /></NxIconTile>
            <text class="block" :style="quickLabelStyle">{{ qc.label }}</text>
          </view>
        </view>

        <!-- Position breakdown -->
        <view :style="cardStyle">
          <text class="block" :style="cardLabelStyle">{{ t.nexWallet.breakdown.label }}</text>
          <!-- A summary refresh failed after it was confirmed: the figures and recent rows stay, with the retained line naming their
               time (03 §3.4, R2): warning icon and one line, as the bank top-up's .nx-bank-retained; no button. -->
          <view v-if="summaryRetained" class="nex-retained" role="status">
            <svg class="nex-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
            <text>{{ retainedNote }}</text>
          </view>
          <view style="margin-top: 12px; border-top: 1px solid var(--v5-border)">
            <view v-for="(br, i) in breakdownRows" :key="br.label" class="flex items-center" :style="breakdownRowStyle(i)">
              <NxIconTile :tone="br.tone" size="s"><view style="display: grid" v-html="br.icon" /></NxIconTile>
              <view class="flex-1 min-w-0">
                <text class="block" :style="breakdownLabelStyle">{{ br.label }}</text>
                <text v-if="br.hint" class="block" :style="breakdownHintStyle">{{ br.hint }}</text>
              </view>
              <text class="font-mono-tabular tabular-nums" :style="breakdownValueStyle">{{ br.value }}<text v-if="br.value !== '—'" class="nx-sr-only"> UVT</text></text>
            </view>
          </view>
        </view>

        <!-- Use NEX -->
        <view :style="cardStyle">
          <text class="block" :style="[cardLabelStyle, { marginBottom: '12px' }]">{{ t.nexWallet.useNex.label }}</text>
          <view class="grid grid-cols-2" style="gap: 8px">
            <view v-for="tile in useTiles" :key="tile.label" class="nx-glass-card" :style="useTileStyle" role="link" tabindex="0" :aria-label="`${tile.label} · ${tile.sub}`" @click="openUseTile(tile.href)">
              <view class="flex items-center justify-between">
                <NxIconTile :tone="tile.tone" size="s"><view style="display: grid" v-html="tile.icon" /></NxIconTile>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
              </view>
              <text class="block" :style="useTileLabelStyle">{{ tile.label }}</text>
              <text class="block" :style="useTileSubStyle">{{ tile.sub }}</text>
            </view>
          </view>
        </view>

        <!-- Recent NEX activity — de-carded: header + hairline row group on the floor. -->
        <view :style="activityWrapStyle">
          <view class="flex items-center justify-between" :style="activityHeadStyle">
            <text :style="cardLabelStyle">{{ t.nexWallet.activity.label }}</text>
            <view class="inline-flex items-center active:opacity-70" :style="viewAllStyle" role="link" tabindex="0" :aria-label="t.nexWallet.activity.viewAll" @click="goBills">
              <text class="nx-after-chevron" style="white-space: nowrap">{{ t.nexWallet.activity.viewAll }}</text>
            </view>
          </view>
          <!-- A refused summary is a result in the card with its next step (03 §3.4 无权限), as on 我的奖励: icon, the short line, 联系客服 ›. -->
          <view v-if="remoteApiEnabled && summaryForDisplay == null && bills.summaryDenied" class="nex-activity-denied" role="status"><svg class="nex-activity-denied__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text class="nex-activity-denied__text">{{ t.rewards.readDeniedShort }}</text><NxButton class="nex-activity-denied__support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" /></view>
          <view v-else-if="remoteApiEnabled && summaryForDisplay == null" :style="activityEmptyStyle" role="status" :aria-busy="bills.summaryStatus === 'loading'"><text>{{ bills.summaryStatus === 'error' ? '—' : t.wallet.loadingTransactions }}</text></view>
          <EmptyState v-else-if="activity.length === 0" kind="empty-list" :title="t.empty.listTitle" :desc="t.empty.listDesc" compact />
          <view v-else :style="activityListStyle">
            <view v-for="(a, i) in activity" :key="a.id" class="flex items-center" :style="activityRowStyle(i)">
            <NxIconTile :tone="a.kind === 'mining' ? 'teal' : 'sky'" size="s">
              <svg v-if="a.kind === 'mining'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v2" /><path d="M12 2v2" /><path d="M17 20v2" /><path d="M17 2v2" /><path d="M2 12h2" /><path d="M2 17h2" /><path d="M2 7h2" /><path d="M20 12h2" /><path d="M20 17h2" /><path d="M20 7h2" /><path d="M7 20v2" /><path d="M7 2v2" /><rect x="4" y="4" width="16" height="16" rx="2" /><rect x="8" y="8" width="8" height="8" rx="1" /></svg>
              <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
            </NxIconTile>
            <view class="flex-1 min-w-0">
              <!-- Rows open nothing, so the label wraps in full. A code after the last " · " is a long code (decision 6): one line,
                   middle ellipsis, tail visible, copy and screen readers get it whole; it moves under the label when it does not fit. -->
              <view v-if="labelTail(a.label)" class="flex flex-wrap items-center" :style="activityLabelStyle">
                <text style="white-space: pre-wrap; overflow-wrap: break-word">{{ labelHead(a.label) }}</text>
                <NxCodeValue :value="labelTail(a.label)" :label="labelHead(a.label).replace(/ · $/, '')" style="max-width: 100%" />
              </view>
              <text v-else class="block" style="overflow-wrap: break-word" :style="activityLabelStyle">{{ a.label }}</text>
              <text class="block" :style="activityTimeStyle">{{ fmtActivityTime(a.ts) }}</text>
            </view>
            <view class="text-right">
              <text class="block tabular-nums" :style="activityNexStyle">{{ Number.isFinite(a.nex) && a.nex >= 0 ? "+" : "" }}{{ fmtNum(a.nex, 2) }}</text>
              <text class="block" :style="activityUsdStyle">≈ {{ marketValueKnown ? fmtUSD(a.nex * nexPrice) : "—" }}</text>
            </view>
          </view>
          </view>
        </view>

      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { dateLocale, fmt } from "@/i18n/format";
import { formatDisplayDateTime } from "@/lib/display-date";
import { formatFinanceAmount } from "@/lib/finance-amount-display";
import { navTo } from "@/lib/route";
import { computed, ref, watch, type CSSProperties } from "vue";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import EmptyState from "@/components/empty-state.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NexSparkline from "@/components/me/nex-sparkline.vue";
import { useT } from "@/i18n/use-t";
import { formatTrialDateTime } from "@/lib/trial-date";
import { resolveWalletBillMemo } from "@/lib/wallet-bill-display";
import { useApp } from "@/store/app";
import { useMarket } from "@/store/market";
import { useCommission } from "@/store/commission";
import { useLocaleStore } from "@/store/locale";
import { useBills } from "@/store/bills";
import { remoteApiEnabled, apiRuntimeConfig, withdrawalApi } from "@/api/runtime";
import { usdtWithdrawalClosed } from "@/api/withdrawal-api";
import { remoteAuthorityStatus } from "@/lib/remote-authority-display";

const t = useT();
const app = useApp();
const market = useMarket();
const commission = useCommission();
const bills = useBills();
const locale = useLocaleStore();
const summaryScope = computed(() => JSON.stringify([app.accountKey, app.accountBindingEpoch, locale.code]));
const summaryReadScope = ref('');
const summaryEnvironmentInvalidated = ref(false);
watch(() => apiRuntimeConfig?.environment, () => { summaryEnvironmentInvalidated.value = true; }, { flush: 'sync' });
watch([() => bills.summary, () => bills.summaryStatus], () => {
  if (bills.summaryStatus === 'ready' && bills.summary) summaryReadScope.value = summaryScope.value;
}, { immediate: true, flush: 'sync' });
const summaryForDisplay = computed(() => !summaryEnvironmentInvalidated.value && summaryReadScope.value === summaryScope.value
  ? bills.summaryForDisplay : null);
// Display only: the confirmed summary is on screen while its refresh failed and recovers on its own.
const summaryRetained = computed(() => remoteApiEnabled && bills.summaryShowingRetained && summaryForDisplay.value != null);
const retainedNote = computed(() => summaryForDisplay.value
  ? fmt(t.value.rewards.retainedAsOf, { time: formatDisplayDateTime(summaryForDisplay.value.asOf, dateLocale(), false) }) : "");

useVisibleInterval(() => { void market.tickPrice(); }, 3000);
async function refreshNexSummary() {
  if (!remoteApiEnabled) return;
  await Promise.allSettled([app.refreshRemoteFleet(), bills.refreshSummary()]);
}
useAutoRecovery({
  failed: () => remoteApiEnabled && app.remoteFleetStatus === "error",
  retry: () => app.refreshRemoteFleet(), retryNotBefore: app.fleetRetryNotBefore,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && bills.summaryStatus === "error" && !bills.summaryDenied,
  retry: () => bills.refreshSummary(), retryNotBefore: bills.summaryRetryNotBefore,
});
useBoundAccountRead({
  enabled: () => remoteApiEnabled,
  scopeKey: () => locale.code,
  perVisit: true,
  read: () => refreshNexSummary(),
});

const nexBalance = computed(() => app.user.nexBalance);
const balanceKnown = computed(() => !remoteApiEnabled || app.remoteFleetHasSnapshot);
const nexPrice = computed(() => market.nexPriceUSDT);
const marketAuthorityStatus = computed(() => remoteAuthorityStatus({
  remoteApiEnabled,
  hasSnapshot: market.remoteReady,
  hasError: market.remoteError !== null,
}));
const marketValueKnown = computed(() => marketAuthorityStatus.value === "ready");
const valuationKnown = computed(() => balanceKnown.value && marketValueKnown.value);
const change24h = computed(() => market.change24hPct);
const kline = computed(() => market.klineHourly);
const usdValue = computed(() => nexBalance.value * nexPrice.value);
const isUp = computed(() => change24h.value >= 0);

// Remote mode uses the server's signed daily earn-ledger net, including pending entries.
const todayNEX = computed<number | null>(() =>
  remoteApiEnabled
    ? summaryForDisplay.value == null
      ? null
      : summaryForDisplay.value?.todayNexEarn ?? null
    : app.visibleDevices.filter((d) => d.activatedAt !== null).reduce((s, d) => s + (d.todayEarningsNEX ?? 0), 0),
);


const nexLedger = computed(() => {
  if (!remoteApiEnabled || summaryForDisplay.value == null) return [];
  return (summaryForDisplay.value?.recentNexBills ?? [])
    .filter((bill) => bill.symbol === "UVT" && bill.status !== "failed")
    .map((bill) => ({
      id: bill.id,
      ts: bill.ts,
      kind: "ledger",
      nex: bill.amount,
      label: resolveWalletBillMemo(bill, t.value.bills.memo as Record<string, string>),
    }));
});
const pendingNex = computed<number | null>(() => {
  if (!remoteApiEnabled) return 0;
  if (summaryForDisplay.value == null) return null;
  return summaryForDisplay.value?.pendingNex ?? null;
});

// NEX activity — mock uses the prototype fixture; remote uses the production
// wallet ledger only and stays empty while that authority is unavailable.
const activity = computed(() => {
  if (remoteApiEnabled) return nexLedger.value.slice().sort((a, b) => b.ts - a.ts).slice(0, 10);
  const items: Array<{ id: string; ts: number; kind: string; nex: number; label: string }> = [];
  for (const e of commission.events) {
    if (e.amountNEX > 0) {
      // e.kind 是枚举值,直接渲染会把 unilevel/binary 这种内部词漏给用户 —— 走 i18n 映射。
      items.push({ id: e.id, ts: e.ts, kind: e.kind, nex: e.amountNEX, label: `${e.sourceUserName} · ${t.value.commissions.kind[e.kind]}` });
    }
  }
  for (let i = 0; i < 5; i++) {
    items.push({
      id: `mine-${i}`,
      ts: Date.now() - i * 86400_000,
      kind: "mining",
      nex: (todayNEX.value ?? 0) * (0.6 + i * 0.1),
      label: t.value.nexWallet.activity.miningLabel,
    });
  }
  return items.sort((a, b) => b.ts - a.ts).slice(0, 10);
});

function fmtNum(n: number, dp = 2): string {
  if (!Number.isFinite(n)) return "—";
  if (dp === 2) return formatFinanceAmount(n);
  // Android's Number locale fallback ignores fraction options; group only the integer.
  const [integer, fraction] = n.toFixed(dp).split(".");
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction === undefined ? "" : `.${fraction}`);
}
function fmtUSD(n: number): string {
  return Number.isFinite(n) ? `$${fmtNum(n)}` : "—";
}
// Only a tail without spaces (a code) goes to NxCodeValue; a phrase tail wraps like the rest of the label.
const labelTail = (label: string) => { const i = label.lastIndexOf(" · "), tail = i < 0 ? "" : label.slice(i + 3); return /\s/.test(tail) ? "" : tail; };
const labelHead = (label: string) => { const tail = labelTail(label); return tail ? label.slice(0, label.length - tail.length) : label; };
function fmtActivityTime(timestamp: number): string {
  return Number.isFinite(new Date(timestamp).getTime()) ? formatTrialDateTime(timestamp, dateLocale()) : "—";
}

function goMarket() {
  navTo("/pages/market/market");
}
function goBills() {
  navTo("/pages/me/wallet-bills");
}

// ── inline-icon SVG strings (lucide replacements) ──
const ICON = {
  up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/></svg>',
  down: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 17h6v-6"/><path d="m22 17-8.5-8.5-5 5L2 7"/></svg>',
  lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  percent: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
  refresh: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
  cpu: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>',
  hourglass: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>',
  crown: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/></svg>',
  heart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
};

const quickCells = computed(() => [
  { href: "/pages/me/wallet-exchange?direction=usdt2nex", icon: ICON.up, label: t.value.nexWallet.actions.buy, tone: "teal" as const },
  { href: "/pages/me/wallet-exchange?direction=nex2usdt", icon: ICON.down, label: t.value.nexWallet.actions.sell, tone: "coral" as const },
]);

const breakdownRows = computed(() => [
  { label: t.value.nexWallet.breakdown.liquid, value: balanceKnown.value ? fmtNum(nexBalance.value, 2) : "—", hint: valuationKnown.value ? fmtUSD(usdValue.value) : "—", tone: "sky" as const, icon: ICON.up },
  { label: t.value.nexWallet.breakdown.mining, value: todayNEX.value === null ? "—" : `${Number.isFinite(todayNEX.value) && todayNEX.value >= 0 ? "+" : ""}${fmtNum(todayNEX.value, 2)}`, hint: todayNEX.value === null ? "—" : t.value.nexWallet.breakdown.miningHint, tone: "teal" as const, icon: ICON.cpu },
  { label: t.value.nexWallet.breakdown.pending, value: pendingNex.value === null ? "—" : fmtNum(pendingNex.value, 2), hint: "", tone: "amber" as const, icon: ICON.hourglass },
]);

const withdrawalNetworkPath = "/pages/me/wallet-withdraw-network";
async function openUseTile(href: string) {
  if (href !== withdrawalNetworkPath || !remoteApiEnabled) { void navTo(href); return; }
  const currentPage = getCurrentPages().slice(-1)[0], owner = app.accountBindingEpoch;
  const policy = await withdrawalApi.policy().catch(() => null);
  if (currentPage !== getCurrentPages().slice(-1)[0] || owner !== app.accountBindingEpoch) return;
  void navTo(usdtWithdrawalClosed(policy) ? "/pages/me/wallet-withdraw-method" : href);
}

const useTiles = computed(() => [
  { href: "/pages/me/wallet-exchange", icon: ICON.refresh, tone: "teal" as const, label: t.value.nexWallet.useNex.exchange, sub: t.value.nexWallet.useNex.exchangeSub },
  { href: withdrawalNetworkPath, icon: ICON.percent, tone: "coral" as const, label: t.value.nexWallet.useNex.feeOffset, sub: t.value.nexWallet.useNex.feeOffsetSub },
]);


// ── styles ──
const bodyStyle: CSSProperties = { padding: "0 16px 32px" };
// De-carded hero — balance sits on the page floor (2px optical inset); the floor
// glow blob is deleted outright, not re-tuned (owner call 2026-07-08).
const heroStyle: CSSProperties = {
  padding: "0 2px",
};
const heroLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.06em",
  color: "var(--v5-ink-2)",
};
const heroNumStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "34px",
  letterSpacing: "-0.022em",
  color: "var(--v5-ink)",
  lineHeight: 1,
};
const heroUnitStyle: CSSProperties = {
  marginTop: "4px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  letterSpacing: "0.06em",
  color: "var(--v5-ink-3)",
};
const heroUsdStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "15px",
  fontWeight: 500,
  color: "var(--v5-ink-2)",
};
const heroChangeStyle = computed<CSSProperties>(() => ({
  marginTop: "4px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  color: isUp.value ? "var(--v5-success)" : "var(--v5-brand-2)",
}));
const sparkBoxStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  marginTop: "14px",
  height: "56px",
  borderRadius: "var(--nx-glass-radius)",
  // hero 已去卡,走势图底盒直接坐在页面底上;surface-2 与页面底同色不可辨 → 改 L1 surface。
  background: "var(--nx-glass-fill)",
};
const viewMarketStyle: CSSProperties = {
  marginTop: "10px",
  marginLeft: "-8px",
  minHeight: "44px",
  padding: "0 10px",
  borderRadius: "8px",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.04em",
  color: "var(--v5-ink-2)",
};
// Quick action cells — filled tiles, no border (single visual difference).
const quickCellStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  marginTop: "12px",
  borderRadius: "var(--nx-glass-radius)",
  // 格子直接坐在页面底上,原 surface-2 与页面底同色不可辨,改 L1 surface。
  background: "var(--nx-glass-fill)",
  padding: "12px",
  textAlign: "center",
};
const quickLabelStyle: CSSProperties = {
  marginTop: "6px",
  fontSize: "12px",
  fontWeight: 600,
  color: "var(--v5-ink-2)",
};
// De-carded section on the page floor — section title + content, 2px optical inset; sections sit a section gap apart (01 §1.3).
const cardStyle: CSSProperties = {
  marginTop: "var(--ui-space-section-gap)",
  padding: "0 2px",
};
// Section title role (03 §3.9, 10.1): 17/24 at 390, 600, main ink.
const cardLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-section)",
  lineHeight: "var(--ui-type-section-lh)",
  fontWeight: "var(--ui-type-section-weight)" as CSSProperties["fontWeight"],
  color: "var(--v5-ink)",
};
function breakdownRowStyle(i: number): CSSProperties {
  return {
    gap: "12px",
    padding: "12px 0",
    borderBottom: i < breakdownRows.value.length - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
// Breakdown rows are content rows: list title 500 and list subtitle (10.1); the value is an inline figure, 500 (01.2: 14px and below at most 500).
const breakdownLabelStyle: CSSProperties = { fontSize: "var(--ui-type-list-title)", lineHeight: "var(--ui-type-list-title-lh)", fontWeight: 500, color: "var(--v5-ink)" };
const breakdownHintStyle: CSSProperties = { marginTop: "2px", fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)", color: "var(--v5-ink-3)" };
const breakdownValueStyle: CSSProperties = { fontSize: "var(--ui-type-inline-figure)", lineHeight: "var(--ui-type-inline-figure-lh)", fontWeight: 500, color: "var(--v5-ink)" };
// 所在区块已去卡,tile 直接坐在页面底上:原 surface-2 与页面底同色不可辨,改 L1 surface。
const useTileStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)", padding: "12px", borderRadius: "var(--nx-glass-radius)", background: "var(--nx-glass-fill)" };
// Use tiles are entries with a title and a sub line: list title 500 and list subtitle (10.1), the roles' own sizes per width.
const useTileLabelStyle: CSSProperties = {
  marginTop: "8px",
  fontFamily: "var(--font-v5)",
  fontWeight: 500,
  fontSize: "var(--ui-type-list-title)",
  lineHeight: "var(--ui-type-list-title-lh)",
  color: "var(--v5-ink)",
};
const useTileSubStyle: CSSProperties = { marginTop: "2px", fontSize: "var(--ui-type-list-subtitle)", lineHeight: "var(--ui-type-list-subtitle-lh)", color: "var(--v5-ink-3)" };
// De-carded activity — header + hairline row group on the page floor.
const activityWrapStyle: CSSProperties = { marginTop: "var(--ui-space-section-gap)" };
// Title to content 12px; the link drops to its own right-aligned line when both do not fit (03 §3.9).
const activityHeadStyle: CSSProperties = { padding: "0 2px 12px", flexWrap: "wrap", columnGap: "12px" };
const activityListStyle: CSSProperties = { padding: "0 2px", borderTop: "1px solid var(--v5-border)" };
const viewAllStyle: CSSProperties = {
  minHeight: "44px",
  margin: "-12px -2px -12px 0",
  marginLeft: "auto",
  padding: "0 10px",
  borderRadius: "6px",
  // Text link role (03 §3.9, 10.1): 13/18, 500, auxiliary ink, trailing chevron icon.
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-text-link)",
  lineHeight: "var(--ui-type-text-link-lh)",
  fontWeight: "var(--ui-type-text-link-weight)" as CSSProperties["fontWeight"],
  color: "var(--v5-ink-3)",
};
const activityEmptyStyle: CSSProperties = { padding: "24px 2px", textAlign: "center", fontSize: "var(--ui-type-description)", lineHeight: "var(--ui-type-description-lh)", color: "var(--v5-ink-3)" };
function activityRowStyle(i: number): CSSProperties {
  return {
    gap: "12px",
    padding: "10px 0",
    borderBottom: i < activity.value.length - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
// Activity rows are content rows (10.1): the label is the list title at 500, the time under it the list subtitle.
const activityLabelStyle: CSSProperties = { fontFamily: "var(--font-v5)", fontSize: "var(--ui-type-list-title)", lineHeight: "var(--ui-type-list-title-lh)", fontWeight: 500, color: "var(--v5-ink)" };
const activityTimeStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-v5)",
  fontVariantNumeric: "tabular-nums",
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "var(--ui-type-list-subtitle-lh)",
  color: "var(--v5-ink-3)",
};
// A list amount (01 §1.2): General Sans figures with tabular-nums, at most 500 at 14px and below; the row's key figure in brand
// (01 §1.1.1 #4, counted per row in a list card).
// Sized as the row's title (10.1 list title); ≈ USD under it is the auxiliary figure 12/16 (10.1 辅助数值／右侧摘要).
const activityNexStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontVariantNumeric: "tabular-nums",
  fontSize: "var(--ui-type-list-title)",
  lineHeight: "var(--ui-type-list-title-lh)",
  fontWeight: 500,
  color: "var(--v5-brand)",
};
const activityUsdStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontVariantNumeric: "tabular-nums",
  fontSize: "var(--ui-type-meta)",
  lineHeight: "var(--ui-type-meta-lh)",
  color: "var(--v5-ink-3)",
};


</script>

<style scoped>
/* Kept summary after a failed read: the batch's retained line (warning icon and one line, as the bank top-up's .nx-bank-retained),
   4px under the section title. */
.nex-retained { display: flex; align-items: flex-start; gap: 8px; margin-top: 4px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.nex-retained__icon { flex: none; margin-top: 2px; }
/* A refused summary in the activity card (R4): warning icon, the short line in main ink (辅助说明 role), 联系客服 › on the right. */
.nex-activity-denied { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 44px; padding: 12px 2px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.nex-activity-denied__icon { flex: none; }
.nex-activity-denied__text { flex: 1 1 120px; min-width: 0; color: var(--v5-ink); }
.nex-activity-denied__support { flex: none; margin-left: auto; }
</style>
