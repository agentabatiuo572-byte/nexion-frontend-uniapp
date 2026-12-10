<!-- Home benefits (P-56). Eligibility, claiming and lifecycle stay owned by the voucher and trial stores. -->
<template>
  <NxSection v-if="offerCount + pendingCount > 0" :title="copy.benefits" class="home-benefits" data-home-section="benefits">
    <view class="hb-stack" :class="{ 'hb-stack--enter': entering }">
      <view v-if="offerCount" class="hb-row" :class="{ 'hb-row--pair': offerCount === 2 }">
        <view v-if="voucherOffer" class="hb-card hb-glow-warn vb-card" :class="offerCount === 2 ? 'hb-half' : 'hb-wv'" :style="{ '--hb-i': 0 }" role="button" tabindex="0" :aria-label="fmt(copy.benefitVoucherAria, { v: offerFace.label })" @click="openVoucher" @keydown.enter.prevent="openVoucher" @keydown.space.prevent="openVoucher">
          <template v-if="offerCount === 2">
            <view class="hb-half__top"><image class="hb-half__art" :src="COUPON_ART" mode="aspectFit" aria-hidden="true" /></view>
            <view class="hb-half__main"><text class="hb-amount hb-half__amount nx-num-amount"><text v-if="offerFace.money" class="hb-amount__minor">$</text>{{ offerFace.text }}</text><text class="hb-half__sub">{{ copy.benefitVoucherSub }}</text></view>
            <view class="hb-perf" aria-hidden="true" />
            <view class="hb-half__foot"><text class="hb-label">{{ copy.benefitVoucherHint }}</text><text class="hb-pill nx-frosted-button">{{ t.trial.homeClaimShort }}</text></view>
          </template>
          <template v-else>
            <image class="hb-wv__art" :src="COUPON_ART" mode="aspectFit" aria-hidden="true" />
            <view class="hb-wv__txt"><text class="hb-label">{{ fmt(copy.benefitVoucherCount, { n: voucherClaimable.length }) }}</text><text class="hb-amount hb-wv__amount nx-num-amount"><text v-if="offerFace.money" class="hb-amount__minor">$</text>{{ offerFace.text }}</text><text class="hb-sub">{{ copy.benefitVoucherWideSub }}</text></view>
            <view class="hb-vperf" aria-hidden="true" />
            <view class="hb-wv__stub"><text class="hb-pill nx-frosted-button">{{ t.trial.homeClaimShort }}</text></view>
          </template>
        </view>
        <view v-if="trialOffer" class="hb-card hb-glow-cyan" :class="offerCount === 2 ? 'hb-half' : 'hb-wt'" :style="{ '--hb-i': voucherOffer ? 1 : 0 }" :data-trial-state="confirmedOffer?.status ?? status" role="button" :tabindex="trialOfferEnabled || showCapacityManagement ? 0 : -1" :aria-disabled="trialOfferEnabled || showCapacityManagement ? undefined : 'true'" :aria-label="trialOfferAria" @click="openTrialOffer" @keydown.enter.prevent="openTrialOffer" @keydown.space.prevent="openTrialOffer">
          <template v-if="offerCount === 2">
            <view class="hb-half__top"><image class="hb-half__art hb-half__art--device" :src="trialArt" mode="aspectFit" aria-hidden="true" /></view>
            <view class="hb-half__main"><text class="hb-amount hb-half__amount nx-num-amount">{{ estimateParts.whole }}<text class="hb-amount__dec">{{ estimateParts.cents }}</text><text v-if="estimateParts.known" class="hb-amount__unit">&nbsp;USDT</text></text><text class="hb-half__sub">{{ fmt(copy.benefitTrialSub, { name: trialName }) }}</text></view>
            <view class="hb-rule" aria-hidden="true" />
            <view class="hb-half__foot">
              <text class="hb-label">{{ showCapacityFull ? copy.benefitSlotsFull : fmt(copy.benefitTrialFree, { n: trialDays }) }}</text>
              <text v-if="showCapacityManagement" class="hb-link nx-after-chevron">{{ lifecycleCopy.cardManage }}</text>
              <text v-else class="hb-pill nx-frosted-button" :class="{ 'hb-pill--muted': !trialOfferEnabled, 'hb-pill--wait': trialPillWait }">{{ trialPill[0] }}</text>
            </view>
          </template>
          <template v-else>
            <view class="hb-wt__media">
              <image class="hb-wt__art" :src="trialArt" mode="aspectFit" aria-hidden="true" />
              <NxTag class="hb-wt__tag" tone="brand" :label="fmt(copy.benefitTrialFree, { n: trialDays })" />
            </view>
            <view class="hb-wt__txt">
              <text class="hb-amount hb-wt__amount nx-num-amount">{{ estimateParts.whole }}<text class="hb-amount__dec">{{ estimateParts.cents }}</text><text v-if="estimateParts.known" class="hb-amount__unit">&nbsp;USDT</text></text>
              <text class="hb-sub">{{ fmt(copy.benefitTrialSub, { name: trialName }) }}</text>
              <view class="hb-wt__row">
                <text class="hb-label">{{ showCapacityFull ? copy.benefitSlotsFull : t.trial.homeNoPayment }}</text>
                <text v-if="showCapacityManagement" class="hb-link nx-after-chevron">{{ lifecycleCopy.cardManage }}</text>
                <text v-else class="hb-pill nx-frosted-button" :class="{ 'hb-pill--muted': !trialOfferEnabled, 'hb-pill--wait': trialPillWait }">{{ trialPill[1] }}</text>
              </view>
            </view>
          </template>
        </view>
      </view>
      <view v-if="pendingCount" class="hb-row" :class="{ 'hb-row--pair': pendingCount === 2 }">
        <view v-if="voucherPending" class="hb-card hb-pend" :class="{ 'hb-pend--wide': pendingCount === 1, 'hb-pop': popVoucher }" :style="{ '--hb-i': offerCount }" role="button" tabindex="0" :aria-label="`${pendingName} · ${copy.benefitVoucherReady} · ${copy.benefitVoucherUse}`" @click="useVoucherNow" @keydown.enter.prevent="useVoucherNow" @keydown.space.prevent="useVoucherNow">
          <view class="hb-icon" aria-hidden="true"><image class="hb-icon__img" :src="COUPON_ART" mode="aspectFit" /></view>
          <view class="hb-pend__text"><text class="hb-pend__title">{{ pendingName }}</text><text class="hb-pend__sub"><text class="hb-warn">{{ copy.benefitVoucherReady }}</text><template v-if="pendingCount === 1">{{ copy.benefitVoucherAuto }}</template></text></view>
          <text v-if="pendingCount === 1" class="hb-act nx-after-arrow">{{ copy.benefitVoucherUse }}</text>
          <view v-else class="hb-chev" aria-hidden="true"><svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></view>
        </view>
        <view v-if="trialPending" class="hb-card hb-pend" :class="{ 'hb-pend--wide': pendingCount === 1, 'hb-pop': popTrial }" :style="{ '--hb-i': offerCount + (voucherPending ? 1 : 0) }" :data-trial-state="status" role="button" tabindex="0" :aria-label="trialPendingAria" @click="openTrialDetails" @keydown.enter.prevent="openTrialDetails" @keydown.space.prevent="openTrialDetails">
          <view class="hb-icon" :class="{ 'hb-icon--dim': status === 'ended' }" aria-hidden="true"><image class="hb-icon__img hb-icon__img--device" :src="trialArt" mode="aspectFit" /><view v-if="online" class="hb-online home-benefits__online" /></view>
          <view v-if="pendingCount === 2" class="hb-pend__text">
            <text v-if="status === 'grace'" class="hb-pend__title"><text class="hb-pend__label">{{ `${lifecycleCopy.cardGraceTitle} ` }}</text><text class="hb-credit">{{ creditValue === null ? '—' : visibility.mask(creditValue.replace(/\.00$/, '')) }}<text v-if="creditValue !== null" class="hb-credit__unit">&nbsp;USDT</text></text></text>
            <text v-else class="hb-pend__title">{{ status === 'active' ? copy.benefitTrialActive : lifecycleCopy.endedTitle }}</text>
            <text v-if="status !== 'ended'" class="hb-pend__sub"><text class="hb-mono font-mono-tabular">{{ countdownText }}</text></text>
          </view>
          <view v-else class="hb-pend__text">
            <text class="hb-pend__title">{{ trialName }}</text>
            <text class="hb-pend__sub"><template v-if="status === 'ended'">{{ lifecycleCopy.endedTitle }}</template><template v-else>{{ status === 'active' ? copy.benefitTrialLeft : copy.benefitCreditLeft }}<text class="hb-mono font-mono-tabular">{{ countdownText }}</text></template></text>
          </view>
          <text v-if="pendingCount === 1 && status === 'ended'" class="hb-act nx-after-arrow">{{ lifecycleCopy.buyDevice }}</text>
          <template v-else>
            <view v-if="pendingCount === 1" class="hb-val"><text>{{ copy.benefitCredit }}</text><text class="hb-val__amount">{{ creditValue === null ? '—' : visibility.mask(creditValue) }}<text v-if="creditValue !== null" class="hb-val__unit">&nbsp;USDT</text></text></view>
            <view class="hb-chev" aria-hidden="true"><svg width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></view>
          </template>
        </view>
      </view>
    </view>
  </NxSection>
</template>
<script setup lang="ts">
import { computed, onUnmounted, ref, watch, type Ref } from "vue";
import NxSection from '@/components/ui/nx-section.vue';
import NxTag from '@/components/ui/nx-tag.vue';
import { useVoucher } from "@/store/voucher";
import { useVoucherClaimSheet } from "@/store/voucher-claim-sheet";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialConfig } from "@/store/trial-config";
import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { useDataVisibility } from "@/store/data-visibility";
import { useTrialPresentation } from '@/composables/use-trial-presentation';
import { useVoucherTargetAvailability } from '@/composables/use-voucher-target-availability';
import { useT } from "@/i18n/use-t";
import { useAuditUiCopy } from '@/i18n/audit-ui';
import { useTrialLifecycleCopy, formatTrialCountdown, formatTrialRemaining } from '@/i18n/trial-lifecycle';
import { fmt, fmtMoney } from '@/i18n/format';
import { formatAmount } from "@/lib/amount-display";
import { voucherBenefitSummary } from '@/lib/voucher-benefit-summary';
import { voucherSupportsSurface } from '@/lib/voucher-sheet-authority';
import { navTo } from '@/lib/route';
import { remoteApiEnabled } from '@/api/runtime';
import { productCatalogPresentation, productCatalogState } from '@/store/product-catalog';
import { productOutOfStock } from '@/store/product-availability';
import { isSingleSkuVoucher, type VoucherDef } from "@/mock/vouchers";

const COUPON_ART = '/static/img/home-glass-20260928/coupon.webp';
const copy = useAuditUiCopy(), t = useT(), lifecycleCopy = useTrialLifecycleCopy();
const voucher = useVoucher(), voucherSheet = useVoucherClaimSheet();
const trial = useFreeTrial(), trialCfg = useTrialConfig(), trialView = useTrialPresentation(), trialSheet = useTrialClaimSheet();
const visibility = useDataVisibility();

// Voucher: same remote/local sources as the previous home banner, split into claimable and claimed.
const voucherClaimable = computed(() => (remoteApiEnabled ? voucher.presentationClaimable : voucher.claimableVouchers).filter(row => voucherSupportsSurface(row, 'home')));
const claimedVouchers = computed(() => remoteApiEnabled
  ? voucher.presentationOffers.filter(row => !voucher.presentationClaimable.some(item => item.id === row.id))
  : voucher.claimedUnused);
const voucherTargetStatus = useVoucherTargetAvailability(() =>
  voucherClaimable.value.some(isSingleSkuVoucher) || claimedVouchers.value.some(isSingleSkuVoucher));
const voucherClaimed = computed(() => claimedVouchers.value.filter(row => voucherTargetStatus(row) !== "unavailable"));
const voucherOffer = computed(() => voucherClaimable.value.length > 0);
const voucherPending = computed(() => voucherClaimed.value.length > 0);
function faceValue(rows: VoucherDef[]) {
  const summary = voucherBenefitSummary(rows);
  const text = summary.amount != null ? fmtMoney(summary.amount).replace(/^\$/, '').replace(/\.00$/, '') : summary.percent != null ? summary.percent + '%' : '—';
  return { money: summary.amount != null, text, label: (summary.amount != null ? '$' : '') + text };
}
const offerFace = computed(() => faceValue(voucherClaimable.value));
const pendingName = computed(() => fmt(copy.value.benefitVoucherName, { v: faceValue(voucherClaimed.value).label }));

const status = computed(() => trialView.status.value);
const hasLifecycle = computed(() => status.value !== null && status.value !== 'none');
const eligibility = computed(() => trial.eligibility());
const capacityFull = computed(() => eligibility.value.reason === 'capacity-full');
const confirmedOffer = computed(() => trial.confirmedHomeOffer);
const showCapacityFull = computed(() => confirmedOffer.value?.capacityFull ?? capacityFull.value);
const showRestartOffer = computed(() => confirmedOffer.value?.status === 'ended');
const trialOffer = computed(() => showRestartOffer.value || (!hasLifecycle.value && trial.status === "none"
  && trialCfg.config.seatsLeftToday > 0 && (trial.showHeroPromo() || showCapacityFull.value)));
const trialPending = computed(() => status.value === 'active' || status.value === 'grace' || (status.value === 'ended' && !showRestartOffer.value));
const trialOfferEnabled = computed(() => trial.startRetryable ? eligibility.value.ok
  : trial.canOpenClaim() || trialView.actionsReady.value && capacityFull.value);
const trialName = computed(() => (confirmedOffer.value?.deviceName ?? trialView.deviceName.value)
  || (confirmedOffer.value?.reason === "product-unavailable" ? t.value.trial.pageTitle : '—'));
const trialProductOutOfStock = computed(() => {
  const productId = confirmedOffer.value?.productId;
  return !!productId && productCatalogState.status === 'ready'
    && productOutOfStock(productCatalogPresentation.value?.products.find(product => product.id === productId));
});
const trialDays = computed(() => confirmedOffer.value?.trialDays ?? trialView.config.value?.trialDays ?? trialCfg.config.trialDays);
const trialArt = computed(() => confirmedOffer.value ? confirmedOffer.value.imageUrl : trialView.imageUrl.value);
const online = computed(() => trialView.presentationReady.value && status.value === 'active');
// Same capped estimate the trial page and checkout quote (BUG 78), written with its unit USDT (03 §3.6); unknown is a bare 「—」.
const estimateText = computed(() => {
  const estimate = confirmedOffer.value ? confirmedOffer.value.estimatedOffsetUSD : trialView.estimatedOffsetUSD.value;
  return estimate === null ? '—' : formatAmount(estimate);
});
const estimateParts = computed(() => { const match = /^(.*?)(\.\d+)?$/.exec(estimateText.value)!; return { whole: match[1], cents: match[2] ?? '', known: estimateText.value !== '—' }; });
// The credit the trial gives toward a purchase: the figure and its unit USDT (01 §1.2, 03 §3.6.1); unknown is a bare 「—」.
const creditValue = computed(() => trialView.offsetUSD.value === null ? null : formatAmount(trialView.offsetUSD.value));
const creditText = computed(() => creditValue.value === null ? '—' : `${visibility.mask(creditValue.value)}\u00A0USDT`);
const countdownText = computed(() => trialView.remainingMs.value === null ? '—' : formatTrialCountdown(trialView.remainingMs.value));
// Keep the last confirmed label during a background read (BUG 14). [half pill, wide pill, screen-reader wording]
const offerState = computed(() => trial.lastReadFailed ? 'error' : trial.confirmedOfferState());
// A failed background re-read keeps the confirmed slots-full snapshot and its 「管理 ›」 entry (03 §3.4); the read recovers on its own.
const showCapacityManagement = computed(() => showCapacityFull.value);
const trialPill = computed<[string, string, string]>(() => {
  if (trial.authorityResultUnknown) return [copy.value.benefitTrialChecking, copy.value.benefitTrialChecking, lifecycleCopy.value.resultConfirming];
  if (showRestartOffer.value && offerState.value !== "error") return [copy.value.benefitTrialAgain, copy.value.benefitTrialAgain, copy.value.benefitTrialAgain];
  switch (offerState.value) {
    case "claimable": return [t.value.trial.homeClaimShort, copy.value.benefitTrialClaim, copy.value.benefitTrialClaim];
    case "error": return [copy.value.benefitTrialUnavailable, copy.value.benefitTrialUnavailable, copy.value.benefitTrialUnavailableAria];
    case "unavailable": return confirmedOffer.value?.reason === "product-unavailable" && trialProductOutOfStock.value
      ? [copy.value.benefitTrialOut, copy.value.benefitTrialOut, t.value.trial.heroProductUnavailable]
      : [t.value.trial.entryUnavailable, t.value.trial.entryUnavailable, lifecycleCopy.value.deviceUnclaimable];
    default: return [copy.value.benefitTrialChecking, copy.value.benefitTrialChecking, t.value.trial.entryChecking];
  }
});
// A re-read that keeps the confirmed claim label: the card says it is checking.
const trialRechecking = computed(() => trial.authorityStatus === 'loading' && !trialOfferEnabled.value
  && (trialPill.value[2] === copy.value.benefitTrialClaim || trialPill.value[2] === copy.value.benefitTrialAgain));
// Only a background re-read from a ready card waits before dimming (CSS delay), so a quick read never flashes.
// Pills that were already muted (out of stock, unavailable, or a retry after a failed read) stay muted.
const trialPillWait = computed(() => trialRechecking.value && !trialReadFailed.value);
// The name reads the state the card's bottom row shows: slots full stays in it while a failed read shows its pill.
const trialOfferLabel = computed(() => showCapacityManagement.value ? `${trialName.value} · ${copy.value.benefitSlotsFull} · ${lifecycleCopy.value.manageDevices}`
  : showCapacityFull.value ? `${trialName.value} · ${copy.value.benefitSlotsFull} · ${trialPill.value[2]}`
  : !trial.authorityResultUnknown && trial.status === "none" && (eligibility.value.ok || offerState.value === "claimable")
    ? fmt(copy.value.benefitTrialAria, { name: trialName.value })
  : `${trialName.value} · ${fmt(copy.value.benefitTrialFree, { n: trialDays.value })} · ${trialPill.value[2]}`);
// Slots full and a read in flight (a background recheck, or a retry after a failed read): say it is checking.
const trialOfferAria = computed(() => trialRechecking.value || (showCapacityFull.value && trial.authorityStatus === 'loading')
  ? `${trialOfferLabel.value} · ${t.value.trial.entryChecking}` : trialOfferLabel.value);
const trialPendingAria = computed(() => {
  if (status.value === 'ended') return `${trialName.value} · ${lifecycleCopy.value.endedTitle} · ${lifecycleCopy.value.buyDevice}`;
  const remaining = trialView.remainingMs.value === null ? '—' : formatTrialRemaining(trialView.remainingMs.value, lifecycleCopy.value.longRemaining);
  return `${trialName.value} · ${status.value === 'active' ? lifecycleCopy.value.activeTitle : lifecycleCopy.value.graceTitle} · ${status.value === 'active' ? lifecycleCopy.value.remainingLabel : lifecycleCopy.value.creditUntilLabel} ${remaining} · ${copy.value.benefitCredit} ${creditText.value} · ${lifecycleCopy.value.viewTrial}`;
});

const offerCount = computed(() => Number(voucherOffer.value) + Number(trialOffer.value));
const pendingCount = computed(() => Number(voucherPending.value) + Number(trialPending.value));

// One entrance per mount; a claimed offer turning into its pending card pops in once.
const entering = ref(false), popVoucher = ref(false), popTrial = ref(false);
let entered = false, enterTimer: ReturnType<typeof setTimeout> | undefined;
watch(() => offerCount.value + pendingCount.value > 0, shown => {
  if (!shown || entered) return;
  entered = true; entering.value = true;
  enterTimer = setTimeout(() => { entering.value = false; }, 900);
}, { immediate: true });
// uni-app wraps view events, so the flag is cleared on a timer instead of animationend.
const popTimers: ReturnType<typeof setTimeout>[] = [];
function pop(flag: Ref<boolean>) { flag.value = true; popTimers.push(setTimeout(() => { flag.value = false; }, 400)); }
// A claim can pass through a brief state with neither card, so remember that the offer was shown.
let voucherOfferSeen = false, trialOfferSeen = false;
watch(voucherPending, (pending, had) => { if (pending && !had && voucherOfferSeen) pop(popVoucher); });
watch(trialPending, (pending, had) => { if (pending && !had && trialOfferSeen) pop(popTrial); });
watch(voucherOffer, offer => { if (offer) voucherOfferSeen = true; }, { immediate: true });
watch(trialOffer, offer => { if (offer) trialOfferSeen = true; }, { immediate: true });
onUnmounted(() => { clearTimeout(enterTimer); popTimers.forEach(timer => clearTimeout(timer)); });

function openVoucher() {
  if ((!remoteApiEnabled || voucher.remoteStatus === 'ready') && voucher.claimableVouchers.some(row => voucherSupportsSurface(row, 'home'))) voucherSheet.show('home');
  else navTo('/pages/me/rewards-list?cat=voucher');
}
function useVoucherNow() { navTo('/pages/store/store'); }
function openTrialOffer() {
  if (showCapacityManagement.value) { navTo('/pages/me/devices'); return; }
  if (!trialOfferEnabled.value) return;
  if (capacityFull.value) { navTo('/pages/me/devices'); return; }
  trialSheet.show();
}
// An ended trial card reads 「选购设备 →」, so it opens the store; the other states open the trial details (BUG-991).
function openTrialDetails() { navTo(status.value === 'ended' ? '/pages/store/store' : '/pages/me/trial'); }
// A failed read recovers on its own (03 §3.5.2); it also holds across the next read and a tab remount.
const trialReadFailed = computed(() => trial.lastReadFailed || trial.authorityStatus === 'error');
</script>
<style scoped>
.hb-stack { display:flex;flex-direction:column;gap:12px; }
.hb-row { display:grid;grid-template-columns:minmax(0,1fr);gap:12px; }
.hb-row--pair { grid-template-columns:repeat(2,minmax(0,1fr)); }
.hb-card { position:relative;isolation:isolate;box-sizing:border-box;min-width:0;overflow:hidden;border-radius:var(--ui-radius-surface);background:var(--v5-surface);border:1px solid var(--v5-border);box-shadow:var(--v5-glass-shadow);color:var(--v5-ink);cursor:pointer;-webkit-tap-highlight-color:transparent; }
.hb-card[aria-disabled="true"] { cursor:default; }
.hb-card:focus-visible { outline:2px solid var(--v5-brand);outline-offset:2px; }
/* One corner glow per offer card at about 9% (04 §4.1). */
.hb-glow-warn { --hb-glow:color-mix(in srgb,var(--v5-warning) 9%,transparent); }
.hb-glow-cyan { --hb-glow:color-mix(in srgb,var(--v5-tech-cyan) 9%,transparent); }
/* Offer cards: liquid-glass soft-edge card, the check-in card's material (04.1 签到); pending cards stay solid.
   The corner glow is a background layer under the sheen, so the sheen, inner rim and highlight paint over it.
   The transparent border keeps the layout and the forced-colors outline; the fill stops inside it so the rim is the outer edge. */
.hb-half,.hb-wv,.hb-wt {
  --hb-fill:rgba(255,255,255,.045);--hb-rim:rgba(255,255,255,.10);--hb-highlight:rgba(255,255,255,.20);
  --hb-bottom:rgba(0,0,0,.40);--hb-sheen:rgba(255,255,255,.06);--hb-shadow:0 12px 32px rgba(0,0,0,.35);
  border-color:transparent;
  background:linear-gradient(145deg,var(--hb-sheen),transparent 40%,transparent 70%,var(--hb-sheen)),radial-gradient(circle 110px at 40px 30px,var(--hb-glow),transparent),var(--hb-fill);
  background-clip:padding-box;
  box-shadow:inset 0 0 0 1px var(--hb-rim),inset 0 7px 10px -7px var(--hb-highlight),inset 3px 0 12px -8px var(--hb-highlight),inset 0 -8px 14px -8px var(--hb-bottom),var(--hb-shadow);
}
[data-theme="light"] .hb-half,[data-theme="light"] .hb-wv,[data-theme="light"] .hb-wt {
  --hb-fill:rgba(255,255,255,.58);--hb-rim:rgba(73,94,125,.12);--hb-highlight:rgba(255,255,255,.95);
  --hb-bottom:rgba(87,115,155,.16);--hb-sheen:rgba(255,255,255,.30);--hb-shadow:0 2px 8px rgba(20,16,8,.05);
}
/* Same fallbacks as the shared glass: surface-2 solid without sheen under reduced transparency or high contrast; system colours under forced colours. */
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .hb-half,.hb-wv,.hb-wt { background:var(--v5-surface-2); }
}
@media (forced-colors: active) {
  .hb-half,.hb-wv,.hb-wt { background:Canvas;box-shadow:none;outline:1px solid CanvasText;outline-offset:-1px;backdrop-filter:none;-webkit-backdrop-filter:none; }
}

.hb-amount { display:block;font-weight:500;letter-spacing:-.02em;color:var(--v5-brand);white-space:nowrap; }
.hb-amount__minor { font-size:max(12px,.55em);color:var(--v5-ink-3); }
/* Unit after the trial estimate (01 §1.2): max(12px, .4em), 500, auxiliary; U+00A0 keeps it on the figure's line (03 §3.6.1). */
.hb-amount__unit { font:500 max(12px,.4em)/1 var(--font-v5);letter-spacing:0;color:var(--v5-ink-3); }
.hb-amount__dec { color:var(--v5-ink-3); }
.hb-label { min-width:0;font:400 12px/16px var(--font-v5);color:var(--v5-ink-3);overflow-wrap:break-word; }
.hb-sub { font:400 12px/16px var(--font-v5);color:var(--v5-ink-3);overflow-wrap:break-word; }
/* Brand liquid-glass S button (same fill override as the previous trial CTA); the whole card is the control. */
.hb-pill { --ui-button-fill:color-mix(in srgb,var(--v5-brand) 14%,transparent);--ui-button-ink:var(--v5-brand);--ui-button-solid:color-mix(in srgb,var(--v5-brand) 12%,var(--v5-surface));position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:32px;max-width:100%;padding:7px 12px;border-radius:var(--v5-radius-full);font:var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5);white-space:nowrap; }
/* A background re-read (--wait) keeps the pill at full strength for 400ms before it dims, also when the card mounts mid-read,
   so a quick read never flashes; the restore fades. Reduced motion: the global rule makes both instant. */
.hb-pill { transition:opacity 180ms ease; }
.hb-pill--muted { opacity:.5; }
.hb-pill--muted.hb-pill--wait { animation:hb-pill-wait 180ms ease 400ms backwards; }
@keyframes hb-pill-wait { from { opacity:1; } }
/* Reduced motion: keep the 400ms threshold but switch at once, no fade either way (the global rule would drop the delay). */
@keyframes hb-pill-hold { from, to { opacity:1; } }
@media (prefers-reduced-motion:reduce) {
  .hb-pill { transition:none; }
  .hb-pill--muted.hb-pill--wait { animation:hb-pill-hold 400ms linear 0s 1 !important; }
}
.hb-link { flex:none;display:inline-flex;align-items:center;min-height:44px;font:var(--ui-type-text-link-weight) 13px/18px var(--font-v5);color:var(--v5-ink-3);white-space:nowrap; }

/* Half offer card */
.hb-half { display:flex;flex-direction:column;min-height:208px; }
.hb-half__top { height:76px;padding:8px 0 0 6px;box-sizing:border-box; }
.hb-half__art { display:block;width:84px;height:84px;margin-top:-6px; }
/* Device art from the pedestal set carries wide transparent margins for tier framing, so it renders at 1.5× its slot to keep the device the size the board draws. */
.hb-half__art--device { width:126px;height:126px;margin:-30px 0 0 -21px; }
.hb-half__main { flex:1;padding:4px 14px 12px; }
.hb-half__amount { font-size:32px;line-height:38px; }
.hb-half__sub { display:block;margin-top:2px;font:400 12px/16px var(--font-v5);color:var(--v5-ink-3);overflow-wrap:break-word; }
/* Same as the wide trial footer: when the label and the pill do not fit side by side, the label goes above and the pill below, each on one line. */
.hb-half__foot { display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 8px;box-sizing:border-box;min-height:52px;padding:4px 10px 4px 14px; }
.hb-perf { position:relative;margin:0 14px;border-top:1px dashed var(--v5-border-strong); }
.hb-perf::before,.hb-perf::after { content:"";position:absolute;top:-9px;box-sizing:content-box;width:16px;height:16px;border-radius:50%;background:var(--v5-bg);border:1px solid var(--hb-rim); }
.hb-perf::before { left:-23px; }
.hb-perf::after { right:-23px; }
.hb-rule { height:1px;margin:0 14px;background:var(--v5-border); }

/* Full-width voucher ticket */
.hb-wv { display:flex;align-items:stretch;min-height:104px; }
.hb-wv__art { flex:none;align-self:center;width:80px;height:80px;margin:0 2px 0 6px; }
.hb-wv__txt { flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;padding:12px 8px 12px 4px; }
.hb-wv__amount { font-size:32px;line-height:38px; }
.hb-vperf { position:relative;align-self:stretch;margin:14px 0;border-left:1px dashed var(--v5-border-strong); }
.hb-vperf::before,.hb-vperf::after { content:"";position:absolute;left:-9px;box-sizing:content-box;width:16px;height:16px;border-radius:50%;background:var(--v5-bg);border:1px solid var(--hb-rim); }
.hb-vperf::before { top:-23px; }
.hb-vperf::after { bottom:-23px; }
.hb-wv__stub { flex:none;display:flex;align-items:center;justify-content:center;width:92px; }

/* Full-width trial offer */
.hb-wt { display:flex;align-items:center;gap:6px;min-height:136px;padding:8px 12px 8px 4px; }
.hb-wt__media { position:relative;flex:none;width:124px;height:124px; }
.hb-wt__art { display:block;width:186px;height:186px;margin:-31px; }
.hb-wt__tag { position:absolute;top:2px;left:8px; }
.hb-wt__txt { flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start; }
.hb-wt__amount { font-size:28px;line-height:34px; }
/* The footer wraps when the label and the button do not fit side by side (320 width, long languages): label above, button below, button text on one line. */
.hb-wt__row { display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 8px;width:100%;margin-top:6px; }
/* When the label and the action do not fit on one line, the action wraps to the card's bottom-right corner, not under the label. */
.hb-wt__row > .hb-pill,.hb-wt__row > .hb-link,.hb-half__foot > .hb-pill,.hb-half__foot > .hb-link { margin-left:auto; }

/* Claimed (pending) cards */
.hb-pend { display:flex;align-items:center;gap:8px;min-height:64px;padding:9px 10px;border-radius:18px; }
.hb-pend--wide { gap:10px;padding:9px 14px 9px 10px; }
/* Thumbnail slot without a tile: the art itself is the mark. Both drawings carry transparent margins, so they draw larger than the slot;
   the pedestal device art (about 40% margin) draws at 1.5× like the offer cards. */
.hb-icon { position:relative;flex:none;display:grid;place-items:center;width:44px;height:44px; }
.hb-icon__img { width:52px;height:52px;margin:-4px; }
.hb-icon__img--device { width:66px;height:66px;margin:-11px; }
.hb-icon--dim .hb-icon__img { opacity:.5;filter:grayscale(1); }
.hb-online { position:absolute;right:1px;bottom:3px;width:8px;height:8px;border-radius:50%;background:var(--v5-success);box-shadow:0 0 0 2px var(--v5-surface); }
.hb-pend__text { flex:1;min-width:0; }
.hb-pend__title { display:block;font:500 14px/20px var(--font-v5);color:var(--v5-ink);overflow-wrap:break-word; }
.hb-pend--wide .hb-pend__title { font-size:15px; }
.hb-pend__label { font-weight:400;color:var(--v5-ink-3); }
.hb-credit { color:var(--v5-brand);white-space:nowrap; }
.hb-credit__unit { font:500 12px/16px var(--font-v5);color:var(--v5-ink-3);white-space:nowrap; }
.hb-pend__sub { display:block;margin-top:2px;font:400 12px/16px var(--font-v5);color:var(--v5-ink-3);overflow-wrap:break-word; }
.hb-pend--wide .hb-pend__sub { font-size:13px;line-height:18px; }
.hb-warn { color:var(--v5-warning-ink); }
.hb-mono { font-size:12px;color:var(--v5-warning-ink);white-space:nowrap; }
.hb-act { flex:none;font:500 13px/18px var(--font-v5);color:var(--v5-brand);white-space:nowrap; }
.hb-val { flex:none;text-align:right;font:400 12px/16px var(--font-v5);color:var(--v5-ink-3);white-space:nowrap; }
.hb-val__amount { display:block;margin-top:2px;font:500 15px/20px var(--font-v5);color:var(--v5-brand); }
.hb-val__unit { font:500 12px/16px var(--font-v5);color:var(--v5-ink-3); }
.hb-chev { flex:none;width:16px;height:16px;color:var(--v5-ink-4); }
.hb-chev :deep(svg) { display:block; }

/* Motion: one entrance with a short stagger, one pop when an offer becomes a pending card. */
.hb-stack--enter .hb-card { animation:hb-rise 420ms cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(var(--hb-i, 0) * 70ms); }
.hb-card.hb-pop { animation:hb-pop 320ms cubic-bezier(.2,.9,.3,1.25) backwards; }
@keyframes hb-rise { from { opacity:0;transform:translateY(12px); } }
@keyframes hb-pop { from { opacity:0;transform:scale(.92); } }

@media (max-width:350px) {
  .hb-half__top { height:66px;padding:6px 0 0 4px; }
  .hb-half__art { width:72px;height:72px; }
  .hb-half__art--device { width:108px;height:108px;margin:-26px 0 0 -18px; }
  .hb-half__main,.hb-half__foot { padding-left:12px; }
  .hb-half__foot { gap:6px 4px;padding-right:8px; }
  .hb-half__foot .hb-pill { padding-inline:11px; }
  .hb-half__amount,.hb-wv__amount { font-size:28px;line-height:34px; }
  .hb-wv__art { width:64px;height:64px;margin-left:4px; }
  .hb-wv__stub { width:80px; }
  .hb-pill { padding-inline:12px; }
  .hb-pend:not(.hb-pend--wide) { padding:9px 8px; }
  .hb-pend:not(.hb-pend--wide) .hb-icon { width:36px;height:36px; }
  .hb-pend:not(.hb-pend--wide) .hb-icon__img { width:42px;height:42px;margin:-3px; }
  .hb-pend:not(.hb-pend--wide) .hb-icon__img--device { width:54px;height:54px;margin:-9px; }
  .hb-pend .hb-pend__title { font-size:13px;line-height:18px; }
  .hb-pend.hb-pend--wide .hb-pend__sub { font-size:12px;line-height:16px; }
  .hb-pend:not(.hb-pend--wide) .hb-mono { font-size:11px; }
}
/* Below 390 the half cards drop the arrow (the whole card is the entry) so the credit figure and its unit stay on one line. */
@media (max-width:389px) {
  .hb-pend:not(.hb-pend--wide) .hb-chev { display:none; }
}
@media (prefers-reduced-motion:reduce) {
  .hb-card,.hb-stack--enter .hb-card,.hb-card.hb-pop { animation:none;transition:none; }
}
</style>
