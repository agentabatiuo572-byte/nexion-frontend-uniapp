<template>
  <text class="nx-tag" :class="[`nx-tag--${tone}`, `nx-tag--${size}`, { 'nx-tag--wrap': wrap, 'nx-tag--with-icon': !!icon && !iconOnly, 'nx-tag--icon-only': iconOnly }]" :role="iconOnly && ariaLabel ? 'img' : undefined" :aria-label="ariaLabel">
    <NxIcon v-if="icon" class="nx-tag__icon" :name="icon" :size="iconSize" />
    <slot v-if="!iconOnly">{{ label }}</slot>
  </text>
</template>
<script setup lang="ts">
// Status and attribute chips (design system 03 §3.8): status 24px, credential 28px.
// `wrap`: for a label that can outgrow its row (long languages, two values): one line stays 24px, a longer one wraps at word
// boundaries and the tag grows with it, never wider than its container (03 §3.6.1).
// `icon` / `iconOnly`: optional leading glyph (default 12px) or compact icon-only pill (requires ariaLabel for screen readers).
import NxIcon, { type NxIconName } from './nx-icon.vue';
withDefaults(defineProps<{
  label?: string;
  wrap?: boolean;
  tone?: 'neutral' | 'unavailable' | 'brand' | 'success' | 'warning' | 'danger' | 'uvt' | 'genesis' | 'coral' | 'teal' | 'sky';
  size?: 'status' | 'credential';
  icon?: NxIconName;
  iconSize?: number;
  iconOnly?: boolean;
  ariaLabel?: string;
}>(), { wrap: false, tone: 'neutral', size: 'status', iconSize: 12, iconOnly: false });
</script>
<style scoped>
.nx-tag { display: inline-flex; align-items: center; flex: none; box-sizing: border-box; height: 24px; padding: 0 8px; border-radius: 999px; background: var(--v5-surface-3); color: var(--v5-ink-2); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); white-space: nowrap; }
.nx-tag--with-icon > :deep(span) { display: inline-flex; align-items: center; gap: var(--v5-space-1); min-width: 0; max-width: 100%; }
.nx-tag--icon-only { justify-content: center; width: 24px; padding: 0; }
.nx-tag--icon-only.nx-tag--credential { width: 28px; }
.nx-tag--icon-only > :deep(span) { display: inline-flex; align-items: center; justify-content: center; }
.nx-tag__icon { flex: none; }
.nx-tag--wrap { flex: 0 1 auto; height: auto; min-height: 24px; max-width: 100%; padding-block: 4px; white-space: normal; overflow-wrap: break-word; text-wrap: balance; }
.nx-tag--credential { height: 28px; padding: 0 10px; }
.nx-tag--unavailable { color: var(--v5-ink-3); }
.nx-tag--brand { background: var(--v5-brand-soft); color: var(--v5-brand); }
.nx-tag--success { background: var(--v5-success-soft); color: var(--v5-success-ink); }
.nx-tag--warning { background: var(--v5-warning-soft); color: var(--v5-warning-ink); }
.nx-tag--danger { background: var(--v5-danger-soft); color: var(--v5-danger); }
.nx-tag--uvt { background: var(--v5-nex-soft); color: var(--v5-nex-ink); }
/* Accent tones (01 §1.1.2) for attribute labels such as store badges; not for status. */
.nx-tag--coral { background: var(--v5-brand-2-soft); color: var(--v5-brand-2-tag-ink); }
.nx-tag--teal { background: var(--v5-tech-cyan-soft); color: var(--v5-tech-cyan-ink); }
.nx-tag--sky { background: var(--v5-aura-sky-soft); color: var(--v5-aura-sky-ink); }
.nx-tag--genesis { background: color-mix(in srgb,var(--v5-genesis-gold) 12%,transparent); color: var(--v5-genesis-gold); }
</style>
