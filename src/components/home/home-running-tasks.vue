<!-- Running tasks on the account's devices, shown above settled rows in the home activity feed. -->
<template>
  <view v-for="row in rows" :key="row.id" class="nx-feed-row nx-feed-row--running" data-home-running-task="true">
    <view class="nx-feed-icon nx-feed-icon--running" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.22-8.56" /></svg>
    </view>
    <view class="nx-feed-copy">
      <text class="nx-feed-title">{{ visibility.mask(row.name) }}</text>
      <view class="nx-feed-sub nx-feed-sub--split nx-feed-sub--wrap"><text class="nx-feed-sub__lead">{{ row.confirming ? computeCopy.confirming : row.simulated && row.status === 'RUNNING' ? computeCopy.running : row.status ? computeCopy.statuses[row.status] : t.home.feedRunning }}</text><view class="nx-feed-sub__tail"><text aria-hidden="true">·</text><text class="nx-feed-sub__time nx-feed-est">{{ t.home.feedEstimated }} {{ visibility.mask(row.rewardText) }}</text></view></view>
    </view>
    <view class="nx-feed-figure">
      <text class="nx-feed-pct font-mono-tabular">{{ visibility.mask(row.pct == null ? '—' : `${row.pct}%`) }}</text>
    </view>
    <view class="nx-feed-progress nx-progress" role="progressbar" :aria-label="t.earn.currentTask" :aria-valuenow="visibility.hidden || row.pct == null ? undefined : row.pct" aria-valuemin="0" aria-valuemax="100">
      <view v-if="!visibility.hidden && row.pct != null" v-viz-inview class="nx-feed-progress__fill nx-progress__fill nx-viz-grow" :style="{ width: `${row.pct}%` }" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { useDataVisibility } from "@/store/data-visibility";
import { remoteApiEnabled } from "@/api/runtime";
import { formatTaskReward } from "@/lib/task-reward-display";
import { taskProgressPercent } from "@/lib/task-progress";
import { advanceMonotonicHighWater, projectServerNow, readMonotonicNowMs } from "@/lib/server-deadline-clock";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { useComputeV2Copy } from "@/i18n/compute-v2";

const props = defineProps<{ limit: number }>();
const emit = defineEmits<{ (event: "count", count: number): void }>();
const t = useT();
const app = useApp();
const visibility = useDataVisibility();
const computeCopy = useComputeV2Copy();
const now = ref(Date.now());
const monotonicNow = ref(readMonotonicNowMs());
useVisibleInterval(() => {
  now.value = Date.now();
  monotonicNow.value = advanceMonotonicHighWater(monotonicNow.value, readMonotonicNowMs());
}, 1000);
// Same readiness rule as the home fleet rows: a retained snapshot may show while it refreshes.
const tasksReady = computed(() => !remoteApiEnabled || app.remoteAssignmentHasSnapshot);
// Lite hides phone devices and their tasks (rule: device-level views hide phones).
const rows = computed(() => !tasksReady.value ? [] : app.visibleDevices.filter((device) => device.kind !== "phone").flatMap((device) => {
  const task = device.currentTask;
  if (device.giftTrialStopPending || !task || task.status === "PAUSED" || device.interruptedAt != null) return [];
  const taskNow = device.taskServerNow != null && device.taskServerNowReceivedAt != null
    ? projectServerNow(device.taskServerNow, device.taskServerNowReceivedAt, monotonicNow.value) : now.value;
  const validUntil = device.kind === "phone" ? device.phoneValidUntil : null;
  const expired = validUntil != null && taskNow >= validUntil && (task.completableAt == null || task.completableAt > validUntil);
  const pct = taskProgressPercent(task, taskNow, device.interruptedAt, validUntil);
  const simulated = task.executionMode === "SIMULATED";
  const confirming = simulated && !expired && task.status === "RUNNING" && task.completableAt != null && taskNow >= task.completableAt;
  return task.protocolVersion === undefined && (pct === null || pct >= 100) ? []
    : [{ id: `${device.id}:${task.id}`, name: task.type, rewardText: formatTaskReward(task, true), pct, simulated, confirming,
      status: expired ? "PAUSED" as const : task.protocolVersion ? task.status : undefined }];
}).slice(0, props.limit));
watch(() => rows.value.length, count => emit("count", count), { immediate: true });
</script>
