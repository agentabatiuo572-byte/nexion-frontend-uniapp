<template>
  <AppChassis active="me"><view class="promotion promotion-main promotion-reward-detail">
    <view v-if="loading && !error && !reward" class="promotion-flat" role="status"><text>{{ p.loading }}</text></view>
    <EmptyState v-if="error && !reward" kind="recoverable-error" page title-id="promotion-reward-result" :title="rewardDenial ? (geoPolicyUserMessage(rewardDenial, t.geoPolicyShort) || t.rewards.readDeniedShort) : p.error" :cta-label="id ? t.ui.reload : undefined" :cta-busy="loading" :cta-disabled="coolingDown && !loading" :cta-note="coolingDown && !loading && !rewardDenial ? t.ui.refreshFailed : undefined" @cta="load(true)">
      <NxButton v-if="rewardDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
    </EmptyState>
    <view v-if="error && !reward && !loading" class="promotion-link" role="button" tabindex="0" @click="navTo('/pages/me/rewards-list?cat=promotion')" @keydown.enter.prevent="navTo('/pages/me/rewards-list?cat=promotion')" @keydown.space.prevent="navTo('/pages/me/rewards-list?cat=promotion')"><text>{{ p.back }}</text></view>
    <template v-if="reward">
      <view class="promotion-flat"><text class="promotion-title">{{ localized(reward.disclosure.title,locale.code) }}</text><!-- A refresh failed after this reward was confirmed: its amount stays with one warning line, no button (03 §3.4, R2/R3). --><view v-if="error" class="promotion-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view><RewardRows :rewards="[reward]" :link-details="false" /><text class="promotion-copy">{{ displayDeadline(reward.updatedAt,locale.code) }}</text><view v-if="['RETRYABLE_FAILED','MANUAL_REVIEW'].includes(reward.state)" class="promotion-link" role="button" tabindex="0" @click="navTo('/pages/me/support')"><text>{{ t.help.contactSupport }}</text></view></view>
      <view class="promotion-rule-section"><text class="promotion-title">{{ p.rights }}</text><DisclosureDetails :disclosure="reward.disclosure" /></view>
      <view class="promotion-flat"><text class="promotion-title">{{ p.sourceOrder }}</text><text class="promotion-copy">{{ reward.orderNo }}</text><view v-if="reward.beneficiaryRole==='BUYER'" class="nx-card-link promotion-link--end" role="button" tabindex="0" @click="navTo('/pages/store/order-detail?id='+encodeURIComponent(reward.orderNo))" @keydown.enter.prevent="!$event.repeat && navTo('/pages/store/order-detail?id='+encodeURIComponent(reward.orderNo))" @keydown.space.prevent="!$event.repeat && navTo('/pages/store/order-detail?id='+encodeURIComponent(reward.orderNo))"><text>{{ p.viewOrder }}</text><svg class="nx-card-link__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></view></view>
      <view class="promotion-rule-section"><text class="promotion-title">{{ p.receipt }}</text><template v-if="reward.assetReceipt"><text v-for="instance in reward.assetReceipt.instanceNos" :key="instance" class="promotion-copy">{{ instance }}</text><text v-if="reward.assetReceipt.ledgerBizNo" class="promotion-copy">{{ reward.assetReceipt.ledgerBizNo }}</text><text v-if="reward.assetReceipt.issuedAt" class="promotion-copy">{{ displayDeadline(reward.assetReceipt.issuedAt,locale.code) }}</text><view v-if="!['REVERSED','CANCELLED'].includes(reward.state)" v-for="(deviceId,index) in reward.assetReceipt.deviceIds" :key="deviceId" class="promotion-link" role="button" tabindex="0" @click="navTo('/pages/earn/device-detail?id='+deviceId)"><text>{{ p.viewDevice }}</text> <text>{{ index+1 }}</text></view><view v-if="reward.assetReceipt.ledgerBizNo" class="promotion-link" role="button" tabindex="0" @click="navTo('/pages/me/wallet-bills?ledgerBizNo='+encodeURIComponent(reward.assetReceipt.ledgerBizNo))"><text>{{ p.viewBills }}</text></view></template><text v-else class="promotion-copy">{{ reward.state === 'CANCELLED' ? p.cancelledRewardNote : reward.state === 'REVERSED' ? p.reversed : reward.state === 'REVERSAL_PENDING' ? p.revokingRewardNote : p.assetPending }}</text></view>
      <view v-if="progress" class="promotion-flat"><text class="promotion-title">{{ p.inviteTitle }}</text><view class="promotion-summary"><text>{{ p.friendPaid }}</text><text>{{ progress.qualifyingOrders }}</text></view><text class="promotion-copy">{{ p.privacy }}</text><view class="promotion-link" role="button" tabindex="0" @click="navTo('/team')"><text>{{ p.existingInvite }}</text></view></view>
    </template>
  </view></AppChassis>
</template>
<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from "vue";
import { onLoad, onShow, onHide } from "@dcloudio/uni-app";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useNow } from "@/composables/use-now";
import { useSetPageHeader } from "@/composables/use-page-header";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import NxButton from "@/components/ui/nx-button.vue";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { navTo, takeNavigationQuery } from "@/lib/route";
import { localized, displayDeadline } from "@/lib/promotion-display";
import { apiRuntimeConfig, promotionApi } from "@/api/runtime";
import type { Reward } from "@/api/promotion-api";
import type { ReferralProgress } from "@/api/promotion-contracts";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { useLocaleStore } from "@/store/locale";
import EmptyState from "@/components/empty-state.vue";
import AppChassis from "@/components/app-chassis.vue";
import RewardRows from "@/components/promotion/reward-rows.vue";
import DisclosureDetails from "@/components/promotion/disclosure-details.vue";

const t = useT(), p = computed(() => t.value.promotion), app = useApp(), locale = useLocaleStore();
useSetPageHeader(() => ({ title: p.value["reward-detail"], backHref: "/pages/me/rewards-list?cat=promotion" }));
const reward = ref<Reward | null>(null), progress = ref<ReferralProgress | null>(null);
const loading = ref(false), error = ref(false), progressFailed = ref(false);
const rewardDenial = ref<unknown>(), progressDenial = ref<unknown>();
const retryAt = ref(0);
const now = useNow();
const coolingDown = computed(() => retryAt.value > now.value * 1000);
let progressRetryAt = 0, progressReading = false;
let id = "", generation = 0, visible = true;
const owner = () => JSON.stringify([app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl, locale.code]);
const currentRead = () => {
  const request = generation, scope = owner();
  return () => visible && request === generation && scope === owner();
};

async function loadProgress(allowDenied = false) {
  const activity = reward.value?.beneficiaryRole === "DIRECT_INVITER" ? reward.value.activityId : null;
  if (!activity || !visible || progressReading || (progressDenial.value && !allowDenied) || Date.now() < progressRetryAt) return;
  const current = currentRead();
  progressReading = true;
  try {
    const value = await promotionApi.referral(activity);
    if (!current() || reward.value?.activityId !== activity) return;
    progress.value = value; progressFailed.value = false; progressDenial.value = undefined; progressRetryAt = 0;
  } catch (cause) {
    if (!current()) return;
    if (isReadAuthorizationDenial(cause)) progressDenial.value = cause;
    if (progressDenial.value || !isTransientReadFailure(cause)) progress.value = null;
    progressFailed.value = true; progressRetryAt = readRateLimitDeadline(cause);
  } finally { if (current()) progressReading = false; }
}
async function load(allowDenied = false) {
  if (!id) { error.value = true; return; }
  if (!visible || !protectedReadReady(app.accountKey) || loading.value || (rewardDenial.value && !allowDenied) || Date.now() < retryAt.value) return;
  const current = currentRead();
  loading.value = true;
  try {
    const item = await promotionApi.reward(id);
    if (!current()) return;
    if (reward.value?.activityId !== item.activityId || item.beneficiaryRole !== "DIRECT_INVITER") progress.value = null;
    reward.value = item; error.value = false; rewardDenial.value = undefined; retryAt.value = 0;
    void loadProgress(allowDenied);
  } catch (cause) {
    if (!current()) return;
    if (isReadAuthorizationDenial(cause)) rewardDenial.value = cause;
    if (rewardDenial.value || !isTransientReadFailure(cause)) { reward.value = null; progress.value = null; }
    error.value = true; retryAt.value = readRateLimitDeadline(cause);
  } finally { if (current()) loading.value = false; }
}
onLoad(options => {
  const query = new URLSearchParams(takeNavigationQuery("/pages/events/promotion-reward-detail"));
  id = String(options?.obligationId ?? query.get("obligationId") ?? "").trim();
  void load();
});
watch(owner, () => {
  generation++;
  reward.value = null; progress.value = null; loading.value = error.value = progressFailed.value = false;
  rewardDenial.value = progressDenial.value = undefined;
  retryAt.value = progressRetryAt = 0; progressReading = false;
  void load();
}, { flush: "sync" });
let releaseActiveRefresh = () => {};
onShow(() => {
  visible = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(() => error.value ? undefined : load(true), "pages/events/promotion-reward-detail");
  void load();
});
function hide() {
  visible = false; releaseActiveRefresh(); generation++; loading.value = false; progressReading = false;
}
onHide(hide);
onBeforeUnmount(hide);
useAutoRecovery({
  failed: () => error.value && !!id && !rewardDenial.value,
  denied: () => !!id && !!rewardDenial.value,
  retry: () => load(),
  retryOnPullOrReconnect: () => load(true),
  retryNotBefore: () => retryAt.value,
});
useAutoRecovery({
  failed: () => progressFailed.value && !progressDenial.value,
  denied: () => !!progressDenial.value,
  retry: () => loadProgress(),
  retryOnPullOrReconnect: () => loadProgress(true),
  retryNotBefore: () => progressRetryAt,
});
</script>
<style src="../../components/promotion/promotion.css"></style>
<style scoped>
.promotion-retained { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.promotion-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.promotion-read-retry-label { font: 600 13px/20px var(--font-v5); }
</style>
