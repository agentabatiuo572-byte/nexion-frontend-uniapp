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
      <SubPageHeader :back="withTopupContext('/pages/me/wallet-topup', context)" :title="t.topupFlow.usdtTitle" plain />
      <!-- The home's purchase / order banner, from the context this page carries. -->
      <TopupOrderBanner :state="topupReturn" />

      <view v-if="closed" class="usdt-net-closed">
        <NxResultHead tone="neutral" icon="ban" :title="t.topupChrome.railsClosedTitle" :description="bankAvailable ? t.topupFlow.closedDesc : t.topupFlow.closedDescNoBank">
          <!-- With the bank card off too the bar is the one 联系客服 exit (review R13); 返回继续支付 holding the bar keeps it here. -->
          <NxButton v-if="bankAvailable || orderFunded || trialFunded || purchaseFunded" class="usdt-net-closed__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
        </NxResultHead>
      </view>

      <view v-else class="usdt-net-body" :class="{ 'usdt-net-body--bar': orderFunded || trialFunded || purchaseFunded }">
        <text class="usdt-net-sec" role="heading" aria-level="2">{{ t.topupFlow.netTitle }}</text>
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
            <!-- A refused policy read (R4) is a result with its next step, not a load that retries by itself. -->
            <text class="usdt-net-state__t">{{ policyDenied ? policyDeniedText : t.topupFlow.netLoadFailed }}</text>
            <text v-if="!policyDenied" class="usdt-net-state__d">{{ t.topupFlow.autoRetry }}</text>
            <NxButton v-else class="usdt-net-closed__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
          </view>
        </view>

        <view v-else class="usdt-net-card">
          <!-- A network whose address read was refused (F06, R4) stays in the list but cannot be entered: tile 50%, name ink-3, the
               refusal in the description's place (03 §3.5, reason before other description), no chevron; its way on is the
               sibling 联系客服 link under it, outside the row. -->
          <template v-for="policy in openPolicies" :key="policy.network">
          <view class="usdt-net-row usdt-net-row--entry" :class="{ 'usdt-net-row--blocked': addressRequestBlocked(policy.network) }" role="button" :tabindex="addressRequestBlocked(policy.network) ? -1 : 0" aria-haspopup="dialog" :aria-disabled="addressRequestBlocked(policy.network)" :aria-describedby="addressRequestBlocked(policy.network) ? `usdt-net-denied-${policy.network}` : undefined" @click="pick(policy.network)">
            <UsdtNetworkTile class="usdt-net-row__tile" :network="policy.network" />
            <view class="usdt-net-row__main">
              <text class="usdt-net-row__t">{{ policy.network }}</text>
              <text v-if="addressRequestBlocked(policy.network)" :id="`usdt-net-denied-${policy.network}`" class="usdt-net-row__s">{{ addressDeniedText(policy.network) }}</text>
              <text v-else class="usdt-net-row__s">{{ chainName(t, policy.network) }}{{ '\u00A0·\u00A0' }}{{ netFeeText(t, policy.feeUsdtExact) }}</text>
              <view v-if="obtained(policy.network)" class="usdt-net-row__tag"><NxTag :label="t.topupFlow.netObtained" /></view>
            </view>
            <svg v-if="!addressRequestBlocked(policy.network)" class="usdt-net-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view v-if="addressRequestBlocked(policy.network)" class="usdt-net-row-exit"><NxButton variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" /></view>
          </template>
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
import { computed, ref, shallowReactive, watch } from "vue";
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
import { apiRuntimeConfig, fundsServerEnabled, sessionVault } from "@/api/runtime";
import { isOpenCregisNetworkPolicy, type OpenCregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { chainName, netFeeText, usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { navBack, navReplace, navTo } from "@/lib/route";
import { geoPolicyErrorKind, geoPolicyUserMessage } from "@/api/geo-policy-error";
import { depositAddressRetryNotBefore, depositFactsKey, handOffAddressReply, readDepositPolicy, useDepositPolicyRecovery, readAddressConsent, requestDepositAddress, depositNetworkState, usdtDepositClosed, type AddressConsentRow } from "@/lib/usdt-address-access";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { openTopupBank, previousRouteIs, topupContextQuery, withTopupContext } from "@/lib/topup-context";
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
const entryNetwork = ref<UsdtDepositNetwork | null>(null);
// The account and binding the sheet's network was chosen for: another account's policy read never opens that confirm.
let entryScope = "";
onLoad((query) => {
  entryScope = addressScope();
  context.value = topupContextQuery(query);
  const params = new URLSearchParams(context.value);
  topupReturn.load((key) => params.get(key));
  entryNetwork.value = usdtDepositNetwork(query?.network);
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
type Policy = OpenCregisNetworkPolicy & { network: UsdtDepositNetwork };
const pageVisible = ref(true);
const policyActive = () => sessionReady.value && pageVisible.value;
const addressScope = () => JSON.stringify([app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]);
const depositPolicy = useDepositPolicyRecovery(policyActive);
const policyState = computed(() => depositPolicy.value.access.status === "pending" ? "loading"
  : openPolicies.value.length || closed.value ? "ready" : "failed");
// A refused read names its region rule when it has one; otherwise the plain result, since 联系客服 sits right under it.
const policyDenied = computed(() => depositPolicy.value.access.status === "denied");
const policyDeniedText = computed(() => {
  const access = depositPolicy.value.access;
  if (access.status !== "denied") return "";
  return geoPolicyErrorKind(access.cause) === "unavailable" ? t.value.topupChrome.regionUnavailable
    : geoPolicyUserMessage(access.cause, t.value.geoPolicy) || t.value.topupFlow.netLoadFailed;
});
const openPolicies = computed(() => depositPolicy.value.rows
  .filter((row): row is Policy => isOpenCregisNetworkPolicy(row) && usdtDepositNetwork(row.network) !== null));
watch(policyActive, active => { if (active) void readDepositPolicy(); }, { immediate: true });
onShow(() => { pageVisible.value = true; void reloadPolicyAndAddresses(); });
onHide(() => { pageVisible.value = false; });
const closed = computed(() => usdtDepositClosed(depositPolicy.value));

// This device's record for the account (04 §4.4 本机记录): 「已获取地址」 once the server answered an address; any agreed
// network (address or 准备中) opens its address page without the confirm.
const consent = ref<AddressConsentRow>({});
function readConsent() { consent.value = sessionReady.value ? readAddressConsent(app.accountKey) : {}; }
watch([sessionReady, () => app.accountKey], readConsent, { immediate: true });
onShow(readConsent);
function obtained(network: UsdtDepositNetwork): boolean {
  return consent.value[network] === "obtained";
}
const { bankNewAvailable: bankAvailable } = useBankChannelHidden("pages/me/usdt-topup");

// ── Confirm before the first address fetch ──
const gateNetwork = ref<UsdtDepositNetwork | null>(null);
const currentGatePolicy = computed(() => openPolicies.value.find(policy => policy.network === gateNetwork.value) ?? null);
const gatePolicy = ref<Policy | null>(null);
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
type AddressDenial = { cause: unknown; facts: string; needsConsent?: boolean };
const addressDenials = shallowReactive(new Map<UsdtDepositNetwork, AddressDenial>());
const addressRecovery = new Map<UsdtDepositNetwork, Promise<void>>();
function addressDeniedText(network: UsdtDepositNetwork) {
  const cause = addressDenials.get(network)?.cause;
  return geoPolicyErrorKind(cause) === "unavailable" ? t.value.topupChrome.regionUnavailable
    : geoPolicyUserMessage(cause, t.value.geoPolicy) || t.value.rewards.readDenied;
}
function addressRequestBlocked(network: UsdtDepositNetwork) {
  const denial = addressDenials.get(network);
  return !!denial && !denial.needsConsent;
}
function closeGate() {
  gateRun++;
  gateOpen.value = false;
  gateBusy.value = false;
  gateChecked.value = false;
  gateUnknown.value = false;
  gateFactsFailed.value = false;
}
async function recheckGateFacts(confirmedFacts: string): Promise<"same" | "changed" | "failed"> {
  const run = gateRun;
  const account = app.accountKey;
  const ready = await readDepositPolicy();
  if (run !== gateRun || account !== app.accountKey || !policyActive()) return "failed";
  if (!ready || !currentGatePolicy.value) {
    gateFactsFailed.value = true;
    return "failed";
  }
  gateFactsFailed.value = false;
  const next = policyFacts(currentGatePolicy.value);
  if (next === confirmedFacts) return "same";
  // A network the policy no longer opens closes the confirm (watch below); other changes ask for a new tick.
  gateFacts = next;
  gateChecked.value = false;
  return "changed";
}
watch(depositPolicy, policy => {
  if (!gateOpen.value) return;
  if (policy.access.status === "denied" || depositNetworkState(policy, gateNetwork.value) === "UNAVAILABLE") {
    if (!gateBusy.value && !gateUnknown.value) closeGate();
    return;
  }
  gateFactsFailed.value = policy.access.status !== "ready" || !currentGatePolicy.value;
  if (!gateFactsFailed.value) {
    gatePolicy.value = currentGatePolicy.value;
    const next = policyFacts(gatePolicy.value);
    if (next !== gateFacts) { gateFacts = next; gateChecked.value = false; }
  }
});
// Another account's choice never stays open, and a network the policy no longer lists takes its confirm with it: the
// user picks again, and no address is fetched for another network in its place.
watch(addressScope, () => {
  addressDenials.clear();
  addressRecovery.clear();
  closeGate();
}, { flush: "sync" });
watch([depositPolicy, policyActive, gateBusy, gateUnknown], ([policy, active, busy, unknown]) => {
  if (!active || busy || unknown || !usdtDepositClosed(policy)) return;
  closeGate();
  const home = withTopupContext("/pages/me/wallet-topup", context.value);
  if (previousRouteIs("pages/me/wallet-topup")) navBack(home);
  else void navReplace(home);
});
function addressHref(network: UsdtDepositNetwork) {
  return withTopupContext("/pages/me/usdt-address", context.value, `network=${network}`);
}
function pick(network: UsdtDepositNetwork) {
  if (addressRequestBlocked(network) || depositPolicy.value.access.status !== "ready" || !openPolicies.value.some(row => row.network === network)) return;
  readConsent();
  if (consent.value[network] && !addressDenials.has(network)) {
    void navTo(addressHref(network));
    return;
  }
  gateNetwork.value = network;
  gatePolicy.value = currentGatePolicy.value;
  gateChecked.value = false;
  gateUnknown.value = false;
  gateFactsFailed.value = false;
  gateFacts = policyFacts(gatePolicy.value);
  gateOpen.value = true;
}
// Only the confirm opens here: an agreed network was sent to its address page by the sheet, and this page never forwards
// on its own, so a back or a reload always lands on the list. A closed network or a failed read leaves the list as it is.
watch([entryNetwork, () => depositPolicy.value.access.status, policyActive], ([network, status, active]) => {
  if (!network || status !== "ready" || !active) return;
  entryNetwork.value = null;
  if (!foregroundReadAllowed() || entryScope !== addressScope()) return;
  readConsent();
  if (openPolicies.value.some((policy) => policy.network === network) && !consent.value[network]) pick(network);
});
// The first address request for this account and network, sent only from here and only for the network shown.
async function submitGate() {
  const network = gatePolicy.value?.network;
  const confirmedFacts = gateFacts;
  if (!network || !confirmedFacts || addressRequestBlocked(network) || !gateChecked.value || gateBusy.value || gateFactsFailed.value
      || Date.now() < depositAddressRetryNotBefore(network)) return;
  const run = ++gateRun;
  const account = app.accountKey;
  gateBusy.value = true;
  const facts = await recheckGateFacts(confirmedFacts);
  if (run !== gateRun) return;
  if (facts !== "same" || !gateChecked.value) {
    if (!gateUnknown.value && depositNetworkState(depositPolicy.value, network) === "UNAVAILABLE") closeGate();
    else gateBusy.value = false;
    return;
  }
  gateUnknown.value = false;
  const reply = await requestDepositAddress(account, network);
  if (run !== gateRun) return;
  gateBusy.value = false;
  if (reply.kind === "denied") {
    addressDenials.set(network, { cause: reply.cause, facts: confirmedFacts });
    closeGate();
    return;
  }
  if (reply.kind === "unknown") {
    gateUnknown.value = true;
    return;
  }
  addressDenials.delete(network);
  readConsent();
  gateOpen.value = false;
  // Address, 准备中, paused and needs-review all continue on the address page, which shows this reply without asking again.
  handOffAddressReply(account, network, reply);
  void navTo(addressHref(network));
}

async function reloadPolicyAndAddresses() {
  const scope = addressScope();
  if (!policyActive() || !foregroundReadAllowed() || !await readDepositPolicy(true)) return false;
  const current = () => scope === addressScope() && policyActive() && foregroundReadAllowed();
  if (!current()) return false;
  const account = app.accountKey;
  const reads = Array.from(addressDenials, ([network, denial]) => {
    const facts = policyFacts(openPolicies.value.find(row => row.network === network) ?? null);
    if (!facts || Date.now() < depositAddressRetryNotBefore(network)) return;
    if (facts !== denial.facts) {
      // The old consent no longer covers these terms. Only a new confirmation can request this network.
      if (!denial.needsConsent) addressDenials.set(network, { ...denial, needsConsent: true });
      return;
    }
    const existing = addressRecovery.get(network);
    if (existing) return existing;
    const read = requestDepositAddress(account, network).then(reply => {
      if (!current() || addressDenials.get(network) !== denial) return;
      if (reply.kind === "denied") addressDenials.set(network, { cause: reply.cause, facts });
      else if (reply.kind !== "unknown") { addressDenials.delete(network); readConsent(); }
    }).finally(() => { if (addressRecovery.get(network) === read) addressRecovery.delete(network); });
    addressRecovery.set(network, read);
    return read;
  });
  await Promise.all(reads);
  return current() && addressDenials.size === 0;
}
watch(foregroundReadAllowed, allowed => { if (allowed && addressDenials.size) void reloadPolicyAndAddresses(); });
watch(policyActive, (active, _, onCleanup) => {
  if (active) onCleanup(registerPageRecovery({
    failed: () => addressDenials.size > 0, pending: () => addressRecovery.size > 0,
    retry: reloadPolicyAndAddresses, quiet: () => false,
  }));
}, { immediate: true });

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
.usdt-net-row--blocked { cursor: default; }
.usdt-net-row--blocked:active { background: none; }
.usdt-net-row--blocked .usdt-net-row__tile { opacity: .5; }
.usdt-net-row--blocked .usdt-net-row__t { color: var(--v5-ink-3); }
.usdt-net-row-exit { display: flex; justify-content: flex-end; padding: 0 16px 8px; }
.usdt-net-row-exit + .usdt-net-row { border-top: 1px solid var(--v5-border); }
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
