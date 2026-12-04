import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { apiClient, remoteApiEnabled, sessionVault, supportApi } from "@/api/runtime";
import { STRONG_REMINDER_PATH, type PendingStrongReminder } from "@/api/support-api";
import { createAbortController } from "@/lib/abort-controller-compat";
import { hasVisiblePullRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { isReadAuthorizationDenial, READ_RECOVERY_DELAYS_MS } from "@/lib/remote-read-failure";
import type { ConvMessage } from "@/domain/support";

export interface StrongReminderView {
  messageId: number;
  conversationNo: string;
  content: string;
  /** Backend LocalDateTime, the same format as conversation messages. */
  createdAt: string;
  /** null: no name, the UI shows the dedicated-support fallback. */
  senderName: string | null;
  /** The author's own photo once read; null shows the brand cartoon (reading, failed, none). */
  avatarSrc: string | null;
}

export type StrongReminderSurface = "none" | "dialog" | "bar";

function revokeAvatar(source: string) {
  if (source.startsWith("blob:") && typeof URL !== "undefined") URL.revokeObjectURL(source);
}

function avatarKey(author: Pick<ConvMessage, "senderId" | "authorConfidence"> & {
  senderAvatar?: ConvMessage["senderAvatar"] | null;
}) {
  const { senderId, authorConfidence, senderAvatar } = author;
  return authorConfidence === "VERIFIED" && senderId && senderAvatar
    ? `${senderId}:${senderAvatar.assetId}:${senderAvatar.version}`
    : null;
}

export const useStrongReminder = defineStore("strongReminder", () => {
  const pending = shallowRef<PendingStrongReminder | null>(null);
  const avatarSrc = ref<string | null>(null);
  const collapsed = ref(new Set<number>());
  const reminder = computed<StrongReminderView | null>(() => {
    if (!pending.value) return null;
    const { messageId, conversationNo, content, createdAt, senderName } = pending.value;
    return { messageId, conversationNo, content, createdAt, senderName, avatarSrc: avatarSrc.value };
  });
  const surface = computed<StrongReminderSurface>(() => {
    if (!pending.value) return "none";
    return collapsed.value.has(pending.value.messageId) ? "bar" : "dialog";
  });

  function collapse(): void {
    if (pending.value) collapsed.value.add(pending.value.messageId);
  }

  // impl-appsr2 calls reportOpened only after reaching the current advisor's writable chat.
  function openConversation(): void {
  }

  let accountKey = "default";
  let accountEpoch = 0;
  let requests = createAbortController();
  let active = false;
  let readVersion = 0;
  let reading: Promise<void> | null = null;
  let readQueued = false;
  let reporting = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryAttempt = 0;
  let readFailed = false;
  let releaseRecovery: (() => void) | undefined;
  const avatars = new Map<string, string>();
  const loadingAvatars = new Set<string>();

  function hasAccount() {
    const session = sessionVault.read();
    return remoteApiEnabled && !!session?.accessToken && accountKey === `user:${session.user.userId}`;
  }

  const canRead = () => active && foregroundReadAllowed() && hasAccount();
  const retryNotBefore = () => apiClient.readCooldownUntil?.(STRONG_REMINDER_PATH) ?? 0;

  function clearRetry() {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }

  function resetRecovery() {
    clearRetry();
    readFailed = false;
    retryAttempt = 0;
  }

  function scheduleRecovery() {
    if (!readFailed || !canRead() || retryTimer !== undefined) return;
    const delay = READ_RECOVERY_DELAYS_MS[retryAttempt] ?? (hasVisiblePullRefresh() ? undefined : 30_000);
    if (delay === undefined) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      retryAttempt += 1;
      void refresh();
    }, Math.max(delay, retryNotBefore() - Date.now()));
  }

  async function loadAvatar(value: PendingStrongReminder, key: string, epoch: number, signal: AbortSignal) {
    loadingAvatars.add(key);
    let source: string | undefined;
    try {
      source = await supportApi.authorAvatarContent(value.senderId, signal);
      if (epoch !== accountEpoch) return;
      // The download serves the author's current photo. Confirm the resource revision
      // against the source message, as the conversation page does.
      const before = value.messageId + 1;
      const conversation = await supportApi.conversation(value.conversationNo, Number.isSafeInteger(before) ? before : undefined);
      if (epoch !== accountEpoch || conversation.id !== value.conversationNo) return;
      const author = conversation.messages.find(message => message.id === String(value.messageId));
      if (!author || avatarKey(author) !== key) return;
      avatars.set(key, source);
      if (pending.value && avatarKey(pending.value) === key) avatarSrc.value = source;
      source = undefined;
    } catch {
      // The existing UI shows the brand avatar whenever the photo is unavailable.
    } finally {
      if (source) revokeAvatar(source);
      if (epoch === accountEpoch) loadingAvatars.delete(key);
    }
  }

  function applyPending(value: PendingStrongReminder | null) {
    const key = value && avatarKey(value);
    const cached = key ? avatars.get(key) : undefined;
    avatarSrc.value = cached ?? null;
    pending.value = value;
    if (value && key && !cached && !loadingAvatars.has(key)) {
      void loadAvatar(value, key, accountEpoch, requests.signal);
    }
  }

  function invalidateAccountData() {
    accountEpoch += 1;
    requests.abort();
    requests = createAbortController();
    reporting = false;
    readQueued = false;
    resetRecovery();
    applyPending(null);
    for (const source of avatars.values()) revokeAvatar(source);
    avatars.clear();
    loadingAvatars.clear();
  }

  function bindAccount(next: string, reason: "resume" | "new-login" = "resume") {
    if (next === accountKey && reason === "resume") return;
    accountKey = next;
    collapsed.value.clear();
    stop();
    invalidateAccountData();
  }

  function refresh(): Promise<void> {
    if (!canRead()) return Promise.resolve();
    readQueued = true;
    if (!reading && !reporting) {
      reading = Promise.resolve().then(async () => {
        while (readQueued && canRead() && !reporting) {
          readQueued = false;
          if (retryNotBefore() > Date.now()) {
            readFailed = true;
            break;
          }
          const epoch = accountEpoch;
          const version = readVersion;
          try {
            const value = await supportApi.strongReminder(requests.signal);
            if (epoch !== accountEpoch || version !== readVersion || !canRead() || readQueued) continue;
            resetRecovery();
            applyPending(value);
          } catch (cause) {
            if (epoch !== accountEpoch) continue;
            if (isReadAuthorizationDenial(cause)) invalidateAccountData();
            else if (version === readVersion && canRead()) readFailed = true;
          }
        }
      }).finally(() => {
        reading = null;
        if (readQueued && canRead() && !reporting) void refresh();
        else scheduleRecovery();
      });
    }
    return reading ?? Promise.resolve();
  }

  async function reportOpened(messageId: number) {
    if (!hasAccount() || reporting) return;
    const epoch = accountEpoch;
    reporting = true;
    // A pre-write GET cannot supersede the authoritative write response.
    readVersion += 1;
    collapsed.value.add(messageId);
    try {
      const value = await supportApi.reportStrongReminderOpened(messageId, requests.signal);
      if (epoch !== accountEpoch) return;
      resetRecovery();
      applyPending(value);
    } catch (cause) {
      if (epoch !== accountEpoch) return;
      if (isReadAuthorizationDenial(cause)) invalidateAccountData();
      else readQueued = true;
    } finally {
      if (epoch === accountEpoch) {
        reporting = false;
        if (readQueued) await refresh();
      }
    }
  }

  function start() {
    if (active || !hasAccount()) return;
    active = true;
    releaseRecovery = registerPageRecovery({
      failed: () => readFailed,
      pending: () => reading !== null,
      retry: async () => {
        resetRecovery();
        await (reading ?? refresh());
        return !readFailed;
      },
      quiet: () => true,
    });
    void refresh();
  }

  function stop() {
    if (!active) return;
    active = false;
    readVersion += 1;
    readQueued = false;
    resetRecovery();
    releaseRecovery?.();
    releaseRecovery = undefined;
  }

  watch(foregroundReadAllowed, allowed => {
    if (!active) return;
    if (allowed) void refresh();
    else resetRecovery();
  }, { flush: "sync" });

  const unsubscribeSession = sessionVault.subscribe?.((_previous, next, continuation) => {
    if (!continuation && (!next || accountKey !== `user:${next.user.userId}`)) {
      stop();
      invalidateAccountData();
    }
  });
  onScopeDispose(() => {
    unsubscribeSession?.();
    stop();
    invalidateAccountData();
  });

  return { reminder, surface, collapse, openConversation, bindAccount, start, stop, refresh, reportOpened };
});
