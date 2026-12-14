<template>
  <view v-if="open" class="nx-sheet-mask nx-sheet-fade-in" :class="{ 'nx-sheet-mask--themed': useThemeMask }" :style="maskColor ? { background: maskColor } : undefined">
    <!-- The tap-to-close layer is a sibling under the sheet, not the sheet's parent: uni H5 hands handlers plain-object
         targets, so @click.self never matched and a mask tap closed nothing. Taps on the sheet never reach this layer. -->
    <view class="nx-sheet-scrim" aria-hidden="true" @click="requestClose('mask')" />
    <view :id="id" class="nx-glass-sheet nx-sheet nx-sheet-slide-up" :class="[`nx-sheet--${variant}`, { 'nx-sheet--has-sub': hasSubtitle }]" role="dialog" aria-modal="true" :aria-label="title">
      <NxButton v-if="variant === 'result'" class="nx-sheet__close nx-sheet__close--compact nx-sheet__close--float" :label="resolvedCloseLabel" size="small" round :disabled="isCloseDisabled" :aria-describedby="closeLockedBy" @click="requestClose('button')"><NxIcon name="close" :size="16" /></NxButton>
      <view v-else class="nx-sheet__header" :class="{ 'nx-sheet__header--with-sub': hasSubtitle }">
        <view v-if="hasSubtitle" class="nx-sheet__heading">
          <text class="nx-sheet__title">{{ title }}</text>
          <view v-if="$slots.subtitle" class="nx-sheet__subtitle"><slot name="subtitle" /></view>
          <text v-else-if="subtitle" class="nx-sheet__subtitle">{{ subtitle }}</text>
        </view>
        <text v-else class="nx-sheet__title">{{ title }}</text>
        <NxButton class="nx-sheet__close" :class="{ 'nx-sheet__close--compact': variant === 'compact' }" :label="resolvedCloseLabel" :size="variant === 'compact' ? 'small' : 'medium'" round :disabled="isCloseDisabled" :aria-describedby="closeLockedBy" @click="requestClose('button')"><NxIcon name="close" :size="variant === 'compact' ? 16 : 18" /></NxButton>
      </view>
      <view class="nx-sheet__body">
        <view v-if="variant === 'result' && showTitle" class="nx-sheet__result-head">
          <text class="nx-sheet__title nx-sheet__title--center" role="heading" aria-level="2">{{ title }}</text>
          <view v-if="$slots.subtitle" class="nx-sheet__subtitle nx-sheet__subtitle--center"><slot name="subtitle" /></view>
          <text v-else-if="subtitle" class="nx-sheet__subtitle nx-sheet__subtitle--center">{{ subtitle }}</text>
        </view>
        <slot />
      </view>
      <view v-if="$slots.footer" class="nx-sheet__footer"><slot name="footer" /></view>
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed, getCurrentInstance, useSlots } from 'vue';
import NxButton from './nx-button.vue';
import NxIcon from './nx-icon.vue';
import { useDialogA11y } from '@/composables/use-dialog-a11y';
import { useAuditUiCopy } from '@/i18n/audit-ui';
export type NxSheetCloseReason = 'mask' | 'escape' | 'back' | 'button';
// variant: default keeps the legacy 40px close button + header divider; compact uses a 32px visual close inside a 44px
// target with no divider and themed mask; result hides the header bar and floats the close top-right while keeping
// `title` as the dialog's accessible name (optionally showing a centred title via showTitle when not using NxResultHead).
// persistent: a mask tap does not close the sheet (forms whose typed input a stray tap would throw away, 03 §3.5); ✕, Esc and back still do.
// closeLockedBy: while an action in the sheet is under way, the id of the line that says why closing waits; the close shows
// disabled and points at it. Mask, Esc and back still go through requestClose so beforeClose / the owner's guard decides.
// beforeClose: unified guard for all four close paths (mask, escape, back, button); returning false keeps the sheet open.
const props = withDefaults(defineProps<{
  open: boolean;
  title: string;
  subtitle?: string;
  variant?: 'default' | 'compact' | 'result';
  showTitle?: boolean;
  themeMask?: boolean;
  maskColor?: string;
  closeLabel?: string;
  closeDisabled?: boolean;
  nativeBack?: boolean;
  persistent?: boolean;
  closeLockedBy?: string;
  initialFocus?: 'default' | 'first-input' | string | (() => Element | null | undefined);
  beforeClose?: (reason: NxSheetCloseReason) => boolean | void;
}>(), { variant: 'default', showTitle: false, themeMask: undefined, nativeBack: true, initialFocus: 'default' });
const emit = defineEmits<{ (event: 'close', reason: NxSheetCloseReason): void }>();
const slots = useSlots();
const copy = useAuditUiCopy();
const id = `nx-sheet-${getCurrentInstance()?.uid}`;
const useThemeMask = computed(() => props.themeMask ?? props.variant !== 'default');
const hasSubtitle = computed(() => Boolean(props.subtitle || slots.subtitle));
const resolvedCloseLabel = computed(() => props.closeLabel ?? copy.value.close);
const isCloseDisabled = computed(() => Boolean(props.closeDisabled || props.closeLockedBy));
const INPUT_SELECTOR = 'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"], [role="textbox"]:not([aria-disabled="true"])';
function requestClose(reason: NxSheetCloseReason) {
  if (reason === 'mask' && props.persistent) return;
  if (props.beforeClose?.(reason) === false) return;
  emit('close', reason);
}
function resolveInitialFocus(): Element | null | undefined {
  if (props.initialFocus === 'default') return undefined;
  if (typeof document === 'undefined') return null;
  if (typeof props.initialFocus === 'function') return props.initialFocus() ?? null;
  const root = document.getElementById(id);
  if (!root) return null;
  if (props.initialFocus === 'first-input') {
    const scope = root.querySelector('.nx-sheet__body') ?? root;
    const candidates = Array.from(scope.querySelectorAll<HTMLElement>(INPUT_SELECTOR));
    return candidates.find((el) => el.isConnected && el.getClientRects().length > 0 && el.getAttribute('aria-disabled') !== 'true' && getComputedStyle(el).visibility === 'visible') ?? null;
  }
  return root.querySelector(props.initialFocus);
}
useDialogA11y(computed(() => props.open), `#${id}`, (reason) => requestClose(reason ?? 'escape'), props.nativeBack, 0, resolveInitialFocus);
</script>
<style scoped>
.nx-sheet-mask { position: fixed; inset: 0; z-index: 900; display: flex; align-items: flex-end; justify-content: center; background: #0008; }
.nx-sheet-mask--themed { background: var(--v5-bg-color-mask); }
.nx-sheet-scrim { position: absolute; inset: 0; }
.nx-sheet { position: relative; display: flex; flex-direction: column; width: 100%; max-width: 480px; max-height: min(88%, calc(100% - var(--nx-overlay-top))); box-sizing: border-box; background: var(--nx-glass-fill); border-radius: var(--nx-glass-radius) var(--nx-glass-radius) 0 0; box-shadow: var(--nx-glass-edge); color: var(--v5-ink); }
.nx-sheet__header { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 20px; border-bottom: 1px solid var(--v5-border); }
.nx-sheet__header--with-sub { align-items: flex-start; }
.nx-sheet__heading { display: flex; flex-direction: column; gap: calc(var(--v5-space-1) / 2); min-width: 0; flex: 1; }
.nx-sheet__title { font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5); }
.nx-sheet__subtitle { display: block; color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.nx-sheet__close { flex: none; }
.nx-sheet__close--compact { margin-right: calc(var(--v5-space-3) / -2); --ui-button-ink: var(--v5-ink-2); }
.nx-sheet__header--with-sub .nx-sheet__close--compact { margin-top: calc(var(--v5-space-3) / -2); }
.nx-sheet__close--float { position: absolute; top: var(--v5-space-3); right: calc(var(--v5-space-4) - var(--v5-space-1) / 2); margin: 0; z-index: 2; }
.nx-sheet--compact .nx-sheet__header { gap: var(--v5-space-3); padding: var(--v5-space-4) var(--v5-space-5) 0; border-bottom: 0; min-height: 44px; }
.nx-sheet--compact .nx-sheet__title { text-wrap: balance; }
.nx-sheet__body { min-height: 0; overflow-y: auto; padding: 20px; }
.nx-sheet--compact .nx-sheet__body { padding: var(--v5-space-4) var(--v5-space-5) var(--v5-space-1); }
.nx-sheet--compact .nx-sheet__body:not(:last-child) { padding-bottom: var(--v5-space-4); }
.nx-sheet--result .nx-sheet__body { padding: calc(var(--v5-space-5) + var(--v5-space-2)) var(--v5-space-5) var(--v5-space-1); }
.nx-sheet--result .nx-sheet__body:not(:last-child) { padding-bottom: var(--v5-space-4); }
.nx-sheet__result-head { display: flex; flex-direction: column; align-items: center; gap: var(--v5-space-1); margin-bottom: var(--v5-space-4); padding-inline: var(--v5-space-10); text-align: center; }
.nx-sheet__title--center { max-width: 100%; overflow-wrap: break-word; text-align: center; text-wrap: balance; }
.nx-sheet__subtitle--center { text-align: center; }
/* The bottom inset lives in the last band: a scrolling body carries it inside its scroll, so content runs to the screen
   edge instead of stopping above an opaque band; a footer carries it under its actions. */
.nx-sheet__body:last-child::after { content: ""; display: block; height: var(--nx-overlay-safe-bottom); }
.nx-sheet__footer { flex: none; padding: 16px 20px calc(16px + var(--nx-overlay-safe-bottom)); border-top: 1px solid var(--v5-border); }
.nx-sheet--result .nx-sheet__footer { border-top: 0; padding-top: var(--v5-space-1); }
</style>
