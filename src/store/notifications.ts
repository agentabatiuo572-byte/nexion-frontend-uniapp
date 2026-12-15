import { invalidateBeforePassiveTabRead, invalidatePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { notificationPreferenceKind } from "@/lib/notification-category";
import { apiClient, apiRuntimeConfig, notificationApi, remoteApiEnabled } from "@/api/runtime";
import { ApiError, isApiRefusal } from "@/api/errors";
import { normalizeAccountKey } from "./account-cloud";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { nexGridBrandText } from "@/lib/brand-copy";
import { notificationPagePath, type NotificationEarning } from "@/api/notification-api";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";

export type NotifKind = "commission" | "team" | "staking" | "market" | "genesis" | "system";
export type NotifPriority = "critical" | "high" | "normal" | "low";
export interface Notification {
  id: string;
  kind: NotifKind;
  /** Original server kind; preference keys retain their existing six-key contract. */
  rawKind?: string;
  priority: NotifPriority;
  title: string;
  body?: string;
  ctaLabel?: string;
  ctaHref?: string;
  ts: number;
  readAt: number | null;
  deletable?: boolean;
  earning?: NotificationEarning;
  noticeNo?: string;
}
export type NotificationDeleteResult = "removed" | "protected" | "failed" | "skipped";
export interface PushInput { id?: string; kind: NotifKind; priority?: NotifPriority; title: string; body?: string; ctaLabel?: string; ctaHref?: string; }

const KEY = "nexgrid-notifications-accounts-v1";
const knownKind = notificationPreferenceKind;
export const EARNING_NOTIFICATION_REMOVED = "EARNING_NOTIFICATION_REMOVED";
function matchesEarningReceiptRoute(route: string, receiptNo: string): boolean {
  const match = /^\/pages\/me\/receipts\?receiptNo=([^&#]+)$/.exec(route);
  if (!match) return false;
  try { return decodeURIComponent(match[1].replace(/\+/g, " ")) === receiptNo; }
  catch { return false; }
}

function notificationCursorId(cursor: string | null, unbounded: number): number {
  if (cursor === null) return unbounded;
  const id = Number(cursor);
  return /^\d+$/.test(cursor) && Number.isSafeInteger(id) && id > 0 ? id : NaN;
}
function hydrate(accountKey: string): Notification[] {
  const rows = readAccountRow<{ items?: Notification[] }>(KEY, accountKey)?.items ?? [];
  // 历史通知按原文显示，品牌修正在发布源完成。
  return rows.map((row) => ({ ...row, title: nexGridBrandText(row.title), body: row.body ? nexGridBrandText(row.body) : row.body }));
}
let counter = 0;

function emptyRemotePage() {
  return { items: [] as Notification[], loading: false, loadingMore: false, readError: null as string | null,
    hasRemoteSnapshot: false, nextCursor: null as string | null, historyLoaded: false, retryable: false };
}

export const useNotifications = defineStore("notifications", () => {
  let boundKey = "default";
  const remoteAccountEpoch = createRemoteAccountEpoch(boundKey);
  const pageState = ref(emptyRemotePage());
  const localItems = ref<Notification[]>(remoteApiEnabled ? [] : hydrate(boundKey));
  const items = computed({ get: () => remoteApiEnabled ? pageState.value.items : localItems.value,
    set: (value: Notification[]) => { if (remoteApiEnabled) pageState.value.items = value; else localItems.value = value; } });
  const unread = ref(items.value.filter((item) => !item.readAt).length);
  const unreadAvailable = ref(!remoteApiEnabled);
  const lastRemoteUnread = ref<number | null>(null);
  const earningsReadConfirmed = computed(() => lastRemoteUnread.value === 0);
  const actionableUnread = ref<number | null>(null);
  function invalidateUnread() {
    actionableUnread.value = null;
    unreadAvailable.value = !remoteApiEnabled;
  }
  const unreadByKind = ref<Record<string, number> | null>(null);
  const loading = computed({ get: () => pageState.value.loading, set: value => { pageState.value.loading = value; } });
  const loadingMore = computed(() => pageState.value.loadingMore);
  const readError = computed(() => pageState.value.readError);
  const readDenial = ref<GeoPolicyErrorKind | "unknown" | null>(null);
  const readRetryable = computed(() => pageState.value.retryable && !readDenial.value);
  const retryNotBefore = (cursor?: string | null) => apiClient.readCooldownUntil?.(notificationPagePath(cursor)) ?? 0;
  const commandError = ref<string | null>(null);
  const readFailedWithoutData = computed(() => !!readError.value && !hasRemoteSnapshot.value && items.value.length === 0);
  const hasRemoteSnapshot = computed({ get: () => pageState.value.hasRemoteSnapshot, set: value => { pageState.value.hasRemoteSnapshot = value; } });
  const nextCursor = computed({ get: () => pageState.value.nextCursor, set: value => { pageState.value.nextCursor = value; } });
  const canWrite = computed(() => !remoteApiEnabled || (!readDenial.value && hasRemoteSnapshot.value));
  let refreshGeneration = 0;
  let cancelGeneration = 0;
  let mutations = { pending: 0, tail: Promise.resolve() };

  function persist() {
    if (remoteApiEnabled) return;
    // Client simulations and local timers are retained only for explicit mock mode.
    writeAccountRow(KEY, boundKey, { items: items.value });
  }
  function recount() { unread.value = items.value.filter((item) => !item.readAt).length; }
  function removeCachedEarnings(remove: (id: string) => boolean) {
    items.value = items.value.filter(item => item.rawKind !== "earning_credited" || !remove(item.id));
  }
  function appendRemote(page: Awaited<ReturnType<typeof notificationApi.page>>, requestedCursor: string | null) {
    const head = requestedCursor === null;
    const next = page.items.map((item) => {
      return {
        id: String(item.id), kind: knownKind(item.kind), rawKind: item.kind, priority: item.priority, title: item.title,
        body: item.body || undefined, ctaLabel: item.ctaLabel || undefined, ctaHref: item.ctaHref || undefined,
        ts: item.createdAt, readAt: item.readAt, deletable: item.deletable,
        ...(item.earning && { earning: item.earning }),
        ...(item.noticeNo && { noticeNo: item.noticeNo }),
      };
    });
    const ids = new Set(next.map(item => item.id));
    const lower = notificationCursorId(page.nextCursor, -Infinity);
    const upper = notificationCursorId(requestedCursor, Infinity);
    removeCachedEarnings(id => Number(id) >= lower && Number(id) < upper && !ids.has(id));
    const overlaps = items.value.some(item => ids.has(item.id));
    if (head) {
      items.value = page.nextCursor && pageState.value.historyLoaded
        ? [...next, ...items.value.filter(item => !ids.has(item.id))]
        : next;
    } else {
      const rows = new Map(next.map(item => [item.id, item]));
      const existing = new Set(items.value.map(item => item.id));
      // A refreshed head can be separated from loaded history by an offline gap.
      // Match the server's descending ID order while those pages are filled.
      items.value = [...items.value.map(item => rows.get(item.id) ?? item), ...next.filter(item => !existing.has(item.id))]
        .sort((a, b) => Number(b.id) - Number(a.id));
    }
    unread.value = page.unread;
    lastRemoteUnread.value = page.unread;
    actionableUnread.value = page.actionableUnread ?? null;
    unreadAvailable.value = true;
    unreadByKind.value = page.unreadByKind ? { ...page.unreadByKind } : null;
    if (!head || !pageState.value.historyLoaded || !page.nextCursor || !overlaps) nextCursor.value = page.nextCursor;
    pageState.value.historyLoaded = true;
  }
  function refreshRemote(request: RemoteAccountRequest = remoteAccountEpoch.snapshot(), active: () => boolean = () => true, recoverDenied = false): Promise<void> {
    invalidateBeforePassiveTabRead("notifications");
    // Before the session is restored (an H5 reload waits for /auth/users/refresh) no account is bound and the read could
    // only fail with AUTH_SESSION_REQUIRED without being sent: it is not a read failure. bindAccount starts the first read.
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !remoteAccountEpoch.isCurrent(request)
      || (readDenial.value && !recoverDenied) || Date.now() < retryNotBefore()) return Promise.resolve();
    let confirmed = false, resolve!: () => void, reject!: (cause: unknown) => void;
    const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
    // Register before loading notifies synchronous page watchers. Polls and page
    // activations then consume the same actual dispatch, including absent summaries.
    rememberPassiveTabRead("notifications", promise, undefined, undefined,
      () => confirmed && hasRemoteSnapshot.value && remoteAccountEpoch.isCurrent(request) && !loading.value && !readError.value);
    void readRemote(request, active).then(success => { confirmed = success; resolve(); }, reject);
    return promise;
  }
  async function readRemote(request: RemoteAccountRequest, active: () => boolean): Promise<boolean> {
    const cancellation = cancelGeneration;
    const stillActive = () => cancellation === cancelGeneration && active();
    if (!remoteAccountEpoch.isCurrent(request)) return false;
    while (mutations.pending > 0) {
      await mutations.tail;
      if (!remoteAccountEpoch.isCurrent(request) || !stillActive()) return false;
    }
    if (!stillActive()) return false;
    const generation = ++refreshGeneration;
    const isCurrent = () => generation === refreshGeneration && remoteAccountEpoch.isCurrent(request) && stillActive();
    loading.value = true;
    pageState.value.loadingMore = false;
    try {
      const page = await notificationApi.page();
      if (!isCurrent()) return false;
      appendRemote(page, null);
      if (!isCurrent()) return false;
      hasRemoteSnapshot.value = true;
      pageState.value.readError = null;
      pageState.value.retryable = false;
      readDenial.value = null;
      return isCurrent();
    } catch (cause) {
      if (!isCurrent()) return false;
      if (isReadAuthorizationDenial(cause)) withdrawRemoteRead(cause);
      else if (!readDenial.value) {
        pageState.value.retryable = isTransientReadFailure(cause);
        if (!pageState.value.retryable) invalidateUnread();
        pageState.value.readError = cause instanceof Error ? cause.message : "NOTIFICATION_UNAVAILABLE";
      }
      return false;
    } finally {
      if (generation === refreshGeneration && remoteAccountEpoch.isCurrent(request)) loading.value = false;
    }
  }
  async function loadMoreRemote() {
    if (!remoteApiEnabled || readDenial.value || !nextCursor.value || loading.value) return;
    const cancellation = cancelGeneration;
    const request = remoteAccountEpoch.snapshot();
    while (mutations.pending > 0) {
      await mutations.tail;
      if (!remoteAccountEpoch.isCurrent(request) || cancellation !== cancelGeneration) return;
    }
    if (readDenial.value || !nextCursor.value || loading.value) return;
    const requestedCursor = nextCursor.value;
    if (Date.now() < retryNotBefore(requestedCursor)) return false;
    const generation = ++refreshGeneration;
    const isCurrent = () => generation === refreshGeneration && remoteAccountEpoch.isCurrent(request);
    loading.value = true;
    pageState.value.loadingMore = true;
    try {
      const page = await notificationApi.page(requestedCursor);
      if (!isCurrent()) return;
      if (page.nextCursor === requestedCursor) return false;
      appendRemote(page, requestedCursor);
      return true;
    }
    catch (cause) {
      if (isCurrent()) {
        if (isReadAuthorizationDenial(cause)) {
          withdrawRemoteRead(cause);
          return;
        }
        return false;
      }
    }
    finally {
      if (isCurrent()) { loading.value = false; pageState.value.loadingMore = false; }
    }
  }
  function cancelRefresh() {
    invalidatePassiveTabRead("notifications");
    cancelGeneration += 1;
    refreshGeneration += 1;
    loading.value = false;
    pageState.value.loadingMore = false;
  }
  function withdrawRemoteRead(cause: unknown) {
    readDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
    pageState.value = { ...emptyRemotePage(), readError: "NOTIFICATION_READ_DENIED" };
    unread.value = 0;
    unreadByKind.value = null;
    lastRemoteUnread.value = null;
    invalidateUnread();
    invalidatePassiveTabRead("notifications");
  }
  function enqueueRemoteMutation<T>(request: RemoteAccountRequest, operation: () => Promise<T>, allowed = canWrite.value): Promise<T | undefined> {
    if (!allowed || !protectedReadReady(boundKey)) return Promise.resolve(undefined);
    const queue = mutations;
    queue.pending += 1;
    // The queued command represents a newer intent than any read already in flight.
    // Later reads wait for the queue; earlier reads lose ownership immediately.
    refreshGeneration += 1;
    loading.value = false;
    pageState.value.loadingMore = false;
    const queued = queue.tail.then(async () => {
      if (!remoteAccountEpoch.isCurrent(request) || readDenial.value) return undefined;
      commandError.value = null;
      return operation();
    });
    const settled = queued.finally(() => { queue.pending -= 1; });
    queue.tail = settled.then(() => undefined, () => undefined);
    return settled;
  }
  function bindAccount(rawAccountKey: string) {
    boundKey = normalizeAccountKey(rawAccountKey);
    remoteAccountEpoch.bind(boundKey);
    cancelGeneration += 1;
    refreshGeneration += 1;
    mutations = { pending: 0, tail: Promise.resolve() };
    unreadByKind.value = null;
    lastRemoteUnread.value = null;
    readDenial.value = null;
    invalidateUnread();
    hasRemoteSnapshot.value = false;
    if (remoteApiEnabled) {
      unread.value = 0;
      pageState.value = emptyRemotePage();
      commandError.value = null;
      return;
    }
    items.value = hydrate(boundKey); recount();
  }
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    if (remoteApiEnabled) bindAccount("default");
  }, { flush: "sync" });
  function push(input: PushInput) {
    if (remoteApiEnabled) return;
    const id = input.id ?? `n${++counter}-${Date.now().toString(36)}`;
    if (items.value.some((item) => item.id === id)) return;
    items.value = [{ id, kind: input.kind, priority: input.priority ?? "normal", title: input.title, body: input.body, ctaLabel: input.ctaLabel, ctaHref: input.ctaHref, ts: Date.now(), readAt: null }, ...items.value];
    recount(); persist();
  }
  function confirmRead(id: string) {
    const item = items.value.find(value => value.id === id);
    if (!item || item.readAt !== null) return;
    items.value = items.value.map(value => value.id === id ? { ...value, readAt: Date.now() } : value);
    // A successful acknowledgement may be an idempotent replay after another
    // device read this row. Never subtract from an authoritative group locally.
    if (unreadByKind.value !== null || item.rawKind === "earning_credited") return;
    unread.value = Math.max(0, unread.value - 1);
  }
  async function markRead(id: string, {
    request = remoteAccountEpoch.snapshot(), fromAction = false, reportCommandError = true,
  }: { request?: RemoteAccountRequest; fromAction?: boolean; reportCommandError?: boolean } = {}) {
    if (remoteApiEnabled) {
      const cancellation = cancelGeneration;
      const result = await enqueueRemoteMutation(request, async () => {
        const item = items.value.find((value) => value.id === id);
        if (!fromAction && (!item || item.readAt)) return;
        try {
          await notificationApi.markRead(Number(id));
        } catch (cause) {
          if (!remoteAccountEpoch.isCurrent(request)) return;
          if (reportCommandError) commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_UPDATE_FAILED";
          return "failed";
        }
        if (!remoteAccountEpoch.isCurrent(request)) return;
        const hasSummary = unreadByKind.value !== null || actionableUnread.value !== null;
        actionableUnread.value = null;
        confirmRead(id);
        return fromAction || hasSummary ? "refresh" : "applied";
      });
      if (result === "refresh" && remoteAccountEpoch.isCurrent(request) && cancellation === cancelGeneration) {
        void refreshRemote(request, () => cancellation === cancelGeneration);
      }
      return result === "failed" ? false : undefined;
    }
    const item = items.value.find((value) => value.id === id);
    if (!item || item.readAt || !remoteAccountEpoch.isCurrent(request)) return;
    items.value = items.value.map((value) => value.id === id ? { ...value, readAt: Date.now() } : value); recount(); persist();
  }
  async function markAllRead({ owner = () => true, reportCommandError = true }: { owner?: () => boolean; reportCommandError?: boolean } = {}) {
    const hasUnread = () => unreadAvailable.value && unread.value > 0;
    if (!owner() || !hasUnread()) return;
    const request = remoteAccountEpoch.snapshot();
    const cancellation = cancelGeneration;
    if (remoteApiEnabled) {
      const changed = await enqueueRemoteMutation(request, async () => {
        if (!hasUnread()) return;
        try {
          await notificationApi.markAllRead();
        } catch (cause) {
          if (!remoteAccountEpoch.isCurrent(request)) return;
          if (reportCommandError && owner()) commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_UPDATE_FAILED";
          return false;
        }
        if (!remoteAccountEpoch.isCurrent(request)) return;
        commandError.value = null;
        items.value = items.value.map(item => item.readAt ? item : { ...item, readAt: Date.now() });
        unread.value = 0;
        actionableUnread.value = null;
        unreadByKind.value = {};
        return true;
      }, !readDenial.value);
      // Refresh after leaving the queue because reads wait for outstanding writes.
      if (changed && remoteAccountEpoch.isCurrent(request) && cancellation === cancelGeneration) {
        await refreshRemote(request, () => cancellation === cancelGeneration);
      }
      return changed;
    }
    items.value = items.value.map((item) => item.readAt ? item : { ...item, readAt: Date.now() }); recount(); persist();
    return true;
  }
  async function deleteNotification(id: string, owner: () => boolean = () => true): Promise<NotificationDeleteResult> {
    if (!remoteApiEnabled || !owner() || !items.value.some(item => item.id === id && item.deletable === true)) return "skipped";
    const request = remoteAccountEpoch.snapshot();
    const result = await enqueueRemoteMutation(request, async (): Promise<NotificationDeleteResult> => {
      const item = items.value.find(row => row.id === id && row.deletable === true);
      if (!item || !owner()) return "skipped";
      try {
        await notificationApi.deleteNotification(Number(id));
      } catch (cause) {
        if (!remoteAccountEpoch.isCurrent(request)) return "skipped";
        if (isApiRefusal(cause, 409, "NOTIFICATION_PROTECTED")) {
          items.value = items.value.map(row => row.id === id ? { ...row, deletable: false } : row);
          return "protected";
        }
        if (!isApiRefusal(cause, 404, "NOTIFICATION_NOT_FOUND")) {
          return "failed";
        }
      }
      if (!remoteAccountEpoch.isCurrent(request)) return "skipped";
      items.value = items.value.filter(row => row.id !== id);
      if (item.readAt === null) {
        const kind = item.rawKind ?? item.kind;
        const summary = unreadByKind.value;
        if (summary === null || summary[kind] > 0) unread.value = Math.max(0, unread.value - 1);
        if (summary && summary[kind] > 0) unreadByKind.value = { ...summary, [kind]: summary[kind] - 1 };
      }
      actionableUnread.value = null;
      return "removed";
    });
    if (!remoteAccountEpoch.isCurrent(request)) return "skipped";
    if (result === "removed" && !loading.value) await refreshRemote(request);
    return remoteAccountEpoch.isCurrent(request) ? result ?? "failed" : "skipped";
  }
  async function recordCta(id: string, earningReceiptNo?: string): Promise<string | null> {
    if (!remoteApiEnabled) return null;
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
    const request = remoteAccountEpoch.snapshot();
    const cancellation = cancelGeneration;
    const receipt = await enqueueRemoteMutation(request, async () => {
      try {
        const result = await notificationApi.recordAction(numericId, "cta", `notification-cta-${numericId}`);
        if (earningReceiptNo && !matchesEarningReceiptRoute(result.route, earningReceiptNo)) {
          throw new ApiError({ kind: "protocol", message: "NOTIFICATION_ACTION_RESPONSE_MISMATCH" });
        }
        return result;
      } catch (cause) {
        if (!remoteAccountEpoch.isCurrent(request)) return;
        if (earningReceiptNo && cause instanceof ApiError && cause.message === "NOTIFICATION_NOT_FOUND") {
          removeCachedEarnings(cachedId => cachedId === id);
          if (cancellation === cancelGeneration) commandError.value = EARNING_NOTIFICATION_REMOVED;
          return false as const;
        }
        if (cancellation !== cancelGeneration) return;
        commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_ACTION_UNCERTAIN";
        return false as const;
      }
    });
    if (receipt === undefined || !remoteAccountEpoch.isCurrent(request)) return null;
    if (receipt === false) {
      void refreshRemote(request, () => cancellation === cancelGeneration);
      return null;
    }
    // The action receipt owns the route. A separate acknowledgement and head
    // read can settle afterward, even if navigation has already begun.
    void markRead(id, { request, fromAction: true });
    return receipt.route;
  }

  return { items, unread, unreadAvailable, earningsReadConfirmed, actionableUnread, loading, loadingMore, readError, readDenial,
    readRetryable, retryNotBefore, canWrite, commandError, readFailedWithoutData, hasRemoteSnapshot, nextCursor, push, markRead,
    markAllRead, deleteNotification, bindAccount, refreshRemote, cancelRefresh, loadMoreRemote, recordCta };
});
