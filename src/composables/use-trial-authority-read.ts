import { onBeforeUnmount, watch } from "vue";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { remoteApiEnabled } from "@/api/runtime";
import { hasVisiblePullRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { useAutoRecovery } from "./use-auto-recovery";

export function useTrialAuthorityRead(visible: () => boolean, options: {
  eligibilityFallback?: boolean;
  pullManagedByPage?: boolean;
} = {}) {
  const trial = useFreeTrial(), sheet = useTrialClaimSheet();
  const active = () => visible() && !sheet.open;
  const failed = () => remoteApiEnabled && trial.lastReadFailed && !trial.authorityResultUnknown;
  const fallback = options.eligibilityFallback ? active : undefined;
  const recovery = useAutoRecovery({
    active, failed: () => failed() && !trial.stateReadDenied,
    retryNotBefore: trial.stateRetryNotBefore,
    retry: () => trial.recoverVisible(fallback),
    pullManagedByPage: options.pullManagedByPage,
    repeatMs: 30_000,
    repeatWhile: () => !hasVisiblePullRefresh(),
  });
  let unregister = () => {};
  const denied = () => trial.stateReadDenied || trial.eligibilityReadDenied;
  const retryDenied = async () => {
    if (trial.stateReadDenied) await trial.recoverVisible(fallback, true);
    if (trial.eligibilityReadDenied) await trial.refreshEligibilityRemote(true);
    return !denied();
  };
  watch([visible, foregroundReadAllowed], ([shown, allowed], [wasShown, wasAllowed]) => {
    unregister();
    if (!shown || !remoteApiEnabled) return;
    unregister = registerPageRecovery({ failed: () => active() && denied(), pending: () => false,
      retry: options.pullManagedByPage ? undefined : retryDenied, quiet: () => false });
    if (allowed && active() && (!wasShown || !wasAllowed) && denied()) void retryDenied();
  });
  onBeforeUnmount(() => unregister());
  function refresh(): Promise<boolean> {
    if (!active()) return Promise.resolve(false);
    if (denied()) return retryDenied();
    return failed() ? recovery.retry() : trial.refreshVisible(fallback ?? false);
  }
  return { failed, refresh };
}
