<!--
  NxHintRow — inline hint / status line sitting flat on the page or sheet floor by default (`surface="plain"`,
  no card fill, no border, no glass, per design-rules "hint lines"), with an optional `surface="inset"`
  recessed surface-2 band for in-card processing/pending notices (matching trial-device.html `.status`).
  Four tones:
    - neutral: muted info icon (ink-3) + secondary copy (ink-2)
    - warning: warning-ink icon + primary copy (ink)
    - locked: warning-ink lock icon + primary copy (ink)
    - pending: ink-2 clock icon + optional emphasised title (ink) + secondary description / subtext
  Supports `id` so inputs or controls can bind `aria-describedby` to this line, optional `live` status
  announcement, and an optional trailing action link that stays right-aligned and wraps cleanly on narrow
  viewports (360px long languages, 03 §3.6.1). All copy is supplied by the caller.
-->
<template>
  <view :id="id" class="nx-hint-row" :class="[`nx-hint-row--${tone}`, `nx-hint-row--${surface}`]" :role="live ? 'status' : undefined" :aria-live="live ? 'polite' : undefined" :aria-atomic="live ? 'true' : undefined">
    <view v-if="showIcon" class="nx-hint-row__icon" aria-hidden="true">
      <NxIcon :name="resolvedIcon" :size="iconSize" />
    </view>
    <view class="nx-hint-row__main">
      <view class="nx-hint-row__copy">
        <text v-if="title" class="nx-hint-row__title">{{ title }}</text>
        <text v-if="text" class="nx-hint-row__text">{{ text }}</text>
        <slot />
        <text v-if="subtext" class="nx-hint-row__sub">{{ subtext }}</text>
      </view>
      <view v-if="actionLabel || $slots.action" class="nx-hint-row__action">
        <slot name="action">
          <NxButton class="nx-hint-row__link" :variant="actionVariant" size="small" :icon="actionIcon" :label="actionLabel" @click="emit('action')" />
        </slot>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import NxButton from "./nx-button.vue";
import NxIcon, { type NxIconName } from "./nx-icon.vue";

export type NxHintRowTone = "neutral" | "warning" | "locked" | "pending";
export type NxHintRowSurface = "plain" | "inset";

const DEFAULT_ICONS: Record<NxHintRowTone, NxIconName> = {
  neutral: "hint-info",
  warning: "hint-warn",
  locked: "lock",
  pending: "clock",
};

const props = withDefaults(defineProps<{
  id?: string;
  tone?: NxHintRowTone;
  surface?: NxHintRowSurface;
  icon?: NxIconName;
  showIcon?: boolean;
  iconSize?: number;
  title?: string;
  text?: string;
  subtext?: string;
  actionLabel?: string;
  actionIcon?: NxIconName;
  actionVariant?: "link" | "text";
  live?: boolean;
}>(), {
  tone: "neutral",
  surface: "plain",
  showIcon: true,
  iconSize: 16,
  actionIcon: "chevron-right",
  actionVariant: "link",
  live: false,
});

const emit = defineEmits<{ (event: "action"): void }>();
const resolvedIcon = computed<NxIconName>(() => props.icon ?? DEFAULT_ICONS[props.tone]);
</script>

<style scoped>
.nx-hint-row {
  --nx-hint-icon: var(--v5-ink-3);
  --nx-hint-text: var(--v5-ink-2);
  display: flex;
  align-items: flex-start;
  gap: var(--v5-space-2);
  background: transparent;
  padding: 0;
  color: var(--nx-hint-text);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  text-align: left;
}
.nx-hint-row--inset {
  padding: var(--ui-space-row-y) var(--v5-space-3);
  border-radius: var(--v5-radius-s);
  background: var(--v5-surface-2);
}
.nx-hint-row--warning,
.nx-hint-row--locked {
  --nx-hint-icon: var(--v5-warning-ink);
  --nx-hint-text: var(--v5-ink);
}
.nx-hint-row--pending {
  --nx-hint-icon: var(--v5-ink-2);
  --nx-hint-text: var(--v5-ink-2);
}
.nx-hint-row--inset.nx-hint-row--pending {
  --nx-hint-icon: var(--v5-ink-3);
}
.nx-hint-row__icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--ui-type-description-lh);
  color: var(--nx-hint-icon);
}
.nx-hint-row__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--v5-space-2);
  row-gap: var(--v5-space-1);
}
.nx-hint-row__copy {
  flex: 1 1 160px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: calc(var(--v5-space-1) / 2);
  overflow-wrap: break-word;
}
.nx-hint-row__title {
  display: block;
  color: var(--v5-ink);
  font: var(--ui-type-text-link-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
}
.nx-hint-row__text {
  display: block;
  color: var(--nx-hint-text);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
}
.nx-hint-row__sub {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);
}
.nx-hint-row__action {
  flex: none;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
}
</style>
