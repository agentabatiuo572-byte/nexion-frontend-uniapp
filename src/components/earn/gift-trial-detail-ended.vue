<!--
  GiftTrialDetailEnded — ended state card for gift-code trial devices
  (trial-device.html `stop-success`, `ended`, `ended-expired-no-buy`).
  Shows muted grayscale artwork, ended title, device name, source tag and authoritative end reason + time.
-->
<template>
  <view class="gift-ended">
    <view class="gift-ended__art" aria-hidden="true">
      <DeviceArt class="gift-ended__img" :src="imageSrc" />
    </view>
    <text class="gift-ended__title" role="heading" aria-level="2">{{ t.giftTrial.endedTitle }}</text>
    <text v-if="productName" class="gift-ended__name">{{ productName }}</text>
    <view class="gift-ended__facts">
      <view class="gift-ended__fact">
        <text class="gift-ended__k">{{ t.giftTrial.sourceField }}</text>
        <view class="gift-ended__v">
          <NxSourceTag class="gift-ended__tag" :label="t.giftTrial.sourceLabel" />
        </view>
      </view>
      <view class="gift-ended__fact">
        <text class="gift-ended__k">{{ t.giftTrial.endedAtField }}</text>
        <text class="gift-ended__v gift-ended__time">{{ endedAtText }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import DeviceArt from "@/components/device-art.vue";
import NxSourceTag from "@/components/ui/nx-source-tag.vue";
import { dateLocale } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import { formatGiftTrialEndedAt, resolveGiftTrialImage } from "./gift-trial-display";

const props = defineProps<{
  productName?: string | null;
  productNo?: string | null;
  imageUrl?: string | null;
  reason: "USER_STOPPED" | "EXPIRED" | null | undefined;
  endedAt: number | null | undefined;
}>();

const t = useT();
const imageSrc = computed(() => props.imageUrl || resolveGiftTrialImage(null, props.productNo));
const endedAtText = computed(() => formatGiftTrialEndedAt(props.reason, props.endedAt, t.value.giftTrial, dateLocale()));
</script>

<style scoped>
.gift-ended {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  border-radius: var(--ui-radius-surface);
  background: var(--v5-surface);
  padding: var(--v5-space-6) var(--ui-space-inset-hero) var(--ui-space-inset-hero);
}
[data-theme="light"] .gift-ended {
  box-shadow: var(--v5-glass-shadow);
}
.gift-ended__art {
  position: relative;
  width: 100%;
  height: 150px;
  display: grid;
  place-items: center;
}
.gift-ended__art::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: var(--v5-space-4);
  width: 150px;
  height: 18px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-bg) 65%, transparent), transparent);
  pointer-events: none;
}
[data-theme="light"] .gift-ended__art::after {
  background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-ink) 20%, transparent), transparent);
}
.gift-ended__img {
  position: relative;
  z-index: 1;
  width: 200px;
  height: 200px;
  margin-top: -14px;
  filter: grayscale(1);
  opacity: .5;
}
.gift-ended__title {
  display: block;
  margin-top: var(--v5-space-3);
  color: var(--v5-ink);
  font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5);
  text-wrap: balance;
}
.gift-ended__name {
  display: block;
  margin-top: var(--v5-space-1);
  color: var(--v5-ink);
  font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gift-ended__facts {
  width: 100%;
  box-sizing: border-box;
  margin-top: var(--v5-space-4);
  border-radius: var(--v5-radius-s);
  background: var(--v5-surface-2);
  padding: var(--v5-space-1) var(--v5-space-4);
}
.gift-ended__fact {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--v5-space-3);
  min-height: 44px;
  padding-block: var(--v5-space-2);
  box-sizing: border-box;
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
}
.gift-ended__fact + .gift-ended__fact {
  border-top: 1px solid color-mix(in srgb, var(--v5-ink) 6%, transparent);
}
.gift-ended__k {
  flex: none;
  color: var(--v5-ink-3);
  white-space: nowrap;
}
.gift-ended__v {
  min-width: 0;
  display: flex;
  justify-content: flex-end;
  text-align: right;
}
.gift-ended__tag {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gift-ended__time {
  display: block;
  color: var(--v5-ink);
  font-weight: var(--ui-type-list-title-weight);
  font-variant-numeric: tabular-nums;
  overflow-wrap: break-word;
}
</style>
