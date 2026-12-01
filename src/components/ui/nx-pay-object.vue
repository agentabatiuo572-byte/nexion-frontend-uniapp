<!-- The pending payment a centred confirm is about (03 §3.5 居中确认框): the object once (machine art and name) and the amount
     on its own line (label and figure, 10.2: page-title size, Montserrat 500, unit 12/16 secondary), in place of a sentence.
     Used by the global confirm() and by the payment sheet's own notices. -->
<template>
  <view class="nx-pay-object">
    <view class="nx-pay-object__item">
      <DeviceArt class="nx-pay-object__art" :src="image" />
      <text class="nx-pay-object__name">{{ name }}</text>
    </view>
    <view class="nx-pay-object__amount">
      <text class="nx-pay-object__label">{{ label }}</text>
      <CheckoutAmount class="nx-pay-object__value" :value="amount" :currency="currency" :precision="precision" />
    </view>
  </view>
</template>
<script setup lang="ts">
import DeviceArt from '@/components/device-art.vue';
import CheckoutAmount from '@/components/checkout/CheckoutAmount.vue';
withDefaults(defineProps<{ name: string; image?: string | null; label: string; amount: string | number | null | undefined;
  currency: 'USD' | 'USDT'; precision?: 2 | 4 | 6 | 'full' }>(), { image: null, precision: 2 });
</script>
<style scoped>
/* Blocks 16px apart (03 §3.5: 16–20px); the dialog grows taller instead of squeezing them. */
.nx-pay-object { align-self: stretch; display: flex; flex-direction: column; gap: 16px; margin-top: 16px; text-align: left; }
.nx-pay-object__item { display: flex; align-items: center; gap: 12px; padding: 8px 12px 8px 6px; border-radius: 12px; background: var(--v5-surface-2); }
.nx-pay-object__art { flex: none; width: 48px; height: 48px; margin: -4px 0; }
.nx-pay-object__name { flex: 1 1 auto; min-width: 0; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.nx-pay-object__amount { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.nx-pay-object__label { color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.nx-pay-object__value { color: var(--v5-ink); font-size: var(--ui-type-page-title); line-height: var(--ui-type-page-title-lh); }
.nx-pay-object__value :deep(.checkout-amount__unit) { font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
</style>
