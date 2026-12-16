import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, shallowRef, watch } from "vue";
import { apiClient, remoteApiEnabled, sessionVault, supportApi } from "@/api/runtime";
import { STRONG_REMINDER_PATH, type PendingStrongReminder } from "@/api/support-api";
import { createAbortController } from "@/lib/abort-controller-compat";
import { hasVisiblePullRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { isReadAuthorizationDenial, isTransientReadFailure, READ_RECOVERY_DELAYS_MS } from "@/lib/remote-read-failure";
import type { ConvMessage } from "@/domain/support";
import { otherVisibleModalOccupied, visibleModalExiting, visibleModalHost } from "@/composables/use-visible-modal";
import { isPublicAuthRoute, isPublicReadingRoute } from "@/lib/auth-route-visibility";
import { currentAdvisorReminderRoute } from "@/lib/advisor-chat-route";
import { navPushFromReminder } from "@/lib/route";
import { useConversations } from "@/store/conversations";
import { closeDialogBeforePagePush } from "@/composables/use-dialog-a11y";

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

type OpenAttempt = { key: string; messageId: number; pushed: Promise<boolean> | null };
const barOnlyRoutes = new Set([
  "pages/store/checkout",
  "pages/me/wallet-topup", "pages/me/usdt-topup", "pages/me/usdt-address",
  "pages/me/wallet-withdraw", "pages/me/wallet-withdraw-bank", "pages/me/wallet-withdraw-method", "pages/me/wallet-withdraw-network",
  "pages/me/wallet-withdraw-tracking",
  "pages/me/payment-password", "pages/me/wallet-cards", "pages/me/wallet-cards-new", "pages/me/wallet-address-rebind",
]);

function canShowOnRoute(route: string) {
  return !!route && !route.startsWith("pages/onboarding/") && !route.startsWith("pages/register/")
    && route !== "pages/support/chat" && route !== "pages/me/risk-disclosure"
    && (!isPublicAuthRoute(route) || isPublicReadingRoute(route));
}

export function reminderDialogAllowed(route: string) {
  return canShowOnRoute(route) && !barOnlyRoutes.has(route);
}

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
  const data = shallowRef<{ pending: PendingStrongReminder | null; avatarSrc: string | null }>({ pending: null, avatarSrc: null });
  const pending = computed(() => data.value.pending);
  const collapsed = ref(new Set<number>());
  const reportingId = ref<number | null>(null);
  const presentationEpoch = ref(0);
  const opening = ref(false);
  let chatArrival: OpenAttempt | null = null;
  let nextOpenKey = 0;
  const reminder = computed<StrongReminderView | null>(() => {
    const { pending: value, avatarSrc } = data.value;
    if (!value) return null;
    const { messageId, conversationNo, content, createdAt, senderName } = value;
    return { messageId, conversationNo, content, createdAt, senderName, avatarSrc };
  });
  const surface = computed<StrongReminderSurface>(() => {
    const messageId = pending.value?.messageId;
    const route = visibleModalHost.value?.route.value ?? "";
    if (!messageId || messageId === reportingId.value || !canShowOnRoute(route)) return "none";
    if (opening.value || collapsed.value.has(messageId) || barOnlyRoutes.has(route) || otherVisibleModalOccupied.value) return "bar";
    return visibleModalExiting.value ? "none" : "dialog";
  });

  const storageKey = (key: string) => `support-strong-reminder:collapsed:${key}`;

  function rememberCollapse(messageId: number) {
    collapsed.value.add(messageId);
    try {
      sessionStorage.setItem(storageKey(accountKey), String(messageId));
    } catch { /* The in-memory record still applies until the page is reloaded. */ }
  }

  function collapse(): void {
    if (surface.value === "dialog" && pending.value) rememberCollapse(pending.value.messageId);
  }

  async function openConversation(): Promise<void> {
    const messageId = pending.value?.messageId;
    const origin = visibleModalHost.value;
    if (!messageId || !origin || surface.value === "none" || opening.value || otherVisibleModalOccupied.value || !hasAccount()) return;
    const route = origin.route.value;
    const epoch = accountEpoch;
    const current = () => epoch === accountEpoch && hasAccount()
      && origin === visibleModalHost.value && origin.route.value === route;
    const attempt: OpenAttempt = { key: String(++nextOpenKey), messageId, pushed: null };
    const fromDialog = surface.value === "dialog";
    const beginOpen = () => {
      opening.value = true;
      if (fromDialog) rememberCollapse(messageId);
    };
    const dialogExit = fromDialog ? closeDialogBeforePagePush(beginOpen) : null;
    if (!dialogExit) beginOpen();
    try {
      const [destination, pageHistoryReady] = await Promise.all([currentAdvisorReminderRoute(current), dialogExit]);
      if (!destination || pageHistoryReady === false || !current() || otherVisibleModalOccupied.value) return;
      chatArrival = attempt;
      attempt.pushed = Promise.resolve().then(() => navPushFromReminder(`${destination}&strongReminderOpen=${attempt.key}`, current));
      if (await attempt.pushed) {
        // A temporary bar never records a collapse for a cancelled or failed attempt.
        if (!fromDialog && epoch === accountEpoch) rememberCollapse(messageId);
      } else if (chatArrival === attempt) chatArrival = null;
    } finally {
      if (epoch === accountEpoch) opening.value = false;
    }
  }

  /** Freeze the one reminder belonging to this entry, before conversation reads can mark messages read. */
  function captureChatEntry(openKey?: string) {
    const epoch = accountEpoch;
    const attempt = openKey && chatArrival?.key === openKey ? chatArrival : null;
    if (attempt) chatArrival = null;
    const messageId = pending.value?.messageId;
    let target = attempt ? attempt.pushed?.then(pushed => pushed ? attempt.messageId : undefined)
      : Promise.resolve(messageId);
    if (!attempt && !messageId && !hasInitialRead && hasAccount()) {
      // Only server message identities already visible to this account at entry
      // can establish that a pending value read later was already there.
      const messagesAtEntry = new Map<string, Set<string>>();
      for (const conversation of useConversations().conversations) {
        const ids = new Set(conversation.messages.filter(message => message.strongReminder).map(message => message.id));
        if (conversation.lastPublicMessageId) ids.add(String(conversation.lastPublicMessageId));
        if (ids.size) messagesAtEntry.set(conversation.id, ids);
      }
      if (messagesAtEntry.size) {
        start();
        target = (reading ?? refresh()).then(() => {
          const value = pending.value;
          if (value && messagesAtEntry.get(value.conversationNo)?.has(String(value.messageId))) return value.messageId;
          return undefined;
        });
      }
    }
    let reported = false;
    return async (isWritableEntry: () => boolean) => {
      const messageId = await target;
      if (!reported && messageId && epoch === accountEpoch && isWritableEntry()) {
        reported = true;
        await reportOpened(messageId);
      }
    };
  }

  let accountKey = "default";
  let accountEpoch = 0;
  let requests = createAbortController();
  let active = false;
  let readVersion = 0;
  let readingVersion = -1;
  let reading: Promise<void> | null = null;
  let readQueued = false;
  let hasInitialRead = false;
  // Unlike hasInitialRead (chat entry), a failed first attempt also releases the next automatic dialog.
  const initialReadSettled = ref(false);
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryAttempt = 0;
  let readFailed = false;
  let readDenied = false;
  let releaseRecovery: (() => void) | undefined;
  const avatars = new Map<string, string>();
  const loadingAvatars = new Set<string>();

  function hasAccount() {
    const session = sessionVault.read();
    return remoteApiEnabled && !!session?.accessToken && accountKey === `user:${session.user.userId}`;
  }

  const canRead = () => active && !readDenied && foregroundReadAllowed() && hasAccount();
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
      if (pending.value && avatarKey(pending.value) === key) data.value = { ...data.value, avatarSrc: source };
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
    // A new body, its avatar and the surface derived from its id update together.
    data.value = { pending: value, avatarSrc: cached ?? null };
    if (value && key && !cached && !loadingAvatars.has(key)) {
      void loadAvatar(value, key, accountEpoch, requests.signal);
    }
  }

  // A read refused for the same account lets the dialog or bar take its normal 240ms exit; sign-out and account
  // switches clear at once so no frame shows the previous account.
  function invalidateAccountData(sameAccountExit = false) {
    accountEpoch += 1;
    requests.abort();
    requests = createAbortController();
    reportingId.value = null;
    opening.value = false;
    chatArrival = null;
    hasInitialRead = false;
    initialReadSettled.value = sameAccountExit;
    readQueued = false;
    resetRecovery();
    applyPending(null);
    if (!sameAccountExit) presentationEpoch.value += 1;
    for (const source of avatars.values()) revokeAvatar(source);
    avatars.clear();
    loadingAvatars.clear();
  }

  function bindAccount(next: string, reason: "resume" | "new-login" = "resume") {
    if (next === accountKey && reason === "resume") return;
    const previous = accountKey;
    accountKey = next;
    readDenied = false;
    stop();
    invalidateAccountData();
    collapsed.value.clear();
    if (!next.startsWith("user:")) return;
    try {
      if (reason === "new-login" || previous.startsWith("user:")) {
        sessionStorage.removeItem(storageKey(next));
      } else {
        const stored = Number(sessionStorage.getItem(storageKey(next)));
        if (Number.isSafeInteger(stored) && stored > 0) collapsed.value.add(stored);
      }
    } catch { /* Storage access is optional for this tab. */ }
  }

  function refresh(requeue = false): Promise<void> {
    if (!canRead()) return Promise.resolve();
    if (reading) {
      if (requeue || readingVersion !== readVersion) readQueued = true;
      return reading;
    }
    readQueued = true;
    if (reportingId.value === null) {
      readingVersion = readVersion;
      reading = Promise.resolve().then(async () => {
        while (readQueued && canRead() && reportingId.value === null) {
          readQueued = false;
          if (retryNotBefore() > Date.now()) {
            initialReadSettled.value = true;
            readFailed = true;
            break;
          }
          const epoch = accountEpoch;
          const version = readVersion;
          readingVersion = version;
          try {
            const value = await supportApi.strongReminder(requests.signal);
            if (epoch !== accountEpoch || version !== readVersion || !canRead() || readQueued) continue;
            resetRecovery();
            hasInitialRead = true;
            applyPending(value);
          } catch (cause) {
            if (epoch !== accountEpoch) continue;
            if (isReadAuthorizationDenial(cause)) {
              readDenied = true;
              invalidateAccountData(true);
            } else if (version === readVersion && canRead()) readFailed = isTransientReadFailure(cause);
          } finally {
            if (epoch === accountEpoch && version === readVersion && canRead() && !readQueued) initialReadSettled.value = true;
          }
        }
      }).finally(() => {
        reading = null;
        readingVersion = -1;
        if (readQueued && canRead() && reportingId.value === null) void refresh();
        else scheduleRecovery();
      });
    }
    return reading ?? Promise.resolve();
  }

  async function reportOpened(messageId: number) {
    if (!hasAccount() || reportingId.value !== null) return;
    const epoch = accountEpoch;
    reportingId.value = messageId;
    // A pre-write GET cannot supersede the authoritative write response.
    readVersion += 1;
    rememberCollapse(messageId);
    try {
      const value = await supportApi.reportStrongReminderOpened(messageId, requests.signal);
      if (epoch !== accountEpoch) return;
      resetRecovery();
      hasInitialRead = true;
      applyPending(value);
      initialReadSettled.value = true;
    } catch (cause) {
      if (epoch !== accountEpoch) return;
      if (isReadAuthorizationDenial(cause)) {
        invalidateAccountData(true);
      } else readQueued = true;
    } finally {
      if (epoch === accountEpoch) {
        reportingId.value = null;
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
      readDenied = false;
      stop();
      invalidateAccountData();
    }
  });
  onScopeDispose(() => {
    unsubscribeSession?.();
    stop();
    invalidateAccountData();
  });

  return { reminder, surface, presentationEpoch, initialReadSettled, opening, collapse, openConversation, captureChatEntry,
    bindAccount, start, stop, refresh };
});
