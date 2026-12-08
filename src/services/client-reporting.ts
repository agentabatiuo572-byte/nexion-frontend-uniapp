import { watch } from "vue";
import { apiClient, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useAuth } from "@/store/auth";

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
    // POST /api/app/presence/heartbeat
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

export type DownloadClickTarget = "ios" | "android" | "official";

export function reportDownloadClick(target: DownloadClickTarget): void {
  if (!remoteApiEnabled) return;
  const session = sessionVault.read();
  if (!session?.accessToken) return;
  const auth = useAuth();
  if (!auth.isAuthenticated || auth.accountId !== `user:${session.user.userId}`) return;

  // POST /api/app/download-clicks carries a Bearer but does not manage the session.
  void apiClient.request({
    method: "POST",
    path: "/api/app/download-clicks",
    authenticated: false,
    headers: { Authorization: `Bearer ${session.accessToken}` },
    body: { target },
    keepalive: true,
  }).catch(() => undefined);
}
