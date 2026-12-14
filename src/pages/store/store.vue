<!-- Live catalogue, voucher benefits and upgrade recommendations; pricing and eligibility remain store-owned. -->
<template>
  <AppChassis active="store">
    <CardStagger class="store-content">
      <template v-if="!publicOnly">
        <view v-if="voucherContext.voucherId" class="promotion promotion-flat"><text class="promotion-title">{{ t.promotion.eventVoucher }}</text><text class="promotion-copy">{{ t.promotion.eventVoucherTerms }}</text></view>
        <LoopScope v-if="voucherOffers.length&&!voucherContext.voucherId" class="store-voucher-ticket" data-testid="store-voucher-ticket" role="button" tabindex="0" @click="openStoreVouchers" @keydown.enter.prevent="openStoreVouchers" @keydown.space.prevent="openStoreVouchers">
          <view class="store-voucher-ticket__value"><text v-if="voucherBenefit.amount != null" class="store-voucher-ticket__currency">$</text><text>{{ voucherBenefit.amount != null ? fmtMoney(voucherBenefit.amount).replace(/^\$/, '').replace(/\.00$/, '') : voucherBenefit.percent != null ? voucherBenefit.percent + '%' : '–' }}</text></view>
          <view class="store-voucher-ticket__rule" aria-hidden="true" />
          <view class="store-voucher-ticket__copy"><text class="store-voucher-ticket__title">{{ auditCopy.voucherShort }} · {{ fmt(auditCopy.voucherShortCount,{n:voucherOffers.length}) }}</text><view class="store-voucher-ticket__hint"><view v-if="voucherBenefit.amount == null">{{ auditCopy.voucherDiscount }}</view><view>{{ voucherClaimHint ? auditCopy.claimToUse : auditCopy.autoApplyVoucher }}</view></view></view>
          <image class="store-voucher-ticket__art" src="/static/img/home-glass-20260928/coupon.webp" mode="aspectFit" aria-hidden="true" />
        </LoopScope>
        <PromotionEntry v-if="!voucherContext.voucherId" class="store-campaign" mode="home" tinted />
        <UpgradeSpotlight v-if="upgrade&&!voucherContext.voucherId" :base="upgrade.base" :base-image-url="upgradeBaseImageUrl" :base-daily-range="upgradeBaseDailyRange" :target="upgrade.target" />
        <template v-if="!voucherContext.voucherId">
          <StoreHero :multiplier="yieldAuthority.multiplier" />
          <ClusterLadder :authority="yieldAuthority" :owned="ownedHardware" :owned-series="ownedCatalogSeries" />
          <VsPhoneHero :authority="yieldAuthority" />
          <TradeinWindowBanner v-if="app.remoteFleetHasSnapshot && !app.deviceControlRestricted" />
        </template>
      </template>

      <view v-if="publicOnly" class="promotion" data-testid="promotion-public-store">
        <view v-if="voucherContext.voucherId" class="promotion-action primary" role="button" tabindex="0" @click="navTo('/pages/login/login?return='+encodeURIComponent(promotionStoreHref(undefined,voucherContext)))"><text>{{ t.promotion.signIn }}</text></view>
      </view>
      <template v-else>

      <!-- Sprint 2 finale — phase + legacy-ownership trade-in window -->


      <!-- Goal-recommendation context (BUG 71). Arriving from an earning goal
           carries `focus`; the card locates the recommended SKU instead of
           silently featuring the generic first product, and names the change
           when the recommendation is no longer purchasable. -->
      <view v-if="focusProductId" data-testid="store-goal-focus" class="rounded-2xl" :style="goalFocusCardStyle">
        <text class="block" :style="goalFocusTitleStyle">{{ t.store.goalFocusTitle }}</text>
        <text class="block mt-1" :style="goalFocusBodyStyle">{{ goalFocusBody }}</text>

      </view>

      <!-- Server mode has no seeded purchase inventory. Keep the live catalog
           state visible so a malformed or empty response cannot hide every CTA. -->
      <view class="nx-glass-card" v-if="catalogStatus === 'loading' && !catalogHasProducts" data-testid="store-catalog-loading" :style="catalogStateStyle">
        <text class="block" :style="catalogStateTitleStyle">{{ t.store.catalogLoadingTitle }}</text>
        <text class="block mt-1" :style="catalogStateBodyStyle">{{ t.store.catalogLoadingBody }}</text>
      </view>
      <view v-else-if="catalogStatus === 'error' && !catalogHasProducts" class="nx-glass-card" :style="catalogStateStyle"><text class="block" :style="catalogStateTitleStyle">{{ t.store.allProducts }}</text><text class="block mt-1" :style="catalogStateBodyStyle">—</text></view>
      <view class="nx-glass-card" v-if="catalogStatus === 'ready' && !catalogHasProducts" data-testid="store-catalog-empty" :style="catalogStateStyle">
        <text class="block" :style="catalogStateTitleStyle">{{ t.store.catalogEmptyTitle }}</text>
        <text class="block mt-1" :style="catalogStateBodyStyle">{{ t.store.catalogEmptyBody }}</text>
      </view>
      <NxSection v-if="catalogHasProducts" class="store-catalogue" :title="t.store.allProducts" :meta="String(unlockedProducts.length)">
        <view class="store-product-grid">
          <ProductCard v-for="p in catalogProducts" :key="p.id" :product="p" :voucher-context="voucherContext" compact />
        </view>
        <text class="store-estimate-note">{{ t.store.cardEstimateNote }}</text>
      </NxSection>

      <!-- Bundle entry card (board B): after the on-sale grid and before Genesis, shown whatever the catalogue state;
           signed out and voucher arrivals do not show it (unchanged). -->
      <BundleEntryCard v-if="!publicOnly && !voucherContext.voucherId" :unavailable="!!bundlePolicy.denied.value" :tiers="bundleTiers" :products="bundleHardware" :selected="bundleSelectedProducts" />

      <NxListGroup v-if="genesisCfg.showcaseState !== 'hidden' || (catalogHasProducts && lockedProducts.length)" class="store-more">
        <NxListRow v-if="genesisCfg.showcaseState !== 'hidden'" :title="t.store.secGenesis" :subtitle="t.store.genesisCardPerks" :disabled="genesisTeaser" :aria-label="genesisTeaser ? `${t.store.secGenesis} · ${auditCopy.comingSoon}` : t.store.secGenesis" @click="navTo('/pages/genesis/genesis')"><template #leading><view class="store-more__icon store-more__icon--gold"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="m2 8 4 10h12l4-10-5 3-5-7-5 7z" /></svg></view></template><template #trailing><NxTag v-if="genesisTeaser" tone="unavailable" :label="auditCopy.comingSoon" /></template></NxListRow>
        <NxListRow v-if="catalogHasProducts && lockedProducts.length" :title="t.store.secComingSoon" :subtitle="lockedProducts.map(p => p.name).join(' · ')" :value="comingSoonOpen ? auditCopy.collapse : auditCopy.expand" :disclosure="comingSoonOpen ? 'open' : 'closed'" @click="comingSoonOpen = !comingSoonOpen"><template #leading><view class="store-more__icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></view></template></NxListRow>
      </NxListGroup>
      <view v-if="catalogHasProducts && comingSoonOpen && lockedProducts.length" class="store-locked-list"><LockedProductCard v-for="p in lockedProducts" :key="p.id" :product="p" /></view>

      <!-- 《02》§7:Mono 仅限 <5 词短标签/数字;这是 8 词促销 callout 整句,改正文字体 -->
      <text class="store-footer">{{ t.store.pageFooter }}</text>
      </template>
    </CardStagger>
  </AppChassis>
</template>

<script setup lang="ts">
import { readTabSnapshot } from "@/lib/tab-first-screen-snapshot";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { useBundleDiscountPolicy } from "@/composables/use-bundle-discount-policy";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { onUnmounted, ref, computed, nextTick, onMounted, watch, type CSSProperties } from "vue";
import AppChassis from "@/components/tab-page-frame.vue";
import CardStagger from "@/components/card-stagger.vue";
import UpgradeSpotlight from "@/components/store/upgrade-spotlight.vue";
// The voucher ticket is a LoopScope: its art bobs only while the ticket is on screen and the page is shown.
import LoopScope from "@/components/loop-scope.vue";
import ProductCard from "@/components/store/product-card.vue";
import { useStoreTrialCreditRead } from "@/composables/use-trial-credit-option";
import BundleEntryCard from "@/components/store/bundle-entry-card.vue";
import { useCart } from "@/store/cart";
import { isBundleHardwareAvailable } from "@/store/bundle-catalog-guard";
import PromotionEntry from '@/components/promotion/promotion-entry.vue';
import { promotionStoreHref,voucherEntryContext,type VoucherEntryContext } from '@/lib/promotion-entry';
import { useLocaleStore } from '@/store/locale';
import { navTo,takeNavigationQuery } from '@/lib/route';
import LockedProductCard from "@/components/store/locked-product-card.vue";
import { onHide, onLoad, onShow } from "@/composables/use-tab-page-lifecycle";
import { useGenesisConfig } from "@/store/genesis-config";
import { useGenesis } from "@/store/genesis";
import { useT } from "@/i18n/use-t";
import { fmt, fmtMoney } from "@/i18n/format";
import { useAuditUiCopy } from "@/i18n/audit-ui";
import { useVoucher } from "@/store/voucher";
import { useVoucherClaimSheet } from "@/store/voucher-claim-sheet";
import { voucherBenefitSummary } from "@/lib/voucher-benefit-summary";
import { voucherSupportsSurface } from "@/lib/voucher-sheet-authority";
import NxSection from "@/components/ui/nx-section.vue";
import NxListGroup from "@/components/ui/nx-list-group.vue";
import NxListRow from "@/components/ui/nx-list-row.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { PRODUCTS, type Product } from "@/mock/products";
import { productCatalogState, productCatalogPresentation, productCatalogDisplayProof, refreshProductCatalog, revalidateProductCatalog } from "@/store/product-catalog";
import { ensureServerProductPhase, refreshServerProductPhase } from "@/store/server-product-phase";
import { useProductPhase } from "@/composables/use-product-phase";
import { isProductAvailable, isProductReleased, productOutOfStock } from "@/store/product-availability";
import { useEarnConfig } from "@/store/earn-config";
import { buildStoreYieldAuthority } from "@/lib/store-yield-authority";
import StoreHero from "@/components/store/store-hero.vue";
import ClusterLadder from "@/components/store/cluster-ladder.vue";
import VsPhoneHero from "@/components/store/vs-phone-hero.vue";
import TradeinWindowBanner from "@/components/store/tradein-window-banner.vue";
import { resolveStoreGoalFocus } from "@/lib/store-goal-focus";
import { productPublishedDailyUsdtRange } from "@/lib/product-estimates";
import { isOrdinaryActiveDevice } from "@/lib/device-slot-policy";
import { highestOwnedHardware, storeUpgrade } from "@/lib/store-upgrade";
import { findDeviceCatalogProduct } from "@/lib/product-media";
import { useApp } from "@/store/app";
import { dayOnePageObservationApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { reportDayOnePageObservation } from "@/lib/day-one-page-observation";
import { behaviorTracker, createStoreViewEvent } from "@/services/behavior-analytics";

const t = useT();
const auditCopy = useAuditUiCopy(), voucher = useVoucher(), comingSoonOpen = ref(false);
const voucherClaimSheet = useVoucherClaimSheet();
const app = useApp();
const locale=useLocaleStore();
const voucherContext=ref<VoucherEntryContext>({});
const publicOnly=computed(()=>{void app.accountKey;void app.accountBindingEpoch;return !sessionVault.read();});
function readPromotionQuery(query:Record<string,string|undefined>){
  voucherContext.value=voucherEntryContext(query);
  // An older link to an activity's products opens that activity's page; the store no longer filters by activity.
  if(query.scope!=='all'&&!voucherContext.value.voucherId&&query.activityId?.trim())void navTo(promotionStoreHref(query.activityId.trim()));
}
// The fleet store clears this flag on every account binding. Retained devices
// are presentation only and never supply purchase eligibility.
const ownedDevices = computed(() => app.remoteFleetHasSnapshot ? app.visibleDevices : []);
const ownedHardware = computed(() => highestOwnedHardware(ownedDevices.value));
const genesisCfg = useGenesisConfig();
const genesisTeaser = computed(() => genesisCfg.showcaseState === "teaser");
const genesis = useGenesis();
const earnConfig = useEarnConfig();
// Goal-recommendation landing context (BUG 71). `focus` is the SKU the earning
// goal recommended; `focusName` is its server display name, carried so the
// change explanation can still name a recommendation that is no longer in the
// purchasable catalog. Absent query → the store behaves exactly as before.
// Declared before the lifecycle hooks below: onHide/onUnmounted clear this
// arrival context, and a callback that runs before the declaration is
// evaluated would read the binding in its temporal dead zone.
const focusProductId = ref("");
const focusProductName = ref("");
const storePageVisible = ref(false);
let storeObservationEpoch = 0;
let storeViewReportedScope = "";
let storeViewAttempt: { scopeKey: string; userId: number; event: ReturnType<typeof createStoreViewEvent>; tries: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
let releaseActiveRefresh = () => {};
// Trial-credit list for the cards' 「可用试用抵扣金」 tag: one read per visit, shared with the detail page (PLAN §2.3).
const trialCreditReadVisible = ref(false);
const trialCreditRead = useStoreTrialCreditRead(() => trialCreditReadVisible.value && !publicOnly.value);
async function refreshVisibleStore() {
  if (!storePageVisible.value) return;
  if (publicOnly.value) return;
  await Promise.allSettled([
    voucher.remoteStatus === "error" && !voucher.remoteDenial ? voucher.retryRemoteRead() : voucher.revalidateRemote(),
    genesis.ensureSummary(), genesisCfg.ensure(),
    refreshServerProductPhase(true),
    revalidateProductCatalog(), phoneTierReadFailed() ? undefined : earnConfig.ensure(), app.ensureRemoteFleet(),
    bundlePolicy.retryable.value ? undefined : bundlePolicy.refresh(), trialCreditRead.refresh(),
  ]);
}
useBoundAccountRead({
  visible: storePageVisible,
  enabled: () => !publicOnly.value,
  perVisit: true,
  read: () => {
    void genesisCfg.ensure();
    void voucher.revalidateRemote();
    // G4's public state owns supply independently of the configuration fields.
    // Re-read it whenever the store becomes visible so a prior failed 0/0
    // bootstrap can recover without an account rebind or a Genesis-detail visit.
    void genesis.ensureSummary();
    void ensureServerProductPhase();
    void revalidateProductCatalog();
    void earnConfig.ensure();
    void observeDayOneStorePage();
  },
});
// 🔴 商城页渲染创世尊享卡(受闸 CTA + 上架开关),必须跟着重读(独立验收 P1)。
//   注意 `showcaseEnabled` 由 false→true 时卡片本身不挂载,composable 的 onMounted 够不着,
//   只有页面级 onShow 能把它翻回来。
onShow(() => {
  const pending=takeNavigationQuery('/pages/store/store');
  if(pending){const query=new URLSearchParams(pending),values:Record<string,string>={};query.forEach((value,key)=>{values[key]=value;});readPromotionQuery(values);}
  storePageVisible.value = true;
  trialCreditReadVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(refreshVisibleStore);
});
onHide(() => {
  releaseActiveRefresh();
  storePageVisible.value = false;
  trialCreditReadVisible.value = false;
  storeObservationEpoch += 1;
  storeViewReportedScope = "";
  if (storeViewAttempt?.timer) clearTimeout(storeViewAttempt.timer);
  storeViewAttempt = null;
  // The goal-recommendation context belongs to the arrival from the earning
  // goal, not to the tab. A tab switch or a detail push must not keep claiming
  // "your goal sent you here" on the next look at an unrelated store visit.
  focusProductId.value = "";
  focusProductName.value = "";
});
onUnmounted(() => {
  releaseActiveRefresh();
  storePageVisible.value = false;
  storeObservationEpoch += 1;
  storeViewReportedScope = "";
  if (storeViewAttempt?.timer) clearTimeout(storeViewAttempt.timer);
  storeViewAttempt = null;
  focusProductId.value = "";
  focusProductName.value = "";
});
const phase = useProductPhase();

// Only the mock phase override needs client hydration. Published remote data
// is already readable in setup, including a prefetched catalog and phase.
const mounted = ref(remoteApiEnabled);
onMounted(() => {
  mounted.value = true;
});

// `PRODUCTS` is deliberately a compatibility array for legacy consumers. Its
// server replacement is not itself reactive, so make the catalog state an
// explicit computed dependency. When the authoritative response reaches ready,
// these computed listings run again against the new array.
const catalogStatus = computed(() => productCatalogState.status);
async function observeDayOneStorePage(): Promise<void> {
  if (!remoteApiEnabled || !storePageVisible.value || catalogStatus.value !== "ready") return;
  const scope = captureAccountScope();
  const pageEpoch = storeObservationEpoch;
  await nextTick();
  const session = sessionVault.read();
  if (!storePageVisible.value || pageEpoch !== storeObservationEpoch || catalogStatus.value !== "ready"
    || !isCurrentAccountScope(scope) || !session) return;
  const viewScope = `${pageEpoch}:${scope.accountKey}:${scope.epoch}`;
  if (storeViewReportedScope !== viewScope && storeViewAttempt?.scopeKey !== viewScope) {
    if (storeViewAttempt?.timer) clearTimeout(storeViewAttempt.timer);
    const attempt = { scopeKey: viewScope, userId: session.user.userId, event: createStoreViewEvent(), tries: 0, timer: null as ReturnType<typeof setTimeout> | null };
    storeViewAttempt = attempt;
    const send = async (): Promise<void> => {
      if (storeViewAttempt !== attempt || !storePageVisible.value || pageEpoch !== storeObservationEpoch
        || !isCurrentAccountScope(scope) || sessionVault.read()?.user.userId !== attempt.userId) return;
      attempt.tries += 1;
      const recorded = await behaviorTracker.viewStore(attempt.event);
      if (storeViewAttempt !== attempt || !storePageVisible.value || pageEpoch !== storeObservationEpoch
        || !isCurrentAccountScope(scope) || sessionVault.read()?.user.userId !== attempt.userId) return;
      if (recorded) {
        storeViewReportedScope = viewScope;
        storeViewAttempt = null;
      } else if (attempt.tries < 3) {
        attempt.timer = setTimeout(() => { attempt.timer = null; void send(); }, attempt.tries * 1000);
      }
    };
    void send();
  }
  void reportDayOnePageObservation("visit_store", {
    scope,
    session,
    visible: () => storePageVisible.value && pageEpoch === storeObservationEpoch,
    isCurrent: isCurrentAccountScope,
    submit: () => dayOnePageObservationApi.storePage(),
  });
}
watch(catalogStatus, () => {
  void observeDayOneStorePage();
});
const displayCatalog = computed(() => remoteApiEnabled ? productCatalogPresentation.value : null);
const displayProducts = computed(() => {
  const products=remoteApiEnabled ? displayCatalog.value?.products ?? [] : PRODUCTS;
  if(publicOnly.value)return [];
  return products;
});
const catalogHasProducts = computed(() => displayProducts.value.length > 0);
const liveYield = computed(() => buildStoreYieldAuthority(
  displayProducts.value,
  earnConfig.phoneTiers.value?.tiers ?? [],
  {
    source: displayCatalog.value?.source ?? productCatalogState.source,
    sourceEnvironment: displayCatalog.value?.sourceEnvironment ?? productCatalogState.sourceEnvironment,
    runId: displayCatalog.value?.runId ?? productCatalogState.runId,
    serverCanonical: displayCatalog.value?.serverCanonical ?? productCatalogState.serverCanonical,
    ladderSeries: displayCatalog.value?.ladderSeries,
  },
));
const yieldAuthority = computed(() => {
  if (!remoteApiEnabled) return liveYield.value;
  const catalog = productCatalogDisplayProof.value ? liveYield.value : readTabSnapshot("representativeCatalogYield");
  const phone = earnConfig.phoneTiers.value ? liveYield.value.phone : readTabSnapshot("phoneYield");
  const entry = catalog?.entry ?? null, pro = catalog?.pro ?? null, rack = catalog?.rack ?? null;
  const rows = liveYield.value.ladder.map(row => ({ ...row, amount: row.id === "phone" ? phone : catalog?.ladder.find(item => item.id === row.id)?.amount ?? null }));
  const maximum = Math.max(0, ...rows.map(row => row.amount?.usd ?? 0));
  return { phone, entry, pro, rack, multiplier: phone && entry && phone.usd > 0 ? Math.round(entry.usd / phone.usd) : null,
    complete: [phone, entry, pro, rack].every(value => value !== null),
    configuredLadder: catalog?.configuredLadder,
    ladder: rows.map(row => ({ ...row, widthPct: row.amount && maximum > 0 ? Math.max(1, Math.round(row.amount.usd / maximum * 100)) : 0 })) };
});
const ownedCatalogSeries = computed(() => {
  const ladder = yieldAuthority.value.configuredLadder;
  if (!ladder) return undefined;
  const ownedSeries = new Set(ownedDevices.value.flatMap(device => {
    if (!isOrdinaryActiveDevice(device) || !device.productCode) return [];
    const code = displayCatalog.value?.ownedLadderSeries?.[device.productCode]
      ?? displayProducts.value.find(product => product.id === device.productCode)?.catalogSeriesCode;
    return code ? [code] : [];
  }));
  return [...ladder].reverse().find(row => ownedSeries.has(row.code))?.code;
});
const unlockedProducts = computed(() =>
  displayProducts.value.filter((p) => {
    if (!mounted.value) return false;
    return isProductReleased(p, phase.value);
  }),
);
const lockedProducts = computed(() =>
  displayProducts.value.filter((p) => {
    if (!mounted.value) return false;
    return !isProductReleased(p, phase.value);
  }),
);

const bundlePolicy = useBundleDiscountPolicy(() => !publicOnly.value && !voucherContext.value.voucherId);
const bundleTiers = computed(() => bundlePolicy.policy.value?.tiers ?? null);
const bundleHardware = computed(() => mounted.value
  ? displayProducts.value.filter(p => isBundleHardwareAvailable(p, phase.value))
  : []);
const cart = useCart();
const bundleSelectedProducts = computed(() => cart.items
  .map((id) => bundleHardware.value.find((p) => p.id === id))
  .filter((p): p is Product => !!p));

const purchasableProducts = computed(() => unlockedProducts.value.filter(product =>
  isProductAvailable(product, phase.value) && !productOutOfStock(product)));
const upgrade = computed(() => storeUpgrade(purchasableProducts.value, ownedDevices.value));
const upgradeBaseProduct = computed(() => findDeviceCatalogProduct(displayProducts.value, upgrade.value?.base.productCode));
const upgradeBaseImageUrl = computed(() => upgrade.value?.base.imageUrl ?? upgradeBaseProduct.value?.imageUrl);
const upgradeBaseDailyRange = computed(() => upgradeBaseProduct.value
  ? productPublishedDailyUsdtRange(upgradeBaseProduct.value) : null);
const voucherClaimable = computed(() => (remoteApiEnabled ? voucher.presentationClaimable : voucher.claimableVouchers).filter(offer => voucherSupportsSurface(offer, 'store')));
const voucherOffers = computed(() => remoteApiEnabled
  ? voucher.remoteDenial ? [] : voucher.remoteStatus === "ready" || voucher.presentationOffers.length ? voucher.presentationOffers.filter(offer => !voucher.presentationClaimable.some(item => item.id === offer.id) || voucherSupportsSurface(offer, 'store'))
    : (readTabSnapshot("vouchers") ?? []).map(offer => ({ ...offer, amountUSD: offer.amountUSD ?? undefined, percent: offer.percent ?? undefined, maxDiscountUSD: offer.maxDiscountUSD ?? undefined }))
  : [...new Map([...voucherClaimable.value, ...voucher.claimedUnused].map(offer => [offer.id, offer])).values()]);
const voucherBenefit = computed(() => voucherBenefitSummary(voucherOffers.value));
const voucherClaimHint = computed(() => !voucher.remoteDenial && (!remoteApiEnabled || voucher.remoteStatus === "ready" || voucher.presentationOffers.length
  ? voucherClaimable.value.length > 0 : readTabSnapshot("vouchers")?.some(offer => offer.claimableOnStore) ?? false));
async function openStoreVouchers() {
  if (voucher.remoteDenial) return;
  if (remoteApiEnabled && voucher.remoteStatus !== "ready") await voucher.refreshRemote();
  if (voucher.remoteStatus === 'ready' && voucher.claimableVouchers.some(offer => voucherSupportsSurface(offer, 'store'))) voucherClaimSheet.show('store');
  else if (voucherOffers.value.length) navTo('/pages/me/rewards-list?cat=voucher');
}

// Goal-recommendation landing context (BUG 71) is declared above, before the
// lifecycle hooks that clear it.
onLoad((options) => {
  const query = (options || {}) as Record<string, string | undefined>;
  readPromotionQuery(query);
  focusProductId.value = (query.focus ?? "").trim();
  focusProductName.value = (query.focusName ?? "").trim();
});
// Only a product that is actually purchasable may take over the recommendation
// slot; a phase-locked or delisted SKU must not be presented as the live pick.
const goalFocus = computed(() => resolveStoreGoalFocus(
  focusProductId.value,
  focusProductName.value,
  displayProducts.value,
  purchasableProducts.value,
  catalogHasProducts.value,
));
const focusFeatured = computed(() => goalFocus.value.featured);
const goalFocusBody = computed(() => {
  const focus = goalFocus.value;
  switch (focus.variant) {
    case "located": return fmt(t.value.store.goalFocusLocated, { name: focus.name });
    case "pending": return t.value.store.goalFocusCatalogPending;
    case "not-purchasable": return fmt(t.value.store.goalFocusUnavailable, { name: focus.name });
    case "replaced": return fmt(t.value.store.goalFocusReplaced, { name: focus.name });
    default: return "";
  }
});

// Feature a real upgrade when one is available; a goal-recommended SKU outranks
// it; the full catalogue remains browsable.
const featured = computed(
  () => focusFeatured.value
    ?? unlockedProducts.value.find((p) => p.id === upgrade.value?.target.id)
    ?? unlockedProducts.value[0],
);
const restProducts = computed(() =>
  unlockedProducts.value.filter((p) => p.id !== featured.value?.id),
);

const catalogProducts = computed(() => {
  const products = [...unlockedProducts.value].sort((a, b) =>
    (a.storeSortRank ?? Number.MAX_SAFE_INTEGER) - (b.storeSortRank ?? Number.MAX_SAFE_INTEGER));
  const focused = focusFeatured.value;
  return focused ? [focused, ...products.filter(product => product.id !== focused.id)] : products;
});

function retryCatalog() {
  void refreshProductCatalog(true);
}
const phoneTierReadFailed = () => earnConfig.status.value === "error";
useAutoRecovery({ active: () => !publicOnly.value, failed: phoneTierReadFailed, retry: earnConfig.refresh });
useAutoRecovery({
  active: () => storePageVisible.value && !publicOnly.value && !voucherClaimSheet.open && !voucher.needsClaimRead,
  failed: () => remoteApiEnabled && !voucher.remoteDenial && voucher.remoteStatus === "error",
  retry: voucher.retryRemoteRead,
  retryNotBefore: voucher.retryNotBefore,
  pullManagedByPage: true,
});

// "热门" tag — border line removed per request, soft bg kept (V5 inner-chip rule:
// soft bg tint + content color, no border).
const amberTagStyle: CSSProperties = {
  fontSize: "12px",
  padding: "2px 7px",
  borderRadius: "4px",
  background: "var(--v5-brand-2-soft)",
  color: "var(--v5-brand-2-ink)",
  fontWeight: 500,
  letterSpacing: "0.04em",
  whiteSpace: "nowrap",
};

const catalogStateStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  padding: "18px 16px",
  borderRadius: "var(--nx-glass-radius)",
  // 《03》§3:带填充的卡片一律零 border,层级靠 surface 微差色。
  // 删 border 不会让它隐形 —— 卡面 surface 与页面底 bg 两个主题都有真实色差
  // (亮色是白卡压暖米底,暗色是深灰卡压纯黑底),不是「底色与父同色」那种坑。
  // ↑ 刻意不在注释里写具体色号:hex 硬编码哨兵扫的是字面色号,一句注释就能让它判红
  //   (2026-08-14 实测,与「注释里写接口路径把台账哨兵判红」同型)。
  background: "var(--nx-glass-fill)",
};
const catalogStateTitleStyle: CSSProperties = {
  fontSize: "var(--ui-type-card-title)",
  fontWeight: "var(--ui-type-card-title-weight)",
  color: "var(--v5-ink)",
};
const catalogStateBodyStyle: CSSProperties = {
  fontSize: "13px",
  lineHeight: "19px",
  color: "var(--v5-ink-3)",
};

// Goal-recommendation context card — same filled/no-border L1 idiom as the
// catalog state card above, tinted with the recommendation accent so it reads
// as the reason this page opened, not as a second product card.
const goalFocusCardStyle: CSSProperties = {
  padding: "14px 16px",
  borderRadius: "16px",
  background: "color-mix(in srgb, var(--v5-brand-2) 10%, var(--v5-surface))",
};
const goalFocusTitleStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 600,
  letterSpacing: "0.04em",
  color: "var(--v5-brand-2-ink)",
};
const goalFocusBodyStyle: CSSProperties = {
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "19px",
  color: "var(--v5-ink)",
};
const goalFocusRetryStyle: CSSProperties = {
  minHeight: "32px",
  alignItems: "center",
  padding: "0 12px",
  borderRadius: "9999px",
  background: "var(--v5-surface-2)",
  color: "var(--v5-ink)",
  fontSize: "12px",
};


</script>
<style src="@/components/promotion/promotion.css"></style>
<style scoped src="@/components/store/voucher-ticket.css"></style>
<style scoped>
.store-content { padding:12px 16px 16px; color:var(--v5-ink); }
.store-content > * + * { margin-top:16px; }
.store-campaign :deep(.entry-advert) { --promotion-copy-ink:var(--v5-ink); height:auto; min-height:146px; padding:0; border-radius:22px; border:1px solid var(--v5-border); --nx-tint:var(--v5-brand); }
.store-campaign :deep(.entry-title) { font-size:19px; line-height:25px; }
.store-catalogue { margin-top:20px; }
.store-catalogue :deep(.nx-section__heading) { padding:0 2px; }
.store-catalogue :deep(.nx-section__meta) { font-size:var(--ui-type-list-subtitle); font-weight:500; }
.store-product-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; align-items:stretch; }
.store-estimate-note { display:block; margin-top:10px; padding:0 2px; font:400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); color:var(--v5-ink-3); }
.store-more__icon { display:grid; place-items:center; width:36px; height:36px; border-radius:12px; background:var(--ui-content-surface-2); }
.store-more__icon--gold { color:var(--v5-warning-ink); background:color-mix(in srgb,var(--v5-warning) 18%,transparent); }
.store-more :deep(.nx-list-row__subtitle) { color:var(--v5-ink-3); }
.store-locked-list { display:flex; flex-direction:column; gap:10px; }
.store-footer { display:block; margin-top:20px; padding-bottom:8px; font:400 12px/18px var(--font-v5); text-align:center; color:var(--v5-ink-3); }
</style>
