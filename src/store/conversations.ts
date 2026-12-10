import { useStrongReminder } from "@/store/strong-reminder";
import { computed, onScopeDispose, reactive, ref, shallowRef } from "vue";
import { defineStore } from "pinia";
import { supportApi } from "@/api/runtime";
import { apiClient,apiRuntimeConfig,sessionVault } from "@/api/runtime";
import { ConversationRealtime } from '@/api/conversation-realtime';
import { createUniRealtimeSocket,setAppConversationRealtime } from '@/api/app-conversation-realtime';
import { catchUpConversation,mergeConversationMessages } from '@/api/conversation-history';
import { conversationPeerKey, groupConversationThreads, type ConversationThread } from '@/api/conversation-threads';
import type { ConversationUserClear } from '@/api/conversation-management';
import { remoteApiEnabled } from "@/api/runtime";
import { ApiError, asApiError } from "@/api/errors";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { awaitMessageOutcome, isConversationDeliveryAmbiguous, isConversationPeerChanged, isConversationUserClearRejected, MESSAGE_ACK_TIMEOUT_MS, MESSAGE_READBACK_TIMEOUT_MS, SupportReplyRejected } from '@/lib/conversation-delivery-policy';
import { isSupportAttachmentNotReady, type ConversationDismissal, type CurrentAdvisor, type SupportCommandResult } from "@/api/support-api";
import type { Conversation, ConversationCategoryAvailability, ConversationType } from "@/domain/support";
import { opaqueSupportIntentSlot } from "@/lib/support-intent-slot";
import { restoreSupportPending, persistSupportPending, clearSupportPending, retireSupportPending } from "@/lib/support-pending-storage";
import { maintainRemoteSession } from "@/auth/remote-session-maintenance";
import { useConfig } from "@/store/config";
import { passiveTabReadScope } from "@/lib/passive-tab-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import {
  HUMAN_OUTBOX_PREFIX, LEGACY_PENDING_PREFIX, HUMAN_SEND_PREFIX, HUMAN_MIGRATION_PREFIX, HUMAN_PENDING_TTL_MS,
  humanMigrationKey, humanOutboxKey, humanOutboxStorage, humanSendSlot, humanSendStorageKey, readHumanMigration,
  readHumanOutbox, readRetainedHumanSend, retainedHumanSends, validHumanCommandKey, writeHumanStorage,
  writeRetainedHumanSend, type FailedHumanSend,
} from "@/lib/support-human-outbox";

/** The server asks for a customer reply before this send; not an ambiguous delivery. */
function isSupportReplyRequired(cause: unknown): boolean {
  return cause instanceof ApiError && cause.status === 409 && cause.message === 'SUPPORT_REPLY_REQUIRED';
}

function mutationKey(scope: string): string {
  const label = scope.split(":", 1)[0].replace(/[^a-z0-9-]/gi, "").slice(0, 24) || "command";
  return `support-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
const restorePending = (accountKey: string, runId: string) => restoreSupportPending(accountKey, runId, "conversations");
const persistPending = (accountKey: string, runId: string, values: Map<string, string>) => persistSupportPending(accountKey, runId, "conversations", values);
type CommandScope = { accountKey: string; epoch: number; runId: string; pending: Map<string, string>; inFlight: Map<string, Promise<unknown>> };
type SnapshotScope = { accountKey: string; epoch: number; runId: string };
type AccountScope = Pick<SnapshotScope, "accountKey" | "epoch">;
type ClearedConversation = { id: string; unassignedAdvisor?: boolean };

export function isUnassignedAdvisorConversation(row: Pick<Conversation, "type" | "ownerAgentId">): boolean {
  return row.type === "advisor" && (!row.ownerAgentId || row.ownerAgentId === "standby-pool");
}

export type CategoryRefreshOutcome = "applied" | "stale" | "failed";
export type CategoryAvailabilityStatus = "loading" | "ready" | "failed";
export type InboxReadResult = {
  status: "success" | "failed" | "skipped";
  succeededCount: number;
  failedConversationIds: string[];
};
type ReadDenial = GeoPolicyErrorKind | "unknown" | null;
export type HumanComposer = {
  text: string;
  imageDraft: { filePath: string; clientUploadId: string; key: string; state: "uploading" | "ready" | "failed"; attachmentId?: string; error?: "tooLarge" | "unsupported" | "uploadFailed" | "expired"; replaceOnly?: boolean } | null;
  failedSend: { text: string; attachmentId?: string; commandKey?: string; expiresAt?: number; kind: "unknown" | "failed" | "expired"; settled: boolean; retryable: boolean; attempts: number; peerChanged?: true; replyRejected?: true } | null;
  recoveredId?: string;
  retainDraft?: boolean;
  /** Visibility boundary already observed when this draft/unknown was saved. */
  userClearThrough?: number;
};

export const useConversations = defineStore("conversations", () => {
  const conversations = ref<Conversation[]>([]);
  const dismissedThrough = ref<Record<string, number>>({});
  const dismissingIds = ref<Record<string, boolean>>({});
  const dismissalAvailable = ref(false);
  const deletionAvailable = ref(false), deletingIds = ref<Record<string, boolean>>({});
  const clearedThrough = new Map<string, number>();
  const clearedConversationByPeer = reactive(new Map<string, ClearedConversation>());
  const unassignedClearPeers = computed(() => [...clearedConversationByPeer]
    .filter(([peerKey]) => peerKey.startsWith("conversation:") || peerKey === "agent:standby-pool")
    .sort(([a], [b]) => (clearedThrough.get(b) ?? 0) - (clearedThrough.get(a) ?? 0)));
  const clearedAdvisorLookupPending = computed(() => loading.value && advisor.value?.assignmentState === "UNBOUND"
    && unassignedClearPeers.value.some(([, cleared]) => cleared.unassignedAdvisor === undefined));
  const clearedAdvisorConversation = computed(() => {
    const advisorId = advisor.value?.currentAdvisorId;
    if (advisorId) {
      const peerKey = `agent:${advisorId}`;
      const cleared = clearedConversationByPeer.get(peerKey);
      return cleared && { peerKey, id: cleared.id };
    }
    if (advisor.value?.assignmentState !== "UNBOUND") return;
    const candidate = unassignedClearPeers.value.find(([, cleared]) => cleared.unassignedAdvisor);
    if (candidate) return { peerKey: candidate[0], id: candidate[1].id };
  });
  const humanThreads = computed(() => inboxDenial.value ? [] : groupConversationThreads(conversations.value.filter(hasUnclearedHistory))
    .filter(thread => thread.conversationIds.some(id => visibleInInbox(get(id)!))));
  function getThread(id: string): ConversationThread | undefined {
    return groupConversationThreads(conversations.value).find(thread => thread.conversationIds.includes(id));
  }
  async function openThread(id: string, active: () => boolean = () => true): Promise<ConversationThread | undefined> {
    const missing = !get(id);
    if (missing) await open(id, active);
    const members = getThread(id)?.conversationIds ?? [];
    for (const member of members) {
      if (!active()) return getThread(id);
      if (!missing || member !== id) await open(member, active);
    }
    return getThread(id);
  }
  async function loadEarlierThread(id: string, active: () => boolean = () => true): Promise<ConversationThread | undefined> {
    const members = getThread(id)?.conversationIds ?? [];
    const earlier = members.map(member => get(member)!).filter(row => row.historyNextCursor)
      .sort((a, b) => b.historyNextCursor! - a.historyNextCursor!)[0];
    if (earlier) await loadEarlier(earlier.id, active);
    return getThread(id);
  }
  async function deleteConversation(id: string): Promise<void> {
    if (!deletionAvailable.value || inboxDenial.value || managementDenial.value) throw new Error('SUPPORT_HISTORY_DELETION_UNAVAILABLE');
    const thread = getThread(id);
    if (!thread || deletingIds.value[id]) return;
    const account = { accountKey: accountKeyValue, epoch: accountEpoch };
    const members = thread.conversationIds.map(member => get(member)!);
    for (const member of members) deletingIds.value[member.id] = true;
    try {
      const result = await command(`conversation-user-clear:${thread.peerKey}:${[...thread.conversationIds].sort().join(',')}`,
        key => supportApi.deleteConversation(thread.id, thread.peerKey, members, key), async key => {
          const receipt = await supportApi.commandResult(key);
          return receipt?.kind === 'conversation-user-clear' && receipt.clearance.peerKey === thread.peerKey
            && thread.conversationIds.every(id => receipt.clearance.conversationNos.includes(id))
            ? receipt.clearance : null;
        }, account);
      if (!accountScopeIsCurrent(account)) throw new Error('SUPPORT_ACCOUNT_SCOPE_CHANGED');
      applyUserClear(result, thread.id);
    } catch (cause) {
      // Keep the records. Refresh the next confirmation's versions/members without retrying the write.
      if (accountScopeIsCurrent(account) && isConversationUserClearRejected(cause)) await refresh();
      throw cause;
    } finally {
      if (accountScopeIsCurrent(account)) for (const member of members) delete deletingIds.value[member.id];
    }
  }
  function userClearBoundary(row: Conversation): number {
    return Math.max(clearedThrough.get(conversationPeerKey(row)) ?? -1, clearedThrough.get(`conversation:${row.id}`) ?? -1);
  }
  function hasUnclearedHistory(row: Conversation): boolean {
    return latestPublicMessageId(row) > userClearBoundary(row);
  }
  function userVisibleSnapshot(row: Conversation): Conversation | undefined {
    const boundary = userClearBoundary(row);
    if (boundary < 0) return row;
    if (latestPublicMessageId(row) <= boundary) return undefined;
    const cursor = row.historyNextCursor != null && row.historyNextCursor > boundary ? row.historyNextCursor : null;
    return { ...row, userClearedThroughMessageId: boundary,
      messages: row.messages.filter(message => Number(message.id) > boundary),
      historyNextCursor: cursor, historyTruncated: cursor !== null && row.historyTruncated };
  }
  function applyUserClear(result: ConversationUserClear, preferredId?: string) {
    const previous = clearedThrough.get(result.peerKey) ?? -1;
    for (const id of result.conversationNos) clearedThrough.set(`conversation:${id}`,
      Math.max(clearedThrough.get(`conversation:${id}`) ?? -1, result.throughMessageId));
    if (previous >= result.throughMessageId) return;
    clearedThrough.set(result.peerKey, result.throughMessageId);
    const representative = preferredId ?? result.conversationNos[0];
    if (representative) {
      const row = get(representative);
      clearedConversationByPeer.set(result.peerKey, {
        id: representative,
        unassignedAdvisor: row ? conversationPeerKey(row) === result.peerKey && isUnassignedAdvisorConversation(row) : undefined,
      });
    }
    const members = new Set([...result.conversationNos,
      ...conversations.value.filter(row => conversationPeerKey(row) === result.peerKey).map(row => row.id)]);
    for (const member of members) {
      openGeneration.delete(member);
      delete dismissedThrough.value[member]; delete typingIds.value[member]; delete onlineIds.value[member];
    }
    for (const [key, saved] of Object.entries(humanComposers.value)) {
      const id = key.startsWith('conversation:') ? key.slice(13) : saved.recoveredId;
      if (id && members.has(id) && (saved.userClearThrough ?? -1) < result.throughMessageId) clearComposer(key, result.throughMessageId);
    }
    if (!humanWritesBlocked) {
      try {
        for (const { composerKey, saved, failed } of retainedHumanSends(accountKeyValue)) {
          if (members.has(composerKey.slice(13)) && composerKey.startsWith("conversation:")
              && (saved.userClearThrough ?? -1) < result.throughMessageId) {
            retireHumanSend(accountKeyValue, composerKey, failed);
          }
        }
      } catch { /* The service watermark still applies to the visible conversation. */ }
    }
    conversations.value = conversations.value.flatMap(row => { const visible = userVisibleSnapshot(row); return visible ? [visible] : []; });
  }
  function latestPublicMessageId(conversation: Conversation): number {
    return conversation.messages.reduce((max, message) => message.sender === "system" ? max : Math.max(max, Number(message.id) || 0), conversation.lastPublicMessageId ?? 0);
  }
  function visibleInInbox(conversation: Conversation): boolean {
    const boundary = dismissedThrough.value[conversation.id];
    return hasUnclearedHistory(conversation) && (!boundary || latestPublicMessageId(conversation) > boundary);
  }
  function mergeDismissals(markers: ConversationDismissal[] | null) {
    dismissalAvailable.value = markers !== null;
    if (markers === null) return;
    for (const marker of markers) dismissedThrough.value[marker.conversationNo] = Math.max(dismissedThrough.value[marker.conversationNo] ?? 0, marker.throughMessageId);
  }
  async function dismissConversation(id: string): Promise<void> {
    const conversation = get(id);
    if (!conversation || !dismissalAvailable.value || inboxDenial.value || dismissingIds.value[id]) return;
    const throughMessageId = latestPublicMessageId(conversation);
    if (!throughMessageId) throw new Error("SUPPORT_DISMISSAL_BOUNDARY_INVALID");
    const scope = snapshotScope();
    dismissingIds.value[id] = true;
    try {
      const marker = await supportApi.dismissConversation(id, throughMessageId);
      if (!snapshotIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
      mergeDismissals([marker]);
    } finally {
      if (snapshotIsCurrent(scope)) delete dismissingIds.value[id];
    }
  }
  const loading = ref(false);
  const mutating = ref(false);
  const error = ref<string | null>(null);
  const inboxDenial = ref<ReadDenial>(null);
  const managementDenial = ref<ReadDenial>(null);
  const inboxRetryable = ref(false);
  let inboxRetryAt = 0;
  const inboxRetryNotBefore = () => inboxRetryAt;
  const categoryDenial = ref<ReadDenial>(null);
  const categoryHasSnapshot = ref(!remoteApiEnabled);
  const categoryRetryable = ref(false);
  const categoryRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/app/support/conversation-categories") ?? 0;
  const advisorRetryable = ref(false);
  const advisorRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/app/support/advisor") ?? 0;
  const detailDenials = ref<Record<string, Exclude<ReadDenial, null>>>({});
  const detailFailed = ref<Record<string, boolean>>({});
  const detailRetryAt = new Map<string, number>();
  const detailRetryNotBefore = (id: string) => detailRetryAt.get(id) ?? 0;
  const deniedInboxReads = new Map<string, Promise<Conversation>>();
  const typingIds = ref<Record<string, boolean>>({});
  const onlineIds = ref<Record<string, boolean>>({});
  const realtimeReady = ref(false);
  const realtimeFallback = ref(false);
  const scopeInvalidated = ref(0);
  const unreadAvailable = ref(!remoteApiEnabled);
  const unreadConversationIds = shallowRef<ReadonlySet<string> | null>(null);
  const inboxUnreadConversations = computed(() => {
    if (inboxDenial.value) return [];
    const included = unreadConversationIds.value;
    return conversations.value.filter(row => row.type !== "ai" && row.unread > 0 && visibleInInbox(row)
      && (included === null || included.has(row.id)));
  });
  const inboxUnreadByConversation = computed(() => new Map(inboxUnreadConversations.value.map(row => [row.id, row.unread])));
  // Set by the first successful inbox read for this account and cleared only by reset(): an empty result is a confirmed snapshot too.
  const inboxRead = computed(() => unreadConversationIds.value !== null);
  const managementUnavailable = ref(false);
  const peerChangedReadbacks = ref<Record<string, Promise<void>>>({});
  const advisor = ref<CurrentAdvisor | null>(null);
  const advisorLoading = ref(false);
  const advisorError = ref(false);
  let advisorRequestGeneration = 0;
  const humanComposers = ref<Record<string, HumanComposer>>({});
  const clearedComposerThrough = ref<Record<string, number>>({});
  let humanWritesBlocked = false;
  let humanExpiryTimer: ReturnType<typeof setTimeout> | undefined;
  let nextHumanExpiry = Infinity;

  function scheduleHumanExpiry(deadline: number) {
    if (deadline >= nextHumanExpiry) return;
    clearTimeout(humanExpiryTimer);
    nextHumanExpiry = deadline;
    humanExpiryTimer = setTimeout(sweepHumanOutboxes, Math.max(0, deadline - Date.now()));
  }
  onScopeDispose(() => clearTimeout(humanExpiryTimer));

  function readDrafts(account: string) {
    if (!account.startsWith("user:")) return {};
    try { return readHumanOutbox(humanOutboxKey(account)); }
    catch { return {}; }
  }
  function writeDrafts(account: string, rows: Record<string, HumanComposer>) {
    writeHumanStorage(humanOutboxKey(account), Object.keys(rows).length ? rows : null, false);
  }

  function retireHumanSend(account: string, composerKey: string, failed: FailedHumanSend) {
    const storageKey = humanSendStorageKey(account, composerKey, failed);
    try {
      const saved = readRetainedHumanSend(storageKey);
      if (saved?.composerKey === composerKey && saved.failed.expiresAt === failed.expiresAt)
        writeHumanStorage(storageKey, null, true);
    } catch { /* A cache deletion failure cannot change the server outcome. */ }
  }

  function expireHumanSend(account: string, composerKey: string, failed: FailedHumanSend) {
    if (!failed.commandKey) return;
    const slot = humanSendSlot(composerKey, failed);
    retireSupportPending(account, "conversations", slot, failed.commandKey);
    if (account === accountKeyValue && pendingKeys.get(slot) === failed.commandKey) pendingKeys.delete(slot);
  }

  function migrateHumanOutboxes(prefix: string, durable: boolean, now: number) {
    for (const storageKey of humanOutboxStorage(durable).keys()) {
      if (!storageKey.startsWith(prefix + "user:")) continue;
      const account = storageKey.slice(prefix.length), rows = readHumanOutbox(storageKey, durable);
      let index = new Map<string, string>();
      try { index = restorePending(account, pendingRunId); } catch { /* Try a validated backup key. */ }
      const migratedKeys: string[] = [];
      for (const [key, saved] of Object.entries(rows)) {
        const failed = saved.failedSend;
        if (!failed || failed.settled) continue;
        const markerKey = humanMigrationKey(account, storageKey, key, failed);
        try {
          const marker = readHumanMigration(markerKey, key);
          const indexedKey = index.get(humanSendSlot(key, failed));
          const commandKey = marker ? marker.commandKey : failed.commandKey ?? (validHumanCommandKey(key, indexedKey) ? indexedKey : undefined);
          const time = Number(commandKey?.match(/^support-conversation-(?:create|reply)-(\d{13})-/)?.[1]);
          const copy = marker ? undefined : readRetainedHumanSend(humanSendStorageKey(account, key, { ...failed, commandKey }));
          const expiresAt = marker?.expiresAt ?? copy?.failed.expiresAt ?? failed.expiresAt
            ?? ((time > 0 && time <= now ? time : now) + HUMAN_PENDING_TTL_MS);
          const migrated = { ...failed, commandKey, expiresAt };
          // Record the original deadline before exposing a copy that may be settled independently.
          if (!marker) writeHumanStorage(markerKey, { commandKey, expiresAt }, true);
          if (expiresAt <= now) expireHumanSend(account, key, migrated);
          else if (!marker && !copy) {
            try { writeRetainedHumanSend(account, key, saved, migrated); }
            catch (cause) {
              writeHumanStorage(markerKey, null, true);
              throw cause;
            }
          }
          if (expiresAt > now) scheduleHumanExpiry(expiresAt);
        } catch { continue; }
        if (!durable && saved.text) rows[key] = { ...saved, failedSend: null, retainDraft: true };
        else delete rows[key];
        migratedKeys.push(markerKey);
      }
      if (migratedKeys.length) {
        try {
          writeHumanStorage(storageKey, Object.keys(rows).length ? rows : null, durable);
          for (const markerKey of migratedKeys) writeHumanStorage(markerKey, null, true);
        } catch { /* Preserve migration markers until the old source has been removed. */ }
      }
    }
  }

  function sweepHumanOutboxes() {
    clearTimeout(humanExpiryTimer);
    nextHumanExpiry = Infinity;
    const now = Date.now();
    try {
      migrateHumanOutboxes(HUMAN_OUTBOX_PREFIX, false, now);
      migrateHumanOutboxes(LEGACY_PENDING_PREFIX, true, now);
      for (const storageKey of humanOutboxStorage(true).keys()) {
        const account = /^support-human-send:(user:[^:]+):/.exec(storageKey)?.[1];
        if (!account) continue;
        const row = readRetainedHumanSend(storageKey);
        if (!row || storageKey !== humanSendStorageKey(account, row.composerKey, row.failed)) continue;
        const deadline = row.failed.expiresAt!;
        if (deadline > now) { scheduleHumanExpiry(deadline); continue; }
        expireHumanSend(account, row.composerKey, row.failed);
        retireHumanSend(account, row.composerKey, row.failed);
      }
    } catch { /* Subsequent account binding retries unavailable local storage. */ }
    for (const [key, saved] of Object.entries(humanComposers.value)) {
      const failed = saved.failedSend;
      if (failed && !failed.settled && failed.expiresAt !== undefined && failed.expiresAt <= now)
        settleHumanComposer(key, { ...saved, failedSend: null });
    }
  }

  function restoreHumanComposers(account: string) {
    const drafts = readDrafts(account), now = Date.now();
    try {
      for (const [key, saved] of Object.entries(drafts)) {
        const failed = saved.failedSend;
        if (!failed || failed.settled || !readHumanMigration(humanMigrationKey(account, humanOutboxKey(account), key, failed), key)) continue;
        if (saved.text) drafts[key] = { ...saved, failedSend: null, retainDraft: true };
        else delete drafts[key];
      }
      for (const { composerKey, saved, failed } of retainedHumanSends(account)) {
        if (failed.expiresAt! <= now) continue;
        const draft = drafts[composerKey], previous = draft?.failedSend;
        // Like in an open thread, an unresolved send takes priority over an editable rejection.
        if (failed.settled && (draft?.text || previous)) continue;
        if (!failed.settled && previous && !previous.settled && previous.expiresAt! > failed.expiresAt!) continue;
        drafts[composerKey] = { ...saved, text: draft?.text ?? "" };
      }
    } catch { /* The tab's drafts can still be restored. */ }
    humanComposers.value = drafts;
  }

  function persistHumanDrafts() {
    if (!accountKeyValue.startsWith("user:")) return;
    // Leave legacy unknown rows intact if their independent migration could not be saved.
    const drafts = Object.fromEntries(Object.entries(readDrafts(accountKeyValue)).filter(([, row]) => row.failedSend?.settled === false));
    for (const [key, composer] of Object.entries(humanComposers.value)) {
      if (drafts[key]) continue;
      const { text, failedSend, recoveredId, retainDraft, userClearThrough } = composer;
      const retainedRejection = failedSend?.replyRejected && failedSend.commandKey && failedSend.expiresAt !== undefined;
      if (failedSend && (!failedSend.settled || retainedRejection) && text)
        drafts[key] = { text, imageDraft: null, failedSend: null, retainDraft: true, userClearThrough };
      else if (retainedRejection) continue;
      else if (failedSend?.peerChanged || failedSend?.replyRejected || (key.startsWith("start:") && recoveredId) || (retainDraft && text))
        drafts[key] = { text, imageDraft: null, failedSend, recoveredId, retainDraft, userClearThrough };
    }
    try { writeDrafts(accountKeyValue, drafts); } catch { /* Draft storage is best effort. */ }
  }
  function composer(key: string): HumanComposer {
    return humanComposers.value[key] ?? { text: "", imageDraft: null, failedSend: null };
  }
  function saveComposer(key: string, value: HumanComposer) {
    if (remoteApiEnabled && (humanWritesBlocked || !accountKeyValue.startsWith("user:"))) return;
    const previous = humanComposers.value[key];
    // Keep the next unsent draft after readback retires the preceding intent.
    const retainDraft = !!value.text && !!(value.retainDraft || previous?.retainDraft || (previous?.failedSend && !value.failedSend));
    const id = key.startsWith('conversation:') ? key.slice(13) : value.recoveredId;
    const row = id ? get(id) : undefined;
    const boundary = Math.max(value.userClearThrough ?? -1, id ? clearedThrough.get(`conversation:${id}`) ?? -1 : -1,
      row ? clearedThrough.get(conversationPeerKey(row)) ?? -1 : -1);
    const failed = value.failedSend;
    const failedSend = failed && !failed.settled && failed.expiresAt === undefined
      ? { ...failed, expiresAt: Date.now() + HUMAN_PENDING_TTL_MS } : failed;
    const next = { ...value, failedSend, retainDraft, ...(boundary >= 0 ? { userClearThrough: boundary } : {}) };
    humanComposers.value[key] = next;
    if (key.startsWith("start:") && value.recoveredId && value.text) {
      humanComposers.value[`conversation:${value.recoveredId}`] = { ...next, recoveredId: undefined, retainDraft: true };
    }
    persistHumanDrafts();
  }

  function settleHumanComposer(key: string, value: HumanComposer, failed = humanComposers.value[key]?.failedSend) {
    if (humanWritesBlocked) return;
    if (value.failedSend?.replyRejected && failed?.commandKey && failed.expiresAt !== undefined) {
      try {
        saveReplyRejection(key, value, { ...value.failedSend, commandKey: failed.commandKey, expiresAt: failed.expiresAt }, true);
        return;
      } catch { /* The page can still present the confirmed refusal if retention fails. */ }
    }
    if (failed) retireHumanSend(accountKeyValue, key, failed);
    saveComposer(key, withNextRetainedSend(key, value, failed));
  }

  function withNextRetainedSend(key: string, value: HumanComposer, retired?: FailedHumanSend | null): HumanComposer {
    if (value.failedSend) return value;
    try {
      const excluded = retired && humanSendStorageKey(accountKeyValue, key, retired);
      const rows = retainedHumanSends(accountKeyValue)
        .filter(row => row.composerKey === key && row.failed.expiresAt! > Date.now() && row.storageKey !== excluded);
      // An unknown command still locks sending. A confirmed rejection can wait for an empty draft.
      const next = rows.find(row => !row.failed.settled) ?? (!value.text && !value.imageDraft ? rows[0] : undefined);
      if (next) return { ...value, failedSend: next.failed };
    } catch { /* Keep the current composer when storage is unavailable. */ }
    return value;
  }

  function resumeRetainedSend(key: string) {
    const saved = composer(key);
    if (saved.text || saved.imageDraft || saved.failedSend) return;
    const next = withNextRetainedSend(key, saved);
    if (next !== saved) saveComposer(key, next);
  }
  function recordHumanDispatch(composerKey: string, key: string) {
    const saved = humanComposers.value[composerKey], failed = saved?.failedSend;
    if (humanWritesBlocked || !saved || !failed || failed.settled || (failed.commandKey && failed.commandKey !== key))
      throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
    const keyed = { ...failed, commandKey: key };
    const existing = readRetainedHumanSend(humanSendStorageKey(accountKeyValue, composerKey, keyed));
    if (existing?.failed.settled) throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
    const next = existing ? { ...keyed, expiresAt: existing.failed.expiresAt } : keyed;
    if (next.expiresAt === undefined || next.expiresAt <= Date.now())
      throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
    if (!existing) writeRetainedHumanSend(accountKeyValue, composerKey, saved, next);
    scheduleHumanExpiry(next.expiresAt);
    humanComposers.value[composerKey] = { ...saved, failedSend: next };
  }
  function clearComposer(key: string, throughMessageId?: number) {
    if (humanWritesBlocked) return;
    const failed = humanComposers.value[key]?.failedSend;
    if (failed) retireHumanSend(accountKeyValue, key, failed);
    delete humanComposers.value[key];
    if (throughMessageId !== undefined) clearedComposerThrough.value[key] = throughMessageId;
    persistHumanDrafts();
  }
  function continueRejectedReply(sourceKey: string, targetKey: string) {
    const source = composer(sourceKey);
    // A background rejection may be queued behind another draft in the old thread.
    const failed = source.failedSend ?? withNextRetainedSend(sourceKey, { text: "", imageDraft: null, failedSend: null }).failedSend;
    if (!failed?.peerChanged && !failed?.replyRejected) return;
    const target = composer(targetKey);
    // Leave the destination's draft and any unresolved command intact.
    if (target.text || target.imageDraft || target.failedSend || target.recoveredId) return;
    const image = source.imageDraft;
    const attachment = image?.state === "ready" && image.attachmentId && image.attachmentId === failed.attachmentId ? image : null;
    if (!failed.text && !attachment) return;
    saveComposer(targetKey, { ...target, text: failed.text, imageDraft: attachment, retainDraft: true });
    settleHumanComposer(sourceKey, { ...source, imageDraft: attachment ? null : image, failedSend: null }, failed);
  }
  function forgetHumanDrafts(account: string, discard = false) {
    try {
      const rows = discard ? {} : readDrafts(account);
      for (const [key, saved] of Object.entries(rows)) {
        if (saved.failedSend?.settled === false) rows[key] = { ...saved, text: "" };
        else delete rows[key];
      }
      writeDrafts(account, rows);
    } catch { /* The account epoch still clears private memory. */ }
  }
  function suspendForReauthentication() {
    // Stop old page watchers writing while the account is being unbound.
    humanWritesBlocked = true;
    unreadAvailable.value = false;
  }
  function discardHumanOutbox() {
    suspendForReauthentication();
    if (accountKeyValue.startsWith("user:")) {
      forgetHumanDrafts(accountKeyValue, true);
      try {
        for (const row of retainedHumanSends(accountKeyValue)) writeHumanStorage(row.storageKey, null, true);
        writeHumanStorage(LEGACY_PENDING_PREFIX + accountKeyValue, null, true);
        for (const key of humanOutboxStorage(true).keys()) {
          if (key.startsWith(`${HUMAN_MIGRATION_PREFIX}${accountKeyValue}:`)) writeHumanStorage(key, null, true);
        }
      } catch { /* Authentication must still close. */ }
      clearSupportPending(accountKeyValue, "conversations");
    }
    reset();
  }
  async function pendingHumanSendKey(key: string, failed: NonNullable<HumanComposer["failedSend"]>): Promise<string | undefined> {
    const scope = await commandScope(true);
    const pendingKey = scope.pending.get(humanSendSlot(key, failed));
    return !failed.commandKey || failed.commandKey === pendingKey ? pendingKey : undefined;
  }
  function hasIndexedHumanSend(key: string, failed: FailedHumanSend): boolean {
    try {
      const indexedKey = restorePending(accountKeyValue, pendingRunId).get(humanSendSlot(key, failed));
      return !!indexedKey && (!failed.commandKey || failed.commandKey === indexedKey);
    } catch { return false; }
  }
  function matchesReplyRejection(result: SupportCommandResult | null, id: string, key: string): result is Extract<SupportCommandResult, { kind: 'reply-rejected' }> {
    return result?.kind === 'reply-rejected' && result.conversationNo === id
      && result.idempotencyKey === key && result.clientMessageId === key;
  }
  function applyPendingReplyRejection(scope: CommandScope, fingerprint: string, composerKey: string, key: string,
      retained?: HumanComposer): boolean {
    if (humanWritesBlocked) return false;
    const current = humanComposers.value[composerKey];
    const matches = (saved?: HumanComposer) => {
      const failed = saved?.failedSend;
      return !!failed && !failed.settled && humanSendSlot(composerKey, failed) === fingerprint
        && (!failed.commandKey || failed.commandKey === key);
    };
    const isCurrent = matches(current);
    const saved = isCurrent ? current : retained;
    if (!saved || !matches(saved)) return false;
    const failed = saved.failedSend!;
    const rejected: FailedHumanSend = { ...failed, settled: true, retryable: false, kind: 'failed', replyRejected: true };
    rejected.commandKey = key;
    saveReplyRejection(composerKey, { ...saved, ...current }, rejected, isCurrent || !current?.failedSend);
    completePending(scope, fingerprint, key);
    return true;
  }
  function saveReplyRejection(key: string, composer: HumanComposer, rejected: FailedHumanSend, show: boolean) {
    if (rejected.expiresAt !== undefined) writeRetainedHumanSend(accountKeyValue, key, composer, rejected);
    if (!show) return;
    // Leave a durable refusal queued while the user works on the next draft.
    if (rejected.expiresAt !== undefined)
      saveComposer(key, withNextRetainedSend(key, { ...composer, failedSend: null, retainDraft: true }));
    else saveComposer(key, { ...composer, failedSend: rejected });
  }
  async function checkHumanReply(id: string, failed: NonNullable<HumanComposer["failedSend"]>, active: () => boolean): Promise<{ status: 'sent' | 'rejected'; key: string } | null> {
    const scope = await commandScope(true);
    const fingerprint = humanSendSlot(`conversation:${id}`, failed);
    const pendingKey = scope.pending.get(fingerprint);
    const key = failed.commandKey ?? pendingKey;
    if (!active() || !key || scope.inFlight.has(fingerprint)) return null;
    const result = await readCommandResult(scope, key);
    if (!active() || !scopeIsCurrent(scope) || scope.pending.get(fingerprint) !== pendingKey
        || scope.inFlight.has(fingerprint)) return null;
    if (matchesReplyRejection(result, id, key) && applyPendingReplyRejection(scope, fingerprint, `conversation:${id}`, key)) return { status: 'rejected', key };
    if (result?.kind !== "conversation" || result.conversation.id !== id) return null;
    applyPendingConversation(scope, fingerprint, key, result.conversation);
    return { status: 'sent', key };
  }
  let realtime: ConversationRealtime | null = null;
  const realtimeBackoff = { attempts: 0, nextConnectAt: 0 };
  let watchedId: string | null = null;
  let typingExpiry: ReturnType<typeof setTimeout> | undefined;
  async function readWatchedDetail(id: string | null, active: () => boolean): Promise<void> {
    const current = () => active() && foregroundReadAllowed() && watchedId === id;
    if (!id || !current() || detailDenials.value[id] || Date.now() < detailRetryNotBefore(id)) return;
    await open(id, current);
  }

  function startRealtime() {
    if (realtime || !remoteApiEnabled || !accountKeyValue.startsWith("user:")) return;
    const session = sessionVault.read();
    if (!session?.accessToken || accountKeyValue !== `user:${session.user.userId}`) return;
    const epoch = accountEpoch; let instance!: ConversationRealtime;
    const current = () => realtime === instance && epoch === accountEpoch;
    instance = new ConversationRealtime({
      url: `${apiRuntimeConfig.baseUrl.replace(/^http/, "ws").replace(/\/$/, "")}/ws/conversations`,
      ticket: signal => apiClient.request({ method: "POST", path: "/api/app/support/realtime-ticket", signal }), socket: createUniRealtimeSocket,
      backoff: realtimeBackoff,
      reconcile: async (signal, reason) => {
        const active = () => current() && !signal.aborted;
        if (active()) void useStrongReminder().refresh(reason !== "ready");
        // A queued reconciliation also yields if the preceding inbox read enters recovery.
        const canRefreshInbox = () => active() && !inboxRetryable.value;
        if (canRefreshInbox()) await refresh(canRefreshInbox, reason !== "ready");
        await readWatchedDetail(watchedId, active);
      },
      state: (ready, _terminal, unavailable) => { if (current()) { realtimeReady.value = ready; realtimeFallback.value = unavailable; } },
      presence: value => { if (!current()) return; clearTimeout(typingExpiry); if (!value) { typingIds.value={}; onlineIds.value={}; return; } onlineIds.value[value.conversationNo]=value.online; typingIds.value[value.conversationNo]=value.typing; typingExpiry=setTimeout(()=>{if(current())typingIds.value[value.conversationNo]=false;},value.expiresIn??5000); },
      authRejected: () => { if (current()) maintainRemoteSession(true); },
      configInvalidated: () => { if (current()) useConfig().invalidate(); },
      scopeInvalidated: customerId => {
        if (!current() || accountKeyValue !== `user:${customerId}`) return;
        void useStrongReminder().refresh(true);
        const watched = watchedId;
        // Assignment changes invalidate live presence, not the outcome of a sent command.
        // Keep the account's pending keys and payloads for authoritative readback.
        stopRealtime();
        unreadAvailable.value = false;
        scopeInvalidated.value += 1;
        const invalidation = scopeInvalidated.value;
        startRealtime();
        if (watched) watchRealtime(watched);
        const active = () => epoch === accountEpoch && invalidation === scopeInvalidated.value;
        void Promise.allSettled([refreshAdvisor(), refreshCategories(), refresh().then(() => readWatchedDetail(watched, active))]);
      },
    });
    realtime=instance; setAppConversationRealtime(instance); instance.watch(watchedId); instance.start();
  }
  function resetRealtimeBackoff() { realtimeBackoff.attempts = 0; realtimeBackoff.nextConnectAt = 0; }
  function stopRealtime() { const instance=realtime; realtime=null; setAppConversationRealtime(null); clearTimeout(typingExpiry); realtimeReady.value=false; realtimeFallback.value=false; typingIds.value={}; onlineIds.value={}; instance?.stop(); }
  const unsubscribeSession = sessionVault.subscribe?.((previous, next, continuation) => {
    if (!continuation) stopRealtime();
    else if (previous?.accessToken !== next?.accessToken) realtime?.renewCredentials();
  });
  onScopeDispose(() => { unsubscribeSession?.(); stopRealtime(); });
  function watchRealtime(id: string | null) { watchedId=id; realtime?.watch(id); if (!id) { typingIds.value={}; onlineIds.value={}; } }
  function setTyping(active: boolean) { realtime?.typing(active); }
  function readReady(): boolean {
    return protectedReadReady(accountKeyValue);
  }

  let advisorRead: { generation: number; scopeRevision: number; promise: Promise<CurrentAdvisor | null> } | null = null;
  function refreshAdvisor(): Promise<CurrentAdvisor | null> {
    if (!remoteApiEnabled || !readReady() || Date.now() < advisorRetryNotBefore()) return Promise.resolve(null);
    const scopeRevision = scopeInvalidated.value;
    if (advisorRead?.generation === advisorRequestGeneration && advisorRead.scopeRevision === scopeRevision) return advisorRead.promise;
    const scope = { accountKey: accountKeyValue, epoch: accountEpoch };
    const requestGeneration = ++advisorRequestGeneration;
    const current = () => accountScopeIsCurrent(scope) && requestGeneration === advisorRequestGeneration
      && scopeRevision === scopeInvalidated.value;
    advisorLoading.value = true;
    const promise = Promise.resolve().then(() => supportApi.advisor()).then(result => {
      if (!current()) return null;
      advisor.value = result;
      advisorError.value = false;
      advisorRetryable.value = false;
      return result;
    }).catch(cause => {
      if (current()) {
        advisorRetryable.value = isTransientReadFailure(cause);
        if (!advisorRetryable.value) advisor.value = null;
        advisorError.value = true;
      }
      return null;
    }).finally(() => {
      if (advisorRead?.promise === promise) advisorRead = null;
      if (requestGeneration === advisorRequestGeneration) advisorLoading.value = false;
    });
    advisorRead = { generation: requestGeneration, scopeRevision, promise };
    return promise;
  }

  const categoryAvailability = ref<ConversationCategoryAvailability>(remoteApiEnabled
    ? { advisor: false, support: false, ai: false }
    : { advisor: true, support: true, ai: true });
  // M5 controls new human conversation entry. Existing human conversations
  // remain readable and replyable.
  const categoryAvailabilityStatus = ref<CategoryAvailabilityStatus>(remoteApiEnabled ? "loading" : "ready");
  const categoryLoading = ref(remoteApiEnabled);
  // The retired "ai" category is never listed, so its rows never count as unread.
  const totalUnread = computed(() => humanThreads.value.reduce((sum, row) => sum + row.unread, 0));
  let pendingKeys = new Map<string, string>();
  let inFlight = new Map<string, Promise<unknown>>();
  let readbacks = new Map<string, Promise<SupportCommandResult | null>>();
  const runningCommandKeys = new WeakMap<Promise<unknown>, string>();
  let accountEpoch = 0;
  let accountKeyValue = "anonymous";
  let pendingRunId = "unverified";
  const openGeneration = new Map<string, number>();
  let listRequestGeneration = 0;
  let listPending: { owner: string; active: Array<() => boolean>; dispatched: boolean; promise: Promise<void> } | null = null;
  let categoryRequestGeneration = 0;

  async function preparePendingRun(): Promise<void> {
    await commandScope(true);
  }

  function scopeIsCurrent(scope: CommandScope): boolean {
    return scope.epoch === accountEpoch && scope.accountKey === accountKeyValue && scope.runId === pendingRunId && scope.pending === pendingKeys && scope.inFlight === inFlight;
  }

  function snapshotScope(): SnapshotScope { return { accountKey: accountKeyValue, epoch: accountEpoch, runId: pendingRunId }; }
  function snapshotIsCurrent(scope: SnapshotScope): boolean {
    return scope.epoch === accountEpoch && scope.accountKey === accountKeyValue && scope.runId === pendingRunId;
  }
  function accountScopeIsCurrent(scope: AccountScope): boolean {
    return scope.epoch === accountEpoch && scope.accountKey === accountKeyValue;
  }

  async function commandScope(readOnly = false): Promise<CommandScope> {
    const accountKey = accountKeyValue, epoch = accountEpoch;
    const startingRunId = pendingRunId, startingInFlight = inFlight;
    const runId = await supportApi.authorityRevision();
    if (epoch !== accountEpoch || accountKey !== accountKeyValue || startingInFlight !== inFlight)
      throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    if (runId !== pendingRunId) {
      if (startingRunId !== pendingRunId) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
      pendingRunId = runId;
      pendingKeys = new Map();
      readbacks = new Map();
      if (remoteApiEnabled) {
        sweepHumanOutboxes();
        restoreHumanComposers(accountKey);
      }
    }
    const scope = { accountKey, epoch, runId, pending: pendingKeys, inFlight };
    refreshPendingIndex(scope, readOnly);
    return scope;
  }

  function refreshPendingIndex(scope: CommandScope, readOnly: boolean) {
    let stored: Map<string, string>;
    try { stored = restorePending(scope.accountKey, scope.runId); }
    catch (cause) {
      if (!readOnly) throw cause;
      stored = new Map();
    }
    scope.pending.clear();
    for (const [slot, key] of stored) scope.pending.set(slot, key);
  }

  function readCommandResult(scope: CommandScope, key: string) {
    if (!scopeIsCurrent(scope)) return Promise.resolve(null);
    const reads = readbacks, existing = reads.get(key);
    if (existing) return existing;
    const promise: Promise<SupportCommandResult | null> = supportApi.commandResult(key).then(
      result => reads.get(key) === promise ? result : null,
      cause => { if (reads.get(key) === promise) throw cause; return null; },
    ).finally(() => {
      if (reads.get(key) === promise) reads.delete(key);
    });
    reads.set(key, promise);
    return promise;
  }

  function mustReadBack(cause: unknown): boolean {
    return !isSupportAttachmentNotReady(cause)
      && !isSupportReplyRequired(cause)
      && isConversationDeliveryAmbiguous(cause);
  }

  function completePending(scope: CommandScope, fingerprint: string, key: string): void {
    try {
      const latest = restorePending(scope.accountKey, scope.runId);
      if (latest.get(fingerprint) === key) {
        latest.delete(fingerprint);
        persistPending(scope.accountKey, scope.runId, latest);
      }
      const storage = startTargetStorage(), targetKey = startTargetKey(scope, key);
      if (storage.getItem(targetKey)) storage.removeItem(targetKey);
    } catch { /* A failed local retirement does not negate the server's result. */ }
    if (scope.pending.get(fingerprint) === key) scope.pending.delete(fingerprint);
  }

  // A reused start sends a reply. Keep that decision with the original key across
  // reload so an unknown reply can never be retried as a new create (or vice versa).
  function startTargetStorage() {
    return typeof plus === 'undefined' ? localStorage : {
      getItem: (key: string) => uni.getStorageSync(key) as string,
      setItem: (key: string, value: string) => uni.setStorageSync(key, value),
      removeItem: (key: string) => uni.removeStorageSync(key),
    };
  }
  function startTargetKey(scope: SnapshotScope, key: string) { return `support-start-target:${scope.accountKey}:${scope.runId}:${key}`; }
  function matchesReusedStart(scope: SnapshotScope, key: string, id: string): boolean {
    try { return startTargetStorage().getItem(startTargetKey(scope, key)) === JSON.stringify(id); }
    catch { return false; }
  }
  function matchesHumanStart(scope: SnapshotScope, type: string, key: string, conversation: Conversation) {
    try {
      const target: unknown = JSON.parse(startTargetStorage().getItem(startTargetKey(scope, key)) || "null");
      if (target !== null) return target === conversation.id;
    } catch { return false; }
    const category = (value: string) => value === "support" ? "advisor" : value;
    return category(conversation.type) === category(type);
  }
  async function dispatchStart(type: 'support' | 'advisor', text: string, key: string, attachmentId: string | undefined,
      scope: CommandScope, recovering: boolean): Promise<Conversation> {
    const storage = startTargetStorage(), storageKey = startTargetKey(scope, key);
    const raw = storage.getItem(storageKey);
    let target: string | null;
    if (raw) {
      target = JSON.parse(raw);
      if (target !== null && (typeof target !== 'string' || !target.trim())) throw new Error('SUPPORT_START_TARGET_INVALID');
    } else {
      target = null;
      if (!recovering && supportApi.advisor) {
        const assignment = await supportApi.advisor();
        if (!scopeIsCurrent(scope)) throw new Error('SUPPORT_ACCOUNT_SCOPE_CHANGED');
        const peerId = assignment.currentAdvisorId === null ? null : String(assignment.currentAdvisorId);
        if (peerId) {
          const page = await supportApi.conversations();
          if (!scopeIsCurrent(scope)) throw new Error('SUPPORT_ACCOUNT_SCOPE_CHANGED');
          mergeConversations(page.items);
          target = page.items.filter(row => row.ownerAgentId === peerId && (row.status === 'open' || row.status === 'resolved'))
            .sort((a, b) => b.lastTs - a.lastTs)[0]?.id ?? null;
        }
      }
      storage.setItem(storageKey, JSON.stringify(target));
      if (storage.getItem(storageKey) !== JSON.stringify(target)) throw new Error('SUPPORT_PENDING_PERSIST_FAILED');
    }
    if (!scopeIsCurrent(scope)) throw new Error('SUPPORT_ACCOUNT_SCOPE_CHANGED');
    if (!target) return supportApi.startConversation(type, text, key, attachmentId);
    const current = await supportApi.conversation(target);
    if (!scopeIsCurrent(scope)) throw new Error('SUPPORT_ACCOUNT_SCOPE_CHANGED');
    return supportApi.replyConversation(current, text, key, attachmentId);
  }

  async function command<T>(intent: string, action: (key: string) => Promise<T>, recover?: (key: string, scope: CommandScope) => Promise<T | null>, expectedAccount?: AccountScope, policy?: { gate?: () => boolean; recovery?: { scope: CommandScope; key: string }; replyKey?: string }, onKey?: (key: string) => void): Promise<T> {
    const scope = await commandScope();
    if (expectedAccount && (expectedAccount.epoch !== scope.epoch || expectedAccount.accountKey !== scope.accountKey)) {
      throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    }
    const fingerprint = opaqueSupportIntentSlot(intent);
    refreshPendingIndex(scope, false);
    if (!scopeIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    // Recovery authorization is tied to the final send scope and original key.
    // A new run, retired slot or changed key must never fall through to minting.
    const recovery = policy?.recovery;
    const originalKey = recovery?.key ?? policy?.replyKey;
    if ((recovery && !scopeIsCurrent(recovery.scope)) || (originalKey && scope.pending.get(fingerprint) !== originalKey)) {
      throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
    }
    if (!originalKey && policy?.gate && !policy.gate()) {
      throw new Error("SUPPORT_CATEGORY_UNAVAILABLE");
    }
    const running = scope.inFlight.get(fingerprint) as Promise<T> | undefined;
    if (running) {
      const originalKey = runningCommandKeys.get(running);
      if (originalKey) onKey?.(originalKey);
      return running;
    }
    const pendingKey = scope.pending.get(fingerprint);
    const key = originalKey ?? pendingKey ?? mutationKey(intent);
    const [, destination] = intent.split(':');
    const humanSend = intent.startsWith('conversation-create:') || intent.startsWith('conversation-reply:');
    const userClear = intent.startsWith('conversation-user-clear:');
    const echoedOutcome = () => humanSend && scopeIsCurrent(scope)
      ? conversations.value.find(row => (intent.startsWith('conversation-reply:') ? row.id === destination : matchesHumanStart(scope, destination, key, row))
        && row.messages.some(message => message.sender === 'user' && message.clientMessageId === key)) : undefined;
    scope.pending.set(fingerprint, key);
    persistPending(scope.accountKey, scope.runId, scope.pending);
    if (!scopeIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    try { onKey?.(key); }
    catch (cause) {
      if (!pendingKey) completePending(scope, fingerprint, key);
      throw cause;
    }
    // Every caller shares the authoritative outcome, including recovery. Start
    // after installing the promise so even a synchronous failure is single-flight.
    const promise = Promise.resolve().then(async () => {
      try {
        if (!scopeIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
        if (originalKey) {
          refreshPendingIndex(scope, false);
          if (scope.pending.get(fingerprint) !== originalKey) throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
        }
        if (!originalKey && policy?.gate && !policy.gate())
          throw new Error("SUPPORT_CATEGORY_UNAVAILABLE");
        // A read started before this write cannot answer for this attempt.
        readbacks.delete(key);
        const operation = action(key);
        const result = await (humanSend ? awaitMessageOutcome(operation, MESSAGE_ACK_TIMEOUT_MS) : operation);
        if (!scopeIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
        completePending(scope, fingerprint, key);
        return result;
      } catch (cause) {
        const echoed = echoedOutcome();
        if (echoed) { completePending(scope, fingerprint, key); return echoed as T; }
        if (recover && mustReadBack(cause) && !(userClear && isConversationUserClearRejected(cause)) && scopeIsCurrent(scope)) {
          let adopted: T | null = null;
          try {
            const recovery = recover(key, scope);
            adopted = await (humanSend ? awaitMessageOutcome(recovery, MESSAGE_READBACK_TIMEOUT_MS) : recovery);
          } catch (readbackError) {
            if (readbackError instanceof SupportReplyRejected && scopeIsCurrent(scope) && scope.pending.get(fingerprint) === key) {
              completePending(scope, fingerprint, key);
              throw readbackError;
            }
            // The readback endpoint exposes these reasons only for a retained terminal clear refusal.
            if (userClear && isConversationUserClearRejected(readbackError) && scopeIsCurrent(scope)
                && scope.pending.get(fingerprint) === key) completePending(scope, fingerprint, key);
            if (!humanSend) throw readbackError;
            // A failed read cannot turn an uncertain write into a refusal.
            // Preserve the original cause unless a canonical echo confirms it.
          }
          if (!scopeIsCurrent(scope)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
          if (adopted === null) {
            const confirmed = echoedOutcome();
            if (confirmed) adopted = confirmed as T;
          }
          if (adopted !== null) {
            completePending(scope, fingerprint, key);
            return adopted;
          }
        }
        if ((!mustReadBack(cause) || (userClear && isConversationUserClearRejected(cause)))
            && scopeIsCurrent(scope) && scope.pending.get(fingerprint) === key) completePending(scope, fingerprint, key);
        throw cause;
      } finally {
        scope.inFlight.delete(fingerprint);
        if (scopeIsCurrent(scope)) mutating.value = scope.inFlight.size > 0;
      }
    });
    runningCommandKeys.set(promise, key);
    scope.inFlight.set(fingerprint, promise);
    if (scopeIsCurrent(scope)) mutating.value = true;
    return promise;
  }

  function replace(conversation: Conversation, openedClearedAdvisor = false) {
    if (detailDenials.value[conversation.id]) return;
    const peerKey = conversationPeerKey(conversation);
    if (conversation.userClearedThroughMessageId !== undefined) applyUserClear({ scope: 'USER_VIEW', userScopeCleared: true,
      peerKey, throughMessageId: conversation.userClearedThroughMessageId, conversationNos: [conversation.id] });
    const cleared = clearedConversationByPeer.get(peerKey);
    if (cleared?.id === conversation.id) cleared.unassignedAdvisor = isUnassignedAdvisorConversation(conversation);
    const visible = userVisibleSnapshot(conversation);
    if (visible) conversation = visible;
    else if (openedClearedAdvisor && conversation.id === clearedAdvisorConversation.value?.id) {
      conversation = { ...conversation, unread: 0, lastMessage: "", lastMessageKind: null, lastTs: 0,
        lastPublicMessageId: 0, messages: [], historyTruncated: false, historyNextCursor: null };
    } else return;
    const prior = conversations.value.find((row) => row.id === conversation.id);
    if (prior && (conversation.version < prior.version || (conversation.version === prior.version && conversation.lastTs < prior.lastTs))) return;
    const rest = conversations.value.filter((row) => row.id !== conversation.id);
    conversations.value = [mergeConversationMessages(prior,conversation), ...rest].sort((a, b) => b.lastTs - a.lastTs);
    // A canonical echo is as conclusive as a command readback. Never correlate by body text.
    const echoed = new Set(conversation.messages.filter(m => m.sender === 'user').map(m => m.clientMessageId).filter(Boolean));
    if (!echoed.size) return;
    const scope: CommandScope = { accountKey: accountKeyValue, epoch: accountEpoch, runId: pendingRunId, pending: pendingKeys, inFlight };
    for (const [composerKey, saved] of Object.entries(humanComposers.value)) {
      const failed = saved.failedSend;
      if (!failed || failed.settled) continue;
      const starting = composerKey.startsWith('start:');
      if (!starting && composerKey !== `conversation:${conversation.id}`) continue;
      const fingerprint = humanSendSlot(composerKey, failed), pendingKey = scope.pending.get(fingerprint);
      const key = failed.commandKey ?? pendingKey;
      if (!key || !echoed.has(key) || (starting && !matchesHumanStart(scope, composerKey.slice(6), key, conversation))) continue;
      if (pendingKey === key) completePending(scope, fingerprint, key);
      settleHumanComposer(composerKey, { ...saved, failedSend: null, recoveredId: composerKey.startsWith('start:') ? conversation.id : undefined });
    }
  }

  /** A delayed page may add an absent row, but cannot erase or regress a newer live snapshot. */
  function mergeConversations(items: Conversation[]) { for (const conversation of items) replace(conversation); }

  function inboxReadAuthority() {
    return JSON.stringify([scopeInvalidated.value, passiveTabReadScope(false, false)]);
  }

  async function readInbox(currentAuthority: () => boolean, recoverDenied = false) {
    const management = managementDenial.value && !recoverDenied ? undefined : supportApi.conversationManagement?.();
    const [page, dismissals, capability] = await Promise.allSettled([
      supportApi.conversations(), supportApi.conversationDismissals(), management,
    ] as const);
    if (!currentAuthority()) return null;
    inboxRetryAt = Math.max(0, ...[page, dismissals, capability].map(result =>
      result.status === "rejected" ? readRateLimitDeadline(result.reason) : 0));
    if (capability.status === "rejected") {
      deletionAvailable.value = false;
      managementUnavailable.value = true;
      if (isReadAuthorizationDenial(capability.reason)) managementDenial.value = geoPolicyErrorKind(capability.reason) ?? "unknown";
    } else if (capability.value !== undefined) {
      managementDenial.value = null;
      managementUnavailable.value = false;
    }
    if (page.status === "rejected" || dismissals.status === "rejected") {
      const failures = [page, dismissals].flatMap(result => result.status === "rejected" ? [result.reason] : []);
      throw failures.find(isReadAuthorizationDenial) ?? failures[0];
    }
    const retryManagement = capability.status === "rejected" && isTransientReadFailure(capability.reason);
    return { page: page.value, dismissals: dismissals.value, capability: capability.status === "fulfilled" ? capability.value : undefined, retryManagement };
  }

  function applyInbox({ page, dismissals, capability, retryManagement }: NonNullable<Awaited<ReturnType<typeof readInbox>>>) {
    for (const marker of capability?.clearedPeers ?? []) applyUserClear(marker);
    mergeConversations(page.items); mergeDismissals(dismissals);
    deletionAvailable.value = capability?.clearUserHistory === true;
    // Rows kept for open threads may be absent from the authoritative cursor list.
    unreadConversationIds.value = new Set(page.items.map(row => row.id));
    inboxDenial.value = null;
    inboxRetryable.value = retryManagement;
    error.value = null;
    unreadAvailable.value = !humanWritesBlocked;
  }

  async function readClearedUnassignedAdvisor(active: () => boolean): Promise<void> {
    // A cold inbox omits cleared threads, and management markers carry no conversation type.
    const peers = unassignedClearPeers.value;
    if (!peers.some(([, cleared]) => cleared.unassignedAdvisor === undefined)) return;
    if (advisor.value === null) await refreshAdvisor();
    for (const [peerKey, cleared] of peers) {
      if (!active() || advisor.value?.assignmentState !== "UNBOUND" || cleared.unassignedAdvisor === true) return;
      if (cleared.unassignedAdvisor === false) continue;
      try {
        const row = await open(cleared.id, active, undefined, { markRead: false });
        if (!active()) return;
        cleared.unassignedAdvisor = conversationPeerKey(row) === peerKey && isUnassignedAdvisorConversation(row);
      } catch {
        if (!active()) return;
        if (detailFailed.value[cleared.id]) {
          inboxRetryable.value = true;
          inboxRetryAt = Math.max(inboxRetryAt, detailRetryNotBefore(cleared.id));
        }
      }
      if (cleared.unassignedAdvisor) return;
    }
  }

  function rejectInboxRead(cause: unknown) {
    if (isReadAuthorizationDenial(cause)) {
      inboxDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
      unreadConversationIds.value = null;
      dismissedThrough.value = {};
      dismissalAvailable.value = false;
    }
    inboxRetryable.value = !inboxDenial.value && isTransientReadFailure(cause);
    if (!inboxRetryable.value) unreadAvailable.value = false;
    error.value = cause instanceof Error ? cause.message : "SUPPORT_CONVERSATIONS_LOAD_FAILED";
  }

  function refresh(active:()=>boolean=()=>true, fresh = false, recoverDenied = false): Promise<void> {
    if (!readReady() || (inboxDenial.value && !recoverDenied) || Date.now() < inboxRetryAt) return Promise.resolve();
    const readOwner = () => JSON.stringify([accountKeyValue, accountEpoch, scopeInvalidated.value, passiveTabReadScope()]);
    const owner = readOwner();
    const previous = listPending?.owner === owner ? listPending : null;
    if (previous && (!fresh || !previous.dispatched)) {
      previous.active.push(active);
      return previous.promise;
    }
    const readers = [active];
    const current = () => owner === readOwner() && readers.some(isActive => isActive());
    const epoch = accountEpoch;
    const promise = Promise.resolve().then(async () => {
      // An event cannot be reconciled by a GET issued before that event.
      // Queued readers share the next read even if the preceding read failed.
      if (previous) await Promise.allSettled([previous.promise]);
      if (!current() || (inboxDenial.value && !recoverDenied) || Date.now() < inboxRetryAt) return;
      const requestGeneration = ++listRequestGeneration;
      loading.value = true;
      try {
        await preparePendingRun();
        const scope = snapshotScope();
        if (scope.epoch !== epoch || requestGeneration !== listRequestGeneration || !current()) return;
        if (!inboxDenial.value) await reconcilePending();
        if (!snapshotIsCurrent(scope) || requestGeneration !== listRequestGeneration || !current()) return;
        deletionAvailable.value = false;
        dismissalAvailable.value = false;
        pending.dispatched = true;
        const authority = inboxReadAuthority();
        const latest = () => snapshotIsCurrent(scope) && requestGeneration === listRequestGeneration;
        const canApply = () => latest() && current();
        const inbox = await readInbox(() => latest() && authority === inboxReadAuthority(), recoverDenied);
        if (inbox && canApply()) {
          applyInbox(inbox);
          await readClearedUnassignedAdvisor(canApply);
        }
      } catch (cause) {
        if (epoch === accountEpoch && requestGeneration === listRequestGeneration && current()) {
          rejectInboxRead(cause);
        }
        throw cause;
      } finally {
        if (epoch === accountEpoch && requestGeneration === listRequestGeneration) loading.value = false;
      }
    }).finally(() => { if (listPending?.promise === promise) listPending = null; });
    const pending = { owner, active: readers, dispatched: false, promise };
    listPending = pending;
    return promise;
  }

  async function refreshCategories(active: () => boolean = () => true, recoverDenied = false): Promise<CategoryRefreshOutcome> {
    if (!remoteApiEnabled) return "applied";
    if (!readReady() || (categoryDenial.value && !recoverDenied) || Date.now() < categoryRetryNotBefore()) return "stale";
    const account = { epoch: accountEpoch, accountKey: accountKeyValue };
    const requestGeneration = ++categoryRequestGeneration;
    categoryLoading.value = true;
    try {
      const next = await supportApi.conversationCategories();
      if (!accountScopeIsCurrent(account) || requestGeneration !== categoryRequestGeneration || !active()) return "stale";
      categoryAvailability.value = next;
      categoryAvailabilityStatus.value = "ready";
      categoryHasSnapshot.value = true;
      categoryRetryable.value = false;
      categoryDenial.value = null;
      return "applied";
    } catch (cause) {
      if (!accountScopeIsCurrent(account) || requestGeneration !== categoryRequestGeneration || !active()) return "stale";
      categoryAvailabilityStatus.value = "failed";
      if (isReadAuthorizationDenial(cause)) {
        categoryDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
        categoryAvailability.value = { advisor: false, support: false, ai: false };
        categoryHasSnapshot.value = false;
      }
      categoryRetryable.value = !categoryDenial.value && isTransientReadFailure(cause);
      return "failed";
    } finally {
      if (accountScopeIsCurrent(account) && requestGeneration === categoryRequestGeneration) categoryLoading.value = false;
    }
  }

  function categoryEnabled(type: ConversationType): boolean {
    return !categoryLoading.value && categoryAvailabilityStatus.value === "ready" && categoryAvailability.value[type === "support" ? "advisor" : type] === true;
  }

  /** Older pages prepend immutable messages; their write state describes the current assignment. */
  function prependHistory(current: Conversation, older: Conversation): Conversation {
    const messages = [...older.messages, ...current.messages]
      .sort((left, right) => left.ts - right.ts || Number(left.id) - Number(right.id))
      .filter((message, index, all) => index === 0 || all[index - 1].id !== message.id);
    const clearedThrough = Math.max(current.userClearedThroughMessageId ?? -1, older.userClearedThroughMessageId ?? -1);
    return { ...current, writeState: older.writeState ?? current.writeState, messages, historyTruncated: older.historyTruncated,
      historyNextCursor: older.historyNextCursor ?? null,
      ...(clearedThrough >= 0 ? { userClearedThroughMessageId: clearedThrough } : {}) };
  }

  function byType(type: ConversationType): Conversation[] {
    if (inboxDenial.value) return [];
    return conversations.value.filter((row) => row.type === type && visibleInInbox(row)).sort((a, b) => b.lastTs - a.lastTs);
  }
  function unreadByType(type: ConversationType): number {
    return inboxUnreadConversations.value.reduce((sum, row) => row.type === type ? sum + row.unread : sum, 0);
  }
  function categoryReadable(type: ConversationType): boolean {
    return categoryEnabled(type) || (type !== "ai" && conversations.value.some(row => row.type === type));
  }
  function get(id: string): Conversation | undefined { return conversations.value.find((row) => row.id === id); }

  async function markConversationRead(id: string, active: () => boolean = () => true): Promise<void> {
    const account = { accountKey: accountKeyValue, epoch: accountEpoch };
    const current = () => active() && accountScopeIsCurrent(account);
    if (!current() || !unreadAvailable.value) throw new Error("SUPPORT_CONVERSATION_READ_UNAVAILABLE");
    const row = get(id);
    if (!row || row.type === "ai" || !visibleInInbox(row)) throw new Error("SUPPORT_CONVERSATION_READ_UNAVAILABLE");
    if (row.unread === 0) return;
    if (!remoteApiEnabled) {
      replace({ ...row, unread: 0 });
      return;
    }
    const detail = await open(id, current, undefined, { markRead: () => unreadAvailable.value });
    if (!current() || detail.unread > 0) throw new Error("SUPPORT_CONVERSATION_READ_FAILED");
  }

  async function markInboxRead(threadId?: string, active: () => boolean = () => true): Promise<InboxReadResult> {
    const account = { accountKey: accountKeyValue, epoch: accountEpoch };
    const current = () => active() && accountScopeIsCurrent(account);
    const skipped: InboxReadResult = { status: "skipped", succeededCount: 0, failedConversationIds: [] };
    if (!current() || !unreadAvailable.value) return skipped;
    const members = threadId === undefined ? undefined : getThread(threadId)?.conversationIds ?? [];
    const ids = inboxUnreadConversations.value.filter(row => members === undefined || members.includes(row.id)).map(row => row.id);
    if (!ids.length) return skipped;
    const results = await Promise.allSettled(ids.map(id => markConversationRead(id, current)));
    if (!current()) return skipped;
    const failedConversationIds = ids.filter((_, index) => results[index].status === "rejected");
    return { status: failedConversationIds.length ? "failed" : "success", succeededCount: ids.length - failedConversationIds.length, failedConversationIds };
  }

  function rejectDetailRead(id: string, cause: unknown) {
    if (isReadAuthorizationDenial(cause)) {
      detailDenials.value[id] = geoPolicyErrorKind(cause) ?? "unknown";
      conversations.value = conversations.value.filter(row => row.id !== id);
      delete typingIds.value[id];
      delete onlineIds.value[id];
    }
    detailFailed.value[id] = !detailDenials.value[id] && isTransientReadFailure(cause);
    const cutoff = readRateLimitDeadline(cause);
    if (cutoff) detailRetryAt.set(id, cutoff);
  }

  async function recheckDeniedInboxDetails(active: () => boolean): Promise<boolean> {
    const members = unreadConversationIds.value;
    if (!active() || !foregroundReadAllowed() || !readReady() || inboxDenial.value || !members) return true;
    const account = { accountKey: accountKeyValue, epoch: accountEpoch };
    const authority = inboxReadAuthority();
    const current = () => accountScopeIsCurrent(account) && authority === inboxReadAuthority()
      && foregroundReadAllowed() && !inboxDenial.value;
    const deniedIds = [...members].filter(id => detailDenials.value[id]);
    await Promise.allSettled(deniedIds.map(id => {
      const pending = deniedInboxReads.get(id);
      if (pending) return pending;
      const stillListed = () => current() && unreadConversationIds.value?.has(id) === true;
      const read = open(id, stillListed, undefined, { recoverDenied: true, markRead: false }).finally(() => {
        if (deniedInboxReads.get(id) === read) deniedInboxReads.delete(id);
      });
      deniedInboxReads.set(id, read);
      return read;
    }));
    return !active() || !current() || deniedIds.every(id => !unreadConversationIds.value?.has(id) || !detailDenials.value[id]);
  }

  async function open(id: string, active: () => boolean = () => true, onDetailApplied?: () => void,
    { markRead = true, recoverDenied = false }: { markRead?: boolean | (() => boolean); recoverDenied?: boolean } = {}): Promise<Conversation> {
    if (!readReady() || (detailDenials.value[id] && !recoverDenied) || Date.now() < detailRetryNotBefore(id)) {
      throw new Error("SUPPORT_DETAIL_READ_DEFERRED");
    }
    const epoch = accountEpoch;
    const accountKey = accountKeyValue;
    const requestGeneration = (openGeneration.get(id) ?? 0) + 1;
    openGeneration.set(id, requestGeneration);
    await preparePendingRun();
    if (epoch !== accountEpoch || accountKey !== accountKeyValue || openGeneration.get(id) !== requestGeneration || !active()) {
      throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    }
    const runId = pendingRunId;
    const current=()=>epoch===accountEpoch&&accountKey===accountKeyValue&&runId===pendingRunId&&openGeneration.get(id)===requestGeneration&&active();
    let conversation;
    try {
      conversation = await supportApi.conversation(id);
      if (!current()) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
      conversation = await catchUpConversation(conversation, get(id), (no, before) => supportApi.conversation(no, before), current);
    } catch (cause) {
      if (current()) rejectDetailRead(id, cause);
      throw cause;
    }
    if(!current())throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    delete detailDenials.value[id];
    delete detailFailed.value[id];
    detailRetryAt.delete(id);
    const lastAgent = [...conversation.messages].reverse().find(message => message.sender === "agent");
    if (conversation.unread > 0 && lastAgent && foregroundReadAllowed()
      && (typeof markRead === "function" ? markRead() : markRead)) {
      try {
        const acknowledged=await supportApi.markConversationRead(conversation, Number(lastAgent.id));
        if(!current())return conversation;
        conversation = mergeConversationMessages(conversation,acknowledged);
      } catch (cause) {
        if(!current())return conversation;
        if (mustReadBack(cause)) {
          try { conversation = mergeConversationMessages(conversation,await supportApi.conversation(id)); } catch (readCause) {
            if (current()) rejectDetailRead(id, readCause);
          }
        }
        if(!current())return conversation;
        error.value = cause instanceof Error ? cause.message : "SUPPORT_CONVERSATION_READ_FAILED";
      }
    }
    if (current()) {
      replace(conversation, true);
      onDetailApplied?.();
    }
    return conversation;
  }

  async function loadEarlier(id: string, active: () => boolean = () => true): Promise<Conversation | undefined> {
    const current = get(id);
    const beforeMessageId = current?.historyNextCursor;
    if (!current || !beforeMessageId) return current;
    const epoch = accountEpoch;
    const accountKey = accountKeyValue;
    const runId = pendingRunId;
    const requestGeneration = (openGeneration.get(id) ?? 0) + 1;
    openGeneration.set(id, requestGeneration);
    const isCurrent = () => epoch === accountEpoch && accountKey === accountKeyValue && runId === pendingRunId
        && openGeneration.get(id) === requestGeneration && active();
    const path = `/api/app/support/conversations/${encodeURIComponent(id)}?beforeMessageId=${beforeMessageId}`;
    if (Date.now() < (apiClient.readCooldownUntil?.(path) ?? 0)) throw new Error("SUPPORT_HISTORY_COOLING_DOWN");
    let older;
    try { older = await supportApi.conversation(id, beforeMessageId); }
    catch (cause) {
      if (isCurrent() && isReadAuthorizationDenial(cause)) rejectDetailRead(id, cause);
      throw cause;
    }
    if (!isCurrent()) return get(id);
    const latest = get(id);
    if (!latest) return older;
    const merged = prependHistory(latest, older);
    replace(merged);
    return get(id);
  }

  async function reconcile(id: string, account: AccountScope): Promise<void> {
    if (!accountScopeIsCurrent(account) || detailDenials.value[id] || Date.now() < detailRetryNotBefore(id)) return;
    try {
      await open(id, () => accountScopeIsCurrent(account), undefined, { markRead: () => watchedId === id });
    } catch {
      // The original failure remains authoritative; reconciliation is best effort.
    }
  }

  async function reconcileAll(account: AccountScope): Promise<void> {
    if (!accountScopeIsCurrent(account) || inboxDenial.value || Date.now() < inboxRetryAt) return;
    const visibility = scopeInvalidated.value;
    const readScope = passiveTabReadScope();
    const current = () => accountScopeIsCurrent(account) && visibility === scopeInvalidated.value
      && readScope === passiveTabReadScope();
    let requestGeneration: number | undefined;
    try {
      await preparePendingRun();
      if (!current()) return;
      const scope = snapshotScope();
      requestGeneration = ++listRequestGeneration;
      loading.value = true;
      deletionAvailable.value = false;
      dismissalAvailable.value = false;
      const authority = inboxReadAuthority();
      const latest = () => snapshotIsCurrent(scope) && requestGeneration === listRequestGeneration;
      const canApply = () => latest() && current();
      const inbox = await readInbox(() => latest() && authority === inboxReadAuthority());
      if (inbox && canApply()) applyInbox(inbox);
    } catch (cause) {
      if (current() && requestGeneration === listRequestGeneration) {
        rejectInboxRead(cause);
      }
      // The original command failure remains authoritative for its caller.
    } finally {
      if (accountScopeIsCurrent(account) && requestGeneration === listRequestGeneration) loading.value = false;
    }
  }

  function applyPendingConversation(scope: CommandScope, fingerprint: string, key: string, conversation: Conversation): void {
    replace(conversation);
    if (scope.pending.get(fingerprint) === key) completePending(scope, fingerprint, key);
    for (const [composerKey, saved] of Object.entries(humanComposers.value)) {
      const failed = saved.failedSend;
      if (!failed || failed.settled || humanSendSlot(composerKey, failed) !== fingerprint
          || (failed.commandKey && failed.commandKey !== key)) continue;
      settleHumanComposer(composerKey, { ...saved, failedSend: null, recoveredId: composerKey.startsWith("start:") ? conversation.id : undefined });
    }
  }

  async function reconcilePending(): Promise<void> {
    const scope: CommandScope = { accountKey: accountKeyValue, epoch: accountEpoch, runId: pendingRunId, pending: pendingKeys, inFlight };
    if (!scope.accountKey.startsWith("user:") || humanWritesBlocked) return;
    type Retained = ReturnType<typeof retainedHumanSends>[number];
    const candidates = new Map<string, { fingerprint: string; retained?: Retained }>();
    for (const [fingerprint, key] of scope.pending) candidates.set(key, { fingerprint });
    try {
      for (const row of retainedHumanSends(scope.accountKey)) {
        if (!row.failed.commandKey || row.failed.settled || row.failed.expiresAt! <= Date.now()) continue;
        candidates.set(row.failed.commandKey, { fingerprint: humanSendSlot(row.composerKey, row.failed), retained: row });
      }
    } catch { /* A readable index can still reconcile. */ }
    for (const [key, { fingerprint, retained }] of candidates) {
      if (!scopeIsCurrent(scope) || humanWritesBlocked) return;
      if (retained?.composerKey.startsWith("start:") && categoryDenial.value) continue;
      if (retained?.composerKey.startsWith("conversation:") && detailDenials.value[retained.composerKey.slice(13)]) continue;
      const stillPending = () => {
        if (!retained) return scope.pending.get(fingerprint) === key;
        const current = readRetainedHumanSend(retained.storageKey);
        return current?.composerKey === retained.composerKey && !current.failed.settled && current.failed.commandKey === key
          && current.failed.expiresAt === retained.failed.expiresAt && current.failed.expiresAt! > Date.now();
      };
      try {
        if (scope.inFlight.has(fingerprint) || !stillPending()) continue;
        const result = await readCommandResult(scope, key);
        if (!scopeIsCurrent(scope) || humanWritesBlocked) return;
        if (scope.inFlight.has(fingerprint) || !stillPending() || !result) continue;
        if (result.kind === 'conversation-user-clear' && !retained) {
          applyUserClear(result.clearance); completePending(scope, fingerprint, key); continue;
        }
        if (result.kind === "conversation") {
          const composerKey = retained?.composerKey;
          if (composerKey?.startsWith("conversation:") && result.conversation.id !== composerKey.slice(13)) continue;
          if (composerKey?.startsWith("start:") && !matchesHumanStart(scope, composerKey.slice(6), key, result.conversation)) continue;
          applyPendingConversation(scope, fingerprint, key, result.conversation);
          if (retained) retireHumanSend(scope.accountKey, retained.composerKey, retained.failed);
        }
        if (result.kind === 'reply-rejected' && matchesReplyRejection(result, result.conversationNo, key)) {
          const replyKey = `conversation:${result.conversationNo}`;
          const reused = matchesReusedStart(scope, key, result.conversationNo);
          const composerKey = retained?.composerKey ?? (reused
            ? Object.keys(humanComposers.value).find(candidate => {
              const failed = humanComposers.value[candidate]?.failedSend;
              return candidate.startsWith("start:") && failed && humanSendSlot(candidate, failed) === fingerprint;
            })
            : replyKey);
          if (composerKey && (composerKey === replyKey || (reused && composerKey.startsWith("start:"))))
            applyPendingReplyRejection(scope, fingerprint, composerKey, key, retained?.saved);
        }
      } catch (cause) {
        // A recorded refusal is terminal; other read failures leave the original command unknown.
        if (isConversationUserClearRejected(cause) && scopeIsCurrent(scope) && !retained
            && !scope.inFlight.has(fingerprint) && scope.pending.get(fingerprint) === key) completePending(scope, fingerprint, key);
      }
    }
  }

  async function hasPendingHumanCreate(type: Exclude<ConversationType, "ai">, openingText: string, attachmentId?: string): Promise<boolean> {
    const account = { epoch: accountEpoch, accountKey: accountKeyValue };
    const scope = await commandScope();
    if (!accountScopeIsCurrent(account)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    return scope.pending.has(opaqueSupportIntentSlot(`conversation-create:${type}:${attachmentId ?? "text"}:${openingText.trim()}`));
  }
  async function startConversation(type: Exclude<ConversationType, "ai">, openingText: string, attachmentId?: string, onDispatch?: (key: string) => void, expectedKey?: string): Promise<string> {
    if (categoryDenial.value) throw new Error("SUPPORT_CATEGORY_UNAVAILABLE");
    const account = { epoch: accountEpoch, accountKey: accountKeyValue };
    const intent = `conversation-create:${type}:${attachmentId ?? "text"}:${openingText.trim()}`;
    const originalScope = remoteApiEnabled ? await commandScope() : undefined;
    if (!accountScopeIsCurrent(account)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    const originalKey = originalScope?.pending.get(opaqueSupportIntentSlot(intent));
    if (expectedKey && expectedKey !== originalKey) throw new Error("SUPPORT_PENDING_RECOVERY_SCOPE_CHANGED");
    const createPolicy = { gate: () => !remoteApiEnabled || categoryEnabled(type),
      recovery: originalScope && originalKey ? { scope: originalScope, key: originalKey } : undefined };
    if (!createPolicy.recovery && !createPolicy.gate()) throw new Error("SUPPORT_CATEGORY_UNAVAILABLE");
    let conversation: Conversation;
    try {
      conversation = await command(intent,
        key => {
          if (categoryDenial.value) throw new Error("SUPPORT_CATEGORY_UNAVAILABLE");
          return originalScope ? dispatchStart(type, openingText, key, attachmentId, originalScope, !!originalKey)
            : supportApi.startConversation(type, openingText, key, attachmentId);
        }, async (key, scope) => {
          const result = await readCommandResult(scope, key);
          if (result?.kind === "reply-rejected" && matchesReplyRejection(result, result.conversationNo, key)
              && matchesReusedStart(scope, key, result.conversationNo))
            throw new SupportReplyRejected(result.businessCode, result.businessReason);
          return result?.kind === "conversation" && (!originalScope || matchesHumanStart(originalScope, type, key, result.conversation))
            ? result.conversation : null;
        }, account, createPolicy, onDispatch);
    } catch (cause) {
      if (accountScopeIsCurrent(account) && mustReadBack(cause)) void reconcileAll(account);
      throw cause;
    }
    if (accountScopeIsCurrent(account)) replace(conversation);
    return conversation.id;
  }

  async function startSupportSession(openingText: string): Promise<string> {
    return startConversation("support", openingText);
  }

  async function sendUser(id: string, text: string, attachmentId?: string, onDispatch?: (key: string) => void, originalKey?: string): Promise<boolean> {
    if (detailDenials.value[id] || (detailFailed.value[id] && !get(id))) throw new Error("SUPPORT_DETAIL_UNAVAILABLE");
    const account = { epoch: accountEpoch, accountKey: accountKeyValue };
    const current = get(id) ?? await open(id);
    if (!accountScopeIsCurrent(account)) throw new Error("SUPPORT_ACCOUNT_SCOPE_CHANGED");
    const epoch = accountEpoch;
    let conversation: Conversation;
    try {
      conversation = await command(`conversation-reply:${id}:${attachmentId ?? "text"}:${text.trim()}`,
        key => {
          if (detailDenials.value[id]) throw new Error("SUPPORT_DETAIL_UNAVAILABLE");
          return supportApi.replyConversation(current, text, key, attachmentId);
        }, async (key, scope) => {
          const result = await readCommandResult(scope, key);
          if (matchesReplyRejection(result, id, key)) throw new SupportReplyRejected(result.businessCode, result.businessReason);
          return result?.kind === "conversation" ? result.conversation : null;
        }, account, { replyKey: originalKey }, onDispatch);
    } catch (cause) {
      if (accountScopeIsCurrent(account) && isConversationPeerChanged(cause)) {
        peerChangedReadbacks.value[id] = reconcile(id, account);
        void refreshAdvisor();
      }
      if (accountScopeIsCurrent(account) && mustReadBack(cause)) void reconcile(id, account);
      throw cause;
    }
    if (epoch === accountEpoch) replace(conversation);
    return true;
  }

  function reset() {
    stopRealtime();resetRealtimeBackoff();watchedId=null;
    advisorRequestGeneration += 1;
    unreadAvailable.value = !remoteApiEnabled;
    unreadConversationIds.value = null;
    managementUnavailable.value = false;
    inboxDenial.value = null;
    managementDenial.value = null;
    inboxRetryable.value = false;
    inboxRetryAt = 0;
    advisorRetryable.value = false;
    categoryDenial.value = null;
    categoryHasSnapshot.value = !remoteApiEnabled;
    categoryRetryable.value = false;
    detailDenials.value = {};
    detailFailed.value = {};
    detailRetryAt.clear();
    deniedInboxReads.clear();
    accountEpoch += 1; conversations.value = []; error.value = null; loading.value = false; typingIds.value = {};
    advisor.value = null; advisorLoading.value = false; advisorError.value = false;
    peerChangedReadbacks.value = {};
    humanComposers.value = {};
    clearedComposerThrough.value = {};
    dismissedThrough.value = {}; dismissingIds.value = {};
    clearedThrough.clear(); clearedConversationByPeer.clear(); deletionAvailable.value = false; deletingIds.value = {};
    dismissalAvailable.value = false;
    openGeneration.clear(); listRequestGeneration += 1; categoryRequestGeneration += 1;
    inFlight = new Map(); readbacks = new Map(); mutating.value = false;
    pendingKeys = new Map();
    categoryAvailability.value = remoteApiEnabled
      ? { advisor: false, support: false, ai: false }
      : { advisor: true, support: true, ai: true };
    categoryAvailabilityStatus.value = remoteApiEnabled ? "loading" : "ready";
    categoryLoading.value = remoteApiEnabled;
  }

  function bindAccount(accountKey: string) {
    if (accountKeyValue !== accountKey && accountKeyValue.startsWith("user:")) forgetHumanDrafts(accountKeyValue);
    reset();
    accountKeyValue = accountKey;
    humanWritesBlocked = false;
    pendingRunId = remoteApiEnabled ? "unverified" : "mock";
    if (remoteApiEnabled) restoreHumanComposers(accountKey);
    const account = { accountKey, epoch: accountEpoch };
    if (remoteApiEnabled) void preparePendingRun().then(() => {
      if (accountScopeIsCurrent(account)) return reconcilePending();
    }).catch(() => undefined);
  }

  return { conversations, humanThreads, getThread, openThread, loadEarlierThread, deleteConversation, deletionAvailable, deletingIds, dismissConversation, dismissingIds, dismissalAvailable, typingIds, onlineIds,realtimeReady,realtimeFallback,scopeInvalidated,peerChangedReadbacks,advisor,advisorLoading,advisorError,advisorRetryable,advisorRetryNotBefore,readReady,humanComposers,clearedComposerThrough,composer,saveComposer,settleHumanComposer,resumeRetainedSend,recordHumanDispatch,clearComposer,continueRejectedReply,suspendForReauthentication,discardHumanOutbox,pendingHumanSendKey,hasIndexedHumanSend,checkHumanReply,hasPendingHumanCreate,refreshAdvisor,startRealtime,stopRealtime,resetRealtimeBackoff,watchRealtime,setTyping, categoryAvailability, categoryAvailabilityStatus, categoryLoading, categoryHasSnapshot, categoryDenial, categoryRetryable, categoryRetryNotBefore, totalUnread, unreadAvailable, inboxUnreadByConversation, clearedAdvisorConversation, clearedAdvisorLookupPending, inboxRead, inboxDenial, inboxRetryable, inboxRetryNotBefore, unreadByType, markConversationRead, markInboxRead, managementUnavailable, managementDenial, detailDenials, detailFailed, detailRetryNotBefore, loading, mutating, error, refresh, recheckDeniedInboxDetails, refreshCategories, categoryEnabled, categoryReadable, byType, get, open, loadEarlier, startConversation, startSupportSession, sendUser, reset, bindAccount };
});
