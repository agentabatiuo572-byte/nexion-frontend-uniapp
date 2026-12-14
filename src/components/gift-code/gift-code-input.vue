<!--
  GiftCodeInput — 24-character grouped gift-code input field matching claim.html (.fld / .code / .paste / .clr / .ferr).
  One real <input> owns keyboard entry, paste, deletion, confirm and screen-reader semantics (name = dialog title,
  placeholder read when empty, actual normalized characters read when filled); the visual layer renders 4-char groups
  (2 rows × 3 groups for standard 24-char codes, additional groups flow naturally if > 24 chars without truncation).
  `focus` prop is reserved for App-Plus native keyboard focus wiring.
-->
<template>
  <view :id="rootId" class="gc-input-root">
    <view
      class="gc-fld"
      :class="{
        'gc-fld--focus': focused && !locked && !error,
        'gc-fld--err': error && !locked,
        'gc-fld--lock': locked,
      }"
    >
      <view class="gc-code-wrap" @focusin="onFocus" @focusout="onBlur">
        <view v-if="normalizedValue.length === 0" class="gc-code gc-code--empty">
          <view class="gc-ph">
            <view v-if="focused && !locked" class="gc-caret gc-caret--empty" aria-hidden="true" />
            <text id="gift-code-placeholder" class="gc-ph__text">{{ placeholder }}</text>
          </view>
        </view>
        <view v-else class="gc-code" aria-hidden="true">
          <view v-for="group in groups" :key="group.index" class="gc-group">
            <text v-if="group.beforeCaret" class="gc-group__chars">{{ group.beforeCaret }}</text>
            <view v-if="group.hasCaret" class="gc-caret" />
            <text v-if="group.afterCaret" class="gc-group__chars">{{ group.afterCaret }}</text>
            <view v-if="group.dots > 0" class="gc-gp" :style="{ width: `${(group.dots * 1.08).toFixed(2)}ch` }" />
          </view>
        </view>

        <input
          class="gc-native-input"
          type="text"
          :value="shown"
          :disabled="locked"
          :focus="focus && !locked"
          :confirm-hold="true"
          confirm-type="done"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          :aria-label="label"
          :aria-invalid="error ? 'true' : undefined"
          :aria-disabled="locked ? 'true' : undefined"
          :aria-describedby="errorText ? 'gift-code-field-error' : normalizedValue.length === 0 ? 'gift-code-placeholder' : undefined"
          @input="onInput"
          @focus="onFocus"
          @blur="onBlur"
          @confirm="onConfirm"
          @keyup="syncCaretFromDom"
          @click="syncCaretFromDom"
        />
      </view>

      <NxButton
        v-if="!locked && normalizedValue.length === 0"
        class="gc-fld__paste"
        variant="secondary"
        size="small"
        :label="pasteLabel"
        @click="emit('paste')"
      >
        <NxIcon name="clipboard" :size="14" />
        <text>{{ pasteLabel }}</text>
      </NxButton>

      <view
        v-else-if="!locked"
        class="gc-fld__clear"
        role="button"
        tabindex="0"
        :aria-label="clearLabel"
        @click="onClear"
      >
        <NxIcon name="clear" :size="20" />
      </view>
    </view>

    <view v-if="errorText" id="gift-code-field-error" class="gc-ferr" role="alert">
      <view class="gc-ferr__icon" aria-hidden="true">
        <NxIcon name="hint-warn" :size="16" />
      </view>
      <text class="gc-ferr__text">{{ errorText }}</text>
    </view>

    <!-- #ifdef APP-PLUS -->
    <!-- Mirrors aria-label onto the inner native WebView input on App-Vue (same pattern as OtpCodeInput). -->
    <!-- @vue-ignore -->
    <view style="display: none" aria-hidden="true" :field-name="{ id: rootId, label }" :change:field-name="otpFieldName.sync" />
    <!-- #endif -->
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, ref, watch } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import { buildGiftCodeGroups, normalizeGiftCode } from "./types";

const props = withDefaults(defineProps<{
  modelValue: string;
  label: string;
  placeholder: string;
  pasteLabel: string;
  clearLabel: string;
  error?: boolean;
  errorText?: string;
  locked?: boolean;
  /** Reserved for App-Plus native keyboard opening when wired. */
  focus?: boolean;
}>(), {
  error: false,
  errorText: "",
  locked: false,
  focus: false,
});

const emit = defineEmits<{
  (event: "update:modelValue", value: string): void;
  (event: "paste"): void;
  (event: "clear"): void;
  (event: "submit"): void;
}>();

const rootId = `gift-code-input-${getCurrentInstance()?.uid}`;
const focused = ref(false);
const normalizedValue = computed(() => normalizeGiftCode(props.modelValue));
const shown = ref(normalizedValue.value);
const caretIndex = ref(normalizedValue.value.length);

watch(normalizedValue, (next) => {
  if (shown.value !== next) shown.value = next;
  if (caretIndex.value > next.length) caretIndex.value = next.length;
});

watch(() => props.locked, (isLocked) => {
  if (isLocked) focused.value = false;
});

const groups = computed(() =>
  buildGiftCodeGroups(normalizedValue.value, focused.value && !props.locked, caretIndex.value),
);

function getInnerInput(): HTMLInputElement | null {
  if (typeof document === "undefined") return null;
  const host = document.getElementById(rootId);
  return host?.querySelector<HTMLInputElement>("input") ?? null;
}

function syncCaretFromDom() {
  const input = getInnerInput();
  if (!input || input.selectionStart == null) {
    caretIndex.value = normalizedValue.value.length;
    return;
  }
  const rawPrefix = input.value.slice(0, input.selectionStart);
  caretIndex.value = normalizeGiftCode(rawPrefix).length;
}

function focusField() {
  if (props.locked) return;
  const input = getInnerInput();
  if (input && typeof input.focus === "function") {
    input.focus();
    syncCaretFromDom();
  }
}

function onFocus() {
  if (props.locked) return;
  focused.value = true;
  syncCaretFromDom();
}

function onBlur() {
  focused.value = false;
}

onMounted(() => {
  const syncInitialFocus = () => {
    if (props.locked || typeof document === "undefined") return;
    const input = getInnerInput();
    if (input && document.activeElement === input) {
      focused.value = true;
      syncCaretFromDom();
    }
  };
  void nextTick(syncInitialFocus);
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(syncInitialFocus);
});

function onInput(event: Event) {
  if (props.locked) return;
  const detail = (event as unknown as { detail?: { value?: string } }).detail;
  const raw = typeof detail?.value === "string" ? detail.value : getInnerInput()?.value ?? "";
  const input = getInnerInput();
  const rawSel = input?.selectionStart ?? raw.length;
  const normalized = normalizeGiftCode(raw);
  caretIndex.value = normalizeGiftCode(raw.slice(0, rawSel)).length;
  shown.value = raw;
  if (normalized !== raw) {
    void nextTick(() => {
      shown.value = normalized;
      const el = getInnerInput();
      if (el) {
        if (el.value !== normalized) el.value = normalized;
        if (document.activeElement === el && typeof el.setSelectionRange === "function") {
          const pos = Math.min(caretIndex.value, normalized.length);
          try { el.setSelectionRange(pos, pos); } catch { /* ignore unsupported input selection */ }
        }
      }
    });
  }
  if (normalized !== props.modelValue) emit("update:modelValue", normalized);
}

function onClear() {
  if (props.locked) return;
  shown.value = "";
  caretIndex.value = 0;
  emit("update:modelValue", "");
  emit("clear");
  void nextTick(focusField);
}

function onConfirm() {
  if (props.locked || normalizedValue.value.length === 0) return;
  emit("submit");
}

defineExpose({ focusField });
</script>

<script module="otpFieldName" lang="renderjs">
import { otpFieldNameView } from "@/lib/otp-field-name-view";
// @ts-expect-error vue-tsc treats uni's renderjs custom block as a second normal script.
export default otpFieldNameView;
</script>

<style scoped>
.gc-input-root {
  display: block;
}
.gc-fld {
  display: flex;
  align-items: center;
  gap: var(--v5-space-2);
  min-height: 84px;
  padding: calc(var(--v5-space-3) + var(--v5-space-1) / 2) var(--v5-space-2) calc(var(--v5-space-3) + var(--v5-space-1) / 2) var(--v5-space-4);
  box-sizing: border-box;
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-3);
  transition: box-shadow 160ms ease, opacity 160ms ease;
}
.gc-fld--focus {
  box-shadow: inset 0 0 0 1.5px var(--v5-brand);
}
.gc-fld--err {
  box-shadow: inset 0 0 0 1.5px var(--v5-danger);
}
.gc-fld--lock {
  opacity: .5;
}
.gc-code-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 56px;
  display: flex;
  align-items: center;
  cursor: text;
}
.gc-fld--lock .gc-code-wrap {
  cursor: default;
}
.gc-code {
  width: 100%;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(3, max-content);
  column-gap: var(--v5-space-3);
  row-gap: 0;
  font-family: var(--font-metric);
  font-size: var(--ui-type-metric-value);
  line-height: var(--ui-type-hero-title-lh);
  font-weight: var(--ui-type-input-weight);
  letter-spacing: .04em;
  color: var(--v5-ink);
  font-variant-numeric: tabular-nums;
}
.gc-code--empty {
  display: flex;
  align-items: center;
}
.gc-group {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
}
.gc-group__chars {
  white-space: nowrap;
}
.gc-gp {
  display: inline-block;
  height: var(--ui-type-hero-title-lh);
  background: radial-gradient(circle, var(--v5-ink-4) 1.6px, transparent 2.2px) 0 50% / 1.08ch 100% repeat-x;
}
.gc-ph {
  display: flex;
  align-items: center;
  min-width: 0;
  font-family: var(--font-v5);
  font-size: var(--ui-type-body);
  line-height: var(--ui-type-body-lh);
  font-weight: var(--ui-type-body-weight);
  color: var(--v5-ink-3);
  letter-spacing: 0;
}
.gc-ph__text {
  min-width: 0;
  overflow-wrap: break-word;
}
.gc-caret {
  display: inline-block;
  flex: none;
  width: 2px;
  height: 22px;
  margin-inline-start: calc(var(--v5-space-1) / 4);
  border-radius: var(--v5-radius-full);
  background: var(--v5-brand);
  animation: gc-caret-blink 1.06s step-end infinite;
}
.gc-caret--empty {
  margin-left: 0;
  margin-right: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
}
@keyframes gc-caret-blink {
  50% { opacity: 0; }
}
.gc-native-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  color: transparent;
  caret-color: transparent;
  font-size: var(--ui-type-input);
  line-height: var(--ui-type-input-lh);
}
.gc-fld__paste {
  flex: none;
}
.gc-fld__clear {
  flex: none;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: var(--v5-radius-full);
  color: var(--v5-ink-3);
  cursor: pointer;
  transition: transform 140ms ease, opacity 140ms ease;
}
.gc-fld__clear:active {
  opacity: .7;
  transform: scale(.94);
}
.gc-fld__clear:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
}
.gc-ferr {
  display: flex;
  align-items: flex-start;
  gap: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
  margin-top: var(--v5-space-2);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  color: var(--v5-danger);
  overflow-wrap: break-word;
}
.gc-ferr__icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: var(--ui-type-description-lh);
}
.gc-ferr__text {
  flex: 1;
  min-width: 0;
  overflow-wrap: break-word;
}
@media (prefers-reduced-motion: reduce) {
  .gc-fld,
  .gc-fld__clear {
    transition: none;
  }
  .gc-fld__clear:active {
    transform: none;
  }
  .gc-caret {
    animation: none;
  }
}
@media (forced-colors: active) {
  .gc-fld {
    border: 1px solid CanvasText;
    box-shadow: none;
  }
  .gc-fld--focus,
  .gc-fld--err {
    border-color: Highlight;
  }
  .gc-caret {
    background: Highlight;
    forced-color-adjust: none;
  }
}
</style>
