<template>
  <view class="promotion promotion-main">
    <!-- The status filter is a neutral glass S with a down chevron that opens the status sheet (03 §3.8 可点击的筛选项用 S 按钮),
         sized to its label at the list's leading edge, not a full-width action. -->
    <NxButton class="promotion-state-filter" size="small" variant="secondary" icon="chevron-down" :label="state ? t.promotion[rewardStateKey(state)] : t.promotion.allStates"
      aria-haspopup="dialog" :aria-expanded="stateSheetOpen" @click="chooseState" />
    <view v-if="(loading || !sessionReady) && !error && !rewards.length" class="promotion-flat" role="status"><text>{{ t.promotion.loading }}</text></view>
    <!-- Embedded in the reward records the list is one block: a failed first read shows the unknown placeholder and
         recovers on its own (03 §3.5.2). On its own page it is the whole page and keeps the one 重新加载. -->
    <view v-if="embedded && error && !rewards.length" class="promotion-flat"><text>—</text></view>
    <EmptyState v-else-if="error && !rewards.length" kind="recoverable-error" page title-id="promotion-rewards-result" :title="readDenial ? (geoPolicyUserMessage(readDenial, t.geoPolicyShort) || t.rewards.readDeniedShort) : t.promotion.error" :cta-label="t.ui.reload" :cta-busy="loading" :cta-disabled="coolingDown && !loading" :cta-note="coolingDown && !loading && !readDenial ? t.ui.refreshFailed : undefined" @cta="load(true, true)">
      <NxButton v-if="readDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
    </EmptyState>
    <view v-else-if="sessionReady && !loading && !rewards.length && !error" class="promotion-flat">
      <text class="promotion-title">{{ t.promotion.emptyRewards }}</text>
      <text class="promotion-copy">{{ t.promotion.emptyNote }}</text>
      <PromotionAction role="button" tabindex="0" @click="navTo('/store')" @keydown.enter.prevent="navTo('/store')" @keydown.space.prevent="navTo('/store')"><text>{{ t.promotion.buyMore }}</text></PromotionAction>
    </view>
    <!-- A refresh failed after the rewards were confirmed: the amounts stay with one warning line, no button (03 §3.4, R2/R3). -->
    <view v-if="rewards.length && error" class="promotion-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
    <view v-if="rewards.length" class="promotion-reward-rows"><RewardRows :rewards="rewards" /></view>
    <PromotionAction v-if="hasMore" role="button" tabindex="0" :aria-disabled="loading" @click="load(false)" @keydown.enter.prevent="load(false)" @keydown.space.prevent="load(false)"><text>{{ t.promotion.more }}</text></PromotionAction>
    <NxSheet :open="stateSheetOpen" :title="t.promotion.allStates" @close="closeStateSheet">
      <view class="reward-state-options" role="group" :aria-label="t.promotion.allStates">
        <view v-for="option in stateOptions" :key="option.value??'all'" class="reward-state-option" role="button" tabindex="0" :aria-pressed="state===option.value" @click="selectState(option.value)" @keydown.enter.prevent="selectState(option.value)" @keydown.space.prevent="selectState(option.value)">
          <text>{{ option.label }}</text><NxIcon v-if="state===option.value" name="check" />
        </view>
      </view>
    </NxSheet>
  </view>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { useNow } from "@/composables/use-now";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { toast } from "@/store/ui";
import EmptyState from "@/components/empty-state.vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import PromotionAction from "@/components/promotion/promotion-action.vue";
import RewardRows from "@/components/promotion/reward-rows.vue";
import NxSheet from "@/components/ui/nx-sheet.vue";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { apiRuntimeConfig, promotionApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import type { Reward, RewardState } from "@/api/promotion-api";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { rewardStateKey } from "@/lib/promotion-display";
import { navTo } from "@/lib/route";

const props = withDefaults(defineProps<{ activityId?: string; orderNo?: string; embedded?: boolean }>(), { activityId: "", orderNo: "", embedded: false });
const t = useT(), app = useApp(), auth = useAuth();
const sessionReady = computed(() => binarySessionReady({
  remote: remoteApiEnabled,
  authenticated: auth.isAuthenticated,
  accountId: auth.accountId,
  appAccountKey: app.accountKey,
  sessionUserId: sessionVault.read()?.user.userId ?? null,
}));
const rewards = ref<Reward[]>([]), state = ref<RewardState | null>(null);
const loading = ref(true), error = ref(false), hasMore = ref(false);
const readDenial = ref<unknown>();
const retryAt = ref(0);
const now = useNow();
const coolingDown = computed(() => retryAt.value > now.value * 1000);
const retryNotBefore = () => Math.max(retryAt.value, promotionApi.rewardsRetryNotBefore(filters(null)));
useAutoRecovery({
  failed: () => error.value && !readDenial.value,
  denied: () => !!readDenial.value,
  retry: () => load(true),
  retryOnPullOrReconnect: () => load(true, true),
  retryNotBefore,
});
let cursor: string | null = null, generation = 0, visible = true;
let reading = false;
function filters(requestedCursor: string | null) {
  return { cursor: requestedCursor, limit: 20, activityId: props.activityId, orderNo: props.orderNo, state: state.value ?? undefined };
}
const states: RewardState[] = ["PENDING", "READY", "PROCESSING", "ISSUED", "RETRYABLE_FAILED", "OUTCOME_UNKNOWN", "CANCELLED", "REVERSAL_PENDING", "REVERSED", "MANUAL_REVIEW"];
const stateSheetOpen = ref(false);
const stateOptions = computed(() => [{ value: null as RewardState | null, label: t.value.promotion.allStates }, ...states.map(value => ({ value, label: t.value.promotion[rewardStateKey(value)] }))]);
let stateSheetScope: { account: string; epoch: number } | null = null;
function closeStateSheet() { stateSheetOpen.value = false; stateSheetScope = null; }

function clearRead() {
  closeStateSheet();
  generation++;
  rewards.value = [];
  cursor = null;
  hasMore.value = false;
  error.value = false;
  readDenial.value = undefined;
  loading.value = false;
  reading = false; retryAt.value = 0;
}
async function load(reset: boolean, allowDenied = false) {
  if (!visible || !sessionReady.value || reading) return;
  if (reset && readDenial.value && !allowDenied) return;
  const query = filters(reset ? null : cursor);
  const deadline = Math.max(retryAt.value, promotionApi.rewardsRetryNotBefore(query));
  if (Date.now() < deadline) {
    if (reset) {
      retryAt.value = deadline;
      error.value = true;
    } else toast.error(t.value.promotion.error);
    return;
  }
  const request = ++generation, account = app.accountKey, epoch = app.accountBindingEpoch;
  const current = () => visible && request === generation && account === app.accountKey
    && epoch === app.accountBindingEpoch && sessionReady.value;
  reading = true;
  loading.value = true;
  try {
    const page = await promotionApi.rewards(query);
    if (!current()) return;
    retryAt.value = 0; error.value = false; readDenial.value = undefined;
    rewards.value = reset ? page.items : [...rewards.value, ...page.items];
    cursor = page.nextCursor;
    hasMore.value = page.hasMore;
  } catch (cause) {
    if (current()) {
      retryAt.value = promotionApi.rewardsRetryNotBefore(query) || readRateLimitDeadline(cause);
      if (reset) {
        if (isReadAuthorizationDenial(cause)) readDenial.value = cause;
        if (readDenial.value || !isTransientReadFailure(cause)) rewards.value = [];
        error.value = true;
      } else toast.error(isReadAuthorizationDenial(cause) ? (geoPolicyUserMessage(cause, t.value.geoPolicyShort) || t.value.rewards.readDeniedShort) : t.value.promotion.error);
    }
  } finally {
    if (current()) { loading.value = false; reading = false; }
  }
}
function chooseState() {
  if (!visible || !sessionReady.value) return;
  stateSheetScope = { account: app.accountKey, epoch: app.accountBindingEpoch };
  stateSheetOpen.value = true;
}
function selectState(value: RewardState | null) {
  if (!stateSheetOpen.value || !visible || !sessionReady.value || !stateSheetScope
      || stateSheetScope.account !== app.accountKey || stateSheetScope.epoch !== app.accountBindingEpoch
      || (value !== null && !states.includes(value))) return;
  clearRead();
  state.value = value;
  void load(true);
}
watch(() => [app.accountKey, app.accountBindingEpoch, sessionReady.value, props.activityId, props.orderNo, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  clearRead();
  if (visible) void load(true);
}, { flush: "sync" });
onMounted(() => { void load(true); });
onShow(() => { if (!visible) { visible = true; void load(true); } });
function hide() { visible = false; generation++; reading = false; loading.value = false; closeStateSheet(); }
onHide(hide);
onBeforeUnmount(() => { visible = false; clearRead(); });
</script>

<style src="./promotion.css"></style>
<style scoped>
.promotion-retained { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.promotion-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.promotion-state-filter { align-self:flex-start; max-width:100%; }
.reward-state-options { display:flex; flex-direction:column; }
.reward-state-option { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:44px; padding:10px 0; box-sizing:border-box; border-bottom:1px solid var(--v5-border); color:var(--v5-ink-2); font:500 14px/20px var(--font-v5); cursor:pointer; }
.reward-state-option:last-child { border-bottom:0; }
.reward-state-option[aria-pressed="true"] { color:var(--v5-brand); }
.reward-state-option:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; }
</style>
