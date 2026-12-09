<!--
  TopupOrderBanner — 为订单／本次购买充值 banner of the top-up home (board 02), also shown on the USDT network and address
  pages when they carry the home's context. One uniform tint card (.nx-tint): amber while short, brand once covered; the
  shortfall line, or the balance once covered; the order's countdown while short. State from useTopupReturn.
-->
<template>
  <view v-if="orderTopup" class="topup-order nx-tint" :class="{ 'is-done': topupCovered }" role="status">
    <view class="topup-order__t"><view class="topup-order__dot" aria-hidden="true" /><text>{{ topupCovered ? payCopy.topupDone : orderTopup.orderNo ? payCopy.topupFor : payCopy.topupForPurchase }}</text></view>
    <text v-if="orderTopupLeft !== null && orderTopupLeft > 0" class="topup-order__d"><template v-if="trialReturn && orderTopupLeft < 0.01">{{ trialCopy.coShortTiny }}</template><template v-else>{{ fillCopy(payCopy.topupNeed, { name: orderTopup.name }) }}<text class="topup-order__b">{{ formatGroupedAmount(orderTopupLeft, shortfallPrecision) }}{{ '\u00A0' }}USDT</text>{{ orderTopup.orderNo ? payCopy.topupNeedTail : payCopy.topupNeedTailPurchaseShort }}</template></text>
    <text v-else-if="topupCovered" class="topup-order__d">{{ fillCopy(orderTopup.orderNo ? payCopy.topupEnough : payCopy.topupEnoughPurchase, { amt: formatGroupedAmount(app.user.usdtBalance) }) }}</text>
    <!-- Amounts kept from the last confirmed read while the trial's current read fails (review T09, R2): one warning line. -->
    <view v-if="trialFundingFromLastRead" class="topup-order__retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
    <view v-if="!topupCovered && orderTopup.orderNo && orderCloseLeft !== null" class="topup-order__cd">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
      <text>{{ fillCopy(payCopy.topupCloses, { t: orderCloseLeft }) }}</text>
    </view>
  </view>
  <!-- The trial purchase this top-up is for is refused (review T09, R4): the banner's place holds the result, so the banner and
       the 返回继续支付 bar do not vanish without a word. -->
  <TrialStateDenied v-else-if="trialReturn && trialFundingDenied" class="topup-order-denied" :cause="trialFundingDenial" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useApp } from "@/store/app";
import { useLocaleStore } from "@/store/locale";
import { purchasePaymentCopy, fillCopy } from "@/lib/purchase-payment-copy";
import { formatGroupedAmount } from "@/lib/amount-display";
import { useTrialPurchaseCopy } from "@/i18n/trial-purchase";
import type { TopupReturn } from "@/composables/use-topup-return";
import { useT } from "@/i18n/use-t";
import TrialStateDenied from "@/components/trial/trial-state-denied.vue";

const props = defineProps<{ state: TopupReturn }>();
const { trialReturn, orderTopup, orderTopupLeft, shortfallPrecision, topupCovered, orderCloseLeft, trialFundingDenied, trialFundingDenial, trialFundingFromLastRead } = props.state;
const t = useT();
const app = useApp();
const locale = useLocaleStore();
const payCopy = computed(() => purchasePaymentCopy(locale.code));
const trialCopy = useTrialPurchaseCopy();
</script>

<style scoped>
/* The order card keeps its corner hue as one uniform tint (.nx-tint): amber while short, brand once covered. */
.topup-order { --nx-tint: var(--v5-warning); margin: 0 16px 16px; padding: var(--v5-space-4); border-radius: var(--ui-radius-surface); }
.topup-order.is-done { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-brand); }
.topup-order__t { display: flex; align-items: center; gap: var(--v5-space-2); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color: var(--v5-ink); }
.topup-order__dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--v5-warning); }
.topup-order.is-done .topup-order__dot { background: var(--v5-brand); }
.topup-order__d { display: block; margin-top: 6px; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.topup-order__b { font-weight: 500; color: var(--v5-ink); }
.topup-order__retained { display: flex; align-items: flex-start; gap: 8px; margin-top: var(--v5-space-2); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.topup-order__retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.topup-order-denied { margin: 0 16px 16px; }
.topup-order__cd { display: flex; align-items: center; gap: 6px; margin-top: var(--v5-space-2); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
</style>
