import type { ApiClient } from "./api-client";
import { ApiError } from "./errors";
import { MESSAGE_ACK_TIMEOUT_MS } from '@/lib/conversation-delivery-policy';
import { normalizeMessageText } from '@/lib/message-length-policy';
import { parseServerTimestamp } from "./server-time";
import { createConversationManagement, parseConversationUserClear, type ConversationUserClear, type ConversationManagement } from './conversation-management';
import type { Conversation, ConversationCategoryAvailability, ConvMessage, SupportFaq } from "@/domain/support";

interface Page<T> { items: T[]; total: number }
interface CursorPage<T> extends Page<T> { nextCursor: number | null }
export interface SupportFaqPage extends Page<SupportFaq> { pageNum: number; pageSize: number }
export interface ConversationDismissal { conversationNo: string; throughMessageId: number }
export interface PendingStrongReminder {
  messageId: number;
  conversationNo: string;
  content: string;
  createdAt: string;
  senderId: number;
  senderName: string | null;
  authorConfidence: "VERIFIED";
  senderAvatar: NonNullable<ConvMessage["senderAvatar"]> | null;
}
export const STRONG_REMINDER_PATH = "/api/app/support/strong-reminder";
export interface SupportAttachmentPolicy { available: boolean; allowedMimeTypes: string[]; maxBytes: number | null; maxPixels: number | null; ttlSeconds: number | null; unavailableReason?: string | null }
export interface SupportAttachment { id: string; mime: string; bytes: number; width: number; height: number; state: "READY" | "ATTACHED" | "REJECTED" | "EXPIRED"; expiresAt?: string | null }
export function isSupportAttachmentNotReady(cause: unknown): boolean {
  return cause instanceof ApiError && cause.message === "ATTACHMENT_NOT_READY" && (cause.status === 409 || cause.code === 409);
}
export interface CurrentAdvisor {
  assignmentId: number | null;
  currentAdvisorId: number | null;
  currentAdvisorName: string | null;
  currentAdvisorAvatar?: ConvMessage["senderAvatar"];
  assignmentState: "UNBOUND" | "ASSIGNED" | "ADVISOR_DISABLED";
  availability: "UNBOUND" | "DISABLED" | "BUSY" | "UNKNOWN";
}
export type SupportCommandResult =
  | { kind: "conversation-user-clear"; clearance: ConversationUserClear }
  | { kind: "reply-rejected"; conversationNo: string; idempotencyKey: string; clientMessageId: string; businessCode: number; businessReason: string }
  | { kind: "conversation"; conversation: Conversation };
export interface SupportApi {
  conversationManagement(): Promise<ConversationManagement>;
  deleteConversation(id: string, peerKey: string, members: Conversation[], key: string): Promise<ConversationUserClear>;
  authorityRevision(): Promise<string>;
  advisor(): Promise<CurrentAdvisor>;
  strongReminder(signal?: AbortSignal): Promise<PendingStrongReminder | null>;
  reportStrongReminderOpened(messageId: number, signal?: AbortSignal): Promise<PendingStrongReminder | null>;
  conversations(): Promise<Page<Conversation>>;
  /** null means the backend has not installed this optional inbox capability yet. */
  conversationDismissals(): Promise<ConversationDismissal[] | null>;
  dismissConversation(id: string, throughMessageId: number): Promise<ConversationDismissal>;
  conversationCategories(): Promise<ConversationCategoryAvailability>;
  conversation(id: string, beforeMessageId?: number): Promise<Conversation>;
  markConversationRead(conversation: Conversation, lastSeenMessageId: number): Promise<Conversation>;
  startConversation(type: Exclude<Conversation["type"], "ai">, openingText: string, key: string, attachmentId?: string): Promise<Conversation>;
  replyConversation(conversation: Conversation, body: string, key: string, attachmentId?: string): Promise<Conversation>;
  attachmentPolicy(): Promise<SupportAttachmentPolicy>;
  uploadAttachment(filePath: string, clientUploadId: string, key: string): Promise<SupportAttachment>;
  attachmentContent(id: string, signal?: AbortSignal): Promise<string>;
  authorAvatarContent(authorId: number, signal?: AbortSignal): Promise<string>;
  cancelAttachment(id: string, key: string): Promise<void>;
  commandResult(key: string): Promise<SupportCommandResult | null>;
  faqPage(language: string, category?: string, surface?: "Help Center", pageNum?: number, pageSize?: number): Promise<SupportFaqPage>;
  faqs(language: string, category?: string, surface?: "Help Center"): Promise<SupportFaq[]>;
}

function invalid(message: string): never { throw new ApiError({ kind: "protocol", message }); }
function parseDismissal(value: unknown): ConversationDismissal {
  const v = row(value); const conversationNo = text(v?.conversationNo); const throughMessageId = integer(v?.throughMessageId, 1);
  if (!conversationNo || throughMessageId === null) invalid("SUPPORT_DISMISSAL_RESPONSE_INVALID");
  return { conversationNo, throughMessageId };
}
function row(value: unknown): Record<string, unknown> | null { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null; }
function text(value: unknown, empty = false): string | null { if (typeof value !== "string") return null; const v = value.trim(); return v || empty ? v : null; }
function integer(value: unknown, min = 0): number | null { const v = typeof value === "number" ? value : Number(value); return Number.isSafeInteger(v) && v >= min ? v : null; }
function parseSenderAvatar(value: unknown, error: string): NonNullable<ConvMessage["senderAvatar"]> {
  const avatar = row(value);
  const assetId = text(avatar?.assetId);
  const version = typeof avatar?.version === "number" ? integer(avatar.version) : null;
  if (!assetId || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(assetId) || version === null) invalid(error);
  return { assetId, version };
}

function parseStrongReminder(value: unknown): PendingStrongReminder | null {
  const pending = row(value)?.pending;
  if (pending === null) return null;
  const v = row(pending);
  const messageId = typeof v?.messageId === "number" ? integer(v.messageId, 1) : null;
  const senderId = typeof v?.senderId === "number" ? integer(v.senderId, 1) : null;
  const conversationNo = text(v?.conversationNo);
  const error = "SUPPORT_STRONG_REMINDER_RESPONSE_INVALID";
  if (!v || messageId === null || senderId === null || !conversationNo
    || typeof v.content !== "string" || !text(v.content)
    || typeof v.createdAt !== "string" || parseServerTimestamp(v.createdAt) === null
    || (v.senderName !== null && (typeof v.senderName !== "string" || !text(v.senderName)))
    || v.authorConfidence !== "VERIFIED") invalid(error);
  return {
    messageId, senderId, conversationNo, content: v.content, createdAt: v.createdAt,
    senderName: v.senderName, authorConfidence: v.authorConfidence,
    senderAvatar: v.senderAvatar === null ? null : parseSenderAvatar(v.senderAvatar, error),
  };
}
function time(value: unknown): number | null { const v = typeof value === "number" ? value : parseServerTimestamp(value); return v !== null && Number.isFinite(v) && v > 0 ? v : null; }
function enumValue<T extends string>(value: unknown, allowed: readonly T[]): T | null { const v = text(value)?.toLowerCase() as T; return allowed.includes(v) ? v : null; }
function requiredKey(key: string): string { const v = key.trim(); return v.length >= 8 && v.length <= 128 ? v : invalid("SUPPORT_IDEMPOTENCY_KEY_INVALID"); }
function pathId(id: string): string { const v = id.trim(); return v ? encodeURIComponent(v) : invalid("SUPPORT_RESOURCE_ID_INVALID"); }
function cursor(value: unknown): number | null { return value === null || value === undefined ? null : integer(value, 1); }
function pathCursor(beforeMessageId?: number): string {
  if (beforeMessageId === undefined) return "";
  return Number.isSafeInteger(beforeMessageId) && beforeMessageId > 0
    ? `?beforeMessageId=${beforeMessageId}` : invalid("SUPPORT_HISTORY_CURSOR_INVALID");
}


function parseConversationHeader(value: unknown): Conversation {
  const v = row(value); const id = text(v?.conversationNo); const type = enumValue(v?.conversationType, ["advisor", "support"] as const);
  const status = enumValue(v?.status, ["open", "transferred", "resolved", "closed"] as const); const version = integer(v?.version);
  const lastTs = time(v?.lastMessageAt) ?? time(v?.updatedAt);
  const unread = typeof v?.unreadCount === "number" ? integer(v.unreadCount) : null;
  const agentName = text(v?.ownerAgentName ?? "", true);
  const lastMessage = text(v?.lastMessage ?? "", true);
  const lastPublicMessageId = v?.lastPublicMessageId == null ? 0 : integer(v.lastPublicMessageId);
  const lastMessageKind = v?.lastMessageKind === "IDLE_TIMEOUT_CLOSE" ? "IDLE_TIMEOUT_CLOSE" : null;
  if (!v || !id || !type || !status || version === null || lastTs === null || unread === null || agentName === null || lastMessage === null) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  if (lastPublicMessageId === null) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  const ownerAgentId = v.ownerAgentId == null ? null : text(v.ownerAgentId);
  if (v.ownerAgentId != null && ownerAgentId === null) invalid("SUPPORT_CONVERSATION_IDENTITY_INVALID");
  const userClearedThroughMessageId = v.userClearedThroughMessageId == null ? undefined : integer(v.userClearedThroughMessageId);
  if (userClearedThroughMessageId === null) invalid("SUPPORT_USER_CLEAR_RESPONSE_INVALID");
  return { id, type, status, version, ownerAgentId, userClearedThroughMessageId, agentName: agentName || "Unassigned", roleKey: type === "advisor" ? "roleAdvisor" : "roleSupport", avatarTint: type === "advisor" ? "var(--v5-brand)" : "var(--v5-tech-cyan)", messages: [], unread, lastTs, lastMessage, lastPublicMessageId, lastMessageKind, sessionStatus: status === "open" || status === "resolved" ? "active" : "closed", historyTruncated: false, historyNextCursor: null };
}
function parseConversationMessage(value: unknown): ConvMessage {
  const v = row(value); const id = integer(v?.id, 1); const ts = time(v?.createdAt);
  const raw = text(v?.senderType)?.toLowerCase(); const sender = raw === "user" ? "user" : raw === "agent" ? "agent" : raw === "system" ? "system" : null;
  const receipt = v?.receiptStatus == null ? null : text(v.receiptStatus)?.toLowerCase(); const status = receipt === "read" ? "read" : receipt === "sent" ? "sent" : undefined;
  const kind = v?.kind == null ? "TEXT" : text(v.kind)?.toUpperCase();
  const body = kind !== "TEXT" && v?.content == null ? "" : text(v?.content, true);
  const attachmentId = kind === "IMAGE" ? text(v?.attachmentId) : null;
  if (!v || id === null || ts === null || body === null || !sender || !["TEXT", "IMAGE", "SKU", "LINK", "AGENT_SWITCH"].includes(kind ?? "") || (kind === "AGENT_SWITCH" && sender !== "system") || (kind === "TEXT" && !body) || (kind === "IMAGE" && !attachmentId) || (receipt !== null && receipt !== "sent" && receipt !== "read") || (sender === "system" && receipt !== null)) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  const message: ConvMessage = { id: String(id), sender, text: body, ts, kind: kind as ConvMessage["kind"], attachmentId: attachmentId ?? undefined, authorName: text(v.senderName) ?? undefined, status: sender === "system" ? undefined : status };
  if (v.strongReminder !== undefined) {
    if (typeof v.strongReminder !== "boolean") invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
    message.strongReminder = v.strongReminder;
  }
  if (sender === 'user' && typeof v.clientMessageId === 'string' && v.clientMessageId.length > 0 && v.clientMessageId.length <= 256)
    message.clientMessageId = v.clientMessageId;
  if (kind === "SKU" || kind === "LINK") {
    if (sender !== "agent" || typeof v.targetAvailability !== "string" || !["AVAILABLE", "UNAVAILABLE", "UNKNOWN"].includes(v.targetAvailability)) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
    message.targetAvailability = v.targetAvailability as ConvMessage["targetAvailability"];
    if (kind === "SKU") {
      const skuId = text(v.skuId), skuName = text(v.skuName);
      if (!skuId || !/^[A-Za-z0-9_-]{1,64}$/.test(skuId) || !skuName) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
      message.skuId = skuId; message.skuName = skuName;
    } else {
      const target = row(v.linkTarget), params = row(target?.params);
      if (!target || typeof target.type !== "string" || !["HOME", "WALLET", "SUPPORT"].includes(target.type) || !params || Object.keys(params).length || Object.keys(target).some(key => key !== "type" && key !== "params")) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
      message.linkTarget = { type: target.type as NonNullable<ConvMessage["linkTarget"]>["type"], params: {} };
    }
  }
  const confidence = v.authorConfidence == null ? "UNKNOWN" : v.authorConfidence;
  const senderId = typeof v.senderId === "number" ? integer(v.senderId, 1) : null;
  if (typeof confidence !== "string" || !["VERIFIED", "UNKNOWN"].includes(confidence) || (v.senderId != null && senderId === null)) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  message.authorConfidence = confidence as ConvMessage["authorConfidence"];
  message.senderId = senderId ?? undefined;
  if (v.senderAvatar != null) {
    if (sender !== "agent" || confidence !== "VERIFIED" || !senderId) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
    message.senderAvatar = parseSenderAvatar(v.senderAvatar, "SUPPORT_CONVERSATION_RESPONSE_INVALID");
  }
  return message;
}
function parseConversationDetail(value: unknown): Conversation {
  const v = row(value); const nextCursor = cursor(v?.nextCursor); if (!v || !Array.isArray(v.messages) || typeof v.historyTruncated !== "boolean" || (v.nextCursor !== null && v.nextCursor !== undefined && nextCursor === null)) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  let writeState: Conversation["writeState"];
  if (v.writeState !== undefined) {
    const state = row(v.writeState);
    const writableConversationNo = text(state?.writableConversationNo);
    if (!state || typeof state.canReply !== "boolean" || (state.writableConversationNo !== null && writableConversationNo === null)) {
      invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
    }
    writeState = { canReply: state.canReply, writableConversationNo };
  }
  return { ...parseConversationHeader(v.conversation), writeState, messages: v.messages.map(parseConversationMessage), historyTruncated: v.historyTruncated, historyNextCursor: nextCursor };
}
function parseConversationPage(value: unknown): CursorPage<Conversation> {
  const v = row(value); const total = integer(v?.total); const pageSize = integer(v?.pageSize, 1);
  if (!v || !Array.isArray(v.records) || total === null || pageSize === null || pageSize > 100 || v.records.length > pageSize) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  const databaseIds = v.records.map(item => integer(row(item)?.id, 1));
  if (databaseIds.some(id => id === null) || new Set(databaseIds).size !== databaseIds.length) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  const items = v.records.map(parseConversationHeader); if (new Set(items.map(i => i.id)).size !== items.length) invalid("SUPPORT_CONVERSATION_RESPONSE_INVALID");
  return { items, total, nextCursor: items.length === pageSize ? databaseIds[databaseIds.length-1]! : null };
}
function parseConversationCategories(value: unknown): ConversationCategoryAvailability {
  if (!Array.isArray(value) || value.length !== 3) invalid("SUPPORT_CATEGORY_RESPONSE_INVALID");
  const result = { advisor: false, support: false, ai: false };
  const seen = new Set<string>();
  for (const item of value) {
    const v = row(item);
    const type = enumValue(v?.type, ["advisor", "support", "ai"] as const);
    if (!v || !type || typeof v.enabled !== "boolean" || seen.has(type)) invalid("SUPPORT_CATEGORY_RESPONSE_INVALID");
    seen.add(type);
    result[type] = v.enabled;
  }
  if (seen.size !== 3) invalid("SUPPORT_CATEGORY_RESPONSE_INVALID");
  return result;
}
function parseAttachment(value: unknown): SupportAttachment {
  const v = row(value); const id = text(v?.id); const mime = text(v?.mime);
  const bytes = integer(v?.bytes, 1); const width = integer(v?.width, 1); const height = integer(v?.height, 1);
  const state = text(v?.state)?.toUpperCase();
  if (!v || !id || !mime || bytes === null || width === null || height === null || !["READY", "ATTACHED", "REJECTED", "EXPIRED"].includes(String(state))) invalid("SUPPORT_ATTACHMENT_RESPONSE_INVALID");
  return { id, mime, bytes, width, height, state: state as SupportAttachment["state"], expiresAt: text(v.expiresAt, true) };
}
function parseAttachmentPolicy(value: unknown): SupportAttachmentPolicy {
  const v = row(value);
  if (!v || typeof v.available !== "boolean" || !Array.isArray(v.allowedMimeTypes)
      || v.allowedMimeTypes.some(mime => typeof mime !== "string")) invalid("SUPPORT_ATTACHMENT_POLICY_INVALID");
  const maxBytes = v.maxBytes == null ? null : integer(v.maxBytes, 1);
  const maxPixels = v.maxPixels == null ? null : integer(v.maxPixels, 1);
  const ttlSeconds = v.ttlSeconds == null ? null : integer(v.ttlSeconds, 1);
  if (v.available && (maxBytes === null || maxPixels === null || ttlSeconds === null || !v.allowedMimeTypes.length)) invalid("SUPPORT_ATTACHMENT_POLICY_INVALID");
  return { available: v.available, allowedMimeTypes: v.allowedMimeTypes as string[], maxBytes, maxPixels, ttlSeconds,
    unavailableReason: text(v.unavailableReason, true) };
}
function parseCurrentAdvisor(value: unknown): CurrentAdvisor {
  const v = row(value);
  const assignmentId = v?.assignmentId == null ? null : integer(v.assignmentId, 1);
  const currentAdvisorId = v?.currentAdvisorId == null ? null : integer(v.currentAdvisorId, 1);
  const currentAdvisorName = v?.currentAdvisorName == null ? null : text(v.currentAdvisorName);
  const assignmentState = v?.assignmentState;
  const availability = v?.availability;
  if (!v || (v.assignmentId != null && assignmentId === null) || (v.currentAdvisorId != null && currentAdvisorId === null)
      || !["UNBOUND", "ASSIGNED", "ADVISOR_DISABLED"].includes(String(assignmentState))
      || !["UNBOUND", "DISABLED", "BUSY", "UNKNOWN"].includes(String(availability))
      || (assignmentState === "UNBOUND" && (assignmentId !== null || currentAdvisorId !== null || currentAdvisorName !== null || availability !== "UNBOUND"))
      || (v.currentAdvisorName != null && typeof v.currentAdvisorName !== "string")
      || (assignmentState !== "UNBOUND" && (!assignmentId || !currentAdvisorId))) invalid("SUPPORT_ADVISOR_RESPONSE_INVALID");
  const avatar = v.currentAdvisorAvatar ?? (v.avatarAssetId == null ? undefined
    : { assetId: v.avatarAssetId, version: v.avatarVersion ?? 0 });
  const currentAdvisorAvatar = avatar == null ? undefined : parseSenderAvatar(avatar, "SUPPORT_ADVISOR_RESPONSE_INVALID");
  return { assignmentId, currentAdvisorId, currentAdvisorName, currentAdvisorAvatar,
    assignmentState: assignmentState as CurrentAdvisor["assignmentState"], availability: availability as CurrentAdvisor["availability"] };
}
  function parseFaq(value: unknown): SupportFaq {
  const v = row(value); const id = text(v?.id); const category = text(v?.category); const question = text(v?.question); const answer = text(v?.answer);
  const language = text(v?.language); const sortOrder = integer(v?.sortOrder); const version = integer(v?.version); const updatedAt = time(v?.updatedAt);
  if (!v || !id || !category || !question || !answer || !language || sortOrder === null || version === null || updatedAt === null) invalid("SUPPORT_FAQ_RESPONSE_INVALID");
    return { id, category, question, answer, language, sortOrder, version, updatedAt };
  }
  function parseFaqPage(value: unknown): SupportFaqPage {
    const v = row(value); const total = integer(v?.total); const pageNum = integer(v?.pageNum, 1); const pageSize = integer(v?.pageSize, 1);
    if (!v || !Array.isArray(v.records) || total === null || pageNum === null || pageSize === null || pageSize > 50 || v.records.length > pageSize) invalid("SUPPORT_FAQ_RESPONSE_INVALID");
    const items = v.records.map(parseFaq);
    if (new Set(items.map(item => item.id)).size !== items.length) invalid("SUPPORT_FAQ_RESPONSE_INVALID");
    return { items, total, pageNum, pageSize };
  }

export function supportFaqPagePath(language: string, category?: string, surface: "Help Center" = "Help Center", pageNum = 1, pageSize = 20): string {
  const params = new URLSearchParams({ language: language.trim() || "en-US", surface });
  if (category?.trim()) params.set("category", category.trim());
  params.set("pageNum", String(pageNum));
  params.set("pageSize", String(pageSize));
  return `/api/app/support/faqs/page?${params.toString()}`;
}

export function createSupportApi(client: ApiClient): SupportApi {
  const supportRoot = "/api/app/support";
  async function supportPath(path: string): Promise<string> { return `${supportRoot}${path}`; }
  function parseCommandResult(value: unknown): SupportCommandResult | null {
    if (value == null) return null;
    const v = row(value);
    if (v?.status === 'REJECTED') {
      const conversationNo = text(v.conversationNo), idempotencyKey = text(v.idempotencyKey);
      const clientMessageId = text(v.clientMessageId), businessReason = text(v.businessReason);
      const businessCode = v.businessCode;
      if (v.sent !== false || v.operation !== 'APP_CONVERSATION_REPLY' || !conversationNo || !idempotencyKey
          || !clientMessageId || !businessReason || typeof businessCode !== 'number'
          || !Number.isInteger(businessCode) || businessCode < 400 || businessCode >= 500) invalid("SUPPORT_COMMAND_RESULT_INVALID");
      return { kind: 'reply-rejected', conversationNo, idempotencyKey, clientMessageId, businessCode, businessReason };
    }
    const type = text(v?.resultType)?.toLowerCase();
    if (!v || !type) invalid("SUPPORT_COMMAND_RESULT_INVALID");
    if (type === 'conversation_user_clear') return { kind: 'conversation-user-clear', clearance: parseConversationUserClear(v.result) };
    if (type === "conversation") return { kind: "conversation", conversation: parseConversationDetail(v.result) };
    invalid("SUPPORT_COMMAND_RESULT_INVALID");
  }
  async function allConversations(): Promise<Page<Conversation>> {
    const items: Conversation[] = []; const seen = new Set<string>(); let beforeId: number | null = null;
    do {
      const suffix = beforeId === null ? "" : `&beforeId=${beforeId}`;
      const page = parseConversationPage(await client.request({ method: "GET", path: `${await supportPath("/conversations/cursor")}?pageSize=100${suffix}` }));
      if (page.items.some(item => seen.has(item.id))) invalid("SUPPORT_CONVERSATION_PAGE_INCOMPLETE");
      page.items.forEach(item => seen.add(item.id));
      items.push(...page.items);
      if (page.nextCursor !== null && beforeId !== null && page.nextCursor >= beforeId) invalid("SUPPORT_CONVERSATION_PAGE_INCOMPLETE");
      beforeId = page.nextCursor;
    } while (beforeId !== null);
    return { items, total: items.length };
  }
  async function faqPage(language: string, category?: string, surface: "Help Center" = "Help Center", pageNum = 1, pageSize = 20): Promise<SupportFaqPage> {
    if (!Number.isSafeInteger(pageNum) || pageNum < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) invalid("SUPPORT_FAQ_PAGE_INVALID");
    const page = parseFaqPage(await client.request({ method: "GET", path: supportFaqPagePath(language, category, surface, pageNum, pageSize) }));
    if (page.pageNum !== pageNum || page.pageSize !== pageSize) invalid("SUPPORT_FAQ_RESPONSE_INVALID");
    return page;
  }
  return {
    ...createConversationManagement(client),
    authorityRevision: async () => "canonical-v1",
    advisor: async () => parseCurrentAdvisor(await client.request({ method: "GET", path: `${supportRoot}/advisor` })),
    strongReminder: async signal => {
      let value: unknown;
      try {
        value = await client.request({ method: "GET", path: STRONG_REMINDER_PATH, signal });
      } catch (cause) {
        if (cause instanceof ApiError && (cause.status === 404 || cause.code === 404)) return null;
        throw cause;
      }
      return parseStrongReminder(value);
    },
    reportStrongReminderOpened: async (messageId, signal) => {
      if (!Number.isSafeInteger(messageId) || messageId < 1) invalid("SUPPORT_STRONG_REMINDER_ID_INVALID");
      return parseStrongReminder(await client.request({
        method: "POST", path: `${STRONG_REMINDER_PATH}/${messageId}/opened`, signal,
      }));
    },
    conversations: allConversations,
    conversationDismissals: async () => {
      let value: unknown;
      try { value = await client.request({ method: "GET", path: await supportPath("/conversation-dismissals") }); }
      catch (cause) {
        // Rolling upgrades must not break the existing conversation list. Other
        // failures remain failures; they cannot reset known personal markers.
        if (cause instanceof ApiError && cause.status === 404) return null;
        throw cause;
      }
      if (!Array.isArray(value)) invalid("SUPPORT_DISMISSAL_RESPONSE_INVALID");
      return value.map(parseDismissal);
    },
    dismissConversation: async (id, throughMessageId) => {
      if (!Number.isSafeInteger(throughMessageId) || throughMessageId <= 0) invalid("SUPPORT_DISMISSAL_BOUNDARY_INVALID");
      const result = parseDismissal(await client.request({ method: "POST", path: `${supportRoot}/conversations/${pathId(id)}/dismiss`, body: { throughMessageId } }));
      if (result.conversationNo !== id || result.throughMessageId < throughMessageId) invalid("SUPPORT_DISMISSAL_RESPONSE_INVALID");
      return result;
    },
    conversationCategories: async () => parseConversationCategories(await client.request({
      method: "GET", path: `${supportRoot}/conversation-categories`,
    })),
    conversation: async (id, beforeMessageId) => parseConversationDetail(await client.request({ method: "GET", path: `${await supportPath(`/conversations/${pathId(id)}`)}${pathCursor(beforeMessageId)}` })),
    markConversationRead: async (conversation, lastSeenMessageId) => parseConversationDetail(await client.request({
      method: "POST", path: await supportPath(`/conversations/${pathId(conversation.id)}/read`),
      body: { lastSeenMessageId, expectedStatus: conversation.status.toUpperCase(), expectedVersion: conversation.version },
    })),
    startConversation: async (conversationType, openingText, key, attachmentId) => {
      const text = normalizeMessageText(openingText, { allowEmpty: Boolean(attachmentId) });
      return parseConversationDetail(await client.request({ method: "POST", path: await supportPath("/conversations"), timeoutMs: MESSAGE_ACK_TIMEOUT_MS, idempotencyKey: requiredKey(key), body: { conversationType: conversationType.toUpperCase(), openingText: text, clientMessageId: key, ...(attachmentId ? { kind: "IMAGE", attachmentId } : {}) } }));
    },
    replyConversation: async (conversation, body, key, attachmentId) => {
      const text = normalizeMessageText(body, { allowEmpty: Boolean(attachmentId) });
      return parseConversationDetail(await client.request({ method: "POST", path: await supportPath(`/conversations/${pathId(conversation.id)}/replies`), timeoutMs: MESSAGE_ACK_TIMEOUT_MS, idempotencyKey: requiredKey(key), body: { body: text, expectedStatus: conversation.status.toUpperCase(), expectedVersion: conversation.version, clientMessageId: key, ...(attachmentId ? { kind: "IMAGE", attachmentId } : {}) } }));
    },
    attachmentPolicy: async () => parseAttachmentPolicy(await client.request({ path: `${supportRoot}/attachments/policy` })),
    uploadAttachment: async (filePath, clientUploadId, key) => parseAttachment(await client.upload({
      path: `${supportRoot}/attachments`, filePath, name: "file", idempotencyKey: requiredKey(key),
      formData: { clientUploadId: requiredKey(clientUploadId) },
    })),
    attachmentContent: async (id, signal) => {
      if (!client.download) invalid("SUPPORT_PRIVATE_DOWNLOAD_UNAVAILABLE");
      return client.download({ path: `${supportRoot}/attachments/${pathId(id)}/content`, signal });
    },
    authorAvatarContent: async (authorId, signal) => {
      if (!Number.isSafeInteger(authorId) || authorId < 1) invalid("SUPPORT_AVATAR_AUTHOR_INVALID");
      if (!client.download) invalid("SUPPORT_PRIVATE_DOWNLOAD_UNAVAILABLE");
      return client.download({ path: `${supportRoot}/advisor/avatar/${authorId}`, signal });
    },
    cancelAttachment: async (id, key) => { parseAttachment(await client.request({ method: "DELETE", path: `${supportRoot}/attachments/${pathId(id)}`, idempotencyKey: requiredKey(key) })); },
    commandResult: async key => {
      try {
        return parseCommandResult(await client.request({ method: "GET", path: await supportPath(`/commands/${pathId(requiredKey(key))}`) }));
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404) return null;
        throw cause;
      }
    },
    faqPage,
    faqs: async (language, category, surface = "Help Center") => (await faqPage(language, category, surface, 1, 50)).items,
  };
}
