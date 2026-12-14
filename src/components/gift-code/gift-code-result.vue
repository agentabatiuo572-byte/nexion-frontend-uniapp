<!--
  GiftCodeResult — redemption success view inside NxSheet variant="result" (claim.html result-full/pending/two/one).
  Renders a single NxResultHead with maskedCode via NxCodeValue (copy disabled), a surface-2 reward group listing only
  present rewards (USDT, UVT, spin tickets, trial device using NxDeviceIdentityRow art-size="lg"), and the full-width
  primary "Done" CTA directly in the body.
-->
<template>
  <view ref="rootRef" class="gc-res">
    <NxResultHead tone="success" size="sheet" :title="t.giftCode.resultTitle">
      <NxCodeValue
        class="gc-res__code"
        :value="maskedCodeText"
        :label="t.giftCode.entryTitle"
        :copyable="false"
        :tail="4"
      />
    </NxResultHead>

    <view v-if="hasAnyReward" class="gc-res__grp">
      <!-- USDT -->
      <view v-if="rewards.usdt" class="gc-res__row">
        <view class="gc-res__icon">
          <UsdtCoin />
        </view>
        <view class="gc-res__content">
          <view class="gc-res__pair">
            <text class="gc-res__amt">{{ usdtAmountText }}</text>
            <text class="gc-res__unit">USDT</text>
          </view>
          <text class="gc-res__status" :class="usdtStatusClass">{{ usdtStatusText }}</text>
        </view>
      </view>

      <!-- UVT -->
      <view v-if="rewards.uvt" class="gc-res__row">
        <view class="gc-res__icon">
          <UvtCoin />
        </view>
        <view class="gc-res__content">
          <view class="gc-res__pair">
            <text class="gc-res__amt">{{ uvtAmountText }}</text>
            <text class="gc-res__unit">UVT</text>
          </view>
          <text class="gc-res__status">{{ t.giftCode.credited }}</text>
        </view>
      </view>

      <!-- Spin tickets -->
      <view v-if="rewards.spinTickets" class="gc-res__row">
        <view class="gc-res__icon">
          <NxObjectIcon kind="spin-wheel" />
        </view>
        <view class="gc-res__content">
          <view class="gc-res__pair">
            <text v-if="spinParts.before" class="gc-res__unit">{{ spinParts.before }}</text>
            <text class="gc-res__amt gc-res__amt--mono">{{ spinParts.count }}</text>
            <text v-if="spinParts.after" class="gc-res__unit">{{ spinParts.after }}</text>
          </view>
          <text class="gc-res__status" :class="spinStatusClass">{{ spinStatusText }}</text>
        </view>
      </view>

      <!-- Trial device (interactive when deviceId is present; non-interactive fallback when missing) -->
      <view
        v-if="rewards.device && hasDeviceTarget"
        class="gc-res__row gc-res__row--dev gc-res__row--interactive"
        role="button"
        tabindex="0"
        :aria-label="deviceAriaLabel"
        @click="onOpenDevice"
      >
        <NxDeviceIdentityRow
          class="gc-res__dev"
          :name="deviceName"
          :image="deviceImage"
          art-size="lg"
          compact
          meta-layout="stack"
        >
          <template v-if="trialDaysLabel" #badge>
            <NxTag tone="brand" wrap :label="trialDaysLabel" />
          </template>
          <template #meta>
            <text class="gc-res__dev-line">{{ deviceEndsLine }}</text>
            <text class="gc-res__dev-line">{{ dailyUvtParts.before }}<text class="gc-res__daily-num">{{ dailyUvtParts.num }}</text>{{ dailyUvtParts.mid }}<text v-if="dailyUvtParts.hasUvt" class="gc-res__daily-unit">UVT</text>{{ dailyUvtParts.after }}</text>
          </template>
          <template #trailing>
            <view class="gc-res__dev-chev" aria-hidden="true">
              <NxIcon name="chevron-right" :size="16" />
            </view>
          </template>
        </NxDeviceIdentityRow>
      </view>
      <view v-else-if="rewards.device" class="gc-res__row gc-res__row--dev">
        <NxDeviceIdentityRow
          class="gc-res__dev"
          :name="deviceName"
          :image="deviceImage"
          art-size="lg"
          compact
          meta-layout="stack"
        >
          <template v-if="trialDaysLabel" #badge>
            <NxTag tone="brand" wrap :label="trialDaysLabel" />
          </template>
          <template #meta>
            <text class="gc-res__dev-line">{{ deviceEndsLine }}</text>
            <text class="gc-res__dev-line">{{ dailyUvtParts.before }}<text class="gc-res__daily-num">{{ dailyUvtParts.num }}</text>{{ dailyUvtParts.mid }}<text v-if="dailyUvtParts.hasUvt" class="gc-res__daily-unit">UVT</text>{{ dailyUvtParts.after }}</text>
          </template>
        </NxDeviceIdentityRow>
      </view>
    </view>

    <NxButton
      class="gc-res__done"
      variant="primary"
      size="large"
      :label="t.giftCode.done"
      @click="emit('done')"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxDeviceIdentityRow from "@/components/ui/nx-device-identity-row.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import UvtCoin from "@/components/ui/uvt-coin.vue";
import { fmt } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import { getProductMedia } from "@/lib/product-media";
import { useLocaleStore } from "@/store/locale";
import {
  formatGiftAmount,
  formatGiftExpiryTime,
  formatGiftMaskedCode,
  selectGiftPluralTemplate,
  splitDailyUvtDisplay,
  splitSpinTicketDisplay,
  type GiftCodeClaimResult,
  type GiftCodeRewardDevice,
} from "./types";

const props = defineProps<{
  result: GiftCodeClaimResult | null;
}>();

const emit = defineEmits<{
  (event: "done"): void;
  (event: "open-device", device: GiftCodeRewardDevice): void;
}>();

const t = useT();
const locale = useLocaleStore();

const rewards = computed(() => props.result?.rewards ?? {});
const hasAnyReward = computed(() =>
  Boolean(rewards.value.usdt || rewards.value.uvt || rewards.value.spinTickets || rewards.value.device),
);
const maskedCodeText = computed(() => formatGiftMaskedCode(props.result?.maskedCode));

const usdtAmountText = computed(() => formatGiftAmount(rewards.value.usdt?.amount));
const usdtStatusText = computed(() => {
  const status = rewards.value.usdt?.status;
  if (status === "PENDING_REVIEW") return t.value.giftCode.creditedUnderReview;
  if (status === "AVAILABLE") return t.value.giftCode.credited;
  return "—";
});
const usdtStatusClass = computed(() => {
  const status = rewards.value.usdt?.status;
  if (status === "PENDING_REVIEW") return "gc-res__status--warn";
  if (status === "AVAILABLE") return "";
  return "gc-res__status--mute";
});

const uvtAmountText = computed(() => formatGiftAmount(rewards.value.uvt?.amount));

const spinParts = computed(() =>
  splitSpinTicketDisplay(rewards.value.spinTickets?.count, t.value.giftCode, locale.code),
);
const spinStatusText = computed(() => {
  const usable = rewards.value.spinTickets?.usableNow;
  if (usable === true) return t.value.giftCode.spinsAdded;
  if (usable === false) return t.value.giftCode.spinsLater;
  return "—";
});
const spinStatusClass = computed(() =>
  rewards.value.spinTickets?.usableNow === true ? "" : "gc-res__status--mute",
);

const hasDeviceTarget = computed(() => {
  const id = rewards.value.device?.deviceId;
  return id != null && String(id).trim().length > 0;
});
const deviceName = computed(() => {
  const name = typeof rewards.value.device?.productName === "string" ? rewards.value.device.productName.trim() : "";
  return name || "—";
});
const deviceImage = computed(() => {
  const device = rewards.value.device;
  if (!device) return null;
  return getProductMedia(device.productNo ?? device.productCode)?.src ?? null;
});
const trialDaysLabel = computed(() => {
  const days = rewards.value.device?.trialDays;
  if (typeof days !== "number" || !Number.isFinite(days)) return "";
  return fmt(selectGiftPluralTemplate(t.value.giftCode, "trialDays", days, locale.code), { n: days });
});
const deviceEndsLine = computed(() => {
  const formatted = formatGiftExpiryTime(rewards.value.device?.endsAt, locale.code);
  return formatted === "—" ? "—" : fmt(t.value.giftCode.endsAt, { time: formatted });
});
const dailyUvtParts = computed(() =>
  splitDailyUvtDisplay(rewards.value.device?.dailyUvt, t.value.giftCode.dailyUvt),
);
const deviceAriaLabel = computed(() => {
  const dailyText = fmt(t.value.giftCode.dailyUvt, { n: dailyUvtParts.value.num });
  return [deviceName.value, trialDaysLabel.value, deviceEndsLine.value, dailyText].filter(Boolean).join(", ");
});

const rootRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null);

function resolveRootEl(): HTMLElement | null {
  const raw = rootRef.value;
  if (!raw) return null;
  if (typeof HTMLElement !== "undefined" && raw instanceof HTMLElement) return raw;
  const el = "$el" in raw ? raw.$el : null;
  return typeof HTMLElement !== "undefined" && el instanceof HTMLElement ? el : null;
}

function isFocusableVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected || el.getClientRects().length === 0) return false;
  if (el.closest("[inert]") || el.getAttribute("aria-disabled") === "true") return false;
  return getComputedStyle(el).visibility === "visible";
}

function focusReturnTarget(): boolean {
  if (typeof document === "undefined") return false;
  const root = resolveRootEl();
  if (!root || !root.isConnected || root.getClientRects().length === 0) return false;
  const deviceEl = root.querySelector<HTMLElement>(".gc-res__row--interactive");
  if (isFocusableVisible(deviceEl)) {
    deviceEl.focus({ preventScroll: true });
    if (document.activeElement === deviceEl) return true;
  }
  const titleEl = root.querySelector<HTMLElement>(".nx-result-head__title, [role='heading']");
  if (isFocusableVisible(titleEl)) {
    if (!titleEl.hasAttribute("tabindex")) {
      titleEl.setAttribute("tabindex", "-1");
      titleEl.style.outline = "none";
      titleEl.addEventListener("blur", () => {
        titleEl.removeAttribute("tabindex");
        titleEl.style.removeProperty("outline");
      }, { once: true });
    }
    titleEl.focus({ preventScroll: true });
    if (document.activeElement === titleEl) return true;
  }
  return false;
}

defineExpose({ focusReturnTarget });

function onOpenDevice() {
  if (!rewards.value.device || !hasDeviceTarget.value) return;
  emit("open-device", rewards.value.device);
}
</script>

<style scoped>
.gc-res {
  display: flex;
  flex-direction: column;
}
.gc-res__code {
  margin-top: var(--v5-space-1);
  justify-content: center;
  color: var(--v5-ink-3);
  font-size: var(--ui-type-empty-note);
  line-height: var(--ui-type-empty-note-lh);
  letter-spacing: .02em;
}
.gc-res__grp {
  margin-top: var(--v5-space-5);
  padding-inline: calc(var(--v5-space-3) + var(--v5-space-1) / 2);
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
}
.gc-res__row {
  display: flex;
  align-items: center;
  column-gap: var(--v5-space-3);
  width: 100%;
  min-height: 60px;
  padding-block: calc(var(--v5-space-2) + var(--v5-space-1) / 2);
  box-sizing: border-box;
  border-top: 1px solid var(--v5-border);
}
.gc-res__row:first-child {
  border-top: 0;
}
.gc-res__icon {
  flex: none;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
}
.gc-res__content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--v5-space-3);
  row-gap: calc(var(--v5-space-1) / 2);
}
.gc-res__pair {
  flex: 1 0 auto;
  display: inline-flex;
  align-items: baseline;
  gap: var(--v5-space-1);
  white-space: nowrap;
}
.gc-res__amt {
  font-family: var(--font-amount);
  font-size: var(--ui-type-card-figure);
  line-height: var(--ui-type-card-figure-lh);
  font-weight: var(--ui-type-card-figure-weight);
  color: var(--v5-ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.gc-res__amt--mono {
  font-family: var(--font-metric);
}
.gc-res__unit {
  font-family: var(--font-v5);
  font-size: var(--ui-type-chip);
  line-height: var(--ui-type-chip-lh);
  font-weight: var(--ui-type-chip-weight);
  color: var(--v5-ink-3);
  white-space: nowrap;
}
.gc-res__status {
  flex: 0 1 auto;
  margin-left: auto;
  max-width: 100%;
  text-align: right;
  font-family: var(--font-v5);
  font-size: var(--ui-type-chip);
  line-height: var(--ui-type-chip-lh);
  font-weight: var(--ui-type-chip-weight);
  color: var(--v5-success-ink);
  overflow-wrap: break-word;
}
.gc-res__status--warn {
  color: var(--v5-warning-ink);
}
.gc-res__status--mute {
  color: var(--v5-ink-3);
  font-weight: var(--ui-type-meta-weight);
}
.gc-res__row--dev {
  min-height: 84px;
}
.gc-res__row--interactive {
  cursor: pointer;
}
.gc-res__row--interactive:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
  border-radius: var(--v5-radius-s);
}
.gc-res__dev {
  width: 100%;
}
.gc-res__dev-line {
  display: block;
  font-family: var(--font-v5);
  font-size: var(--ui-type-meta);
  line-height: var(--ui-type-meta-lh);
  font-weight: var(--ui-type-meta-weight);
  color: var(--v5-ink-3);
  font-variant-numeric: tabular-nums;
  overflow-wrap: break-word;
}
.gc-res__dev-line + .gc-res__dev-line {
  margin-top: calc(var(--v5-space-1) / 2);
}
.gc-res__daily-num {
  font-weight: var(--ui-type-card-figure-weight);
  color: var(--v5-ink);
}
.gc-res__daily-unit {
  font-weight: var(--ui-type-chip-weight);
  color: var(--v5-ink-3);
}
.gc-res__dev-chev {
  flex: none;
  width: 44px;
  height: 44px;
  margin-right: calc(-1 * var(--v5-space-2) - var(--v5-space-1) / 2);
  display: grid;
  place-items: center;
  color: var(--v5-ink-3);
}
.gc-res__done {
  width: 100%;
  margin-top: var(--v5-space-5);
  margin-bottom: var(--v5-space-3);
}
</style>
