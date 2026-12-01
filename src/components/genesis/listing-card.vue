<!-- ListingCard — marketplace listing tile + Buy CTA (marketplace/page.tsx ListingCard). -->
<template>
  <view class="nx-glass-card overflow-hidden" :style="cardStyle">
    <!-- NFT visual -->
    <view class="relative flex items-center justify-center" :style="artStyle">
      <GenesisArtwork context="holding" :serial="l.holdingNo ?? l.tokenId" style="position: absolute; inset: 0" />
      <view class="mc-pulse" :style="dotStyle" />
    </view>
    <!-- Meta -->
    <view style="padding: 12px">
      <!-- Field name in ink-3 over the price as the card's main figure (01 §1.1.1 字段名与数值, §1.2 主金额; 10.1 卡内主数值);
           last sale is a meta line and the change a semantic inline figure (10.1 辅助数值, 行内数值). -->
      <text class="listing-card__label">{{ t.marketplace.price }}</text>
      <text class="listing-card__price nx-num-amount">${{ priceText }}</text>
      <view class="flex items-center justify-between" style="margin-top: 6px">
        <text class="listing-card__meta">{{ lastSaleText }}</text>
        <text class="listing-card__delta nx-num-metric" :class="deltaPct === null || delta === 0 ? '' : isUp ? 'listing-card__delta--up' : 'listing-card__delta--down'">{{ deltaPct === null ? "—" : `${isUp ? "+" : ""}${deltaPct}%` }}</text>
      </view>
      <!-- Buy repeats in every listing on a soft-glass card (03 §3.1, P-67): the card's text action in its footer row, brand
           ink, no fill or rim, 44px target, 50% when grey; the page's reason describes it. -->
      <view class="nx-card-footer" style="margin-top: 12px">
        <view class="nx-card-action" role="button" tabindex="0" :aria-disabled="disabled ? 'true' : 'false'" :aria-describedby="describedBy"
          @click="!disabled && emit('buy')" @keydown.enter.prevent="!disabled && emit('buy')" @keydown.space.prevent="!disabled && emit('buy')"><text>{{ t.marketplace.buyCta }}</text></view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { formatGenesisPrice } from "@/lib/genesis-marketplace-presentation";
import { displayGenesisHoldingId } from "@/lib/genesis-holding-id";
import { computed, type CSSProperties } from "vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";

export interface Listing {
  tokenId: string | number;
  holdingNo?: string;
  priceUSDT: number;
  lastSaleUSDT: number | null;
  seller: string;
  listedAt: number;
  traits: { tier: string; boost: string; mintYear: number };
}

// describedBy: the id of the reason the page shows for a grey Buy (03 §3.1 禁用原因, 读屏描述指向它).
const props = defineProps<{ l: Listing; disabled?: boolean; describedBy?: string }>();
const emit = defineEmits<{ buy: [] }>();

const t = useT();

const delta = computed(() => props.l.lastSaleUSDT === null ? 0 : props.l.priceUSDT - props.l.lastSaleUSDT);
const deltaPct = computed<string | null>(() =>
  props.l.lastSaleUSDT && props.l.lastSaleUSDT > 0
    ? ((delta.value / props.l.lastSaleUSDT) * 100).toFixed(0)
    : null,
);
const isUp = computed(() => delta.value > 0);
const priceText = computed(() => formatGenesisPrice(props.l.priceUSDT));
const lastSaleText = computed(() => props.l.lastSaleUSDT === null
  ? "—" : fmt(t.value.marketplace.lastSale, { price: formatGenesisPrice(props.l.lastSaleUSDT) }));

// Collectible tile — filled surface, no border (single visual difference).
const cardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  borderRadius: "var(--nx-glass-radius)",
  background: "var(--nx-glass-fill)",
};
const artStyle: CSSProperties = {
  aspectRatio: "1 / 1",
};
const tokenIdStyle: CSSProperties = {
  marginTop: "4px",
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "20px",
  letterSpacing: "-0.014em",
  color: "var(--v5-ink)",
  lineHeight: 1,
};
const founderStyle: CSSProperties = {
  marginTop: "4px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.06em",
  color: "var(--v5-warning)",
};
const dotStyle: CSSProperties = {
  position: "absolute",
  top: "8px",
  right: "8px",
  width: "6px",
  height: "6px",
  borderRadius: "999px",
  background: "var(--v5-success)",
};
import GenesisArtwork from "@/components/genesis/genesis-artwork.vue";
</script>
<style scoped>
.listing-card__label { display: block; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.listing-card__price { display: block; margin-top: 4px; color: var(--v5-ink); font-weight: var(--ui-type-card-figure-weight); font-size: var(--ui-type-card-figure); line-height: var(--ui-type-card-figure-lh); }
.listing-card__meta { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.listing-card__delta { color: var(--v5-ink-3); font-weight: var(--ui-type-inline-figure-weight); font-size: var(--ui-type-inline-figure); line-height: var(--ui-type-inline-figure-lh); }
.listing-card__delta--up { color: var(--v5-success-ink); }
.listing-card__delta--down { color: var(--v5-danger); }
</style>
