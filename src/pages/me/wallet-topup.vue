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
      <SubPageHeader back="/pages/me/me" :title="orderNet ? payCopy.topupFor : bankMode ? t.topupFlow.bankTitle : t.me.topup" :back-action="bankFromHome ? leaveBank : undefined" plain />

      <!-- An ordinary order paid with USDT (plan C.2): the network is fixed by the payment sheet, so no channel choice or bank pane. -->
      <template v-if="orderNet">
        <OrderUsdtTopup ref="orderPane" :order-no="orderNet.orderNo" :network="orderNet.network" :name="orderNet.name" :visible="topupVisible"
          @pay="payOrder" @open-intent="openIntent" @view-order="openOrder" @support="openSupport" @disabled="returnToOrder" @return-order="returnToOrder" @choose-method="returnToPaymentMethods" />
        <view class="topup-order-clear" />
      </template>
      <template v-else>

      <!-- Topping up for a purchase: the shared banner, also on the USDT network and address pages (TopupOrderBanner). -->
      <TopupOrderBanner :state="topupReturn" />

      <DepositBankPane v-if="bankMode" ref="bankPane" :visible="topupVisible" :original-intent-no="originalIntentNo" v-bind="bankCashierProps"
        @hosted-open="rememberHostedIntent" @clear-hosted-return="clearHostedIntent" />
      <view v-else class="topup-home">
        <!-- Every channel confirmed closed (boards A03, A03b, A03c): the choice becomes one in-card empty state (03 §3.4 空数据),
             recent deposits stay. A bank create whose result is unknown keeps its own row into the bank pane's original-key
             check (A03c). Support is the bottom action, or an in-card link while 返回继续支付 holds the bottom (A03b). -->
        <template v-if="noChannel">
          <view class="topup-none" role="status">
            <view class="topup-none__ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="m5.7 5.7 12.6 12.6" /></svg></view>
            <text class="topup-none__t" tabindex="-1">{{ t.topupFlow.noMethodTitle }}</text>
            <NxButton v-if="supportInCard" class="topup-none__link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupportAction" @click="openSupport" />
          </view>
          <view v-if="bankRecoveryOnly" class="topup-orig">
            <NxListRow :title="t.topupFlow.pendingBankTopup" :subtitle="bankCreateAmount" :aria-label="bankCreateAmount ? `${t.topupFlow.pendingBankTopup}, ${bankCreateAmount}` : t.topupFlow.pendingBankTopup" @click="openBank">
              <template #leading><NxObjectIcon kind="bank-card" /></template>
            </NxListRow>
          </view>
        </template>
        <template v-else>
        <text class="topup-sec">{{ t.wallet.chooseMethod }}</text>
        <!-- Whole-card entries (04 §4.4: a tap goes straight to the next step, nothing is preselected). -->
        <view class="topup-chan" :class="{ 'topup-chan--one': bankHidden || usdtClosed }">
          <view v-if="!bankHidden" class="topup-chan__c" role="link" tabindex="0" @click="selectBank" @keydown.enter.prevent="selectBank">
            <view class="topup-chan__ic"><NxObjectIcon kind="bank-card" /></view>
            <view class="topup-chan__body">
              <text class="topup-chan__t">{{ t.bankPane.segBank }}</text>
              <text class="topup-chan__d">{{ t.topupFlow.bankDesc }}</text>
              <view class="topup-chan__tags"><NxTag v-if="bankOrderInProgress" tone="warning" wrap :label="t.topupFlow.bankOrderOpen" /><NxTag label="VND" /></view>
            </view>
            <svg class="topup-chan__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view v-if="!usdtClosed" class="topup-chan__c" role="link" :tabindex="usdtDeniedText ? -1 : 0" :aria-disabled="usdtDeniedText ? 'true' : undefined" :aria-describedby="usdtDeniedText ? 'topup-usdt-denied' : undefined" @click="openUsdt" @keydown.enter.prevent="openUsdt">
            <view class="topup-chan__ic"><UsdtCoin /></view>
            <view class="topup-chan__body">
              <text class="topup-chan__t">{{ t.topupChrome.segUsdt }}</text>
              <text class="topup-chan__d">{{ t.topupFlow.usdtDesc }}</text>
              <!-- A refused policy read (R4) is not "暂未开放": the result in the tag's place; the card no longer opens anything. -->
              <text v-if="usdtDeniedText" id="topup-usdt-denied" class="topup-chan__why" role="status">{{ usdtDeniedText }}</text>
              <!-- Policy read in flight (A04): two still tag-sized placeholders; a failed read shows no tag and recovers on its own (A05). -->
              <view v-else-if="topupChannels.read === 'loading' && remoteApiEnabled" class="topup-chan__tags" aria-hidden="true"><view class="topup-chan__tag-sk" /><view class="topup-chan__tag-sk" /></view>
              <view v-else class="topup-chan__tags"><NxTag v-for="network in usdtTags" :key="network" :label="network" /></view>
            </view>
            <svg v-if="!usdtDeniedText" class="topup-chan__chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
        </template>
        <TopupRecentDeposits />
      </view>
      <view :style="{ height: orderFunded || trialFunded || purchaseFunded || bankAction || supportBar ? (bankAction?.note ? '144px' : '120px') : '40px' }" />
      </template>
    </view>
    <!-- The page's main action sits in the thumb zone (DS-30): back to the order once it is covered, otherwise the bank pane's create action. -->
    <template #pageFixed>
      <!-- One primary per state; a disabled one carries its reason above it (03 §3.1, 04.0). -->
      <view v-if="orderBar" class="topup-sticky nx-glass-bar" :class="{ 'topup-sticky--note': orderBar.note }">
        <text v-if="orderBar.note" id="topup-order-note" class="nx-tray-note" role="status">{{ orderBar.note }}</text>
        <NxButton class="topup-sticky__btn" variant="primary" :label="orderBar.label" :disabled="!orderBar.enabled" :aria-describedby="orderBar.note ? 'topup-order-note' : undefined" @click="orderBar.run()" />
      </view>
      <view v-else-if="orderFunded || trialFunded || purchaseFunded" class="topup-sticky nx-glass-bar"><NxButton class="topup-sticky__btn" variant="primary" :label="payCopy.backToPay" :busy="returningToTrial" @click="backToOrder" /></view>
      <view v-else-if="bankAction" class="topup-sticky nx-glass-bar" :class="{ 'topup-sticky--note': bankAction.note }">
        <text v-if="bankAction.note" id="topup-bank-note" class="nx-tray-note" role="status">{{ bankAction.note }}</text>
        <NxButton v-if="bankSecondary" :class="['topup-sticky__btn', bankSecondary.className]" variant="secondary" :label="bankSecondary.label" @click="bankSecondary.run()" />
        <!-- A grey action's screen-reader description is its reason above it, then the pane's result when it names one (03 §3.1). -->
        <NxButton :class="['topup-sticky__btn', bankAction.className]" variant="primary" :label="bankAction.label" :disabled="!bankAction.enabled" :busy="bankAction.busy"
          :aria-describedby="bankAction.enabled ? undefined : [bankAction.note ? 'topup-bank-note' : '', bankAction.describedBy ?? ''].filter(Boolean).join(' ') || undefined"
          @click="bankAction.run()">
          <view class="topup-sticky__label">
            <text>{{ bankAction.label }}</text>
            <svg v-if="bankAction.external" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
          </view>
        </NxButton>
      </view>
      <!-- No channel left (A03, A03c): support is the way forward (04 §4.4), a single floating primary (04.0). -->
      <view v-else-if="supportBar" class="topup-sticky nx-glass-bar"><NxButton class="topup-sticky__btn" variant="primary" :label="t.help.contactSupportAction" @click="openSupport" /></view>
      <!-- #ifdef APP-PLUS -->
      <BankCashier v-if="bankCashierOpen" :copy="payCopy" :status-bar="cashierStatusBar" :time-left="bankPane?.cashierTimeLeft ?? null"
        :can-save-cashier-image="bankCashierLoaded" :saving-qr="savingQr"
        @close="askToLeaveBankCashier" @save="saveQr" @paid="confirmBankCashierPayment" />
      <NxNoticeDialog v-if="bankCashierLeaving" :open="true" :title="payCopy.leaveTitle" :body="payCopy.leaveBody"
        :primary="payCopy.continuePay" :secondary="payCopy.leave" :disabled="!bankPane?.hostedCanResume"
        @primary="continueBankCashier" @secondary="dismissBankCashier" />
      <!-- #endif -->
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useOrders } from "@/store/orders";
import { ref, computed, watch, nextTick } from "vue";
import { onBackPress, onHide, onLoad, onReady, onShow, onUnload } from "@dcloudio/uni-app";
import { takeNavigationParameters, navTo, navBack, rememberReturnFocus, restoreReturnFocus } from "@/lib/route";
import { clearTrialTopup } from "@/lib/trial-topup-return";
import NxButton from "@/components/ui/nx-button.vue";
import { useApp } from "@/store/app";
import { useLocaleStore } from "@/store/locale";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxListRow from "@/components/ui/nx-list-row.vue";
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import TopupRecentDeposits from "@/components/me/topup-recent-deposits.vue";
import TopupOrderBanner from "@/components/me/topup-order-banner.vue";
import { useTopupReturn } from "@/composables/use-topup-return";
import DepositBankPane from "@/components/me/deposit-bank-pane.vue";
import OrderUsdtTopup from "@/components/me/order-usdt-topup.vue";
import { useT } from "@/i18n/use-t";
import { geoPolicyErrorKind, geoPolicyUserMessage } from "@/api/geo-policy-error";
import { remoteApiEnabled } from "@/api/runtime";
import { useDeposits } from "@/store/deposits";
import { useFx } from "@/store/fx";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { useBankChannelHidden } from "@/composables/use-bank-channel";
import { takePendingTopupChannel, takeTopupEntry, topupContextQuery, withTopupContext } from "@/lib/topup-context";
import { depositNetworkState, readAddressConsent, readDepositPolicy, useDepositPolicyRecovery, usdtDepositClosed, usdtDepositReadIncomplete } from "@/lib/usdt-address-access";
import { clearVietQrHostedReturn, readVietQrHostedReturn, recordVietQrHostedReturn } from "@/lib/vietqr-hosted-return";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { findResumablePaymentIntent } from "@/lib/hosted-payment";
import { orderTopupNetwork, type OrderTopupIntent, type OrderTopupNetwork } from "@/api/purchase-payment-api";
import { replaceWithOrder, usePurchasePayment, type OrderTopupPaymentAccess } from "@/store/purchase-payment";
import { useDialogA11y, useDialogBackHeld } from "@/composables/use-dialog-a11y";
import { USDT_DEPOSIT_NETWORKS } from "@/lib/usdt-deposit-display";
// #ifdef APP-PLUS
import BankCashier from "@/components/bank-cashier.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import { useCashierPhoto } from "@/composables/use-cashier-photo";
import { toast } from "@/store/ui";
import { closeNativeCashierView, createNativeCashierView } from "@/lib/native-cashier";
// #endif

// ── Home or bank mode (the bank channel stays on this page so its bottom-bar actions keep working) ──
const bankMode = ref(false);
// Entered from the home's bank card: the header back (and the system back) returns to the home instead of leaving.
const bankFromHome = ref(false);
const originalIntentNo = ref<string>();
let historyCheckedFor = "";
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
  // 去充值 with a network fixed by the payment sheet (B157): forward to it once, only for the sheet's own entry token.
  if (network && takeTopupEntry(query?.entry ?? pending.get('entry'))) {
    entryNetwork = network;
    resumeChecked = true;
  }
  const channel = query?.channel ?? pending.get('channel');
  if (channel === 'bank' && !bankHidden.value) bankMode.value = true;
  usdtOnReady = channel === 'crypto' || (channel === 'bank' && bankHidden.value);
  // orderNo and trialTopup prefer the hidden navigation parameters, the other keys the query.
  topupReturn.load((key) => key === 'orderNo' || key === 'trialTopup' ? pending.get(key) ?? query?.[key] : query?.[key] ?? pending.get(key));
  const contextSource = Object.fromEntries(['orderNo', 'amount', 'shortfall', 'name', 'deadline'].map(key => [key, pending.get(key) ?? query?.[key]]));
  homeContext.value = topupContextQuery(trialTopupId.value ? { trialTopup: trialTopupId.value } : contextSource);
});
const app = useApp();
const orderNet = ref<{ orderNo: string; network: OrderTopupNetwork; name: string } | null>(null);
const topupVisible = ref(false);
// Back from the USDT pages (B03: they leave on their own once every network is closed): focus returns to the USDT card,
// else to the first channel card still open, else to the empty state's title (03 §3.5, DS-A13), as the withdraw methods do.
onShow(() => { topupVisible.value = true; restoreReturnFocus(".topup-home :is(.topup-chan__c:not([aria-disabled='true']), .topup-none__t)"); });
onHide(() => { topupVisible.value = false; });
onUnload(() => { topupVisible.value = false; });
const orderPane = ref<InstanceType<typeof OrderUsdtTopup> | null>(null);
const orderBar = computed(() => orderNet.value ? orderPane.value?.barAction ?? null : null);
let navigatingOrder = false;
const orders = useOrders();
function orderHref() { return `/pages/store/order-detail?id=${encodeURIComponent(orderNet.value!.orderNo)}`; }
async function payOrder() {
  if (!orderNet.value || navigatingOrder) return;
  if (orders.remoteListDenied) { returnToOrder(); return; }
  navigatingOrder = true;
  try { await navTo(`${orderHref()}&pay=1&topupNetwork=${orderNet.value.network}`); }
  finally { navigatingOrder = false; }
}
function openIntent(intent: OrderTopupIntent, access: OrderTopupPaymentAccess) {
  if (orderNet.value && orders.remoteListDenied) { returnToOrder(); return; }
  if (orderNet.value) usePurchasePayment().openOrderTopupIntent(orderNet.value.orderNo, orderNet.value.name, intent, access, orderNet.value.network);
}
function openOrder() { if (orderNet.value) void navTo(orderHref()); }
function returnToOrder() { if (orderNet.value) void replaceWithOrder(orderHref()); }
function returnToPaymentMethods() { if (orderNet.value) void replaceWithOrder(orderHref(), true); }
function openSupport() { void navTo('/pages/support/messages'); }
const payCopy = computed(() => purchasePaymentCopy(locale.code));
// The purchase / order / trial banner and 「返回继续支付」, shared with the USDT sub-pages that carry this page's context.
const topupReturn = useTopupReturn();
const { sessionReady, trialTopupId, orderFunded, trialFunded, purchaseFunded, returningToTrial, backToOrder } = topupReturn;
// #ifdef APP-PLUS
onUnload(() => {
  if (!topupReturn.forwarding() && !topupReturn.trialFundingDenied.value) clearTrialTopup(app.accountKey, trialTopupId.value);
});
// #endif
function openBank() {
  bankMode.value = true;
  bankFromHome.value = true;
  uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
function selectBank() {
  topupReturn.cancelTrialPayment();
  openBank();
}
function leaveBank() {
  clearHostedIntent();
  bankMode.value = false;
  bankFromHome.value = false;
}
// The USDT pages carry the purchase / order / trial context, so their way back to this page or the bank channel keeps it.
function openUsdt() { if (usdtClosed.value || depositPolicy.value.access.status === "denied") return; rememberReturnFocus(); void navTo(withTopupContext("/pages/me/usdt-topup", homeContext.value)); }
const homeContext = ref("");
let usdtOnReady = false;
onReady(() => { if (usdtOnReady && !orderNet.value && !originalIntentNo.value) openUsdt(); });
// The sheet's network: an agreed network whose policy reads open goes to its address page; a closed one leaves the home as
// it is; an unagreed network, or an unread policy, goes to the network page, which opens the confirm for an unagreed one.
let entryNetwork: OrderTopupNetwork | null = null;
async function forwardEntry() {
  const network = entryNetwork;
  entryNetwork = null;
  if (!network || orderNet.value || !sessionReady.value) return;
  const account = app.accountKey, binding = app.accountBindingEpoch;
  // A late policy answer forwards only while this page still shows, in the foreground, for the same account (PRD §9.2).
  const live = () => topupVisible.value && foregroundReadAllowed() && app.accountKey === account && app.accountBindingEpoch === binding;
  if (!live()) return;
  const networkPage = () => navTo(withTopupContext("/pages/me/usdt-topup", homeContext.value, `network=${network}`));
  if (!readAddressConsent(account)[network]) { void networkPage(); return; }
  await readDepositPolicy();
  if (!live() || depositPolicy.value.access.status === "denied") return;
  const state = depositNetworkState(depositPolicy.value, network);
  if (state === "UNKNOWN") void networkPage();
  if (state === "AVAILABLE") void navTo(withTopupContext("/pages/me/usdt-address", homeContext.value, `network=${network}`));
}
onReady(() => { void forwardEntry(); });
// A USDT sub-page's 改用银行卡支付 comes back here and opens the bank channel.
onShow(() => {
  const pending = takePendingTopupChannel();
  if (pending?.channel === 'bank' && !orderNet.value && !bankHidden.value) openBank();
  // A trial 「返回继续支付」 from a USDT sub-page, for this page's own trial return: this page reads the new quote and wallet
  // and forwards to the checkout itself, so its unload keeps the record (review N01).
  if (pending?.channel === 'pay' && pending.trialTopup === trialTopupId.value) {
    void nextTick(() => topupReturn.continueTrialPayment(pending.trialTopup));
  }
  // A trade-in or keep-old-device 「返回继续支付」 from a USDT sub-page: this page goes back one more, to the purchase.
  if (pending?.channel === 'leave') void nextTick(() => navBack("/pages/me/me"));
});
const backHeld = useDialogBackHeld();
onBackPress((event) => {
  if (event.from !== "backbutton" || backHeld(event)) return false;
  // #ifdef APP-PLUS
  if (bankCashierOpen.value) {
    closeBankCashier();
    return true;
  }
  // #endif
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
const bankPane = ref<InstanceType<typeof DepositBankPane> | null>(null);
const bankCashierProps = {
  // #ifdef APP-PLUS
  openCashier: openBankCashier,
  // #endif
};

// #ifdef APP-PLUS
const cashierStatusBar = uni.getSystemInfoSync().statusBarHeight ?? 0;
const bankCashierOpen = ref(false);
const bankCashierLeaving = ref(false);
const bankCashierLoaded = ref(false);
let bankCashierView: PlusWebviewWebviewObject | null = null;
useDialogA11y(bankCashierOpen, ".pp-cashier", closeBankCashier, true, 4);
const { savingQr, saveQr } = useCashierPhoto(
  () => bankCashierOpen.value ? bankCashierView : null, bankCashierLoaded, () => payCopy.value,
);

function openBankCashier(url: string): boolean {
  const cashier = createNativeCashierView(`uvel-allpay-cashier-${Date.now()}`, cashierStatusBar);
  if (!cashier) return false;
  const { view } = cashier;
  bankCashierView = view;
  const showLoadFailure = () => {
    if (bankCashierView !== view) return;
    closeBankCashier();
    toast.error(t.value.bankPane.hostedOpenFailed);
  };
  const setLoaded = (loaded: boolean) => {
    if (bankCashierView === view) bankCashierLoaded.value = loaded;
  };
  try {
    // Allpay's signed checkout link redirects to its Vietnamese cashier.
    view.overrideUrlLoading({ mode: "allow", match: "^https://(s[.]xpay[.]pw|vnm-openapi[.]toppay[.]asia)(:443)?([/?#].*)?$" }, showLoadFailure);
    view.addEventListener("error", showLoadFailure);
    view.addEventListener("loading", () => setLoaded(false));
    view.addEventListener("close", () => setLoaded(false));
    view.addEventListener("loaded", () => setLoaded(view.getURL().startsWith("https://")));
    bankCashierOpen.value = true;
    cashier.load(url);
    return true;
  } catch {
    closeBankCashier();
    return false;
  }
}

function closeBankCashier() {
  const view = bankCashierView;
  bankCashierView = null;
  bankCashierOpen.value = false;
  bankCashierLoaded.value = false;
  if (view) closeNativeCashierView(view);
}

function askToLeaveBankCashier() {
  closeBankCashier();
  bankCashierLeaving.value = true;
}

function dismissBankCashier() {
  closeBankCashier();
  bankCashierLeaving.value = false;
}

function continueBankCashier() {
  if (!bankPane.value?.hostedCanResume) return;
  bankCashierLeaving.value = false;
  bankPane.value.resumeHostedOrder();
}

function confirmBankCashierPayment() {
  closeBankCashier();
  const intentNo = originalIntentNo.value;
  if (intentNo) void dep.refreshRemoteVietQrIntent(intentNo, () => topupVisible.value && bankMode.value, true);
}

onHide(dismissBankCashier);
onUnload(dismissBankCashier);
watch([sessionReady, () => app.accountBindingEpoch], dismissBankCashier);
watch(() => dep.paymentDenial, (denial) => { if (denial) dismissBankCashier(); });
watch([
  () => originalIntentNo.value && dep.currentBankSnapshot(originalIntentNo.value)?.status,
  () => bankPane.value?.cashierTimeLeft,
], ([status, left]) => {
  if ((status && status !== "awaiting_payment") || left === 0) dismissBankCashier();
});
// #endif

function rememberHostedIntent(intentNo: string) {
  recordVietQrHostedReturn(app.accountKey, intentNo, bankFromHome.value);
  dep.requireRemoteVietQrIntentCheck(intentNo);
  originalIntentNo.value = intentNo;
}
function clearHostedIntent() {
  // #ifdef APP-PLUS
  dismissBankCashier();
  // #endif
  originalIntentNo.value = undefined;
  clearVietQrHostedReturn();
}
let resumeChecked = false;
// Resolve the matching history entry before evaluating channel fallback or auto-resuming another order.
watch([sessionReady, () => app.accountKey, topupVisible], ([ready, account, shown], previous) => {
  if (previous && previous[1] !== "default" && previous[1] !== account) {
    leaveBank();
    historyCheckedFor = "";
  }
  if (!shown || !ready || orderNet.value || historyCheckedFor === account) return;
  historyCheckedFor = account;
  const entry = readVietQrHostedReturn(account);
  if (!entry) {
    clearVietQrHostedReturn();
    return;
  }
  originalIntentNo.value = entry.intentNo;
  bankFromHome.value = entry.fromHome;
  bankMode.value = true;
  resumeChecked = true;
  usdtOnReady = false;
  entryNetwork = null;
}, { flush: "post" });
const { bankHidden, bankOrdersRead, bankCreateRecovery } = useBankChannelHidden("pages/me/wallet-topup", {
  active: () => !orderNet.value,
  bankMode: () => bankMode.value,
  originalIntentNo: () => originalIntentNo.value,
  selectedIntentNo: () => bankPane.value?.selectedIntentNo,
  additionalPull: async () => bankPane.value?.pullReceipts() ?? true,
});
// A bank payment order this account can resume: the home's bank card says so (hd-design-topup2 §3.1).
const bankOrderInProgress = computed(() => !dep.paymentDenial && !!findResumablePaymentIntent(dep.intents));
// Entering from 「去充值」 (a purchase, order or trial top-up) with a bank order this account can resume opens the bank
// mode with that order once the bank orders are read (hd-design-topup2 §3.1); back still returns to the home.
function resumeBankOrder() {
  if (resumeChecked || !bankOrdersRead.value || orderNet.value || !homeContext.value) return;
  resumeChecked = true;
  if (bankOrderInProgress.value && !bankMode.value) openBank();
}
watch([bankOrdersRead, bankOrderInProgress], resumeBankOrder);
onReady(resumeBankOrder);

const policyActive = () => sessionReady.value && topupVisible.value && !orderNet.value && !bankMode.value && remoteApiEnabled;
const depositPolicy = useDepositPolicyRecovery(policyActive);
const usdtClosed = computed(() => usdtDepositClosed(depositPolicy.value));
// CHAN-UI: Use topupChannels.allClosed for the approved all-closed result, preserving recent deposits and payment return.
// CHAN-UI: Use topupChannels.read for the approved loading and recovery states inside the existing USDT entry.
// CHAN-UI: An unresolved bank create keeps the current bank entry. Use bankCreateRecovery for the approved original-request entry.
const topupChannels = computed(() => ({
  allClosed: bankHidden.value && usdtClosed.value,
  bankCreateRecovery: bankCreateRecovery.value,
  read: depositPolicy.value.access.status === "pending" ? "loading"
    : depositPolicy.value.access.status !== "ready" || usdtDepositReadIncomplete(depositPolicy.value) ? "failed" : "ready",
}));
defineExpose({ topupChannels });
// Display only: a bank create with an unknown result keeps the bank channel out of allClosed; when the bank channel itself is
// confirmed closed for new top-ups (same facts as bankHidden) and USDT is closed, the home shows the empty state with that
// create's own row instead of a bank card that would offer a new top-up (A03c).
const fx = useFx();
const bankRecoveryOnly = computed(() => usdtClosed.value && bankCreateRecovery.value && bankOrdersRead.value && !bankOrderInProgress.value
  && (remoteApiEnabled ? fx.configReady && !fx.vietQrEnabled : !dep.bankRailAvailable));
const noChannel = computed(() => topupChannels.value.allClosed || bankRecoveryOnly.value);
const bankCreateAmount = computed(() => dep.remoteBankCreateAmount === undefined ? undefined : `${formatTruncatedAmount(dep.remoteBankCreateAmount)}\u00A0USDT`);
// 返回继续支付 keeps the bottom once the purchase is covered; support then moves into the empty card as a text link (A03b).
const supportInCard = computed(() => noChannel.value && (orderFunded.value || trialFunded.value || purchaseFunded.value));
const supportBar = computed(() => noChannel.value && !bankMode.value && !supportInCard.value);
const usdtDeniedText = computed(() => {
  const access = depositPolicy.value.access;
  if (access.status !== "denied") return "";
  return geoPolicyErrorKind(access.cause) === "unavailable" ? t.value.topupChrome.regionUnavailable
    : geoPolicyUserMessage(access.cause, t.value.geoPolicy) || t.value.rewards.readDenied;
});
const usdtTags = computed(() => {
  const { access, rows } = depositPolicy.value;
  if (access.status === "pending") return remoteApiEnabled ? [] : USDT_DEPOSIT_NETWORKS;
  return USDT_DEPOSIT_NETWORKS.filter(network => rows.some(row => row.enabled && row.network === network));
});
watch(policyActive, (active, previous) => { if (active) void readDepositPolicy(previous !== undefined); }, { immediate: true });
// The bank pane owns the create flow; the page only renders its action in the fixed bottom bar.
const bankAction = computed(() => bankMode.value ? bankPane.value?.primaryAction ?? null : null);
const bankSecondary = computed(() => bankMode.value ? bankPane.value?.secondaryAction ?? null : null);
const bankOrderOpen = computed(() => bankMode.value && !!bankPane.value && bankPane.value.paneView !== "form");
// An open bank order stays on screen; otherwise a hidden bank channel hands back to the home.
// An entry straight into the bank channel (channel=bank) falls back to USDT (PRD §9.2.1).
watch([bankHidden, bankOrderOpen], ([hidden, open]) => {
  if (!hidden || open || !bankMode.value || originalIntentNo.value || dep.paymentDenial) return;
  const direct = !bankFromHome.value;
  leaveBank();
  if (direct) openUsdt();
}, { immediate: true });

</script>
<style scoped>
.topup-sticky { position: absolute; z-index: 36; display: flex; }
.topup-sticky__btn { display: flex; flex: 1 1 0; }
.topup-sticky--note { flex-direction: column; align-items: stretch; }
.topup-order-clear { height: calc(var(--nx-tray-clearance) + 40px); }
.topup-sticky__label { display: inline-flex; align-items: center; gap: 8px; }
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
.topup-chan__why { display: block; margin-top: auto; padding-top: 12px; color: var(--v5-ink); font: 500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.topup-chan__tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 12px; }
/* Still placeholder with NxTag's size while the policy is read (03 §3.4 初始加载：保持原结构尺寸). */
.topup-chan__tag-sk { width: 56px; height: 24px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
/* In-card empty state (board A03, approved 04d card state): neutral 44px mark, card title, optional text link (03 §3.9). */
.topup-none { display: flex; flex-direction: column; align-items: center; padding: 28px 20px 24px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); text-align: center; }
.topup-none__ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-ink-2); background: color-mix(in srgb, var(--v5-ink-3) 16%, transparent); }
.topup-none__t { margin-top: 12px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); overflow-wrap: break-word; }
/* Focus lands on the title only by script (tabindex -1, B03); it is not a control, so no focus ring. */
.topup-none__t:focus { outline: none; }
.topup-none__link { margin-top: 16px; }
/* Original-request row (A03c): a list row into the bank pane, not a channel card (03 §3.5 列表行). */
.topup-orig { margin-top: var(--ui-space-card-gap, 12px); overflow: hidden; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.topup-chan__chev, .topup-chan__c > .nx-native-svg { position: absolute; top: 16px; right: 14px; color: var(--v5-ink-4); }
/* One channel left (bank hidden): a full-width horizontal strip (04.0 只有 1 项用整宽横条), › centred on the right. */
.topup-chan--one { grid-template-columns: minmax(0, 1fr); }
.topup-chan--one .topup-chan__c { flex-direction: row; align-items: center; gap: 16px; min-height: 0; }
.topup-chan--one .topup-chan__body { margin-top: 0; }
.topup-chan--one .topup-chan__tags { margin-top: 0; padding-top: 8px; }
.topup-chan--one .topup-chan__chev, .topup-chan--one .topup-chan__c > .nx-native-svg { position: static; flex: none; }
</style>
