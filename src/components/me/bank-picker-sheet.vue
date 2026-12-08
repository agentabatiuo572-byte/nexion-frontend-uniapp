<template>
  <NxSheet class="bank-picker-sheet" :open="open" :title="bankCopy.bankPickerTitle" @close="emit('close')">
    <view class="bp-root" data-testid="bank-picker">
      <view class="bp-search-wrap">
        <view class="bp-search">
          <svg class="bp-search__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          </svg>
          <input
            v-model="query"
            class="bp-search__input"
            type="text"
            confirm-type="search"
            autocomplete="off"
            :placeholder="bankCopy.bankSearchPlaceholder"
            placeholder-style="color: var(--v5-ink-4)"
            :aria-label="bankCopy.bankSearchPlaceholder"
            data-testid="bank-picker-search"
          />
          <view
            v-if="query"
            class="bp-search__clear"
            role="button"
            tabindex="0"
            :aria-label="t.empty.searchCta"
            data-testid="bank-picker-clear"
            @click="clearQuery"
            @keydown.enter.prevent="clearQuery"
            @keydown.space.prevent="clearQuery"
          >
            <NxIcon name="close" :size="16" />
          </view>
        </view>
      </view>

      <view class="bp-scroll" data-testid="bank-picker-list">
        <template v-if="!searching">
          <view v-if="popular.length" class="bp-section" data-testid="bank-picker-popular">
            <text class="bp-sec">{{ bankCopy.bankPopular }}</text>
            <view class="bp-popular" role="group" :aria-label="bankCopy.bankPopular">
              <view
                v-for="bank in popular"
                :key="bank.code"
                class="bp-pop"
                :class="{ 'bp-pop--selected': bank.code === modelValue }"
                role="button"
                tabindex="0"
                :aria-pressed="bank.code === modelValue"
                :data-testid="`bank-popular-${bank.code}`"
                @click="pick(bank.code)"
                @keydown.enter.prevent="pick(bank.code)"
                @keydown.space.prevent="pick(bank.code)"
              >
                <view class="bp-badge bp-badge--sm" aria-hidden="true"><text class="bp-badge__txt">{{ monogram(bank.name) }}</text></view>
                <text class="bp-pop__name">{{ bank.name }}</text>
              </view>
            </view>
          </view>

          <view v-if="all.length" class="bp-section" data-testid="bank-picker-all">
            <text class="bp-sec">{{ bankCopy.bankAll }}</text>
            <view
              class="bp-list"
              role="radiogroup"
              :aria-label="bankCopy.bankAll"
              @keydown.down.prevent="moveRadio(1)"
              @keydown.right.prevent="moveRadio(1)"
              @keydown.up.prevent="moveRadio(-1)"
              @keydown.left.prevent="moveRadio(-1)"
            >
              <view
                v-for="bank in all"
                :key="bank.code"
                class="bp-row"
                :class="{ 'bp-row--selected': bank.code === modelValue }"
                role="radio"
                :tabindex="radioTabStop === bank.code ? 0 : -1"
                :aria-checked="bank.code === modelValue"
                :data-testid="`bank-option-${bank.code}`"
                @click="pick(bank.code)"
                @keydown.enter.prevent="pick(bank.code)"
                @keydown.space.prevent="pick(bank.code)"
              >
                <view class="bp-badge" aria-hidden="true"><text class="bp-badge__txt">{{ monogram(bank.name) }}</text></view>
                <view class="bp-row__copy">
                  <text class="bp-row__name">{{ bank.name }}</text>
                  <text v-if="showCode(bank)" class="bp-row__code">{{ bank.code }}</text>
                </view>
                <view class="bp-radio" aria-hidden="true" />
              </view>
            </view>
          </view>
        </template>

        <view
          v-else-if="results.length"
          class="bp-section"
          data-testid="bank-picker-results"
        >
          <view
            class="bp-list"
            role="radiogroup"
            :aria-label="bankCopy.bankPickerTitle"
            @keydown.down.prevent="moveRadio(1)"
            @keydown.right.prevent="moveRadio(1)"
            @keydown.up.prevent="moveRadio(-1)"
            @keydown.left.prevent="moveRadio(-1)"
          >
            <view
              v-for="bank in results"
              :key="bank.code"
              class="bp-row"
              :class="{ 'bp-row--selected': bank.code === modelValue }"
              role="radio"
              :tabindex="radioTabStop === bank.code ? 0 : -1"
              :aria-checked="bank.code === modelValue"
              :data-testid="`bank-option-${bank.code}`"
              @click="pick(bank.code)"
              @keydown.enter.prevent="pick(bank.code)"
              @keydown.space.prevent="pick(bank.code)"
            >
              <view class="bp-badge" aria-hidden="true"><text class="bp-badge__txt">{{ monogram(bank.name) }}</text></view>
              <view class="bp-row__copy">
                <text class="bp-row__name">{{ bank.name }}</text>
                <text v-if="showCode(bank)" class="bp-row__code">{{ bank.code }}</text>
              </view>
              <view class="bp-radio" aria-hidden="true" />
            </view>
          </view>
        </view>

        <view v-else class="bp-empty" role="status" data-testid="bank-picker-empty">
          <view class="bp-empty__icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
            </svg>
          </view>
          <text class="bp-empty__title">{{ bankCopy.bankSearchEmpty }}</text>
          <text class="bp-empty__desc">{{ bankCopy.bankSearchUnsupported }}</text>
        </view>
      </view>
    </view>
  </NxSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { BankDirectoryEntry } from "@/api/bank-withdrawal-api";
import NxSheet from "@/components/ui/nx-sheet.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import { useT } from "@/i18n/use-t";

const props = defineProps<{
  open: boolean;
  modelValue: string;
  popular: readonly BankDirectoryEntry[];
  all: readonly BankDirectoryEntry[];
  search: (query: string) => readonly BankDirectoryEntry[];
}>();
const emit = defineEmits<{
  (event: "close"): void;
  (event: "select", code: string): void;
}>();

const t = useT();
const bankCopy = computed(() => t.value.bankSelection);
const query = ref("");
const searching = computed(() => query.value.trim().length > 0);
const results = computed(() => searching.value ? props.search(query.value) : props.all);
const visibleList = computed(() => searching.value ? results.value : props.all);
const radioTabStop = computed(() => {
  const list = visibleList.value;
  if (!list.length) return "";
  return list.some(bank => bank.code === props.modelValue) ? props.modelValue : list[0].code;
});

watch(() => props.open, open => {
  if (!open) query.value = "";
});

function monogram(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "B";
}

function showCode(bank: BankDirectoryEntry): boolean {
  return bank.code.trim().toUpperCase() !== bank.name.trim().toUpperCase();
}

function clearQuery() {
  query.value = "";
}

function pick(code: string) {
  emit("select", code);
  emit("close");
}

function moveRadio(delta: 1 | -1) {
  if (typeof document === "undefined") return;
  const active = document.activeElement as HTMLElement | null;
  const group = active?.closest('[role="radiogroup"]');
  if (!group) return;
  const radios = Array.from(group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'));
  if (!radios.length) return;
  const index = active ? radios.indexOf(active) : -1;
  const next = radios[(index + delta + radios.length) % radios.length];
  next?.focus();
}
</script>

<style scoped>
/* Stable height responds to viewport / mobile keyboard shrinking via percentage of the fixed mask,
   while keeping the search bar pinned above the scrollable list (03 §3.5). */
.bank-picker-sheet :deep(.nx-sheet) {
  height: min(84%, 660px);
  max-height: calc(100% - var(--nx-overlay-top));
}
.bank-picker-sheet :deep(.nx-sheet__body) {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
}
.bank-picker-sheet :deep(.nx-sheet__body:last-child::after) {
  display: none;
}

.bp-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.bp-search-wrap {
  flex: none;
  padding: var(--v5-space-3) var(--v5-space-4);
  border-bottom: 1px solid var(--v5-border);
}

.bp-search {
  display: flex;
  align-items: center;
  gap: var(--v5-space-2);
  min-height: 44px;
  padding: 0 var(--v5-space-3);
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
  box-shadow: inset 0 0 0 1px var(--v5-border);
}
.bp-search:focus-within {
  box-shadow: inset 0 0 0 1.5px var(--v5-brand);
}
.bp-search__icon {
  flex: none;
  color: var(--v5-ink-3);
}
.bp-search__input {
  flex: 1;
  min-width: 0;
  height: 44px;
  min-height: 44px;
  background: transparent;
  border: 0;
  color: var(--v5-ink);
  font: var(--ui-type-input-weight) var(--ui-type-input)/var(--ui-type-input-lh) var(--font-v5);
}
.bp-search__clear {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin-right: -10px;
  border-radius: var(--v5-radius-full);
  color: var(--v5-ink-3);
  cursor: pointer;
}
.bp-search__clear:active {
  opacity: .6;
}
.bp-search__clear:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: -4px;
}

.bp-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: var(--v5-space-4) var(--v5-space-4) var(--nx-overlay-bottom);
  box-sizing: border-box;
}

.bp-section + .bp-section {
  margin-top: var(--v5-space-5);
}

.bp-sec {
  display: block;
  margin-bottom: var(--v5-space-2);
  padding: 0 var(--v5-space-1);
  color: var(--v5-ink-3);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
}

/* 2-column grid of up to 8 popular banks: every bank visible at once without horizontal scrolling. */
.bp-popular {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--v5-space-2);
}

.bp-pop {
  display: flex;
  align-items: center;
  gap: var(--v5-space-2);
  min-height: 48px;
  padding: var(--v5-space-2) var(--v5-space-3);
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
  box-shadow: inset 0 0 0 1px var(--v5-border);
  cursor: pointer;
  transition: transform 100ms ease, opacity 100ms ease;
}
.bp-pop:active {
  transform: scale(.98);
  opacity: .85;
}
.bp-pop:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
}
.bp-pop--selected {
  background: color-mix(in srgb, var(--v5-brand) 10%, var(--v5-surface-2));
  box-shadow: inset 0 0 0 1.5px var(--v5-brand);
}
.bp-pop__name {
  flex: 1;
  min-width: 0;
  color: var(--v5-ink);
  font: var(--ui-type-segment-weight) var(--ui-type-segment)/var(--ui-type-segment-lh) var(--font-v5);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bp-pop--selected .bp-pop__name {
  color: var(--v5-brand);
}

/* Neutral bank monogram badge (no external bank logos). */
.bp-badge {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--v5-radius-full);
  background: var(--v5-surface-3);
  color: var(--v5-ink-2);
}
.bp-badge--sm {
  width: 28px;
  height: 28px;
}
.bp-badge__txt {
  font: var(--ui-type-segment-weight) var(--ui-type-segment)/1 var(--font-v5);
}
.bp-badge--sm .bp-badge__txt {
  font: var(--ui-type-chip-weight) var(--ui-type-chip)/1 var(--font-v5);
}
.bp-pop--selected .bp-badge,
.bp-row--selected .bp-badge {
  background: var(--v5-brand-soft);
  color: var(--v5-brand);
}

/* Radio rows (03 §3.5 单选行, 10.3 行高 64px / 小屏 56px). */
.bp-list {
  display: flex;
  flex-direction: column;
  gap: var(--v5-space-2);
}

.bp-row {
  display: flex;
  align-items: center;
  gap: var(--v5-space-3);
  min-height: 64px;
  padding: var(--v5-space-2) 14px;
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
  box-shadow: inset 0 0 0 1px var(--v5-border);
  cursor: pointer;
  transition: opacity 100ms ease;
}
.bp-row:active {
  opacity: .75;
}
.bp-row:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
}
.bp-row--selected {
  background: color-mix(in srgb, var(--v5-brand) 10%, var(--v5-surface-2));
  box-shadow: inset 0 0 0 1.5px var(--v5-brand);
}
.bp-row__copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bp-row__name {
  display: block;
  color: var(--v5-ink);
  font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.bp-row__code {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric);
  letter-spacing: .04em;
}

/* 22px radio circle (03 §3.5): hollow 1.5px ink-3 ring; selected = 2px brand ring + 12px brand dot. */
.bp-radio {
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--v5-radius-full);
  box-shadow: inset 0 0 0 1.5px var(--v5-ink-3);
}
.bp-row--selected .bp-radio {
  box-shadow: inset 0 0 0 2px var(--v5-brand);
}
.bp-row--selected .bp-radio::after {
  content: "";
  width: 12px;
  height: 12px;
  border-radius: var(--v5-radius-full);
  background: var(--v5-brand);
}

.bp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: var(--v5-space-10) var(--v5-space-5);
  gap: var(--v5-space-2);
}
.bp-empty__icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: var(--v5-space-1);
  border-radius: var(--v5-radius-full);
  background: var(--v5-surface-2);
  color: var(--v5-ink-3);
}
.bp-empty__title {
  color: var(--v5-ink);
  font: var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5);
}
.bp-empty__desc {
  color: var(--v5-ink-3);
  font: var(--ui-type-empty-note-weight) var(--ui-type-empty-note)/var(--ui-type-empty-note-lh) var(--font-v5);
  overflow-wrap: break-word;
}

@media (max-width: 374px) {
  .bp-badge:not(.bp-badge--sm) {
    width: 32px;
    height: 32px;
  }
  .bp-row {
    min-height: 56px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bp-pop,
  .bp-row {
    transition: none;
  }
  .bp-pop:active {
    transform: none;
  }
}

@media (forced-colors: active) {
  .bp-pop--selected,
  .bp-row--selected {
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
  .bp-radio {
    border: 1.5px solid CanvasText;
    box-shadow: none;
  }
  .bp-row--selected .bp-radio {
    border-color: Highlight;
  }
  .bp-row--selected .bp-radio::after {
    background: Highlight;
  }
}
</style>
