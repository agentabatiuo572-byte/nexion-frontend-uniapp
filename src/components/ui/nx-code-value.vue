<!--
  NxCodeValue — one long code (order, withdrawal, bill, quote, receipt or ticket number, hash,
  invite code) as a value. JetBrains Mono on one line; when the space runs out the middle gives way
  to an ellipsis and the start and the last `tail` characters stay, so the code never breaks at a
  random place. Screen readers get the whole displayed code. Pass copyValue when the
  clipboard needs a different identifier, such as a receipt's original business number.
  On its own line the root shrinks to fit. In a label | value row pass `fill`: the code takes the
  free space (right-aligned) with a floor of prefix … tail, so it gives way first and the label
  (give it `flex: 0 1 auto; min-width: 0`) wraps only once the code is at that floor.
  Size and colour are zero-specificity defaults, so a single class on the component overrides them.
  `full`: the whole code on its own full-width line. It fills each line to the right edge before it wraps (03 §3.6.1: no
  even split) and never leaves fewer than four characters on the last line: when it would, the column narrows by whole
  characters and the freed width goes to the copy side. Only for strings the user must check character by character
  before acting (a deposit or payout address) or that the user asked to reveal; put it under its label, never beside it.
  With `copyable` the copy control is a brand-glass S button right of the code, centred, that turns into 「已复制」 in place
  for about two seconds at the same width (no toast: the result is on screen). copyName / copiedName name it for screen
  readers (default 「复制 {label}」 / 「已复制」).
-->
<template>
  <view ref="root" class="nx-code font-mono-code" :class="{ 'nx-code--full': full, 'nx-code--fill': fill, 'nx-code--copy': copyable }" :style="{ '--nx-code-floor': `${4 + end.length}ch` }">
    <text v-if="full" ref="fullText" class="nx-code__full">{{ value }}</text>
    <template v-else>
      <text class="nx-code__sr">{{ value }}</text>
      <view class="nx-code__line" aria-hidden="true"><text class="nx-code__head">{{ head }}</text><text v-if="end" class="nx-code__tail">{{ end }}</text></view>
    </template>
    <view v-if="full && copyable" class="nx-code__copy" role="button" tabindex="0" :aria-label="copied ? (copiedName ?? t.topupFlow.copied) : (copyName ?? `${t.ui.copy} ${label}`)" @click.stop="copyFull">
      <view class="nx-code__chip nx-frosted-button" :class="{ 'nx-code__chip--done': copied }">
        <view class="nx-code__lbl" :class="{ 'nx-code__lbl--off': copied }" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg><text>{{ t.ui.copy }}</text></view>
        <view class="nx-code__lbl" :class="{ 'nx-code__lbl--off': !copied }" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg><text>{{ t.topupFlow.copied }}</text></view>
      </view>
    </view>
    <CopyCodeButton v-else-if="copyable" :value="copyValue ?? value" :label="label" />
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import CopyCodeButton from "@/components/copy-code-button.vue";
import { useT } from "@/i18n/use-t";
import { copyText } from "@/lib/share";

const props = withDefaults(defineProps<{ value: string; copyValue?: string; label: string; copyable?: boolean; full?: boolean; fill?: boolean; tail?: number;
  copyName?: string; copiedName?: string }>(), { copyable: true, full: false, fill: false, tail: 6 });
const t = useT();
const cut = computed(() => props.value.length > props.tail * 2 ? props.value.length - props.tail : props.value.length);
const head = computed(() => props.value.slice(0, cut.value));
const end = computed(() => props.value.slice(cut.value));

const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function copyFull(): Promise<void> {
  if (!props.value || !(await copyText(props.copyValue ?? props.value))) return;
  copied.value = true;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copied.value = false; }, 2000);
}

// Last line ≥ 4 characters (03 §3.6.1). The face is monospaced, so the rendered line boxes give the advance of one
// character; the column then narrows by whole characters until the remainder is 0 or at least 4.
const root = ref<unknown>(null);
const fullText = ref<unknown>(null);
const elementOf = (node: unknown): HTMLElement | null => {
  const el = (node as { $el?: unknown } | null)?.$el ?? node;
  return typeof HTMLElement !== "undefined" && el instanceof HTMLElement ? el : null;
};
function fitLastLine(): void {
  const el = elementOf(fullText.value);
  if (!el || typeof document === "undefined") return;
  el.style.maxWidth = "";
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const node = walker.nextNode() as Text | null;
  const length = node?.data.length ?? 0;
  if (!node || length < 8) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  const lines = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
  if (lines.length < 2) return;
  const advance = lines.reduce((sum, rect) => sum + rect.width, 0) / length;
  const fits = Math.floor((el.getBoundingClientRect().width + 0.5) / advance);
  let columns = fits;
  while (columns > 4 && length % columns > 0 && length % columns < 4) columns--;
  if (columns < fits) el.style.maxWidth = `${Math.ceil(columns * advance) + 0.5}px`;
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  if (!props.full) return;
  void nextTick(fitLastLine);
  const el = elementOf(root.value);
  if (el && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => fitLastLine());
    observer.observe(el);
  }
});
watch(() => props.value, () => { if (props.full) void nextTick(fitLastLine); });
onUnmounted(() => {
  observer?.disconnect();
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>

<style scoped>
:where(.nx-code) { color: var(--v5-ink); font-size: var(--ui-type-list-subtitle); line-height: var(--ui-type-list-subtitle-lh); font-weight: 400; }
/* Floor = 4ch prefix (with its ellipsis) + the tail, so the tail is never cut. The line wraps on its floor, not its full
   width: the copy button stays beside the code (head ellipsized) and drops under it only when floor + button do not fit. */
.nx-code { position: relative; display: flex; flex: 0 1 auto; flex-wrap: wrap; min-width: var(--nx-code-floor); align-items: center; gap: var(--v5-space-1); }
.nx-code__line { display: flex; flex: 1 1 var(--nx-code-floor); min-width: var(--nx-code-floor); overflow: hidden; }
.nx-code--fill .nx-code__line { justify-content: flex-end; }
/* When the button does wrap, it sits at the right end of its own line, never bottom-left. */
.nx-code :deep(.copy-code-button) { margin-left: auto; }
/* Row mode: grow into the free space from a zero basis, floor = 4ch head + ellipsis + 6ch tail (+ copy button). */
.nx-code--fill { flex: 1 1 0; justify-content: flex-end; min-width: 11ch; }
.nx-code--fill.nx-code--copy { min-width: calc(11ch + 26px); }
/* uni-text sets white-space: pre-line on itself, so nowrap must sit on each text, not on the line. */
.nx-code__head, .nx-code__tail { white-space: nowrap; }
/* The head keeps a short prefix (about four characters) before it gives way. */
.nx-code__head { flex: 0 1 auto; min-width: 4ch; overflow: hidden; text-overflow: ellipsis; }
.nx-code__tail { flex: none; }
.nx-code__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.nx-code--full { align-items: flex-start; width: 100%; min-width: 0; }
/* Fill-then-wrap (03 §3.6.1): each line runs to the column's right edge; fitLastLine narrows the column by whole characters
   when the last line would hold fewer than four. */
.nx-code__full { flex: 1; min-width: 0; word-break: break-all; overflow-wrap: normal; }
.nx-code--full :deep(.copy-code-button) { margin-top: -4px; }
/* Copy beside a full code: one flex row, the button centred on the code block, 10px apart (03 §3.6.1, brand glass S). */
.nx-code--full.nx-code--copy { flex-wrap: nowrap; align-items: center; gap: 10px; }
.nx-code__copy { flex: none; display: grid; place-items: center; min-width: 44px; height: 44px; margin: -6px 0; cursor: pointer; }
.nx-code__chip { position: relative; display: grid; align-items: center; height: 32px; padding: 0 12px; box-sizing: border-box; border-radius: var(--v5-radius-full); --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent); --ui-button-ink: var(--v5-brand); --ui-button-solid: color-mix(in srgb, var(--v5-brand) 12%, var(--v5-surface)); color: var(--v5-brand); font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); letter-spacing: 0; }
/* Both labels share one grid cell, so 复制 and 已复制 keep the button at the wider width and the code never reflows. */
.nx-code__lbl { grid-area: 1 / 1; display: inline-flex; align-items: center; justify-content: center; gap: 4px; white-space: nowrap; }
.nx-code__lbl :deep(uni-text), .nx-code__lbl text { white-space: nowrap; }
.nx-code__lbl > svg, .nx-code__lbl > .nx-native-svg { flex: none; display: block; }
.nx-code__lbl--off { visibility: hidden; }
.nx-code__copy:active .nx-code__chip { transform: scale(.97); }
.nx-code__copy:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: var(--v5-radius-full); }
@media (prefers-reduced-motion: reduce) { .nx-code__copy:active .nx-code__chip { transform: none; } }
</style>
