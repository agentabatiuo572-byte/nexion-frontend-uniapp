<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { OwnedGiftTrial } from "@/api/device-e3-api";
import { remoteApiEnabled } from "@/api/runtime";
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

const canStop = computed(() => {
  const target = stopTarget.value;
  return Boolean(target && !stopPending.value && !stopSubmitting.value && app.canStopGiftTrial(target));
});
const hasStopAction = computed(() => stopPending.value || stopSubmitting.value || canStop.value);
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
const assignmentSnapshotReady = computed(() => app.remoteAssignmentStatus === "ready"
  || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot));
const taskHistoryUnknown = computed(() => remoteApiEnabled && (app.remoteAssignmentStatus === "error"
  || (assignmentSnapshotReady.value && props.device?.assignmentKnown !== true)));
const taskHistoryReady = computed(() => !remoteApiEnabled || (assignmentSnapshotReady.value && !taskHistoryUnknown.value));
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
  if (stopPending.value) return task.value ? "running" : "unknown";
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


function goTaskHistory() {
  navTo("/pages/me/receipts");
}
</script>
