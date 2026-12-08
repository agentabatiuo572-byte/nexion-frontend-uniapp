import { computed, inject, onBeforeUnmount, onMounted, onScopeDispose, ref, watch, type Ref } from "vue";
import { TAB_LIFECYCLE, onHide, onShow, onUnload } from "@/composables/use-tab-page-lifecycle";
import { apiRuntimeConfig, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { currentBoundAccountScope } from "@/lib/account-scope";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { useApp } from "@/store/app";

interface SharedReadEntry {
  scopeKey: string;
  inFlight: Promise<unknown> | null;
}

const sharedReads = new Map<string, SharedReadEntry>();
const sharedClaimRevision = ref(0);

export interface UseBoundAccountReadOptions {
  /** Explicit visibility signal; defaults to page/tab lifecycle visibility. */
  visible?: Ref<boolean> | (() => boolean);
  /** Additional gate (for example `!publicOnly.value`). */
  enabled?: Ref<boolean> | (() => boolean);
  /** Extra reactive key (such as locale or API origin) that re-reads when changed while visible. */
  scopeKey?: () => string;
  /** Allow a fresh read on each new visible visit (onHide -> onShow) in addition to each bound epoch. */
  perVisit?: boolean;
  /** Process-wide dedupe key shared across mounted shell instances (once per bound account epoch). */
  sharedKey?: string;
  /** Existing store on-demand read method. */
  read: () => Promise<unknown> | void;
}

/**
 * Shared consumer-owned read trigger: runs `read` when the consumer is visible
 * and the current account is fully bound (session ready, global epoch matching,
 * and every account-scoped store finished rebinding). Re-runs if the account
 * switches or rebinds while visible, reads once per epoch (or per visible visit
 * when `perVisit` is true), and coalesces concurrent calls for the same key.
 */
export function useBoundAccountRead(options: UseBoundAccountReadOptions) {
  const app = useApp();
  let isVisible: Ref<boolean>;
  if (options.visible) {
    isVisible = computed(() => (typeof options.visible === "function" ? options.visible() : options.visible!.value));
  } else {
    const shown = ref(false);
    const hasTabLifecycle = !!inject(TAB_LIFECYCLE, null);
    onShow(() => { shown.value = true; });
    if (!hasTabLifecycle) onMounted(() => { shown.value = true; });
    onHide(() => { shown.value = false; });
    onUnload(() => { shown.value = false; });
    onBeforeUnmount(() => { shown.value = false; });
    isVisible = shown;
  }

  const visit = ref(0);
  watch(() => isVisible.value && (!remoteApiEnabled || foregroundReadAllowed()), (visible, wasVisible) => {
    if (visible && !wasVisible) visit.value += 1;
  }, { immediate: true, flush: "sync" });

  const sessionRevision = ref(sessionVault.revision());
  const stopSession = sessionVault.subscribe?.(() => {
    sessionRevision.value = sessionVault.revision();
  });

  const isEnabled = computed(() => {
    if (options.enabled === undefined) return true;
    return typeof options.enabled === "function" ? options.enabled() : options.enabled.value;
  });

  const boundScopeKey = computed(() => {
    void sessionRevision.value;
    const bound = currentBoundAccountScope();
    const extra = options.scopeKey?.() ?? "";
    if (!remoteApiEnabled) {
      return JSON.stringify(["mock", bound.accountKey, bound.epoch, app.accountBindingEpoch, extra]);
    }
    const current = remoteAccountScope.snapshot();
    const session = sessionVault.read();
    if (!session?.accessToken) return "";
    const expectedKey = `user:${session.user.userId}`;
    if (
      current.accountKey !== expectedKey
      || bound.accountKey !== expectedKey
      || bound.epoch !== current.epoch
      || app.accountKey !== expectedKey
      || !protectedReadReady(expectedKey)
    ) {
      return "";
    }
    return JSON.stringify([
      bound.accountKey,
      bound.epoch,
      app.accountBindingEpoch,
      apiRuntimeConfig.environment,
      apiRuntimeConfig.baseUrl,
      extra,
    ]);
  });

  const runKey = computed(() => {
    if (!isVisible.value || !isEnabled.value) return "";
    if (remoteApiEnabled && !foregroundReadAllowed()) return "";
    const scope = boundScopeKey.value;
    if (!scope) return "";
    if (options.sharedKey || !options.perVisit) return scope;
    return `${visit.value}:${scope}`;
  });

  let lastKey = "";
  let localInFlight: { key: string; promise: Promise<unknown> } | null = null;
  let disposed = false;

  onScopeDispose(() => {
    disposed = true;
    localInFlight = null;
    stopSession?.();
  });

  function runForKey(key: string, force = false): Promise<unknown> {
    if (disposed || !key) return Promise.resolve();
    if (options.sharedKey) {
      const sharedKey = options.sharedKey;
      const existing = sharedReads.get(sharedKey);
      if (!force && existing?.scopeKey === key) {
        return existing.inFlight ?? Promise.resolve();
      }
      const entry: SharedReadEntry = { scopeKey: key, inFlight: null };
      sharedReads.set(sharedKey, entry);
      const promise = Promise.resolve().then(() => {
        if (sharedReads.get(sharedKey) !== entry) return;
        if (disposed || runKey.value !== key) {
          sharedReads.delete(sharedKey);
          sharedClaimRevision.value += 1;
          return;
        }
        return options.read();
      }).finally(() => {
        if (entry.inFlight === promise) entry.inFlight = null;
      });
      entry.inFlight = promise;
      return promise;
    }
    if (!force && lastKey === key) {
      return localInFlight?.key === key ? localInFlight.promise : Promise.resolve();
    }
    lastKey = key;
    const promise = Promise.resolve().then(() => {
      if (disposed || runKey.value !== key) return;
      return options.read();
    }).finally(() => {
      if (localInFlight?.promise === promise) localInFlight = null;
    });
    localInFlight = { key, promise };
    return promise;
  }

  if (options.sharedKey) {
    watch([runKey, sharedClaimRevision], ([key]) => {
      if (!key) return;
      void runForKey(key);
    }, { immediate: true, flush: "post" });
  } else {
    watch(runKey, (key) => {
      if (!key) return;
      void runForKey(key);
    }, { immediate: true, flush: "post" });
  }

  return {
    ready: computed(() => boundScopeKey.value !== ""),
    trigger(force = false) { return runForKey(runKey.value, force); },
  };
}
