<!--
  充值地址 (04 §4.4 地址页, boards 07a, 07c, 07c2, 07d, 08, 08b–08f, 09). The ticket reads top to bottom: the current network,
  the QR code, the full address with its copy button beside it (03 §3.6.1), the network's three facts. Under it the
  wrong-network warning, 「到账进度」 (this network's on-chain deposits, newest first, at most three, same rows as 最近充值),
  and the 「充值说明」 / 「充值未到账？」 entries. No bottom copy action. Credit paused keeps the address and adds a note in the
  ticket and a floating 「联系客服」. Preparing, paused and needs-review replace the QR and address with a state block;
  a first read in flight shows still placeholders of the same size, a failed one says so in the ticket and recovers by itself.
  The page reads the address only for a network this device has agreed to for this account; the confirm's first reply is
  handed over and shown as it is.
-->
<template>
  <AppChassis active="me">
    <view class="ua-page">
      <SubPageHeader :back="networkPageHref" :title="t.topupFlow.addrTitle" />
      <!-- The home's purchase / order banner, from the context this page carries; 12px to the ticket (01 §1.3 卡片之间). -->
      <TopupOrderBanner class="ua-banner" :state="topupReturn" />
      <view class="ua-body">
        <DepositAddressTicket v-if="network" :network="network" :address="address" address-heading :state="addrState === 'ready' || addrState === 'loading' ? addrState : 'other'"
          :bottom="addrState !== 'paused' && addrState !== 'verify'" :min-deposit="facts.min" :fee="facts.fee" :confirmations="facts.confirmations">
          <template #notice>
            <view v-if="creditPaused" class="ua-warn ua-warn--in" role="status">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
              <text>{{ t.topupChrome.creditPausedNote }}</text>
            </view>
            <!-- 「返回继续支付」 holds the bar, so support stays with the note; otherwise the bar itself is 联系客服 (04 §4.4). On the
                 ticket surface, not inside the warning fill, where ink-3 falls just under 4.5:1 in dark (01 §1.1.1). -->
            <view v-if="creditPaused && funded" class="ua-warn-link"><NxButton variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" /></view>
          </template>
          <template #state>
            <view class="ua-state" role="status">
              <view class="ua-state__ic" :class="{ 'ua-state__ic--warn': addrState === 'failed' || addrState === 'paused' }" aria-hidden="true">
                <svg v-if="addrState === 'preparing'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                <svg v-else-if="addrState === 'paused'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></svg>
                <svg v-else-if="addrState === 'verify'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M12 8v4M12 16h.01" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
              </view>
              <!-- A heading, so focus coming from the confirm lands on it when the result has no bar action (03 §3.5 模态焦点). -->
              <text class="ua-state__t" role="heading" aria-level="2">{{ stateTitle }}</text>
              <text class="ua-state__d">{{ stateDesc }}</text>
              <NxButton v-if="(addrState === 'paused' && !otherNetworkOpen) || (addrState === 'verify' && funded)" class="ua-state__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
            </view>
          </template>
        </DepositAddressTicket>

        <view v-if="addrState === 'ready'" class="ua-warn">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
          <text>{{ fmt(t.topupFlow.addressWarn, { network: network ?? '' }) }}</text>
        </view>

        <!-- 到账进度: shown while the address is; with credit paused only when there are records (its empty line would contradict
             「转账前请先联系客服」). -->
        <template v-if="(addrState === 'ready' || records.length > 0) && !(creditPaused && records.length === 0)">
          <view class="ua-sec"><text class="ua-sec__t">{{ t.topupFlow.progressTitle }}</text><text v-if="records.length" class="ua-sec__u">{{ t.topupFlow.unitHead }}</text></view>
          <view class="ua-card">
            <view v-if="progressState === 'loading'" class="dep-row-sk" role="status" :aria-label="t.bankWithdrawal.loading">
              <view class="ua-sk" style="width: 40px; height: 40px; border-radius: 12px" /><view class="ua-sk" style="flex: 1; height: 14px" />
            </view>
            <text v-else-if="progressState === 'failed' && records.length === 0" class="ua-unknown">—</text>
            <view v-else-if="records.length === 0" class="ua-empty" role="status">
              <NxIconTile tone="muted" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M19 12l-7 7-7-7" /></svg></NxIconTile>
              <text class="ua-empty__t">{{ t.topupFlow.progressEmpty }}</text>
            </view>
            <DepositRecordRow v-for="record in records" v-else :key="record.depositId" :record="record" />
          </view>
        </template>

        <view v-if="addrState !== 'paused' && addrState !== 'verify'" class="ua-card ua-card--links">
          <view v-if="policy" class="ua-link" role="button" tabindex="0" aria-haspopup="dialog" @click="rulesOpen = true">
            <NxIconTile tone="amber" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg></NxIconTile>
            <text class="ua-link__t">{{ t.topupChrome.rules.title }}</text>
            <svg class="ua-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view class="ua-link" role="link" tabindex="0" @click="goSupport">
            <NxIconTile tone="amber" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></svg></NxIconTile>
            <text class="ua-link__t">{{ t.topupChrome.depositNotArrived }}</text>
            <svg class="ua-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
        <view :class="barAction || orderFunded || trialFunded || purchaseFunded ? 'ua-clear--bar' : 'ua-clear'" />
      </view>
    </view>

    <DepositRulesDialog :open="rulesOpen" :policy="policy" :networks="openNetworks" @confirm="rulesOpen = false" @close="rulesOpen = false" @support="supportFromRules" />

    <template #pageFixed>
      <!-- Balance covers the order or the trial purchase: the home's 「返回继续支付」 takes the bar (one primary, 04.0 悬浮按钮); no copy
           action here, the copy sits beside the address (04 §4.4). -->
      <view v-if="orderFunded || trialFunded || purchaseFunded" class="ua-bar nx-glass-bar">
        <NxButton class="ua-bar__btn" variant="primary" :label="payCopy.backToPay" :busy="returningToTrial" @click="backToOrder" />
      </view>
      <view v-else-if="barAction" class="ua-bar nx-glass-bar">
        <NxButton class="ua-bar__btn" variant="primary" :label="barAction.label" @click="barAction.run()" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import DepositAddressTicket from "@/components/me/deposit-address-ticket.vue";
import DepositRecordRow from "@/components/me/deposit-record-row.vue";
import DepositRulesDialog from "@/components/me/deposit-rules-dialog.vue";
import TopupOrderBanner from "@/components/me/topup-order-banner.vue";
import { useTopupReturn } from "@/composables/use-topup-return";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import { useLocaleStore } from "@/store/locale";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBankChannelHidden } from "@/composables/use-bank-channel";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { apiRuntimeConfig, apiRuntimeClientOrigin, cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { chainDepositRecords, type DepositListRecord } from "@/lib/deposit-records";
import { usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { isOpenCregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { depositNetworkState, announceCreditedDeposits, depositAddressRetryNotBefore, depositRecordsRetryNotBefore, readAddressConsent, readDepositPolicy, requestDepositAddress, takeAddressReply, useDepositPolicyRecovery, type AddressReply } from "@/lib/usdt-address-access";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { isReadAuthorizationDenial } from "@/lib/remote-read-failure";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { landFocusOnPage } from "@/composables/use-dialog-a11y";
import { openTopupBank, previousRouteIs, topupContextQuery, withTopupContext } from "@/lib/topup-context";
import { navBack, navReplace, navTo } from "@/lib/route";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";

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

// The route names the network and carries the home's purchase / order / trial context. The page reads the address only
// for a network this device has agreed to for this account (04 §4.4 本机记录); the confirm's own reply arrives handed
// over, so the page shows it without asking again.
const network = ref<UsdtDepositNetwork | null>(null);
const context = ref("");
// The home's purchase / order / trial return: the banner, and 「返回继续支付」 once the balance covers it.
const topupReturn = useTopupReturn();
const { orderFunded, trialFunded, purchaseFunded, returningToTrial, backToOrder } = topupReturn;
// 「返回继续支付」 takes the bar: needs-review and credit-paused then keep 联系客服 as a link in their block.
const funded = computed(() => orderFunded.value || trialFunded.value || purchaseFunded.value);
const locale = useLocaleStore();
const payCopy = computed(() => purchasePaymentCopy(locale.code));
const networkPageHref = computed(() => withTopupContext("/pages/me/usdt-topup", context.value));
const consented = () => !!network.value && sessionReady.value && !!readAddressConsent(app.accountKey)[network.value];

// ── Policy (facts, other open networks, 充值说明) ──
let pageGen = 0;
const pageVisible = ref(true);
const live = () => pageVisible.value && foregroundReadAllowed()
  && apiRuntimeConfig.environment === apiRuntimeClientOrigin.environment && apiRuntimeConfig.baseUrl === apiRuntimeClientOrigin.baseUrl;
const depositPolicy = useDepositPolicyRecovery(() => sessionReady.value && pageVisible.value);
const policy = computed(() => depositPolicy.value.rows.filter(isOpenCregisNetworkPolicy).find(row => row.network === network.value) ?? null);
const openNetworks = computed(() => depositPolicy.value.rows.filter(row => row.enabled && usdtDepositNetwork(row.network)).map(row => row.network));
const otherNetworkOpen = computed(() => openNetworks.value.some(name => name !== network.value));
const networkClosed = computed(() => depositNetworkState(depositPolicy.value, network.value) === "UNAVAILABLE");

// ── Address (GET /api/deposits/address, only for an agreed network) ──
type AddrState = "loading" | "failed" | "preparing" | "paused" | "verify" | "ready";
const addressState = ref<AddrState>("loading");
const addressDenial = shallowRef<unknown>();
const recordsDenied = ref(false);
const denialMessage = computed(() => {
  const access = depositPolicy.value.access;
  const cause = access.status === "denied" ? access.cause : addressDenial.value;
  return cause ? geoPolicyUserMessage(cause, t.value.geoPolicy) || t.value.rewards.readDenied : "";
});
const addrState = computed<AddrState>(() => {
  if (!sessionReady.value) return "loading";
  if (denialMessage.value) return "failed";
  if (networkClosed.value) return "paused";
  const access = depositPolicy.value.access.status;
  if (access === "transient" || access === "limited" || access === "ready" && !policy.value) return "failed";
  if (access !== "ready") return "loading";
  return addressState.value === "failed" && address.value ? "ready" : addressState.value;
});
const address = ref("");
const creditPaused = ref(false);
const snapshot = ref<{ min?: string | number; fee?: string | number; confirmations?: number }>({});
// Reactive, like policyInFlight: the recovery getters below see a read end after a failure and schedule the retry.
const addrReadingGen = shallowRef(-1);
const addrReading = () => addrReadingGen.value === pageGen;
let nextAddrAt = 0;
function clearAddress() {
  address.value = "";
  snapshot.value = {};
  creditPaused.value = false;
}
function applyReply(reply: AddressReply): void {
  if (reply.kind === "ready") {
    const snap = reply.snapshot;
    snapshot.value = { min: snap.minDepositUsdtExact ?? snap.minDepositUsdt, fee: snap.feeUsdtExact ?? snap.feeUsdt, confirmations: snap.confirmations };
    address.value = reply.address;
    creditPaused.value = snap.creditEnabled !== true;
    addressState.value = "ready";
  } else if (reply.kind === "unknown") {
    // A 503 can leave the confirmed ticket visible while the failed read retries.
    if (!reply.retainConfirmed) clearAddress();
    addressState.value = "failed";
  } else {
    clearAddress();
    if (reply.kind === "denied") addressDenial.value = reply.cause;
    addressState.value = reply.kind === "denied" ? "failed" : reply.kind;
  }
  // 准备中 re-reads at the current 5–10 s; an address or a pause at the current 30–45 s (inventory §3.7); needs-review is
  // never fetched again, and a failure is left to the automatic recovery.
  nextAddrAt = addressState.value === "preparing" ? Date.now() + 5_000 + Math.random() * 5_000
    : addressState.value === "ready" || addressState.value === "paused" ? Date.now() + 30_000 + Math.random() * 15_000
    : Number.POSITIVE_INFINITY;
}
// The read-only policy first, then the agreed network's address (review R03): a policy known to close the network takes
// the address and QR down and no address is read; the policy is then read again at the paused pace for the network to
// reopen. A failed policy read blocks the address read until policy recovers. A paused reply reads the policy
// again for its way out. A reply for an older showing, another account or a backgrounded App is dropped (review R06).
async function loadAddress(recoverDenied = false): Promise<boolean> {
  const net = network.value;
  if (!net || !consented() || !live() || addrReading() || addressState.value === "verify"
    || addressDenial.value && !recoverDenied || Date.now() < depositAddressRetryNotBefore(net)) return false;
  const account = app.accountKey;
  const gen = pageGen;
  const stale = () => account !== app.accountKey || net !== network.value || gen !== pageGen || !live();
  addrReadingGen.value = gen;
  nextAddrAt = Number.POSITIVE_INFINITY;
  try {
    if (depositPolicy.value.access.status === "ready" && (addressState.value !== "failed" || address.value)) {
      if (!await readDepositPolicy()) return false;
    }
    if (stale()) return false;
    if (networkClosed.value) {
      nextAddrAt = Date.now() + 30_000 + Math.random() * 15_000;
      return false;
    }
    if (depositPolicy.value.access.status !== "ready" || !policy.value) return false;
    const reply = await requestDepositAddress(account, net);
    if (stale() || depositNetworkState(depositPolicy.value, net) !== "AVAILABLE") return true;
    if (reply.kind !== "unknown" && reply.kind !== "denied") addressDenial.value = undefined;
    applyReply(reply);
    if (reply.kind === "paused") void readDepositPolicy();
    return true;
  } finally {
    if (addrReadingGen.value === gen) addrReadingGen.value = -1;
  }
}
watch(depositPolicy, (current, previous) => {
  const denied = current.access.status === "denied";
  if (denied || (address.value && (current.access.status !== "ready" || networkClosed.value))) {
    clearAddress();
    addressState.value = "loading";
    nextAddrAt = 0;
  }
  if (denied) rulesOpen.value = false;
  if (depositNetworkState(current, network.value) === "AVAILABLE"
      && depositNetworkState(previous, network.value) !== "AVAILABLE" && !addressDenial.value) nextAddrAt = 0;
});

// ── 到账进度: this network's on-chain deposits, newest first, at most three ──
const allRecords = ref<DepositListRecord[]>([]);
const recordsFailed = ref(false);
const progressState = ref<"loading" | "failed" | "ready">("loading");
const recordsReadingGen = shallowRef(-1);
const recordsReading = () => recordsReadingGen.value === pageGen;
let nextRecordsAt = 0;
// Credited deposits already seen on this page; null until the first read, so what was credited before the page opened
// never toasts.
let creditedSeen: Set<string> | null = null;
const channel = computed(() => network.value === "ERC20" ? "usdt-erc20" : "usdt-bep20");
const records = computed(() => allRecords.value.filter((row) => row.channel === channel.value)
  .sort((a, b) => b.createdAt - a.createdAt).slice(0, 3));
const recordsRelevant = () => addrState.value === "ready" || creditedSeen !== null;
async function loadRecords(recoverDenied = false): Promise<boolean> {
  if (!sessionReady.value || !live() || recordsReading() || !recordsRelevant()
    || recordsDenied.value && !recoverDenied) return false;
  if (Date.now() < depositRecordsRetryNotBefore()) {
    if (!recordsDenied.value) {
      recordsFailed.value = true;
      if (progressState.value !== "ready") progressState.value = "failed";
    }
    return false;
  }
  const account = app.accountKey;
  const net = channel.value;
  const gen = pageGen;
  recordsReadingGen.value = gen;
  nextRecordsAt = Number.POSITIVE_INFINITY;
  try {
    const rows = chainDepositRecords(await cregisDepositApi.list());
    // Hidden, backgrounded or another account by now: no rows and no toast; the next show reads again.
    if (account !== app.accountKey || net !== channel.value || gen !== pageGen || !live()) return true;
    allRecords.value = rows;
    progressState.value = "ready";
    recordsDenied.value = recordsFailed.value = false;
    const credited = rows.filter((row) => row.channel === net && row.status === "credited");
    const seen = creditedSeen;
    if (seen) announceCreditedDeposits(t.value, credited.filter((row) => !seen.has(row.depositId)).map((row) => row.creditedExact ?? row.creditedUsdt));
    creditedSeen = new Set(credited.map((row) => row.depositId));
  } catch (cause) {
    if (account === app.accountKey && gen === pageGen) {
      if (isReadAuthorizationDenial(cause)) {
        recordsDenied.value = true;
        allRecords.value = [];
        progressState.value = "failed";
      } else if (!recordsDenied.value) {
        recordsFailed.value = true;
        if (progressState.value !== "ready") progressState.value = "failed";
      }
    }
  } finally {
    // Only the read of this showing schedules the next one (review R06): a reply dropped after a hide leaves the immediate
    // read of the next show in place; one dropped in the background reads again as soon as the App is back.
    if (recordsReadingGen.value === gen) recordsReadingGen.value = -1;
    if (gen === pageGen) {
      // About 10 s while any read deposit on this network is confirming (not only the three shown), otherwise the current
      // 30–45 s (04 §4.4 到账进度; review R05).
      const confirming = allRecords.value.some((row) => row.channel === net && row.status === "confirming");
      nextRecordsAt = !live() ? 0 : Date.now() + (confirming ? 10_000 : 30_000 + Math.random() * 15_000);
    }
  }
  return true;
}

function resetForScope() {
  pageGen++;
  clearAddress();
  addressState.value = "loading";
  addressDenial.value = undefined;
  recordsDenied.value = false;
  allRecords.value = [];
  recordsFailed.value = false;
  progressState.value = "loading";
  creditedSeen = null;
  nextAddrAt = nextRecordsAt = 0;
}
let entryReply: AddressReply | null = null;
onLoad((query) => {
  network.value = usdtDepositNetwork(query?.network);
  context.value = topupContextQuery(query);
  const params = new URLSearchParams(context.value);
  topupReturn.load((key) => params.get(key));
  entryReply = network.value ? takeAddressReply(app.accountKey, network.value) : null;
  if (entryReply) applyReply(entryReply);
});
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch, () => apiRuntimeConfig.environment,
  () => apiRuntimeConfig.baseUrl, network], ([ready]) => {
  entryReply = null;
  resetForScope();
  if (ready) {
    const gen = pageGen;
    // The sign-in flow binds the protected-read scope after the app account changes.
    void nextTick(() => { if (gen === pageGen) void readDepositPolicy(); });
  }
}, { flush: "sync" });

// One clock while the page is visible (paused while hidden): the address, then the progress, each when it is due.
// Back in the foreground both read again, except needs-review, which is never fetched again.
let shownBefore = false;
let leaving = false;
onShow(() => {
  pageVisible.value = true;
  if (shownBefore && addrState.value !== "verify" && addrState.value !== "failed") nextAddrAt = 0;
  shownBefore = true;
  nextRecordsAt = 0;
  void recoverDepositReads();
});
onHide(() => { pageVisible.value = false; pageGen++; });
// The App back in the foreground while this page shows reads at once, as a show does.
watch(foregroundReadAllowed, (allowed) => {
  if (!allowed || !pageVisible.value) return;
  if (addrState.value !== "verify" && addrState.value !== "failed") nextAddrAt = 0;
  nextRecordsAt = 0;
  if (addressDenial.value) void loadAddress(true);
  if (recordsDenied.value) void loadRecords(true);
});
async function recoverDepositReads() {
  if (!sessionReady.value || !live()) return false;
  const readRecords = recordsDenied.value ? loadRecords(true) : Promise.resolve(true);
  const readAddress = readDepositPolicy(true).then(ready => ready && (!addressDenial.value || loadAddress(true)));
  return (await Promise.all([readAddress, readRecords])).every(Boolean) && !addressDenial.value && !recordsDenied.value;
}
watch(() => pageVisible.value && sessionReady.value, (active, _, onCleanup) => {
  if (active) onCleanup(registerPageRecovery({
    failed: () => !!addressDenial.value || recordsDenied.value, pending: () => addrReading() || recordsReading(),
    retry: recoverDepositReads, quiet: () => false,
  }));
}, { immediate: true });
function tick() {
  if (!sessionReady.value || !network.value || !foregroundReadAllowed()) return;
  // Opened without an agreement for this account and network (and no reply from the confirm): the network page asks first.
  if (!consented() && !entryReply) {
    if (!leaving) {
      leaving = true;
      const href = withTopupContext("/pages/me/usdt-topup", context.value, `network=${network.value}`);
      void navReplace(href).then((ok) => { if (!ok) leaving = false; });
    }
    return;
  }
  const now = Date.now();
  if (now >= nextAddrAt) void loadAddress();
  if (!recordsFailed.value && now >= nextRecordsAt) void loadRecords();
}
useVisibleInterval(tick, 1000, () => sessionReady.value && !!network.value);
watch(addrState, (state) => {
  if (state !== "ready") return;
  // 准备中 turning ready removes the state title that held focus (landed there from the confirm): focus moves on to the
  // address heading, never to <body> (03 §3.5). A page that opens straight into ready leaves focus where it is.
  if (typeof document !== "undefined" && document.activeElement?.closest(".ua-state")) landFocusOnPage();
  void loadRecords();
});

useAutoRecovery({ failed: () => sessionReady.value && !addrReading() && !addressDenial.value
    && depositPolicy.value.access.status === "ready" && addressState.value === "failed",
  retry: () => loadAddress(), retryNotBefore: () => network.value ? depositAddressRetryNotBefore(network.value) : 0,
  eventRead: true, repeatMs: 30_000 });
useAutoRecovery({ failed: () => sessionReady.value && !recordsDenied.value && !recordsReading() && recordsRelevant() && recordsFailed.value,
  retry: () => loadRecords(), retryNotBefore: depositRecordsRetryNotBefore, eventRead: true, repeatMs: 30_000 });

// The ticket's facts follow the latest policy read; the address reply's own facts only until a policy is read (review R03).
const facts = computed(() => ({
  min: policy.value?.minDepositUsdtExact ?? snapshot.value.min ?? null,
  fee: policy.value?.feeUsdtExact ?? snapshot.value.fee ?? null,
  confirmations: policy.value?.confirmations ?? snapshot.value.confirmations ?? null,
}));
const stateTitle = computed(() => {
  if (denialMessage.value) return denialMessage.value;
  const f = t.value.topupFlow;
  if (addrState.value === "preparing") return f.preparingTitle;
  if (addrState.value === "paused") return fmt(f.pausedTitle, { network: network.value ?? "" });
  if (addrState.value === "verify") return f.verifyTitle;
  return t.value.topupChrome.addrLoadFailed;
});
const stateDesc = computed(() => {
  if (denialMessage.value) return "";
  const f = t.value.topupFlow;
  if (addrState.value === "preparing") return f.preparingDesc;
  if (addrState.value === "paused") return f.pausedHold;
  if (addrState.value === "verify") return f.verifyDesc;
  return f.autoRetry;
});

// Paused: another open network → back to the network page; none → the bank channel (with the home's context), or support
// when that is off too.
const { bankNewAvailable } = useBankChannelHidden("pages/me/usdt-address");
const barAction = computed<{ label: string; run: () => void } | null>(() => {
  if (denialMessage.value) return { label: t.value.help.contactSupport, run: goSupport };
  if (addrState.value === "paused") {
    if (otherNetworkOpen.value) return { label: t.value.topupFlow.otherNet, run: chooseOtherNetwork };
    return bankNewAvailable.value ? { label: t.value.topupChrome.useBankInstead, run: () => openTopupBank(context.value) }
      : { label: t.value.help.contactSupport, run: goSupport };
  }
  if (addrState.value === "verify" || (addrState.value === "ready" && creditPaused.value)) return { label: t.value.help.contactSupport, run: goSupport };
  return null;
});

const rulesOpen = ref(false);
// The 充值说明 entry goes with the policy (the network closed, another account): a dialog left open there does not come
// back by itself when the policy returns (review L06).
watch(policy, (current) => { if (!current) rulesOpen.value = false; });
function supportFromRules() {
  rulesOpen.value = false;
  goSupport();
}
function chooseOtherNetwork() {
  if (previousRouteIs("pages/me/usdt-topup")) navBack(networkPageHref.value);
  else void navReplace(networkPageHref.value);
}
function goSupport() { void navTo("/pages/support/messages"); }
</script>

<style scoped>
.ua-page { color: var(--v5-ink); }
.ua-page > .ua-banner { margin-bottom: var(--ui-space-card-gap, 12px); }
.ua-body { padding: 0 16px; }
.ua-sk { border-radius: 8px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.ua-state { display: flex; flex-direction: column; align-items: center; padding: 20px 12px 4px; text-align: center; }
.ua-state__ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-ink-2); background: color-mix(in srgb, var(--v5-ink-3) 16%, transparent); }
.ua-state__ic--warn { color: var(--v5-warning-ink); background: color-mix(in srgb, var(--v5-warning) 16%, transparent); }
.ua-state__t { margin-top: 12px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.ua-state__d { margin-top: 4px; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.ua-state__link { margin-top: 8px; }
/* Wrong-network warning (design-rules: warnings stand out): warning ink on its soft fill, 16px icon. */
.ua-warn { display: flex; align-items: flex-start; gap: 10px; margin-top: 12px; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--v5-warning) 14%, transparent); color: var(--v5-warning-ink); font: 400 12px/18px var(--font-v5); text-align: left; }
[data-theme="light"] .ua-warn { background: color-mix(in srgb, var(--v5-warning) 6%, var(--v5-surface)); }
.ua-warn > svg, .ua-warn > .nx-native-svg { flex: none; margin-top: 1px; }
.ua-warn > text { min-width: 0; }
.ua-warn-link { display: flex; justify-content: flex-end; margin-top: 12px; }
.ua-warn--in { margin-top: 14px; }
.ua-sec { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: var(--ui-space-section-gap, 32px) 0 12px; }
.ua-sec__t { color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); white-space: nowrap; }
.ua-sec__u { color: var(--v5-ink-3); font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space: nowrap; }
.ua-card { overflow: hidden; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.ua-card--links { margin-top: 12px; }
.ua-empty { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
/* 10.1 空态说明: 13/18, 400, 辅助色 at every width. */
.ua-empty__t { flex: 1; min-width: 0; color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
.ua-unknown { display: block; padding: 22px 0; text-align: center; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.dep-row-sk { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
.ua-link { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; cursor: pointer; }
.ua-link + .ua-link { border-top: 1px solid var(--v5-border); }
.ua-link:active { background: var(--v5-surface-2); }
.ua-link:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.ua-link__t { flex: 1; min-width: 0; color: var(--v5-ink); font: 400 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.ua-chev, .ua-link > .nx-native-svg { flex: none; color: var(--v5-ink-4); }
.ua-clear { height: 40px; }
.ua-clear--bar { height: calc(48px + var(--nx-tray-bottom, 22px) + 16px); }
.ua-bar { position: absolute; z-index: 36; display: flex; }
.ua-bar__btn { display: flex; flex: 1 1 0; }
</style>
