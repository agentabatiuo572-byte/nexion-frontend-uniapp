import { watch } from "vue";
import { apiClient, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { FIRST_OPEN_PENDING_KEY, getDeviceId } from "@/lib/device-id";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { readNativeAppPlatform, readNativePackageVersion } from "@/lib/native-app-info";

export function installPresenceHeartbeat(
  heartbeatSeconds: () => number | null,
  signedIn: () => boolean,
): () => void {
  if (!remoteApiEnabled) return () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  let activeSeconds: number | null = null;

  function stop() {
    clearInterval(timer);
    timer = undefined;
    activeSeconds = null;
  }

  function send() {
    if (!foregroundReadAllowed() || !signedIn()) return;
    void apiClient.request({
      method: "POST",
      path: "/api/app/presence/heartbeat",
      body: {},
      retryAfterAuth: "refresh-only",
    }).catch(() => undefined);
  }

  function sync() {
    const seconds = foregroundReadAllowed() && signedIn() ? heartbeatSeconds() : null;
    if (seconds === activeSeconds) return;
    stop();
    if (seconds === null) return;
    activeSeconds = seconds;
    send();
    timer = setInterval(send, seconds * 1000);
  }

  const unwatch = watch([foregroundReadAllowed, heartbeatSeconds, signedIn], sync, { immediate: true, flush: "sync" });
  const unsubscribe = sessionVault.subscribe?.((_previous, _next, continuation) => {
    if (continuation) return;
    stop();
    sync();
  });
  return () => {
    unwatch();
    unsubscribe?.();
    stop();
  };
}

const FIRST_OPEN_MAX_ATTEMPTS = 5;
let firstOpenAttempts = 0;
let firstOpenInFlight = false;
let firstOpenRetryQueued = false;
let firstOpenAcknowledged = false;

export async function reportNativeFirstOpen(): Promise<void> {
  if (!remoteApiEnabled || firstOpenAcknowledged || firstOpenAttempts >= FIRST_OPEN_MAX_ATTEMPTS) return;
  if (firstOpenInFlight) {
    // A recovery trigger can arrive before the failing request settles.
    firstOpenRetryQueued = true;
    return;
  }

  firstOpenInFlight = true;
  try {
    const platform = readNativeAppPlatform();
    if (!platform) return;
    const installationId = getDeviceId();
    const pending = uni.getStorageSync(FIRST_OPEN_PENDING_KEY);
    if (pending === "" || pending === null || pending === undefined) return;
    if (pending !== installationId) {
      uni.removeStorageSync(FIRST_OPEN_PENDING_KEY);
      return;
    }
    const version = readNativePackageVersion();
    if (!version) return;
    firstOpenAttempts += 1;
    const receipt = await apiClient.request<{ recorded?: unknown } | null>({
      method: "POST",
      path: "/api/app/installations/first-open",
      authenticated: false,
      body: { installationId, platform, appVersion: version.name, appBuild: String(version.build) },
    });
    if (typeof receipt?.recorded !== "boolean") return;
    firstOpenAcknowledged = true;
    uni.removeStorageSync(FIRST_OPEN_PENDING_KEY);
  } catch {
    // Keep the marker when a report fails, so the next trigger can retry.
  } finally {
    firstOpenInFlight = false;
    if (firstOpenRetryQueued) {
      firstOpenRetryQueued = false;
      void reportNativeFirstOpen();
    }
  }
}
