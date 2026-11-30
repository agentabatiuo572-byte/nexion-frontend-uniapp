<!--
  USDT 充值 · 选择网络 (04 §4.4 USDT 充值, boards 03, 04a–04d). Reads only the network policy (switches, minimum, fee,
  confirmations): no address is read or shown here, and a policy refresh never fetches an address for the user. Each open
  network is a whole-row entry (name; chain · fee; 「已获取地址」 when this device has fetched its address); a tap opens the
  confirm (TopupAddressGate) before the first address fetch. Networks that are off are not listed; with none open the page
  says so and offers the bank card or support. Loading is still placeholder rows; a failed first read says so inside the
  network card and recovers by itself (03 §3.5.2), while 「如何获取 USDT」 stays usable.
-->
<template>
  <AppChassis active="me">
    <view class="usdt-net-page">
      <SubPageHeader back="/pages/me/wallet-topup" :title="t.topupFlow.usdtTitle" />

      <view v-if="closed" class="usdt-net-closed">
        <NxResultHead tone="neutral" icon="ban" :title="t.topupChrome.railsClosedTitle" :description="t.topupFlow.closedDesc">
          <NxButton class="usdt-net-closed__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
        </NxResultHead>
      </view>

      <view v-else class="usdt-net-body">
        <text class="usdt-net-sec">{{ t.topupFlow.netTitle }}</text>
        <text class="usdt-net-lead">{{ t.topupFlow.netLead }}</text>

        <view v-if="policyState === 'loading'" class="usdt-net-card" role="status" :aria-label="t.bankWithdrawal.loading">
          <view v-for="i in 2" :key="i" class="usdt-net-row" aria-hidden="true">
            <view class="usdt-net-sk" style="width: 40px; height: 40px; border-radius: 12px" />
            <view class="usdt-net-row__main"><view class="usdt-net-sk" style="width: 64px; height: 14px" /><view class="usdt-net-sk" style="width: 132px; height: 12px; margin-top: 8px" /></view>
            <svg class="usdt-net-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>

        <view v-else-if="policyState === 'failed'" class="usdt-net-card">
          <view class="usdt-net-state" role="status">
            <view class="usdt-net-state__ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg></view>
            <text class="usdt-net-state__t">{{ t.topupFlow.netLoadFailed }}</text>
            <text class="usdt-net-state__d">{{ t.topupFlow.autoRetry }}</text>
          </view>
        </view>

        <view v-else class="usdt-net-card">
          <view v-for="policy in openPolicies" :key="policy.network" class="usdt-net-row usdt-net-row--entry" role="button" tabindex="0" aria-haspopup="dialog" @click="pick(policy.network)">
            <UsdtNetworkTile :network="policy.network" />
            <view class="usdt-net-row__main">
              <text class="usdt-net-row__t">{{ policy.network }}</text>
              <text class="usdt-net-row__s">{{ chainName(t, policy.network) }}{{ '\u00A0·\u00A0' }}{{ netFeeText(t, policy.feeUsdtExact) }}</text>
              <view v-if="obtained(policy.network)" class="usdt-net-row__tag"><NxTag :label="t.topupFlow.netObtained" /></view>
            </view>
            <svg class="usdt-net-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>

        <view class="usdt-net-card usdt-net-card--gap">
          <view class="usdt-net-row usdt-net-row--entry" role="link" tabindex="0" @click="goGuide">
            <NxIconTile tone="teal" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg></NxIconTile>
            <view class="usdt-net-row__main"><text class="usdt-net-row__t usdt-net-row__t--menu">{{ t.topupChrome.howToGetUsdt }}</text></view>
            <svg class="usdt-net-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
      </view>
    </view>

    <TopupAddressGate v-if="gatePolicy" :open="gateOpen" :network="gatePolicy.network" :min-deposit="gatePolicy.minDepositUsdtExact"
      :fee="gatePolicy.feeUsdtExact" :confirmations="gatePolicy.confirmations" v-model:checked="gateChecked" :busy="gateBusy" :unknown="gateUnknown"
      @submit="submitGate" @cancel="gateOpen = false" />

    <template #pageFixed>
      <!-- With no network open the page's way on sits in the thumb zone (04.0): the bank card, or support when that is off too. -->
      <view v-if="closed" class="usdt-net-bar nx-glass-bar">
        <NxButton class="usdt-net-bar__btn" variant="primary" :label="bankAvailable ? t.topupChrome.useBankInstead : t.help.contactSupport" @click="bankAvailable ? useBank() : goSupport()" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { onShow, onHide } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import UsdtNetworkTile from "@/components/me/usdt-network-tile.vue";
import TopupAddressGate from "@/components/me/topup-address-gate.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import type { CregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { chainName, netFeeText, usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { navTo } from "@/lib/route";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useT } from "@/i18n/use-t";

const t = useT();
const app = useApp();
const auth = useAuth();
const sessionReady = computed(() => {
  void app.accountBindingEpoch;
  return binarySessionReady({
    remote: fundsServerEnabled, authenticated: auth.isAuthenticated, accountId: auth.accountId,
    appAccountKey: app.accountKey, sessionUserId: sessionVault.read()?.user.userId ?? null,
  });
});

// ── Network policy (GET /api/deposits/policy, never the address) ──
type Policy = CregisNetworkPolicy & { network: UsdtDepositNetwork };
const policies = ref<Policy[]>([]);
const policyState = ref<"loading" | "failed" | "ready">("loading");
let generation = 0;
let reading = false;
let pageVisible = true;
async function loadPolicy(): Promise<void> {
  if (!sessionReady.value || !pageVisible || reading) return;
  const current = ++generation;
  const account = app.accountKey;
  reading = true;
  try {
    const rows = await cregisDepositApi.policy();
    if (current !== generation || account !== app.accountKey) return;
    policies.value = rows.filter((row): row is Policy => usdtDepositNetwork(row.network) !== null);
    policyState.value = "ready";
  } catch {
    // A refresh that fails keeps the rows it has (03 §3.4); only a first read shows the in-card note.
    if (current === generation && policyState.value !== "ready") policyState.value = "failed";
  } finally {
    if (current === generation) reading = false;
  }
}
useAutoRecovery({ failed: () => sessionReady.value && !reading && policyState.value === "failed", retry: loadPolicy, repeatMs: 30_000 });
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch], ([ready]) => {
  generation++;
  reading = false;
  policies.value = [];
  policyState.value = "loading";
  if (ready) void loadPolicy();
}, { immediate: true, flush: "sync" });
onShow(() => { pageVisible = true; void loadPolicy(); });
onHide(() => { pageVisible = false; });

const openPolicies = computed(() => policies.value.filter((policy) => policy.enabled));
const closed = computed(() => policyState.value === "ready" && openPolicies.value.length === 0);

// TODO(topup-logic): 「已获取地址」 comes from this device's per-account record (account-scoped-storage, account + network),
// written when the server returned an address. Placeholder: an exposed list nothing fills yet.
const obtainedNetworks = ref<UsdtDepositNetwork[]>([]);
function obtained(network: UsdtDepositNetwork): boolean {
  return obtainedNetworks.value.includes(network);
}
defineExpose({ obtainedNetworks });
// TODO(topup-logic): whether the bank channel is open (wallet-topup.vue bankHidden) decides 改用银行卡支付 or 联系客服.
const bankAvailable = true;

// ── Confirm before the first address fetch ──
const gateNetwork = ref<UsdtDepositNetwork | null>(null);
const gatePolicy = computed(() => openPolicies.value.find((policy) => policy.network === gateNetwork.value) ?? null);
const gateOpen = ref(false);
const gateChecked = ref(false);
// TODO(topup-logic): busy while the address request runs; unknown after a timeout or a lost reply (07b 重新获取).
const gateBusy = ref(false);
const gateUnknown = ref(false);
// Another account's choice never stays open.
watch(() => app.accountKey, () => { gateOpen.value = false; });
function pick(network: UsdtDepositNetwork) {
  // TODO(topup-logic): a network this device has already agreed to (account + network) opens its address page directly.
  gateNetwork.value = network;
  gateChecked.value = false;
  gateUnknown.value = false;
  gateOpen.value = true;
}
function submitGate() {
  const network = gatePolicy.value?.network;
  if (!network || !gateChecked.value) return;
  // TODO(topup-logic): send GET /api/deposits/address for this network from here (busy, timeout, result branches, local
  // records). Placeholder: the address page reads it, marked as agreed by the route.
  gateOpen.value = false;
  void navTo(`/pages/me/usdt-address?network=${network}&consented=1`);
}

function goGuide() { void navTo("/pages/me/usdt-guide"); }
function goSupport() { void navTo("/pages/support/messages"); }
// TODO(topup-logic): hand over to the bank channel with the purchase / order context the top-up home carries.
function useBank() { void navTo("/pages/me/wallet-topup?channel=bank"); }
</script>

<style scoped>
.usdt-net-page { color: var(--v5-ink); }
.usdt-net-body { padding: 0 var(--ui-space-page-x, 16px) 40px; }
.usdt-net-sec { display: block; margin-top: 4px; color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.usdt-net-lead { display: block; margin: 4px 0 12px; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.usdt-net-card { overflow: hidden; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.usdt-net-card--gap { margin-top: 12px; }
/* Whole-row entries (04 §4.4: a tap goes straight to the next step, so no radio): list row height 64, 56 below 375 (10.3). */
.usdt-net-row { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
.usdt-net-row + .usdt-net-row { border-top: 1px solid var(--v5-border); }
.usdt-net-row--entry { cursor: pointer; }
.usdt-net-row--entry:active { background: var(--v5-surface-2); }
.usdt-net-row--entry:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.usdt-net-row__main { flex: 1; min-width: 0; }
.usdt-net-row__t { display: block; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.usdt-net-row__t--menu { font-weight: 400; }
.usdt-net-row__s { display: block; margin-top: 2px; color: var(--v5-ink-3); font: 400 var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); overflow-wrap: break-word; }
.usdt-net-row__tag { display: flex; margin-top: 6px; }
.usdt-net-chev, .usdt-net-row > .nx-native-svg { flex: none; color: var(--v5-ink-4); }
/* Loading rows stay still (03 §3.5 读取中用同尺寸的静止占位行). */
.usdt-net-sk { border-radius: 8px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.usdt-net-state { display: flex; flex-direction: column; align-items: center; padding: 28px 20px 24px; text-align: center; }
.usdt-net-state__ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-warning-ink); background: color-mix(in srgb, var(--v5-warning) 16%, transparent); }
.usdt-net-state__t { margin-top: 12px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.usdt-net-state__d { margin-top: 4px; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.usdt-net-closed { padding: 150px 16px calc(var(--nx-tray-clearance) + 40px); }
.usdt-net-closed__link { margin-top: 8px; }
.usdt-net-bar { position: absolute; z-index: 36; display: flex; }
.usdt-net-bar__btn { display: flex; flex: 1 1 0; }
@media (max-width: 374px) { .usdt-net-row { min-height: 56px; } }
</style>
