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
      <text class="block" :style="priceLabelStyle">{{ t.marketplace.price }}</text>
      <text class="block tabular-nums" :style="priceStyle">${{ priceText }}</text>
      <view class="flex items-center justify-between" style="margin-top: 6px">
        <text :style="lastSaleStyle">{{ lastSaleText }}</text>
        <text class="tabular-nums" :style="deltaStyle">{{ deltaPct === null ? "—" : `${isUp ? "+" : ""}${deltaPct}%` }}</text>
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
const priceLabelStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-ink-3)",
  letterSpacing: "0.04em",
};
const priceStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "15px",
  letterSpacing: "-0.014em",
  color: "var(--v5-ink)",
};
const lastSaleStyle: CSSProperties = {
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-ink-3)",
};
const deltaStyle = computed<CSSProperties>(() => ({
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 600,
  color: isUp.value ? "var(--v5-success)" : "var(--v5-brand-2)",
}));

import GenesisArtwork from "@/components/genesis/genesis-artwork.vue";
</script>
