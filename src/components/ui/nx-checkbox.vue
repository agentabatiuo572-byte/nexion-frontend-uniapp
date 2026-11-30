<!--
  NxCheckbox — one consent or "I have read this" tick (03 §3.3 勾选框); settings use the switch instead. The whole row is
  one role="checkbox": focusable, Space toggles, at least 44px tall. 22px box with a 7px radius: unticked is a 1.5px
  secondary-ink ring, ticked is a solid brand fill with an on-brand check. The text takes the surrounding body role
  (here the dialog's body: 正文 ink-2). locked dims the whole row to 50%, ignores taps and sets aria-disabled.
-->
<template>
  <view :id="id" class="nx-checkbox" :class="{ 'nx-checkbox--locked': locked }" role="checkbox" :tabindex="locked ? -1 : 0"
    :aria-checked="modelValue" :aria-disabled="locked || undefined" @click="toggle">
    <view class="nx-checkbox__box" :class="{ 'nx-checkbox__box--on': modelValue }" aria-hidden="true">
      <svg v-if="modelValue" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
    </view>
    <text class="nx-checkbox__label">{{ label }}</text>
  </view>
</template>
<script setup lang="ts">
// Space and Enter come from the platform activation layer (src/lib/a11y-activate.ts: role="checkbox" + tabindex), which turns
// them into one click; a key handler here would toggle twice.
const props = defineProps<{ modelValue: boolean; label: string; locked?: boolean; id?: string }>();
const emit = defineEmits<{ (event: "update:modelValue", value: boolean): void }>();
function toggle() {
  if (props.locked) return;
  emit("update:modelValue", !props.modelValue);
}
</script>
<style scoped>
.nx-checkbox { display: flex; align-items: center; gap: 10px; min-height: 44px; color: var(--v5-ink-2); font: var(--ui-type-body-weight, 400) var(--ui-type-body)/var(--ui-type-body-lh) var(--font-v5); text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.nx-checkbox__box { flex: none; display: grid; place-items: center; width: 22px; height: 22px; box-sizing: border-box; border-radius: 7px; box-shadow: inset 0 0 0 1.5px var(--v5-ink-3); color: var(--v5-on-brand); transition: background-color 120ms ease; }
.nx-checkbox__box--on { background: var(--v5-brand); box-shadow: none; }
.nx-checkbox__box > svg, .nx-checkbox__box > .nx-native-svg { display: block; }
.nx-checkbox__label { min-width: 0; overflow-wrap: break-word; }
.nx-checkbox--locked { opacity: .5; cursor: default; }
.nx-checkbox:focus { outline: none; }
.nx-checkbox:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: 8px; }
@media (forced-colors: active) { .nx-checkbox__box { box-shadow: none; border: 1.5px solid CanvasText; } .nx-checkbox__box--on { background: Highlight; color: HighlightText; } }
@media (prefers-reduced-motion: reduce) { .nx-checkbox__box { transition: none; } }
</style>
