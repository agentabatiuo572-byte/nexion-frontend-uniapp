<template>
  <AppChassis active="home">
    <view class="home-overview">
      <view class="home-earnings-cluster" data-home-section="earnings">
        <GreetingHeader />
        <TechMoneyCard />
      </view>
      <DailyCheckInRow />
      <!-- #ifdef H5 -->
      <view v-if="auth.isAuthenticated" class="phone-policy-notice" role="status" data-testid="home-app-download-banner">
        <NxIconTile class="phone-policy-icon" tone="sky" size="s"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="2" width="13" height="20" rx="3" /><path d="M12 7v7m-3-3 3 3 3-3M10.5 18.5h3" /></svg></NxIconTile>
        <view class="phone-policy-copy-box"><text class="phone-policy-copy">{{ t.phonePolicy.webNotice }}</text><view class="phone-policy-copy-gauge" aria-hidden="true"><text v-for="(half, index) in noticeHalves" :key="index" class="phone-policy-copy-gauge__line">{{ half }}</text></view></view>
        <view class="phone-policy-action" role="button" tabindex="0" @click="goAppDownload" @keydown.enter.prevent="goAppDownload" @keydown.space.prevent="goAppDownload"><text class="phone-policy-pill nx-frosted-button">{{ t.phonePolicy.download }}</text></view>
      </view>
      <!-- #endif -->
      <HomeBenefits />
      <!-- A refused trial state read (R4, review T04): the result where the trial's card would be, not a silent gap. -->
      <TrialStateDenied v-if="trialStateReadDenial" :cause="trialStateReadDenial" />
      <HomeActionList ref="homeActions" />
      <MyFleetSection />
      <PromotionEntry v-if="homePromotions.length || homePromotionStatus === 'unavailable'" :unavailable="homePromotionStatus === 'unavailable'" mode="home" :activities="homePromotions" />
      <view v-else-if="!homePromotionRead && (homePromotionStatus === 'idle' || homePromotionStatus === 'loading')" class="home-promotion-skeleton" role="status" aria-busy="true" :aria-label="t.coreReview.loadingOffers"><view /><view /></view>
      <LiveFeedCard />
      <OnGridSection ref="homeGrid" />
      <DoTheMathCard />
      <MarketBoardCard />
      <TrustChipWall ref="homeTrust" />
    </view>
  </AppChassis>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { onShow, onHide, onLoad } from '@/composables/use-tab-page-lifecycle';
import { useAutoRecovery } from '@/composables/use-auto-recovery';
import { isReadRefusal, isTransientReadFailure } from '@/lib/remote-read-failure';
import { useTrialStatePermissionRecovery } from '@/composables/use-trial-presentation';
import AppChassis from '@/components/tab-page-frame.vue';
import GreetingHeader from '@/components/home/greeting-header.vue';
import TechMoneyCard from '@/components/home/tech-money-card.vue';
import DailyCheckInRow from '@/components/home/daily-check-in-row.vue';
import HomeActionList from '@/components/home/action-list.vue';
import MyFleetSection from '@/components/home/my-fleet-section.vue';
import PromotionEntry from '@/components/promotion/promotion-entry.vue';
import HomeBenefits from '@/components/home/home-benefits.vue';
import TrialStateDenied from '@/components/trial/trial-state-denied.vue';
import LiveFeedCard from '@/components/home/live-feed-card.vue';
import OnGridSection from '@/components/home/on-grid-section.vue';
import DoTheMathCard from '@/components/home/do-the-math-card.vue';
import MarketBoardCard from '@/components/home/market-board-card.vue';
import TrustChipWall from '@/components/home/trust-chip-wall.vue';
import NxIconTile from '@/components/ui/nx-icon-tile.vue';
import { useT } from '@/i18n/use-t';
import { useLocaleStore } from '@/store/locale';
import { useConfig } from '@/store/config';
import { useApp } from '@/store/app';
import { useFreeTrial } from '@/store/free-trial';
import { useTrialClaimSheet } from '@/store/trial-claim-sheet';
import { remoteApiEnabled, sessionVault } from '@/api/runtime';
import type { PublicPromotion } from '@/api/promotion-contracts';
import { createPromotionReadFence, isPromotionActive } from '@/lib/promotion-entry';
import { homePromotionsRetryNotBefore, readHomePromotions } from '@/store/home-promotions';
import { hasVisiblePullRefresh, registerActivePageRefresh } from '@/lib/active-page-refresh';
import { useNexFaucet } from '@/store/nex-faucet';
import { useProfile } from '@/store/profile';
import { useVoucher } from '@/store/voucher';
import { revalidateProductCatalog, settleProductCatalogRefresh } from '@/store/product-catalog';
import { useBoundAccountRead } from '@/composables/use-bound-account-read';
import { foregroundReadAllowed } from '@/lib/foreground-read';
import { useTabFirstLoad } from '@/lib/tab-first-load';
import { navTo } from '@/lib/route';
// #ifdef H5
import { useAuth } from '@/store/auth';
// #endif
const t = useT(), locale = useLocaleStore(), config = useConfig(), app = useApp();
// The download notice split at the line-break point nearest its middle (a space, or after CJK punctuation since the copy
// keeps CJK words whole): the two halves are the lines of the layout gauge below.
const noticeHalves = computed(() => {
  const text = t.value.phonePolicy.webNotice, mid = text.length / 2;
  let cut = Math.round(mid);
  for (let i = 1; i < text.length; i++) {
    if (/[\s，、。；：！？]/.test(text[i - 1]) && Math.abs(i - mid) < Math.abs(cut - mid)) cut = i;
  }
  return [text.slice(0, cut).trim(), text.slice(cut).trim()];
});
const trial = useFreeTrial(), trialSheet = useTrialClaimSheet();
const faucet = useNexFaucet();
useAutoRecovery({
  active: () => !trialSheet.open,
  failed: () => remoteApiEnabled && trial.lastReadFailed && !trial.stateReadDenied && !trial.authorityResultUnknown,
  retry: () => trial.refreshRemote(),
  retryNotBefore: trial.stateRetryNotBefore,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
});
// Failed reads join the page's recovery during pull, foreground and reconnect.
const readVisibleTrial = () => trial.lastReadFailed || trialSheet.open ? undefined : trial.refreshVisible();
// #ifdef H5
const auth = useAuth();
function goAppDownload() { navTo('/pages/register/success?download=1'); }
// #endif
const homePromotions = ref<PublicPromotion[]>([]);
const homePromotionStatus = ref<'idle'|'loading'|'ready'|'error'|'unavailable'>('idle');
const homePromotionRead=ref(false);
const promotionScope = () => `${app.accountKey}:${app.accountBindingEpoch}:${locale.code}`;
const promotionRetryNotBefore = () => homePromotionsRetryNotBefore(promotionScope(), !!sessionVault.read());
const fence = createPromotionReadFence();
const visible = ref(false);
useBoundAccountRead({ visible, perVisit: true, read: () => app.ensureHomeTruth() });
const trialStateReadDenial = useTrialStatePermissionRecovery(() => visible.value);
defineExpose({ trialStateReadDenial });
useAutoRecovery({
  active: () => visible.value,
  failed: () => remoteApiEnabled && homePromotionStatus.value === 'error',
  retry: () => refresh(), retryNotBefore: promotionRetryNotBefore, pullManagedByPage: true,
});
let pendingTicket:number|null=null;
let releaseActiveRefresh = () => {};
const homeActions = ref<{ refresh: (pull?: boolean) => Promise<boolean | undefined> } | null>(null);
const homeGrid = ref<{ refresh: () => Promise<unknown> } | null>(null);
const homeTrust = ref<{ refresh: () => Promise<unknown> } | null>(null);
useTabFirstLoad(visible, async current => {
  await Promise.allSettled([
    readVisibleTrial(),
    faucet.ensureRemote(10_000), useProfile().ensureAvatar(),
    useVoucher().revalidateRemote(), config.revalidate(), homeActions.value?.refresh(),
    (async () => {
      const ready = await settleProductCatalogRefresh(revalidateProductCatalog());
      if (ready && current()) await app.ensureRemoteFleet();
    })(),
  ]);
});
async function refreshVisibleHome() {
  if (!visible.value) return;
  fence.invalidate(); pendingTicket = null;
  const account = app.accountKey, epoch = app.accountBindingEpoch;
  const [orders] = await Promise.allSettled([
    homeActions.value?.refresh(true),
    refresh(), app.ensureHomeTruth(), app.ensureRemoteFleet(),
    readVisibleTrial(),
    faucet.remoteReadRetryable || faucet.remoteReadDenial ? undefined : faucet.ensureRemote(),
    useProfile().ensureAvatar(),
    homeGrid.value?.refresh(), homeTrust.value?.refresh(),
  ]);
  if (visible.value && account === app.accountKey && epoch === app.accountBindingEpoch
    && (orders.status === "rejected" || orders.value === false)) throw new Error("HOME_ORDER_PULL_UNAVAILABLE");
}
async function refresh(passive=false) {
  if (!visible.value || !foregroundReadAllowed() || Date.now() < promotionRetryNotBefore()) return;
  if(pendingTicket!==null&&fence.current(pendingTicket))return;
  const ticket = fence.next(), scope = promotionScope();
  pendingTicket=ticket;
  if (homePromotionStatus.value !== 'error') homePromotionStatus.value = 'loading';
  void config.revalidate();
  if (!remoteApiEnabled) { homePromotions.value = []; homePromotionStatus.value = 'ready'; return; }
  try {
    const response = await readHomePromotions(scope, !!sessionVault.read(), !passive);
    if (!fence.current(ticket) || scope !== `${app.accountKey}:${app.accountBindingEpoch}:${locale.code}`) return;
    homePromotions.value = response.items.filter(activity => isPromotionActive(activity) && activity.placement === 'home.purchase-promotion');
    homePromotionStatus.value = 'ready';
    homePromotionRead.value=true;
  } catch (cause) {
    if (fence.current(ticket) && scope === `${app.accountKey}:${app.accountBindingEpoch}:${locale.code}`) {
      if (!isTransientReadFailure(cause)) { homePromotions.value = []; homePromotionRead.value = false; }
      homePromotionStatus.value = isReadRefusal(cause) ? 'unavailable' : 'error';
    }
  } finally {if(pendingTicket===ticket)pendingTicket=null;}
}
onShow(() => { visible.value = true; releaseActiveRefresh(); releaseActiveRefresh = registerActivePageRefresh(refreshVisibleHome); app.setTaskReadPageVisible("home", true); void refresh(true); void readVisibleTrial(); });
onHide(() => { releaseActiveRefresh(); visible.value = false; app.setTaskReadPageVisible("home", false); });
onUnmounted(() => { releaseActiveRefresh(); visible.value = false; app.setTaskReadPageVisible("home", false); fence.invalidate(); });
onLoad(() => locale.ensureSystemDetected());
watch(() => [app.accountKey, app.accountBindingEpoch, locale.code], () => { fence.invalidate(); homePromotions.value = []; homePromotionRead.value=false;void refresh(true); },{flush:'sync'});
</script>
<style scoped>
.home-overview { display: flex; flex-direction: column; gap: 20px; padding: 12px 16px 16px; color: var(--v5-ink); }
.home-earnings-cluster { display: flex; flex-direction: column; }
/* The glass check-in sits 28px under the earnings line, over the hero's floor glow. */
.home-overview > .daily-check-in-row { margin-top:8px; }
.home-promotion-skeleton { min-height:180px;box-sizing:border-box;padding:20px;border-radius:22px;background:var(--v5-surface);border:1px solid var(--v5-border); }
.home-promotion-skeleton > view { width:70%;height:18px;margin-bottom:14px;border-radius:8px;background:var(--v5-surface-2); }
.home-promotion-skeleton > view + view { width:45%;height:44px;margin-top:36px; }
/* Download reminder: one compact strip in the plain content-card material — sky icon block, one message, brand glass S.
   Long languages drop the button to its own right-aligned line instead of squeezing the message. */
.phone-policy-notice { display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px; box-sizing: border-box; min-height: 56px; padding: 5px 6px 5px 12px; border-radius: 18px; background: var(--v5-surface); border: 1px solid var(--v5-border); box-shadow: var(--v5-glass-shadow); }
/* Icon: the shared raised tile, sky (01 §1.3 NxIconTile), list-row size. */
/* Text beside a button (03 §3.6.1 卡片里文字＋按钮). The copy's flex basis is a hidden gauge: the message's two halves, split
   at the break point nearest the middle, each on one unwrapped line (same font size as the copy, so a browser minimum font
   size cannot inflate it). The button stays beside the copy only where both halves fit the space left, which means the
   message wraps to at most two lines there; otherwise the button drops to its own line at the bottom right and the copy
   takes the full width above it. The visible copy adds nothing to the intrinsic width. */
.phone-policy-copy-box { flex: 1 1 auto; min-width: 0; max-width: calc(100% - 42px); display: grid; }
.phone-policy-copy-box > .phone-policy-copy, .phone-policy-copy-box > .phone-policy-copy-gauge { grid-area: 1 / 1; }
.phone-policy-copy { width: 0; min-width: 100%; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink); word-break: keep-all; overflow-wrap: break-word; }
.phone-policy-copy-gauge { display: flex; flex-direction: column; height: 0; overflow: hidden; visibility: hidden; }
.phone-policy-copy-gauge__line { font: var(--ui-type-description-weight) var(--ui-type-description)/0 var(--font-v5); white-space: nowrap; word-break: keep-all; }
.phone-policy-action { flex: none; display: flex; margin-left: auto; align-items: center; min-height: 44px; border-radius: var(--v5-radius-full); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.phone-policy-action:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.phone-policy-pill { --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent); --ui-button-ink: var(--v5-brand); --ui-button-solid: color-mix(in srgb, var(--v5-brand) 12%, var(--v5-surface)); display: inline-flex; align-items: center; min-height: 32px; box-sizing: border-box; padding: 7px 12px; border-radius: var(--v5-radius-full); font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); white-space: nowrap; transition: transform 200ms ease; }
.phone-policy-action:active .phone-policy-pill { transform: scale(.97); transition-duration: 100ms; }
@media (prefers-reduced-motion: reduce) { .phone-policy-action:active .phone-policy-pill { transform: none; } }
</style>
