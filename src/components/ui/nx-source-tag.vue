<!--
  NxSourceTag — source attribute pill built on NxTag (DS 03 §3.8).
  Supports long ("礼品码试用"), short ("礼品码"), and compact icon-only ("icon") forms.
  Defaults to amber warning tone (warning-soft + warning-ink) matching the approved gift-code trial
  prototype (.tag-gift) across long, short, and icon-only forms; callers may pass tone="neutral" or
  another tone when needed.
  All copy and screen-reader labels are passed in by the caller.
-->
<template>
  <NxTag
    class="nx-source-tag"
    :class="[`nx-source-tag--${form}`]"
    :tone="tone"
    :size="size"
    :wrap="wrap"
    :icon="resolvedIcon"
    :icon-size="iconSize"
    :icon-only="form === 'icon'"
    :label="form === 'icon' ? undefined : resolvedLabel"
    :aria-label="resolvedAriaLabel"
  >
    <slot v-if="form !== 'icon'">{{ resolvedLabel }}</slot>
  </NxTag>
</template>

<script setup lang="ts">
import { computed } from "vue";
import NxTag from "./nx-tag.vue";
import type { NxIconName } from "./nx-icon.vue";

export type NxSourceTagForm = "long" | "short" | "icon";
export type NxSourceTagTone = "neutral" | "unavailable" | "brand" | "warning";

const props = withDefaults(defineProps<{
  label?: string;
  longLabel?: string;
  shortLabel?: string;
  form?: NxSourceTagForm;
  tone?: NxSourceTagTone;
  size?: "status" | "credential";
  icon?: NxIconName | false;
  iconSize?: number;
  wrap?: boolean;
  ariaLabel?: string;
}>(), {
  form: "long",
  tone: "warning",
  size: "status",
  icon: "gift",
  iconSize: 12,
  wrap: false,
});

const resolvedLabel = computed(() => props.label ?? (props.form === "short" ? props.shortLabel ?? props.longLabel : props.longLabel ?? props.shortLabel) ?? "");
const resolvedIcon = computed<NxIconName | undefined>(() => {
  if (props.form === "icon") return props.icon === false ? "gift" : props.icon;
  return props.icon === false ? undefined : props.icon;
});
const resolvedAriaLabel = computed(() => props.ariaLabel ?? (props.form === "icon" && resolvedLabel.value ? resolvedLabel.value : undefined));
</script>

<style scoped>
.nx-source-tag--short {
  padding: 0 var(--v5-space-2);
}
</style>
