<!--
  充值地址 (04 §4.4 地址页, boards 07a, 07c, 07c2, 07d, 08, 08b–08f, 09). The ticket reads top to bottom: the current network,
  the QR code, the full address with its copy button beside it (03 §3.6.1), the network's three facts. Under it the
  wrong-network warning, 「到账进度」 (this network's on-chain deposits, newest first, at most three, same rows as 最近充值),
  and the 「充值说明」 / 「充值未到账？」 entries. No bottom copy action. Credit paused keeps the address and adds a note in the
  ticket and a floating 「联系客服」. Preparing, paused and needs-review replace the QR and address with a state block;
  a first read in flight shows still placeholders of the same size, a failed one says so in the ticket and recovers by itself.
  The page never fetches an address on its own: the route says which network and whether the user has agreed.
-->
<template>
  <AppChassis active="me">
    <view class="ua-page">
      <SubPageHeader back="/pages/me/usdt-topup" :title="t.topupFlow.addrTitle" />
      <view class="ua-body">
        <view v-if="network" class="ua-ticket" :role="addrState === 'loading' ? 'status' : undefined" :aria-label="addrState === 'loading' ? t.bankWithdrawal.loading : undefined">
          <view class="ua-ticket__top">
            <text class="ua-k">{{ t.topupFlow.currentNet }}</text>
            <view class="ua-net"><UsdtNetworkTile :network="network" size="xs" /><text class="ua-net__name">{{ network }}</text><text class="ua-net__chain">{{ chainName(t, network) }}</text></view>

            <template v-if="addrState === 'ready'">
              <view v-if="creditPaused" class="ua-warn ua-warn--in" role="status">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
                <text>{{ t.topupChrome.creditPausedNote }}</text>
              </view>
              <view class="ua-qr"><image class="ua-qr__img" :src="qrImage" mode="aspectFit" aria-hidden="true" /></view>
              <text class="ua-scan">{{ t.topupChrome.scanOrCopy }}</text>
            </template>
            <template v-else-if="addrState === 'loading'">
              <view class="ua-qr ua-qr--sk" aria-hidden="true" />
              <view class="ua-sk" style="width: 132px; height: 12px; margin: 14px auto 2px" aria-hidden="true" />
            </template>
            <view v-else class="ua-state" role="status">
              <view class="ua-state__ic" :class="{ 'ua-state__ic--warn': addrState === 'failed' || addrState === 'paused' }" aria-hidden="true">
                <svg v-if="addrState === 'preparing'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                <svg v-else-if="addrState === 'paused'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></svg>
                <svg v-else-if="addrState === 'verify'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M12 8v4M12 16h.01" /></svg>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
              </view>
              <text class="ua-state__t">{{ stateTitle }}</text>
              <text class="ua-state__d">{{ stateDesc }}</text>
              <NxButton v-if="addrState === 'paused' && !otherNetworkOpen" class="ua-state__link" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
            </view>
          </view>

          <template v-if="addrState !== 'paused' && addrState !== 'verify'">
            <view class="ua-tear" aria-hidden="true" />
            <view class="ua-ticket__bot">
              <template v-if="addrState === 'ready' || addrState === 'loading'">
                <text class="ua-k ua-k--addr">{{ t.topupFlow.addrTitle }}</text>
                <view class="ua-addr">
                  <NxCodeValue v-if="addrState === 'ready'" class="ua-addr__code" :value="address" :label="t.topupFlow.addrTitle" full
                    :copy-name="t.topupChrome.copyAddress" :copied-name="t.topupChrome.addrCopied" />
                  <view v-else class="ua-addr__sk" aria-hidden="true">
                    <view class="ua-addr__sklines"><view class="ua-sk" style="width: 100%; height: 12px; margin: 3px 0" /><view class="ua-sk" style="width: 56%; height: 12px; margin: 9px 0 3px" /></view>
                    <view class="ua-sk ua-addr__skbtn" />
                  </view>
                </view>
              </template>
              <DepositFacts class="ua-facts" :class="{ 'ua-facts--first': addrState !== 'ready' && addrState !== 'loading' }" :min-deposit="facts.min" :fee="facts.fee" :confirmations="facts.confirmations" />
            </view>
          </template>
        </view>

        <view v-if="addrState === 'ready'" class="ua-warn">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg>
          <text>{{ fmt(t.topupFlow.addressWarn, { network: network ?? '' }) }}</text>
        </view>

        <!-- 到账进度: shown while the address is; with credit paused only when there are records (its empty line would contradict
             「转账前请先联系客服」). -->
        <template v-if="addrState === 'ready' && !(creditPaused && records.length === 0)">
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
        <view :class="barAction ? 'ua-clear--bar' : 'ua-clear'" />
      </view>
    </view>

    <DepositRulesDialog :open="rulesOpen" :policy="policy" :networks="openNetworks" @confirm="rulesOpen = false" @close="rulesOpen = false" @support="supportFromRules" />

    <template #pageFixed>
      <view v-if="barAction" class="ua-bar nx-glass-bar">
        <NxButton class="ua-bar__btn" variant="primary" :label="barAction.label" @click="barAction.run()" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import qrcode from "qrcode-generator";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import UsdtNetworkTile from "@/components/me/usdt-network-tile.vue";
import DepositFacts from "@/components/me/deposit-facts.vue";
import DepositRecordRow from "@/components/me/deposit-record-row.vue";
import DepositRulesDialog from "@/components/me/deposit-rules-dialog.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import type { CregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { ApiError } from "@/api/errors";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { chainDepositRecords, type DepositListRecord } from "@/lib/deposit-records";
import { chainName, usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { navTo } from "@/lib/route";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { toast } from "@/store/ui";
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

// TODO(topup-logic): how this page is entered and when it reads the address. Placeholder: the route names the network, and
// consented=1 stands for this device's per-account agreement for that network; without it the page reads nothing.
const network = ref<UsdtDepositNetwork | null>(null);
const consented = ref(false);
onLoad((query) => {
  network.value = usdtDepositNetwork(query?.network);
  consented.value = query?.consented === "1";
});

// ── Policy (facts, other open networks, 充值说明) ──
const policies = ref<CregisNetworkPolicy[]>([]);
const policy = computed(() => policies.value.find((row) => row.enabled && row.network === network.value) ?? null);
const openNetworks = computed(() => policies.value.filter((row) => row.enabled && usdtDepositNetwork(row.network)).map((row) => row.network));
const otherNetworkOpen = computed(() => openNetworks.value.some((name) => name !== network.value));
// A failed read leaves the facts at 「—」 and hides 充值说明 until a retry succeeds (03 §3.4, §3.5.2).
const policyFailed = ref(false);
let policyReading = false;
async function loadPolicy(): Promise<void> {
  if (!sessionReady.value || policyReading) return;
  policyReading = true;
  try {
    policies.value = await cregisDepositApi.policy();
    policyFailed.value = false;
  } catch {
    policyFailed.value = true;
  } finally {
    policyReading = false;
  }
}

// ── Address (GET /api/deposits/address, only for an agreed network) ──
type AddrState = "loading" | "failed" | "preparing" | "paused" | "verify" | "ready";
const addrState = ref<AddrState>("loading");
const address = ref("");
const creditPaused = ref(false);
const snapshot = ref<{ min?: string | number; fee?: string | number; confirmations?: number }>({});
let addrReading = false;
let pageVisible = true;
async function loadAddress(): Promise<void> {
  const net = network.value;
  if (!net || !consented.value || !sessionReady.value || !pageVisible || addrReading) return;
  const account = app.accountKey;
  addrReading = true;
  try {
    const snap = await cregisDepositApi.address(net);
    if (account !== app.accountKey || net !== network.value) return;
    snapshot.value = { min: snap.minDepositUsdtExact ?? snap.minDepositUsdt, fee: snap.feeUsdtExact ?? snap.feeUsdt, confirmations: snap.confirmations };
    if (snap.enabled && snap.address) {
      address.value = snap.address;
      creditPaused.value = snap.creditEnabled !== true;
      addrState.value = "ready";
    } else {
      address.value = "";
      addrState.value = snap.reason === "CREGIS_ADDRESS_PREPARING" ? "preparing" : "paused";
    }
  } catch (cause) {
    if (account !== app.accountKey || net !== network.value) return;
    // TODO(topup-logic): the full result branches (409 reasons, preparing re-reads, timeouts) and the local records.
    if (cause instanceof ApiError && cause.status === 409) addrState.value = "verify";
    else if (addrState.value !== "ready") addrState.value = "failed";
  } finally {
    addrReading = false;
  }
}

// ── 到账进度: this network's on-chain deposits, newest first, at most three ──
const allRecords = ref<DepositListRecord[]>([]);
const progressState = ref<"loading" | "failed" | "ready">("loading");
let recordsReading = false;
const channel = computed(() => network.value === "ERC20" ? "usdt-erc20" : "usdt-bep20");
const records = computed(() => allRecords.value.filter((row) => row.channel === channel.value)
  .sort((a, b) => b.createdAt - a.createdAt).slice(0, 3));
async function loadRecords(): Promise<void> {
  if (!sessionReady.value || !pageVisible || recordsReading || addrState.value !== "ready") return;
  const account = app.accountKey;
  recordsReading = true;
  try {
    const rows = chainDepositRecords(await cregisDepositApi.list());
    if (account !== app.accountKey) return;
    allRecords.value = rows;
    progressState.value = "ready";
  } catch {
    if (account === app.accountKey && progressState.value !== "ready") progressState.value = "failed";
  } finally {
    recordsReading = false;
  }
}
// TODO(topup-logic): read cadence while visible (about 10 s with a confirming record, otherwise the current 30–45 s), pause
// when hidden, and call announceCredited for records that turn credited while the page is open (never on the first read).
function announceCredited(credited: DepositListRecord[]): void {
  if (credited.length === 0) return;
  const first = credited[0];
  toast.success(credited.length === 1
    ? fmt(t.value.topupFlow.creditedToast, { amt: formatTruncatedAmount(first.creditedExact ?? first.creditedUsdt) })
    : fmt(t.value.topupFlow.creditedToastMany, { n: credited.length }));
}
defineExpose({ announceCredited });

useAutoRecovery({ failed: () => sessionReady.value && !policyReading && policyFailed.value, retry: loadPolicy, repeatMs: 30_000 });
useAutoRecovery({ failed: () => sessionReady.value && !addrReading && addrState.value === "failed", retry: loadAddress, repeatMs: 30_000 });
useAutoRecovery({ failed: () => sessionReady.value && !recordsReading && addrState.value === "ready" && progressState.value === "failed", retry: loadRecords, repeatMs: 30_000 });
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch, network], ([ready]) => {
  address.value = "";
  addrState.value = "loading";
  allRecords.value = [];
  progressState.value = "loading";
  if (ready) { void loadPolicy(); void loadAddress(); }
}, { flush: "sync" });
watch(addrState, (state) => { if (state === "ready") void loadRecords(); });
onShow(() => { pageVisible = true; void loadPolicy(); void loadAddress(); void loadRecords(); });
onHide(() => { pageVisible = false; });

const facts = computed(() => ({
  min: snapshot.value.min ?? policy.value?.minDepositUsdtExact ?? null,
  fee: snapshot.value.fee ?? policy.value?.feeUsdtExact ?? null,
  confirmations: snapshot.value.confirmations ?? policy.value?.confirmations ?? null,
}));
const qrImage = computed(() => {
  if (!address.value) return "";
  const code = qrcode(0, "M");
  code.addData(address.value);
  code.make();
  // Black on white with a four-module quiet zone inside the bitmap (04 §4.4 充值二维码).
  return code.createDataURL(4, 16);
});
const stateTitle = computed(() => {
  const f = t.value.topupFlow;
  if (addrState.value === "preparing") return f.preparingTitle;
  if (addrState.value === "paused") return fmt(f.pausedTitle, { network: network.value ?? "" });
  if (addrState.value === "verify") return f.verifyTitle;
  return t.value.topupChrome.addrLoadFailed;
});
const stateDesc = computed(() => {
  const f = t.value.topupFlow;
  if (addrState.value === "preparing") return f.preparingDesc;
  if (addrState.value === "paused") return f.pausedHold;
  if (addrState.value === "verify") return f.verifyDesc;
  return f.autoRetry;
});

// TODO(topup-logic): whether the bank channel is open (wallet-topup.vue bankHidden) and the purchase / order context.
const bankAvailable = true;
const barAction = computed<{ label: string; run: () => void } | null>(() => {
  if (addrState.value === "paused") {
    if (otherNetworkOpen.value) return { label: t.value.topupFlow.otherNet, run: () => void navTo("/pages/me/usdt-topup") };
    return bankAvailable ? { label: t.value.topupChrome.useBankInstead, run: () => void navTo("/pages/me/wallet-topup?channel=bank") }
      : { label: t.value.help.contactSupport, run: goSupport };
  }
  if (addrState.value === "verify" || (addrState.value === "ready" && creditPaused.value)) return { label: t.value.help.contactSupport, run: goSupport };
  return null;
});

const rulesOpen = ref(false);
function supportFromRules() {
  rulesOpen.value = false;
  goSupport();
}
function goSupport() { void navTo("/pages/support/messages"); }
</script>

<style scoped>
.ua-page { color: var(--v5-ink); }
.ua-body { padding: 0 16px; }
/* Address ticket: a solid card (01 §1.1.2) with a tear line between the QR half and the address half. */
.ua-ticket { position: relative; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.ua-ticket__top { padding: 20px 20px 18px; text-align: center; }
.ua-k { display: block; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.ua-k--addr { margin-bottom: 6px; text-align: left; }
.ua-net { display: inline-flex; align-items: center; gap: 8px; margin-top: 4px; white-space: nowrap; }
.ua-net__name { color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.ua-net__chain { color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
/* 充值二维码 (04 §4.4): white plate in both themes, dark modules, 184px, radius 18, no centre mark. */
.ua-qr { width: 184px; height: 184px; margin: 16px auto 0; padding: 10px; box-sizing: border-box; border-radius: 18px; background: #FFFFFF; box-shadow: 0 8px 24px rgba(0,0,0,.25); animation: nx-viz-pop 420ms cubic-bezier(.2,1.4,.4,1) 260ms both; }
[data-theme="light"] .ua-qr { box-shadow: inset 0 0 0 1px var(--v5-border), 0 6px 16px rgba(20,16,8,.08); }
.ua-qr__img { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
.ua-qr--sk { background: color-mix(in srgb, var(--v5-ink) 6%, transparent); box-shadow: none; animation: none; }
[data-theme="light"] .ua-qr--sk { box-shadow: none; }
.ua-scan { display: block; margin-top: 12px; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.ua-tear { position: relative; height: 0; margin: 0 18px; border-top: 1.5px dashed var(--v5-border-strong); }
.ua-tear::before, .ua-tear::after { content: ""; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: 50%; background: var(--v5-bg); }
.ua-tear::before { left: -28px; } .ua-tear::after { right: -28px; }
.ua-ticket__bot { padding: 16px; }
/* The address well: the full address fills each line beside its copy button (03 §3.6.1). */
.ua-addr { padding: 10px 6px 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--v5-ink) 4%, transparent); box-shadow: inset 0 2px 8px rgba(0,0,0,.45), inset 0 0 0 1px var(--v5-border); }
[data-theme="light"] .ua-addr { box-shadow: inset 0 1px 4px rgba(20,16,8,.10), inset 0 0 0 1px var(--v5-border); }
.ua-addr__code { color: var(--v5-ink); font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); letter-spacing: .01em; }
.ua-addr__sk { display: flex; align-items: center; gap: 10px; }
.ua-addr__sklines { flex: 1; min-width: 0; }
.ua-addr__skbtn { flex: none; width: 83px; height: 32px; border-radius: 999px; }
.ua-facts { margin-top: 14px; }
.ua-facts--first { margin-top: 0; }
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
@media (prefers-reduced-motion: reduce) { .ua-qr { animation: none; } }
</style>
