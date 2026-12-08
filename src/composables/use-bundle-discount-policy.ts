import { computed, ref, shallowRef, watch } from "vue";
import { apiClient, apiRuntimeConfig, bundleDiscountApi, remoteApiEnabled } from "@/api/runtime";
import { isReadRefusal, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import type { BundleDiscountSnapshot } from "@/api/bundle-discount-api";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { hasVisiblePullRefresh } from "@/lib/active-page-refresh";
import { useApp } from "@/store/app";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";
import { useAutoRecovery } from "@/composables/use-auto-recovery";

let reading: { key: string; promise: Promise<BundleDiscountSnapshot> } | null = null;
function readPolicy(scope: ReturnType<typeof captureAccountScope>) {
  const key = JSON.stringify([scope, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]);
  if (reading?.key === key) return reading.promise;
  const promise = bundleDiscountApi.current().finally(() => {
    if (reading?.promise === promise) reading = null;
  });
  reading = { key, promise };
  return promise;
}

export function useBundleDiscountPolicy(enabled: () => boolean = () => true) {
  const app = useApp();
  const shown = ref(false);
  const policy = shallowRef<BundleDiscountSnapshot | null>(null);
  const failed = ref(false);
  const denied = ref<GeoPolicyErrorKind | "unknown" | null>(null);
  const retryable = ref(false);
  const retryNotBefore = () => apiClient.readCooldownUntil?.("/api/store/bundle-discount") ?? 0;
  const active = computed(() => {
    void app.accountBindingEpoch;
    return shown.value && enabled() && remoteApiEnabled
      && protectedReadReady(app.accountKey);
  });
  let pending: Promise<BundleDiscountSnapshot | null> | null = null;

  function refresh({ fresh = false } = {}): Promise<BundleDiscountSnapshot | null> {
    if (!active.value || !foregroundReadAllowed()
      || Date.now() < retryNotBefore()) return Promise.resolve(null);
    if (pending && !fresh) return pending;
    const scope = captureAccountScope();
    const current = () => pending === read && active.value && isCurrentAccountScope(scope);
    const read = (fresh ? bundleDiscountApi.current() : readPolicy(scope)).then(snapshot => {
      if (!current()) return null;
      policy.value = snapshot.serverCanonical === true ? snapshot : null;
      failed.value = !policy.value;
      denied.value = null;
      retryable.value = false;
      return policy.value;
    }).catch((cause: unknown) => {
      if (!current()) return null;
      denied.value = isReadRefusal(cause) ? geoPolicyErrorKind(cause) ?? "unknown" : null;
      retryable.value = !denied.value && isTransientReadFailure(cause);
      if (!retryable.value) policy.value = null;
      failed.value = true;
      return null;
    }).finally(() => {
      if (pending === read) pending = null;
    });
    pending = read;
    return read;
  }

  onShow(() => { shown.value = true; });
  onHide(() => { shown.value = false; });
  watch([() => app.accountKey, () => app.accountBindingEpoch, () => apiRuntimeConfig.environment, () => apiRuntimeConfig.baseUrl], () => {
    policy.value = null;
    failed.value = false;
    denied.value = null;
    retryable.value = false;
    pending = null;
    void refresh();
  });
  watch(active, ready => { if (ready) void refresh(); });
  watch(foregroundReadAllowed, allowed => {
    if (allowed && active.value && !retryable.value) void refresh();
  });
  useAutoRecovery({
    active: () => active.value,
    failed: () => retryable.value,
    retry: () => refresh(),
    retryNotBefore,
    repeatMs: 30_000,
    repeatWhile: () => !hasVisiblePullRefresh(),
  });

  return { policy, failed, denied, retryable, retryNotBefore, refresh };
}
