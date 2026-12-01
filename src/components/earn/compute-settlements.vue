<template>
  <view v-if="available" class="compute-settlements" data-compute-settlements="true">
    <view v-if="app.remoteComputeProtocolVersion === 2 || pendingAvailable">
    <text class="block" style="font-weight:600">{{ copy.pending }}</text>
    <template v-if="assignmentsReady && app.remotePendingEarned">
      <text v-for="row in app.remotePendingEarned" :key="row.asset" class="block font-mono-tabular">{{ visibility.mask(formatAmount(row.amount, 6)) }} {{ row.asset === 'NEX' ? 'UVT' : row.asset }} · {{ visibility.mask(row.taskCount) }} {{ copy.tasks }}</text>
    </template>
    <text v-else class="block">{{ copy.unknown }}</text>
    <text class="block" style="color:var(--v5-ink-3);margin-top:4px">{{ copy.pendingHint }}</text>
    </view>
    <text class="block" style="margin-top:16px;font-weight:600">{{ copy.batch }}</text>
    <text v-if="listDenied || ((error || listStatus === 'unavailable') && listStatus !== 'ready' && !batches.length)" class="block">{{ listDenied ? t.rewards.readDenied : '—' }}</text>
    <text v-if="!listDenied && listStatus === 'idle' && !error" class="block" role="status">{{ copy.loading }}</text>
    <text v-else-if="!listDenied && listStatus === 'ready' && !batches.length" class="block">{{ copy.empty }}</text>
    <view v-for="batch in batches" :key="batch.batchNo" class="compute-settlements__row" role="button" tabindex="0" @click="openBatch(batch.batchNo)" @keydown.enter.stop.prevent="openBatch(batch.batchNo)" @keydown.space.stop.prevent="openBatch(batch.batchNo)">
      <text class="block">#{{ visibility.mask(batch.batchNo) }} · {{ copy.statuses[batch.status] }}</text>
      <text class="block font-mono-tabular">{{ visibility.mask(formatAmount(batch.amount, 6)) }} {{ batch.asset === 'NEX' ? 'UVT' : batch.asset }} · {{ visibility.mask(batch.taskCount) }} {{ copy.tasks }}</text>
      <text class="block" style="color:var(--v5-ink-3)">{{ copy.window }} {{ date(batch.windowStart) }} – {{ date(batch.windowEnd) }}</text>
    </view>
    <view v-if="nextCursor" role="button" :tabindex="loading ? -1 : 0" :aria-disabled="loading" @click="load(true)" @keydown.enter.stop.prevent="load(true)" @keydown.space.stop.prevent="load(true)" style="padding:12px 0;color:var(--v5-brand)"><text>{{ copy.more }}</text></view>
    <text v-if="detailOpen && !detail && detailLoading && !detailDenied" class="block" role="status">{{ copy.loading }}</text>
    <!-- A temporary failure without a confirmed detail stays unknown while it recovers (03 §3.4, §3.5.2). -->
    <text v-else-if="detailOpen && !detail && detailError && detailTransientFailure" class="block">{{ copy.unknown }}</text>
    <text v-else-if="detailOpen && !detail && detailError" class="block" role="alert" style="color:var(--v5-danger)">{{ detailDenied ? t.rewards.readDenied : copy.unavailable }}</text>
    <view v-if="detailOpen && detail" class="compute-settlements__detail">
      <view class="flex items-center justify-between"><text>{{ copy.batch }} #{{ visibility.mask(detail.batchNo) }}</text><view role="button" tabindex="0" @click="detailOpen = false" @keydown.enter.stop.prevent="detailOpen = false" @keydown.space.stop.prevent="detailOpen = false"><text style="color:var(--v5-brand)">{{ copy.close }}</text></view></view>
      <text class="block">{{ copy.statuses[detail.status] }} · {{ visibility.mask(formatAmount(detail.amount, 6)) }} {{ detail.asset === 'NEX' ? 'UVT' : detail.asset }}</text>
      <text class="block">{{ copy.postedAt }} {{ detail.postedAt == null ? copy.unknown : date(detail.postedAt) }}</text>
      <text class="block">{{ copy.accountBatchHint }}</text>
      <view v-for="item in detail.items" :key="item.taskNo" class="compute-settlements__row"><text class="block">#{{ visibility.mask(item.taskNo) }} · {{ item.taskType }}</text><text class="block font-mono-tabular">{{ visibility.mask(formatAmount(item.amount, 6)) }} {{ detail.asset === 'NEX' ? 'UVT' : detail.asset }} · {{ date(item.completedAt) }}</text><text v-if="item.receiptNo" class="block">{{ copy.receipt }} #{{ visibility.mask(item.receiptNo) }}</text></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { toast } from "@/store/ui";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, onUnmounted, ref, watch } from "vue";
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
.compute-settlements { padding:16px 0; font-size:12px; line-height:1.6; overflow-wrap:break-word; }
.compute-settlements__row { padding:10px 0; border-bottom:1px solid var(--v5-border); min-height:44px; }
.compute-settlements__detail { margin-top:12px; padding:12px; background:var(--v5-surface-2); border-radius:12px; }
</style>
