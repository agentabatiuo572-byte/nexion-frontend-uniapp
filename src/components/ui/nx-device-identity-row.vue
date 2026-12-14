<!--
  NxDeviceIdentityRow — reusable device identity row across Device Detail, Warehouse, Earn, action menus
  and stop-confirm dialogs.
  `instanceNo` is strictly opt-in: pass it ONLY in menus and confirmation dialogs (never on normal cards).
  All text, badges and trailing content come from props/slots with zero hardcoded copy.
-->
<template>
  <view class="nx-device-id" :class="[`nx-device-id--${surface}`, { 'nx-device-id--compact': compact, 'nx-device-id--inline': inline, 'nx-device-id--muted': muted, 'nx-device-id--no-art': !showArt || inline }]">
    <view v-if="showArt && !inline" class="nx-device-id__art" :class="[`nx-device-id__art--${artSize}`, { 'nx-device-id__art--muted': muted }]" aria-hidden="true">
      <DeviceArt class="nx-device-id__artwork" :device="device" :src="image" />
    </view>
    <view v-if="inline" class="nx-device-id__inline-wrap">
      <view v-if="instanceNo" class="nx-device-id__meta-flow">
        <text class="nx-device-id__inline-name">{{ name }}</text>
        <text class="nx-device-id__sep" aria-hidden="true">·</text>
        <NxCodeValue class="nx-device-id__instance" :value="instanceNo" :label="name" :copyable="false" />
        <template v-for="(item, idx) in metaList" :key="idx">
          <text class="nx-device-id__sep" aria-hidden="true">·</text>
          <text class="nx-device-id__meta-item">{{ item }}</text>
        </template>
      </view>
      <text v-else class="nx-device-id__meta-line">
        <text class="nx-device-id__inline-name">{{ name }}</text>
        <template v-for="(item, idx) in metaList" :key="idx"><text class="nx-device-id__sep" aria-hidden="true"> · </text><text class="nx-device-id__meta-item">{{ item }}</text></template>
      </text>
      <view v-if="$slots.badge" class="nx-device-id__badge"><slot name="badge" /></view>
    </view>
    <view v-else class="nx-device-id__body">
      <view class="nx-device-id__head">
        <text class="nx-device-id__name">{{ name }}</text>
        <view v-if="$slots.badge" class="nx-device-id__badge"><slot name="badge" /></view>
        <view v-if="online && onlineLabel" class="nx-device-id__online">
          <view class="nx-device-id__dot" aria-hidden="true" />
          <text class="nx-device-id__online-text">{{ onlineLabel }}</text>
        </view>
      </view>
      <view v-if="hasMetaLine" class="nx-device-id__meta" :class="{ 'nx-device-id__meta--stack': metaLayout === 'stack' }">
        <template v-if="metaLayout === 'stack'">
          <NxCodeValue v-if="instanceNo" class="nx-device-id__instance" :value="instanceNo" :label="name" :copyable="false" />
          <text v-for="(item, idx) in metaList" :key="idx" class="nx-device-id__meta-item">{{ item }}</text>
        </template>
        <view v-else-if="instanceNo" class="nx-device-id__meta-flow">
          <NxCodeValue class="nx-device-id__instance" :value="instanceNo" :label="name" :copyable="false" />
          <template v-for="(item, idx) in metaList" :key="idx">
            <text class="nx-device-id__sep" aria-hidden="true">·</text>
            <text class="nx-device-id__meta-item">{{ item }}</text>
          </template>
        </view>
        <text v-else-if="metaList.length" class="nx-device-id__meta-line">
          <template v-for="(item, idx) in metaList" :key="idx">
            <text v-if="idx > 0" class="nx-device-id__sep" aria-hidden="true"> · </text>
            <text class="nx-device-id__meta-item">{{ item }}</text>
          </template>
        </text>
        <slot name="meta" />
      </view>
    </view>
    <view v-if="$slots.trailing" class="nx-device-id__trailing"><slot name="trailing" /></view>
  </view>
</template>

<script setup lang="ts">
import { computed, useSlots } from "vue";
import DeviceArt from "@/components/device-art.vue";
import NxCodeValue from "./nx-code-value.vue";
import type { Device } from "@/store/types";

const props = withDefaults(defineProps<{
  name: string;
  device?: Device;
  image?: string | null;
  showArt?: boolean;
  artSize?: "sm" | "md" | "lg";
  muted?: boolean;
  compact?: boolean;
  inline?: boolean;
  instanceNo?: string | null;
  meta?: string | readonly string[];
  metaLayout?: "inline" | "stack";
  online?: boolean;
  onlineLabel?: string;
  surface?: "plain" | "inset";
}>(), {
  showArt: true,
  artSize: "md",
  muted: false,
  compact: false,
  inline: false,
  metaLayout: "inline",
  online: false,
  surface: "plain",
});

const slots = useSlots();
const metaList = computed(() => {
  if (!props.meta) return [];
  return (typeof props.meta === "string" ? [props.meta] : props.meta).filter(Boolean);
});
const hasMetaLine = computed(() => Boolean(props.instanceNo || metaList.value.length || slots.meta));
</script>

<style scoped>
.nx-device-id {
  display: flex;
  align-items: center;
  gap: var(--v5-space-3);
  min-width: 0;
  text-align: left;
}
.nx-device-id--inset {
  padding: var(--v5-space-3);
  border-radius: var(--v5-radius-s);
  background: var(--v5-surface-2);
}
.nx-device-id--inset.nx-device-id--compact {
  padding-block: var(--v5-space-2);
  padding-left: calc(var(--v5-space-2) + var(--v5-space-1) / 2);
}
.nx-device-id--no-art {
  gap: 0;
}
.nx-device-id__art {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  overflow: visible;
}
.nx-device-id__art--sm {
  width: 44px;
  height: 44px;
}
.nx-device-id__art--lg {
  width: 52px;
  height: 52px;
}
.nx-device-id__art--muted {
  filter: grayscale(1);
  opacity: .55;
}
.nx-device-id__artwork {
  width: 100%;
  height: 100%;
}
.nx-device-id__art--sm .nx-device-id__artwork {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 66px;
  height: 66px;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.nx-device-id__art--lg .nx-device-id__artwork {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 78px;
  height: 78px;
  transform: translate(-50%, -50%);
  pointer-events: none;
}
.nx-device-id__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: calc(var(--v5-space-1) / 2);
}
.nx-device-id__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--v5-space-2);
  row-gap: var(--v5-space-1);
  min-width: 0;
}
.nx-device-id__name {
  min-width: 0;
  color: var(--v5-ink);
  font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.nx-device-id--compact .nx-device-id__name {
  font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
}
.nx-device-id--muted .nx-device-id__name {
  color: var(--v5-ink-2);
}
.nx-device-id__badge {
  flex: none;
  display: inline-flex;
  align-items: center;
}
.nx-device-id__online {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  white-space: nowrap;
}
.nx-device-id__online-text {
  white-space: nowrap;
}
.nx-device-id__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--v5-success);
}
.nx-device-id__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--v5-space-1);
  row-gap: calc(var(--v5-space-1) / 2);
  min-width: 0;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  font-variant-numeric: tabular-nums;
}
.nx-device-id__meta--stack {
  flex-direction: column;
  align-items: flex-start;
  row-gap: 0;
}
.nx-device-id__meta--stack .nx-device-id__instance {
  color: var(--v5-ink-2);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric);
  letter-spacing: 0;
  max-width: 100%;
}
.nx-device-id__meta-flow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
  row-gap: calc(var(--v5-space-1) / 2);
  min-width: 0;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  font-variant-numeric: tabular-nums;
}
.nx-device-id__inline-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--v5-space-2);
  row-gap: var(--v5-space-1);
}
.nx-device-id__inline-name {
  color: var(--v5-ink-3);
}
.nx-device-id__meta-line {
  display: block;
  min-width: 0;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  font-variant-numeric: tabular-nums;
  overflow-wrap: break-word;
}
.nx-device-id__instance {
  max-width: 100%;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-inline-figure)/var(--ui-type-list-subtitle-lh) var(--font-metric);
  letter-spacing: 0;
}
.nx-device-id__sep {
  color: var(--v5-ink-3);
}
.nx-device-id__meta-item {
  min-width: 0;
  overflow-wrap: break-word;
}
.nx-device-id__trailing {
  flex: none;
  margin-left: auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
</style>
