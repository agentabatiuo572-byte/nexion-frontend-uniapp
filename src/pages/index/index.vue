<template>
  <AppChassis active="home">
    <view class="home-overview">
      <view class="home-earnings-cluster" data-home-section="earnings">
        <GreetingHeader />
        <TechMoneyCard />
      </view>
      <DailyCheckInRow />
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
import { onUnmounted, ref, watch } from 'vue';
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
const t = useT(), locale = useLocaleStore(), config = useConfig(), app = useApp();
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
</style>
