<template>
  <view v-if="receipt?.rewards?.length || rewards.length" class="promotion promotion-flat order-rewards">
    <text class="promotion-title">{{ t.promotion.orderRewards }}</text><text class="promotion-copy">{{ t.promotion.refundNote }}</text>
    <text v-if="loading" class="promotion-copy" role="status">{{ t.promotion.loading }}</text>
    <!-- A refresh failed after the order's rewards were confirmed: they stay with one warning line, no button (03 §3.4, R2/R3). -->
    <view v-else-if="error" class="order-rewards__retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
    <RewardRows :expected="receipt?.rewards?.filter(row=>row.reward.type==='DISCOUNT_USDT')" :lines="receipt?.items" />
    <RewardRows v-if="rewards.length" :rewards="rewards" :lines="receipt?.items" />
    <RewardRows v-else :expected="receipt?.rewards?.filter(row=>row.reward.type!=='DISCOUNT_USDT')" :lines="receipt?.items" />
    <text v-if="error && !receipt && !rewards.length" class="promotion-copy">—</text>

    <view v-if="rewards.length||receipt?.rewards?.some(row=>row.reward.type!=='DISCOUNT_USDT')" class="promotion-link" role="link" tabindex="0" @click="navTo('/pages/me/rewards-list?cat=promotion&orderNo='+encodeURIComponent(orderNo))" @keydown.enter.prevent="navTo('/pages/me/rewards-list?cat=promotion&orderNo='+encodeURIComponent(orderNo))"><text class="nx-after-chevron">{{ t.promotion.rewards }}</text></view>
  </view>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { useOrders } from "@/store/orders";
import { apiRuntimeConfig, orderApi, promotionApi, remoteApiEnabled } from "@/api/runtime";
import { PromotionOrderReadLimited, type PromotionOrder, type Reward } from "@/api/promotion-api";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navTo } from "@/lib/route";
import RewardRows from "./reward-rows.vue";

const props = defineProps<{ orderNo: string }>();
const t = useT(), app = useApp(), orders = useOrders();
const receipt = ref<PromotionOrder | null>(null), rewards = ref<Reward[]>([]);
const orderFailed = ref(false), rewardFailed = ref(false);
const orderLoading = ref(false), rewardLoading = ref(false);
let orderRead = false, rewardsRead = false;
const loading = computed(() => orderLoading.value || rewardLoading.value);
const error = computed(() => orderFailed.value || rewardFailed.value);
let generation = 0;
const ready = () => Boolean(props.orderNo) && remoteApiEnabled && foregroundReadAllowed();
const filters = () => ({ orderNo: props.orderNo, limit: 100 });
const lookupRetryAt = () => promotionApi.orderLookupRetryNotBefore(props.orderNo);
const rewardsRetryAt = () => promotionApi.rewardsRetryNotBefore(filters());

async function readOrder() {
  if (!ready() || orders.remoteListDenied || orderLoading.value) return false;
  if (Date.now() < lookupRetryAt()) { orderFailed.value = true; return false; }
  const request = generation;
  const currentOrder = orderApi.captureListRead();
  orderLoading.value = true;
  try {
    const result = await promotionApi.findOrder(props.orderNo);
    if (request !== generation || !currentOrder()) return false;
    receipt.value = result;
    orderRead = true;
    orderFailed.value = false;
    return true;
  } catch (cause) {
    if (request !== generation || !currentOrder()) return false;
    orderFailed.value = true;
    return !(cause instanceof PromotionOrderReadLimited) || cause.dispatched;
  } finally {
    if (request === generation) orderLoading.value = false;
  }
}

async function readRewards() {
  if (!ready() || rewardLoading.value) return false;
  if (Date.now() < rewardsRetryAt()) { rewardFailed.value = true; return false; }
  const request = generation;
  const current = () => request === generation;
  rewardLoading.value = true;
  try {
    const page = await promotionApi.rewards(filters());
    if (!current()) return false;
    rewards.value = page.items;
    rewardsRead = true;
    rewardFailed.value = false;
  } catch {
    if (!current()) return false;
    rewardFailed.value = true;
  } finally {
    if (request === generation) rewardLoading.value = false;
  }
  return true;
}

useAutoRecovery({ failed: () => orderFailed.value && !orders.remoteListDenied, retry: readOrder, retryNotBefore: lookupRetryAt, eventRead: true });
useAutoRecovery({ failed: () => rewardFailed.value, retry: readRewards, retryNotBefore: rewardsRetryAt, eventRead: true });
function load() { void readOrder(); void readRewards(); }
watch(() => [props.orderNo, app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  generation++;
  receipt.value = null;
  rewards.value = [];
  orderRead = rewardsRead = false;
  orderLoading.value = rewardLoading.value = orderFailed.value = rewardFailed.value = false;
  load();
}, { immediate: true });
watch(() => orders.remoteListDenied, denied => {
  if (denied) {
    receipt.value = null;
    orderRead = false;
    orderFailed.value = false;
  } else if (!orderRead) void readOrder();
}, { flush: "sync" });
watch(foregroundReadAllowed, allowed => {
  if (!allowed) return;
  if (!orderFailed.value && !orderRead) void readOrder();
  if (!rewardFailed.value && !rewardsRead) void readRewards();
});
onBeforeUnmount(() => { generation++; });
</script>
<style src="./promotion.css"></style>
<style scoped>
.order-rewards__retained { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.order-rewards__retained > .nx-retained__icon { flex: none; margin-top: 2px; }
/* Same solid block as the order summary above it (order-detail .order-block): card gap 12, radius 22, light shadow. */
.order-rewards { margin: var(--ui-space-card-gap) 16px 0; border-radius: var(--ui-radius-surface); background: var(--v5-content-surface); }
[data-theme="light"] .order-rewards { box-shadow: var(--v5-glass-shadow); }
.order-rewards .promotion-title + .promotion-copy { margin-top: var(--v5-space-1); }
/* 我的奖励 goes one level down: a text link, 13/18 500 in the muted ink with a trailing chevron (03 §3.9). */
.order-rewards .promotion-link { width: fit-content; color: var(--v5-ink-3); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
</style>
