<!--
  Genesis Holder Dashboard — 分红延期改造后的两态看板。

  由 genesis.dividendsOpen（全平台上所信号，fail-closed）决定：
  - 上所前(!dividendsOpen)：排放优先额度 + 上所进度 + 积分榜，无 live 排放 / 无可领余额。
  - 上所后(dividendsOpen)：NEX 排放（vesting 曲线：已释放/锁定中）+ 排放明细，NEX 计价。
  myOwned === 0 → consumer guidance and canonical eligibility facts.
  Wrapped in <AppChassis active="me" class="gh-chassis" :class="{ 'gh-chassis--owned': hasNodes }">. 排放数据源 = store emissionSnapshot()（backend-replaceable）。
-->
<template>
  <AppChassis active="me">
    <view style="padding-bottom: 32px">
      <SubPageHeader :back="showcaseOpen ? '/pages/genesis/genesis' : '/pages/me/me'" :title="holderContentVisible ? t.genesisHolder.pageTitle : ''" />
      <!-- Before the market opens, an account read that settles without holdings to show leaves the page with nothing else:
           one result in the middle of the page and its one 重新加载 (03 §3.4, §3.5.2), busy while a read runs again. The
           region stays from the loading line to the result, so the result is read out wherever focus is. -->
      <view v-if="!holderContentVisible" role="status" aria-live="polite">
        <EmptyState
          v-if="holderReadResult"
          kind="recoverable-error"
          page
          title-id="genesis-holder-result"
          :title="holderReadResult === 'failed' ? t.pageLoad.unknown : t.rewards.readDeniedShort"
          :cta-label="t.ui.reload"
          :cta-busy="genesis.remoteAccountReadState === 'loading' || genesis.emissionLoading"
          @cta="genesis.syncRemote()"
        />
        <StakingReadStatus v-else :has-snapshot="false" loading :failed="false" />
      </view>

      <view v-if="holderContentVisible" class="px-4" style="display: flex; flex-direction: column; gap: 12px">
        <!-- ══ Empty state (no seats) ══ -->
        <template v-if="!hasNodes">
          <view class="gh-empty-card" :style="ctaCardStyle" :role="showcaseOpen ? 'button' : undefined" :tabindex="showcaseOpen ? 0 : undefined" :aria-label="showcaseOpen ? consumerCopy.learn : undefined" @click="goGenesis">
            <view class="flex items-center" style="gap: 12px">
              <NxIconTile tone="amber" size="l">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m2 7 5 5 5-8 5 8 5-5-2 12H4z" /><path d="M4 21h16" /></svg>
              </NxIconTile>
              <view class="flex-1 min-w-0">
                <text class="block" :style="ctaTitleStyle">{{ remoteApiEnabled && genesis.remoteAccountReadState !== "ready" ? t.holderFacts.unconfirmed : t.genesisHolder.notHolderTitle }}</text>
                <text class="block" :style="ctaBodyStyle">{{ notHolderBodyText }}</text>
                <text v-if="showcaseOpen" class="gh-empty-link nx-after-arrow">{{ consumerCopy.learn }}</text>
              </view>
              <svg v-if="showcaseOpen" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
            </view>
          </view>

          <view v-if="remoteApiEnabled" class="gh-empty-facts" :style="serverFactsEmptyStyle">
            <text class="gh-card-title">{{ t.holderFacts.title }}</text>
            <text class="gh-fact">{{ holderFactText }}</text>
            <view class="grid grid-cols-2" style="gap: 10px; margin-top: 8px">
              <view>
                <text class="gh-label">{{ t.holderFacts.allocation }}</text>
                <text class="gh-stat gh-stat--figure">{{ allocText === '-' ? '—' : allocText }}</text>
              </view>
              <view>
                <text class="gh-label">{{ t.holderFacts.priority }}</text>
                <text class="gh-stat">{{ priorityText }}</text>
              </view>
            </view>
          </view>
          <view class="gh-empty-disclosure"><text>{{ t.genesisHolder.disclosureNote }}</text><view class="gh-empty-trust" role="button" tabindex="0" @click="goTrust">
            <text class="nx-after-chevron">{{ consumerCopy.trust }}</text>
          </view></view>
        </template>

        <!-- ══ Holder · 上所前 ══ -->
        <template v-else-if="!dividendsOpen">
          <!-- Allocation hero -->
          <view class="gh-hero gh-surface nx-tint" :style="vipCardStyle">
            <GenesisArtwork context="holding" class="gh-hero-art" />
            <view class="flex items-start" style="gap: 12px">
              <view class="grid place-items-center shrink-0" :style="avatarStyle">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z" /><path d="M5 20h14" /></svg>
              </view>
              <view class="flex-1 min-w-0">
                <text class="gh-label">{{ t.genesisHolder.heroLabel }}</text>
                <view class="flex items-baseline" style="gap: 6px; margin-top: 4px">
                  <text class="tabular-nums" :style="heroNumStyle">{{ owned }}</text>
                  <text :style="heroNodesStyle">{{ t.genesisHolder.nodes }}</text>
                </view>
              </view>
            </view>

            <view class="gh-alloc">
              <text>{{ t.genesisHolder.pre.allocLabel }} </text>
              <text class="gh-alloc__value">{{ allocText === '-' ? '—' : allocText }}</text>
            </view>
            <text v-if="remoteApiEnabled" class="gh-note">{{ holderFactText }}</text>

            <view :style="heroStatGridStyle">
              <view>
                <text class="gh-label">{{ t.genesisHolder.pre.priority }}</text>
                <text class="gh-stat">{{ priorityText }}</text>
              </view>
            </view>
            <text class="gh-disc">{{ t.genesisHolder.pre.disc }}</text>
          </view>

          <!-- Points leaderboard -->
          <view v-if="!remoteApiEnabled" class="gh-section" :style="cardStyle">
            <view class="flex items-center justify-between" style="margin-bottom: 12px">
              <text class="gh-section-title gh-section-title--inline">{{ t.genesisHolder.pre.pointsLabel }}</text>
              <text :style="poolChipStyle">{{ poolText }}</text>
            </view>
            <view v-for="r in leaderboard" :key="r.rank" class="flex items-center" :style="rankRowStyle(r.me)">
              <text class="tabular-nums" :style="rankNumStyle">{{ r.rank }}</text>
              <text class="flex-1 min-w-0 truncate" :style="rankWhoStyle">{{ r.who }}</text>
              <text class="tabular-nums" :style="rankPtsStyle">{{ r.pts }}</text>
            </view>
            <text class="block" :style="pointsNoteStyle">{{ t.genesisHolder.pre.pointsNote }}</text>
          </view>
          <view v-else class="gh-section" :style="cardStyle">
            <text class="gh-section-title">{{ t.genesisHolder.pre.pointsLabel }}</text>
            <template v-if="genesisPoints.status === 'ready'">
              <view v-for="r in remoteLeaderboard" :key="r.rank" class="flex items-center" :style="rankRowStyle(r.me)">
                <text class="tabular-nums" :style="rankNumStyle">{{ r.rank }}</text>
                <text class="flex-1 min-w-0 truncate" :style="rankWhoStyle">{{ r.who }}</text>
                <text class="tabular-nums" :style="rankPtsStyle">{{ r.pts }}</text>
              </view>
              <view v-if="remoteCurrentUserRow" class="flex items-center" :style="rankRowStyle(true)">
                <text class="tabular-nums" :style="rankNumStyle">{{ remoteCurrentUserRow.rank }}</text>
                <text class="flex-1 min-w-0 truncate" :style="rankWhoStyle">{{ remoteCurrentUserRow.who }}</text>
                <text class="tabular-nums" :style="rankPtsStyle">{{ remoteCurrentUserRow.pts }}</text>
              </view>
              <text class="block" :style="pointsNoteStyle">{{ t.genesisHolder.pre.pointsNote }}</text>
            </template>
            <text v-else class="block" :style="pointsNoteStyle">{{ t.genesisHolder.pre.serverPointsUnavailable }}</text>
          </view>
        </template>

        <!-- ══ Holder · 上所后 ══ -->
        <template v-else>
          <!-- Emission hero -->
          <view class="gh-hero gh-surface" :style="heroCardStyle">
            <GenesisArtwork context="holding" class="gh-hero-art" />
            <!-- Post-listing hero (01 §1.1.1, §1.2; 10.1): labels in the auxiliary-number role and ink-3; the ring holds the
                 percentage alone in the statistic role with its caption under the ring, so a long word (ru) never runs past the
                 circle (03 §3.6.1); amounts in the card-figure role at 500, unit 12/16 muted after a no-break space. -->
            <text class="gh-label">{{ t.genesisHolder.post.emissionLabel }}</text>
            <view class="flex items-center" style="gap: var(--v5-space-4); margin-top: 12px">
              <view class="gh-post-ring">
                <view class="grid place-items-center nx-viz-sweep" :style="ringStyle">
                  <view class="grid place-items-center" :style="ringInnerStyle">
                    <text class="gh-post-ring__pct">{{ pctText === "—" ? pctText : `${pctText}%` }}</text>
                  </view>
                </view>
                <text class="gh-post-ring__caption">{{ t.genesisHolder.post.released }}</text>
              </view>
              <view class="flex-1 min-w-0" style="display: flex; flex-direction: column; gap: 10px">
                <view>
                  <text class="gh-label">{{ t.genesisHolder.post.released }}</text>
                  <text class="gh-post-amount gh-post-amount--released">{{ emittedText }}<text class="gh-post-amount__unit">&nbsp;{{ emissionUnit }}</text></text>
                  <text v-if="!remoteApiEnabled" class="block tabular-nums" :style="refStyle">≈ {{ refUsdText }}</text>
                </view>
                <view>
                  <text class="gh-label">{{ t.genesisHolder.post.locked }}</text>
                  <text class="gh-post-amount">{{ lockedText }}<text class="gh-post-amount__unit">&nbsp;{{ emissionUnit }}</text></text>
                </view>
              </view>
            </view>
            <text class="gh-disc">{{ t.genesisHolder.post.disc }}</text>
          </view>

          <!-- Emission log — de-carded: header + hairline row group on the floor. The section title names it; the unit is written
               once at the right of the title, over the amounts (03 §3.6.1), rows carry numbers only. -->
          <view class="gh-section">
            <view class="holder-feed-head">
              <!-- The dot pulses only while the log shows current rows (design-rules Motion: loop only live state). -->
              <view :class="{ 'mc-pulse': emissionFeed.length > 0 && !genesis.emissionError }" :style="feedDotStyle" />
              <text class="holder-feed-head__title" role="heading" aria-level="2">{{ t.genesisHolder.post.feedLabel }}</text>
              <text class="holder-feed-head__unit">{{ emissionUnit }}</text>
            </view>
            <!-- C05: kept rows after a failed refresh are the last confirmed amounts (03 §3.4): the batch's retained line, no button. -->
            <view v-if="emissionRetained" class="holder-feed-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
            <view :style="feedListStyle">
              <!-- Refused (R4), or a read that failed in a way that does not recover by itself (e.g. an unreadable reply): one result
                   line in the log's place, warning icon and main ink (design-rules Warnings stand out), kept until a read succeeds.
                   Not read yet or reading: still rows in the log's shape, busy only while a request is out (F05). A temporary first
                   failure: the log keeps its place with the amount unknown, 「—」, and recovers by itself (03 §3.4, §3.5.2).
                   Either first failure with no rows keeps that unknown row readable (the 「—」 with its unit); only the
                   placeholder bar is hidden from screen readers (N04). 暂无释放记录 only once a read confirms the log empty. -->
              <view v-if="emissionDenied" class="holder-feed-result" role="status">
                <svg class="holder-feed-result__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                <text class="holder-feed-result__text">{{ emissionDeniedMessage }}</text>
              </view>
              <template v-else-if="emissionUnreadable || (emissionPending && genesis.emissionReadFailed)">
                <view v-if="emissionUnreadable" class="holder-feed-result" role="status">
                  <svg class="holder-feed-result__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
                  <text class="holder-feed-result__text">{{ t.empty.errorTitle }}</text>
                </view>
                <view class="holder-feed-row" :style="feedRowStyle(true)">
                  <view class="holder-feed-row__main" aria-hidden="true"><view class="holder-feed-sk holder-feed-sk--label" /></view>
                  <text class="holder-feed-amt holder-feed-amt--unknown">—<text class="nx-sr-only">&nbsp;{{ emissionUnit }}</text></text>
                </view>
              </template>
              <view v-else-if="emissionPending" role="status" :aria-busy="genesis.emissionLoading ? 'true' : 'false'" :aria-label="genesis.emissionLoading ? t.ui.loading : undefined">
                <view v-for="n in 3" :key="n" class="flex items-center" :style="feedRowStyle(n === 3)" aria-hidden="true"><view class="holder-feed-sk holder-feed-sk--label" /><view class="holder-feed-sk holder-feed-sk--amt" /></view>
              </view>
              <view v-else-if="emissionFeedConfirmedEmpty" class="holder-feed-row" :style="feedRowStyle(true)">
                <text class="holder-feed-empty">{{ t.genesisHolder.post.noEmissions }}</text>
              </view>
              <!-- A row: the batch number as one long code (03 §3.6.1, middle ellipsis), the paid date under it; the amount on the
                   right with the payout status under it when it is not paid yet (03 §3.8 列表行状态, 待发放 → warning). -->
              <view v-for="(f, i) in emissionFeed" :key="i" class="holder-feed-row" :style="feedRowStyle(i === emissionFeed.length - 1)">
                <view class="holder-feed-row__main">
                  <NxCodeValue v-if="f.code" class="holder-feed-row__code" :value="f.code" :label="t.genesisHolder.post.batchNo" :copyable="false" />
                  <text v-if="f.meta" :class="f.code ? 'holder-feed-row__meta' : 'holder-feed-label'">{{ f.meta }}</text>
                </view>
                <view class="holder-feed-row__side">
                  <!-- The unit sits once in the head; each amount still reads with it (03 §3.6.1). -->
                  <text class="holder-feed-amt">{{ f.amt }}<text v-if="f.unit" class="nx-sr-only">&nbsp;{{ f.unit }}</text></text>
                  <text v-if="f.status" class="holder-feed-row__status">{{ f.status }}</text>
                </view>
              </view>
              <!-- Load more: the shared in-place text button (03 §3.1); a failure is one toast (03 §3.5.2 分页). While the first
                   batch is read again it dims as disabled (03 §3.1 临时互斥, N03); its own paging busy and a 429 cool-down keep it as it is. -->
              <view v-if="genesis.emissionPage.cursor" class="holder-feed-more">
                <NxButton variant="text" size="small" :label="t.orders.loadMore" :disabled="genesis.emissionLoading" :busy="genesis.emissionPage.busy" :busy-label="t.help.loadingMore" @click="loadMoreEmissionPage()" />
              </view>
            </view>
          </view>
        </template>

        <!-- ══ Shared: holdings + perks + actions (hasNodes) ══ -->
        <template v-if="hasNodes">
          <!-- Holdings list — de-carded: floor hairline group -->
          <view class="gh-section" style="padding: 0 2px">
            <text class="gh-section-title">{{ t.genesisHolder.holdingsLabel }}</text>
            <view :style="holdingListStyle">
              <view v-for="(h, i) in holdings" :key="h.id" class="flex items-center" :style="holdingRowStyle(i)">
                <NxIconTile tone="amber" size="l">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7z" /><path d="M5 20h14" /></svg>
                </NxIconTile>
                <view class="flex-1 min-w-0">
                  <text class="block" :style="holdingIdStyle">{{ h.id }}</text>
                  <text class="block font-mono-tabular" style="font-size: 12px; color: var(--v5-ink-3); margin-top: 2px">{{ mintedText(h.mintedAt) }}</text>
                  <text class="block font-mono-tabular" style="margin-top: 6px; font-size: 12px; color: var(--v5-brand)">{{ holdingAmountLabel }} {{ h.allocText }}</text>
                </view>
                <view v-if="showcaseOpen" class="grid place-items-center active:opacity-70" :style="holdingLinkStyle" @click="goMarketplace">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
                </view>
              </view>
            </view>
          </view>

          <!-- Perks — de-carded: floor hairline group -->
          <view class="gh-section" :style="perksWrapStyle">
            <text class="gh-section-title">{{ t.genesisHolder.perksLabel }}</text>
            <view :style="perkListStyle">
              <view v-for="(k, i) in perkKeys" :key="k" class="grid items-start" :style="perkRowStyle(i)">
                <NxIconTile :tone="PERK_TILES[k].tone" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="PERK_TILES[k].path" /></svg></NxIconTile>
                <view class="min-w-0">
                  <text class="block" :style="perkLabelStyle">{{ t.genesisHolder.perks[k].label }}</text>
                  <text class="block" :style="perkBodyStyle">{{ t.genesisHolder.perks[k].body }}</text>
                </view>
              </view>
            </view>
          </view>

          <!-- Quick actions -->
          <view v-if="showcaseOpen" class="gh-section">
            <text class="gh-section-title">{{ t.genesisHolder.actionsLabel }}</text>
            <view class="grid grid-cols-2" style="gap: 8px">
              <view :style="actionTileStyle" @click="goGenesis">
                <view class="grid place-items-center" :style="actionIconStyle('var(--v5-brand-2)')">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="21" r="1" /><circle cx="19" cy="21" r="1" /><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" /></svg>
                </view>
                <text :style="actionLabelStyle">{{ t.genesisHolder.actions.buy }}</text>
              </view>
              <view :style="actionTileStyle" @click="goMarketplace">
                <view class="grid place-items-center" :style="actionIconStyle('var(--v5-brand)')">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg>
                </view>
                <text :style="actionLabelStyle">{{ t.genesisHolder.actions.sell }}</text>
              </view>
            </view>
          </view>

          <!-- Boost CTA (state-specific label) -->
          <view v-if="config.isEnabled('stakingVisible')" class="active:scale-[0.98] text-center" :style="boostStyle" @click="goStaking">
            <text :style="boostLabelStyle">{{ dividendsOpen ? t.genesisHolder.post.boostCta : t.genesisHolder.pre.boostCta }}</text>
          </view>
        </template>

        <text v-if="hasNodes" class="block text-center" :style="noteStyle">{{ t.genesisHolder.disclosureNote }}</text>
        <text v-if="showcaseOpen && hasNodes && !dividendsOpen" class="block text-center active:opacity-70 nx-after-arrow" :style="howLinkStyle" role="button" tabindex="0" @click="goHowItWorks">{{ t.genesisHolder.pre.howLink }}</text>
      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useApp } from "@/store/app";
import { toast } from "@/store/ui";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { formatDisplayDate } from "@/lib/display-date";
import { platformDisplayText } from "@/lib/brand-copy";

import { formatGroupedAmount as formatAmount } from "@/lib/amount-display";
import { formatGenesisPrice } from "@/lib/genesis-marketplace-presentation";
import { navReset, navTo } from "@/lib/route";
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import GenesisArtwork from "@/components/genesis/genesis-artwork.vue";
import AppChassis from "@/components/app-chassis.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import StakingReadStatus from "@/components/staking/staking-read-status.vue";
import EmptyState from "@/components/empty-state.vue";
import { landFocusOnPage } from "@/composables/use-dialog-a11y";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { genesisConsumerCopyFor } from "./genesis-consumer-copy";
import { dateLocale, fmt } from "@/i18n/format";
import { useGenesis, GENESIS_EMISSION } from "@/store/genesis";
import { useGenesisConfig } from "@/store/genesis-config";
import { useConfig } from "@/store/config";
import { useGenesisSaleGate } from "@/composables/use-genesis-sale-gate";
import { remoteApiEnabled } from "@/api/runtime";
import { useGenesisPoints } from "@/store/genesis-points";
import { registerActivePageRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { currentBoundAccountScope } from "@/lib/account-scope";
import { protectedReadReady } from "@/lib/protected-read-ready";

const DAY = 86400_000;
// mock 参考价：真后台提供平台 NEX 结算价（GET /api/market），此处仅用于「≈$」参考展示（非保证）。
const NEX_REF_USDT = 0.189;

const t = useT();
const locale = useLocaleStore();
const consumerCopy = computed(() => genesisConsumerCopyFor(locale.code));
const genesis = useGenesis();
const genesisCfg = useGenesisConfig();
const showcaseOpen = computed(() => genesisCfg.showcaseState === "open");
const app = useApp();
async function loadMoreEmissionPage() {
  const cursor = genesis.emissionPage.cursor;
  if (genesis.emissionPage.busy || genesis.emissionLoading || !cursor || genesis.emissionDenied) return;
  if (Date.now() < genesis.emissionRetryNotBefore(cursor)) {
    toast.error(t.value.ui.loadMoreFailed);
    return;
  }
  const epoch = app.accountBindingEpoch;
  await genesis.loadMoreEmissions();
  if (epoch === app.accountBindingEpoch && genesis.emissionPage.error) toast.error(t.value.ui.loadMoreFailed);
}
const config = useConfig();
onShow(() => { void config.load(); });
const genesisPoints = useGenesisPoints();

const perkKeys = ["a", "c", "f"] as const;
// Perk icons: line glyphs in the shared tile (03 §3.6.1: no emoji as icons). a = UVT allowance, c = founding member, f = transferable.
const PERK_TILES = {
  a: { tone: "purple", path: "m12 3 8 4.5v9L12 21l-8-4.5v-9zM9 8.5v4a3 3 0 0 0 6 0v-4" },
  c: { tone: "sky", path: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" },
  f: { tone: "coral", path: "M7 7h13l-3-3M17 17H4l3 3" },
} as const;

const owned = computed(() => genesis.myOwned);
useAutoRecovery({
  failed: () => genesis.emissionReadFailed,
  retry: genesis.refreshEmissions,
  retryNotBefore: genesis.emissionRetryNotBefore,
  eventRead: true,
});
const holdingsReady = computed(() => {
  if (!remoteApiEnabled) return true;
  const account = currentBoundAccountScope().accountKey;
  const success = genesis.remoteAccountSuccessScope;
  return protectedReadReady(account) && genesis.remoteAccountReadState === "ready"
    && success?.accountKey === account && success.epoch === genesis.captureRemoteReadBinding().epoch;
});
const hasNodes = computed(() => holdingsReady.value && owned.value > 0);
const holderContentVisible = computed(() => hasNodes.value || (showcaseOpen.value
  && protectedReadReady(currentBoundAccountScope().accountKey)));
const holderAccountReadUnavailable = computed(() => !showcaseOpen.value && genesisCfg.readStatus !== "idle"
  && protectedReadReady(currentBoundAccountScope().accountKey)
  && genesis.remoteAccountReadState === "unavailable");
// Only a read settled for the current binding gives a result: one this page saw leave loading, or the page's own sync
// (which may join a round already under way) having finished. The unread state a new binding starts in keeps the loading
// line. The result stays while 重新加载, automatic recovery or a page show reads again, busy until the whole round (summary
// and its history read) has settled; any other settled read clears it.
const holderReadResult = ref<"failed" | "denied" | null>(null);
const holderReadSettled = ref(false);
watch(() => genesis.remoteAccountReadState, (state, previous) => { if (previous === "loading" && state !== "loading") holderReadSettled.value = true; });
watch(() => app.accountBindingEpoch, () => { holderReadSettled.value = false; });
function syncHolder() {
  const epoch = app.accountBindingEpoch;
  void genesis.syncRemote().finally(() => { if (epoch === app.accountBindingEpoch) holderReadSettled.value = true; });
}
watch([holderAccountReadUnavailable, () => genesis.remoteAccountReadState, holderReadSettled], ([unavailable, state, settled]) => {
  if (unavailable && settled) holderReadResult.value = genesis.remoteAccountReadRetryable ? "failed" : "denied";
  else if (state !== "loading") holderReadResult.value = null;
}, { immediate: true });
// A result that replaces the loading line takes focus left on the page body (03 §3.5 焦点); once a read restores the
// holdings, focus that sat in the result (its 重新加载) lands on the page instead of the body (03 §3.4 成功).
watch(() => !holderContentVisible.value && holderReadResult.value !== null, (shown, was) => {
  if (typeof document === "undefined") return;
  if (shown && !was) {
    void nextTick(() => { if (document.activeElement === document.body) document.getElementById("genesis-holder-result")?.focus({ preventScroll: true }); });
  } else if (!shown && was && document.getElementById("genesis-holder-result")?.closest(".nx-empty")?.contains(document.activeElement)) {
    landFocusOnPage(() => holderContentVisible.value);
  }
}, { flush: "sync" });
const remaining = computed(() => genesis.totalSlots - genesis.soldSlots);
const dividendsOpen = computed(() => genesis.dividendsOpen);

const { blockText } = useGenesisSaleGate();
let releaseActiveRefresh = () => {};
const holderVisible = ref(false);
watch([holderVisible, holdingsReady, () => genesisCfg.readStatus, holderContentVisible], ([visible, ready, configStatus, allowed]) => {
  if (visible && ready && configStatus !== "idle" && !allowed) void navReset("/pages/index/index");
});
useAutoRecovery({
  failed: () => remoteApiEnabled && genesis.remoteAccountReadRetryable,
  active: () => holderVisible.value,
  retry: () => genesis.syncRemote(),
  repeatMs: 30_000,
});
const readDeniedEmissions = () => genesis.refreshEmissions(true).catch(() => false);
// 页面每次露出重读配置(hydrate-once 修复;理由同 genesis.vue)。
function showHolder() {
  if (holderVisible.value) return;
  holderVisible.value = true;
  releaseActiveRefresh();
  const releaseRefresh = registerActivePageRefresh(() => genesis.syncRemote());
  const releaseEmissionPull = registerPageRecovery({
    failed: () => genesis.emissionDenied,
    pending: () => genesis.emissionDenied && genesis.emissionLoading,
    retry: readDeniedEmissions,
    quiet: () => false,
  });
  releaseActiveRefresh = () => { releaseRefresh(); releaseEmissionPull(); };
  void genesisCfg.refresh();
  syncHolder();
  if (genesis.emissionDenied) void readDeniedEmissions();
  void genesisPoints.refresh();
}
onShow(showHolder);
onMounted(showHolder);
function hideHolder() {
  holderVisible.value = false;
  releaseActiveRefresh();
}
onHide(hideHolder);
onUnmounted(hideHolder);
watch([foregroundReadAllowed, () => app.accountBindingEpoch], ([allowed, epoch], [wasAllowed, previousEpoch]) => {
  if (!allowed || !holderVisible.value) return;
  if (epoch !== previousEpoch || (!wasAllowed && genesis.remoteAccountReadState !== "ready")) void genesis.syncRemote();
  if (!wasAllowed && genesis.emissionDenied) void readDeniedEmissions();
});
const notHolderBodyText = computed(() =>
  blockText.value ?? consumerCopy.value.holderIntro,
);

// ── 上所前：额度 + 优先级（mock，backend-replaceable）──
const remoteHolderFact = computed(() => remoteApiEnabled && genesis.remoteAccountReadState !== "ready" ? null : genesis.remoteHolderEligibility);
const holderFactStale = computed(() => {
  const fact = remoteHolderFact.value;
  if (!remoteApiEnabled || !fact) return false;
  const age = Date.now() - fact.asOf;
  return age > 15 * 60_000 || age < -5 * 60_000;
});
const reasonText = (code: string): string =>
  (t.value.holderFacts.reasons as Record<string, string>)[code] ?? t.value.holderFacts.unconfirmed;
const holderFactText = computed(() => {
  const fact = remoteHolderFact.value;
  const copy = t.value.holderFacts;
  if (!fact) return genesis.remoteEligibilityError === "GENESIS_SERIES_UNAVAILABLE"
    ? t.value.genesis.marketClosed.seriesUnavailable : copy.unavailable;
  if (holderFactStale.value) return copy.stale;
  if (fact.holderStatus === "CONFIG_UNAVAILABLE") return copy.unpublished;
  if (fact.holderStatus === "NOT_EFFECTIVE") return copy.notEffective;
  if (fact.holderStatus === "NOT_ELIGIBLE") return copy.notEligible;
  const qualification = fact.qualificationReasonCodes.map(reasonText).join(" · ")
    || (fact.holderStatus === "READY" ? copy.confirmed : copy.unconfirmed);
  return fact.reservedAllocation === null ? `${qualification} · ${copy.allocationUnavailable}` : qualification;
});
const allocText = computed(() => {
  if (!remoteApiEnabled) return `${formatAmount(genesis.reservedAllocationNEX())} UVT`;
  const fact = remoteHolderFact.value;
  if (!fact || holderFactStale.value || fact.holderStatus === "CONFIG_UNAVAILABLE" || fact.holderStatus === "NOT_EFFECTIVE" || fact.holderStatus === "NOT_ELIGIBLE" || fact.reservedAllocation === null) return "-";
  return `${formatAmount(fact.reservedAllocation)} ${platformDisplayText(fact.reservedAllocationUnit)}`;
});
const priorityText = computed(() => {
  if (!remoteApiEnabled) return owned.value >= 5 ? "Top 1%" : owned.value >= 2 ? "Top 3%" : "Top 5%";
  const fact = remoteHolderFact.value;
  if (!fact || holderFactStale.value || fact.holderStatus === "CONFIG_UNAVAILABLE" || fact.holderStatus === "NOT_EFFECTIVE") return "—";
  if (fact.holderStatus === "NOT_ELIGIBLE") return t.value.holderFacts.notQualified;
  if (fact.priorityTier === "NONE") return t.value.holderFacts.notQualified;
  const tier = fact.priorityTier === "STANDARD" ? t.value.holderFacts.standard : fmt(t.value.holderFacts.topPercent, { n: fact.priorityTier.slice(4) });
  return fact.priorityRank === null ? tier : `${tier} · #${fact.priorityRank}`;
});
const poolText = computed(() => fmt(t.value.genesisHolder.pre.pointsPool, { amount: "$250.00K" }));
const leaderboard = computed(() => [
  { rank: 1, who: t.value.genesisHolder.pre.pointsYou, pts: String(Math.max(1, owned.value) * 1000), me: true },
]);
const remoteLeaderboard = computed(() => {
  const rows = genesisPoints.projection?.leaderboard ?? [];
  const currentRank = genesisPoints.projection?.currentUser.rank;
  return rows.map((row) => ({ rank: row.rank, who: row.handle, pts: row.points.toLocaleString(), me: row.rank === currentRank }));
});
const remoteCurrentUserRow = computed(() => {
  const projection = genesisPoints.projection;
  const rank = projection?.currentUser.rank;
  if (!projection || (rank !== null && rank !== undefined && remoteLeaderboard.value.some((row) => row.rank === rank))) return null;
  if (projection.currentUser.points <= 0 && projection.currentUser.holdings <= 0) return null;
  return { rank: rank ?? "—", who: t.value.genesisHolder.pre.pointsYou, pts: projection.currentUser.points.toLocaleString() };
});
const progressStageText = computed(() => remoteApiEnabled
  ? `${genesis.soldSlots.toLocaleString()} / ${genesis.totalSlots.toLocaleString()}`
  : t.value.genesisHolder.pre.progressStage);
const progressUnlockText = computed(() => remoteApiEnabled
  ? `${remaining.value.toLocaleString()} ${t.value.genesisHolder.pre.remainingUnit}`
  : t.value.genesisHolder.pre.progressUnlock);

// ── 上所后：排放快照（server-canonical mock）──
const snap = computed(() => genesis.emissionSnapshot());
const remotePaidUsdt = computed(() => genesis.remoteEmissionTotals?.paidUsdt ?? null);
const remotePendingUsdt = computed(() => genesis.remoteEmissionTotals?.pendingUsdt ?? null);
const pctText = computed(() => {
  if (!remoteApiEnabled) return Math.round(snap.value.pctReleased * 100);
  if (remotePaidUsdt.value === null || remotePendingUsdt.value === null) return "—";
  const total = remotePaidUsdt.value + remotePendingUsdt.value;
  return total > 0 ? Math.round((remotePaidUsdt.value / total) * 100) : 0;
});
const emittedText = computed(() => remoteApiEnabled
  ? remotePaidUsdt.value === null ? "—" : formatAmount(remotePaidUsdt.value)
  : formatAmount(snap.value.emittedNEX));
const lockedText = computed(() => remoteApiEnabled
  ? remotePendingUsdt.value === null ? "—" : formatAmount(remotePendingUsdt.value)
  : formatAmount(snap.value.lockedNEX));
const emissionUnit = computed(() => remoteApiEnabled ? "USDT" : "UVT");
const refUsdText = computed(() => formatAmount(snap.value.emittedNEX * NEX_REF_USDT));
const emissionDenied = computed(() => genesis.emissionDenied);
const emissionDeniedMessage = computed(() => geoPolicyUserMessage(genesis.emissionError, t.value.geoPolicy) || t.value.rewards.readDenied);
// Neither temporary (auto-recovered, R2/R3) nor refused (R4): the log cannot show rows until a later read succeeds.
const emissionUnreadable = computed(() => remoteApiEnabled && genesis.emissionError !== undefined
  && !genesis.emissionReadFailed && !emissionDenied.value);
const emissionPending = computed(() => remoteApiEnabled && emissionFeed.value.length === 0 && genesis.emissionAsOf === null);
const emissionRetained = computed(() => emissionFeed.value.length > 0 && genesis.emissionReadFailed);
const emissionFeedConfirmedEmpty = computed(() => emissionFeed.value.length === 0
  && (!remoteApiEnabled || (genesis.emissionAsOf !== null && !genesis.emissionPage.cursor)));
const emissionFeed = computed(() => {
  if (remoteApiEnabled) {
    // The payout status in user words (backend genesis emission item: PENDING → 待释放, PAID, FAILED is retried → 释放延迟).
    return genesis.remoteEmissions.map((entry) => ({
      code: entry.batchNo,
      meta: entry.paidAt ? formatDisplayDate(entry.paidAt, dateLocale()) : "",
      status: entry.status === "PAID" ? "" : entry.status === "FAILED" ? t.value.genesisHolder.post.statusDelayed : t.value.genesisHolder.post.locked,
      amt: `+${formatAmount(entry.amountUsdt)}`,
      unit: emissionUnit.value,
    }));
  }
  const daily = Math.max(1, Math.round((snap.value.emittedNEX * 0.008) || 142));
  return [
    { code: "", meta: t.value.genesisHolder.post.feedToday, status: "", amt: `+${formatAmount(daily)}`, unit: emissionUnit.value },
    { code: "", meta: t.value.genesisHolder.post.feedNext, status: "", amt: "T-18h", unit: "" },
    { code: "", meta: t.value.genesisHolder.post.feedPool, status: "", amt: `+${formatAmount(Math.round(daily * 0.27))}`, unit: emissionUnit.value },
  ];
});

// Holdings list — 席位 + 铸造日 + 预留额度（无排放数字）。
const holdings = computed(() => remoteApiEnabled ? genesis.remoteHoldings.map((holding) => ({
  id: holding.holdingNo,
  mintedAt: holding.acquiredAt,
  allocText: `${formatGenesisPrice(holding.acquiredPriceUsdt)} USDT`,
})) : mockHoldings());

function mockHoldings(): Array<{ id: string; mintedAt: number; allocText: string }> {
  const list: Array<{ id: string; mintedAt: number; allocText: string }> = [];
  const count = Math.min(owned.value, 6);
  for (let i = 0; i < count; i++) {
    const serial = genesis.ownedTokenIds[i] ?? i + 1;
    list.push({
      id: `NEX-GEN-${serial.toString().padStart(4, "0")}`,
      mintedAt: Date.now() - (142 - i * 18) * DAY,
      allocText: `${formatAmount(GENESIS_EMISSION.nominalPerNodeNEX)} UVT`,
    });
  }
  return list;
}
const holdingAmountLabel = computed(() => remoteApiEnabled
  ? t.value.genesisHolder.holdingCard.acquiredPrice
  : t.value.genesisHolder.holdingCard.allocation);

function mintedText(ms: number): string {
  return fmt(t.value.genesisHolder.holdingCard.mintedOn, { date: formatDisplayDate(ms, dateLocale()) });
}

function goGenesis() {
  if (showcaseOpen.value) navTo("/pages/genesis/genesis");
}
function goTrust() {
  navTo("/pages/trust/trust");
}
function goMarketplace() {
  navTo("/pages/genesis/marketplace");
}
function goHowItWorks() {
  navTo("/pages/genesis/how-it-works");
}
function goStaking() {
  navTo("/pages/staking/staking");
}

// ── styles ──
// De-carded hero (both pre- and post-listing): the big number sits on the page
// floor (2px optical inset); internal stat-grid divider stays as a hairline.
const heroCardStyle: CSSProperties = {
  padding: "0 2px",
};
const vipCardStyle: CSSProperties = {
  padding: "22px",
  borderRadius: "var(--v5-radius-xl)",
};
const avatarStyle: CSSProperties = {
  width: "56px",
  height: "56px",
  borderRadius: "var(--v5-radius-m)",
  background: "linear-gradient(135deg, var(--v5-genesis-gold-on-dark) 0%, #E2C97C 100%)",
  boxShadow: "0 4px 12px color-mix(in srgb, var(--v5-genesis-gold-on-dark) 25%, transparent)",
};
const heroNumStyle: CSSProperties = {
  fontFamily: "var(--font-metric)",
  fontWeight: 500,
  fontSize: "56px",
  letterSpacing: "-0.02em",
  color: "var(--v5-ink)",
  lineHeight: 1,
};
const heroNodesStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-title)",
  fontWeight: 500,
  color: "var(--v5-ink-3)",
};
const heroStatGridStyle: CSSProperties = {
  // 去线(主人 2026-08-17 全站令):总间距沿用有线时代的 10+14。
  marginTop: "var(--v5-space-6)",
  gap: "14px",
};
const serverFactsEmptyStyle: CSSProperties = {
  padding: "12px 2px",
  borderTop: "1px dashed var(--v5-border-strong)",
};
// generic section — de-carded: label + content on the page floor (2px inset)
const cardStyle: CSSProperties = {
  padding: "0 2px",
};
// listing progress
const progTrackStyle: CSSProperties = {
  marginTop: "var(--v5-space-3)",
  height: "8px",
  borderRadius: "99px",
  background: "color-mix(in srgb, var(--v5-surface-2) 70%, transparent)",
  overflow: "hidden",
};
const progFillStyle = computed<CSSProperties>(() => ({
  height: "100%",
  width: `${Math.max(0, Math.min(100, genesis.totalSlots > 0 ? (genesis.soldSlots / genesis.totalSlots) * 100 : 0))}%`,
  borderRadius: "99px",
  background: "linear-gradient(90deg, var(--v5-brand-2), var(--v5-brand))",
}));
const progMetaStyle: CSSProperties = {
  marginTop: "var(--v5-space-2)",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
const howLinkStyle: CSSProperties = {
  marginTop: "10px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-brand)",
};
// points leaderboard
const poolChipStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  padding: "2px 8px",
  borderRadius: "var(--v5-radius-full)",
  background: "var(--v5-brand-soft)",
  color: "var(--v5-brand)",
};
function rankRowStyle(isMe: boolean): CSSProperties {
  return {
    gap: "10px",
    padding: "8px 8px",
    borderRadius: "8px",
    background: isMe ? "var(--v5-brand-soft)" : "transparent",
  };
}
const rankNumStyle: CSSProperties = {
  width: "22px",
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "13px",
  color: "var(--v5-brand)",
};
const rankWhoStyle: CSSProperties = { fontSize: "var(--ui-type-list-subtitle)", color: "var(--v5-ink)" };
const rankPtsStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
const pointsNoteStyle: CSSProperties = {
  marginTop: "var(--v5-space-2)",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
// emission ring (post-listing)
const ringStyle = computed<CSSProperties>(() => ({
  width: "92px",
  height: "92px",
  borderRadius: "50%",
  // Sweeps from 0 through the registered --nx-viz-ring (nx-viz-sweep, DS-29).
  "--nx-viz-ring": typeof pctText.value === "number" ? pctText.value : 0,
  background: "conic-gradient(var(--v5-brand) calc(var(--nx-viz-ring) * 1%), color-mix(in srgb, var(--v5-surface-2) 70%, transparent) 0)",
}) as CSSProperties);
const ringInnerStyle: CSSProperties = {
  width: "70px",
  height: "70px",
  borderRadius: "50%",
  background: "var(--v5-surface)",
  textAlign: "center",
};
const refStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
// feed — de-carded: header on the floor + hairline row group
const feedListStyle: CSSProperties = { padding: "0 2px", borderTop: "1px solid var(--v5-border)" };
const feedDotStyle: CSSProperties = { width: "6px", height: "6px", borderRadius: "var(--v5-radius-full)", background: "var(--v5-brand)" };
function feedRowStyle(isLast: boolean): CSSProperties {
  return {
    paddingTop: "8px",
    paddingBottom: "8px",
    gap: "10px",
    borderBottom: isLast ? "none" : "1px solid var(--v5-border)",
  };
}
// cta / preview (empty state)
const ctaCardStyle: CSSProperties = { padding: "var(--v5-space-4)", borderRadius: "var(--v5-radius-m)", background: "var(--v5-brand-2-soft)" };
const ctaTitleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "var(--ui-type-button)",
  color: "var(--v5-ink)",
  letterSpacing: "-0.008em",
};
const ctaBodyStyle: CSSProperties = { marginTop: "3px", fontSize: "13px", color: "var(--v5-ink-3)", lineHeight: 1.4 };
// holdings
// De-carded: floor hairline group — each holding is a hairline-separated row.
const holdingListStyle: CSSProperties = { borderTop: "1px solid var(--v5-border)" };
function holdingRowStyle(i: number): CSSProperties {
  return {
    padding: "14px 0",
    gap: "var(--v5-space-3)",
    borderBottom: i < holdings.value.length - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
const holdingIdStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 600,
  color: "var(--v5-ink)",
};
const holdingLinkStyle: CSSProperties = {
  width: "44px",
  height: "44px",
  borderRadius: "var(--v5-radius-full)",
  background: "color-mix(in srgb, var(--v5-surface-2) 50%, transparent)",
  color: "var(--v5-ink-3)",
};
// perks — de-carded: label + hairline row group on the floor (2px inset)
const perksWrapStyle: CSSProperties = { padding: "0 2px" };
const perkListStyle: CSSProperties = { borderTop: "1px solid var(--v5-border)" };
function perkRowStyle(i: number): CSSProperties {
  return {
    gridTemplateColumns: "36px 1fr",
    gap: "var(--v5-space-3)",
    padding: "10px 0",
    borderBottom: i < perkKeys.length - 1 ? "1px solid var(--v5-border)" : "none",
  };
}
const perkLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "13px",
  color: "var(--v5-ink)",
  letterSpacing: "-0.008em",
};
const perkBodyStyle: CSSProperties = { fontSize: "12px", color: "var(--v5-ink-3)", marginTop: "2px", lineHeight: 1.4 };
// actions
// Quick-action tiles — filled surface-2, no border (single visual difference).
const actionTileStyle: CSSProperties = {
  borderRadius: "var(--v5-radius-m)",
  background: "var(--v5-surface-2)",
  padding: "var(--v5-space-3)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "6px",
};
function actionIconStyle(tint: string): CSSProperties {
  return {
    width: "32px",
    height: "32px",
    borderRadius: "8px",
    background: `color-mix(in srgb, ${tint} 15%, transparent)`,
    color: tint,
  };
}
const actionLabelStyle: CSSProperties = { fontSize: "12px", fontWeight: 600, color: "var(--v5-ink-2)" };
// boost cta
const boostStyle: CSSProperties = {
  marginTop: "2px",
  height: "48px",
  borderRadius: "var(--v5-radius-full)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "var(--v5-brand)",
  boxShadow: "var(--v5-spotlight-brand)",
};
const boostLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: "var(--ui-type-button-weight)",
  fontSize: "var(--ui-type-button)",
  color: "var(--v5-on-brand)",
  letterSpacing: "-0.008em",
};
const noteStyle: CSSProperties = {
  fontSize: "12px",
  color: "var(--v5-ink-3)",
  lineHeight: 1.625,
  paddingTop: "8px",
};


</script>

<style scoped>
/* C05 emission log states (03 §3.4): the retained line in the note role; still placeholder rows; the refused result in auxiliary ink. */
/* Kept rows after a failed read: the batch's retained line (warning icon and one line, as the bank top-up's .nx-bank-retained). */
.holder-feed-retained { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 8px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.holder-feed-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
/* Holder type roles (10.1; 01 §1.1.1, §1.2): field labels and eyebrows in the auxiliary-number role and ink-3 (ink-4 carries
   nothing to read; no monospace for words, 06 §6.3); notes in the note role; side-by-side facts in the statistic role at 500
   (JetBrains Mono for figures, the UI face where the value can be words); titled sections in the section-title role,
   32 above (24 at ≤374, 01 §1.3: the column already gives 12) and 12 to their content. */
.gh-label { display: block; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-note { display: block; margin-top: var(--v5-space-2); color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-alloc { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 4px; margin-top: var(--v5-space-3); color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-alloc__value { color: var(--v5-brand); font-weight: 500; font-variant-numeric: tabular-nums; }
.gh-stat { display: block; margin-top: var(--v5-space-1); color: var(--v5-ink); font: 500 var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-stat--figure { font-family: var(--font-metric); font-variant-numeric: tabular-nums; }
.gh-card-title { display: block; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-fact { display: block; margin-top: var(--v5-space-1); color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-section { margin-top: calc(var(--ui-space-section-gap) - 12px); }
.gh-section-title { display: block; margin-bottom: 12px; color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-section-title--inline { margin-bottom: 0; }
.gh-post-ring { flex: none; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.gh-post-ring__pct { color: var(--v5-ink); font: 500 var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-metric); font-variant-numeric: tabular-nums; white-space: nowrap; }
.gh-post-ring__caption { display: block; max-width: 120px; text-align: center; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }
.gh-post-amount { display: block; margin-top: 2px; color: var(--v5-ink); font: 500 var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); font-variant-numeric: tabular-nums; }
.gh-post-amount--released { color: var(--v5-brand); }
.gh-post-amount__unit { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.gh-disc { display: block; margin-top: var(--v5-space-3); color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
/* Section title role (10.1 区块标题), the unit once at its right in the auxiliary-number role over the amount column. */
.holder-feed-head { display: flex; align-items: center; gap: 6px; padding: 0 2px 12px; }
.holder-feed-head__title { flex: 1; min-width: 0; color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.holder-feed-head__unit { flex: none; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.holder-feed-row { display: flex; align-items: flex-start; gap: 12px; }
.holder-feed-row__main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.holder-feed-row__code { color: var(--v5-ink); font-size: var(--ui-type-list-title); line-height: var(--ui-type-list-title-lh); }
.holder-feed-row__meta { color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); overflow-wrap: break-word; }
.holder-feed-row__side { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.holder-feed-row__status { color: var(--v5-warning-ink); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space: nowrap; }
/* Emission rows (10.1): the row label is a content-row list title; the paid amount is the row's figure in the amount face
   (01 §1.2, 10.1 卡内主数值), brand as the one key number per row (01 §1.1.1). */
.holder-feed-label { color: var(--v5-ink); overflow-wrap: break-word; font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.holder-feed-amt { flex: none; color: var(--v5-brand); font: var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* An unknown amount is a placeholder, not the row's key number: no brand colour (01 §1.1.1). */
.holder-feed-amt--unknown { color: var(--v5-ink-3); }
.holder-feed-empty { color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
/* A refused or unreadable log: the same in-place result as the order list's (warning icon, main ink). */
.holder-feed-result { display: flex; align-items: flex-start; gap: 8px; padding: 8px 0; }
.holder-feed-result__icon { flex: none; margin-top: 2px; color: var(--v5-warning-ink); }
.holder-feed-result__text { flex: 1; min-width: 0; color: var(--v5-ink); font: 500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.holder-feed-more { display: flex; justify-content: center; padding: 14px 0 6px; }
.holder-feed-sk { height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.holder-feed-sk--label { flex: 1; max-width: 55%; }
.holder-feed-row__main > .holder-feed-sk--label { flex: none; width: 55%; margin-block: 4px; }
.holder-feed-sk--amt { width: 64px; margin-left: auto; }
.gh-empty-link { display: block; margin-top: 10px; color: var(--v5-brand); font-size: 13px; font-weight: 600; }
.gh-empty-trust { display: flex; align-items: center; min-height: 44px; color: var(--v5-brand); font-size: var(--ui-type-list-subtitle); }
.gh-chassis--owned { background-image: url("/static/img/genesis/obsidian-light.webp") !important; background-size: cover !important; background-position: center !important; }
:global(html[data-theme="dark"] .gh-chassis--owned) { background-image: url("/static/img/genesis/obsidian-dark.webp") !important; }
.gh-chassis--owned :deep(.nx-top-chrome) { background: transparent; }
.gh-surface:not(.nx-tint) { background: color-mix(in srgb, var(--v5-surface) 96%, transparent); }
.gh-surface { border-radius: var(--v5-radius-xl); padding: var(--v5-space-4); }
/* Aggregate holding artwork carries no fixed serial; account content stays live. */
.gh-hero { --gh-logo-width: 128px; position: relative; padding: var(--v5-space-3) 20px 16px; border-radius: 18px; }
.gh-hero:not(.nx-tint) { background: var(--v5-surface); }
.gh-hero-art { margin-bottom: var(--v5-space-3); border-radius:var(--ui-radius-icon); }
@media (max-width: 374px) { .gh-hero { --gh-logo-width: 104px; padding-inline: 16px; } }
</style>

<style scoped>
.gh-empty-card { margin-top:3px; padding:28px 20px 24px!important; border-radius:var(--ui-radius-surface)!important; border:1.5px dashed var(--v5-border-strong); background:color-mix(in srgb,var(--v5-ink) 3%,transparent)!important; text-align:center; }
.gh-empty-card > view { flex-direction:column; gap:0!important; }
.gh-empty-card > view > view:nth-child(2) { margin-top:14px; }
.gh-empty-card > view > view:nth-child(2) > text:first-child { font:600 16px/22px var(--font-v5)!important; }
.gh-empty-card > view > view:nth-child(2) > text:nth-child(2) { margin-top:var(--v5-space-1)!important; font:400 13px/20px var(--font-v5)!important; }
.gh-empty-card > view > svg, .gh-empty-card > view > .nx-native-svg { display:none; }
.gh-empty-card .gh-empty-link { display:block; margin-top:14px; color:var(--v5-genesis-gold); font:500 13px/18px var(--font-v5); }
.gh-empty-facts { padding:var(--v5-space-4)!important; border:0!important; border-radius:var(--ui-radius-surface); background:var(--v5-surface); }
.gh-empty-facts > view { margin-top:14px!important; padding:14px 16px; border-radius:14px; gap:0!important; background:color-mix(in srgb,var(--v5-ink) 4%,transparent); box-shadow:inset 0 2px 8px color-mix(in srgb,var(--v5-bg) 45%,transparent), inset 0 0 0 1px var(--v5-border); }
.gh-empty-facts > view > view + view { border-left:1px solid var(--v5-border); padding-left:16px; }
.gh-empty-disclosure { margin:var(--v5-space-2) 12px 0; text-align:center; color:var(--v5-ink-3); font-size:12px; line-height:18px; }
.gh-empty-disclosure .gh-empty-trust { margin-top:-3px; min-height:44px; display:flex; justify-content:center; align-items:center; color:var(--v5-ink-3); font-size:13px; font-weight:500; }
/* VIP card: tinted genesis gold (it used to come from a gold corner glow). */
.gh-hero.nx-tint { --nx-tint: var(--v5-genesis-gold-on-dark); }
</style>
