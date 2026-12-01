<!--
  USDT 充值 · 选择网络 (04 §4.4 USDT 充值, boards 03, 04a–04d). Reads only the network policy (switches, minimum, fee,
  confirmations): no address is read or shown here, and a policy refresh never fetches an address for the user. Each open
  network is a whole-row entry (name; chain · fee; 「已获取地址」 when this device has fetched its address); a tap opens the
  confirm (TopupAddressGate) before the first address fetch. Networks that are off are not listed; with none open the page
  says so and offers the bank card or support. A network this device has agreed to (account + network) opens its address
  page directly; any other opens the confirm, whose 「获取充值地址」 sends the only address request this page makes. Loading is still placeholder rows; a failed first read says so inside the
  network card and recovers by itself (03 §3.5.2), while 「如何获取 USDT」 stays usable.
-->
<template>
  <AppChassis active="me">
    <view class="usdt-net-page">
      <SubPageHeader :back="withTopupContext('/pages/me/wallet-topup', context)" :title="t.topupFlow.usdtTitle" />
      <!-- The home's purchase / order banner, from the context this page carries. -->
      <TopupOrderBanner :state="topupReturn" />

      <view v-if="closed" class="usdt-net-closed">
        <NxResultHead tone="neutral" icon="ban" :title="t.topupChrome.railsClosedTitle" :description="bankAvailable ? t.topupFlow.closedDesc : t.topupFlow.closedDescNoBank">
          <!-- With the bank card off too the bar is the one 联系客服 exit (review R13); 返回继续支付 holding the bar keeps it here. -->
          <NxButton v-if="bankAvailable || orderFunded || trialFunded || purchaseFunded" class="usdt-net-closed__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
        </NxResultHead>
      </view>

      <view v-else class="usdt-net-body" :class="{ 'usdt-net-body--bar': orderFunded || trialFunded || purchaseFunded }">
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

    <TopupAddressGate v-if="gatePolicy" :open="gateOpen" :network="gatePolicy.network" :min-deposit="gateFactsFailed ? null : gatePolicy.minDepositUsdtExact"
      :fee="gateFactsFailed ? null : gatePolicy.feeUsdtExact" :confirmations="gateFactsFailed ? null : gatePolicy.confirmations" :facts-ready="!gateFactsFailed"
      v-model:checked="gateChecked" :busy="gateBusy" :unknown="gateUnknown" @submit="submitGate" @cancel="closeGate" />

    <template #pageFixed>
      <!-- Balance covers the order or the trial purchase: the home's 「返回继续支付」, as on the address page (04.0 悬浮按钮). -->
      <view v-if="orderFunded || trialFunded || purchaseFunded" class="usdt-net-bar nx-glass-bar">
        <NxButton class="usdt-net-bar__btn" variant="primary" :label="payCopy.backToPay" :busy="returningToTrial" @click="backToOrder" />
      </view>
      <!-- With no network open the page's way on sits in the thumb zone (04.0): the bank card, or support when that is off too. -->
      <view v-else-if="closed" class="usdt-net-bar nx-glass-bar">
        <NxButton class="usdt-net-bar__btn" variant="primary" :label="bankAvailable ? t.topupChrome.useBankInstead : t.help.contactSupport" @click="bankAvailable ? useBank() : goSupport()" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { onShow, onHide, onLoad } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import UsdtNetworkTile from "@/components/me/usdt-network-tile.vue";
import TopupAddressGate from "@/components/me/topup-address-gate.vue";
import TopupOrderBanner from "@/components/me/topup-order-banner.vue";
import { useTopupReturn } from "@/composables/use-topup-return";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import { useLocaleStore } from "@/store/locale";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import type { CregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { chainName, netFeeText, usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { navTo } from "@/lib/route";
import { depositFactsKey, handOffAddressReply, readAddressConsent, requestDepositAddress, type AddressConsentRow } from "@/lib/usdt-address-access";
import { openTopupBank, topupContextQuery, withTopupContext } from "@/lib/topup-context";
import { useBankChannelHidden } from "@/composables/use-bank-channel";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useT } from "@/i18n/use-t";

const t = useT();
const app = useApp();
// The home's purchase / order / trial context, handed on to the address page, the guide and the bank channel.
const context = ref("");
const topupReturn = useTopupReturn();
const { orderFunded, trialFunded, purchaseFunded, returningToTrial, backToOrder } = topupReturn;
const locale = useLocaleStore();
const payCopy = computed(() => purchasePaymentCopy(locale.code));
// The payment sheet's 去充值 fixes a network (B157): its confirm opens once, when the policy first reads it as open.
let entryNetwork: UsdtDepositNetwork | null = null;
// The account and binding the sheet's network was chosen for: another account's policy read never opens that confirm.
let entryScope = "";
onLoad((query) => {
  entryNetwork = usdtDepositNetwork(query?.network);
  entryScope = `${app.accountKey}|${app.accountBindingEpoch}`;
  context.value = topupContextQuery(query);
  const params = new URLSearchParams(context.value);
  topupReturn.load((key) => params.get(key));
});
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
// Reactive, so the recovery getter below sees the read end after a failure and schedules its retry (review F01).
const reading = shallowRef(false);
const policyReadFailed = ref(false);
let pageVisible = true;
async function loadPolicy(): Promise<void> {
  if (!sessionReady.value || !pageVisible || reading.value) return;
  if (Date.now() < cregisDepositApi.policyRetryNotBefore()) {
    policyReadFailed.value = true;
    if (policyState.value !== "ready") policyState.value = "failed";
    return;
  }
  const current = ++generation;
  const account = app.accountKey;
  reading.value = true;
  try {
    const rows = await cregisDepositApi.policy();
    if (current !== generation || account !== app.accountKey) return;
    policies.value = rows.filter((row): row is Policy => usdtDepositNetwork(row.network) !== null);
    policyState.value = "ready";
    policyReadFailed.value = false;
  } catch {
    // A refresh that fails keeps the rows it has (03 §3.4); only a first read shows the in-card note.
    if (current === generation && account === app.accountKey) {
      policyReadFailed.value = true;
      if (policyState.value !== "ready") policyState.value = "failed";
    }
  } finally {
    if (current === generation) reading.value = false;
  }
}
useAutoRecovery({
  active: () => !gateOpen.value,
  failed: () => sessionReady.value && !reading.value && policyReadFailed.value,
  retry: loadPolicy, retryNotBefore: cregisDepositApi.policyRetryNotBefore, repeatMs: 30_000,
});
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch], ([ready]) => {
  generation++;
  reading.value = false;
  policies.value = [];
  policyReadFailed.value = false;
  policyState.value = "loading";
  if (ready) void loadPolicy();
}, { immediate: true, flush: "sync" });
onShow(() => { pageVisible = true; void loadPolicy(); });
onHide(() => { pageVisible = false; });

const openPolicies = computed(() => policies.value.filter((policy) => policy.enabled));
const closed = computed(() => policyState.value === "ready" && openPolicies.value.length === 0);

// This device's record for the account (04 §4.4 本机记录): 「已获取地址」 once the server answered an address; any agreed
// network (address or 准备中) opens its address page without the confirm.
const consent = ref<AddressConsentRow>({});
function readConsent() { consent.value = sessionReady.value ? readAddressConsent(app.accountKey) : {}; }
watch([sessionReady, () => app.accountKey], readConsent, { immediate: true });
onShow(readConsent);
function obtained(network: UsdtDepositNetwork): boolean {
  return consent.value[network] === "obtained";
}
const { bankHidden } = useBankChannelHidden("pages/me/usdt-topup");
const bankAvailable = computed(() => !bankHidden.value);

// ── Confirm before the first address fetch ──
const gateNetwork = ref<UsdtDepositNetwork | null>(null);
const gatePolicy = computed(() => openPolicies.value.find((policy) => policy.network === gateNetwork.value) ?? null);
const gateOpen = ref(false);
const gateChecked = ref(false);
// Busy while the address request runs (the checkbox and 取消 lock, mask and back stay shut); unknown after a timeout or a
// lost reply (07b: 「暂时无法确认地址」, 重新获取 resends to the same network).
const gateBusy = ref(false);
const gateUnknown = ref(false);
let gateRun = 0;
// The facts the user ticked against (最低充值、手续费、确认数). Before the request the network's current policy is read
// again: changed facts replace the shown ones and the box must be ticked again; unread facts keep the primary disabled
// while the read recovers by itself (review R02).
let gateFacts: string | null = null;
const gateFactsFailed = ref(false);
const policyFacts = (policy: Policy | null) => policy ? depositFactsKey(policy.minDepositUsdtExact, policy.feeUsdtExact, policy.confirmations) : null;
function closeGate() {
  gateRun++;
  gateOpen.value = false;
  gateBusy.value = false;
  gateFactsFailed.value = false;
}
async function recheckGateFacts(): Promise<"same" | "changed" | "failed"> {
  if (Date.now() < cregisDepositApi.policyRetryNotBefore()) {
    gateFactsFailed.value = true;
    return "failed";
  }
  const account = app.accountKey;
  const run = gateRun;
  let rows: CregisNetworkPolicy[];
  try {
    rows = await cregisDepositApi.policy();
  } catch {
    if (run === gateRun && account === app.accountKey) gateFactsFailed.value = true;
    return "failed";
  }
  if (run !== gateRun || account !== app.accountKey) return "failed";
  policies.value = rows.filter((row): row is Policy => usdtDepositNetwork(row.network) !== null);
  policyState.value = "ready";
  gateFactsFailed.value = false;
  const next = policyFacts(gatePolicy.value);
  if (next === gateFacts) return "same";
  // A network the policy no longer opens closes the confirm (watch below); other changes ask for a new tick.
  gateFacts = next;
  gateChecked.value = false;
  return "changed";
}
useAutoRecovery({ failed: () => gateOpen.value && !gateBusy.value && gateFactsFailed.value, retry: recheckGateFacts, retryNotBefore: cregisDepositApi.policyRetryNotBefore, repeatMs: 30_000 });
// Another account's choice never stays open, and a network the policy no longer lists takes its confirm with it: the
// user picks again, and no address is fetched for another network in its place.
watch(() => app.accountKey, closeGate);
watch(gatePolicy, (policy) => { if (!policy && gateOpen.value) closeGate(); });
function addressHref(network: UsdtDepositNetwork) {
  return withTopupContext("/pages/me/usdt-address", context.value, `network=${network}`);
}
function pick(network: UsdtDepositNetwork) {
  readConsent();
  if (consent.value[network]) {
    void navTo(addressHref(network));
    return;
  }
  gateNetwork.value = network;
  gateChecked.value = false;
  gateUnknown.value = false;
  gateFactsFailed.value = false;
  gateFacts = policyFacts(gatePolicy.value);
  gateOpen.value = true;
}
// Only the confirm opens here: an agreed network was sent to its address page by the sheet, and this page never forwards
// on its own, so a back or a reload always lands on the list. A closed network or a failed read leaves the list as it is.
watch(policyState, (state) => {
  if (state !== "ready" || !entryNetwork) return;
  const network = entryNetwork;
  entryNetwork = null;
  if (entryScope !== `${app.accountKey}|${app.accountBindingEpoch}`) return;
  readConsent();
  if (openPolicies.value.some((policy) => policy.network === network) && !consent.value[network]) pick(network);
});
// The first address request for this account and network, sent only from here and only for the network shown.
async function submitGate() {
  const network = gatePolicy.value?.network;
  if (!network || !gateChecked.value || gateBusy.value || gateFactsFailed.value) return;
  const run = ++gateRun;
  const account = app.accountKey;
  gateBusy.value = true;
  gateUnknown.value = false;
  const facts = await recheckGateFacts();
  if (run !== gateRun) return;
  if (facts !== "same") {
    gateBusy.value = false;
    return;
  }
  const reply = await requestDepositAddress(account, network);
  if (run !== gateRun) return;
  gateBusy.value = false;
  if (reply.kind === "unknown") {
    gateUnknown.value = true;
    return;
  }
  readConsent();
  gateOpen.value = false;
  // Address, 准备中, paused and needs-review all continue on the address page, which shows this reply without asking again.
  handOffAddressReply(account, network, reply);
  void navTo(addressHref(network));
}

function goGuide() { void navTo(withTopupContext("/pages/me/usdt-guide", context.value)); }
function goSupport() { void navTo("/pages/support/messages"); }
function useBank() { openTopupBank(context.value); }
</script>

<style scoped>
.usdt-net-page { color: var(--v5-ink); }
.usdt-net-body { padding: 0 var(--ui-space-page-x, 16px) 40px; }
/* Content clears the floating 「返回继续支付」 (04.0: 48 + 22 + 16). */
.usdt-net-body--bar { padding-bottom: calc(48px + var(--nx-tray-bottom, 22px) + 16px); }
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
/* The link's 44px target sits 8px under the line (board 04b): 8 plus the 13px above its 18px label. */
.usdt-net-closed__link { margin-top: 21px; }
.usdt-net-bar { position: absolute; z-index: 36; display: flex; }
.usdt-net-bar__btn { display: flex; flex: 1 1 0; }
@media (max-width: 374px) { .usdt-net-row { min-height: 56px; } }
</style>
