import { remoteApiEnabled } from "@/api/runtime";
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
export function advisorChatRoute(convStore: ReturnType<typeof useConversations>): Promise<string>;
export function advisorChatRoute(convStore: ReturnType<typeof useConversations>, requireCurrentAdvisor: true): Promise<string | null>;
export async function advisorChatRoute(convStore: ReturnType<typeof useConversations>, requireCurrentAdvisor = false): Promise<string | null> {
  const [inbox, assignment] = remoteApiEnabled
    ? await Promise.allSettled([convStore.refresh(), convStore.refreshAdvisor()]) : [];
  const confirmed = assignment?.status === "fulfilled" ? assignment.value : null;
  if (requireCurrentAdvisor && (confirmed?.assignmentState !== "ASSIGNED" || inbox?.status !== "fulfilled"
    || !convStore.inboxRead || convStore.error)) return null;
  const advisorId = requireCurrentAdvisor ? confirmed?.currentAdvisorId : convStore.advisor?.currentAdvisorId;
  const ongoing = advisorId ? convStore.humanThreads.find(row => row.ownerAgentId === String(advisorId))
    : convStore.humanThreads.find(row => !row.ownerAgentId);
  return ongoing ? "/pages/support/chat?cid=" + encodeURIComponent(ongoing.id) : "/pages/support/chat?start=advisor";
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
