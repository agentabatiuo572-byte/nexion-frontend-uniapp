<!--
  OrderUsdtTopup — 为订单充值 with the network fixed by the payment sheet (plan C.2–C.4). The page's question is
  「转多少、转到哪、什么时候能付」: the hero shows the suggested transfer, then one bar for balance → amount due with
  the gap (还差) at its open end; the address card shows the fixed network's QR and full address. Once the balance
  covers the order the address steps aside and the page bar offers 去支付. Blocked, cancelled and paid orders show a
  result head and no transfer or pay entry. The page renders this pane's bar action in its fixed bottom bar (04.0).

-->
<template>
  <view class="out">
    <view class="out-order">
      <text v-if="name" class="out-order__name">{{ name }}</text>
      <view class="out-order__no"><text class="out-order__k">{{ copy.orderNo }}</text><NxCodeValue class="out-order__code" :value="orderNo" :label="copy.orderNo" :copyable="false" /></view>
    </view>

    <view v-if="view === 'loading'" class="out-sk-wrap" role="status" :aria-label="copy.creating">
      <view class="out-sk" style="height: 232px" />
      <view class="out-sk out-sk--next" style="height: 360px" />
    </view>

    <!-- The order read failed: it blocks this page's action, so the reason stays in place; recovery is automatic, no button (03 §3.5.2). -->
    <view v-else-if="view === 'order-error'" class="out-card out-state" role="status">
      <view class="out-state__ic is-warn" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg></view>
      <!-- B08: the original order's data is refused: one line with that result and its next step (a recognised region rule
           replaces it, as the paid head does); the way back to the original order is the bar's 返回订单 (04 §4.0). -->
      <text class="out-state__t">{{ fundingDenied ? fundingDenialMessage : copy.orderErrorTitle }}</text>
      <text v-if="!fundingDenied" class="out-state__d">{{ copy.orderError }}</text>
    </view>

    <!-- The deadline has passed and the order is re-read: no transfer or pay entry, the result follows (plan C.3 截止). -->
    <view v-else-if="view === 'deadline'" class="out-card out-state" role="status">
      <view class="out-state__ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></view>
      <text class="out-state__t">{{ copy.deadlineTitle }}</text>
      <text class="out-state__d">{{ copy.deadlineBody }}</text>
    </view>

    <!-- Blocked, cancelled or paid: one result head (03 §3.6.1), no QR, address or pay entry. -->
    <view v-else-if="head" class="out-result">
      <NxResultHead :tone="head.tone" :icon="head.icon" :title="head.title" :description="head.body" />
      <view v-if="view === 'paid' && read && (read.paidAmountUsdt !== null || read.paidAt)" class="out-card out-facts">
        <view v-if="read.paidAmountUsdt !== null" class="out-fact"><text class="out-fact__k">{{ copy.paidAmount }}</text><text class="out-fact__v out-fact__v--amt">{{ amt(read.paidAmountUsdt) }}<text class="out-unit">{{ USDT }}</text></text></view>
        <view v-if="read.paidAt" class="out-fact"><text class="out-fact__k">{{ copy.paidAt }}</text><text class="out-fact__v tabular-nums">{{ paidAtLabel }}</text></view>
      </view>
    </view>

    <template v-else-if="read">
      <!-- Hero: the amount to send (or, once covered, the amount due) and the balance → due bar. Amber while short, brand once covered (1.1.2). -->
      <view class="out-card out-hero nx-tint" :class="{ 'is-covered': covered }">
        <view v-if="closesIn" class="out-cd"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg><text>{{ fill(copy.topupCloses, { t: closesIn }) }}</text></view>
        <text class="out-hero__lab">{{ covered ? copy.dueLabel : copy.suggest }}</text>
        <view class="out-hero__row">
          <text class="out-hero__amt" :class="amountSize">{{ heroParts.whole }}<text v-if="heroParts.fraction" class="out-hero__frac">.{{ heroParts.fraction }}</text><text class="out-hero__unit">{{ USDT }}</text></text>
          <view v-if="!covered && factsAccess.status === 'ready' && depositPolicy.access.status === 'ready' && !addressDenial" class="out-copy" role="button" tabindex="0" :aria-label="copy.copySuggest" @click="copyText(read.suggestedTransferUsdt, copy.suggestCopied)" @keydown.enter.prevent="copyText(read.suggestedTransferUsdt, copy.suggestCopied)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg>
          </view>
        </view>
        <text v-if="!covered && hasUsdt(read.depositFeeUsdt)" class="out-hero__note">{{ fill(copy.suggestNote, { fee: amt(read.depositFeeUsdt) }) }}</text>
        <text v-if="!covered && minimumFloor" class="out-hero__note">{{ fill(copy.suggestMinNote, { min: amt(read.minDepositUsdt) }) }}</text>

        <view class="out-gauge">
          <view v-if="!covered" class="out-gauge__scale"><text class="out-gauge__k">{{ copy.dueLabel }}</text><text class="out-num">{{ amt(read.amountDueUsdt) }}<text class="out-unit">{{ USDT }}</text></text></view>
          <view class="nx-progress out-gauge__bar" role="progressbar" :aria-label="copy.balanceLabel" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="fillPct">
            <view v-viz-inview class="nx-progress__fill nx-viz-grow" :style="{ width: fillPct + '%' }" />
          </view>
          <view class="out-gauge__legend">
            <view class="out-leg"><view class="out-leg__dot is-fill" aria-hidden="true" /><text class="out-gauge__k">{{ debt ? copy.debtLabel : copy.balanceLabel }}</text><text class="out-num">{{ amt(balanceAbs) }}<text class="out-unit">{{ USDT }}</text></text></view>
            <view v-if="covered" class="out-leg out-leg--end"><NxTag tone="success" :label="copy.enoughLabel" /></view>
            <view v-else-if="suggestDiffers || debt" class="out-leg out-leg--end"><text class="out-gauge__k">{{ copy.leftLabel }}</text><text class="out-num">{{ amt(read.shortfallUsdt) }}<text class="out-unit">{{ USDT }}</text></text><view class="out-leg__dot" aria-hidden="true" /></view>
          </view>
          <text v-if="debt && !covered" class="out-gauge__note">{{ copy.debtIncluded }}</text>
        </view>
        <!-- The independent deposit history read was refused (F09, R4): the arrival line's place says so instead of going blank. -->
        <template v-if="historyDenied">
        <view id="out-history-denied" class="out-latest out-latest--denied" role="status"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg><text>{{ geoPolicyUserMessage(historyDenial, t.geoPolicy) || t.rewards.readDenied }}</text></view>
        <!-- Its way on, a sibling link as on the refused network row (F06). -->
        <view class="out-history-denied__exit"><view class="nx-card-link" role="link" tabindex="0" @click="emit('support')" @keydown.enter.prevent="emit('support')"><text>{{ copy.support }}</text><NxIcon name="chevron-right" class="nx-card-link__chevron" /></view></view>
        </template>
        <view v-else-if="latest" class="out-latest"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg><text>{{ fill(copy.latestIn, { amt: amt(latest), network }) }}</text></view>
      </view>
      <!-- The amounts above are from the last read while this order's facts fail to refresh (R2/R3): one warning line, no button. -->
      <view v-if="factsAccess.status === 'transient' || factsAccess.status === 'limited' || historyFailed && !historyDenied && (latest || dust)" class="out-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>

      <!-- A transfer below the minimum: one line and the next step (plan C.3 低于最低额的转账). -->
      <view v-if="dust && !covered" class="out-dust" role="status">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
        <view class="out-dust__tx">
          <text>{{ fill(copy.dustNote, { amt: amt(dust) }) }}</text>
          <view class="nx-card-link out-dust__link" role="link" tabindex="0" @click="emit('support')" @keydown.enter.prevent="emit('support')"><text>{{ copy.support }}</text><NxIcon name="chevron-right" class="nx-card-link__chevron" /></view>
        </view>
      </view>

      <!-- Not fetched on this device yet (11a): the card says what comes after the fetch; the bar offers 「获取充值地址」, which
           opens the same confirm as the network page (04 §4.4: 为订单充值同样先弹这个确认框). -->
      <view v-if="!covered && !showAddressState" class="out-card out-addr">
        <view class="out-addr__top"><text class="out-addr__t">{{ copy.addrTitle }}</text><NxTag :label="network" /></view>
        <view class="out-state out-state--inline">
          <view class="out-state__ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h.01M18 14h2" /></svg></view>
          <text class="out-state__t">{{ t.topupFlow.orderAddrLockedTitle }}</text>
          <text class="out-state__d">{{ t.topupFlow.orderAddrLockedBody }}</text>
        </view>
      </view>

      <!-- Where to send (11b): the same ticket as the address page — current network, QR, the full address filling each line
           beside its copy button (03 §3.6.1), the three facts. No QR or copy unless the address can take deposits (plan C.3). -->
      <template v-else-if="!covered">
        <DepositAddressTicket v-if="addrShown.state === 'ready'" class="out-ticket" :network="network" :address="addrShown.address" state="ready"
          :min-deposit="policy?.minDepositUsdtExact ?? null" :fee="policy?.feeUsdtExact ?? null" :confirmations="policy?.confirmations ?? null" />
        <view v-else class="out-card out-addr">
          <view class="out-addr__top"><text class="out-addr__t">{{ copy.addrTitle }}</text><NxTag :label="network" /></view>
          <view class="out-state out-state--inline" role="status">
            <view class="out-state__ic" :class="{ 'is-warn': addrShown.state === 'paused' || addrShown.state === 'error' }" aria-hidden="true">
              <svg v-if="addrShown.state === 'preparing'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              <svg v-else-if="addrShown.state === 'paused'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></svg>
              <svg v-else-if="addrShown.state === 'verify'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M12 8v4M12 16h.01" /></svg>
              <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
            </view>
            <text class="out-state__t">{{ addressCopy.title }}</text>
            <text class="out-state__d">{{ addressCopy.body }}</text>
          </view>
        </view>

        <!-- What the user can lose, exact and short (copy-rules): the same warning as the address page. -->
        <view v-if="addrShown.state === 'ready' || !showAddressState" class="out-warn">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          <view class="out-warn__tx"><text>{{ fmt(t.topupFlow.addressWarn, { network }) }}</text></view>
        </view>

        <view class="out-card out-links">
          <view v-if="policy" class="out-link" role="button" tabindex="0" aria-haspopup="dialog" @click="rulesOpen = true" @keydown.enter.prevent="rulesOpen = true">
            <NxIconTile tone="amber" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg></NxIconTile>
            <text class="out-link__t">{{ t.topupChrome.rules.title }}</text>
            <svg class="out-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view class="out-link" role="link" tabindex="0" @click="emit('support')" @keydown.enter.prevent="emit('support')">
            <NxIconTile tone="amber" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></svg></NxIconTile>
            <text class="out-link__t">{{ t.topupChrome.depositNotArrived }}</text>
            <svg class="out-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
      </template>
    </template>

    <TopupAddressGate :open="gateOpen" :network="network" :min-deposit="gateFactsReady ? policy?.minDepositUsdtExact ?? null : null"
      :fee="gateFactsReady ? policy?.feeUsdtExact ?? null : null" :confirmations="gateFactsReady ? policy?.confirmations ?? null : null" :facts-ready="gateFactsReady"
      v-model:checked="gateChecked" :busy="gateBusy" :unknown="gateUnknown" @submit="submitGate" @cancel="closeGate" />
    <DepositRulesDialog :open="rulesOpen" :policy="policy" :networks="openNetworks" @confirm="rulesOpen = false" @close="rulesOpen = false" @support="supportFromRules" />
  </view>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import DepositAddressTicket from "@/components/me/deposit-address-ticket.vue";
import DepositRulesDialog from "@/components/me/deposit-rules-dialog.vue";
import TopupAddressGate from "@/components/me/topup-address-gate.vue";
import { fmt } from "@/i18n/format";
import { apiRuntimeConfig, apiRuntimeClientOrigin, cregisDepositApi, purchasePaymentApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { paymentAccessForReadFailure, paymentAccessReady, isReadAuthorizationDenial, type PaymentAccess } from "@/lib/remote-read-failure";
import { originalPurchaseReadDenied, recoverOriginalPurchaseRead, type OrderTopupPaymentAccess } from "@/store/purchase-payment";
import { isApiRefusal } from "@/api/errors";
import { formatGroupedAmount } from "@/lib/amount-display";
import { walletBillTimeLabel } from "@/lib/wallet-bill-date";
import { purchasePaymentCopy, fillCopy as fill } from "@/lib/purchase-payment-copy";
import { useLocaleStore } from "@/store/locale";
import { checkoutFlowCopy } from "@/lib/checkout-flow-copy";
import { toast } from "@/store/ui";
import { useOrders } from "@/store/orders";
import { useT } from "@/i18n/use-t";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { registerActivePageRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { hasUsdt, orderTopupPayable, usdtUnits } from "@/lib/order-usdt-topup";
import { usdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { isOpenCregisNetworkPolicy } from "@/api/cregis-deposit-api";
import { depositNetworkState, announceCreditedDeposits, depositAddressRetryNotBefore, depositFactsKey, depositRecordsRetryNotBefore, readAddressConsent, readDepositPolicy, requestDepositAddress, usdtDepositClosed, useDepositPolicyRecovery, type AddressConsent, type AddressReply } from "@/lib/usdt-address-access";
import type { OrderTopupIntent, OrderTopupNetwork, OrderUsdtTopupRead } from "@/api/purchase-payment-api";

const props = defineProps<{ orderNo: string; network: OrderTopupNetwork; name: string; visible: boolean }>();
const emit = defineEmits<{
  (event: "pay" | "support" | "view-order" | "disabled" | "return-order" | "choose-method"): void;
  (event: "open-intent", intent: OrderTopupIntent, access: OrderTopupPaymentAccess): void;
}>();
const locale = useLocaleStore();
const t = useT();
const copy = computed(() => purchasePaymentCopy(locale.code));
const USDT = "\u00A0USDT";
const app = useApp();
const auth = useAuth();
const orders = useOrders();
const originalOrderDenied = computed(() => orders.remoteListDenied);
const orderDenialRegion = computed(() => geoPolicyUserMessage(orders.remoteListDenial, t.value.geoPolicy) || "");
const orderDataDeniedMessage = computed(() => checkoutFlowCopy(locale.code).orderDataDenied);
const sessionReady = computed(() => {
  void app.accountBindingEpoch;
  return binarySessionReady({ remote: remoteApiEnabled, authenticated: auth.isAuthenticated, accountId: auth.accountId,
    appAccountKey: app.accountKey, sessionUserId: sessionVault.read()?.user.userId ?? null });
});
const active = () => props.visible && sessionReady.value;
const readingAllowed = () => active() && foregroundReadAllowed()
  && apiRuntimeConfig.environment === apiRuntimeClientOrigin.environment && apiRuntimeConfig.baseUrl === apiRuntimeClientOrigin.baseUrl;
const readScope = computed(() => JSON.stringify([app.accountKey, app.accountBindingEpoch, props.orderNo, props.network,
  sessionReady.value, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]));

const read = ref<OrderUsdtTopupRead | null>(null);
const orderFailed = ref(false);
const factsAccess = shallowRef<PaymentAccess>({ status: "pending" });
const intentDenial = shallowRef<unknown>();
const factsDenied = computed(() => factsAccess.value.status === "denied");
const fundingDenied = computed(() => originalOrderDenied.value || factsDenied.value || !!intentDenial.value);
const fundingDenialMessage = computed(() => {
  const access = factsAccess.value;
  return geoPolicyUserMessage(access.status === "denied" ? access.cause : intentDenial.value, t.value.geoPolicy)
    || orderDenialRegion.value || orderDataDeniedMessage.value;
});
const factsRetryNotBefore = () => purchasePaymentApi.orderTopupRetryNotBefore(props.orderNo, props.network);
const addressDenial = shallowRef<unknown>();
const historyDenial = shallowRef<unknown>();
const historyDenied = computed(() => !!historyDenial.value);

const orderMissing = ref(false);
type AddressView = { state: "ready"; address: string } | { state: "preparing" | "paused" | "verify" | "error"; address: "" };
const address = ref<AddressView>({ state: "preparing", address: "" });
// This device's record for the account and this network, shared with the network page (address or 准备中 → agreed).
const consent = ref<AddressConsent | undefined>();
function readConsent() { consent.value = sessionReady.value ? readAddressConsent(app.accountKey)[props.network] : undefined; }
const agreed = computed(() => !!consent.value);
// The confirm answered paused or needs-review: nothing is recorded, but the answer stays on screen until the page reads again.
const gateAnswered = ref(false);
const addressRequested = ref(false);
// The not-yet-fetched card (11a) gives way once the device has agreed or the confirm has answered, and to the paused
// state while the policy closes this network (N02).
const addressObtained = computed(() => agreed.value || gateAnswered.value);
const showAddressState = computed(() => addressObtained.value || networkClosed.value);
const gateOpen = ref(false);
const gateChecked = ref(false);
// Busy while the address request runs (the confirm stays locked); unknown after a timeout or a lost reply (07b:
// 「暂时无法确认地址」, 重新获取 resends to the same network).
const gateBusy = ref(false);
const gateUnknown = ref(false);
let gateRun = 0;
// The facts the user ticked against; re-read before the request (review R02).
let gateFacts: string | null = null;
let creditedSeen: Set<string> | null = null;
// A deposit on this network after the order was placed is confirming: the order is read about every 10 s (review R05).
let confirmingSeen = false;
function closeGate() {
  gateRun++;
  gateOpen.value = false;
  gateBusy.value = false;
}
const latest = ref<string | null>(null);
const dust = ref<string | null>(null);
const historyFailed = ref(false);
let placedAt: number | undefined;
let nextHistoryAt = 0;
let historyInFlight: Promise<boolean> | null = null;
let generation = 0;
let inFlight: Promise<void> | null = null;
let nextReadAt = 0;
const now = ref(Date.now());
const deadline = computed(() => read.value?.deadlineAt ? Date.parse(read.value.deadlineAt) : null);
let deadlineReadAt: number | null = null;

// What the address card shows: paused while the last policy read closes this network, whatever the address read said.
const addrShown = computed<AddressView>(() => networkClosed.value && depositPolicy.value.access.status !== "denied" ? { state: "paused", address: "" }
  : depositPolicy.value.access.status !== "ready" || !policy.value || factsAccess.value.status !== "ready" || addressDenial.value
    ? { state: "error", address: "" } : address.value);
function resetAddress() {
  address.value = { state: "preparing", address: "" };
  gateAnswered.value = false;
}
// The order contract (plan C.3): QR and copy only while the address can take deposits (enabled and creditEnabled=true);
// creditEnabled missing while enabled is unreadable; 409 needs review and is not fetched again; unknown is retried.
function addressView(reply: AddressReply): AddressView {
  if (reply.kind === "ready") {
    const credit = reply.snapshot.creditEnabled;
    return credit === true ? { state: "ready", address: reply.address } : { state: credit === undefined ? "error" : "paused", address: "" };
  }
  return { state: reply.kind === "unknown" || reply.kind === "denied" ? "error" : reply.kind, address: "" };
}

function refresh(recoverDenied = false): Promise<void> {
  if (inFlight || !readingAllowed() || orderMissing.value || factsDenied.value && !recoverDenied)
    return inFlight ?? Promise.resolve();
  const retryNotBefore = factsRetryNotBefore();
  if (Date.now() < retryNotBefore) {
    if (!factsDenied.value) {
      factsAccess.value = { status: "limited", retryNotBefore };
      orderFailed.value = true;
    }
    return Promise.resolve();
  }
  const run = generation;
  const { orderNo, network } = props;
  const account = app.accountKey;
  const scope = readScope.value;
  const current = () => run === generation && readScope.value === scope && readingAllowed();
  nextReadAt = Number.POSITIVE_INFINITY;
  const request = Promise.resolve().then(async () => {
    if (!current()) return;
    void app.refreshRemoteFleet(app.captureRemoteAccountRequest(), { coalesce: true }).catch(() => false);
    let facts: OrderUsdtTopupRead;
    try {
      facts = await purchasePaymentApi.orderTopup(orderNo, network);
      if (!current()) return;
      now.value = Date.now();
      read.value = facts;
      factsAccess.value = paymentAccessReady;
      orderFailed.value = false;
      const intentNo = facts.openIntent?.intentNo;
      if (recoverDenied && intentNo && originalPurchaseReadDenied("ORDER_PAY", intentNo))
        await recoverOriginalPurchaseRead("ORDER_PAY", intentNo, current);
      if (current()) intentDenial.value = intentNo ? originalPurchaseReadDenied("ORDER_PAY", intentNo) : undefined;
    } catch (error) {
      if (!current()) return;
      const wasDenied = factsDenied.value;
      const access = paymentAccessForReadFailure(error, factsRetryNotBefore());
      if (!factsDenied.value || access.status === "denied") factsAccess.value = access;
      if (factsDenied.value && read.value?.state !== "PAID") {
        read.value = null;
        resetAddress();
      }
      if (isApiRefusal(error, 409, "ORDER_USDT_TOPUP_DISABLED")) {
        emit("disabled");
        return;
      }
      orderMissing.value = isApiRefusal(error, 404, "ORDER_NOT_FOUND");
      if (orderMissing.value) read.value = null;
      orderFailed.value = !orderMissing.value;
      if (!wasDenied && factsDenied.value && placedAt === undefined) void refreshHistory();
      return;
    }
    // The address is read only while the order can take a transfer and this device has agreed for this account and
    // network (04 §4.4 不提前取地址); before that the confirm's 「获取充值地址」 sends the first request. Needs-review is
    // never fetched again.
    const transferring = orderTopupPayable(facts) && hasUsdt(facts.shortfallUsdt);
    if (!transferring) resetAddress();
    readConsent();
    if (orderTopupPayable(facts) && !historyFailed.value) void refreshHistory(recoverDenied);
    if (transferring) await refreshAddress();

    // The network's read-only policy first, with every read while the order takes a transfer (review R02, R03, N02): it
    // gives the confirm's facts, and a policy known to close this network takes the QR down and stops the address reads
    // (agreed or not, the page then offers only 返回订单). An agreed network still needs a current policy before
    // reading the address. A paused address reply reads the policy again.
    async function refreshAddress() {
      const status = depositPolicy.value.access.status;
      if (status === "ready" || status === "pending") await loadPolicy();
      if (!current() || originalOrderDenied.value || networkClosed.value || !agreed.value || address.value.state === "verify"
        || depositPolicy.value.access.status !== "ready" || addressDenial.value && !recoverDenied
        || Date.now() < depositAddressRetryNotBefore(network)) return;
      const reply = await requestDepositAddress(account, network);
      if (!current() || originalOrderDenied.value || !orderTopupPayable(facts) || depositPolicy.value.access.status !== "ready") return;
      if (reply.kind === "denied") addressDenial.value = reply.cause;
      else if (reply.kind !== "unknown") addressDenial.value = undefined;
      address.value = addressView(reply);
      if (reply.kind === "paused") void loadPolicy();
    }
  }).finally(() => {
    if (inFlight !== request) return;
    inFlight = null;
    if (!current()) return;
    // Before the device has agreed nothing reads the address, so the 准备中 pace only applies once it has.
    const preparing = view.value === "waiting" && agreed.value && addrShown.value.state === "preparing";
    nextReadAt = Date.now() + (preparing ? 5_000 + Math.random() * 5_000
      : confirmingSeen && view.value === "waiting" ? 10_000 : 30_000 + Math.random() * 15_000);
    if (deadline.value !== null && Date.now() >= deadline.value && deadlineReadAt !== deadline.value) tick();
  });
  inFlight = request;
  return request;
}

function refreshHistory(recoverDenied = false): Promise<boolean> {
  if (!readingAllowed() || historyDenied.value && !recoverDenied) return Promise.resolve(false);
  if (historyInFlight) return historyInFlight;
  if (Date.now() < depositRecordsRetryNotBefore()) {
    if (!historyDenied.value) historyFailed.value = true;
    return Promise.resolve(false);
  }
  const run = generation;
  const { orderNo, network } = props;
  const scope = readScope.value;
  const current = () => run === generation && readScope.value === scope && readingAllowed();
  const request = (async () => {
    let readingHistory = false;
    try {
      let placed = placedAt;
      if (placed === undefined) {
        if (orders.remoteListDenied) return false;
        const cached = factsDenied.value ? undefined : orders.getById(orderNo);
        const lookup = cached ? null : await orders.lookupRemoteOrder(orderNo);
        if (!current() || orders.remoteListDenied) return false;
        placed = (cached ?? (lookup?.isCurrent() ? lookup.order : undefined))?.placedAt;
      }
      if (!placed) throw new Error("ORDER_PLACEMENT_UNAVAILABLE");
      const orderPlacedAt = placed;
      placedAt = orderPlacedAt;
      readingHistory = true;
      const records = await cregisDepositApi.list();
      if (!current()) return true;
      const mine = records.filter(row => row.network === network && row.createdAt > orderPlacedAt);
      const credited = mine.filter(row => row.status === "CREDITED")
        .sort((a, b) => (b.creditedAt ?? b.createdAt) - (a.creditedAt ?? a.createdAt))[0];
      const held = mine.filter(row => row.status === "DUST_HOLD").sort((a, b) => b.createdAt - a.createdAt)[0];
      // A deposit that turns credited while this page is open gets one success toast, as on the address page (several in
      // one read make one); what was already credited at the first read never toasts.
      const creditedNow = mine.filter(row => row.status === "CREDITED");
      const seen = creditedSeen;
      if (seen) announceCreditedDeposits(t.value, creditedNow.filter(row => !seen.has(row.depositId)).map(row => row.creditedUsdtExact ?? row.creditedUsdt));
      creditedSeen = new Set(creditedNow.map(row => row.depositId));
      confirmingSeen = mine.some(row => row.status === "CONFIRMING");
      if (confirmingSeen && view.value === "waiting") nextReadAt = Math.min(nextReadAt, Date.now() + 10_000);
      latest.value = credited ? credited.creditedUsdtExact ?? String(credited.creditedUsdt) : null;
      dust.value = held ? held.grossAmountUsdtExact ?? String(held.grossAmountUsdt) : null;
      historyFailed.value = false;
      historyDenial.value = undefined;
    } catch (cause) {
      if (current()) {
        if (readingHistory && isReadAuthorizationDenial(cause)) historyDenial.value = cause;
        historyFailed.value = !historyDenied.value && !orders.remoteListDenied;
        if (historyDenied.value) latest.value = dust.value = null;
      }
    }
    return true;
  })().finally(() => {
    if (historyInFlight === request) historyInFlight = null;
    if (current()) nextHistoryAt = Date.now() + (confirmingSeen ? 10_000 : 30_000 + Math.random() * 15_000);
  });
  historyInFlight = request;
  return request;
}

function dropReads() {
  generation++;
  inFlight = historyInFlight = null;
}
function invalidate() {
  dropReads();
  resetAddress();
}

// Account binding and visibility can change in the same tick on entry. Settle the scope before starting its first read.
watch([readScope, readingAllowed], ([scope, allowed], [previousScope]) => {
  if (scope !== previousScope) {
    addressRequested.value = false;
    invalidate();
    read.value = null;
    orderMissing.value = orderFailed.value = historyFailed.value = false;
    factsAccess.value = { status: "pending" };
    intentDenial.value = addressDenial.value = undefined;
    historyDenial.value = undefined;
    latest.value = dust.value = null;
    placedAt = undefined;
    nextHistoryAt = 0;
    creditedSeen = null;
    confirmingSeen = false;
    closeGate();
    readConsent();
    deadlineReadAt = null;
  } else if (!allowed) {
    // Hidden replies are dropped. Keep the visible snapshot and any needs-review answer for the return to this scope.
    dropReads();
  }
  if (!allowed) return;
  now.value = Date.now();
  void refresh(true);
  if (placedAt !== undefined || factsDenied.value) void refreshHistory(true);
}, { immediate: true });
watch(() => app.user.usdtBalance, balance => {
  // The parallel wallet read on entry can finish after facts with the same balance.
  if (!read.value || balance !== Number(read.value.walletAvailableUsdt)) void refresh();
});
watch(active, (vis, _, onCleanup) => {
  if (!vis) return;
  const releasePull = registerActivePageRefresh(() => Promise.all([
    refresh(true), placedAt !== undefined || factsDenied.value ? refreshHistory(true) : undefined,
  ]), "pages/me/wallet-topup");
  const releasePermission = registerPageRecovery({
    failed: () => factsDenied.value || !!intentDenial.value || !!addressDenial.value || historyDenied.value,
    pending: () => inFlight !== null || historyInFlight !== null,
    quiet: () => false,
  });
  onCleanup(() => { releasePull(); releasePermission(); });
}, { immediate: true });
onBeforeUnmount(invalidate);
const failed = () => !factsDenied.value && (orderFailed.value
  || view.value === "waiting" && !addressDenial.value
    && (address.value.state === "error" || depositPolicy.value.access.status === "ready" && !snapshotsAgree.value));
function tick() {
  now.value = Date.now();
  if (!readingAllowed()) return;
  if ((factsDenied.value || placedAt !== undefined && read.value && orderTopupPayable(read.value, now.value))
    && (placedAt !== undefined || !orders.remoteListDenied)
    && !historyDenied.value && !historyFailed.value && now.value >= nextHistoryAt)
    void refreshHistory();
  if (factsDenied.value || Date.now() < factsRetryNotBefore()) return;
  if (!inFlight && deadline.value !== null && now.value >= deadline.value && deadlineReadAt !== deadline.value) {
    deadlineReadAt = deadline.value;
    resetAddress();
    void refresh();
  } else if (!failed() && now.value >= nextReadAt) void refresh();
}
useVisibleInterval(tick, 1000, readingAllowed);


const closesIn = computed(() => {
  if (deadline.value === null) return "";
  const left = Math.max(0, Math.ceil((deadline.value - now.value) / 1000));
  return `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
});

// Order facts first (plan C.3, contract state): paid, closed, blocked, past the deadline, then the balance.
const view = computed(() => {
  const r = read.value;
  if (fundingDenied.value && r?.state !== "PAID") return "order-error";
  if (!r) return orderMissing.value ? "missing" : orderFailed.value ? "order-error" : "loading";
  if (r.state === "PAID") return "paid";
  if (r.state === "CLOSED") return "closed";
  if (r.blocker === "OPEN_INTENT") return "open-intent";
  if (r.blocker === "NEEDS_REVIEW") return "review";
  // Pending but no longer payable with no blocker, or the local clock has reached the deadline: collapse the transfer
  // and pay entries until the re-read gives the result (plan C.3 截止).
  if (!orderTopupPayable(r, now.value)) return "deadline";
  return hasUsdt(r.shortfallUsdt) ? "waiting" : "covered";
});
const covered = computed(() => view.value === "covered");
// The suggestion was raised to the minimum deposit (shortfall + fee is below it): say so under the fee line.
const minimumFloor = computed(() => {
  const r = read.value;
  if (!r || !hasUsdt(r.shortfallUsdt)) return false;
  const [min, shortfall, fee] = usdtUnits(r.minDepositUsdt, r.shortfallUsdt, r.depositFeeUsdt);
  return min > shortfall + fee;
});
// The order's canonical status decides the title, tone and icon, in the tones order detail uses (03 §3.8: one status,
// one colour app-wide). PAID or CLOSED only decide the actions: a refund, chargeback or failed setup after payment is
// not a success (review F07).
const resultHead = computed(() => {
  const c = t.value.orders, p = copy.value;
  switch (read.value?.canonicalStatus) {
    case "paid": return { tone: "brand" as const, icon: "check" as const, title: p.paidTitle };
    case "provisioning": return { tone: "brand" as const, icon: "check" as const, title: c.statusProvisioning };
    case "activated": return { tone: "success" as const, icon: "check" as const, title: c.statusActivated };
    case "inventory": return { tone: "success" as const, icon: "check" as const, title: c.statusInventory };
    case "expired": return { tone: "neutral" as const, icon: "clock" as const, title: p.expiredTitle };
    case "payment_failed": return { tone: "danger" as const, icon: "failed" as const, title: c.statusPaymentFailed };
    case "provisioning_failed": return { tone: "danger" as const, icon: "failed" as const, title: c.statusProvisioningFailed };
    case "refunded": return { tone: "neutral" as const, icon: "return" as const, title: c.statusRefunded };
    case "chargeback": return { tone: "danger" as const, icon: "alert" as const, title: c.statusChargeback };
    default: return { tone: "neutral" as const, icon: "failed" as const, title: p.closedTitle };
  }
});
const head = computed(() => {
  const c = copy.value;
  switch (view.value) {
    case "paid": return { ...resultHead.value, body: originalOrderDenied.value ? orderDenialRegion.value || orderDataDeniedMessage.value : "" };
    // Only the order's own canonical status may say it timed out (contract canonicalStatus); the balance line speaks
    // only of credited USDT, never of transfers below the minimum or not yet credited (review F07).
    case "closed": return { ...resultHead.value, body: c.expiredBody };
    case "missing": return { tone: "neutral" as const, icon: "alert" as const, title: c.orderMissingTitle, body: c.orderMissing };
    // Name the channel of the payment in progress (B84 openIntent.paymentMethod): the bank card, or USDT on the intent's own network, which can differ from this page's.
    case "open-intent": {
      const method = read.value?.openIntent?.paymentMethod;
      const usdt = method === "CREGIS_USDT_BSC" ? c.bep20 : method === "CREGIS_USDT_ERC20" ? c.erc20 : method === "CREGIS_USDT_TRC20" ? c.trc20 : "";
      // paymentAllowed=false: the original payment can only be viewed, so the line and the button say view, not finish.
      return { tone: "warning" as const, icon: "clock" as const, title: usdt ? fill(c.openIntentUsdtTitle, { network: usdt }) : c.openIntentTitle,
        body: read.value?.openIntent?.paymentAllowed ? c.openIntentBody : c.openIntentViewBody };
    }
    // Both review reasons share one neutral line: it neither assumes a payment was made nor names the internal reason (review F05).
    case "review": return { tone: "warning" as const, icon: "alert" as const, title: c.reviewHoldTitle, body: c.reviewHold };
    default: return null;
  }
});

/** Exact amounts: thousands separators, no trailing zeros, no decimal point for whole numbers. */
const amt = (value: string | null | undefined) => value == null ? "—" : formatGroupedAmount(value, "full");
const heroParts = computed(() => {
  const [whole, fraction = ""] = amt(covered.value ? read.value?.amountDueUsdt : read.value?.suggestedTransferUsdt).split(".");
  return { whole, fraction };
});
// Long amounts step down to fit the card beside the copy icon instead of being cut (10.2 主金额长数值).
const amountSize = computed(() => {
  const length = heroParts.value.whole.length + (heroParts.value.fraction ? heroParts.value.fraction.length + 1 : 0);
  return length > 14 ? "is-xlong" : length > 9 ? "is-long" : "";
});
const debt = computed(() => !!read.value && read.value.walletAvailableUsdt.startsWith("-") && hasUsdt(read.value.walletAvailableUsdt));
const balanceAbs = computed(() => read.value?.walletAvailableUsdt.replace(/^\s*-/, "") ?? null);
// The bar's geometry only: balance as a share of the amount due; a debt draws no fill.
const fillPct = computed(() => {
  const r = read.value;
  if (!r || debt.value) return 0;
  const [due, balance] = usdtUnits(r.amountDueUsdt, r.walletAvailableUsdt);
  if (due === 0n || balance >= due) return 100;
  return Number((balance * 2000n + due) / (due * 2n)) / 10;
});
const paidAtLabel = computed(() => read.value?.paidAt ? walletBillTimeLabel(Date.parse(read.value.paidAt), locale.code) : "—");
const addressCopy = computed(() => {
  const c = copy.value;
  const access = depositPolicy.value.access;
  const denial = access.status === "denied" ? access.cause : addressDenial.value;
  if (denial) return { title: geoPolicyUserMessage(denial, t.value.geoPolicy) || t.value.rewards.readDenied, body: "" };
  if (addrShown.value.state === "preparing") return { title: c.addrPreparingTitle, body: c.addrPreparing };
  if (addrShown.value.state === "paused") return { title: fill(c.addrPausedTitle, { network: props.network }), body: c.addrPausedOrder };
  if (addrShown.value.state === "verify") return { title: t.value.topupFlow.verifyTitle, body: t.value.topupFlow.verifyDesc };
  return { title: c.addrErrorTitle, body: c.addrError };
});
function copyText(value: string, done: string) {
  uni.setClipboardData({ data: value, showToast: false, success: () => { uni.hideToast(); toast.success(done); }, fail: () => {} });
}


async function pay() {
  const run = generation;
  await refresh();
  if (run === generation && readingAllowed() && !fundingDenied.value && factsAccess.value.status === "ready" && read.value && orderTopupPayable(read.value)
      && !hasUsdt(read.value.shortfallUsdt)) emit("pay");
}

function openIntent() {
  const intent = read.value?.openIntent;
  if (!readingAllowed() || !intent || fundingDenied.value || factsAccess.value.status !== "ready") return;
  if (intent.paymentMethod !== "HDPAY_BANK" && depositPolicy.value.access.status !== "ready") return;
  const { orderNo, network } = props;
  const account = app.captureRemoteAccountRequest();
  const sameOrderNetwork = () => app.accountKey === account.accountKey && app.accountBindingEpoch === account.epoch
    && props.orderNo === orderNo && props.network === network;
  emit("open-intent", intent, {
    canAccess: () => sameOrderNetwork() ? factsAccess.value : { status: "changed" },
    currentIntent: () => sameOrderNetwork() && factsAccess.value.status === "ready" ? read.value?.openIntent ?? null : null,
    onReadDenied: denial => {
      if (factsDenied.value || originalPurchaseReadDenied("ORDER_PAY", intent.intentNo)) intentDenial.value = denial.cause;
    },
  });
}

// 还差 is its own legend item only when the suggestion differs from it (a fee, or the minimum raised it); otherwise the
// hero's number already says it (boards 11a, 11b).
const suggestDiffers = computed(() => {
  const r = read.value;
  if (!r) return false;
  const [suggested, shortfall] = usdtUnits(r.suggestedTransferUsdt, r.shortfallUsdt);
  return suggested !== shortfall;
});

// ── Network policy for this order's network: the confirm's facts, the ticket's 确认数 and 充值说明 (read-only, never an address) ──
const depositPolicy = useDepositPolicyRecovery(active);
const policy = computed(() => depositPolicy.value.rows.filter(isOpenCregisNetworkPolicy).find(row => row.network === props.network) ?? null);
const openNetworks = computed(() => depositPolicy.value.rows.filter(row => row.enabled && usdtDepositNetwork(row.network)).map(row => row.network));
const networkClosed = computed(() => depositPolicy.value.access.status === "denied"
  || depositNetworkState(depositPolicy.value, props.network) === "UNAVAILABLE");
const loadPolicy = () => readingAllowed() ? readDepositPolicy() : Promise.resolve(false);
watch(readingAllowed, allowed => { if (allowed) void readDepositPolicy(true); }, { immediate: true });
watch(() => depositPolicy.value.access.status, (status, previous) => {
  if (status === "denied") resetAddress();
  if (status === "ready" && previous !== "ready" && view.value === "waiting") nextReadAt = 0;
});
// The confirm's three facts are the selected network's current policy (review R02); the order read only decides payable,
// the shortfall and the suggestion. The order read carries the minimum and fee of the policy it was answered under: when
// they differ from the policy read, the two straddle a configuration change and both are read again before the facts
// count as known.
const snapshotsAgree = computed(() => !read.value || !policy.value
  || Number(read.value.minDepositUsdt) === Number(policy.value.minDepositUsdtExact) && Number(read.value.depositFeeUsdt) === Number(policy.value.feeUsdtExact));
const gateFactsKey = computed(() => depositPolicy.value.access.status !== "ready" || !policy.value || !snapshotsAgree.value ? null
  : depositFactsKey(policy.value.minDepositUsdtExact, policy.value.feeUsdtExact, policy.value.confirmations));
const gateFactsReady = computed(() => gateFactsKey.value !== null);
// ── Getting the address (04 §4.4 为订单充值同样先弹这个确认框) ──
function openGate() {
  if (view.value !== "waiting" || networkClosed.value || !policy.value || factsAccess.value.status !== "ready" || depositPolicy.value.access.status !== "ready") return;
  gateChecked.value = false;
  gateUnknown.value = false;
  gateFacts = gateFactsKey.value;
  gateOpen.value = true;
}
async function submitGate() {
  if (!gateChecked.value || gateBusy.value || view.value !== "waiting" || !gateFactsReady.value || Date.now() < depositAddressRetryNotBefore(props.network)) return;
  const run = ++gateRun;
  gateBusy.value = true;
  gateUnknown.value = false;
  // Read the order again before the first request (review R01): one already in flight may predate the tap, so a fresh read
  // follows it; the network's policy is read with it (R02).
  if (inFlight) await inFlight;
  await Promise.all([refresh(), loadPolicy()]);
  // The order and the policy read across a configuration change: read both once more before deciding.
  if (run === gateRun && !snapshotsAgree.value) await Promise.all([refresh(), loadPolicy()]);
  if (run !== gateRun) return;
  const r = read.value;
  if (!readingAllowed() || view.value !== "waiting" || networkClosed.value || factsAccess.value.status !== "ready" || !r || !orderTopupPayable(r) || !hasUsdt(r.shortfallUsdt)) {
    // The order's latest state takes over (paid, closed, covered, another payment, deadline, unreadable), or the network
  // closed (N02): no request.
    closeGate();
    return;
  }
  if (!gateFactsReady.value) {
    gateBusy.value = false;
    return;
  }
  if (gateFactsKey.value !== gateFacts) {
    // New minimum, fee or confirmations: show them and ask for a new tick.
    gateFacts = gateFactsKey.value;
    gateChecked.value = false;
    gateBusy.value = false;
    return;
  }
  addressRequested.value = true;
  const reply = await requestDepositAddress(app.accountKey, props.network);
  if (run !== gateRun) return;
  gateBusy.value = false;
  if (reply.kind === "unknown") {
    gateUnknown.value = true;
    return;
  }
  if (reply.kind === "denied") addressDenial.value = reply.cause;
  readConsent();
  gateOpen.value = false;
  address.value = addressView(reply);
  gateAnswered.value = !agreed.value;
  // 准备中 re-reads at the current 5–10 s; an address at the current pace.
  nextReadAt = Date.now() + (reply.kind === "preparing" ? 5_000 + Math.random() * 5_000 : 30_000 + Math.random() * 15_000);
}
// Paid, closed, blocked, past the deadline or covered takes over (review F3): the confirm and its way to the address step
// aside, and a reply still on its way is not shown.
watch(view, (next) => { if (next !== "waiting") closeGate(); });
// The network closes while the confirm is open (N02): the confirm closes and the page shows the order's paused state.
watch(networkClosed, (closed) => {
  if (closed && !gateBusy.value && !gateUnknown.value) closeGate();
});
watch(() => readingAllowed() && view.value === "waiting" && usdtDepositClosed(depositPolicy.value)
  && !agreed.value && !addressRequested.value && !gateBusy.value, closed => {
  if (closed) emit("choose-method");
});
// Facts that change or become known while the confirm waits for a tick replace the shown ones and ask for a new tick
// (review R02); a submit in progress handles its own re-read.
watch(gateFactsKey, (key) => {
  if (!gateOpen.value || gateBusy.value || key === null || key === gateFacts) return;
  gateFacts = key;
  gateChecked.value = false;
});
const rulesOpen = ref(false);
// The 充值说明 entry goes with the policy (the network closed): a dialog left open there does not come back by itself
// when the policy returns (review L06).
watch(policy, (current) => { if (!current) rulesOpen.value = false; });
function supportFromRules() {
  rulesOpen.value = false;
  emit("support");
}

/** The page's bottom bar for this state (04.0): one primary; a disabled one says why above it (03 §3.1). */
watch(originalOrderDenied, denied => { if (denied) closeGate(); }, { flush: "sync" });

const barAction = computed(() => {
  const c = copy.value;
  if (fundingDenied.value) return { label: c.returnOrder, enabled: true, note: "", run: () => emit("return-order") };
  switch (view.value) {
    case "waiting":
      // The network is fixed by the order: a pause, or a policy known to close it before any fetch (N02), leads back to the
      // order, not to another network (04 §4.4).
      if (networkClosed.value || addrShown.value.state === "paused" && addressObtained.value) return { label: c.returnOrder, enabled: true, note: "", run: () => emit("return-order") };
      // A failed or cooling facts read greys 获取充值地址 with the page's own reason above it (03 §3.1); a read still on its way does not.
      if (!addressObtained.value) return { label: t.value.topupFlow.getAddr, enabled: factsAccess.value.status === "ready" && depositPolicy.value.access.status === "ready" && !!policy.value,
        note: factsAccess.value.status === "transient" || factsAccess.value.status === "limited"
          || depositPolicy.value.access.status === "ready" && !policy.value ? c.orderError : "", run: openGate };
      if (addrShown.value.state === "verify") return { label: c.support, enabled: true, note: "", run: () => emit("support") };
      return { label: c.goPay, enabled: false, note: c.payWhenEnough, run: () => {} };
    case "covered": return { label: c.goPay, enabled: factsAccess.value.status === "ready", note: factsAccess.value.status === "ready" ? c.payReady : c.orderError, run: pay };
    case "open-intent": {
      const bank = read.value?.openIntent?.paymentMethod === "HDPAY_BANK";
      const policy = depositPolicy.value.access;
      const enabled = factsAccess.value.status === "ready" && (bank || policy.status === "ready");
      // A grey 继续付款 says why above it (03 §3.1): a failed facts read, or a refused deposit policy for a USDT intent (F02/F05).
      const note = enabled ? "" : factsAccess.value.status === "transient" || factsAccess.value.status === "limited" ? c.orderError
        : !bank && policy.status === "denied" ? geoPolicyUserMessage(policy.cause, t.value.geoPolicy) || t.value.rewards.readDenied : "";
      return { label: read.value?.openIntent?.paymentAllowed ? c.openIntent : c.openIntentView, enabled, note, run: openIntent };
    }
    case "review": return { label: c.support, enabled: true, note: "", run: () => emit("support") };
    case "paid": case "closed": return { label: c.viewOrder, enabled: true, note: "", run: () => emit("view-order") };
    default: return null;
  }
});
useAutoRecovery({ failed, retry: () => refresh(), active, retryNotBefore: factsRetryNotBefore,
  repeatMs: 30_000, quiet: false, pullManagedByPage: true });
useAutoRecovery({ failed: () => historyFailed.value && !historyDenied.value, retry: () => refreshHistory(),
  active, retryNotBefore: () => Math.max(depositRecordsRetryNotBefore(), placedAt === undefined ? orders.lookupRetryNotBefore(props.orderNo) : 0),
  eventRead: true, repeatMs: 30_000, quiet: false,
  pullManagedByPage: true });
defineExpose({ barAction });
</script>

<style scoped>
.out-retained + .out-card { margin-top: var(--ui-space-card-gap); }
.out-retained { display: flex; align-items: flex-start; gap: 8px; margin: 8px 4px 0; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.out-retained > .nx-retained__icon { flex: none; margin-top: 2px; }
.out { padding: 0 var(--v5-space-4); }
.out-order { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--v5-space-1) var(--v5-space-3); margin: var(--v5-space-1) var(--v5-space-1) var(--v5-space-3); }
.out-order__name { min-width: 0; color: var(--v5-ink); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.out-order__no { display: flex; align-items: baseline; gap: var(--v5-space-1); min-width: 0; margin-left: auto; }
.out-order__k { flex: none; color: var(--v5-ink-3); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.out-order__code { color: var(--v5-ink-3); font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); }
.out-card { border-radius: var(--ui-radius-surface); }
.out-card:not(.nx-tint) { background: var(--v5-surface); }
[data-theme="light"] .out-card:not(.nx-tint) { box-shadow: var(--v5-glass-shadow); }
.out-card + .out-card, .out-card + .out-dust, .out-dust + .out-card { margin-top: var(--ui-space-card-gap); }

/* Hero (page first card: 20 inset). Amber while short, brand once covered: one tinted card on this screen region. */
.out-hero { --nx-tint: var(--v5-warning); --nx-progress-hue: var(--v5-tech-cyan); padding: var(--ui-space-inset-hero); }
.out-hero.is-covered { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-brand); --nx-progress-hue: var(--v5-brand); }
.out-cd { display: flex; align-items: center; justify-content: center; gap: var(--v5-space-1); margin-bottom: var(--v5-space-3); color: var(--v5-warning-ink); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.out-cd > svg, .out-cd > .nx-native-svg { flex: none; }
.out-hero__lab { display: block; color: var(--v5-ink-3); text-align: center; font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* The key number sits in the middle of the card (balanced layout); the copy icon rides beside it. */
.out-hero__row { display: flex; align-items: center; justify-content: center; gap: var(--v5-space-1); margin-top: var(--v5-space-1); }
/* Main amount on the wallet-amount role (主金额上限), stepping down to the display-title and metric sizes for long values (10.2). */
.out-hero__amt { min-width: 0; color: var(--v5-ink); font: 500 var(--ui-type-wallet-amount)/var(--ui-type-wallet-amount-lh) var(--font-amount); letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.out-hero__amt.is-long { font-size: var(--ui-type-display-title); line-height: var(--ui-type-display-title-lh); }
.out-hero__amt.is-xlong { font-size: var(--ui-type-metric-value); line-height: var(--ui-type-metric-value-lh); letter-spacing: -.01em; }
.out-hero__frac { color: var(--v5-ink-3); }
.out-hero__unit { color: var(--v5-ink-3); font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); letter-spacing: 0; }
.out-copy { flex: none; display: grid; place-items: center; width: 44px; height: 44px; color: var(--v5-ink-2); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.out-copy:active { opacity: .6; }
.out-copy:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -4px; border-radius: var(--v5-radius-s); }
.out-hero__note { display: block; margin-top: var(--v5-space-1); color: var(--v5-ink-3); text-align: center; font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }

/* Balance → amount due: the filled part is the balance, the open end is what is still needed (04.0 主视觉). */
.out-gauge { margin-top: var(--v5-space-4); padding-top: var(--v5-space-4); border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.out-gauge__scale { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--v5-space-1) var(--v5-space-3); }
.out-gauge__k { color: var(--v5-ink-3); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space: nowrap; }
.out-num { color: var(--v5-ink); font: 500 var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-metric); font-variant-numeric: tabular-nums; white-space: nowrap; }
.out-unit { color: var(--v5-ink-3); font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.out-gauge__bar { margin: var(--v5-space-3) 0; }
.out-gauge__bar .nx-progress__fill { transition: width 1400ms cubic-bezier(0.16, 1, 0.3, 1); }
.out-gauge__legend { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--v5-space-1) var(--v5-space-3); }
.out-leg { display: flex; align-items: baseline; gap: var(--v5-space-1); min-width: 0; }
.out-leg--end { margin-left: auto; }
.out-leg__dot { flex: none; align-self: center; width: 8px; height: 8px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--v5-ink-3); }
.out-leg__dot.is-fill { background: var(--nx-progress-hue); box-shadow: none; }
.out-gauge__note { display: block; margin-top: var(--v5-space-1); color: var(--v5-ink-3); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); text-align: right; }
.out-latest { display: flex; align-items: center; gap: var(--v5-space-1); margin-top: var(--v5-space-3); color: var(--v5-success-ink); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.out-latest > svg, .out-latest > .nx-native-svg { flex: none; }
/* Refused history (F09): the arrival line's place, warning icon, text in ink (10.2 提示行 colours on a meta line). */
.out-latest--denied { align-items: flex-start; color: var(--v5-ink); overflow-wrap: break-word; }
.out-latest--denied > svg, .out-latest--denied > .nx-native-svg { margin-top: 1px; color: var(--v5-warning); }
.out-history-denied__exit { display: flex; justify-content: flex-end; }

/* Address card: solid content card (1.1.2), its own copy action as brand glass M (03 §3.1 卡片内次操作). */
.out-addr { padding: var(--ui-space-inset); }
.out-addr__top { display: flex; align-items: center; justify-content: space-between; gap: var(--v5-space-2); }
.out-addr__t { color: var(--v5-ink); font: var(--ui-type-card-title-weight, 600) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.out-ticket { margin-top: var(--ui-space-card-gap); }
/* 充值说明 / 充值未到账？ entries under the warning, as on the address page (board 11b). */
.out-links { overflow: hidden; margin-top: var(--ui-space-card-gap); }
.out-link { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; cursor: pointer; }
.out-link + .out-link { border-top: 1px solid var(--v5-border); }
.out-link:active { background: var(--v5-surface-2); }
.out-link:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.out-link__t { flex: 1; min-width: 0; color: var(--v5-ink); font: 400 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.out-chev, .out-link > .nx-native-svg { flex: none; color: var(--v5-ink-4); }
@media (max-width: 374px) { .out-link { min-height: 56px; } }

/* In-place state (address preparing / paused / unreadable, order unreadable, deadline): icon, title, one line; no button (03 §3.5.2). */
.out-state { display: flex; flex-direction: column; align-items: center; padding: var(--v5-space-6) var(--v5-space-5); text-align: center; }
/* In the 充值地址 card under its title row: 20 / 8 / 8 (board 11a). */
.out-state--inline { padding: var(--v5-space-5) var(--v5-space-2) var(--v5-space-2); }
.out-state__ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-ink-2); background: color-mix(in srgb, var(--v5-ink-3) 16%, transparent); }
.out-state__ic.is-warn { color: var(--v5-warning-ink); background: color-mix(in srgb, var(--v5-warning) 16%, transparent); }
.out-state__t { display: block; margin-top: var(--v5-space-3); color: var(--v5-ink); font: var(--ui-type-card-title-weight, 600) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); text-wrap: balance; }
.out-state__d { display: block; max-width: 320px; margin-top: var(--v5-space-1); color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }

/* Warnings stand out: warning ink with an icon (design-rules). The light tint sits on the content surface so the
   warning ink keeps at least 4.5:1 (01 §1.1.1); on the page floor it measured about 4.2:1. */
.out-warn, .out-dust { display: flex; align-items: flex-start; gap: var(--v5-space-3); padding: var(--v5-space-3) var(--v5-space-4); border-radius: var(--v5-radius-s); background: color-mix(in srgb, var(--v5-warning) 14%, transparent); color: var(--v5-warning-ink); font: var(--ui-type-note-weight, 400) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
[data-theme="light"] :is(.out-warn, .out-dust) { background: color-mix(in srgb, var(--v5-warning) 6%, var(--v5-surface)); }
.out-warn { margin-top: var(--v5-space-3); }
.out-warn > svg, .out-dust > svg, .out-warn > .nx-native-svg, .out-dust > .nx-native-svg { flex: none; margin-top: .1em; }
.out-warn__tx, .out-dust__tx { display: flex; flex-direction: column; gap: var(--v5-space-1); min-width: 0; overflow-wrap: break-word; }
.out-dust { margin-top: var(--v5-space-3); }
.out-dust__link { align-self: flex-end; }

.out-result { padding: var(--v5-space-3) 0 0; }
.out-facts { margin-top: var(--v5-space-6); padding: var(--v5-space-1) var(--v5-space-4); }
.out-fact { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--v5-space-1) var(--v5-space-3); padding: var(--v5-space-3) 0; }
.out-fact + .out-fact { border-top: 1px solid var(--v5-border); }
.out-fact__k { color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight, 400) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.out-fact__v { margin-left: auto; color: var(--v5-ink); font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); white-space: nowrap; }
.out-fact__v--amt { font: 500 var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); }

.out-sk--next { margin-top: var(--ui-space-card-gap); }
.out-sk { border-radius: var(--ui-radius-surface); background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
@media (prefers-reduced-motion: reduce) { .out-gauge__bar .nx-progress__fill { transition: none; } }
</style>
