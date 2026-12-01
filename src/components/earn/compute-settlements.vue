<template>
  <view v-if="available" class="compute-settlements" data-compute-settlements="true">
    <view v-if="app.remoteComputeProtocolVersion === 2 || pendingAvailable">
    <view class="compute-settlements__pending">
    <text class="block compute-settlements__title">{{ copy.pending }}</text>
    <template v-if="assignmentsReady && app.remotePendingEarned">
      <!-- One line per asset: its task count, then the amount right-aligned in the 01 §1.2 composition (units are mixed, so
           each line writes its own). -->
      <view v-for="row in pendingRows" :key="row.asset" class="compute-settlements__line">
        <text class="compute-settlements__sub">{{ row.count }}</text>
        <text class="compute-settlements__amount">{{ row.money.whole }}<text v-if="row.money.decimals" class="compute-settlements__dec">{{ row.money.decimals }}</text>&nbsp;<text class="compute-settlements__unit">{{ row.money.unit }}</text></text>
      </view>
    </template>
    <text v-else class="block">{{ copy.unknown }}</text>
    <text class="block compute-settlements__sub" style="margin-top:4px">{{ copy.pendingHint }}</text>
    </view>
    </view>
    <!-- The entry row above already reads 发放批次 (06 §6.1: no repeated title), so the list keeps its name for screen readers only. -->
    <text class="nx-sr-only" role="heading" aria-level="3">{{ copy.batch }}</text>
    <!-- A refused list is a result in place with its next step (R4; as 最近充值's refused bank rows): icon, one line, 联系客服 ›. -->
    <view v-if="listDenied" class="compute-settlements__result" role="status" tabindex="-1" data-settlements-result>
      <svg class="compute-settlements__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
      <text class="compute-settlements__result-text">{{ t.rewards.readDeniedShort }}</text>
      <NxButton class="compute-settlements__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
    </view>
    <text v-else-if="(error || listStatus === 'unavailable') && listStatus !== 'ready' && !batches.length" class="block">—</text>
    <!-- Batches kept from the last confirmed read while a re-read fails: one line above them, no button (03 §3.4, R2). -->
    <view v-if="listRetained" class="compute-settlements__retained" role="status">
      <svg class="compute-settlements__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
      <text>{{ t.rewards.retainedData }}</text>
    </view>
    <text v-if="!listDenied && listStatus === 'idle' && !error" class="block" role="status">{{ copy.loading }}</text>
    <text v-else-if="!listDenied && listStatus === 'ready' && !batches.length" class="block">{{ copy.empty }}</text>
    <!-- A batch row as the receipts list: the batch number as a long code (03 §3.6.1, no copy inside the row's button) over its task
         count and window; the amount on the right in the 01 §1.2 composition with the status under it (03 §3.8 list-row status). -->
    <view v-for="batch in batchRows" :key="batch.batchNo" class="compute-settlements__row" role="button" tabindex="0" @click="openBatch(batch.batchNo)" @keydown.enter.stop.prevent="openBatch(batch.batchNo)" @keydown.space.stop.prevent="openBatch(batch.batchNo)">
      <view class="compute-settlements__main">
        <NxCodeValue class="compute-settlements__code" :value="visibility.mask(batch.batchNo)" label="" :copyable="false" />
        <text class="block compute-settlements__sub">{{ batch.count }}<text class="compute-settlements__sep" aria-hidden="true">·</text>{{ copy.window }} {{ date(batch.windowStart) }} – {{ date(batch.windowEnd) }}</text>
      </view>
      <view class="compute-settlements__end">
        <text class="compute-settlements__amount">{{ batch.money.whole }}<text v-if="batch.money.decimals" class="compute-settlements__dec">{{ batch.money.decimals }}</text>&nbsp;<text class="compute-settlements__unit">{{ batch.money.unit }}</text></text>
        <text class="compute-settlements__status" :style="{ color: statusInk(batch.status) }">{{ copy.statuses[batch.status] }}</text>
      </view>
    </view>
    <view v-if="nextCursor" role="button" :tabindex="loading ? -1 : 0" :aria-disabled="loading" @click="load(true)" @keydown.enter.stop.prevent="load(true)" @keydown.space.stop.prevent="load(true)" class="compute-settlements__text-action"><text>{{ copy.more }}</text></view>
    <text v-if="detailOpen && !detail && detailLoading && !detailDenied" class="block" role="status">{{ copy.loading }}</text>
    <!-- A temporary failure without a confirmed detail stays unknown while it recovers (03 §3.4, §3.5.2). -->
    <text v-else-if="detailOpen && !detail && detailError && detailTransientFailure" class="block">{{ copy.unknown }}</text>
    <!-- A detail that does not recover on its own is a result in place, not an alert (03 §3.4); a refusal adds its next step (R4). -->
    <view v-else-if="detailOpen && !detail && detailError" class="compute-settlements__result" role="status">
      <svg class="compute-settlements__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
      <text class="compute-settlements__result-text">{{ detailDenied ? t.rewards.readDeniedShort : copy.unavailable }}</text>
      <NxButton v-if="detailDenied" class="compute-settlements__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
    </view>
    <view v-if="detailOpen && detail" class="compute-settlements__detail">
      <view class="flex items-center justify-between" style="gap:8px"><view class="compute-settlements__main"><text class="nx-sr-only">{{ copy.batch }}</text><NxCodeValue class="compute-settlements__code" :value="visibility.mask(detail.batchNo)" label="" :copyable="false" /></view><view class="compute-settlements__text-action" role="button" tabindex="0" @click="detailOpen = false" @keydown.enter.stop.prevent="detailOpen = false" @keydown.space.stop.prevent="detailOpen = false"><text>{{ copy.close }}</text></view></view>
      <view class="compute-settlements__line">
        <text class="compute-settlements__status" :style="{ color: statusInk(detail.status) }">{{ copy.statuses[detail.status] }}</text>
        <text v-if="detailView" class="compute-settlements__amount">{{ detailView.money.whole }}<text v-if="detailView.money.decimals" class="compute-settlements__dec">{{ detailView.money.decimals }}</text>&nbsp;<text class="compute-settlements__unit">{{ detailView.money.unit }}</text></text>
      </view>
      <!-- The same batch kept after a temporary failure: the retained line while it recovers (03 §3.4), unless the list above already says it. -->
      <view v-if="detailRetained && !listRetained" class="compute-settlements__retained" role="status">
        <svg class="compute-settlements__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
        <text>{{ t.rewards.retainedData }}</text>
      </view>
      <text class="block">{{ copy.postedAt }} {{ detail.postedAt == null ? copy.unknown : date(detail.postedAt) }}</text>
      <text class="block compute-settlements__note">{{ copy.accountBatchHint }}</text>
      <!-- Each task: its number and receipt number as long codes (03 §3.6.1), the job name in full with its time, the amount right. -->
      <view v-for="item in detailView?.items ?? []" :key="item.taskNo" class="compute-settlements__row">
        <view class="compute-settlements__main">
          <NxCodeValue class="compute-settlements__code" :value="visibility.mask(item.taskNo)" label="" :copyable="false" />
          <text class="block compute-settlements__sub">{{ item.taskType }}<text class="compute-settlements__sep" aria-hidden="true">·</text>{{ date(item.completedAt) }}</text>
          <view v-if="item.receiptNo" class="compute-settlements__receipt compute-settlements__sub"><text class="compute-settlements__receipt-label">{{ copy.receipt }}</text><NxCodeValue class="compute-settlements__subcode" :value="visibility.mask(item.receiptNo)" label="" :copyable="false" /></view>
        </view>
        <view class="compute-settlements__end">
          <text class="compute-settlements__amount">{{ item.money.whole }}<text v-if="item.money.decimals" class="compute-settlements__dec">{{ item.money.decimals }}</text>&nbsp;<text class="compute-settlements__unit">{{ item.money.unit }}</text></text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { toast } from "@/store/ui";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { apiRuntimeConfig, taskAssignmentApi, remoteApiEnabled } from "@/api/runtime";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import type { ComputeSettlementBatch, ComputeSettlementDetail } from "@/api/task-assignment-api";
import { useApp } from "@/store/app";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import { useDataVisibility } from "@/store/data-visibility";
import { formatDisplayDateTime } from "@/lib/display-date";
import { dateLocale } from "@/i18n/format";
import { formatAmount } from "@/lib/amount-display";
import { ApiError } from "@/api/errors";
import { useT } from "@/i18n/use-t";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navTo } from "@/lib/route";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";

const props = defineProps<{ pageVisible: boolean; expanded: boolean }>();
const app = useApp();
const copy = useComputeV2Copy();
const t = useT();
const visibility = useDataVisibility();
const batches = ref<ComputeSettlementBatch[]>([]);
const nextCursor = ref<string | null>(null);
const detail = ref<ComputeSettlementDetail | null>(null);
const detailOpen = ref(false);
const loading = ref(false), error = ref(false), detailLoading = ref(false), detailError = ref(false);
const listStatus = ref<"idle" | "ready" | "unavailable">("idle");
const historyAvailable = ref(false);
const listDenied = ref(false);
const detailDenied = ref(false);
let listRetryAt = 0;
let moreRetryAt = 0;
useAutoRecovery({
  active: () => props.pageVisible,
  pullManagedByPage: true,
  failed: () => error.value && !listDenied.value && !loading.value,
  retry: () => load(false),
  retryNotBefore: () => listRetryAt,
});
async function refresh() {
  await load(false);
  if (!listDenied.value && detailOpen.value && detailError.value) await openBatch(detailBatch);
  if (listDenied.value || error.value || (detailOpen.value && detailError.value)) {
    throw new Error("SETTLEMENT_READ_NOT_CONFIRMED");
  }
}
defineExpose({ refresh });
watch(foregroundReadAllowed, (allowed, previous) => {
  if (allowed && !previous && props.pageVisible && (listDenied.value || detailDenied.value)) void refresh().catch(() => {});
});
let detailBatch = "";
let detailRetryAt = 0;
const detailTransientFailure = ref(false);
useAutoRecovery({
  active: () => props.pageVisible && props.expanded && detailOpen.value,
  pullManagedByPage: true,
  failed: () => detailError.value && detailTransientFailure.value && !detailLoading.value,
  retry: () => openBatch(detailBatch),
  retryNotBefore: () => detailRetryAt,
});
const pendingAvailable = computed(() => app.remotePendingEarned?.some(row => row.taskCount > 0) === true);
// Settlement batches exist only when the server offers them; the Task Center shows its entry row on this signal.
const available = computed(() => remoteApiEnabled && (app.remoteComputeProtocolVersion === 2 || pendingAvailable.value || historyAvailable.value));
const emit = defineEmits<{ (event: "availability", available: boolean): void }>();
watch(available, (value) => emit("availability", value), { immediate: true });
const assignmentsReady = computed(() => app.remoteAssignmentHasSnapshot);
let pageEpoch = 0, listEpoch = 0, detailEpoch = 0;
const date = (value: number) => visibility.mask(formatDisplayDateTime(value, dateLocale()));
// "1 task", "2 tasks"; a masked count takes the plural (languages without plural forms use one word for both).
const taskCount = (count: number) => `${visibility.mask(count)} ${!visibility.hidden && count === 1 ? copy.value.task : copy.value.tasks}`;
// Display only: kept batches or a kept batch detail behind a temporary failure that is recovering on its own.
const listRetained = computed(() => error.value && !listDenied.value && batches.value.length > 0);
const detailRetained = computed(() => detailOpen.value && detail.value !== null && detailError.value && detailTransientFailure.value);
function openSupport() { void navTo("/pages/support/messages"); }
// Display only. 01 §1.2 amount composition: the integer in main ink, the decimals and the unit in the auxiliary colour; a masked
// amount has no point and stays whole.
function money(amount: number | string, asset: string) {
  const text = visibility.mask(formatAmount(amount, 6));
  const point = text.indexOf(".");
  return { whole: point < 0 ? text : text.slice(0, point), decimals: point < 0 ? "" : text.slice(point), unit: asset === "NEX" ? "UVT" : asset };
}
// 03 §3.8 status mapping for list-row status text: posted → success, pending or on hold → warning, anything else neutral.
const STATUS_INK: Record<string, string> = { POSTED: "var(--v5-success-ink)", PENDING: "var(--v5-warning-ink)", BLOCKED: "var(--v5-warning-ink)" };
const statusInk = (status: string) => STATUS_INK[status] ?? "var(--v5-ink-3)";
const pendingRows = computed(() => (app.remotePendingEarned ?? []).map(row => ({ asset: row.asset, count: taskCount(row.taskCount), money: money(row.amount, row.asset) })));
const batchRows = computed(() => batches.value.map(batch => ({ ...batch, count: taskCount(batch.taskCount), money: money(batch.amount, batch.asset) })));
const detailView = computed(() => detail.value && {
  money: money(detail.value.amount, detail.value.asset),
  items: detail.value.items.map(item => ({ ...item, money: money(item.amount, detail.value!.asset) })),
});
// A refused list withdraws the batches and any open detail (R4). Focus that sat in them, or was lost to the page, lands on the
// result in their place rather than <body> (03 §3.5), as the bank pane's result; focus elsewhere on the page stays put.
watch(listDenied, (denied) => {
  if (!denied || typeof document === "undefined") return;
  const held = document.activeElement;
  if (held && held !== document.body && !held.closest("[data-compute-settlements]")) return;
  // After the withdrawal has rendered: focus still in the withdrawn rows, or dropped to <body>, moves to the result.
  void nextTick(() => requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected && !active.closest("[data-compute-settlements]")) return;
    document.querySelector<HTMLElement>("[data-compute-settlements] [data-settlements-result]")?.focus({ preventScroll: true });
  }));
}, { flush: "sync" });
function scope() {
  const accountKey = app.accountKey, bindingEpoch = app.accountBindingEpoch, visit = pageEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  return () => props.pageVisible && accountKey === app.accountKey && bindingEpoch === app.accountBindingEpoch && visit === pageEpoch
    && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
}
async function load(append: boolean) {
  if (!remoteApiEnabled || !props.pageVisible || !protectedReadReady(app.accountKey)
    || loading.value || (append && !nextCursor.value)) return;
  if (Date.now() < (append ? moreRetryAt : listRetryAt)) {
    if (append) toast.error(t.value.ui.loadMoreFailed);
    return;
  }
  const current = scope(), request = ++listEpoch;
  loading.value = true;
  try {
    const result = await taskAssignmentApi.settlements(append ? nextCursor.value : null);
    if (!current() || request !== listEpoch) return;
    historyAvailable.value = true;
    if (!append) {
      error.value = listDenied.value = false;
      listRetryAt = 0;
    }
    moreRetryAt = 0;
    batches.value = append ? Array.from(new Map([...batches.value, ...result.records].map(row => [row.batchNo, row])).values()) : result.records;
    nextCursor.value = result.nextCursor;
    listStatus.value = "ready";
  } catch (cause) {
    if (current() && request === listEpoch) {
      const retryAt = isHttpReadRateLimit(cause) ? Date.now() + (cause.retryAfterMs ?? 30_000) : 0;
      if (isReadAuthorizationDenial(cause)) {
        listDenied.value = historyAvailable.value = true;
        batches.value = []; nextCursor.value = null;
        detailEpoch++;
        detail.value = null; detailOpen.value = detailLoading.value = detailError.value = detailDenied.value = false;
        detailBatch = ""; detailRetryAt = 0;
      } else if (append) {
        moreRetryAt = retryAt;
        toast.error(t.value.ui.loadMoreFailed);
      } else {
        listRetryAt = retryAt;
        const unavailable = cause instanceof ApiError && cause.kind === "http" && (cause.status === 404 || cause.status === 501);
        if (!unavailable || app.remoteComputeProtocolVersion === 2) {
          error.value = true;
          historyAvailable.value = true;
        } else listStatus.value = "unavailable";
      }
    }
  }
  finally { if (current() && request === listEpoch) loading.value = false; }
}
async function openBatch(batchNo: string) {
  if (!props.pageVisible || !props.expanded || listDenied.value || !protectedReadReady(app.accountKey)) return;
  detailOpen.value = true;
  if (batchNo === detailBatch && (detailLoading.value || Date.now() < detailRetryAt)) return;
  if (batchNo !== detailBatch) { detail.value = null; detailDenied.value = false; }
  detailBatch = batchNo; detailRetryAt = 0;
  const current = scope(), request = ++detailEpoch;
  detailLoading.value = true;
  try {
    const result = await taskAssignmentApi.settlement(batchNo);
    if (current() && request === detailEpoch) {
      detail.value = result;
      detailDenied.value = detailError.value = detailTransientFailure.value = false;
    }
  } catch (cause) {
    if (current() && request === detailEpoch) {
      if (isHttpReadRateLimit(cause)) detailRetryAt = Date.now() + (cause.retryAfterMs ?? 30_000);
      if (isReadAuthorizationDenial(cause)) detailDenied.value = true;
      detailTransientFailure.value = !detailDenied.value && isTransientReadFailure(cause);
      if (!detailTransientFailure.value) detail.value = null;
      detailError.value = true;
    }
  }
  finally { if (current() && request === detailEpoch) detailLoading.value = false; }
}
function reset() {
  pageEpoch++; listEpoch++; detailEpoch++;
  batches.value = []; nextCursor.value = null; detail.value = null; detailOpen.value = false;
  loading.value = false; error.value = false; detailLoading.value = false; detailError.value = false;
  detailBatch = ""; detailRetryAt = 0; detailTransientFailure.value = false;
  listStatus.value = "idle";
  historyAvailable.value = listDenied.value = detailDenied.value = false;
  listRetryAt = moreRetryAt = 0;
}
watch(() => [app.accountKey, app.accountBindingEpoch, app.remoteComputeProtocolVersion,
  apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  reset();
  void load(false);
}, { immediate: true });
watch(() => props.pageVisible, visible => {
  if (visible) void load(false);
  else {
    pageEpoch++;
    loading.value = detailLoading.value = false;
  }
});
onUnmounted(reset);
</script>

<style scoped>
/* 10.1 roles: body in the card's description role, headings in the list-title role (500), secondary lines in list-subtitle ink. */
.compute-settlements { padding:16px 0; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color:var(--v5-ink); overflow-wrap:break-word; }
.compute-settlements__title { font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color:var(--v5-ink); }
.compute-settlements__sub { font:var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color:var(--v5-ink-3); }
/* Text buttons (03 §3.1): brand, compact-button role, 44px hit area. */
.compute-settlements__text-action { display:flex; align-items:center; min-height:44px; color:var(--v5-brand); font:var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); }
/* Kept data after a failed read: the batch's retained line (warning icon and one line, as the bank top-up's .nx-bank-retained). */
.compute-settlements__retained { display:flex; align-items:flex-start; gap:8px; margin:4px 0 8px; color:var(--v5-warning-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.compute-settlements__icon { flex:none; margin-top:2px; }
/* A result in place (refused or unavailable): warning icon, the line in main ink, 联系客服 › as a text link on the right (as .trd-denied). */
.compute-settlements__result { display:flex; align-items:center; gap:8px; min-height:44px; margin-top:4px; color:var(--v5-warning-ink); }
.compute-settlements__result .compute-settlements__icon { margin-top:0; }
.compute-settlements__result-text { flex:1; min-width:0; color:var(--v5-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.compute-settlements__support { flex:none; }
.compute-settlements__result:focus { outline:none; }
.compute-settlements__result:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; border-radius:8px; }
/* The pending block ends on a divider; the batch rows follow under it without a repeated title. */
.compute-settlements__pending { padding-bottom:12px; border-bottom:1px solid var(--v5-border); }
.compute-settlements__line { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:24px; margin-top:4px; }
.compute-settlements__row { display:flex; align-items:center; gap:8px; padding:10px 0; border-bottom:1px solid var(--v5-border); min-height:44px; }
.compute-settlements__main { flex:1; min-width:0; }
.compute-settlements__end { flex:none; text-align:right; }
/* Codes: JetBrains Mono from NxCodeValue at the list-title size (10.1 列表主标题); the receipt number at the subtitle size. */
.compute-settlements__code { font-size:var(--ui-type-list-title); line-height:var(--ui-type-list-title-lh); font-weight:var(--ui-type-list-title-weight); color:var(--v5-ink); }
.compute-settlements__receipt { display:flex; align-items:center; gap:4px; min-width:0; }
.compute-settlements__receipt-label { flex:none; white-space:nowrap; }
.compute-settlements__subcode { font-size:var(--ui-type-list-subtitle); line-height:var(--ui-type-list-subtitle-lh); color:var(--v5-ink-3); }
.compute-settlements__sep { margin:0 4px; color:var(--v5-ink-4); }
/* Amount (01 §1.2, 10.1 卡内主数值): Montserrat 500, integer in main ink, decimals and unit (辅助数值 12/16) in the auxiliary ink. */
.compute-settlements__amount { font:var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); font-variant-numeric:tabular-nums; color:var(--v5-ink); white-space:nowrap; }
.compute-settlements__dec { color:var(--v5-ink-3); }
.compute-settlements__unit { font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color:var(--v5-ink-3); }
/* Status under the amount: 12/16 status text, coloured by the 03 §3.8 mapping, no pill. */
.compute-settlements__status { display:block; margin-top:4px; font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space:nowrap; }
.compute-settlements__line .compute-settlements__status { margin-top:0; }
.compute-settlements__detail { margin-top:12px; padding:12px; background:var(--v5-surface-2); border-radius:12px; }
/* The batch scope note is a description, not a value: auxiliary ink (01 §1.1.1, 10.1 辅助说明). */
.compute-settlements__note { color:var(--v5-ink-3); }
</style>
