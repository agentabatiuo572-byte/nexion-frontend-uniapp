import { computed, nextTick, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { checkTrialTopup, clearTrialTopup, markTrialTopupCheckout, readTrialTopup, trialTopupCheckoutHref } from "@/lib/trial-topup-return";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navReplace, navTo } from "@/lib/route";
import { purchaseTopupCheckoutInHistory, returnThroughTopupHome, returnToPurchase } from "@/lib/topup-context";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { apiRuntimeConfig, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { useOrders } from "@/store/orders";
import { useApp } from "@/store/app";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialPurchaseOptions } from "@/store/trial-purchase-options";
import { useAuth } from "@/store/auth";
import { useDeposits } from "@/store/deposits";
import { toast } from "@/store/ui";
import { useT } from "@/i18n/use-t";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { creditWalletPending, refreshWalletAfterCredit } from "@/lib/usdt-address-access";

/**
 * The top-up home's purchase / order / trial return: what the banner says (still short, covered, the order's countdown) and
 * 「返回继续支付」. The home and the USDT sub-pages that carry its context (topup-context.ts) each call this from their own
 * setup and feed `load` from onLoad, so the banner and the way back read the same on every page (TopupOrderBanner).
 */
export function useTopupReturn() {
  const app = useApp();
  const auth = useAuth();
  const trial = useFreeTrial(), options = useTrialPurchaseOptions();
  const dep = useDeposits();
  const orders = useOrders();
  const t = useT();
  const visible = ref(false);
  onShow(() => { visible.value = true; });
  onHide(() => { visible.value = false; });

  const trialTopupId = ref<string | null>(null);
  const purchaseCheckout = ref<string | null>(null);
  const ordinaryTopup = ref<{ orderNo: string | null; amount: number; shortfall: number | null; name: string; deadlineAt: number | null } | null>(null);
  /** Reads the context (orderNo, amount, shortfall, name, deadline, or trialTopup) from the page's parameters. */
  function load(param: (key: string) => string | null | undefined) {
    trialTopupId.value = param("trialTopup") ?? null;
    if (trialTopupId.value) return;
    const orderNo = param("orderNo") ?? null;
    const amount = Number(param("amount"));
    const deadline = Number(param("deadline"));
    const candidate = Number(param("shortfall"));
    const shortfall = Number.isFinite(candidate) && candidate > 0 ? candidate : null;
    if (Number.isFinite(amount) && amount > 0 && (orderNo || shortfall !== null)) {
      if (!orderNo) purchaseCheckout.value = purchaseTopupCheckoutInHistory();
      ordinaryTopup.value = {
        orderNo, amount, shortfall, name: param("name") ?? "",
        deadlineAt: Number.isFinite(deadline) && deadline > 0 ? deadline : null,
      };
    }
  }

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
  const trialReturn = computed(() => sessionReady.value ? readTrialTopup(app.accountKey, trialTopupId.value) : null);
  const trialReview = ref<{ scope: string; amountUSD: number } | null>(null);
  const trialFundingReady = ref(false);
  const trialFundingDenial = computed(() => {
    const target = trialReturn.value;
    if (!target) return undefined;
    if (trial.stateAccess.status === "denied") return trial.stateAccess.cause;
    const access = options.forClaim(target.claimNo).access;
    return access.status === "denied" ? access.cause : undefined;
  });
  const trialFundingDenied = computed(() => !!trialFundingDenial.value);
  watch(trialFundingDenied, denied => {
    if (denied) {
      trialReview.value = null;
      trialFundingReady.value = false;
    }
  }, { flush: "sync" });
  const orderTopup = computed(() => {
    const target = trialReturn.value;
    const review = trialReview.value;
    if (!target) return ordinaryTopup.value;
    return review && review.scope === trialFundingScope.value
      ? { orderNo: null, amount: review.amountUSD, shortfall: null, name: target.productName, deadlineAt: null } : null;
  });
  let trialFundingRead: Promise<boolean> | null = null;
  const returningToTrial = ref(false);
  const requestedTrialScope = ref("");
  let forwardingTrialReturn = false;
  const trialFundingScope = computed(() => {
    const target = trialReturn.value;
    return target ? JSON.stringify([app.accountBindingEpoch, target.id, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]) : "";
  });
  function refreshTrialFunding(recoverDenied = false): Promise<boolean> {
    const target = trialReturn.value, scope = trialFundingScope.value;
    if (!target || !scope || !visible.value || !foregroundReadAllowed() || trialFundingDenied.value && !recoverDenied) return Promise.resolve(false);
    if (trialFundingRead) return trialFundingRead;
    const current = () => visible.value && scope === trialFundingScope.value && !!readTrialTopup(target.accountKey, target.id);
    trialFundingReady.value = false;
    const wallet = app.refreshRemoteFleet(app.captureRemoteAccountRequest(), { coalesce: true });
    const read = checkTrialTopup(target, current, recoverDenied)
      .then(async review => {
        if (!current()) return false;
        if (review.status === "redirect") {
          trialReview.value = null;
          clearTrialTopup(target.accountKey, target.id);
          await navReplace(review.href);
          return false;
        }
        trialReview.value = { scope, amountUSD: review.amountUSD };
        const walletReady = await wallet;
        if (!current() || trialFundingDenied.value) return false;
        trialFundingReady.value = walletReady;
        return walletReady;
      })
      .catch(() => false)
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
    if (trialReturn.value) return balanceKnown.value && trialFundingCurrent.value
      ? Math.max(0, Math.round(topup.amount * 1_000_000) - Math.round(app.user.usdtBalance * 1_000_000)) / 1_000_000 : null;
    return balanceKnown.value ? Math.max(0, topup.amount - app.user.usdtBalance) : topup.shortfall;
  });
  // With no fresh balance, a carried shortfall larger than the purchase amount includes wallet debt.
  const shortfallPrecision = computed(() => {
    const topup = orderTopup.value;
    const includesDebt = balanceKnown.value ? app.user.usdtBalance < 0
      : topup && topup.shortfall !== null && topup.shortfall > topup.amount;
    const left = orderTopupLeft.value;
    const tinyOrdinaryShortfall = !trialReturn.value && left !== null && left > 0 && left < 0.005;
    return includesDebt || tinyOrdinaryShortfall ? 6 : 2;
  });
  const topupCovered = computed(() => orderTopupLeft.value === 0);
  const orderCloseLeft = computed(() => {
    const left = orderTopup.value?.deadlineAt ? Math.max(0, Math.ceil((orderTopup.value.deadlineAt - topupNow.value) / 1000)) : null;
    return left === null ? null : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  });
  const creditPending = () => creditWalletPending.value?.account === app.accountKey
    && creditWalletPending.value?.epoch === app.accountBindingEpoch;
  const walletAllowed = () => app.remoteWalletAccess.status === "ready" && !creditPending();
  const trialFundingCurrent = computed(() => {
    const target = trialReturn.value;
    return !!target && trialFundingReady.value && trial.authorityClaimNo === target.claimNo
      && trial.stateAccess.status === "ready" && options.forClaim(target.claimNo).access.status === "ready" && walletAllowed();
  });
  const trialFundingFromLastRead = computed(() => !!trialReturn.value && !!orderTopup.value
    && !trialFundingCurrent.value && !trialFundingDenied.value);
  const orderFunded = computed(() => !!orderTopup.value?.orderNo && !orders.remoteListDenied && walletAllowed() && topupCovered.value
    && (orderTopup.value.deadlineAt === null || topupNow.value < orderTopup.value.deadlineAt));
  const trialFunded = computed(() => trialFundingCurrent.value && topupCovered.value);
  /** A trade-in or keep-old-device purchase (no order, no trial record) once the balance covers it (B157). */
  const purchaseFunded = computed(() => !!purchaseCheckout.value && walletAllowed() && topupCovered.value);
  function continueTrialPayment(trialTopup: string) {
    if (trialReturn.value?.id !== trialTopup) return;
    requestedTrialScope.value = trialFundingScope.value;
    void refreshTrialFunding();
  }
  function cancelTrialPayment() {
    requestedTrialScope.value = "";
  }
  async function backToOrder() {
    const target = trialReturn.value;
    if (target) {
      if (returningToTrial.value || requestedTrialScope.value) return;
      // From a USDT sub-page that read the return as funded, the home under it forwards, so its unload keeps the trial
      // record (patch ND4). The home itself (or a sub-page with no home under it) judges on a fresh read of the trial
      // quote and the wallet below, never on what it read before it was hidden (review N01).
      if (trialFunded.value && returnThroughTopupHome(target.id)) return;
      continueTrialPayment(target.id);
      return;
    }
    if (purchaseCheckout.value && purchaseFunded.value) { returnToPurchase(purchaseCheckout.value); return; }
    const orderNo = orderTopup.value?.orderNo;
    if (!orderNo || !orderFunded.value) return;
    const scope = app.captureRemoteAccountRequest();
    const lookup = await orders.lookupRemoteOrder(orderNo, { fresh: true }).catch(() => null);
    if (!visible.value || app.accountKey !== scope.accountKey || app.accountBindingEpoch !== scope.epoch
      || orderTopup.value?.orderNo !== orderNo || !orderFunded.value || !lookup?.isCurrent()) return;
    const original = lookup.canonicalOrder;
    if (original?.orderNo !== orderNo || lookup.order?.status !== "placed" || original.expiresAt == null
      || original.expiresAt <= Date.now() || original.amountUsdt > app.user.usdtBalance) return;
    void navTo(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}&pay=1`);
  }
  watch([trialFundingScope, visible, foregroundReadAllowed], ([scope, shown, allowed], previous) => {
    if (scope && shown && allowed) void refreshTrialFunding(previous?.[0] === scope && (!previous[1] || !previous[2]));
  }, { immediate: true, flush: "post" });
  // A wallet refresh after a detected credit can supersede the first funding read.
  // Keep the tap until the existing read recovery resolves the same trial.
  watch([requestedTrialScope, trialFundingScope, visible, foregroundReadAllowed, orderTopupLeft,
    trialFundingDenied, () => app.remoteWalletAccess.status], async ([requested, scope, shown, allowed, left, denied, wallet]) => {
    if (!requested) return;
    if (!shown || requested !== scope || denied || wallet === "denied") {
      cancelTrialPayment();
      return;
    }
    const target = trialReturn.value;
    if (!allowed || left === null || !target) return;
    cancelTrialPayment();
    if (left !== 0 || returningToTrial.value) return;
    if (!markTrialTopupCheckout(target)) {
      toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
      return;
    }
    returningToTrial.value = true;
    forwardingTrialReturn = true;
    try {
      if (!await navReplace(trialTopupCheckoutHref(target))) forwardingTrialReturn = false;
    } finally {
      returningToTrial.value = false;
    }
  }, { flush: "post" });
  useVisibleInterval(() => { void nextTick(() => refreshTrialFunding()); }, 10_000,
    () => !!trialFundingScope.value && trialFundingReady.value && !trialFundingDenied.value);
  useAutoRecovery({
    active: () => !!trialFundingScope.value && visible.value && !trialFundingDenied.value,
    failed: () => !trialFundingReady.value,
    retry: () => refreshTrialFunding(),
    retryNotBefore: () => Math.max(trial.stateRetryNotBefore(), options.retryNotBefore()),
    repeatMs: 30_000,
  });
  watch(() => dep.paymentCreditRevision, (revision, previous) => {
    if (revision > previous) void refreshTrialFunding();
  });
  // A wallet read after a detected credit that failed is read again while a top-up page shows, until one succeeds
  // (review N05); the credited toast was already shown once and is not repeated.
  useAutoRecovery({
    failed: () => creditPending() && app.remoteWalletAccess.status !== "denied",
    active: () => visible.value, retry: () => refreshWalletAfterCredit(), retryNotBefore: app.fleetRetryNotBefore, repeatMs: 30_000,
  });


  return {
    load, sessionReady, trialTopupId, trialReturn, orderTopup, orderTopupLeft, shortfallPrecision, topupCovered, orderCloseLeft,
    orderFunded, trialFunded, purchaseFunded, returningToTrial, backToOrder, continueTrialPayment, cancelTrialPayment, trialFundingDenied, trialFundingDenial, trialFundingFromLastRead,
    /** True once 「返回继续支付」 has handed this trial return on to the checkout (the home then keeps its record on unload). */
    forwarding: () => forwardingTrialReturn,
  };
}

export type TopupReturn = ReturnType<typeof useTopupReturn>;
