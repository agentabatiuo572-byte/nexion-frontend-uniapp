<!--
  GiftTrialStopMenu — detail-hero "⋯" action sheet (trial-device.html `detail-menu`).
  Built on shared NxSheet with theme-mask, device instance subtitle and a single neutral stop row
  (destructive red is reserved for the final confirmation dialog, DS 03 §3.1).
-->
<template>
  <NxSheet :open="open" :title="deviceName" theme-mask @close="emit('close')">
    <template #subtitle>
      <view class="gift-stop-menu__sub">
        <NxCodeValue v-if="instanceNo" class="gift-stop-menu__code" :value="instanceNo" :label="deviceName" :copyable="false" />
        <text v-if="instanceNo" class="gift-stop-menu__sep" aria-hidden="true">·</text>
        <text class="gift-stop-menu__source">{{ t.giftTrial.sourceLabel }}</text>
      </view>
    </template>
    <view class="gift-stop-menu__group" role="group" :aria-label="t.myDevices.inventoryMoreActions">
      <view
        class="gift-stop-menu__row"
        role="button"
        tabindex="0"
        @click="onSelectStop"
        @keydown.enter.stop.prevent="onSelectStop"
        @keydown.space.stop.prevent="onSelectStop"
      >
        <view class="gift-stop-menu__icon" aria-hidden="true">
          <NxIcon name="power" :size="18" />
        </view>
        <view class="gift-stop-menu__copy">
          <text class="gift-stop-menu__label">{{ t.giftTrial.stop }}</text>
          <text class="gift-stop-menu__desc">{{ t.giftTrial.stopNote }}</text>
        </view>
      </view>
    </view>
  </NxSheet>
</template>

<script setup lang="ts">
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxSheet from "@/components/ui/nx-sheet.vue";
import { useT } from "@/i18n/use-t";

defineProps<{
  open: boolean;
  deviceName: string;
  instanceNo?: string;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "stop"): void;
}>();

const t = useT();

function onSelectStop() {
  emit("stop");
}
</script>

<style scoped>
.gift-stop-menu__sub {
  display: flex;
  flex-wrap: nowrap;
  align-items: baseline;
  column-gap: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
  row-gap: calc(var(--v5-space-1) / 2);
  min-width: 0;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
}
.gift-stop-menu__code {
  max-width: 100%;
  color: var(--v5-ink-2);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-inline-figure)/var(--ui-type-list-subtitle-lh) var(--font-metric);
  letter-spacing: 0;
}
.gift-stop-menu__sep {
  flex: none;
  white-space: nowrap;
  color: var(--v5-ink-3);
}
.gift-stop-menu__source {
  flex: none;
  white-space: nowrap;
  min-width: 0;
  overflow-wrap: break-word;
}
.gift-stop-menu__group {
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
  overflow: hidden;
}
.gift-stop-menu__row {
  width: 100%;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: var(--v5-space-3);
  min-height: 56px;
  padding: var(--v5-space-3) var(--v5-space-4);
  text-align: left;
  cursor: pointer;
}
.gift-stop-menu__row:active {
  opacity: .75;
}
.gift-stop-menu__row:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: -2px;
}
.gift-stop-menu__icon {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  background: var(--v5-surface-3);
  color: var(--v5-ink-2);
}
.gift-stop-menu__copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: calc(var(--v5-space-1) / 2);
}
.gift-stop-menu__label {
  display: block;
  color: var(--v5-ink);
  font: var(--ui-type-body-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gift-stop-menu__desc {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  overflow-wrap: break-word;
}
</style>
