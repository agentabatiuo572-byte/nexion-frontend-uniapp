import { computed } from "vue";
import { remoteApiEnabled } from "@/api/runtime";
import { useT } from "@/i18n/use-t";
import { notificationCategory } from "@/lib/notification-category";
import { localizedIdleClose } from "@/lib/support-idle-message";
import { isDefaultLinkBody, linkActionLabel } from "@/lib/support-link-body";
import { useConversations } from "@/store/conversations";
import { useNotifications, type Notification } from "@/store/notifications";

type RowState = {
  key: string;
  ts: number | null;
  unread: number | null;
  canMarkRead: boolean;
  canDelete: boolean;
};

export type MessageCenterRow = RowState & (
  | { kind: "advisor" | "support"; conversationId: string | null; title: string; summary: string; route: string }
  | { kind: "notification"; notification: Notification }
);

export function useMessageCenterRows() {
  const conversations = useConversations();
  const notifications = useNotifications();
  const t = useT();

  const supportRows = computed<MessageCenterRow[]>(() => {
    const threads = conversations.humanThreads;
    const advisorId = conversations.advisor?.currentAdvisorId;
    const advisor = advisorId ? threads.find(thread => thread.ownerAgentId === String(advisorId))
      : threads.find(thread => thread.type === "advisor" && (!thread.ownerAgentId || thread.ownerAgentId === "standby-pool"));
    const copy = t.value.conversations;
    const counts = conversations.inboxUnreadByConversation;
    const rows = threads.map((thread): MessageCenterRow => {
      const isAdvisor = thread === advisor;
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
      const fallbackTitle = isAdvisor ? copy.typeAdvisor : t.value.support.title;
      const unread = conversations.unreadAvailable
        ? thread.conversationIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0) : null;
      return {
        kind: isAdvisor ? "advisor" : "support",
        key: thread.peerKey,
        conversationId: thread.id,
        title: (hasName ? name : "") || fallbackTitle,
        summary: summary.replace(/\*\*/g, "").replace(/\s*\n+\s*/g, " ").trim(),
        route: `/pages/support/chat?cid=${encodeURIComponent(thread.id)}`,
        ts: Math.max(thread.lastTs, last?.ts ?? 0),
        unread,
        canMarkRead: unread !== null && unread > 0,
        canDelete: conversations.deletionAvailable && !conversations.managementDenial && !conversations.deletingIds[thread.id],
      };
    }).sort((a, b) => Number(b.kind === "advisor") - Number(a.kind === "advisor") || (b.ts ?? 0) - (a.ts ?? 0));

    const advisorEntry = !conversations.inboxDenial && !conversations.categoryDenial
      && (conversations.categoryEnabled("advisor")
        || (conversations.categoryAvailabilityStatus === "failed" && conversations.categoryAvailability.advisor === true));
    if (!advisor && advisorEntry && !conversations.advisorLoading && (conversations.inboxRead || !remoteApiEnabled)) {
      rows.unshift({
        kind: "advisor", key: "advisor:start", conversationId: null,
        title: conversations.advisor?.currentAdvisorName || copy.typeAdvisor,
        summary: copy.listEmptyAdvisor, route: "/pages/support/chat?start=advisor", ts: null,
        unread: 0, canMarkRead: false, canDelete: false,
      });
    }
    return rows;
  });

  const notificationRows = computed<MessageCenterRow[]>(() => notifications.items
    .filter(row => notifications.category === "all" || notificationCategory(row) === notifications.category)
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

  return computed(() => [...supportRows.value, ...notificationRows.value]);
}
