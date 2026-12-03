import { computed, onBeforeUnmount, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { findResumablePaymentIntent } from "@/lib/hosted-payment";
import { hasVisiblePullRefresh, registerActivePageRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useAutoRecovery } from "./use-auto-recovery";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useDeposits } from "@/store/deposits";
import { useFx } from "@/store/fx";

export function useBankChannelHidden(route: string, options: {
  active?: () => boolean;
  bankMode?: () => boolean;
  originalIntentNo?: () => string | undefined;
  selectedIntentNo?: () => string | undefined;
  additionalPull?: () => Promise<boolean>;
} = {}) {
  const app = useApp();
  const auth = useAuth();
  const dep = useDeposits();
  const fx = useFx();
  const shown = ref(false);
  const sessionReady = computed(() => {
    void app.accountBindingEpoch;
    return binarySessionReady({
      remote: remoteApiEnabled, authenticated: auth.isAuthenticated, accountId: auth.accountId,
      appAccountKey: app.accountKey, sessionUserId: sessionVault.read()?.user.userId ?? null,
    });
  });
  const visible = () => shown.value && sessionReady.value && (options.active?.() ?? true);
  const dispatch = (reauthorize = false) => dep.refreshRemoteVietQrDeposits({
    visible, reauthorize, intentNo: options.originalIntentNo?.() ?? options.selectedIntentNo?.(),
  });

  async function refreshPayments(pull = false): Promise<boolean> {
    const original = options.originalIntentNo?.();
    const selected = options.selectedIntentNo?.();
    const denied = !!dep.paymentDenial;
    if (original) dep.requireRemoteVietQrIntentCheck(original);
    const result = await dispatch(true);
    if (result !== "confirmed" || !visible()) return false;
    const detailNo = original ?? (selected && dep.paymentDetailFailures.has(selected) ? selected : undefined);
    if (!detailNo || (denied && dep.canUseRemoteVietQrPayment(detailNo) && dep.remoteVietQrDetail(detailNo))) return true;
    if (!pull && !original) return true;
    return await dep.refreshRemoteVietQrIntent(detailNo, visible, true) === "confirmed";
  }

  let release = () => {};
  onShow(() => { shown.value = true; });
  const hide = () => { shown.value = false; release(); };
  onHide(hide);
  onBeforeUnmount(hide);
  watch([visible, () => app.accountBindingEpoch], ([active]) => {
    release();
    if (!active || !remoteApiEnabled) return;
    release = registerActivePageRefresh(async () => {
      const [payment, additional] = await Promise.all([refreshPayments(true), options.additionalPull?.(),
        fx.readDenial ? fx.load(true) : undefined]);
      if (!payment || additional === false || fx.readDenial) throw new Error("VIETQR_TOPUP_READ_FAILED");
    }, route);
  }, { flush: "post" });
  watch([visible, foregroundReadAllowed, () => app.accountBindingEpoch], ([active, allowed]) => {
    if (!active || !allowed || !remoteApiEnabled) return;
    void fx.load(true);
    void refreshPayments();
  }, { immediate: true, flush: "post" });
  useAutoRecovery({
    active: visible,
    failed: () => !!dep.paymentListFailure && !dep.paymentDenial && !dep.paymentListReading,
    retry: () => dispatch(),
    retryNotBefore: () => dep.paymentListFailure?.retryAt ?? 0,
    repeatMs: 30_000,
    repeatWhile: () => !hasVisiblePullRefresh() || !!options.bankMode?.()
      && (!!options.originalIntentNo?.() || dep.hasPendingRemoteVietQrWork(options.selectedIntentNo?.())),
    pullManagedByPage: true,
  });
  useAutoRecovery({
    active: () => visible() && !options.bankMode?.(),
    failed: () => fx.canRecover && !fx.loading,
    retry: () => fx.load(), retryNotBefore: fx.retryNotBefore,
  });
  const bankOrdersRead = computed(() => dep.currentAccountKey() === app.accountKey
    && dep.paymentListConfirmedAt !== null && !dep.paymentDenial);
  const bankCreateRecovery = computed(() => sessionReady.value && dep.currentAccountKey() === app.accountKey
    && dep.remoteBankCreatePending);
  const bankHidden = computed(() => remoteApiEnabled
    ? fx.configReady && !fx.vietQrEnabled && bankOrdersRead.value
      && !bankCreateRecovery.value && !findResumablePaymentIntent(dep.intents)
    : !dep.bankRailAvailable);
  const bankNewAvailable = computed(() => remoteApiEnabled ? fx.configReady && fx.vietQrEnabled : dep.bankRailAvailable);
  return { bankHidden, bankNewAvailable, bankOrdersRead, bankCreateRecovery };
}
