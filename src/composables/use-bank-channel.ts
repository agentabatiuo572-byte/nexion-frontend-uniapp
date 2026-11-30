import { computed, ref, watch } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { findResumablePaymentIntent } from "@/lib/hosted-payment";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useDeposits } from "@/store/deposits";
import { useFx } from "@/store/fx";

/**
 * Whether the bank top-up channel is hidden (the top-up home, and the USDT pages' 改用银行卡支付 or 联系客服). The page
 * reads the bank channel config itself, so a channel turned back on (or another account) shows again.
 */
export function useBankChannelHidden() {
  const app = useApp();
  const auth = useAuth();
  const dep = useDeposits();
  const fx = useFx();
  const sessionReady = computed(() => {
    void app.accountBindingEpoch;
    return binarySessionReady({
      remote: remoteApiEnabled, authenticated: auth.isAuthenticated, accountId: auth.accountId,
      appAccountKey: app.accountKey, sessionUserId: sessionVault.read()?.user.userId ?? null,
    });
  });
  watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch], ([ready]) => { if (ready) void fx.load(); }, { immediate: true });
  onShow(() => { if (sessionReady.value) void fx.load(); });
  // Only hide the bank channel once this account's bank orders are read and none can be resumed;
  // until then (config or orders still loading) the channel stays.
  // Latched per account binding: later background refreshes briefly report "loading" and must not bring the segment back.
  // Sync flush: a queued refresh can turn "ready" back into "loading" in the same tick.
  const bankOrdersReadFor = ref("");
  const accountBinding = computed(() => `${app.accountKey}:${app.accountBindingEpoch}`);
  watch([() => dep.remoteReceiptInitialStatus, accountBinding], ([status]) => {
    if (status === "ready" && dep.currentAccountKey() === app.accountKey) bankOrdersReadFor.value = accountBinding.value;
  }, { immediate: true, flush: "sync" });
  const bankOrdersRead = computed(() => bankOrdersReadFor.value === accountBinding.value);
  const bankHidden = computed(() => remoteApiEnabled
    ? fx.configReady && !fx.vietQrEnabled && bankOrdersRead.value && !findResumablePaymentIntent(dep.intents)
    : !dep.bankRailAvailable);
  return { bankHidden, bankOrdersRead };
}
