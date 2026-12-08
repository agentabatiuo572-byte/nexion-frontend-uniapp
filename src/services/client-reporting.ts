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

let firstOpenAttempted = false;

export async function reportNativeFirstOpen(): Promise<void> {
  if (!remoteApiEnabled || firstOpenAttempted) return;
  const platform = readNativeAppPlatform();
  if (!platform) return;
  firstOpenAttempted = true;
  try {
    const installationId = getDeviceId();
    const pending = uni.getStorageSync(FIRST_OPEN_PENDING_KEY);
    if (pending === "" || pending === null || pending === undefined) return;
    if (pending !== installationId) {
      uni.removeStorageSync(FIRST_OPEN_PENDING_KEY);
      return;
    }
    const version = readNativePackageVersion();
    if (!version) return;
    const receipt = await apiClient.request<{ recorded?: unknown } | null>({
      method: "POST",
      path: "/api/app/installations/first-open",
      authenticated: false,
      body: { installationId, platform, appVersion: version.name, appBuild: String(version.build) },
    });
    if (typeof receipt?.recorded !== "boolean") return;
    uni.removeStorageSync(FIRST_OPEN_PENDING_KEY);
  } catch {
    // Leave the marker for the next launch if the report did not complete.
  }
}
