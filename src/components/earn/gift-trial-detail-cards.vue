<!--
  GiftTrialDetailCards — hero card, current job + today completions card, detail "⋯" menu (NxSheet)
  and stop confirmation dialog (NxDeviceStopDialog) for an active or stop-pending gift-code trial
  device on /pages/earn/device-detail (trial-device.html `detail-peak`, `detail-no-buy`,
  `detail-uvt0`, `detail-hidden`, `detail-menu`, `dlg-confirm`, `dlg-busy`, `detail-unknown`).
-->
<template>
  <view
    ref="loopRef"
    class="gift-detail-cards"
    :class="{ 'nx-loops-paused': !loops.running.value }"
    :data-device-id="targetId"
    :data-online="statusOnline ? 'true' : 'false'"
  >
    <!-- Hero focal card (soft glass, 01 §1.1.2) -->
    <view class="gift-hero nx-soft-glass">
      <view
        v-if="hasStopAction"
        class="gift-hero__more"
        role="button"
        :tabindex="moreDisabled ? -1 : 0"
        :aria-label="t.myDevices.inventoryMoreActions"
        aria-haspopup="dialog"
        :aria-expanded="menuOpen ? 'true' : 'false'"
        :aria-disabled="moreDisabled ? 'true' : undefined"
        :aria-describedby="stopPending ? 'gift-trial-detail-pending' : undefined"
        @click="openMenu"
        @keydown.enter.prevent="openMenu"
        @keydown.space.prevent="openMenu"
      >
        <NxIcon name="more" :size="20" />
      </view>

      <view class="gift-hero__top">
        <NxSourceTag :label="t.giftTrial.sourceLabel" />
        <view v-if="statusOnline" class="gift-hero__online">
          <view class="gift-hero__dot nx-online-dot" aria-hidden="true" />
          <text class="gift-hero__online-text">{{ t.earn.online }}</text>
        </view>
      </view>

      <view class="gift-hero__art" aria-hidden="true">
        <DeviceArt class="gift-hero__img" :src="imageSrc" />
      </view>

      <view class="gift-hero__exp">
        <view class="gift-hero__exp-row">
          <text class="gift-hero__remaining">{{ remainingText }}</text>
          <text v-if="endsAtParts" class="gift-hero__ends">{{ endsAtParts.before }}<text v-if="endsAtParts.time" class="gift-hero__ends-time">{{ endsAtParts.time }}</text>{{ endsAtParts.after }}</text>
          <text v-else class="gift-hero__ends">—</text>
        </view>
      </view>

      <NxHintRow
        v-if="stopPending"
        id="gift-trial-detail-pending"
        class="gift-hero__pending"
        tone="pending"
        surface="inset"
        :text="t.giftTrial.stopConfirming"
        live
      />

      <!-- Statistics anchor preserved for Earn quick menu → section=statistics navigation -->
      <view id="device-statistics" class="gift-hero__stats" tabindex="-1" :aria-label="t.coreReview.statistics">
        <view class="gift-stat">
          <text
            class="gift-stat__val"
            :class="{
              'gift-stat__val--ok': !visibility.hidden && hasFleetFacts,
              'gift-stat__val--muted': visibility.hidden || !hasFleetFacts,
            }"
          >{{ todayEarningsText }}</text>
          <text class="gift-stat__label">{{ t.earn.todayEarnings }}</text>
        </view>
        <view class="gift-stat">
          <text
            class="gift-stat__val"
            :class="{
              'gift-stat__val--nex': dailyUvtText !== '—',
              'gift-stat__val--muted': dailyUvtText === '—',
            }"
          >{{ dailyUvtText }}</text>
          <text class="gift-stat__label">{{ t.giftTrial.dailyUvt }}</text>
        </view>
        <view class="gift-stat">
          <view v-if="jobStatKind === 'running'" class="gift-stat__val gift-stat__val--text">
            <view class="gift-eq" :class="{ 'gift-eq--running': jobRunning, 'gift-eq--off': !jobRunning }" aria-hidden="true">
              <view /><view /><view />
            </view>
            <text class="gift-stat__text">{{ t.home.jobRunning }}</text>
          </view>
          <text v-else-if="jobStatKind === 'idle'" class="gift-stat__val gift-stat__val--text gift-stat__val--muted">{{ t.home.jobIdle }}</text>
          <text v-else-if="jobStatKind === 'recovering'" class="gift-stat__val gift-stat__val--text gift-stat__val--muted">{{ computeCopy.statuses.RECOVERING }}</text>
          <text v-else class="gift-stat__val gift-stat__val--muted">—</text>
          <text class="gift-stat__label">{{ t.home.jobLabel }}</text>
        </view>
      </view>
    </view>

    <!-- Current job + today's recent completions card -->
    <view class="gift-jobs" data-device-today-completed="true">
      <view class="gift-jobs__head">
        <text class="gift-jobs__title">{{ t.earn.currentTask }}</text>
      </view>

      <view class="gift-jobs__box">
        <template v-if="task">
          <view class="gift-jobs__row">
            <view class="gift-eq" :class="{ 'gift-eq--running': jobRunning, 'gift-eq--off': !jobRunning }" aria-hidden="true">
              <view /><view /><view />
            </view>
            <text class="gift-jobs__name">{{ visibility.mask(task.type) }}</text>
            <text class="gift-jobs__pct">{{ progressLabel }}</text>
          </view>
          <view
            class="gift-jobs__prog"
            role="progressbar"
            :aria-label="t.earn.currentTask"
            :aria-valuenow="visibility.hidden || progressPct == null ? undefined : progressPct"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <template v-if="!visibility.hidden && progressPct != null">
              <view
                class="gift-jobs__prog-fill"
                :class="{ 'gift-jobs__prog-fill--frozen': stopPending }"
                :style="{ width: `${progressPct}%` }"
              />
              <view
                class="gift-jobs__prog-dot"
                :class="{ 'gift-jobs__prog-dot--frozen': stopPending }"
                :style="{ left: `${progressPct}%` }"
              />
            </template>
          </view>
          <text v-if="task.status === 'PAUSED'" class="gift-jobs__status gift-jobs__status--warn">{{ t.earn.phoneTaskPaused }}</text>
          <text v-else-if="awaitingConfirmation" class="gift-jobs__status">{{ task.executionMode === 'SIMULATED' ? computeCopy.confirming : t.earn.taskAwaitingExecutionResultConfirmation }}</text>
        </template>
        <text v-else-if="hasFleetFacts && recovering" class="gift-jobs__idle">{{ computeCopy.statuses.RECOVERING }}</text>
        <text v-else-if="hasFleetFacts && taskHistoryReady" class="gift-jobs__idle">{{ t.earn.noCurrentTask }}</text>
        <text v-else class="gift-jobs__idle">{{ t.earn.runtimeUnknown }}</text>
      </view>

      <view class="gift-jobs__recent-head">
        <text class="gift-jobs__recent-title">{{ t.earn.todayRecentCompleted }}<template v-if="hasFleetFacts && taskHistoryReady">&nbsp;({{ visibility.mask(deviceTodayCompleted.length) }})</template></text>
        <view
          class="gift-jobs__receipts"
          role="link"
          tabindex="0"
          @click="goTaskHistory"
          @keydown.enter.prevent="goTaskHistory"
        >
          <text class="gift-jobs__receipts-label">{{ t.taskHistory.viewAllAccountReceipts }}</text>
          <NxIcon name="chevron-right" :size="14" />
        </view>
      </view>

      <text v-if="!hasFleetFacts || (remoteApiEnabled && app.remoteAssignmentStatus === 'error')" class="gift-jobs__note">—</text>
      <text v-else-if="!taskHistoryReady" class="gift-jobs__note" role="status" aria-live="polite">{{ t.taskHistory.loading }}</text>
      <view v-else-if="deviceTodayCompleted.length" class="gift-jobs__rows">
        <NxAmountRow v-if="todayRewardUnit" header compact :name="t.home.jobLabel" :amount="todayRewardUnit" />
        <NxAmountRow
          v-for="done in deviceTodayCompleted"
          :key="done.receiptNo ?? done.id"
          compact
          data-phone-today-task="true"
          :name="done.type"
          :amount="visibility.mask(formatTaskReward(done, true, !todayRewardUnit))"
          :unit="todayRewardUnit ?? undefined"
          :tone="visibility.hidden ? 'muted' : 'success'"
        />
      </view>
      <text v-else class="gift-jobs__note">{{ t.home.ledgerEmpty }}</text>
    </view>

    <!-- Detail "⋯" menu sheet (NxSheet with theme-mask) -->
    <GiftTrialStopMenu
      :open="menuOpen"
      :device-name="displayName"
      :instance-no="instanceNo"
      @close="menuOpen = false"
      @stop="onMenuStop"
    />

    <!-- Stop confirmation dialog (shared NxDeviceStopDialog) -->
    <NxDeviceStopDialog
      :open="!!deactivation.giftTrialTarget.value"
      :title="t.giftTrial.stopConfirmTitle"
      :device-name="stopDialogName"
      :device-image="stopDialogImage"
      :instance-no="stopDialogInstanceNo"
      :device-meta="t.giftTrial.sourceLabel"
      :fate-label="t.giftTrial.stopEndsNow"
      :consequences="stopConsequences"
      :confirm-label="t.giftTrial.stopConfirm"
      :cancel-label="t.ui.cancel"
      :busy="deactivation.giftTrialSubmitting.value"
      :busy-label="t.giftTrial.stopping"
      @confirm="onConfirmGiftTrialStop"
      @cancel="deactivation.cancelGiftTrialStop"
    />
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { OwnedGiftTrial } from "@/api/device-e3-api";
import { remoteApiEnabled } from "@/api/runtime";
import DeviceArt from "@/components/device-art.vue";
import NxAmountRow from "@/components/ui/nx-amount-row.vue";
import NxDeviceStopDialog from "@/components/ui/nx-device-stop-dialog.vue";
import NxHintRow from "@/components/ui/nx-hint-row.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxSourceTag from "@/components/ui/nx-source-tag.vue";
import { useDeviceDeactivation } from "@/composables/use-device-deactivation";
import { useLoopsInView } from "@/composables/use-loops-in-view";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import { dateLocale } from "@/i18n/format";
import { useT } from "@/i18n/use-t";
import { deviceName } from "@/lib/device-copy";
import { deviceOnlineState } from "@/lib/hashpower";
import { navTo } from "@/lib/route";
import { projectServerNow } from "@/lib/server-deadline-clock";
import { deviceTaskRecovering, deviceTaskRunning, taskProgressPercent } from "@/lib/task-progress";
import { awaitsExecutionResultConfirmation } from "@/lib/task-result-confirmation";
import { formatTaskReward, taskRewardUnit } from "@/lib/task-reward-display";
import { todayCompletedTasks } from "@/lib/today-completed-tasks";
import { formatUsd } from "@/lib/usd-display";
import { useApp } from "@/store/app";
import { useDataVisibility } from "@/store/data-visibility";
import type { Device } from "@/store/types";
import {
  formatGiftTrialDailyUvt,
  formatGiftTrialDateTime,
  formatGiftTrialRemaining,
  resolveGiftTrialImage,
  splitGiftTrialEndsAt,
} from "./gift-trial-display";
import GiftTrialStopMenu from "./gift-trial-stop-menu.vue";

const props = defineProps<{
  device: Device | null;
  ownedTrial: OwnedGiftTrial | null;
  now: number;
  monotonicNow: number;
}>();

const app = useApp();
const t = useT();
const visibility = useDataVisibility();
const computeCopy = useComputeV2Copy();
const deactivation = useDeviceDeactivation();
const loops = useLoopsInView(".gift-detail-cards");
const loopRef = loops.elRef;

const menuOpen = ref(false);

const targetId = computed(() => props.device?.id ?? props.ownedTrial?.deviceId ?? "");
const stopTarget = computed<Device | OwnedGiftTrial | null>(() => props.device ?? props.ownedTrial);
const hasFleetFacts = computed(() => props.device !== null);

const displayName = computed(() => {
  if (props.device) return deviceName(t.value, props.device);
  return props.ownedTrial?.productName || t.value.earn.deviceDetailTitle;
});
const instanceNo = computed(() => props.device?.instanceNo ?? props.ownedTrial?.instanceNo ?? "");
const productNo = computed(() => props.device?.productNo ?? props.ownedTrial?.productNo ?? props.device?.productCode ?? "");
const imageSrc = computed(() => resolveGiftTrialImage(props.device, productNo.value));

const stopState = computed(() => (targetId.value ? app.giftTrialStopState(targetId.value) : "idle"));
const stopPending = computed(() => Boolean(props.device?.giftTrialStopPending || stopState.value === "pending"));
const stopSubmitting = computed(() => stopState.value === "submitting");

const onlineState = computed(() =>
  props.device
    ? deviceOnlineState(props.device, props.now, !remoteApiEnabled || app.remoteFleetStatus !== "error")
    : "unknown",
);
const recovering = computed(() => (props.device ? deviceTaskRecovering(props.device) : false));
const statusOnline = computed(() => hasFleetFacts.value && !stopPending.value && !recovering.value && onlineState.value === "online");

const availableActions = computed(() => props.device?.availableActions ?? props.ownedTrial?.availableActions);
const hasStopAction = computed(() => Boolean(stopPending.value || stopSubmitting.value || availableActions.value?.includes("STOP_NOW")));
const canStop = computed(() => {
  const target = stopTarget.value;
  return Boolean(target && !stopPending.value && !stopSubmitting.value && app.canStopGiftTrial(target));
});
const moreDisabled = computed(() => stopPending.value || stopSubmitting.value || !canStop.value);

watch(moreDisabled, (disabled) => {
  if (disabled) menuOpen.value = false;
});
watch(targetId, () => {
  menuOpen.value = false;
});

const endsAt = computed(() => props.device?.trialEndsAt ?? props.ownedTrial?.endsAt ?? null);
const remainingResult = computed(() => {
  const target = stopTarget.value;
  return target ? app.giftTrialRemaining(target, props.monotonicNow) : null;
});
const remainingText = computed(() => formatGiftTrialRemaining(remainingResult.value, t.value.giftTrial));
const endsAtParts = computed(() => {
  if (endsAt.value == null) return null;
  const formatted = formatGiftTrialDateTime(endsAt.value, dateLocale(), props.now);
  return formatted === "—" ? null : splitGiftTrialEndsAt(t.value.giftTrial.endsAt, formatted);
});

const dailyUvtRaw = computed(() => props.device?.dailyUvt ?? props.ownedTrial?.dailyUvt);
const dailyUvtText = computed(() => formatGiftTrialDailyUvt(dailyUvtRaw.value));
const todayEarningsText = computed(() => {
  if (visibility.hidden) return "••••";
  if (!hasFleetFacts.value || !props.device) return "—";
  const formatted = formatUsd(props.device.todayEarnings);
  return formatted === "-" ? "—" : formatted;
});

const task = computed(() => props.device?.currentTask ?? null);
const taskHistoryReady = computed(() => !remoteApiEnabled || app.remoteAssignmentStatus === "ready"
  || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot));
const liveTaskNow = computed(() => {
  const d = props.device;
  if (!d) return props.now;
  return d.taskServerNow != null && d.taskServerNowReceivedAt != null
    ? projectServerNow(d.taskServerNow, d.taskServerNowReceivedAt, props.monotonicNow)
    : props.now;
});
const pausedTaskNow = ref<number | null>(null);
watch(stopPending, (pending) => {
  pausedTaskNow.value = pending ? liveTaskNow.value : null;
}, { immediate: true });
const effectiveTaskNow = computed(() => (stopPending.value && pausedTaskNow.value != null ? pausedTaskNow.value : liveTaskNow.value));

const progressPct = computed(() => taskProgressPercent(task.value, effectiveTaskNow.value, props.device?.interruptedAt, null));
const progressLabel = computed(() => visibility.mask(progressPct.value == null ? "—" : `${progressPct.value}%`));
const awaitingConfirmation = computed(() => task.value !== null && awaitsExecutionResultConfirmation(task.value, effectiveTaskNow.value));
const jobRunning = computed(() => Boolean(props.device && !stopPending.value && deviceTaskRunning(props.device) && !awaitingConfirmation.value));

const jobStatKind = computed<"running" | "idle" | "recovering" | "unknown">(() => {
  if (!hasFleetFacts.value) return "unknown";
  if (recovering.value) return "recovering";
  if (task.value) return "running";
  if (taskHistoryReady.value) return "idle";
  return "unknown";
});

const deviceTodayCompleted = computed(() => (props.device ? todayCompletedTasks(props.device.recentTasks, liveTaskNow.value) : []));
const todayRewardUnit = computed(() => {
  const units = new Set(deviceTodayCompleted.value.map(taskRewardUnit));
  return units.size === 1 ? [...units][0] : null;
});

const stopDialogName = computed(() => {
  const target = deactivation.giftTrialTarget.value;
  if (!target) return displayName.value;
  return "deviceId" in target ? (target.productName || displayName.value) : deviceName(t.value, target);
});
const stopDialogInstanceNo = computed(() => deactivation.giftTrialTarget.value?.instanceNo ?? instanceNo.value);
const stopDialogImage = computed(() => {
  const target = deactivation.giftTrialTarget.value;
  if (!target) return imageSrc.value;
  return "deviceId" in target
    ? resolveGiftTrialImage(null, target.productNo)
    : resolveGiftTrialImage(target, target.productNo);
});
const stopConsequences = computed(() => [t.value.giftTrial.stopJobUnpaid, t.value.giftTrial.stopNoRestart]);

function openMenu() {
  if (moreDisabled.value) return;
  menuOpen.value = true;
}

async function onMenuStop() {
  // The sheet closes first and hands focus back to ⋯, so the stop dialog that opens next returns focus there (03 §3.5).
  menuOpen.value = false;
  await nextTick();
  await nextTick();
  if (stopTarget.value && canStop.value) {
    void deactivation.handleDeactivate(stopTarget.value);
  }
}

function onConfirmGiftTrialStop() {
  // 待接线：提交停用确认调用 deactivation.confirmGiftTrialStop({
  //   ended: t.value.giftTrial.endedTitle,
  //   rejected: t.value.giftTrial.stopFailed,
  //   changed: t.value.giftTrial.stopChanged,
  //   notApplied: t.value.giftTrial.stopNotApplied,
  //   stillActive: t.value.giftTrial.stillRunning,
  // })，并在收到终止回执后触发本人详情回读以更新 sameProductPurchasable。
}

function goTaskHistory() {
  navTo("/pages/me/receipts");
}
</script>

<style scoped>
.gift-detail-cards {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-card-gap);
}
.gift-hero {
  position: relative;
  border-radius: var(--ui-radius-surface);
  padding: var(--ui-space-inset-hero);
}
.gift-hero__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--v5-space-2);
}
.gift-hero__online {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: calc(var(--v5-space-1) + var(--v5-space-1) / 2);
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  white-space: nowrap;
}
.gift-hero__online-text {
  white-space: nowrap;
}
.gift-hero__dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--v5-success);
}
/* Bare icon trigger under Online with 44px touch target (03 §3.1 P-67: no glass button in a soft-glass card). */
.gift-hero__more {
  position: absolute;
  top: 36px;
  right: var(--v5-space-2);
  z-index: 2;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  border-radius: var(--v5-radius-full);
  color: var(--v5-ink-3);
  cursor: pointer;
}
.gift-hero__more:active {
  opacity: .6;
}
.gift-hero__more[aria-disabled="true"] {
  opacity: .5;
  cursor: default;
}
.gift-hero__more:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: -2px;
}
.gift-hero__art {
  position: relative;
  height: 176px;
  display: grid;
  place-items: center;
  margin-top: calc(var(--v5-space-1) * -1);
  pointer-events: none;
}
.gift-hero__art::before {
  content: "";
  position: absolute;
  left: 50%;
  bottom: var(--v5-space-1);
  width: 250px;
  height: 90px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-aura-sky) 22%, transparent), transparent);
}
.gift-hero__art::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: var(--v5-space-4);
  width: 150px;
  height: 18px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-bg) 65%, transparent), transparent);
}
[data-theme="light"] .gift-hero__art::after {
  background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-ink) 20%, transparent), transparent);
}
.gift-hero__img {
  position: relative;
  z-index: 1;
  width: 236px;
  height: 236px;
  margin-top: -14px;
}
.gift-hero__exp {
  margin-top: var(--v5-space-2);
}
.gift-hero__exp-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  column-gap: var(--v5-space-3);
  row-gap: var(--v5-space-1);
  flex-wrap: wrap;
}
.gift-hero__remaining {
  color: var(--v5-ink);
  font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5);
  font-variant-numeric: tabular-nums;
}
.gift-hero__ends {
  color: var(--v5-ink-3);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  white-space: nowrap;
  max-width: 100%;
  overflow-wrap: break-word;
}
.gift-hero__ends-time {
  color: var(--v5-ink);
  font-weight: var(--ui-type-list-title-weight);
  font-variant-numeric: tabular-nums;
}
.gift-hero__pending {
  margin-top: var(--v5-space-3);
}
.gift-hero__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: var(--v5-space-4);
  padding-top: var(--v5-space-4);
  border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent);
  scroll-margin-top: 76px;
}
.gift-hero__stats:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
  border-radius: var(--v5-radius-s);
}
.gift-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: var(--v5-space-1);
  text-align: center;
  min-width: 0;
  padding: 0 var(--v5-space-1);
}
.gift-stat + .gift-stat {
  border-left: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.gift-stat__val {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  max-width: 100%;
  color: var(--v5-ink);
  font: var(--ui-type-metric-value-weight) var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-metric);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.gift-stat__val--ok {
  color: var(--v5-success-ink);
}
.gift-stat__val--nex {
  color: var(--v5-nex-ink);
}
.gift-stat__val--muted {
  color: var(--v5-ink-3);
}
.gift-stat__val--text {
  font-family: var(--font-v5);
  font-size: var(--ui-type-list-title);
  line-height: var(--ui-type-metric-value-lh);
  white-space: normal;
  flex-wrap: nowrap;
}
.gift-stat__text {
  min-width: 0;
  overflow-wrap: break-word;
}
.gift-stat__label {
  display: block;
  max-width: 100%;
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
  overflow-wrap: break-word;
  text-wrap: balance;
}
.gift-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  width: 12px;
  height: 12px;
  flex: none;
}
.gift-eq > view {
  width: 2.6px;
  height: 12px;
  border-radius: var(--v5-radius-pill);
  background: var(--v5-brand);
  transform-origin: bottom;
}
.gift-eq > view:nth-child(2) {
  height: 7px;
}
.gift-eq > view:nth-child(3) {
  height: 10px;
}
.gift-eq--running > view {
  animation: gift-eq-pulse .9s ease-in-out infinite;
}
.gift-eq--running > view:nth-child(2) {
  animation-delay: -.3s;
}
.gift-eq--running > view:nth-child(3) {
  animation-delay: -.6s;
}
.gift-eq--off > view {
  background: var(--v5-ink-4);
  animation: none;
}
:is(.nx-loops-paused, .nx-chassis[data-scrolling="true"]) .gift-eq--running > view {
  animation-play-state: paused;
}

.gift-jobs {
  border-radius: var(--ui-radius-surface);
  background: var(--v5-surface);
  padding: var(--ui-space-inset);
}
[data-theme="light"] .gift-jobs {
  box-shadow: var(--v5-glass-shadow);
}
.gift-jobs__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 24px;
}
.gift-jobs__title {
  color: var(--v5-ink);
  font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5);
}
.gift-jobs__box {
  margin-top: var(--v5-space-2);
  padding: var(--v5-space-3);
  border-radius: var(--v5-radius-s);
  background: var(--v5-surface-2);
}
.gift-jobs__row {
  display: flex;
  align-items: center;
  gap: var(--v5-space-2);
}
.gift-jobs__name {
  flex: 1;
  min-width: 0;
  color: var(--v5-ink);
  font: var(--ui-type-list-title-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gift-jobs__pct {
  flex: none;
  margin-left: auto;
  color: var(--v5-ink);
  font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.gift-jobs__prog {
  position: relative;
  height: 3px;
  margin-top: var(--ui-space-row-y);
  border-radius: var(--v5-radius-pill);
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.gift-jobs__prog-fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: var(--v5-radius-pill);
  background: linear-gradient(90deg, color-mix(in srgb, var(--v5-brand) 12%, transparent), color-mix(in srgb, var(--v5-brand) 60%, transparent));
  transition: width 600ms cubic-bezier(.16, 1, .3, 1);
}
.gift-jobs__prog-dot {
  position: absolute;
  top: 50%;
  width: 5px;
  height: 5px;
  margin: -2.5px 0 0 -2.5px;
  border-radius: 50%;
  background: var(--v5-brand);
  transition: left 600ms cubic-bezier(.16, 1, .3, 1);
}
.gift-jobs__prog-fill--frozen,
.gift-jobs__prog-dot--frozen {
  transition: none;
}
.gift-jobs__status {
  display: block;
  margin-top: var(--v5-space-2);
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
}
.gift-jobs__status--warn {
  color: var(--v5-warning-ink);
}
.gift-jobs__idle {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gift-jobs__recent-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: var(--v5-space-2);
  margin-top: var(--v5-space-3);
  min-height: 44px;
}
.gift-jobs__recent-title {
  min-width: 0;
  color: var(--v5-ink-3);
  font: var(--ui-type-empty-note-weight) var(--ui-type-empty-note)/var(--ui-type-empty-note-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gift-jobs__receipts {
  flex: none;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: calc(var(--v5-space-1) / 2);
  min-height: 44px;
  color: var(--v5-ink-3);
  font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5);
  white-space: nowrap;
  cursor: pointer;
}
.gift-jobs__receipts-label {
  white-space: nowrap;
}
.gift-jobs__receipts:active {
  opacity: .6;
}
.gift-jobs__receipts:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
  border-radius: var(--v5-space-2);
}
.gift-jobs__rows {
  margin-top: var(--v5-space-1);
}
.gift-jobs__rows :deep(.nx-amount-row--compact) {
  min-height: 40px;
}
.gift-jobs__rows :deep(.nx-amount-row--compact .nx-amount-row__name) {
  color: var(--v5-ink);
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
}
.gift-jobs__rows :deep(.nx-amount-row--compact .nx-amount-row__amount) {
  font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5);
}
.gift-jobs__rows :deep(.nx-amount-row--compact.nx-amount-row--header) {
  min-height: 36px;
}
.gift-jobs__rows :deep(.nx-amount-row--compact.nx-amount-row--header .nx-amount-row__name),
.gift-jobs__rows :deep(.nx-amount-row--compact.nx-amount-row--header .nx-amount-row__amount) {
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
}
.gift-jobs__note {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
}

@keyframes gift-eq-pulse {
  0%, 100% { transform: scaleY(.35); }
  50% { transform: scaleY(1); }
}
@media (prefers-reduced-motion: reduce) {
  .gift-eq--running > view { animation: none; }
  .gift-jobs__prog-fill,
  .gift-jobs__prog-dot { transition: none; }
}
</style>
