import { captureTabSnapshotWrite, saveTabSnapshot, invalidateTabSnapshots } from "@/lib/tab-first-screen-snapshot";
import { isReadRefusal, isTransientReadFailure } from "@/lib/remote-read-failure";
import { createPassiveReadWindow } from "@/lib/passive-read-window";
import { computed, ref, watch } from "vue";
import { apiRuntimeConfig, earnConfigApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import type { EarnPhoneTiers, EarnTaskRoute } from "@/api/earn-config-api";
import { applyCanonicalPhoneTierYields } from "@/mock/phone-tiers";

type EarnConfigStatus = "idle" | "loading" | "ready" | "error" | "unavailable";

const phoneTiers = ref<EarnPhoneTiers | null>(null);
const status = ref<EarnConfigStatus>("idle");
const error = ref("");
const route = ref<EarnTaskRoute | null>(null);
const routeError = ref("");
let loadVersion = 0;
const tiersWindow = createPassiveReadWindow();
// Public tiers span anonymous launch and cookie restoration on the same API origin.
const tiersScope = () => apiRuntimeConfig.baseUrl;
let environmentInvalidated = false;
let inFlight: Promise<boolean> | null = null;

function clearEarnConfig() {
  loadVersion += 1;
  tiersWindow.invalidate("earn-config");
  inFlight = null;
  phoneTiers.value = null;
  route.value = null;
  routeError.value = "";
  status.value = "idle";
  error.value = "";
  if (remoteApiEnabled) applyCanonicalPhoneTierYields([]);
}
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  environmentInvalidated = true;
  clearEarnConfig();
}, { flush: "sync" });
// The anonymous launch already reads public tiers. A departing account also owns protected route data.
sessionVault.subscribe?.((previous, _next, continuation) => {
  if (previous && !continuation) clearEarnConfig();
});

// The mutable compatibility table is consumed by legacy presentation code.
// Clear its prototype rows immediately in server mode; only a validated
// /api/config/phone-tiers response is allowed to repopulate it.
if (remoteApiEnabled) applyCanonicalPhoneTierYields([]);

export function ensureEarnConfig(): Promise<boolean> {
  return tiersWindow.run(tiersScope(), "earn-config", refreshEarnConfig, undefined,
    () => status.value === "ready", 60_000, 30_000);
}

export function refreshEarnConfig(): Promise<boolean> {
  if (inFlight) return inFlight;
  tiersWindow.invalidate("earn-config", true);
  const promise = readEarnConfig();
  inFlight = promise;
  tiersWindow.remember(tiersScope(), "earn-config", promise, undefined, undefined, () => status.value === "ready");
  const clear = () => { if (inFlight === promise) inFlight = null; };
  void promise.then(clear, clear);
  return promise;
}

async function readEarnConfig(): Promise<boolean> {
  if (!remoteApiEnabled) return true;
  if (environmentInvalidated) return false;
  const version = ++loadVersion;
  const snapshotWrite = captureTabSnapshotWrite();
  status.value = "loading";
  error.value = "";
  try {
    const tiers = await earnConfigApi.phoneTiers();
    if (version !== loadVersion) return false;
    phoneTiers.value = tiers;
    applyCanonicalPhoneTierYields(tiers.tiers);
    status.value = "ready";
    error.value = "";
    const phone = tiers.tiers.find(tier => tier.tier === 3);
    saveTabSnapshot(snapshotWrite, "phoneYield", phone ? { usd: phone.baseRateUsdt, nex: phone.baseRateNex } : null, phone?.effectiveAt ?? null);
    return true;
  } catch (cause) {
    if (version !== loadVersion) return false;
    if (!isTransientReadFailure(cause)) {
      phoneTiers.value = null;
      invalidateTabSnapshots(["phoneYield"], snapshotWrite);
      applyCanonicalPhoneTierYields([]);
    }
    status.value = isReadRefusal(cause) ? "unavailable" : "error";
    error.value = cause instanceof Error ? cause.message : "E2_CONFIG_UNAVAILABLE";
    return false;
  }
}

async function refreshRoute(deviceVramGb: number): Promise<void> {
  if (!remoteApiEnabled || environmentInvalidated) return;
  const version = loadVersion;
  routeError.value = "";
  try {
    const next = await earnConfigApi.route(deviceVramGb);
    if (version !== loadVersion) return;
    route.value = next;
  } catch (cause) {
    if (version !== loadVersion) return;
    route.value = null;
    routeError.value = cause instanceof Error ? cause.message : "E2_TASK_ROUTE_UNAVAILABLE";
  }
}

export function useEarnConfig() {
  return {
    status: computed(() => status.value),
    error: computed(() => error.value),
    phoneTiers: computed(() => phoneTiers.value),
    route: computed(() => route.value),
    routeError: computed(() => routeError.value),
    refresh: refreshEarnConfig,
    ensure: ensureEarnConfig,
    refreshRoute,
  };
}
