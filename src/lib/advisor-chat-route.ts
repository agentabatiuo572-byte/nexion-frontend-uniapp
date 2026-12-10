import { groupConversationThreads } from "@/api/conversation-threads";
import { remoteApiEnabled, supportApi } from "@/api/runtime";
import { getT } from "@/i18n/use-t";
import { navTo } from "@/lib/route";
import { copyText } from "@/lib/share";
import type { useConversations } from "@/store/conversations";
import { useLocaleStore } from "@/store/locale";
import { toast } from "@/store/ui";

/**
 * The advisor chat to open: the current advisor's thread when one exists. Without a
 * current advisor, the newest waiting (ownerless) thread, e.g. the registration welcome.
 * Otherwise a new conversation.
 */
export async function advisorChatRoute(convStore: ReturnType<typeof useConversations>): Promise<string> {
  if (remoteApiEnabled) await Promise.allSettled([convStore.refresh(), convStore.refreshAdvisor()]);
  const advisorId = convStore.advisor?.currentAdvisorId;
  const ongoing = advisorId ? convStore.humanThreads.find(row => row.ownerAgentId === String(advisorId))
    : convStore.humanThreads.find(row => !row.ownerAgentId);
  if (ongoing) return "/pages/support/chat?cid=" + encodeURIComponent(ongoing.id);
  // A cleared waiting thread drops out of the inbox but stays the user's conversation (05 §5.6): reopen it instead of
  // starting a new one. If its type cannot be read now, the old new-conversation route is the fallback.
  if (!advisorId && convStore.advisor?.assignmentState === "UNBOUND") {
    await convStore.readClearedUnassignedAdvisor(() => true).catch(() => undefined);
    const cleared = convStore.clearedAdvisorConversation;
    if (cleared) return "/pages/support/chat?cid=" + encodeURIComponent(cleared.id);
  }
  return "/pages/support/chat?start=advisor";
}

/** A reminder may only navigate from fresh assignment and conversation records. */
export async function currentAdvisorReminderRoute(current: () => boolean): Promise<string | null> {
  try {
    const advisor = await supportApi.advisor();
    if (!current() || advisor.assignmentState !== "ASSIGNED" || !advisor.currentAdvisorId) return null;
    const { items } = await supportApi.conversations();
    if (!current()) return null;
    const ongoing = groupConversationThreads(items).find(row => row.ownerAgentId === String(advisor.currentAdvisorId));
    return ongoing ? "/pages/support/chat?cid=" + encodeURIComponent(ongoing.id) : "/pages/support/chat?start=advisor";
  } catch {
    return null;
  }
}

export async function openOrderAdvisorChat(
  convStore: ReturnType<typeof useConversations>,
  orderNo: string,
  current: () => boolean,
): Promise<void> {
  if (!current()) return;
  const locale = useLocaleStore().code;
  const copiedMessage = locale === "zh" ? "内容已复制" : locale === "en" ? "Content copied" : getT().ui.copied;
  void copyText(orderNo).then((copied) => {
    if (copied) toast.success(copiedMessage);
  });
  const route = await advisorChatRoute(convStore);
  if (current()) void navTo(route);
}
