<template>
  <view v-if="receipt?.rewards?.length || rewards.length" class="promotion promotion-flat order-rewards">
    <text class="promotion-title">{{ t.promotion.orderRewards }}</text><text class="promotion-copy">{{ t.promotion.refundNote }}</text>
    <text v-if="loading" class="promotion-copy" role="status">{{ t.promotion.loading }}</text>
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
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { navTo } from "@/lib/route";
import RewardRows from "./reward-rows.vue";

const props = defineProps<{ orderNo: string }>();
const t = useT(), app = useApp(), orders = useOrders();
const receipt = ref<PromotionOrder | null>(null), rewards = ref<Reward[]>([]);
const orderFailed = ref(false), rewardFailed = ref(false);
const orderDenial = ref<unknown>(), rewardDenial = ref<unknown>();
const orderLoading = ref(false), rewardLoading = ref(false);
let orderRead = false, rewardsRead = false;
const loading = computed(() => orderLoading.value || rewardLoading.value);
const error = computed(() => orderFailed.value || rewardFailed.value);
let generation = 0;
const ready = () => Boolean(props.orderNo) && remoteApiEnabled && foregroundReadAllowed();
const filters = () => ({ orderNo: props.orderNo, limit: 100 });
const lookupRetryAt = () => promotionApi.orderLookupRetryNotBefore(props.orderNo);
const rewardsRetryAt = () => promotionApi.rewardsRetryNotBefore(filters());

async function readOrder(allowDenied = false) {
  if (!ready() || orders.remoteListDenied || orderLoading.value || (orderDenial.value && !allowDenied)) return false;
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
    orderDenial.value = undefined;
    return true;
  } catch (cause) {
    if (request !== generation || !currentOrder()) return false;
    if (isReadAuthorizationDenial(cause)) orderDenial.value = cause;
    if (orderDenial.value || !isTransientReadFailure(cause)) receipt.value = null;
    orderFailed.value = true;
    return !(cause instanceof PromotionOrderReadLimited) || cause.dispatched;
  } finally {
    if (request === generation) orderLoading.value = false;
  }
}

async function readRewards(allowDenied = false) {
  if (!ready() || rewardLoading.value || (rewardDenial.value && !allowDenied)) return false;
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
    rewardDenial.value = undefined;
  } catch (cause) {
    if (!current()) return false;
    if (isReadAuthorizationDenial(cause)) rewardDenial.value = cause;
    if (rewardDenial.value || !isTransientReadFailure(cause)) rewards.value = [];
    rewardFailed.value = true;
  } finally {
    if (request === generation) rewardLoading.value = false;
  }
  return true;
}

useAutoRecovery({
  failed: () => orderFailed.value && !orders.remoteListDenied && !orderDenial.value,
  denied: () => !orders.remoteListDenied && !!orderDenial.value,
  retry: () => readOrder(),
  retryOnPullOrReconnect: () => readOrder(true),
  retryNotBefore: lookupRetryAt,
  eventRead: true,
});
useAutoRecovery({
  failed: () => rewardFailed.value && !rewardDenial.value,
  denied: () => !!rewardDenial.value,
  retry: () => readRewards(),
  retryOnPullOrReconnect: () => readRewards(true),
  retryNotBefore: rewardsRetryAt,
  eventRead: true,
});
function load() { void readOrder(); void readRewards(); }
watch(() => [props.orderNo, app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  generation++;
  receipt.value = null;
  rewards.value = [];
  orderRead = rewardsRead = false;
  orderDenial.value = rewardDenial.value = undefined;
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
/* Same solid block as the order summary above it (order-detail .order-block): card gap 12, radius 22, light shadow. */
.order-rewards { margin: var(--ui-space-card-gap) 16px 0; border-radius: var(--ui-radius-surface); background: var(--v5-content-surface); }
[data-theme="light"] .order-rewards { box-shadow: var(--v5-glass-shadow); }
.order-rewards .promotion-title + .promotion-copy { margin-top: var(--v5-space-1); }
/* 我的奖励 goes one level down: a text link, 13/18 500 in the muted ink with a trailing chevron (03 §3.9). */
.order-rewards .promotion-link { width: fit-content; color: var(--v5-ink-3); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
</style>
