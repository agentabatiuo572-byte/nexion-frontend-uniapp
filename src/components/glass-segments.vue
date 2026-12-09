<template>
  <view
    :id="hostId" class="nx-glass-segments" :class="[`nx-glass-segments--${layout}`, `nx-glass-segments--${variant}`, { 'nx-glass-segments--flat': resolvedSelection === 'flat' }]"
    :role="variant === 'navigation' ? 'navigation' : semantics === 'radio' ? 'radiogroup' : 'tablist'" :aria-label="label" :aria-orientation="variant !== 'navigation' ? layout === 'vertical' ? 'vertical' : 'horizontal' : undefined"
    :segments-config="configuration" :change:segments-config="segmentsView.update"
    :data-native-slot="nativeSegments ? nativeSlot : undefined" :data-native-takeover="nativeTakeover !== 'web' ? nativeTakeover : undefined" :aria-hidden="nativeTakeover !== 'web' ? 'true' : undefined"
  >
    <LiquidGlass v-if="variant === 'navigation' || (resolvedSurface === 'glass' && layout !== 'equal')" :radius="variant === 'navigation' ? 34 : 26" :tone="variant === 'navigation' ? 'navigation' : 'control'" :backdrop="variant === 'navigation' ? '.nx-page-enter' : ''" class="nx-glass-track nx-glass-backdrop" />
    <!-- An equal filter track scrolls when its one-line labels cannot fit; the viewport keeps the glass track still. -->
    <view v-else-if="resolvedSurface === 'glass'" class="nx-glass-track-viewport" aria-hidden="true"><LiquidGlass :radius="26" tone="control" class="nx-glass-track nx-glass-backdrop" /></view>
    <view v-if="resolvedSelection === 'flat'" class="nx-glass-indicator nx-flat-indicator" aria-hidden="true" />
    <LiquidGlass v-else
      class="nx-glass-indicator" :radius="variant === 'navigation' ? 28 : 23"
      tone="selection" :backdrop="variant === 'navigation' ? '.nx-page-enter' : ''"
    />
    <view
      v-for="option in options" :key="option.value" class="nx-glass-option"
      :class="[option.className, { 'nx-glass-option--selected': option.value === modelValue, 'nx-glass-option--disabled': option.disabled || option.dimmed, 'nx-tab': variant === 'navigation', 'nx-tab--bounce': variant === 'navigation' && !still && option.value === modelValue && option.value === animatedNavigation }]"
      :data-glass-value="String(option.value)" :data-selected="option.value === modelValue"
      :id="option.id" :role="variant === 'navigation' ? 'link' : semantics === 'radio' ? 'radio' : 'tab'"
      :tabindex="option.disabled ? -1 : variant === 'navigation' || option.value === modelValue ? 0 : -1"
      :aria-current="variant === 'navigation' && option.value === modelValue ? 'page' : undefined"
      :aria-selected="variant !== 'navigation' && semantics === 'tab' ? option.value === modelValue : undefined"
      :aria-checked="variant !== 'navigation' && semantics === 'radio' ? option.value === modelValue : undefined"
      :aria-controls="option.ariaControls"
      :aria-disabled="option.disabled ? 'true' : undefined" :aria-label="option.count !== undefined ? option.label + ' ' + option.count : option.label"
      @click="onClick(option, $event)"
      @keydown="onKeydown($event, option)"
    >
      <slot name="option" :option="option" :selected="option.value === modelValue">
        <text class="nx-glass-option__label">{{ option.label }}</text>
        <text v-if="option.count !== undefined" class="nx-glass-option__count">{{ option.count }}</text>
      </slot>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, inject, nextTick, onUnmounted, ref, watch } from "vue";
import type { SegmentsConfiguration } from "@/lib/liquid-glass-view";
import { NATIVE_SEGMENTS } from "@/lib/native-chrome";
import LiquidGlass from "@/components/liquid-glass.vue";
export interface GlassOption { value: string | number; label: string; count?: string | number; disabled?: boolean; dimmed?: boolean; className?: string; icon?: string; icon2?: string; id?: string; ariaControls?: string; [key: string]: unknown; }
const props = withDefaults(defineProps<{
  modelValue: string | number;
  options: readonly GlassOption[];
  layout?: "equal" | "scroll" | "wrap" | "vertical";
  variant?: "filter" | "navigation";
  surface?: "open" | "glass";
  selection?: "glass" | "flat";
  label?: string;
  fromValue?: string;
  navigationOnArrival?: boolean;
  still?: boolean;
  semantics?: "radio" | "tab";
  /** iOS 26+ App only: the chassis draws this control natively over it (lib/native-chrome.ts); inert everywhere else. */
  nativeSlot?: string;
}>(), { layout: "equal", variant: "filter", label: "", fromValue: undefined, semantics: "tab" });
// Primary segmented tabs have one glass track; secondary filters stay open.
// Selection material is explicit where the host needs a flat navigation pill.
const resolvedSurface = computed(() => props.surface ?? (props.layout === 'equal' ? 'glass' : 'open'));
const resolvedSelection = computed(() => props.selection ?? (props.variant !== 'navigation' && resolvedSurface.value === 'glass' ? 'flat' : 'glass'));
// Values originate from the caller's typed options, including narrow string unions.
const emit = defineEmits<{ (e: "update:modelValue", value: any): void; (e: "select", value: any, reason: string): void }>();
const hostId = `nx-segments-host-${getCurrentInstance()!.uid}`;
// Cold opens and same-tab activations stay still; page arrivals reuse the existing navigation intent.
const animatedNavigation = ref<string | number | undefined>(props.variant === "navigation" && props.fromValue
  && props.fromValue !== String(props.modelValue) ? props.modelValue : undefined);
watch(() => props.modelValue, value => {
  // While another surface draws the bar, no bounce waits to replay when the web bar comes back under a modal.
  if (props.variant === "navigation") animatedNavigation.value = props.still ? undefined : value;
});
// A bounce recorded before another surface took the bar over must not replay when the web bar comes back.
watch(() => props.still, still => { if (still) animatedNavigation.value = undefined; });
let navigationOnArrival = false;
// #ifdef APP-PLUS
navigationOnArrival = true;
// #endif
const configuration = computed<SegmentsConfiguration>(() => ({ hostId, value: String(props.modelValue), values: props.options.map(option => String(option.value)), fromValue: props.fromValue, layout: props.layout, variant: props.variant, navigationOnArrival: props.navigationOnArrival ?? navigationOnArrival, still: props.still }));
declare const segmentsView: { update(value: SegmentsConfiguration): void };

// The chassis provides this only where native chrome can run; elsewhere, or without nativeSlot, nothing below changes.
const nativeSegments = props.nativeSlot ? inject(NATIVE_SEGMENTS, null) : null;
const nativeTakeover = computed(() => (nativeSegments && props.nativeSlot ? nativeSegments.takeover(props.nativeSlot) : "web"));
if (nativeSegments && props.nativeSlot) {
  const slot = props.nativeSlot;
  // A native tap goes through the same choose() as a web tap.
  onUnmounted(nativeSegments.register(computed(() => ({
    slot, label: props.label, value: String(props.modelValue), active: nativeTakeover.value !== "web",
    options: props.options.map(option => ({ value: String(option.value), label: option.label })),
    select: (value: string) => { const option = props.options.find(item => String(item.value) === value); if (option) choose(option); },
  }))));
}

function choose(option: GlassOption, reason = "activation") {
  if (option.disabled) return;
  emit("update:modelValue", option.value);
  emit("select", option.value, reason); // Same-option activation remains available to callers.
}

function onClick(option: GlassOption, event: Event) {
  const dataset = (event.currentTarget as HTMLElement | null)?.dataset;
  choose(option, dataset?.glassKeyboard === "arrow" ? "arrow" : dataset?.glassActivation === "drag" ? "drag" : "activation");
}

function onKeydown(event: KeyboardEvent, option: GlassOption) {
  // App-Plus sends serialised events to this thread. Its physical keyboard is
  // handled in renderjs, where cancellation and DOM focus are available.
  if (typeof event.preventDefault !== "function") return;
  if (event.altKey || event.ctrlKey || event.metaKey || option.disabled) return;
  if (["Enter", " ", "Spacebar"].includes(event.key)) {
    if (props.variant === "navigation" && event.key !== "Enter") return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) choose(option);
    return;
  }
  const keys = props.layout === "vertical" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  if (![...keys, "Home", "End"].includes(event.key)) return;
  event.preventDefault(); event.stopPropagation();
  const enabled = props.options.filter(item => !item.disabled);
  const index = enabled.indexOf(option);
  const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1
    : (index + (event.key === keys[1] ? 1 : -1) + enabled.length) % enabled.length;
  const target = enabled[next];
  if (!target) return;
  if (props.variant !== "navigation") choose(target, "arrow");
  // Uni normalises currentTarget to metadata even on H5; locate the rendered
  // host explicitly instead of assuming that metadata is a DOM element.
  const root = typeof document === "undefined" ? null : document.getElementById(hostId);
  void nextTick(() => {
    const items = root?.querySelectorAll<HTMLElement>(".nx-glass-option");
    items?.[props.options.indexOf(target)]?.focus();
  });
}

</script>

<script module="segmentsView" lang="renderjs">
import { segmentsView as viewImplementation } from "@/lib/liquid-glass-view";
// @ts-expect-error vue-tsc 1.x treats uni renderjs as a second normal script.
export default viewImplementation;
</script>

<style scoped>
.nx-glass-segments { position: relative; display: flex; gap: 3px; padding: 4px; border-radius: 28px; min-width: 0; }
.nx-glass-backdrop { z-index: 0; }
.nx-glass-segments--filter { background: transparent; border: 0; box-shadow: none; }
/* iOS 26+ App: the native control over this one is in charge; this one keeps its place in the layout (03 §3.1 native exception). */
.nx-glass-segments[data-native-takeover], .nx-glass-segments[data-native-takeover] :deep(*) { pointer-events: none !important; }
.nx-glass-segments[data-native-takeover="hidden"], .nx-glass-segments[data-native-takeover="hidden"] :deep(*) { visibility: hidden !important; }
.nx-glass-segments--equal, .nx-glass-segments--equal .nx-glass-option { touch-action: pan-y; user-select: none; }
.nx-glass-segments[data-glass-dragging="true"] { cursor: grabbing; }
.nx-glass-indicator { inset: auto; left: 0; top: 0; z-index: 1; transform-origin: 0 0; visibility: hidden; }
.nx-flat-indicator { position: absolute; pointer-events: none; border-radius: 24px; background: var(--v5-brand-soft); }
/* Design system 03 §3.7 (2026-11): a filter's selected option sits in a semi-transparent black well; label stays brand. */
.nx-glass-segments--filter .nx-flat-indicator { background: rgba(0,0,0,.5); box-shadow: inset 0 1px 2px rgba(0,0,0,.35); }
[data-theme="light"] .nx-glass-segments--filter .nx-flat-indicator { background: rgba(0,0,0,.07); box-shadow: inset 0 1px 2px rgba(0,0,0,.06); }
.nx-glass-option { position: relative; z-index: 2; flex: 1 1 0; min-width: 0; min-height: 44px; display: flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 10px; box-sizing: border-box; border-radius: 24px; color: var(--v5-ink-2); cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; transition: color 150ms, transform 100ms cubic-bezier(.2,.8,.2,1); }
.nx-glass-option--selected { color: var(--v5-brand); }
.nx-glass-option:active { opacity: .78; }
.nx-glass-option:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -3px; }
.nx-glass-option--disabled { opacity: .45; cursor: default; }
.nx-glass-option__label { font-family: var(--font-v5); font-size: 12px; font-weight: 600; line-height: 17px; text-align: center; white-space: nowrap; }
.nx-glass-option__count { font-size: 12px; font-variant-numeric: tabular-nums; }
/* Main switch and secondary filters (design system 03 §3.7): 32px visible options inside a
   40px track, 44px hit area, 500 labels, muted until selected. :where() keeps page overrides
   (home 90x26 switch, message centre) stronger than these defaults. */
:where(.nx-glass-segments--filter) .nx-glass-option { min-height: 32px; padding: 6px 12px; color: var(--v5-ink-3); }
:where(.nx-glass-segments--filter) .nx-glass-option::after { content: ""; position: absolute; inset: -6px 0; }
:where(.nx-glass-segments--filter) .nx-glass-option--selected { color: var(--v5-brand); }
:where(.nx-glass-segments--filter) .nx-glass-option__label { font-size: var(--ui-type-segment); font-weight: var(--ui-type-segment-weight); line-height: var(--ui-type-segment-lh); }
:where(.nx-glass-segments--scroll, .nx-glass-segments--wrap) .nx-glass-option__label { font-size: var(--ui-type-compact-button); line-height: var(--ui-type-compact-button-lh); }
/* Design system 03 §3.7: labels never wrap. Equal filters stay equal while every label fits its share; a longer
   label keeps its own width, and when the labels cannot all fit the track scrolls sideways and the view layer
   brings the selected option into view (Material scrollable tabs). */
/* Scrollable only while overflowing: a scroll container would otherwise swallow vertical page pans. */
:where(.nx-glass-segments--filter.nx-glass-segments--equal)[data-glass-overflow="true"] { overflow-x: auto; scrollbar-width: none; }
:where(.nx-glass-segments--filter.nx-glass-segments--equal)::-webkit-scrollbar { display: none; }
:where(.nx-glass-segments--filter.nx-glass-segments--equal) .nx-glass-option { flex: 1 0 0; min-width: auto; padding-inline: 8px; }
.nx-glass-segments--equal[data-glass-overflow="true"], .nx-glass-segments--equal[data-glass-overflow="true"] .nx-glass-option { touch-action: pan-x pan-y; }
.nx-glass-track-viewport { position: absolute; inset: 0; z-index: 0; border-radius: inherit; pointer-events: none; }
.nx-glass-segments--scroll { overflow-x: auto; scrollbar-width: none; }
.nx-glass-segments--scroll::-webkit-scrollbar { display: none; }
.nx-glass-segments--scroll .nx-glass-option { flex: 0 0 auto; white-space: nowrap; padding-inline: 16px; }
.nx-glass-segments--wrap { flex-wrap: wrap; }
.nx-glass-segments--wrap .nx-glass-option { flex: 0 1 auto; padding-inline: 16px; }
.nx-glass-segments--vertical { flex-direction: column; }
.nx-glass-segments--vertical .nx-glass-option { flex: 0 0 auto; }
.nx-glass-segments--navigation { --nx-tab-icon-scale: 1.09; height: var(--nx-tabbar-height, 56px); padding: 5px; gap: 2px; box-sizing: border-box; background: transparent; border-radius: 34px; }
.nx-glass-segments--navigation .nx-glass-option { gap: 0; padding: 4px 2px; border-radius: 28px; }
/* Design system 03 §3.1: dark bottom navigation selects with a deeper black well than the main switch,
   so the active tab reads clearly; light keeps the flat brand-soft capsule. */
.nx-glass-segments--navigation .nx-flat-indicator { border-radius:999px; background: rgba(0,0,0,.7); box-shadow: inset 0 1px 2px rgba(0,0,0,.45); }
[data-theme="light"] .nx-glass-segments--navigation .nx-flat-indicator { background: var(--v5-brand-soft); box-shadow: none; }
@media (forced-colors: active) { .nx-flat-indicator { outline:1px solid Highlight;outline-offset:-1px; } }
.nx-glass-segments--navigation :deep(.nx-tab__icon) { display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; flex-shrink: 0; line-height: 0; filter: drop-shadow(0 1px 1px var(--v5-tabbar-ink-halo)); transition: transform 160ms cubic-bezier(.2,.8,.2,1); transform-origin: center; }
.nx-glass-segments--navigation .nx-glass-option--selected :deep(.nx-tab__icon) { transform: translateY(-1px); }
@keyframes nx-tab-select {
  0%, 100% { transform: scale(var(--nx-tab-icon-scale, 1)); }
  40% { transform: scale(calc(var(--nx-tab-icon-scale, 1) * 1.16)); }
  72% { transform: scale(calc(var(--nx-tab-icon-scale, 1) * .96)); }
}
.nx-glass-segments--navigation :deep(.nx-tab__icon),
.nx-glass-segments--navigation .nx-glass-option--selected :deep(.nx-tab__icon) { transform: scale(var(--nx-tab-icon-scale)); transition: none; }
.nx-glass-segments--navigation .nx-tab--bounce :deep(.nx-tab__icon) { animation: nx-tab-select 260ms cubic-bezier(.2,.8,.2,1) 1; }
@media (prefers-reduced-motion: reduce) { .nx-glass-option, .nx-glass-indicator { transition: none; } .nx-glass-option:active { transform: none; } .nx-glass-segments--navigation .nx-tab--bounce :deep(.nx-tab__icon) { animation: none; } .nx-glass-segments--navigation :deep(.nx-tab__icon), .nx-glass-segments--navigation .nx-glass-option--selected :deep(.nx-tab__icon) { transform: scale(var(--nx-tab-icon-scale, 1)); transition: none; } }
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) { .nx-glass-segments--navigation { background: var(--v5-surface); } .nx-glass-option--selected { background: var(--v5-brand-soft); } }
</style>
