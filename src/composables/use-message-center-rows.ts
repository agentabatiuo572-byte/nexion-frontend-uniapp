import { computed } from "vue";
import { remoteApiEnabled } from "@/api/runtime";
import { useT } from "@/i18n/use-t";
import { uiLocale } from "@/i18n";
import { messageCenterCopy } from "@/i18n/message-center";
import { useLocaleStore } from "@/store/locale";
import { localizedIdleClose } from "@/lib/support-idle-message";
import { isDefaultLinkBody, linkActionLabel } from "@/lib/support-link-body";
import { isUnassignedAdvisorConversation, useConversations } from "@/store/conversations";
import { useNotifications, type Notification } from "@/store/notifications";
import type { AdvisorAvatar } from "./use-advisor-avatars";

type RowState = {
  key: string;
  ts: number | null;
  unread: number | null;
  canMarkRead: boolean;
  canDelete: boolean;
};

export type MessageCenterRow = RowState & (
  | { kind: "service"; conversationId: string | null; title: string; summary: string; route: string;
      advisorVisual: boolean; avatar: AdvisorAvatar | null }
  | { kind: "notification"; notification: Notification }
);

export function useMessageCenterRows() {
  const conversations = useConversations();
  const notifications = useNotifications();
  const t = useT();
  const locale = useLocaleStore();
  const assignmentKnown = computed(() => !remoteApiEnabled || conversations.advisor !== null);
  const advisorEntryUnavailable = computed(() =>
    conversations.advisor?.assignmentState === "ADVISOR_DISABLED"
    || (conversations.categoryHasSnapshot && !conversations.categoryAvailability.advisor),
  );
  const advisorEntryPending = computed(() => !advisorEntryUnavailable.value
    && (!assignmentKnown.value || !conversations.categoryHasSnapshot || !!conversations.clearedAdvisorLookupId));

  const supportRows = computed<MessageCenterRow[]>(() => {
    const threads = conversations.humanThreads;
    const assignment = conversations.advisor;
    const advisorId = assignment?.currentAdvisorId;
    const advisor = !assignmentKnown.value ? undefined : threads.find(thread => advisorId
      ? thread.ownerAgentId === String(advisorId)
      : isUnassignedAdvisorConversation(thread));
    const copy = t.value.conversations;
    const counts = conversations.inboxUnreadByConversation;
    const rows = threads.map((thread): MessageCenterRow => {
      const isAdvisor = thread === advisor;
      const advisorVisual = isAdvisor || thread.type === "advisor";
      const adminId = Number(isAdvisor ? advisorId : thread.ownerAgentId);
      const author = advisorVisual && Number.isSafeInteger(adminId) && adminId > 0
        ? [...thread.messages].reverse().find(message => message.senderId === adminId && message.authorConfidence === "VERIFIED") : undefined;
      const avatar = advisorVisual && Number.isSafeInteger(adminId) && adminId > 0
        ? { adminId, revision: (isAdvisor ? assignment?.currentAdvisorAvatar : undefined) ?? author?.senderAvatar } : null;
      const last = thread.messages[thread.messages.length - 1];
      const useLatest = last && last.ts >= thread.lastTs;
      let summary = isDefaultLinkBody(thread.lastMessage) ? "" : thread.lastMessage;
      if (useLatest) {
        if (last.kind === "IMAGE" && !last.text) summary = copy.image.message;
        else if (last.kind === "LINK" && last.linkTarget && isDefaultLinkBody(last.text)) {
          summary = last.targetAvailability === "AVAILABLE" ? linkActionLabel(last.linkTarget.type, copy.recommendation) : "";
        } else summary = last.text;
      }
      if (thread.lastMessageKind === "IDLE_TIMEOUT_CLOSE" && (!useLatest || last.sender === "system")) {
        summary = localizedIdleClose(summary, copy) ?? summary;
      }
      const name = thread.agentName.trim();
      const hasName = !!thread.ownerAgentId && thread.ownerAgentId !== "standby-pool" && name.toLowerCase() !== "unassigned";
      const fallbackTitle = isAdvisor || (!assignmentKnown.value && advisorVisual) ? copy.typeAdvisor : t.value.support.title;
      const unread = conversations.unreadAvailable
        ? thread.conversationIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0) : null;
      const preview = summary.replace(/\*\*/g, "").replace(/\s*\n+\s*/g, " ").trim();
      return {
        kind: "service",
        key: thread.peerKey,
        conversationId: thread.id,
        title: (hasName ? name : "") || fallbackTitle,
        summary: preview || copy[thread.roleKey],
        route: `/pages/support/chat?cid=${encodeURIComponent(thread.id)}`,
        ts: Math.max(thread.lastTs, last?.ts ?? 0) || null,
        unread,
        canMarkRead: unread !== null && unread > 0,
        canDelete: conversations.deletionAvailable && !conversations.managementDenial && !conversations.deletingIds[thread.id],
        advisorVisual,
        avatar,
      };
    }).sort((a, b) => Number(b.key === advisor?.peerKey) - Number(a.key === advisor?.peerKey) || (b.ts ?? 0) - (a.ts ?? 0));

    const advisorEntry = !conversations.inboxDenial && !conversations.categoryDenial
      && !advisorEntryPending.value && !advisorEntryUnavailable.value;
    const cleared = conversations.clearedAdvisorConversation;
    const clearedAdvisor = cleared && !conversations.inboxDenial && !conversations.detailDenials[cleared.id] ? cleared : null;
    if (!advisor && (clearedAdvisor || (advisorEntry && (conversations.inboxRead || !remoteApiEnabled)))) {
      rows.unshift({
        kind: "service", key: clearedAdvisor?.peerKey ?? "advisor:start", conversationId: clearedAdvisor?.id ?? null,
        title: assignment?.currentAdvisorName || copy.typeAdvisor,
        summary: clearedAdvisor ? messageCenterCopy[uiLocale(locale.code)].clearedAdvisorSummary : copy.listEmptyAdvisor, route: clearedAdvisor ? `/pages/support/chat?cid=${encodeURIComponent(clearedAdvisor.id)}` : "/pages/support/chat?start=advisor", ts: null,
        unread: 0, canMarkRead: false, canDelete: false,
        advisorVisual: true, avatar: advisorId ? { adminId: advisorId, revision: assignment?.currentAdvisorAvatar } : null,
      });
    }
    return rows;
  });

  const notificationRows = computed<MessageCenterRow[]>(() => [...notifications.items]
    .sort((a, b) => b.ts - a.ts)
    .map(notification => {
      const isUnread = notification.readAt === null && !(notification.earning && notifications.earningsReadConfirmed);
      const unread = notifications.unreadAvailable ? Number(isUnread) : null;
      return {
        kind: "notification", key: `notification:${notification.id}`, notification, ts: notification.ts,
        unread,
        canMarkRead: notifications.canWrite && unread === 1,
        canDelete: notifications.canWrite && notification.deletable === true,
      };
    }));

  return { rows: computed(() => [...supportRows.value, ...notificationRows.value]), advisorEntryPending };
}
