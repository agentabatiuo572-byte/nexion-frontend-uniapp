import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useNotifications } from "./notifications";
import { useConversations } from "./conversations";

import { navTo } from "@/lib/route";
import { remoteApiEnabled } from "@/api/runtime";
import { remoteAccountScope } from "@/lib/remote-account-epoch";

export type MessageSection = "notifications" | "service";
export const useMessageDrawer = defineStore("messageDrawer", () => {
  const section = ref<MessageSection>("notifications");
  const notifications = useNotifications(), conversations = useConversations();
  const advisorUnread = computed(() => conversations.unreadByType("advisor"));
  const supportUnread = computed(() => conversations.unreadByType("support"));
  const humanUnread = computed(() => advisorUnread.value + supportUnread.value);
  const serviceUnread = computed(() => humanUnread.value);
  const totalUnread = computed(() => notifications.unread + serviceUnread.value);
  const unreadAvailable = computed(() => notifications.unreadAvailable && conversations.unreadAvailable);
  // The inbox still shows reading-unread. Bells use only the separate authority.
  // Never count loaded notification rows or reinterpret unreadByKind as backend policy.
  const actionableUnread = computed(() => notifications.actionableUnread == null || !conversations.unreadAvailable
    ? null : notifications.actionableUnread + serviceUnread.value);
  const loading = computed(() => notifications.loading || conversations.loading);
  const serviceReadError = computed(() => conversations.error
    || (conversations.categoryAvailabilityStatus === "failed" ? "SUPPORT_CATEGORIES_UNAVAILABLE" : null));
  const error = computed(() => notifications.readError || serviceReadError.value);
  let epoch = 0;
  let inFlight: Promise<void> | undefined;
  let opening: Promise<boolean> | undefined;

  function show(initialSection?: MessageSection) {
    if (opening) return opening;
    if (initialSection) section.value = initialSection;
    try {
      const pages = getCurrentPages();
      if (pages[pages.length - 1]?.route === "pages/me/notifications") return Promise.resolve(true);
    } catch { /* Startup navigation may not yet expose a page stack. */ }
    return opening = navTo(`/pages/me/notifications?section=${section.value}`)
      .finally(() => { opening = undefined; });
  }

  async function refreshService(recoverDenied = false): Promise<void> {
    // Before the session is restored (an H5 reload waits for /auth/users/refresh) no account is bound and the read could
    // only fail with AUTH_SESSION_REQUIRED without being sent: it is not a read failure. Binding the account starts it.
    if (remoteApiEnabled && !remoteAccountScope.accountKey().startsWith("user:")) return;
    if (inFlight) return inFlight;
    const requestEpoch = epoch;
    const active = () => requestEpoch === epoch;
    const job = Promise.allSettled([conversations.refresh(active, false, recoverDenied), conversations.refreshCategories(active, recoverDenied)])
      .then(() => undefined);
    inFlight = job;
    try { await job; }
    finally { if (inFlight === job) inFlight = undefined; }
  }

  function stopRefresh() {
    epoch += 1;
    inFlight = undefined;
    notifications.cancelRefresh();
  }
  function bindAccount() {
    stopRefresh();
    section.value = "notifications";
  }

  return { section, show, advisorUnread, supportUnread, humanUnread, serviceUnread, totalUnread, unreadAvailable, actionableUnread,
    loading, error, serviceReadError, refreshService, stopRefresh, bindAccount };
});
