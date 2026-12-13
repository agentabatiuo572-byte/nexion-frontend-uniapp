<!--
  ProductCard — the store's primary conversion unit (ported from store/page.tsx
  ProductCardV5 + ProductRender + ProductRibbon). The whole card taps to the
  detail page; the footer Buy/Stake CTA taps to checkout (stops propagation).

  Top→bottom:
    · SKU-specific product artwork, including the Cloud Share resource pool,
      with the marketing badge (ProductBadge) + tier-code chip + Legacy chip overlay.
    · Body: name, ROI hero (daily earn / trade-in). Specs and AI throughput
      stay on the detail page.
    · Footer: price + frosted Buy CTA.
-->
<template>
  <view ref="cardRef" class="product-card relative overflow-hidden block" :class="{ 'promotion-catalog-card': marketingPromotion, 'product-card--in-view': artInView, 'product-card--compact': compact, 'product-card--entered': entered }" :style="marketingPromotion ? promotionCardStyle : cardStyle" :role="compact ? 'link' : undefined" :tabindex="compact ? 0 : -1" :aria-label="compact ? compactAriaLabel : undefined" @click="goDetail">

    <!-- ───── Catalog photo or neutral placeholder ───── -->
    <view ref="mediaRef" class="product-media relative overflow-hidden" :style="renderWrapStyle" :role="compact ? undefined : 'button'" :tabindex="compact ? -1 : 0" :aria-label="compact ? undefined : (product.name)" @click.stop="goDetail"  @keydown.enter.prevent.stop="goDetail" @keydown.space.prevent.stop="goDetail">
      <view v-if="photo" class="product-art-entry"><image class="product-art" :style="{viewTransitionName:'catalog-'+product.id.replace(/[^a-zA-Z0-9_-]/g,'-')}" :key="photo.src" :src="photo.src" mode="aspectFit" style="position: absolute; inset: 0; width: 100%; height: 100%" @error="fallbackProductImage" /></view>
      <view v-else class="absolute inset-0 grid place-items-center" style="color: var(--v5-ink-3)">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></svg>
      </view>

      <ProductBadge v-if="copy.badge" :label="copy.badge" :kind="copy.badgeKind" />


    </view>

    <!-- ───── Body ───── -->
    <view v-if="!compact" class="relative" style="padding: 14px 16px">
      <view>
        <view class="min-w-0">
          <text class="block" :style="nameStyle">{{ (product.name) }}</text>
        </view>
      </view>

      <!-- ROI 4-line hero -->
      <!-- 去线(主人 2026-08-17 全站令):mt-6 = 原 mt-3 + pt-3 的总间距 -->
      <view v-if="!marketingPromotion" class="mt-3">
        <!-- Eyebrow -->
        <view class="font-mono-tabular inline-flex items-center gap-1.5" :style="earnEyebrowStyle">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 7h6v6" /><path d="m22 7-8.5 8.5-5-5L2 17" /></svg>
          <text>{{ isShare ? t.bundle.estimatedDaily : t.store.cardYouEarn }}</text>
        </view>

        <!-- Line 1: daily earn -->
        <view class="mt-1 flex items-baseline gap-2 flex-wrap">
          <text v-if="isShare && !dailyEstimate" class="tabular-nums" :style="bigEarnStyle">—</text>
          <text v-else class="tabular-nums" :style="bigEarnStyle">${{ dailyEarnText }}<text style="font-size: var(--ui-type-list-title); color: var(--v5-ink-3); font-weight: 500">{{ t.store.cardPerDaySuffix }}</text></text>
          <!-- 「/天」单位后缀恒用弱化色,不跟数字的强调色走 —— 与同行美元侧同一档 ink-3
               (主人 2026-08-17:两侧 /天 字色必须一致) -->
          <text class="font-mono-tabular tabular-nums" style="font-size: 13px; color: var(--v5-quest-violet-ink); font-weight: 500">{{ nexPerDayText }}<text style="color: var(--v5-ink-3)">{{ t.store.cardPerDaySuffix }}</text></text>
          <text v-if="stockLow" class="font-mono-tabular tabular-nums" :style="stockHintStyle">{{ stockHintText }}</text>
        </view>
        <text class="block mt-1.5" style="font-size: 12px; line-height: 1.5; color: var(--v5-ink-3)">{{ isShare ? t.store.shareYieldDisclaimer : t.store.cardEstimateNote }}</text>

        <!-- Purchase gate — remote mode is server-authoritative and fail-closed. -->
        <view v-if="gateLockedView" class="mt-2.5 active:opacity-70" :style="gateBoxStyle" role="button" tabindex="0" @click.stop="toggleGateDetails">
          <view class="flex items-center justify-between">
            <view class="flex items-center gap-1.5" :style="gateEyebrowStyle">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              <text>{{ gateLabel }}</text>
            </view>
            <!-- 🔴 remote 模式没有可展开内容,别用「展开箭头」暗示它会展开(zentao #239):
                 那里点它是**去详情页**看条件,所以画一个前进箭头。 -->
            <view v-if="!gate.soldOut" class="grid place-items-center" :style="gateToggleStyle">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
            </view>
          </view>
          <text v-if="remoteApiEnabled && eligibility.status === 'error'" class="block" :style="gateMetaStyle">{{ eligibilityUnavailableText }}</text>
        </view>

        <!-- Trade-in callout (legacy) -->
        <view v-if="showTradein" class="mt-2.5 flex items-center justify-between gap-2 font-mono-tabular" :style="tradeinBoxStyle">
          <text>{{ t.store.cardTradeUp }} · <text style="color: var(--v5-success-ink); font-weight: 500">{{ tradeCreditText }}</text></text>
          <text class="whitespace-nowrap active:opacity-70 nx-after-arrow" style="color: var(--v5-brand); font-weight: 500; font-family: var(--font-v5); min-height: 44px; display: flex; align-items: center" role="button" tabindex="0" @click.stop="goDevices">{{ t.store.cardTradeInCta }}</text>
        </view>
      </view>
      <text v-if="copy.taskLevels" class="block mt-1.5" style="font-size: 12px; line-height: 1.5; overflow-wrap: break-word; color: var(--v5-ink-3)">{{ copy.taskLevels }}</text>
      <PromotionProduct v-if="marketingPromotion" :activity="marketingPromotion" :product-no="product.id" />
    </view>

    <view v-if="compact" class="product-compact-body">
      <text class="product-compact-name">{{ (product.name) }}</text>
      <text v-if="copy.tagline" class="product-compact-tagline">{{ copy.tagline }}</text>
      <view class="product-compact-bottom">
        <text class="product-compact-price">${{ formatGroupedAmount(product.price) }}</text>
        <text class="product-compact-estimate" :aria-label="compactEstimate.ariaLabel"><text class="product-compact-estimate__label">{{ compactEstimate.label + '\u00A0·\u00A0' }}</text><text class="product-compact-estimate__value">{{ compactEstimate.value }}</text></text>
      </view>
      <NxTag v-if="compactUnavailable" class="product-compact-status" tone="unavailable" wrap :label="gateLabel" />
      <!-- Trial credit can buy this product now (PLAN §2.3): an attribute tag in the same status slot, brand tone, no amount. -->
      <NxTag v-else-if="trialCredit" class="product-compact-status" tone="brand" wrap :label="t.store.trialCreditTag" />
    </view>

    <!-- ───── Footer: price + Buy CTA ───── -->
    <view v-if="!compact" class="product-footer grid items-center gap-3" :style="footerStyle">
      <view class="min-w-0">
        <text class="block font-mono-tabular" :style="priceEyebrowStyle">{{ t.store.cardPriceLabel }}</text>
        <view class="tabular-nums flex items-baseline" :style="priceRowStyle">
          <text style="font-size: var(--ui-type-list-title); color: var(--v5-ink-3); font-weight: 500">$</text>
          <text style="font-family: var(--font-amount); font-size: 26px; font-weight: 500">{{ priceText }}</text>
        </view>
      </view>
      <!-- 品牌填充按钮:opacity 取 85(《08》§2 状态派生公式) -->
      <view class="inline-flex items-center justify-center whitespace-nowrap active:scale-[0.97] active:opacity-85" :class="{'promotion-buy nx-frosted-button':!!marketingPromotion}" :style="buyBtnDynStyle" role="button" :tabindex="buyUnavailable ? -1 : 0" :aria-disabled="buyUnavailable ? 'true' : 'false'" @click.stop="onBuy"  @keydown.enter.prevent.stop="onBuy" @keydown.space.prevent.stop="onBuy">
        <svg v-if="gateLockedView" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px; opacity: 0.9"><rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        <text>{{ buyLabel }}</text>
        <svg v-if="!gateLockedView" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 6px; opacity: 0.9"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { formatAmount, formatGroupedAmount } from "@/lib/amount-display";
import { productDailyEstimateRange, productDailyUvtRange } from "@/lib/product-estimates";
import { formatEstimateRange } from "@/lib/estimate-display";
import { computed, ref, watch, type CSSProperties } from "vue";
import type { Product } from "@/mock/products";
import type { DeviceKind } from "@/store/types";
import { useDeviceEligibility } from "@/composables/use-device-eligibility";
import { computeTradeInCredit, getTradeinSourcePrice } from "@/mock/tradein-config";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { fmt } from "@/i18n/format";
import { navTo } from "@/lib/route";
import { usePurchaseGate } from "@/composables/use-purchase-gate";
import { productCopy } from "@/lib/product-copy";
import { productTierCode } from "@/lib/product-image";
import { useProductImage } from "@/composables/use-product-image";
import { remoteApiEnabled } from "@/api/runtime";
import { useRemotePurchaseEligibility } from "@/store/purchase-eligibility";
import { productOutOfStock } from "@/store/product-availability";
import { useScrollGrowProgress } from "@/composables/use-scroll-grow-progress";
import { useLoopsInView } from "@/composables/use-loops-in-view";
import { productCatalogState } from "@/store/product-catalog";
import type { PublicPromotion } from '@/api/promotion-contracts';
import PromotionProduct from '@/components/promotion/promotion-product.vue';

import { canPreviewPromotion,isPromotionActive,promotionCheckoutHref,promotionDetailHref,type VoucherEntryContext } from '@/lib/promotion-entry';
import { uiLocale } from "@/i18n";
import ProductBadge from "@/components/store/product-badge.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { useTrialCreditOption } from "@/composables/use-trial-credit-option";

const props = withDefaults(defineProps<{ product: Product; featured?: boolean; compact?: boolean; promotion?:PublicPromotion|null; activityId?:string; promotionReady?:boolean; voucherContext?:VoucherEntryContext }>(), {
  featured: false,
});
const t = useT();
const locale = useLocaleStore();
const estimateLabel = computed(() => ({ zh: '预估', en: 'Est.', vi: '≈', id: 'Est.', ms: 'Angg.', fil: 'Est.', ru: '≈', kk: 'Болж.', uz: 'Taxm.' })[uiLocale(locale.code)]);
const copy = computed(() => productCopy(t.value, props.product, remoteApiEnabled, locale.code));

const isShare = computed(() => props.product.productType === "SHARE");
const catalogUnavailable = computed(() => remoteApiEnabled && productCatalogState.status !== "ready");
const marketingPromotion=computed(()=>isPromotionActive(props.promotion)?props.promotion:null);
const promotionUnavailable=computed(()=>!!props.activityId&&(!props.promotionReady||!canPreviewPromotion(props.promotion??null)||!props.promotion?.productNos.includes(props.product.id)));
// The catalog supplies a scoped retained activity only for read-only labels.
const promotionPresentationReady=computed(()=>!!props.activityId&&canPreviewPromotion(props.promotion??null)&&!!props.promotion?.productNos.includes(props.product.id));
const promotionPresentationSignIn=computed(()=>promotionPresentationReady.value&&props.promotion?.eligibility==='SIGN_IN_REQUIRED');
const promotionSignIn=computed(()=>!!props.activityId&&!promotionUnavailable.value&&props.promotion?.eligibility==='SIGN_IN_REQUIRED');
const { imageSrc, imageError: fallbackProductImage } = useProductImage(() => props.product.imageUrl);
const photo = computed(() => {
  const imageUrl = imageSrc.value;
  return imageUrl ? { src: imageUrl, tierCode: productTierCode(props.product.seriesCode, props.product.tier) } : null;
});


const stockLow = computed(
  () => !isShare.value && props.product.stock != null && props.product.stock < 50,
);
// FEAT-DEV02:动态置换角标——用户任一设备可抵本卡时展示「最高可抵 $X」(取
// 可抵额最高的设备,阶梯实时派生,无固定映射)。
const { tradeInSources: cardTradeinDevices } = useDeviceEligibility(props.product.id as DeviceKind);
const bestTradeinCredit = computed(() => {
  const d = cardTradeinDevices.value[0];
  if (!d) return 0;
  return computeTradeInCredit(getTradeinSourcePrice(d), d.cumulativeEarningsUsdt ?? 0, props.product.price);
});
const showTradein = computed(() => !remoteApiEnabled && bestTradeinCredit.value > 0);

// ── Purchase gate ──────────────────────────────────────────────────────────
// Remote mode never evaluates the local V-rank/team snapshot. The server
// eligibility response is the only source that can unlock this card.
const localPurchaseGate = remoteApiEnabled ? null : usePurchaseGate(() => props.product);
const { elRef: cardRef, inView: cardInView } = useScrollGrowProgress({ threshold: 0.01, fallbackInView: false, nativeSelector: ".product-card" });
// Artwork visibility follows the media element; eligibility reads follow the whole card on App and H5.
const { elRef: mediaRef, running: artInView } = useLoopsInView(".product-media");
const entered = ref(false);
watch(artInView, visible => { if (visible) entered.value = true; });
const { eligibility, retry: retryEligibility, retryDenied, retryNotBefore } = useRemotePurchaseEligibility(() => props.product.id, cardInView);
const stockUnavailable = computed(() => productOutOfStock(props.product) || eligibility.value.outOfStock);
const specsUnavailable = computed(() => props.product.purchaseBlockedReason === "PRODUCT_SPECS_UNAVAILABLE");
const eligibilityUnavailableText = computed(() => eligibility.value.denial
  ? geoPolicyUserMessage(eligibility.value.denial, t.value.geoPolicy) || t.value.rewards.readDenied
  : t.value.store.purchaseEligibilityError);
useAutoRecovery({
  active: () => cardInView.value,
  failed: () => remoteApiEnabled && eligibility.value.status === "error" && !eligibility.value.denial,
  denied: () => !!eligibility.value.denial,
  retry: retryEligibility, retryOnPullOrReconnect: retryDenied, retryNotBefore,
});
const gate = computed(() => stockUnavailable.value
  ? {
      gated: true,
      eligible: false,
      soldOut: true,
      blocked: true,
      remaining: 0,
      conditions: [],
      unmet: [],
      progressPct: 0,
    }
  : remoteApiEnabled
  ? {
      gated: true,
      eligible: eligibility.value.status === "ready" && eligibility.value.eligible,
      soldOut: eligibility.value.status === "ready"
        && !eligibility.value.eligible
        && /SOLD_OUT|OUT_OF_STOCK|STOCK/.test(eligibility.value.snapshot?.decisionCode ?? ""),
      blocked: eligibility.value.status !== "ready" || !eligibility.value.eligible,
      remaining: null,
      conditions: [],
      unmet: [],
      progressPct: eligibility.value.status === "ready" && eligibility.value.eligible ? 1 : 0,
    }
  : localPurchaseGate!.gate.value);
const gateDetailsOpen = ref(false);
let lastGateToggleAt = 0;
const gateLockedView = computed(() => gate.value.gated && gate.value.blocked);
const buyUnavailable = computed(() => promotionUnavailable.value || stockUnavailable.value || specsUnavailable.value || catalogUnavailable.value
  || !!eligibility.value.denial || (!promotionSignIn.value&&remoteApiEnabled && (gate.value.soldOut || eligibility.value.status === "loading")));
const gateLabel = computed(() => {
  if (specsUnavailable.value) return t.value.store.specUnavailable;
  if (stockUnavailable.value) return t.value.store.temporarilyOutOfStock;
  if (!remoteApiEnabled) return gate.value.soldOut ? t.value.store.gateSoldOut : t.value.store.gateLockedEyebrow;
  if (eligibility.value.status === "loading") return t.value.store.purchaseEligibilityLoading;
  if (eligibility.value.status === "idle") return t.value.store.purchaseEligibilityProductPolicy;
  if (eligibility.value.denial) return eligibilityUnavailableText.value;
  if (eligibility.value.status === "error") return t.value.store.purchaseEligibilityRetry;
  return gate.value.soldOut ? t.value.store.gateSoldOut : t.value.store.purchaseEligibilityIneligible;
});
const gateCondTexts = computed(() =>
  gate.value.conditions.map((c) => {
    if (c.kind === "rank") return fmt(t.value.store.gateCondRank, { n: c.need });
    if (c.kind === "activeDirect") return fmt(t.value.store.gateCondDirect, { n: c.need });
    return fmt(t.value.store.gateCondVolume, { n: formatAmount(c.need) });
  }),
);
const gateModeText = computed(() =>
  gate.value.conditions.length > 1
    ? props.product.purchaseGate?.mode === "all"
      ? t.value.store.gateModeAll
      : t.value.store.gateModeAny
    : "",
);
const gateProgressText = computed(() =>
  fmt(t.value.store.gateProgress, { pct: Math.round(gate.value.progressPct * 100) }),
);
const buyLabel = computed(() =>
  promotionPresentationSignIn.value ? t.value.promotion.signIn : promotionUnavailable.value && !promotionPresentationReady.value ? t.value.promotion.unavailable : catalogUnavailable.value
    ? productCatalogState.status === "loading" ? t.value.store.catalogLoadingTitle : t.value.store.catalogErrorTitle
    : stockUnavailable.value
    ? t.value.store.temporarilyOutOfStock
    : remoteApiEnabled && eligibility.value.status === "idle"
    ? t.value.store.purchaseEligibilityCheck
    : remoteApiEnabled && eligibility.value.status === "loading"
    ? t.value.store.purchaseEligibilityLoading
    : remoteApiEnabled && eligibility.value.status === "error"
      ? t.value.store.purchaseEligibilityRetry
      : gate.value.soldOut
    ? t.value.store.gateSoldOut
    : gate.value.blocked
      ? t.value.store.gateLockedEyebrow
      : t.value.store.cardBuyNow,
);
// The compact card is one link: its name reads what the card shows, in the order it shows it (badge, name, price,
// and why it cannot be bought now), so a screen reader hears the same facts as a sighted user (03 §3.8, 07 §7.2).
// Only a confirmed state shows: sold out or an eligibility answer of "no". A catalogue that has not been read yet
// shows nothing, so it never looks like a known refusal (03 §3.5.2). The tag and the name use gateLabel, the confirmed
// reason, so a retained catalogue that is refreshing or failed to refresh never swaps it for a read status (03 §3.4).
const compactUnavailable = computed(() => stockUnavailable.value || specsUnavailable.value
  || (remoteApiEnabled && eligibility.value.status === "ready" && !eligibility.value.eligible));
// A voucher or activity entry buys at its own terms, and its detail page shows no trial-credit entry: no tag there either.
const trialCreditOption = useTrialCreditOption(() => props.product.id);
const trialCredit = computed(() => props.activityId || props.voucherContext?.voucherId ? null : trialCreditOption.value);
const compactAriaLabel = computed(() => [copy.value.badge, props.product.name,
  `${t.value.store.cardPriceLabel} $${formatGroupedAmount(props.product.price)}`,
  compactUnavailable.value ? gateLabel.value : trialCredit.value ? t.value.store.trialCreditTag : ""].filter(Boolean).join(" · "));
function onBuy() {
  if (buyUnavailable.value) return;
  if(promotionSignIn.value){navTo('/pages/login/login?return='+encodeURIComponent(promotionCheckoutHref([{productNo:props.product.id,quantity:1}],props.activityId)));return;}
  if (remoteApiEnabled) {
    if (eligibility.value.status === "idle" || eligibility.value.status === "error") void retryEligibility();
    else if (eligibility.value.status === "ready" && eligibility.value.eligible) goCheckout();
    else if (eligibility.value.status === "ready") goDetail();
    return;
  }
  if (gate.value.blocked) {
    navTo("/pages/team/quota");
    return;
  }
  goCheckout();
}
/**
 * 点「解锁后购买」这一块。
 *
 * 🔴 zentao #239:remote 模式下**本卡没有可展开的内容** —— 展开区那两处渲染都带
 * `!remoteApiEnabled` 前置条件,于是点了只翻转一个不可见的开关、箭头转一下,
 * 用户拿不到任何实质反馈。而未满足的条件其实**已经在商品详情页渲染**
 * (detail.vue 用服务端 policies),本卡点击本身也是去详情页。
 * 所以 remote 模式直接把这一下交给详情页;local 模式才在原地展开。
 */
function toggleGateDetails() {
  if (stockUnavailable.value || eligibility.value.denial) return;
  const now = Date.now();
  if (now - lastGateToggleAt < 120) return;
  lastGateToggleAt = now;
  if (remoteApiEnabled) {
    // 资格读取失败时先重试(原行为保留),否则去详情页看具体条件。
    if (eligibility.value.status === "error") { void retryEligibility(); return; }
    goDetail();
    return;
  }
  if (!gate.value.soldOut) goDetail();
}

// Text helpers (toFixed / toLocaleString / fmt) — kept out of template for clarity
const dailyEstimate = computed(() => productDailyEstimateRange(props.product));
// Estimates use the shared estimate format: the catalog range when sent, two significant figures (estimate-display.ts).
const dailyEarnText = computed(() => dailyEstimate.value ? formatEstimateRange(dailyEstimate.value.low, dailyEstimate.value.high) : "");
const compactEstimate = computed(() => {
  const value = dailyEstimate.value ? `$${dailyEarnText.value}${t.value.store.cardPerDaySuffix}` : "—";
  // Same short label for every product; the accessible name keeps the full wording.
  return { label: estimateLabel.value, value, ariaLabel: `${isShare.value ? t.value.bundle.estimatedDaily : t.value.store.cardYouEarn} · ${value}` };
});
const nexPerDayText = computed(() => {
  const uvt = productDailyUvtRange(props.product);
  return fmt(t.value.store.cardNexPerDay, { n: formatEstimateRange(uvt.low, uvt.high) });
});
const tradeCreditText = computed(() =>
  fmt(t.value.store.cardTradeCredit, { n: formatAmount(bestTradeinCredit.value) }),
);
const priceText = computed(() => formatGroupedAmount(props.product.price));
const stockHintText = computed(() => fmt(t.value.store.cardStockCompact, { n: props.product.stock ?? 0 }));

function goDetail() {
  // #ifdef H5
  const transitionDocument = typeof document === 'undefined' ? undefined : document as Document & {
    startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
  };
  if(typeof transitionDocument?.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const transition=transitionDocument.startViewTransition(async()=>{await navTo(promotionDetailHref(props.product.id,props.activityId,props.voucherContext));});
    void transition.finished.catch(()=>{}); // Unsupported snapshots must never cancel navigation.
    return;
  }
  // #endif
  navTo(promotionDetailHref(props.product.id,props.activityId,props.voucherContext));
}
function goCheckout() {
  navTo(props.activityId||props.voucherContext?.voucherId ? promotionCheckoutHref([{productNo:props.product.id,quantity:1}],props.activityId,props.voucherContext) : `/pages/store/checkout?product=${encodeURIComponent(props.product.id)}`);
}
function goDevices() {
  navTo("/pages/me/devices");
}

// ───── styles ─────
const promotionCardStyle: CSSProperties = { background:'var(--ui-content-surface)',borderRadius:'22px' };
const cardStyle: CSSProperties = {
  background: "var(--ui-content-surface)",
  borderRadius: "22px",
};
const renderWrapStyle: CSSProperties = {
  width: "100%",
  aspectRatio: "1.45",
  background: "radial-gradient(70% 22% at 50% 86%, color-mix(in srgb, var(--ui-lime-soft) 30%, transparent), transparent 70%), radial-gradient(90% 85% at 50% 58%, var(--ui-content-surface-3), var(--ui-content-surface-2) 55%, var(--ui-content-surface) 100%)",
};
const vignetteStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  background:
    "linear-gradient(180deg, transparent 55%, rgba(0,0,0,0.28) 78%, rgba(0,0,0,0.32) 88%)",
  pointerEvents: "none",
};
const fadeStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "linear-gradient(180deg, transparent 78%, var(--v5-surface) 100%)",
  pointerEvents: "none",
};
const tierChipStyle: CSSProperties = {
  fontSize: "12px",
  letterSpacing: "0.22em",
  color: "rgba(255,255,255,0.88)",
  lineHeight: 1,
  background: "rgba(0,0,0,0.55)",
  padding: "5px 9px",
  borderRadius: "4px",
};
const legacyChipStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-warning-ink)",
  lineHeight: 1.4,
  background: "rgba(0,0,0,0.55)",
  padding: "3px 8px",
  borderRadius: "4px",
};
const nameStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "22px",
  color: "var(--v5-ink)",
  letterSpacing: "-0.022em",
  lineHeight: 1.15,
};
const earnEyebrowStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.02em",
  color: "var(--v5-ink-3)",
};
const bigEarnStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 400,
  fontSize: "24px",
  color: "var(--v5-ink)",
  letterSpacing: "-0.022em",
  lineHeight: 1,
};
const stockHintStyle: CSSProperties = {
  marginLeft: "auto",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-ink-4)",
  letterSpacing: "-0.005em",
  lineHeight: 1,
  whiteSpace: "nowrap",
};
const tradeinBoxStyle: CSSProperties = {
  minHeight: "44px",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
const footerStyle: CSSProperties = {
  padding: "16px",
  borderTop: "1px solid var(--v5-border)",
  gridTemplateColumns: "1fr auto",
};
const priceEyebrowStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.08em",
  color: "var(--v5-ink-3)",
  lineHeight: 1,
};
const priceRowStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  letterSpacing: "-0.018em",
  lineHeight: 1,
  marginTop: "3px",
  color: "var(--v5-ink)",
};
const buyBtnStyle: CSSProperties = {
  position: 'relative',
  isolation: 'isolate',
  overflow: 'hidden',
  height: "44px",
  padding: "0 18px",
  gap: "6px",
  background: "var(--v5-brand)",
  color: "var(--v5-on-brand)",
  borderRadius: "999px",
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "13px",
  letterSpacing: "-0.005em",
};
// Locked Buy CTA = muted (soft surface, no brand) when gate blocks purchase.
// 用 surface-3 不用 surface-2 —— 按钮就落在 footerStyle 上,而 footer 本身是 surface-2,
// 同值会让「解锁后购买」整颗按钮隐形(双主题实测 ΔE=0)。muted 的本意是弱化,不是消失。
const buyBtnDynStyle = computed<CSSProperties>(() =>
  gate.value.blocked || catalogUnavailable.value
    ? { ...buyBtnStyle, background: "var(--v5-surface-3)", color: "var(--v5-ink-3)" }
    : buyBtnStyle,
);
const gateBoxStyle: CSSProperties = {
  padding: "8px 0",
  minHeight: "44px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
};
const gateToggleBaseStyle: CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "999px",
  color: "var(--v5-warning-ink)",
  background: "color-mix(in srgb, var(--v5-warning) 10%, transparent)",
  transition: "transform 160ms ease",
};
const gateToggleStyle = computed<CSSProperties>(() => ({
  ...gateToggleBaseStyle,
  transform: gateDetailsOpen.value ? "rotate(180deg)" : "rotate(0deg)",
}));
const gateEyebrowStyle: CSSProperties = {
  fontSize: "12px",
  fontWeight: 600,
  color: "var(--v5-warning-ink)",
  letterSpacing: "0.02em",
};
const gateCondStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
  background: "var(--v5-surface-2)",
  padding: "2px 8px",
  borderRadius: "6px",
};
const gateMetaStyle: CSSProperties = {
  marginTop: "6px",
  fontSize: "12px",
  color: "var(--v5-ink-4)",
};

</script>
<style scoped>
.product-media:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -3px; }
.product-art-entry { position: absolute; inset: 0; }
.product-card--entered .product-art-entry { animation: product-enter 420ms ease-out both; }
@keyframes product-enter { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.product-card:nth-child(even) .product-art { animation-delay: -1.5s; }
.product-art { transform-origin: 50% 55%; animation: product-float 4s ease-in-out infinite; animation-play-state: paused; }
.product-card--in-view .product-art { animation-play-state: running; }
@keyframes product-float { 0%, 100% { transform: translateY(2px) scale(1); } 50% { transform: translateY(-4px) scale(1.015); } }
@media (prefers-reduced-motion: reduce) { .product-art, .product-card--entered .product-art-entry { animation: none; } }

.promotion-buy { --v5-liquid-tint:transparent; }
.promotion-buy :deep(.nx-liquid-glass[data-glass-strategy="solid"]),
.promotion-buy :deep(.nx-liquid-glass[data-glass-strategy="solid"] .nx-liquid-optics) { background:inherit; }
.promotion-buy > text,.promotion-buy > svg, .promotion-buy > .nx-native-svg { position:relative;z-index:1; }
</style>

<style scoped>
.product-card--compact { display:flex; flex-direction:column; min-width:0; border:1px solid var(--v5-border); border-radius:22px; background:var(--ui-content-surface); cursor:pointer; }
.product-card--compact:focus-visible { outline:2px solid var(--v5-brand); outline-offset:3px; }
.product-card--compact .product-media { height:150px; aspect-ratio:auto !important; flex:none; }
.product-card--compact .product-art-entry { display:flex; align-items:center; justify-content:center; padding:0; }
.product-card--compact .product-art { position:relative !important; inset:auto !important; width:min(172px,100%) !important; height:auto !important; aspect-ratio:1; max-width:172px; margin:0; animation-name:product-compact-float; animation-duration:4.2s; }
@keyframes product-compact-float { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-5px); } }
.product-compact-body { flex:1; display:flex; flex-direction:column; padding:10px 14px 14px; }
/* Five-tier roles (10 §10.1): the name is the card title, the tagline is the card description. */
.product-compact-name { font:var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); color:var(--v5-ink); overflow-wrap:break-word; }
/* The ops tagline takes two lines at most and reserves both, so prices in a row line up; the full text is on the detail page (03 长名称). A card without a tagline leaves no gap. */
.product-compact-tagline { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; min-height:calc(var(--ui-type-description-lh) * 2); margin-top:2px; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color:var(--v5-ink-3); overflow-wrap:break-word; }
/* Price bottom-left, estimate bottom-right; when both do not fit one row the estimate drops to the next line, still right-aligned.
   The price follows the tagline, not the card bottom, so cards in a row keep name, price and estimate level; a status tag
   hangs under the price and a card without one leaves the space below empty (T17). */
.product-compact-bottom { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; column-gap:8px; row-gap:2px; padding-top:10px; font-variant-numeric:tabular-nums; }
/* The price is the card's main figure (10 §10.1 卡内主数值, Montserrat for amounts); the estimate is a right-side summary. */
.product-compact-price { color:var(--v5-ink); font:var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); font-variant-numeric:tabular-nums; }
.product-compact-estimate { margin-left:auto; text-align:right; font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color:var(--v5-brand); }
/* The rate and its "/day" never split across lines. */
.product-compact-estimate__value { white-space:nowrap; }
/* Field name in the auxiliary colour, the figure in brand (01 §1.1.1 rules 1 and 4). */
.product-compact-estimate__label { color:var(--v5-ink-3); }
/* A confirmed "cannot buy now" is the shared unavailable tag (03 §3.8); a long reason wraps inside it (coordinator). */
.product-compact-status { align-self:flex-start; margin-top:8px; }
.product-card--compact:nth-child(2n) .product-art { animation-delay:-1.1s; }
.product-card--compact:nth-child(3n) .product-art { animation-delay:-2.2s; }
.product-card--compact:nth-child(4n) .product-art { animation-delay:-3.1s; }
@media(prefers-reduced-motion:reduce) { .product-footer [role="button"]:active { transform:none; }.product-card--compact .product-art,.product-card--compact .product-art-entry { animation:none; } }
</style>
