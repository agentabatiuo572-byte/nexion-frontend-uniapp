<!--
  NxSwitch — the one binary switch face (design system 03 §3.3): track and white knob, the same in both themes. It is
  decoration only: the row that owns it carries role="switch", aria-checked, the 44px target and the keyboard.
  `checked: null` is an unknown read and shows 「—」 instead of a state.
-->
<template>
  <view v-if="checked === null" class="nx-switch nx-switch--unknown" aria-hidden="true"><text>—</text></view>
  <view v-else class="nx-switch" :class="{ 'nx-switch--on': checked }" aria-hidden="true"><view class="nx-switch__knob" /></view>
</template>

<script setup lang="ts">
defineProps<{ checked: boolean | null }>();
</script>

<style scoped>
/* Off track: ink 50% over whatever lies behind, so track/surface and white knob/track both stay at 3:1 or more on
   cards, sheets and recessed wells in both themes (01 §1.1 non-text contrast). */
.nx-switch { position: relative; flex: none; width: 36px; height: 20px; padding: 2px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 50%, transparent); }
.nx-switch--on { background: var(--v5-brand); }
.nx-switch__knob { display: block; width: 16px; height: 16px; border-radius: 999px; background: #FFFFFF; transition: transform 150ms ease; }
.nx-switch--on .nx-switch__knob { transform: translateX(16px); }
/* On, dark: the white knob on the lime track is only 1.65:1, so a 1px ring in the on-brand ink (#0A0A0A) parts them
   (12:1 to the track, 01 §1.1 3:1 for key graphics); the white body and the track colour stay. Light needs none (white on
   blue is 6:1), and a white ring there would only grow the knob. */
.nx-switch--on .nx-switch__knob { box-shadow: 0 0 0 1px var(--v5-on-brand); }
[data-theme="light"] .nx-switch--on .nx-switch__knob { box-shadow: none; }
.nx-switch--unknown { display: grid; place-items: center; padding: 0; background: none; color: var(--v5-ink-3); }
@media (prefers-reduced-motion: reduce) { .nx-switch__knob { transition: none; } }
/* Forced colours drop the fills and the ring: system colours keep track and knob apart, as NxCheckbox does. The edge is
   an inset outline, so the track keeps its size. */
@media (forced-colors: active) {
  .nx-switch { background: Canvas; outline: 1px solid CanvasText; outline-offset: -1px; }
  .nx-switch--on { background: Highlight; }
  .nx-switch__knob { background: CanvasText; box-shadow: none; }
  .nx-switch--on .nx-switch__knob { background: HighlightText; }
  .nx-switch--unknown { background: none; outline: 0; }
}
</style>
