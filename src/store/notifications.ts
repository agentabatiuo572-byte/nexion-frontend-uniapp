import { invalidateBeforePassiveTabRead, invalidatePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { notificationPreferenceKind, notificationCategory, type NotificationCategory } from "@/lib/notification-category";
import { apiClient, apiRuntimeConfig, notificationApi, remoteApiEnabled } from "@/api/runtime";
import { ApiError, isAmbiguousOutcome, isApiRefusal } from "@/api/errors";
import { normalizeAccountKey } from "./account-cloud";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { nexGridBrandText } from "@/lib/brand-copy";
import { notificationPagePath, type NotificationEarning, type NotificationFilter } from "@/api/notification-api";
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
}
export type NotificationDeleteResult = "removed" | "protected" | "failed" | "skipped";
export interface PushInput { id?: string; kind: NotifKind; priority?: NotifPriority; title: string; body?: string; ctaLabel?: string; ctaHref?: string; }

const KEY = "nexgrid-notifications-accounts-v1";
const knownKind = notificationPreferenceKind;
export const EARNING_NOTIFICATION_REMOVED = "EARNING_NOTIFICATION_REMOVED";
// 清空已读's own command results: the server refused it (nothing cleared), or no receipt came back (it may have run).
export const NOTIFICATION_CLEAR_REJECTED = "NOTIFICATION_CLEAR_REJECTED";
export const NOTIFICATION_CLEAR_UNKNOWN = "NOTIFICATION_CLEAR_UNKNOWN";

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
  return { items: [] as Notification[], loading: false, loadingMore: false, readError: null as string | null, pageError: null as string | null,
    hasRemoteSnapshot: false, nextCursor: null as string | null, historyLoaded: false, retryable: false,
    // Set by 清空已读 (cleared or unknown): the next head read replaces the page and its cursor instead of merging history.
    rereadPending: false };
}
function emptyRemotePages() {
  return { all: emptyRemotePage(), finance: emptyRemotePage(), device: emptyRemotePage(),
    team: emptyRemotePage(), rewards: emptyRemotePage(), system: emptyRemotePage() };
}

export const useNotifications = defineStore("notifications", () => {
  let boundKey = "default";
  const remoteAccountEpoch = createRemoteAccountEpoch(boundKey);
  const category = ref<NotificationFilter>("all");
  const pages = ref(emptyRemotePages());
  const pageState = computed(() => pages.value[category.value]);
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
  const unreadByCategoryExact = computed(() => !remoteApiEnabled || unread.value === 0 || unreadByKind.value !== null);
  // Without a server summary, positive counts describe only the loaded rows and
  // may power unread dots; they must not be presented as exact category totals.
  const unreadByCategory = computed<Record<NotificationCategory, number>>(() => {
    const counts = { finance: 0, device: 0, team: 0, rewards: 0, system: 0 };
    if (unread.value === 0) return counts;
    if (remoteApiEnabled && unreadByKind.value !== null) {
      for (const [rawKind, count] of Object.entries(unreadByKind.value)) {
        counts[notificationCategory({ kind: knownKind(rawKind), rawKind })] += count;
      }
    } else {
      // A filter must not erase known dots in other categories on summary-optional servers.
      const known = remoteApiEnabled ? [...Object.values(pages.value).flatMap(page => page.items), ...items.value] : items.value;
      for (const item of new Map(known.map(item => [item.id, item])).values()) {
        if (item.readAt === null) counts[notificationCategory(item)] += 1;
      }
    }
    return counts;
  });
  const loading = computed({ get: () => pageState.value.loading, set: value => { pageState.value.loading = value; } });
  const loadingMore = computed(() => pageState.value.loadingMore);
  const readError = computed(() => pageState.value.readError);
  const pageError = computed(() => pageState.value.pageError);
  const readDenial = ref<GeoPolicyErrorKind | "unknown" | null>(null);
  const readRetryable = computed(() => pageState.value.retryable && !readDenial.value);
  const retryNotBefore = (cursor?: string | null) => apiClient.readCooldownUntil?.(notificationPagePath(cursor, undefined, category.value)) ?? 0;
  const commandError = ref<string | null>(null);
  // From a clear's success or unknown result until the first list read after it lands (succeeded or failed): the
  // 清空已读 row keeps its spinner through that read (IMPLEMENTATION-NOTES 显示和状态).
  const clearSettling = ref(false);
  const rereadPending = computed(() => pageState.value.rereadPending);
  const readFailedWithoutData = computed(() => !!readError.value && !hasRemoteSnapshot.value && items.value.length === 0);
  const hasRemoteSnapshot = computed({ get: () => pageState.value.hasRemoteSnapshot, set: value => { pageState.value.hasRemoteSnapshot = value; } });
  const nextCursor = computed({ get: () => pageState.value.nextCursor, set: value => { pageState.value.nextCursor = value; } });
  const canWrite = computed(() => !remoteApiEnabled || (!readDenial.value && hasRemoteSnapshot.value));
  let refreshGeneration = 0;
  let cancelGeneration = 0;
  let foregroundGeneration = 0;
  let mutations = { pending: 0, tail: Promise.resolve() };

  function persist() {
    if (remoteApiEnabled) return;
    // Client simulations and local timers are retained only for explicit mock mode.
    writeAccountRow(KEY, boundKey, { items: items.value });
  }
  function recount() { unread.value = items.value.filter((item) => !item.readAt).length; }
  // What a clear removes from a cached category. When every loaded row went while older pages may still hold kept rows
  // (unread or critical), or the clear has no receipt and may not have run, the category is not confirmed empty: its
  // re-read decides, and a failed re-read is a read failure.
  function stripClearedRows(key: NotificationFilter, outcomeUnknown = false) {
    const cached = pages.value[key];
    const items = cached.items.filter(item => item.readAt === null || item.priority === "critical");
    const unconfirmed = items.length === 0 && cached.items.length > 0 && (outcomeUnknown || cached.nextCursor !== null);
    pages.value[key] = { ...emptyRemotePage(), items, hasRemoteSnapshot: cached.hasRemoteSnapshot && !unconfirmed, rereadPending: true };
  }
  function removeCachedEarnings(remove: (id: string) => boolean) {
    for (const key of ["all", "finance"] as const) {
      const cached = pages.value[key];
      cached.items = cached.items.filter(item => item.rawKind !== "earning_credited" || !remove(item.id));
    }
  }
  function appendRemote(page: Awaited<ReturnType<typeof notificationApi.page>>, requestedCategory: NotificationFilter, requestedCursor: string | null) {
    const head = requestedCursor === null;
    const next = page.items.map((item) => {
      return {
        id: String(item.id), kind: knownKind(item.kind), rawKind: item.kind, priority: item.priority, title: item.title,
        body: item.body || undefined, ctaLabel: item.ctaLabel || undefined, ctaHref: item.ctaHref || undefined,
        ts: item.createdAt, readAt: item.readAt, deletable: item.deletable,
        ...(item.earning && { earning: item.earning }),
      };
    });
    const ids = new Set(next.map(item => item.id));
    if (requestedCategory === "all" || requestedCategory === "finance") {
      const lower = notificationCursorId(page.nextCursor, -Infinity);
      const upper = notificationCursorId(requestedCursor, Infinity);
      // Only a successful read of a category that includes earnings can prove absence.
      removeCachedEarnings(id => Number(id) >= lower && Number(id) < upper && !ids.has(id));
    }
    const updated = new Map(next.map(item => [item.id, item]));
    for (const cached of Object.values(pages.value)) {
      if (cached !== pageState.value) cached.items = cached.items.map(item => updated.get(item.id) ?? item);
    }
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
    const requestedCategory = category.value;
    const isCurrent = () => generation === refreshGeneration && remoteAccountEpoch.isCurrent(request) && stillActive();
    loading.value = true;
    pageState.value.loadingMore = false;
    try {
      const page = await notificationApi.page(undefined, undefined, requestedCategory);
      if (!isCurrent()) return false;
      // After a clear, the head page and its cursor replace what was loaded before it; cleared rows never merge back.
      if (pageState.value.rereadPending) pageState.value.historyLoaded = false;
      appendRemote(page, requestedCategory, null);
      if (!isCurrent()) return false;
      hasRemoteSnapshot.value = true;
      pageState.value.readError = null;
      pageState.value.retryable = false;
      readDenial.value = null;
      pageState.value.rereadPending = false;
      clearSettling.value = false;
      return isCurrent();
    } catch (cause) {
      if (!isCurrent()) return false;
      if (isReadAuthorizationDenial(cause)) withdrawRemoteRead(cause);
      else if (!readDenial.value) {
        pageState.value.retryable = isTransientReadFailure(cause);
        if (!pageState.value.retryable) invalidateUnread();
        pageState.value.readError = cause instanceof Error ? cause.message : "NOTIFICATION_UNAVAILABLE";
      }
      // A failed read after a clear keeps the rows it had and hands over to read recovery; the clear is over.
      clearSettling.value = false;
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
    if (!nextCursor.value || loading.value) return;
    const requestedCursor = nextCursor.value;
    if (Date.now() < retryNotBefore(requestedCursor)) return false;
    const requestedCategory = category.value;
    const generation = ++refreshGeneration;
    const isCurrent = () => generation === refreshGeneration && remoteAccountEpoch.isCurrent(request);
    loading.value = true;
    pageState.value.loadingMore = true;
    pageState.value.pageError = null;
    try {
      const page = await notificationApi.page(requestedCursor, undefined, requestedCategory);
      if (!isCurrent()) return;
      if (page.nextCursor === requestedCursor) {
        pageState.value.pageError = "NOTIFICATION_PAGE_CURSOR_OVERLAP";
        return false;
      }
      appendRemote(page, requestedCategory, requestedCursor);
      return true;
    }
    catch (cause) {
      if (isCurrent()) {
        if (isReadAuthorizationDenial(cause)) {
          withdrawRemoteRead(cause);
          return;
        }
        pageState.value.pageError = cause instanceof Error ? cause.message : "NOTIFICATION_UNAVAILABLE";
        return false;
      }
    }
    finally {
      if (isCurrent()) { loading.value = false; pageState.value.loadingMore = false; }
    }
  }
  function invalidateReads() {
    invalidatePassiveTabRead("notifications");
    cancelGeneration += 1;
    refreshGeneration += 1;
    loading.value = false;
    pageState.value.loadingMore = false;
  }
  function withdrawRemoteRead(cause: unknown) {
    readDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
    pages.value = emptyRemotePages();
    for (const page of Object.values(pages.value)) page.readError = "NOTIFICATION_READ_DENIED";
    unread.value = 0;
    unreadByKind.value = null;
    lastRemoteUnread.value = null;
    invalidateUnread();
    invalidatePassiveTabRead("notifications");
  }
  function cancelRefresh() {
    foregroundGeneration += 1;
    clearSettling.value = false;
    invalidateReads();
  }
  async function selectCategory(value: NotificationFilter) {
    if (category.value !== value) {
      invalidateReads();
      category.value = value;
    }
    if (remoteApiEnabled && boundKey !== "default" && (!hasRemoteSnapshot.value || pageState.value.rereadPending) && !loading.value) await refreshRemote();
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
    clearSettling.value = false;
    readDenial.value = null;
    invalidateUnread();
    hasRemoteSnapshot.value = false;
    if (remoteApiEnabled) {
      items.value = [];
      unread.value = 0;
      nextCursor.value = null;
      pages.value = emptyRemotePages();
      category.value = "all";
      loading.value = false;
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
    const item = Object.values(pages.value).flatMap(page => page.items).find(value => value.id === id);
    if (!item || item.readAt !== null) return;
    for (const page of Object.values(pages.value)) {
      page.items = page.items.map(value => value.id === id ? { ...value, readAt: Date.now() } : value);
    }
    // A successful acknowledgement may be an idempotent replay after another
    // device read this row. Never subtract from an authoritative group locally.
    if (unreadByKind.value !== null || item.rawKind === "earning_credited") return;
    unread.value = Math.max(0, unread.value - 1);
  }
  async function markRead(id: string, request: RemoteAccountRequest = remoteAccountEpoch.snapshot(), fromAction = false) {
    if (remoteApiEnabled) {
      const origin = pageState.value;
      const cancellation = cancelGeneration;
      const shouldRefresh = await enqueueRemoteMutation(request, async () => {
        const item = origin.items.find((value) => value.id === id);
        if (!fromAction && (!item || item.readAt)) return;
        try {
          await notificationApi.markRead(Number(id));
        } catch (cause) {
          if (!remoteAccountEpoch.isCurrent(request)) return;
          commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_UPDATE_FAILED";
          return;
        }
        if (!remoteAccountEpoch.isCurrent(request)) return;
        const hasSummary = unreadByKind.value !== null || actionableUnread.value !== null;
        actionableUnread.value = null;
        confirmRead(id);
        return fromAction || hasSummary;
      });
      // Entering the queue took ownership from any read in flight; a clear still settling needs a read that lands.
      if ((shouldRefresh || clearSettling.value) && remoteAccountEpoch.isCurrent(request) && cancellation === cancelGeneration) {
        void refreshRemote(request, () => cancellation === cancelGeneration);
      }
      return;
    }
    const item = items.value.find((value) => value.id === id);
    if (!item || item.readAt || !remoteAccountEpoch.isCurrent(request)) return;
    items.value = items.value.map((value) => value.id === id ? { ...value, readAt: Date.now() } : value); recount(); persist();
  }
  async function markAllRead({ owner = () => true, unreadOnly = false }: { owner?: () => boolean; unreadOnly?: boolean } = {}) {
    const hasUnread = () => unreadAvailable.value && unread.value > 0;
    if (!owner() || (unreadOnly && !hasUnread())) return;
    const request = remoteAccountEpoch.snapshot();
    const cancellation = cancelGeneration;
    if (remoteApiEnabled) {
      const changed = await enqueueRemoteMutation(request, async () => {
        if (unreadOnly && !hasUnread()) return;
        try {
          await notificationApi.markAllRead();
        } catch (cause) {
          if (!remoteAccountEpoch.isCurrent(request)) return;
          if (owner()) commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_UPDATE_FAILED";
          return false;
        }
        if (!remoteAccountEpoch.isCurrent(request)) return;
        commandError.value = null;
        for (const page of Object.values(pages.value)) {
          page.items = page.items.map((item) => item.readAt ? item : { ...item, readAt: Date.now() });
        }
        unread.value = 0;
        actionableUnread.value = null;
        unreadByKind.value = {};
        return true;
      }, unreadOnly ? !readDenial.value : canWrite.value);
      // Reconcile only after leaving the queue: refresh waits for queued writes. A clear still settling needs a read
      // that lands, even when this write failed: entering the queue took ownership from any read in flight.
      if ((changed || clearSettling.value) && remoteAccountEpoch.isCurrent(request) && cancellation === cancelGeneration) {
        await refreshRemote(request, () => cancellation === cancelGeneration);
      }
      return changed;
    }
    items.value = items.value.map((item) => item.readAt ? item : { ...item, readAt: Date.now() }); recount(); persist();
    return true;
  }
  async function deleteNotification(id: string, owner: () => boolean = () => true): Promise<NotificationDeleteResult> {
    const origin = pageState.value;
    if (!remoteApiEnabled || !owner() || !origin.items.some(item => item.id === id && item.deletable === true)) return "skipped";
    const request = remoteAccountEpoch.snapshot();
    const result = await enqueueRemoteMutation(request, async (): Promise<NotificationDeleteResult> => {
      const item = origin.items.find(row => row.id === id && row.deletable === true);
      if (!item) return "skipped";
      try {
        await notificationApi.deleteNotification(Number(id));
      } catch (cause) {
        if (!remoteAccountEpoch.isCurrent(request)) return "skipped";
        if (isApiRefusal(cause, 409, "NOTIFICATION_PROTECTED")) {
          for (const page of Object.values(pages.value)) {
            page.items = page.items.map(row => row.id === id ? { ...row, deletable: false } : row);
          }
          return "protected";
        }
        if (!isApiRefusal(cause, 404, "NOTIFICATION_NOT_FOUND")) {
          if (owner()) commandError.value = cause instanceof Error ? cause.message : "NOTIFICATION_UPDATE_FAILED";
          return "failed";
        }
      }
      if (!remoteAccountEpoch.isCurrent(request)) return "skipped";
      for (const page of Object.values(pages.value)) {
        page.items = page.items.filter(row => row.id !== id);
      }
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
    if ((result === "removed" || clearSettling.value) && !loading.value) await refreshRemote(request);
    return remoteAccountEpoch.isCurrent(request) ? result ?? "failed" : "skipped";
  }
  // owner: the page visit that sent the clear. Only that visit hears its result and spins; a result landing after the user
  // left only updates this account's caches and has them read again once.
  async function clearRead(owner: () => boolean = () => true) {
    const request = remoteAccountEpoch.snapshot();
    const foreground = foregroundGeneration;
    if (remoteApiEnabled) {
      const changed = await enqueueRemoteMutation(request, async () => {
        try {
          await notificationApi.clearRead();
        } catch (cause) {
          if (!remoteAccountEpoch.isCurrent(request)) return;
          // A refusal changed nothing: rows and cursors stay. Without a receipt the server may have cleared, and no read
          // can prove which rows it removed (a list read also runs retention; a kept row may since have been read). The
          // current category keeps its rows and its re-read replaces its head page and cursor. Every other category loses,
          // as on a receipt, the rows the clear would remove at this moment (read and not critical); its unread and critical
          // rows stay, so its unread dot stays, and its next entry re-reads it. Rows a clear that did not run left on the
          // server come back with that re-read. The clear itself is never sent again.
          if (!isAmbiguousOutcome(cause)) {
            if (owner()) commandError.value = NOTIFICATION_CLEAR_REJECTED;
            return false;
          }
          for (const key of Object.keys(pages.value) as NotificationFilter[]) {
            if (key === category.value) pages.value[key].rereadPending = true;
            else stripClearedRows(key, true);
          }
          if (owner()) {
            commandError.value = NOTIFICATION_CLEAR_UNKNOWN;
            clearSettling.value = true;
          }
          return true;
        }
        if (!remoteAccountEpoch.isCurrent(request)) return;
        commandError.value = null;
        // Deletion eligibility belongs to the server (critical/locked rows may remain).
        // Unread rows cannot be deleted. Keep their dots while invalidating every
        // category's read cache, even if the user switched filters during the write.
        // A category already read keeps that fact: its re-read does not fall back to the first-load placeholder.
        for (const key of Object.keys(pages.value) as NotificationFilter[]) stripClearedRows(key);
        if (owner()) clearSettling.value = true;
        return true;
      });
      if (changed && remoteAccountEpoch.isCurrent(request)) {
        // A read already under way after the write is that first read; otherwise start one now.
        if (!owner()) { if (!loading.value) void refreshRemote(request); }
        else if (foreground !== foregroundGeneration) clearSettling.value = false;
        else if (!loading.value) await refreshRemote(request, () => foreground === foregroundGeneration);
      }
      return changed;
    }
    items.value = items.value.filter((item) => !item.readAt); recount(); persist();
  }
  async function recordRemoteAction(id: string, action: "cta" | "swipe_conversion", earningReceiptNo?: string): Promise<string | null> {
    if (!remoteApiEnabled) return null;
    const numericId = Number(id);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
    const request = remoteAccountEpoch.snapshot();
    const cancellation = cancelGeneration;
    const receipt = await enqueueRemoteMutation(request, async () => {
      try {
        const result = await notificationApi.recordAction(numericId, action, `notification-${action}-${numericId}`);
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
    void markRead(id, request, true);
    return receipt.route;
  }

  async function recordCta(id: string, earningReceiptNo?: string) { return recordRemoteAction(id, "cta", earningReceiptNo); }
  async function recordSwipeConversion(id: string, earningReceiptNo?: string) { return recordRemoteAction(id, "swipe_conversion", earningReceiptNo); }
  function clearAll() { if (remoteApiEnabled) { void refreshRemote(); return; } items.value = []; recount(); persist(); }
  function removeOne(id: string) { if (remoteApiEnabled) return; items.value = items.value.filter((item) => item.id !== id); recount(); persist(); }
  return { items, category, unread, unreadAvailable, earningsReadConfirmed, actionableUnread, unreadByKind, unreadByCategory, unreadByCategoryExact, loading, loadingMore, readError, readDenial, readRetryable, retryNotBefore, canWrite, pageError, commandError, clearSettling, rereadPending, readFailedWithoutData, hasRemoteSnapshot, nextCursor, push, markRead, markAllRead, deleteNotification, clearRead, clearAll, removeOne, bindAccount, refreshRemote, cancelRefresh, selectCategory, loadMoreRemote, recordCta, recordSwipeConversion };
});
