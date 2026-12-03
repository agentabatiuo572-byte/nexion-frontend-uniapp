<!--
  TaskCenter — ported from Nexion-prototype/app/components/task-center.tsx.
  Completed task history across devices. Task eligibility and upgrade examples
  are not shown; actual history and receipt navigation remain unchanged.

  Receipt detail: each completed row and its document icon open the ported
  ReceiptModal. Formal remote mode resolves receiptNo through the authenticated
  Java receipt-detail endpoint; prototype mode keeps its local receipt lookup.
-->
<template>
  <view class="nx-earn-task-center">
    <view class="earn-tc__head">
      <text class="earn-tc__title" role="heading" aria-level="2">{{ t.earn.taskCenter }}</text>
      <view class="earn-tc__pulse">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none; color: var(--v5-tech-cyan)"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>
        <NxTickNumber class="earn-tc__count" :text="activeJobsText" />
        <text>{{ t.earn.jobsLive }}</text>
      </view>
    </view>
    <view class="earn-tc__card">
    <view class="earn-tc__row" role="button" tabindex="0" :aria-expanded="historyOpen ? 'true' : 'false'" @click="historyOpen = !historyOpen" @keydown.enter.stop.prevent="historyOpen = !historyOpen" @keydown.space.stop.prevent="historyOpen = !historyOpen">
      <NxIconTile tone="teal" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg></NxIconTile>
      <view class="earn-tc__copy"><text class="earn-tc__row-title">{{ t.earn.taskHistoryTitle }}</text><text class="earn-tc__row-sub">{{ historyHintText }}</text></view>
      <view class="earn-tc__arrow" :class="{ 'earn-tc__arrow--open': historyOpen }" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></view>
    </view>
    <view v-if="historyOpen" class="earn-tc__panel">

    <!-- Task History (merged single list) -->
    <view class="pb-2">
      <view class="flex items-center justify-between">
        <text class="earn-history-label">{{ t.taskHistory.tabHistory }}</text>
        <view class="earn-history-all flex items-center active:opacity-60" style="gap: 2px; padding: 0 0 0 16px; min-height: 44px" role="button" tabindex="0" @click="goReceipts"  @keydown.enter.stop.prevent="goReceipts" @keydown.space.stop.prevent="goReceipts">
          <text class="earn-history-link">{{ t.taskHistory.viewAll }}</text>
          <svg class="earn-history-link" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
        </view>
      </view>
    </view>
    <!-- A refused read is a result in place with its next step (R4), as the receipts, payout batches and reward records: warning
         icon, the line, 联系客服 ›. A temporary failure without a snapshot stays unknown and recovers on its own. -->
    <view v-if="remoteApiEnabled && app.remoteAssignmentDenied" class="earn-history-result" role="status" tabindex="-1" data-task-history-result>
      <svg class="earn-history-result__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
      <text class="earn-history-result__text">{{ t.rewards.readDeniedShort }}</text>
      <NxButton class="earn-history-result__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
    </view>
    <view v-else-if="remoteApiEnabled && app.remoteAssignmentStatus === 'error' && !app.remoteAssignmentHasSnapshot" class="pb-4" style="min-height:44px;color:var(--v5-ink-3)"><text>—</text></view>
    <view
      v-else-if="remoteApiEnabled && (app.remoteAssignmentStatus === 'idle' || (app.remoteAssignmentStatus === 'loading' && !app.remoteAssignmentHasSnapshot))"
      class="pb-4" role="status" aria-live="polite"
    >
      <text class="earn-history-note">{{ t.taskHistory.loading }}</text>
    </view>
    <view v-else-if="allRecent.length === 0" class="pb-4">
      <text class="earn-history-note">{{ t.home.ledgerEmpty }}</text>
    </view>
    <view v-else class="earn-history-list pb-3 space-y-1.5">
      <view v-if="historyRewardUnit" class="earn-history-row earn-history-head" aria-hidden="true"><text class="earn-history-unit">{{ historyRewardUnit }}</text></view>
      <view
        v-for="task in allRecent"
        :key="task.id"
        class="earn-history-row active:opacity-80"
        :data-task-id="task.id" style="min-height: 44px"
        :role="canOpenTaskReceipt(task) ? 'button' : undefined"
        :tabindex="canOpenTaskReceipt(task) ? 0 : undefined"
        @click.stop="openTaskReceipt(task)"

        @keydown.enter.stop.prevent="openTaskReceipt(task)" @keydown.space.stop.prevent="openTaskReceipt(task)"
      >
        <svg class="shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.801 10A10 10 0 1 1 17 3.335" /><path d="m9 11 3 3L22 4" /></svg>
        <text class="earn-history-description" :class="{ 'earn-history-description--clamp': canOpenTaskReceipt(task) }">{{ task.type }}</text>
        <text class="earn-history-amount tabular-nums" :style="{ color: task.settlementStatus && task.settlementStatus !== 'POSTED' ? 'var(--v5-warning-ink)' : 'var(--v5-success-ink)' }">{{ visibility.mask(formatTaskReward(task, true, !historyRewardUnit)) }}<text v-if="historyRewardUnit" class="nx-sr-only"> {{ historyRewardUnit }}</text></text>
        <text v-if="task.settlementStatus" class="earn-history-status" :style="{ color: task.settlementStatus !== 'POSTED' ? 'var(--v5-warning-ink)' : 'var(--v5-success-ink)' }">{{ computeCopy.statuses[task.settlementStatus] }}</text>
        <text class="earn-history-time">{{ completedTime(task.completedAt) }}</text>
        <view v-if="canOpenTaskReceipt(task)" class="earn-history-document shrink-0 grid place-items-center" style="width: 22px; height: 22px; border-radius: 6px; color: var(--v5-ink-4)" :title="task.receiptNo ?? task.id" @click.stop="openTaskReceipt(task)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" /><path d="M14 8H8" /><path d="M16 12H8" /><path d="M13 16H8" /></svg>
        </view>
        <view v-else class="earn-history-document shrink-0" style="width: 22px; height: 22px" />
      </view>
    </view>
    <view v-if="selectedTask" style="padding:12px;background:var(--v5-surface-2);border-radius:12px" data-compute-task-detail="true">
      <view class="flex items-center justify-between"><text class="earn-task-detail__title">{{ computeCopy.details }} #{{ visibility.mask(selectedTask.id) }}</text><NxButton variant="text" size="small" :label="computeCopy.close" @click="closeTaskDetail" /></view>
      <!-- The full job name lives here, so the history row above may stop at two lines (03 §3.6.1). -->
      <text class="earn-task-detail__name">{{ selectedTask.type }}</text>
      <TaskV2Status :task="selectedTask" />
      <view v-if="selectedTask.receiptNo && selectedTask.settlementStatus === 'POSTED'" role="button" tabindex="0" @click="openTaskReceipt(selectedTask, true)" @keydown.enter.stop.prevent="openTaskReceipt(selectedTask, true)" @keydown.space.stop.prevent="openTaskReceipt(selectedTask, true)"><text>{{ computeCopy.receipt }} #{{ visibility.mask(selectedTask.receiptNo) }}</text></view>
    </view>
    </view>
    <view v-if="legacySettlementsEnabled" v-show="settlementsAvailable" class="earn-tc__row" role="button" tabindex="0" :aria-expanded="settlementsOpen ? 'true' : 'false'" @click="settlementsOpen = !settlementsOpen" @keydown.enter.stop.prevent="settlementsOpen = !settlementsOpen" @keydown.space.stop.prevent="settlementsOpen = !settlementsOpen">
      <NxIconTile tone="teal" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18M8 14h4" /></svg></NxIconTile>
      <view class="earn-tc__copy"><text class="earn-tc__row-title">{{ computeCopy.batch }}</text><text class="earn-tc__row-sub">{{ t.earn.settlementBatchesHint }}</text></view>
      <view class="earn-tc__arrow" :class="{ 'earn-tc__arrow--open': settlementsOpen }" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></view>
    </view>
    <!-- Kept mounted so it reads on page show; the row appears only when the server offers settlement batches. -->
    <view v-if="legacySettlementsEnabled" v-show="settlementsAvailable && settlementsOpen" class="earn-tc__panel"><ComputeSettlements ref="settlements" :page-visible="pageVisible" :expanded="settlementsOpen" @availability="settlementsAvailable = $event" /></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { useHomeDisplay } from "@/composables/use-home-display";
import { useDataVisibility } from "@/store/data-visibility";
import { formatTaskReward, taskRewardUnit } from "@/lib/task-reward-display";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { navTo } from "@/lib/route";
import { computed, inject, nextTick, onUnmounted, ref, watch } from "vue";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";
import { formatDisplayDateTime } from "@/lib/display-date";
import { dateLocale } from "@/i18n/format";
import { useApp } from "@/store/app";
import { useT } from "@/i18n/use-t";
import type { CompletedTask } from "@/store/types";
import { taskCenterReceiptKey, useReceipts } from "@/store/receipts";
import type { Receipt } from "@/mock/receipt";
import { apiClient, apiRuntimeConfig, remoteApiEnabled, taskAssignmentApi } from "@/api/runtime";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import TaskV2Status from "@/components/earn/task-v2-status.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import ComputeSettlements from "@/components/earn/compute-settlements.vue";
import NxTickNumber from "@/components/ui/nx-tick-number.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { networkPopulationBand } from "@/lib/platform-stats";
import { useLocaleStore } from "@/store/locale";

import { toast } from "@/store/ui";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";

defineProps<{ pageVisible: boolean }>();
const visibility = useDataVisibility();
const app = useApp();
const t = useT();
const computeCopy = useComputeV2Copy();
const selectedTask = ref<CompletedTask | null>(null);
// Closing the inline job detail hands focus back to the history row that opened it (03 §3.5 关闭后焦点归还).
function closeTaskDetail() {
  const id = selectedTask.value?.id;
  selectedTask.value = null;
  if (!id || typeof document === "undefined") return;
  void nextTick(() => (document.querySelector(`.nx-earn-task-center [data-task-id="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus());
}
const historyOpen = ref(false);
const settlements = ref<InstanceType<typeof ComputeSettlements> | null>(null);
defineExpose({ refreshSettlements: () => settlements.value?.refresh() });
const settlementsOpen = ref(false);
const settlementsAvailable = ref(false);
const receipts = remoteApiEnabled ? null : useReceipts();
const openReceipt = inject(taskCenterReceiptKey)!;
const taskReceiptToRead = ref<CompletedTask | null>(null);
const taskReceiptFailed = ref(false);
let taskReceiptInFlight = false;
let receiptRequestEpoch = 0;
let receiptPageVisible = true;
let receiptPageEpoch = 0;
onShow(() => {
  receiptPageVisible = true;
  receiptPageEpoch += 1;
});
onHide(() => {
  receiptPageVisible = false;
  openReceipt.value = null;
  receiptPageEpoch += 1;
  invalidateTaskReceiptRead();
});
useHomeDisplay(() => remoteApiEnabled);
const locale = useLocaleStore();
// Global jobs are a platform figure: the 06 §6.4 band, rolling when the band changes.
const activeJobsText = computed(() => app.activeJobsDisplay == null ? null : networkPopulationBand(app.activeJobsDisplay, locale.code));
function receiptFor(id: string): Receipt | undefined {
  return receipts?.byId(id);
}

function canOpenTaskReceipt(task: CompletedTask): boolean {
  return remoteApiEnabled ? task.protocolVersion === 2 || !!task.receiptNo : !!receiptFor(task.id);
}

async function openTaskReceipt(task: CompletedTask, receiptOnly = false): Promise<void> {
  if (remoteApiEnabled && task.protocolVersion === 2 && !receiptOnly) {
    if (receiptPageVisible) selectedTask.value = task;
    return;
  }
  if (!remoteApiEnabled) {
    openReceipt.value = receiptFor(task.id) ?? null;
    return;
  }
  if (!task.receiptNo || !receiptPageVisible || app.remoteAssignmentDenied || !protectedReadReady(app.accountKey)) return;
  if (taskReceiptInFlight && taskReceiptToRead.value?.receiptNo === task.receiptNo) return;
  invalidateTaskReceiptRead();
  taskReceiptToRead.value = task;
  await readTaskReceipt();
}

function invalidateTaskReceiptRead() {
  receiptRequestEpoch += 1;
  taskReceiptToRead.value = null;
  taskReceiptFailed.value = taskReceiptInFlight = false;
}

function taskReceiptRetryNotBefore() {
  const receiptNo = taskReceiptToRead.value?.receiptNo;
  return receiptNo ? apiClient.readCooldownUntil?.(`/api/tasks/receipts/${encodeURIComponent(receiptNo)}`) ?? 0 : 0;
}

async function readTaskReceipt() {
  const task = taskReceiptToRead.value;
  if (!task?.receiptNo || taskReceiptInFlight || !receiptPageVisible || app.remoteAssignmentDenied
    || !protectedReadReady(app.accountKey)) return;
  if (Date.now() < taskReceiptRetryNotBefore()) {
    taskReceiptFailed.value = true;
    return;
  }
  const requestEpoch = ++receiptRequestEpoch;
  const expectedPageEpoch = receiptPageEpoch;
  const expectedAccountKey = app.accountKey;
  const expectedBindingEpoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const isCurrent = () => receiptPageVisible
    && expectedPageEpoch === receiptPageEpoch
    && requestEpoch === receiptRequestEpoch
    && expectedAccountKey === app.accountKey
    && expectedBindingEpoch === app.accountBindingEpoch
    && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
  taskReceiptInFlight = true;
  try {
    const detail = await taskAssignmentApi.receipt(task.receiptNo);
    if (task.protocolVersion === 2 && (detail.taskNo !== task.id || detail.receiptNo !== task.receiptNo)) {
      throw new Error("TASK_RECEIPT_IDENTITY_MISMATCH");
    }
    if (isCurrent()) {
      openReceipt.value = task.protocolVersion === 2 && task.settledAt != null
        ? { ...detail, settledAt: task.settledAt } : detail;
      taskReceiptToRead.value = null;
      taskReceiptFailed.value = false;
    }
  } catch (cause) {
    if (!isCurrent()) return;
    taskReceiptFailed.value = isTransientReadFailure(cause);
    if (!taskReceiptFailed.value) {
      taskReceiptToRead.value = null;
      if (isReadAuthorizationDenial(cause)) openReceipt.value = null;
      toast.error(t.value.wallet.receiptsUnavailableTitle, t.value.wallet.receiptsUnavailableBody);
    }
  } finally {
    if (isCurrent()) taskReceiptInFlight = false;
  }
}

useAutoRecovery({
  active: () => historyOpen.value,
  failed: () => taskReceiptFailed.value && taskReceiptToRead.value !== null,
  retry: readTaskReceipt, retryNotBefore: taskReceiptRetryNotBefore, repeatMs: 30_000,
});
watch([
  () => app.accountBindingEpoch, () => app.remoteAssignmentDenied,
  () => apiRuntimeConfig.environment, () => apiRuntimeConfig.baseUrl,
], ([epoch, denied, environment, baseUrl], [previous, , previousEnvironment, previousBaseUrl]) => {
  if (epoch === previous && !denied && environment === previousEnvironment && baseUrl === previousBaseUrl) return;
  invalidateTaskReceiptRead();
  openReceipt.value = null;
  selectedTask.value = null;
});

onUnmounted(() => {
  receiptPageVisible = false;
  openReceipt.value = null;
  receiptPageEpoch += 1;
  invalidateTaskReceiptRead();
});

// History list: completed tasks across all devices, most-recent first (last 20).
// One shared unit goes to the header cell above the amounts; mixed units stay on every row.
const historyRewardUnit = computed(() => {
  const units = new Set(allRecent.value.map(taskRewardUnit));
  return units.size === 1 ? [...units][0] : null;
});
const allRecent = computed(() =>
  app.visibleDevices
    .filter(device => device.kind !== "phone")
    .flatMap((d) => d.recentTasks)
    .sort((a, b) => b.completedAt - a.completedAt)
    .slice(0, 20),
);
const legacySettlementsEnabled = computed(() => app.remoteComputeProtocolVersion === 2
  || app.devices.some(device => device.currentTask?.protocolVersion === 2
    || device.recentTasks.some(task => task.protocolVersion === 2))
  || app.remotePendingEarned?.some(row => row.taskCount > 0) === true);
watch(allRecent, (tasks) => {
  if (selectedTask.value) selectedTask.value = tasks.find((task) => task.id === selectedTask.value?.id) ?? selectedTask.value;
});

const historyHintText = computed(() => {
  void app.accountBindingEpoch;
  const historyReady = !remoteApiEnabled || (protectedReadReady(app.accountKey)
    && app.remoteFleetHasSnapshot && (app.remoteAssignmentStatus === "ready" || app.remoteAssignmentHasSnapshot));
  return t.value.taskHistory.historyHint.replace("{n}", historyReady ? visibility.mask(allRecent.value.length) : "—");
});

function openSupport() { void navTo("/pages/support/messages"); }
// A refused assignments read withdraws the receipt sheet, the inline job detail and the history rows (R4). Focus that sat in them,
// or was lost to the page, lands on the result in their place once the sheet has handed focus back, not on whichever heading the
// shared fallback finds first (03 §3.5 所属区域), as the receipts page; focus elsewhere on the page stays put.
watch(() => app.remoteAssignmentDenied, (denied) => {
  if (!denied || typeof document === "undefined") return;
  const held = document.activeElement;
  const withdrawn = !held || held === document.body || !!held.closest('[aria-modal="true"], .nx-earn-task-center .earn-tc__panel');
  void nextTick(() => requestAnimationFrame(() => {
    const active = document.activeElement;
    if (!withdrawn && active && active !== document.body && active.isConnected) return;
    document.querySelector<HTMLElement>(".nx-earn-task-center [data-task-history-result]")?.focus({ preventScroll: true });
  }));
}, { flush: "sync" });
function goReceipts() {
  navTo("/pages/me/receipts");
}


function completedTime(ts: number): string {
  return formatDisplayDateTime(ts, dateLocale());
}


</script>

<style scoped>
.nx-earn-task-center { margin: 0 16px; color: var(--v5-ink); }
.earn-tc__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 12px; min-height: 44px; margin: 0 2px 8px; }
/* Section title role (10 §10.1); the row below is a content row (list title + list subtitle). */
.earn-tc__title { font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); color: var(--v5-ink); white-space: nowrap; }
.earn-tc__pulse { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); white-space: nowrap; }
.earn-tc__count { font: 500 12px/16px var(--font-metric); color: var(--v5-tech-cyan-ink); font-variant-numeric: tabular-nums; }
.earn-tc__card { padding: 2px 16px; border-radius: 22px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
[data-theme="light"] .earn-tc__card { box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow); }
.earn-tc__row { display: flex; align-items: center; gap: 12px; min-height: 60px; box-sizing: content-box; cursor: pointer; }
.earn-tc__card > .earn-tc__row ~ .earn-tc__row, .earn-tc__panel + .earn-tc__row { border-top: 1px solid var(--v5-border); }
.earn-tc__row:active { opacity: .8; }
.earn-tc__row:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: 12px; }
.earn-tc__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.earn-tc__row-title { font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color: var(--v5-ink); }
.earn-tc__row-sub { font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color: var(--v5-ink-3); }
.earn-tc__arrow { display: grid; place-items: center; flex: none; color: var(--v5-ink-4); transition: transform .2s ease; }
.earn-tc__arrow--open { transform: rotate(90deg); }
.earn-tc__panel { padding-bottom: 4px; }
@media (prefers-reduced-motion: reduce) { .earn-tc__arrow { transition: none; } }
.earn-history-row { display: grid; grid-template-columns: 14px minmax(0, 1fr) auto 22px; align-items: center; gap: calc(var(--v5-space-1) / 2) var(--v5-space-2); }
.earn-history-row > svg { grid-row: 1 / span 2; }
/* History panel (10 §10.1): the label is an uppercase auxiliary caption (+.04em, 01 §1.2), 查看全部 a text link in the
   auxiliary colour with a chevron (03 §3.9), notes the description role. A row's job name is the row title in main ink on the
   list-subtitle role; it wraps in full, and rows that open a receipt (where the full name is shown) stop at two lines (03 §3.6.1). */
.earn-history-label { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); letter-spacing: .04em; text-transform: uppercase; }
.earn-history-link { color: var(--v5-ink-3); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
/* Refused history read in place: warning icon, the line in main ink (辅助说明 role), 联系客服 › on the right (03 §3.1 文字链接). */
.earn-history-result { display: flex; align-items: center; gap: 8px; min-height: 44px; padding-bottom: 12px; color: var(--v5-warning-ink); }
.earn-history-result__icon { flex: none; }
.earn-history-result__text { flex: 1; min-width: 0; color: var(--v5-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.earn-history-result__support { flex: none; }
.earn-history-result:focus { outline: none; }
.earn-history-result:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: 8px; }
.earn-history-note { color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.earn-history-description { grid-column: 2; grid-row: 1; min-width: 0; color: var(--v5-ink); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); overflow-wrap: break-word; }
.earn-history-description--clamp { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.earn-history-amount { grid-column: 3; grid-row: 1; text-align: right; white-space: nowrap; font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.earn-history-status { grid-column: 3; grid-row: 2; font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); text-align: right; white-space: nowrap; }
.earn-history-head { min-height: 16px; }
.earn-history-unit { grid-column: 3; font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric); color: var(--v5-ink-3); letter-spacing: .04em; text-align: right; }
/* Inline job detail: its heading is a list title (10 §10.1); 关闭 is a text button (03 §3.1). */
.earn-task-detail__title { min-width: 0; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.earn-task-detail__name { display: block; margin-top: 4px; color: var(--v5-ink); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); overflow-wrap: break-word; }
.earn-history-time { grid-column: 2; grid-row: 2; min-width: 0; white-space: nowrap; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.earn-history-document { grid-column: 4; grid-row: 1 / span 2; }
</style>
