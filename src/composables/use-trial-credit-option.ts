import { computed, onBeforeUnmount, watch } from "vue";
import type { TrialPurchaseOption } from "@/api/trial-api";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { hasVisiblePullRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useTrialAuthorityRead } from "@/composables/use-trial-authority-read";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialCheckout } from "@/store/trial-checkout";
import { trialExternalCreatePending } from "@/store/purchase-payment";
import { trialOptionReadFailed, useTrialPurchaseOptions } from "@/store/trial-purchase-options";

/**
 * The store's trial-credit entry (PLAN §2.3, R14): a product shows the 「可用试用抵扣金」 tag, the detail entry and the tray
 * note only while the trial can still buy with its credit (active, deduction period or extended hold all map to
 * "active"/"grace"), the list for the current claim has been read, and this product is on it, buyable now, not the
 * user's own trial device and carries a server quote. Loading, failed and unsupported lists show nothing, so the store
 * reads exactly as it does without the feature.
 */
export function useTrialPurchaseConfirmation() {
  const trial = useFreeTrial(), checkout = useTrialCheckout();
  return computed(() => {
    const original = checkout.originalPurchase;
    return trial.legacyConversionPending || trialExternalCreatePending(trial.displayState?.claimNo)
      || checkout.outcome.status === "submitting" || checkout.outcome.status === "processing"
      || original?.status === "PROCESSING" || original?.status === "CREATING" || original?.status === "SUBMIT_UNKNOWN";
  });
}

export function useTrialCreditOption(productNo: () => string | undefined, forConfirmationNote = false) {
  const trial = useFreeTrial(), options = useTrialPurchaseOptions(), checkout = useTrialCheckout();
  const confirming = useTrialPurchaseConfirmation();
  return computed<TrialPurchaseOption | null>(() => {
    const state = trial.displayState;
    if (!state?.claimNo || !trial.conversionWindowOpen || options.claimNo !== state.claimNo
        || options.current.status !== "ready") return null;
    if (forConfirmationNote ? !confirming.value
      : state.claimNo !== trial.authorityClaimNo || checkout.originalPurchase || confirming.value || trial.authorityResultUnknown) return null;
    const no = productNo();
    return options.current.options.find((option) => option.productNo === no
      && option.canBuy && !option.isTrialProduct && option.quote !== undefined) ?? null;
  });
}

/**
 * Visible consumers share one authoritative list read per claim. Pages call the returned
 * refresh alongside their other pull-to-refresh reads.
 */
export function useTrialCreditOptionsRead(visible: () => boolean, takeEntryProduct?: () => string | undefined,
  { pullManagedByPage = false } = {}) {
  const trial = useFreeTrial();
  const options = useTrialPurchaseOptions();
  const confirming = useTrialPurchaseConfirmation();
  const claim = computed(() => {
    if (pullManagedByPage && trial.lastReadFailed) return null;
    const state = trial.displayState;
    return state?.claimNo === trial.authorityClaimNo && (state?.status === "active" || state?.status === "grace")
      ? state.claimNo : null;
  });
  const active = () => visible() && claim.value !== null;
  const failed = () => active() && (options.current.status === "failed"
    || (options.current.status === "ready" && options.current.options.some(trialOptionReadFailed)));
  const denied = () => active() && options.current.access.status === "denied";
  async function read(recoverDenied = false) {
    if (active() && foregroundReadAllowed() && options.claimNo === claim.value
        && options.current.status !== "unsupported" && options.current.status !== "not-convertible") await options.refresh(recoverDenied);
  }
  const recovery = useAutoRecovery({
    active, failed: () => failed() && !denied(), retry: () => read(), retryNotBefore: options.retryNotBefore, quiet: () => trial.authorityResultUnknown || confirming.value, repeatMs: 30_000,
    pullManagedByPage,
    repeatWhile: () => !hasVisiblePullRefresh(),
  });
  let unregister = () => {};
  watch(active, shown => {
    unregister();
    if (shown && !pullManagedByPage) unregister = registerPageRecovery({
      failed: denied, pending: () => false, retry: async () => { await read(true); return !denied(); }, quiet: () => false,
    });
  }, { immediate: true });
  onBeforeUnmount(() => unregister());
  watch([visible, claim, foregroundReadAllowed], ([shown, claimNo, allowed], previous) => {
    if (!shown) return;
    if (claimNo === null) {
      if (!trial.displayState || !["active", "grace"].includes(trial.displayState.status)) options.bindClaim(null);
      return;
    }
    const productNo = takeEntryProduct?.();
    if (options.claimNo !== claimNo || productNo) options.bindClaim(claimNo, productNo);
    if (allowed && denied() && previous?.[1] === claimNo && (!previous[0] || !previous[2])) void read(true);
    else if (allowed && (!failed() || productNo)) void read();
  }, { immediate: true });
  return { refresh: () => denied() ? read(true) : failed() ? recovery.retry() : read() };
}

/** A shop pull reads the trial first, then refreshes the list for that claim. */
export function useStoreTrialCreditRead(visible: () => boolean) {
  const authority = useTrialAuthorityRead(visible, { pullManagedByPage: true });
  const options = useTrialCreditOptionsRead(visible, undefined, { pullManagedByPage: true });
  watch([visible, foregroundReadAllowed], ([shown, allowed]) => {
    if (shown && allowed && !authority.failed()) void authority.refresh();
  }, { immediate: true });
  return {
    async refresh() {
      if (await authority.refresh()) await options.refresh();
    },
  };
}
