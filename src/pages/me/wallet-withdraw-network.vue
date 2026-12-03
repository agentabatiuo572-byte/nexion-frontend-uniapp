<template>
  <AppChassis active="me">
    <SubPageHeader back="/pages/me/wallet-withdraw-method" :title="t.bankWithdrawal.chooseNetwork" />
    <!-- One route card per USDT network the server currently opens; tapping one opens the withdraw page with that network fixed. -->
    <view class="withdraw-networks">
      <!-- A re-read failed after the networks were confirmed: the cards stay usable with the retained line above them (03 §3.4,
           §3.5.2): warning icon and one line, no reload while the automatic recovery runs. -->
      <view v-if="retainedPolicy && cards.length" class="retained" role="status">
        <svg class="retained-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
        <text>{{ t.rewards.retainedData }}</text>
      </view>
      <view v-for="item in cards" :key="item.id" class="method" role="button" tabindex="0" :data-testid="`withdraw-network-${item.label}`" :aria-label="item.accessibleName" :aria-disabled="loading" @click="open(item.id)" @keydown.enter.prevent="open(item.id)" @keydown.space.prevent="open(item.id)">
        <view class="method-top">
          <view class="method-icon" aria-hidden="true"><view class="method-coin"><UsdtCoin /></view></view>
          <view class="method-copy"><text class="method-title">{{ fmt(t.bankWithdrawal.usdtNetwork, { network: item.label }) }}</text><text class="method-note">{{ fmt(t.bankWithdrawal.networkFee, { fee: formatFinanceAmount(item.fee) }) }}</text></view>
          <svg class="method-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </view>
        <view class="route" aria-hidden="true">
          <text class="route-from">{{ t.bankWithdrawal.routeFrom }}</text><view class="route-arrow" /><text class="route-tag">{{ item.label }}</text>
          <template v-if="item.to !== null"><view class="route-arrow" /><text :class="['route-to', { 'route-to--empty': !item.to }]">{{ item.to || t.bankWithdrawal.noAddress }}</text></template>
        </view>
      </view>
      <text v-if="!policy && loading && !readFailed" class="status" role="status">{{ t.bankWithdrawal.loading }}</text>
      <!-- Nothing confirmed and the read failed: the page has nothing to show, so one page-centre result with the only 重新加载
           (03 §3.4 整页没有可显示内容, §3.5.2), as the bank pages. A temporary failure greys the button until the shared
           cooldown ends and says why; a refusal says so with no cooldown note. -->
      <EmptyState v-else-if="readFailed && !cards.length" kind="recoverable-error" page role="status" title-id="withdraw-networks-result"
        :title="policyDenied ? t.rewards.readDeniedShort : t.empty.errorTitle" :cta-label="t.ui.reload" :cta-disabled="cooling"
        :cta-note="cooling && !policyDenied ? t.ui.refreshFailed : undefined" :cta-busy="loading" @cta="load">
        <NxButton v-if="policyDenied" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
      </EmptyState>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, ref, watch } from "vue";
import { onShow, onHide, onUnload } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { formatFinanceAmount } from "@/lib/finance-amount-display";
import { canSelectNewUsdtNetwork } from "@/lib/usdt-network-options";
import { useApp } from "@/store/app";
import { usePayoutAddress } from "@/store/payout-address";
import { fromWithdrawNetwork } from "@/store/payout-address-core";
import { navBack, navReplace, navTo } from "@/lib/route";
import { apiRuntimeConfig, remoteApiEnabled, withdrawalApi } from "@/api/runtime";
import { previousRouteIs } from "@/lib/topup-context";
import { canStartUsdtWithdrawal, usdtWithdrawalClosed, usdtWithdrawalReadIncomplete, type SupportedWithdrawalNetwork, type WithdrawalPolicy } from "@/api/withdrawal-api";

// Same order as the withdraw page; the server policy decides which of them are open.
const NETWORK_ORDER: SupportedWithdrawalNetwork[] = ["USDT-TRC20", "USDT-BEP20", "USDT-ERC20"];

const t = useT(), app = useApp(), payout = usePayoutAddress();
const policy = ref<WithdrawalPolicy | null>(null);
const loading = ref(false), readFailed = ref(false);
const policyDenied = ref(false);
const retainedPolicy = ref(false);
const cards = computed(() => {
  const current = policy.value;
  if (!current) return [];
  // The address is decoration: until the address book is read, the card shows no destination rather than "not set".
  const addressesKnown = payout.readStatusFor(app.accountKey) === "ready";
  return NETWORK_ORDER.filter(id => canSelectNewUsdtNetwork(id) && canStartUsdtWithdrawal(current, id)).map(id => {
    const label = id.slice(5), address = payout.currentFor(fromWithdrawNetwork(id))?.address ?? "";
    const fee = current.networkConfirmFeeUsd[label.toLowerCase() as keyof WithdrawalPolicy["networkConfirmFeeUsd"]];
    // A long code keeps its prefix and last 6 (03 §3.6.1); screen readers get the whole address.
    const to = !addressesKnown ? null : address.length > 13 ? `${address.slice(0, 6)}…${address.slice(-6)}` : address;
    return { id, label, fee, to, accessibleName: [
      fmt(t.value.bankWithdrawal.usdtNetwork, { network: label }),
      fmt(t.value.bankWithdrawal.networkFee, { fee: formatFinanceAmount(fee) }),
      ...(to === null ? [] : [address || t.value.bankWithdrawal.noAddress]),
    ].join(", ") };
  });
});
let revision = 0, visible = false;
const policyRetryNotBefore = () => withdrawalApi.policyRetryNotBefore?.() ?? 0;
// Display only: while the failed result shows, re-check the shared cooldown each second so 重新加载 comes back on time.
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | undefined;
watch(readFailed, (failed) => {
  clearInterval(clock);
  clock = failed ? setInterval(() => { now.value = Date.now(); }, 1000) : undefined;
});
const cooling = computed(() => { void now.value; void loading.value; return Date.now() < policyRetryNotBefore(); });
async function load() {
  if (!visible || !foregroundReadAllowed() || loading.value || (remoteApiEnabled && !protectedReadReady(app.accountKey))) return;
  if (Date.now() < policyRetryNotBefore()) {
    retainedPolicy.value = policy.value !== null;
    readFailed.value = true;
    return;
  }
  const currentRevision = ++revision, account = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const current = () => visible && currentRevision === revision && account === app.accountKey && epoch === app.accountBindingEpoch
    && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
  loading.value = true;
  try {
    const next = await withdrawalApi.policy(); if (!current()) return;
    policy.value = next;
    retainedPolicy.value = false;
    policyDenied.value = false;
    readFailed.value = usdtWithdrawalReadIncomplete(next);
    if (usdtWithdrawalClosed(next)) toMethods();
  } catch (cause) {
    if (current()) {
      if (isReadAuthorizationDenial(cause)) policyDenied.value = true;
      if (!isTransientReadFailure(cause)) policy.value = null;
      retainedPolicy.value = policy.value !== null;
      readFailed.value = true;
    }
  }
  finally { if (current()) loading.value = false; }
}
useAutoRecovery({ failed: () => readFailed.value && !policyDenied.value && !loading.value, retry: load, retryNotBefore: policyRetryNotBefore, repeatMs: 30_000 });
useAutoRecovery({ failed: () => remoteApiEnabled && payout.readStatusFor(app.accountKey) === "error" && !payout.remoteReadDenied, retry: () => payout.refreshRemote(), retryNotBefore: payout.retryNotBefore, repeatMs: 30_000 });
function reset() {
  revision++;
  policy.value = null;
  readFailed.value = policyDenied.value = retainedPolicy.value = loading.value = false;
  if (visible) void load();
}
watch(() => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => {
  if (visible && remoteApiEnabled) void payout.refreshRemote();
  reset();
});
let releaseDeniedRecheck = () => {};
onShow(() => {
  visible = true;
  if (remoteApiEnabled) void payout.refreshRemote(true);
  void load();
  releaseDeniedRecheck();
  releaseDeniedRecheck = registerPageRecovery({
    failed: () => policyDenied.value || payout.remoteReadDenied,
    pending: () => loading.value || payout.readStatusFor(app.accountKey) === "loading",
    retry: async () => {
      await Promise.all([policyDenied.value ? load() : undefined, payout.remoteReadDenied ? payout.refreshRemote(true) : undefined]);
      return !policyDenied.value && !payout.remoteReadDenied;
    },
    quiet: () => false,
  });
});
watch(foregroundReadAllowed, (allowed, previous) => {
  if (allowed && !previous && visible) {
    if (policyDenied.value) void load();
    if (payout.remoteReadDenied) void payout.refreshRemote(true);
  }
});
function hide() { visible = false; revision++; loading.value = false; releaseDeniedRecheck(); }
onHide(hide);
onUnload(() => { hide(); clearInterval(clock); });
function toMethods() {
  const methods = "/pages/me/wallet-withdraw-method";
  if (previousRouteIs("pages/me/wallet-withdraw-method")) navBack(methods);
  else void navReplace(methods);
}
function open(id: SupportedWithdrawalNetwork) {
  if (!loading.value && !policyDenied.value && cards.value.some(card => card.id === id)) {
    navTo(`/pages/me/wallet-withdraw?network=${id}`);
  }
}
</script>

<style scoped>
.withdraw-networks { padding: 0 var(--v5-space-4) var(--v5-space-8); color: var(--v5-ink); }
.method { position: relative; display: block; margin-bottom: var(--v5-space-3); padding: var(--v5-space-4); border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); cursor: pointer; }
.method-top { display: flex; align-items: center; gap: 14px; }
.method-icon { display: grid; place-items: center; flex: none; width: 48px; height: 48px; }
.method-coin { width: 40px; height: 40px; }
.method-copy { flex: 1; min-width: 0; }
.method-title { display: block; font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.method-note { display: block; color: var(--v5-ink-3); font: 400 13px/20px var(--font-v5); }
.method-chev { flex: none; color: var(--v5-ink-4); }
.route { display: flex; align-items: center; gap: var(--v5-space-2); margin-top: 14px; padding: var(--v5-space-3) 14px; border-radius: 14px; background: color-mix(in srgb, var(--v5-ink) 4%, transparent); box-shadow: inset 0 2px 8px rgba(0,0,0,.45), inset 0 0 0 1px var(--v5-border); }
[data-theme="light"] .route { box-shadow: inset 0 1px 4px rgba(20,16,8,.10), inset 0 0 0 1px var(--v5-border); }
/* Long-language labels wrap inside the route instead of pushing the destination off the card. */
.route-from { flex: 0 1 auto; min-width: 0; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); overflow-wrap: break-word; }
.route-arrow { flex: 1; min-width: 12px; height: 1px; background: repeating-linear-gradient(90deg, var(--v5-ink-4) 0 4px, transparent 4px 8px); }
.route-tag { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: var(--v5-radius-full); background: var(--v5-brand-soft); color: var(--v5-brand); font: 500 12px/16px var(--font-v5); white-space: nowrap; }
.route-to { color: var(--v5-ink); font: 500 13px/18px var(--font-metric); white-space: nowrap; }
.route-to--empty { flex: 0 1 auto; min-width: 0; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); text-align: right; white-space: normal; overflow-wrap: break-word; }
/* Retained line (03 §3.4; design rules: incomplete-read notices in the warning colour with an icon): 辅助说明 role. */
.retained { display: flex; align-items: flex-start; gap: var(--v5-space-2); margin: 0 var(--v5-space-1) var(--v5-space-3); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.retained-icon { flex: none; margin-top: 2px; }
.status { display: block; margin: var(--v5-space-1) var(--v5-space-1) 0; color: var(--v5-ink-3); font: 400 12px/18px var(--font-v5); }
.method[aria-disabled="true"] { opacity: .5; cursor: default; }
.method[aria-disabled="true"]:active { transform: none; }
.method:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
</style>
