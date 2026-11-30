<!--
  WalletTopup — 充值首页 (04 §4.4 USDT 充值, boards 01, 02, 12). The home asks one thing: how to top up. Two whole-card
  entries, neither preselected: 银行卡支付 (with a warning tag while a bank payment order is in progress) and USDT 链上; with
  the bank channel hidden only the USDT card is left, full width (04.0 one item). Under them 最近充值 (on-chain and bank,
  newest first). The purchase / order banner and its countdown stay on top as before. USDT goes to the network page;
  the bank card opens this page's bank mode (board 12: header 「银行卡充值」, DepositBankPane and its bottom bar as before),
  kept on this page so the bank order's bar actions and the purchase return stay where they are. An order paid with USDT
  (orderNo + network) shows only OrderUsdtTopup.
-->
<template>
  <AppChassis active="me">
    <view style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/me/me" :title="orderNet ? payCopy.topupFor : bankMode ? t.topupFlow.bankTitle : t.me.topup" :back-action="bankFromHome ? leaveBank : undefined" />

      <!-- An ordinary order paid with USDT (plan C.2): the network is fixed by the payment sheet, so no channel choice or bank pane. -->
      <template v-if="orderNet">
        <OrderUsdtTopup ref="orderPane" :order-no="orderNet.orderNo" :network="orderNet.network" :name="orderNet.name" :visible="topupVisible"
          @pay="payOrder" @open-intent="openIntent" @view-order="openOrder" @support="openSupport" @disabled="returnToOrder" @return-order="returnToOrder" />
        <view class="topup-order-clear" />
      </template>
      <template v-else>

      <!-- Topping up for a purchase, with a return action when an existing order is covered. -->
      <view v-if="orderTopup" class="topup-order nx-tint" :class="{ 'is-done': topupCovered }" role="status">
        <view class="topup-order__t"><view class="topup-order__dot" aria-hidden="true" /><text>{{ topupCovered ? payCopy.topupDone : orderTopup.orderNo ? payCopy.topupFor : payCopy.topupForPurchase }}</text></view>
        <text v-if="orderTopupLeft !== null && orderTopupLeft > 0" class="topup-order__d"><template v-if="trialReturn && orderTopupLeft < 0.01">{{ trialCopy.coShortTiny }}</template><template v-else>{{ fillCopy(payCopy.topupNeed, { name: orderTopup.name }) }}<text class="topup-order__b">{{ formatGroupedAmount(orderTopupLeft, shortfallPrecision) }}{{ '\u00A0' }}USDT</text>{{ orderTopup.orderNo ? payCopy.topupNeedTail : payCopy.topupNeedTailPurchaseShort }}</template></text>
        <text v-else-if="topupCovered" class="topup-order__d">{{ fillCopy(orderTopup.orderNo ? payCopy.topupEnough : payCopy.topupEnoughPurchase, { amt: formatGroupedAmount(app.user.usdtBalance) }) }}</text>
        <view v-if="!topupCovered && orderTopup.orderNo && orderCloseLeft !== null" class="topup-order__cd">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
          <text>{{ fillCopy(payCopy.topupCloses, { t: orderCloseLeft }) }}</text>
        </view>
      </view>

      <DepositBankPane v-if="bankMode" ref="bankPane" />
      <view v-else class="topup-home">
        <text class="topup-sec">{{ t.wallet.chooseMethod }}</text>
        <!-- Whole-card entries (04 §4.4: a tap goes straight to the next step, nothing is preselected). -->
        <view class="topup-chan" :class="{ 'topup-chan--one': bankHidden }">
          <view v-if="!bankHidden" class="topup-chan__c" role="link" tabindex="0" @click="openBank" @keydown.enter.prevent="openBank">
            <view class="topup-chan__ic"><NxObjectIcon kind="bank-card" /></view>
            <view class="topup-chan__body">
              <text class="topup-chan__t">{{ t.bankPane.segBank }}</text>
              <text class="topup-chan__d">{{ t.topupFlow.bankDesc }}</text>
              <view class="topup-chan__tags"><NxTag v-if="bankOrderInProgress" tone="warning" wrap :label="t.topupFlow.bankOrderOpen" /><NxTag label="VND" /></view>
            </view>
            <svg class="topup-chan__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view class="topup-chan__c" role="link" tabindex="0" @click="openUsdt" @keydown.enter.prevent="openUsdt">
            <view class="topup-chan__ic"><UsdtCoin /></view>
            <view class="topup-chan__body">
              <text class="topup-chan__t">{{ t.topupChrome.segUsdt }}</text>
              <text class="topup-chan__d">{{ t.topupFlow.usdtDesc }}</text>
              <view class="topup-chan__tags"><NxTag v-for="network in usdtTags" :key="network" :label="network" /></view>
            </view>
            <svg class="topup-chan__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
        <TopupRecentDeposits />
      </view>
      <view :style="{ height: orderFunded || trialFunded || bankAction ? (bankAction?.note ? '144px' : '120px') : '40px' }" />
      </template>
    </view>
    <!-- The page's main action sits in the thumb zone (DS-30): back to the order once it is covered, otherwise the bank pane's create action. -->
    <template #pageFixed>
      <!-- One primary per state; a disabled one carries its reason above it (03 §3.1, 04.0). -->
      <view v-if="orderBar" class="topup-sticky nx-glass-bar" :class="{ 'topup-sticky--note': orderBar.note }">
        <text v-if="orderBar.note" class="nx-tray-note">{{ orderBar.note }}</text>
        <NxButton class="topup-sticky__btn" variant="primary" :label="orderBar.label" :disabled="!orderBar.enabled" @click="orderBar.run()" />
      </view>
      <view v-else-if="orderFunded || trialFunded" class="topup-sticky nx-glass-bar"><NxButton class="topup-sticky__btn" variant="primary" :label="payCopy.backToPay" :busy="returningToTrial" @click="backToOrder" /></view>
      <view v-else-if="bankAction" class="topup-sticky nx-glass-bar" :class="{ 'topup-sticky--note': bankAction.note }">
        <text v-if="bankAction.note" class="nx-tray-note" role="status">{{ bankAction.note }}</text>
        <NxButton v-if="bankSecondary" :class="['topup-sticky__btn', bankSecondary.className]" variant="secondary" :label="bankSecondary.label" @click="bankSecondary.run()" />
        <NxButton :class="['topup-sticky__btn', bankAction.className]" variant="primary" :label="bankAction.label" :disabled="!bankAction.enabled" @click="bankAction.run()">
          <view class="topup-sticky__label">
            <view v-if="bankAction.busy" class="topup-sticky__spin" />
            <text>{{ bankAction.label }}</text>
            <svg v-if="bankAction.external" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </view>
        </NxButton>
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { ref, nextTick, computed, watch } from "vue";
import { onBackPress, onHide, onLoad, onReady, onShow, onUnload } from "@dcloudio/uni-app";
import { takeNavigationParameters, navTo, navReplace, navBack } from "@/lib/route";
import { checkTrialTopup, clearTrialTopup, markTrialTopupCheckout, readTrialTopup, trialTopupCheckoutHref } from "@/lib/trial-topup-return";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import NxButton from "@/components/ui/nx-button.vue";
import { useApp } from "@/store/app";
import { useLocaleStore } from "@/store/locale";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { purchasePaymentCopy, fillCopy } from "@/lib/purchase-payment-copy";
import { formatGroupedAmount } from "@/lib/amount-display";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import TopupRecentDeposits from "@/components/me/topup-recent-deposits.vue";
import DepositBankPane from "@/components/me/deposit-bank-pane.vue";
import OrderUsdtTopup from "@/components/me/order-usdt-topup.vue";
import { useT } from "@/i18n/use-t";
import { cregisDepositApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { useDeposits } from "@/store/deposits";
import { useAuth } from "@/store/auth";
import { useBankChannelHidden } from "@/composables/use-bank-channel";
import { takePendingTopupChannel, topupContextQuery, withTopupContext } from "@/lib/topup-context";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { findResumablePaymentIntent } from "@/lib/hosted-payment";
import { orderTopupNetwork, type OrderTopupIntent, type OrderTopupNetwork } from "@/api/purchase-payment-api";
import { replaceWithOrder, usePurchasePayment } from "@/store/purchase-payment";
import { toast } from "@/store/ui";
import { useTrialPurchaseCopy } from "@/i18n/trial-purchase";
import { useDialogBackHeld } from "@/composables/use-dialog-a11y";
import { USDT_DEPOSIT_NETWORKS, usdtDepositNetwork, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";

// ── Home or bank mode (the bank channel stays on this page so its bottom-bar actions keep working) ──
const bankMode = ref(false);
// Entered from the home's bank card: the header back (and the system back) returns to the home instead of leaving.
const bankFromHome = ref(false);
const trialTopupId = ref<string | null>(null);
onLoad((query) => {
  const pending = takeNavigationParameters('/pages/me/wallet-topup', ['orderNo', 'trialTopup']);
  const network = orderTopupNetwork(query?.network ?? pending.get('network'));
  const orderNo = pending.get('orderNo') ?? query?.orderNo ?? null;
  if (orderNo && network) {
    orderNet.value = { orderNo, network, name: query?.name ?? pending.get('name') ?? '' };
    return;
  }
  // A valid channel goes straight to it (04 §4.4): bank opens the bank mode while the channel is not hidden (a hidden
  // bank falls back to USDT, PRD §9.2.1); crypto opens the USDT network page once this page is ready, so back returns here.
  const channel = query?.channel ?? pending.get('channel');
  if (channel === 'bank' && !bankHidden.value) bankMode.value = true;
  usdtOnReady = channel === 'crypto' || (channel === 'bank' && bankHidden.value);
  trialTopupId.value = pending.get('trialTopup') ?? query?.trialTopup ?? null;
  const contextSource = Object.fromEntries(['orderNo', 'amount', 'shortfall', 'name', 'deadline'].map(key => [key, pending.get(key) ?? query?.[key]]));
  homeContext.value = topupContextQuery(trialTopupId.value ? { trialTopup: trialTopupId.value } : contextSource);
  if (trialTopupId.value) return;
  const amount = Number(query?.amount ?? pending.get('amount'));
  const deadline = Number(query?.deadline ?? pending.get('deadline'));
  const candidate = Number(query?.shortfall ?? pending.get('shortfall'));
  const shortfall = Number.isFinite(candidate) && candidate > 0 ? candidate : null;
  if (Number.isFinite(amount) && amount > 0 && (orderNo || shortfall !== null)) {
    ordinaryTopup.value = {
      orderNo, amount, shortfall, name: query?.name ?? pending.get('name') ?? '',
      deadlineAt: Number.isFinite(deadline) && deadline > 0 ? deadline : null,
    };
  }
});
const app = useApp();
const orderNet = ref<{ orderNo: string; network: OrderTopupNetwork; name: string } | null>(null);
const topupVisible = ref(false);
onShow(() => { topupVisible.value = true; });
onHide(() => { topupVisible.value = false; });
const orderPane = ref<InstanceType<typeof OrderUsdtTopup> | null>(null);
const orderBar = computed(() => orderNet.value ? orderPane.value?.barAction ?? null : null);
let navigatingOrder = false;
function orderHref() { return `/pages/store/order-detail?id=${encodeURIComponent(orderNet.value!.orderNo)}`; }
async function payOrder() {
  if (!orderNet.value || navigatingOrder) return;
  navigatingOrder = true;
  try { await navTo(`${orderHref()}&pay=1&topupNetwork=${orderNet.value.network}`); }
  finally { navigatingOrder = false; }
}
function openIntent(intent: OrderTopupIntent) {
  if (orderNet.value) usePurchasePayment().openOrderTopupIntent(orderNet.value.orderNo, orderNet.value.name, intent);
}
function openOrder() { if (orderNet.value) void navTo(orderHref()); }
function returnToOrder() { if (orderNet.value) void replaceWithOrder(orderHref()); }
function openSupport() { void navTo('/pages/support/messages'); }
const payCopy = computed(() => purchasePaymentCopy(locale.code));
const trialCopy = useTrialPurchaseCopy();
const ordinaryTopup = ref<{ orderNo: string | null; amount: number; shortfall: number | null; name: string; deadlineAt: number | null } | null>(null);
const trialReturn = computed(() => sessionReady.value ? readTrialTopup(app.accountKey, trialTopupId.value) : null);
const trialReview = ref<{ scope: string; amountUSD: number } | null>(null);
const orderTopup = computed(() => {
  const target = trialReturn.value;
  const review = trialReview.value;
  if (!target) return ordinaryTopup.value;
  return review && review.scope === trialFundingScope.value
    ? { orderNo: null, amount: review.amountUSD, shortfall: null, name: target.productName, deadlineAt: null } : null;
});
let trialFundingRead: Promise<boolean> | null = null;
const returningToTrial = ref(false);
let forwardingTrialReturn = false;
// #ifdef APP-PLUS
onUnload(() => {
  if (!forwardingTrialReturn) clearTrialTopup(app.accountKey, trialTopupId.value);
});
// #endif
const trialFundingScope = computed(() => {
  const target = trialReturn.value;
  return target ? `${app.accountBindingEpoch}:${target.id}` : "";
});
function refreshTrialFunding(): Promise<boolean> {
  const target = trialReturn.value, scope = trialFundingScope.value;
  if (!target || !scope || !topupVisible.value || !foregroundReadAllowed()) return Promise.resolve(false);
  if (trialFundingRead) return trialFundingRead;
  const current = () => topupVisible.value && scope === trialFundingScope.value && !!readTrialTopup(target.accountKey, target.id);
  const read = Promise.all([
    checkTrialTopup(target),
    app.refreshRemoteFleet(app.captureRemoteAccountRequest(), { coalesce: true }),
  ])
    .then(async ([review, walletReady]) => {
      if (!current()) return false;
      if (review.status === "redirect") {
        trialReview.value = null;
        clearTrialTopup(target.accountKey, target.id);
        await navReplace(review.href);
        return false;
      }
      trialReview.value = walletReady ? { scope, amountUSD: review.amountUSD } : null;
      return walletReady;
    })
    .catch(() => { if (current()) trialReview.value = null; return false; })
    .finally(() => { if (trialFundingRead === read) trialFundingRead = null; });
  trialFundingRead = read;
  return read;
}
const topupNow = ref(Date.now());
useVisibleInterval(() => { if (orderTopup.value) topupNow.value = Date.now(); }, 1000);
const balanceKnown = computed(() => Number.isFinite(app.user.usdtBalance) && app.remoteFleetHasSnapshot);
const orderTopupLeft = computed(() => {
  const topup = orderTopup.value;
  if (!topup) return null;
  if (trialReturn.value) return balanceKnown.value
    ? Math.max(0, Math.round(topup.amount * 1_000_000) - Math.round(app.user.usdtBalance * 1_000_000)) / 1_000_000 : null;
  return balanceKnown.value ? Math.max(0, topup.amount - app.user.usdtBalance) : topup.shortfall;
});
// With no fresh balance, a carried shortfall larger than the purchase amount includes wallet debt.
const shortfallPrecision = computed(() => {
  const topup = orderTopup.value;
  const includesDebt = balanceKnown.value ? app.user.usdtBalance < 0
    : topup && topup.shortfall !== null && topup.shortfall > topup.amount;
  return includesDebt ? 6 : 2;
});
const topupCovered = computed(() => orderTopupLeft.value === 0);
const orderCloseLeft = computed(() => {
  const left = orderTopup.value?.deadlineAt ? Math.max(0, Math.ceil((orderTopup.value.deadlineAt - topupNow.value) / 1000)) : null;
  return left === null ? null : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
});
const orderFunded = computed(() => !!orderTopup.value?.orderNo && topupCovered.value);
const trialFunded = computed(() => !!trialReturn.value && topupCovered.value);
async function backToOrder() {
  const target = trialReturn.value;
  if (target) {
    if (!trialFunded.value || returningToTrial.value) return;
    const scope = trialFundingScope.value;
    returningToTrial.value = true;
    try {
      if (!await refreshTrialFunding() || scope !== trialFundingScope.value || !trialFunded.value) return;
      if (!markTrialTopupCheckout(target)) {
        toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
        return;
      }
      forwardingTrialReturn = true;
      if (!await navReplace(trialTopupCheckoutHref(target))) forwardingTrialReturn = false;
    } finally {
      returningToTrial.value = false;
    }
    return;
  }
  const orderNo = orderTopup.value?.orderNo;
  if (orderNo && orderFunded.value) void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}&pay=1`);
}
function openBank() {
  bankMode.value = true;
  bankFromHome.value = true;
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function leaveBank() {
  bankMode.value = false;
  bankFromHome.value = false;
}
// The USDT pages carry the purchase / order / trial context, so their way back to this page or the bank channel keeps it.
function openUsdt() { void navTo(withTopupContext("/pages/me/usdt-topup", homeContext.value)); }
const homeContext = ref("");
let usdtOnReady = false;
onReady(() => { if (usdtOnReady && !orderNet.value) openUsdt(); });
// A USDT sub-page's 改用银行卡支付 comes back here and opens the bank channel.
onShow(() => { if (takePendingTopupChannel() === 'bank' && !orderNet.value && !bankHidden.value) openBank(); });
const backHeld = useDialogBackHeld();
onBackPress((event) => {
  if (event.from !== "backbutton" || backHeld(event)) return false;
  if (bankFromHome.value) {
    leaveBank();
    return true;
  }
  // #ifdef APP-PLUS
  // This hook takes the system back from the header's own handler: keep its fallback when the page has no back stack.
  if (getCurrentPages().length === 1) {
    navBack("/pages/me/me");
    return true;
  }
  // #endif
  return false;
});

const t = useT();
const locale = useLocaleStore();
const dep = useDeposits();
const auth = useAuth();
const sessionReady = computed(() => {
  void app.accountBindingEpoch;
  return binarySessionReady({
    remote: remoteApiEnabled,
    authenticated: auth.isAuthenticated,
    accountId: auth.accountId,
    appAccountKey: app.accountKey,
    sessionUserId: sessionVault.read()?.user.userId ?? null,
  });
});
watch([trialFundingScope, topupVisible, foregroundReadAllowed], ([scope, visible, allowed]) => {
  if (scope && visible && allowed) void refreshTrialFunding();
}, { immediate: true, flush: "post" });
// The interval ticks synchronously when the target becomes available during account binding.
useVisibleInterval(() => { void nextTick(refreshTrialFunding); }, 10_000, () => !!trialFundingScope.value);
watch(() => dep.records.filter(record => record.status === "credited").map(record => record.depositId).join("|"),
  () => { void refreshTrialFunding(); });
const { bankHidden, bankOrdersRead } = useBankChannelHidden();
// A bank payment order this account can resume: the home's bank card says so (hd-design-topup2 §3.1).
const bankOrderInProgress = computed(() => !!findResumablePaymentIntent(dep.intents));
// Entering from 「去充值」 (a purchase, order or trial top-up) with a bank order this account can resume opens the bank
// mode with that order once the bank orders are read (hd-design-topup2 §3.1); back still returns to the home.
let resumeChecked = false;
function resumeBankOrder() {
  if (resumeChecked || !bankOrdersRead.value || orderNet.value || !homeContext.value) return;
  resumeChecked = true;
  if (bankOrderInProgress.value && !bankMode.value) openBank();
}
watch([bankOrdersRead, bankOrderInProgress], resumeBankOrder);
onReady(resumeBankOrder);

// The USDT card's network tags (read-only policy): the open networks; until read, or when the read fails, the fixed list.
const usdtTags = ref<UsdtDepositNetwork[]>(USDT_DEPOSIT_NETWORKS);
async function loadUsdtTags(): Promise<void> {
  if (!sessionReady.value || orderNet.value || !remoteApiEnabled) return;
  const account = app.accountKey;
  try {
    const rows = await cregisDepositApi.policy();
    if (account !== app.accountKey) return;
    usdtTags.value = USDT_DEPOSIT_NETWORKS.filter(network => rows.some(row => row.enabled && usdtDepositNetwork(row.network) === network));
  } catch {
    // The fixed list stays; the network page has its own read and recovery.
  }
}
watch([sessionReady, () => app.accountKey], ([ready]) => { usdtTags.value = USDT_DEPOSIT_NETWORKS; if (ready) void loadUsdtTags(); });
onShow(() => { void loadUsdtTags(); });
// The bank pane owns the create flow; the page only renders its action in the fixed bottom bar.
const bankPane = ref<InstanceType<typeof DepositBankPane> | null>(null);
const bankAction = computed(() => bankMode.value ? bankPane.value?.primaryAction ?? null : null);
const bankSecondary = computed(() => bankMode.value ? bankPane.value?.secondaryAction ?? null : null);
const bankOrderOpen = computed(() => bankMode.value && !!bankPane.value && bankPane.value.paneView !== "form");
// An open bank order stays on screen; otherwise a hidden bank channel hands back to the home.
// An entry straight into the bank channel (channel=bank) falls back to USDT (PRD §9.2.1).
watch([bankHidden, bankOrderOpen], ([hidden, open]) => {
  if (!hidden || open || !bankMode.value) return;
  const direct = !bankFromHome.value;
  leaveBank();
  if (direct) openUsdt();
}, { immediate: true });

</script>
<style scoped>
/* The order card keeps its corner hue as one uniform tint (.nx-tint): amber while short, brand once covered. */
.topup-order { --nx-tint: var(--v5-warning); margin: 0 16px 16px; padding: var(--v5-space-4); border-radius: var(--ui-radius-surface); }
.topup-order.is-done { --nx-tint: var(--v5-brand); }
.topup-order__t { display: flex; align-items: center; gap: var(--v5-space-2); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color: var(--v5-ink); }
.topup-order__dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--v5-warning); }
.topup-order.is-done .topup-order__dot { background: var(--v5-brand); }
.topup-order__d { display: block; margin-top: 6px; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.topup-order__b { font-weight: 500; color: var(--v5-ink); }
.topup-order__cd { display: flex; align-items: center; gap: 6px; margin-top: var(--v5-space-2); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.topup-sticky { position: absolute; z-index: 36; display: flex; }
.topup-sticky__btn { display: flex; flex: 1 1 0; }
.topup-sticky--note { flex-direction: column; align-items: stretch; }
.topup-order-clear { height: calc(var(--nx-tray-clearance) + 40px); }
.topup-sticky__label { display: inline-flex; align-items: center; gap: 8px; }
.topup-sticky__spin { width: 16px; height: 16px; flex: none; box-sizing: border-box; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 30%, transparent); border-top-color: currentColor; animation: spin 1s linear infinite; }
/* 充值首页 (boards 01, 02): 区块标题 then two equal solid channel cards (01 §1.1.2 纯色; 04.0 two items: two equal columns). */
.topup-home { padding: 0 16px; }
.topup-sec { display: block; margin: 4px 0 12px; color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.topup-chan { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-space-card-gap, 12px); }
.topup-chan__c { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 148px; padding: 16px; box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); cursor: pointer; -webkit-tap-highlight-color: transparent; }
/* Cards never scale on press (07 §7.1.1); the surface steps one level instead. */
.topup-chan__c:active { background: var(--v5-surface-2); }
.topup-chan__c:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.topup-chan__ic { flex: none; width: 44px; height: 44px; }
.topup-chan__body { flex: 1; display: flex; flex-direction: column; min-width: 0; margin-top: 12px; }
/* Long languages wrap inside the card instead of running out of it; the tags stay pinned to the bottom. */
.topup-chan__t { padding-right: 8px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); overflow-wrap: break-word; }
.topup-chan__d { margin-top: 4px; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.topup-chan__tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 12px; }
.topup-chan__chev, .topup-chan__c > .nx-native-svg { position: absolute; top: 16px; right: 14px; color: var(--v5-ink-4); }
/* One channel left (bank hidden): a full-width horizontal strip (04.0 只有 1 项用整宽横条), › centred on the right. */
.topup-chan--one { grid-template-columns: minmax(0, 1fr); }
.topup-chan--one .topup-chan__c { flex-direction: row; align-items: center; gap: 16px; min-height: 0; }
.topup-chan--one .topup-chan__body { margin-top: 0; }
.topup-chan--one .topup-chan__tags { margin-top: 0; padding-top: 8px; }
.topup-chan--one .topup-chan__chev, .topup-chan--one .topup-chan__c > .nx-native-svg { position: static; flex: none; }
@media (prefers-reduced-motion: reduce) { .topup-sticky__spin { animation-duration: 2s; } }
</style>
