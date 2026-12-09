import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { useNotifications } from "./notifications";
import { useConversations, type InboxReadResult } from "./conversations";

import { navTo } from "@/lib/route";
import { remoteApiEnabled } from "@/api/runtime";
import { remoteAccountScope } from "@/lib/remote-account-epoch";

export type ClearUnreadResult = { notifications: InboxReadResult["status"]; service: InboxReadResult };
type ClearUnreadSides = { notifications: boolean; service: boolean };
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
  const hasNotificationUnread = computed(() => notifications.unreadAvailable && notifications.unread > 0);
  const clearUnreadSides = computed<ClearUnreadSides>(() => ({
    notifications: hasNotificationUnread.value,
    service: conversations.unreadAvailable && serviceUnread.value > 0,
  }));
  const canClearUnread = computed(() => clearUnreadSides.value.notifications || clearUnreadSides.value.service);
  const clearingUnread = ref(false);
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
  let clearJob: Promise<ClearUnreadResult> | undefined;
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
    const job = Promise.allSettled([
      conversations.refresh(active, false, recoverDenied),
      conversations.refreshCategories(active, recoverDenied),
      conversations.refreshAdvisor(),
    ]).then(() => undefined);
    inFlight = job;
    try { await job; }
    finally { if (inFlight === job) inFlight = undefined; }
  }

  async function clearUnread(sides: ClearUnreadSides, owner: () => boolean): Promise<ClearUnreadResult> {
    const skipped: ClearUnreadResult = { notifications: "skipped", service: { status: "skipped", succeededCount: 0, failedConversationIds: [] } };
    if (!owner()) return skipped;
    if (clearJob) return clearJob;
    if (!canClearUnread.value) return skipped;
    const requestEpoch = epoch;
    const account = remoteAccountScope.snapshot();
    const current = () => requestEpoch === epoch && remoteAccountScope.isCurrent(account);
    const job = Promise.resolve().then(async (): Promise<ClearUnreadResult> => {
      if (!current() || !owner()) return skipped;
      const shouldReadNotifications = sides.notifications && clearUnreadSides.value.notifications;
      const shouldReadService = sides.service && clearUnreadSides.value.service;
      const [notificationResult, serviceResult] = await Promise.allSettled([
        shouldReadNotifications ? notifications.markAllRead({ owner: () => current() && owner(), reportCommandError: false }) : undefined,
        shouldReadService ? conversations.markInboxRead(undefined, current) : skipped.service,
      ]);
      if (!current()) return skipped;
      let notificationStatus: ClearUnreadResult["notifications"] = "skipped";
      if (shouldReadNotifications) {
        if (notificationResult.status === "rejected") notificationStatus = "failed";
        else if (notificationResult.value === true) notificationStatus = "success";
        else if (notificationResult.value === false || hasNotificationUnread.value) notificationStatus = "failed";
      }
      const service: InboxReadResult = serviceResult.status === "fulfilled"
        ? serviceResult.value : { status: "failed", succeededCount: 0, failedConversationIds: [] };
      return { notifications: notificationStatus, service };
    });
    clearJob = job;
    clearingUnread.value = true;
    try { return await job; }
    finally {
      if (clearJob === job) {
        clearJob = undefined;
        clearingUnread.value = false;
      }
    }
  }

  function stopRefresh() {
    epoch += 1;
    inFlight = undefined;
    notifications.cancelRefresh();
  }
  function bindAccount() {
    stopRefresh();
    clearJob = undefined;
    clearingUnread.value = false;
    section.value = "notifications";
  }

  return { section, show, advisorUnread, supportUnread, humanUnread, serviceUnread, totalUnread, unreadAvailable, actionableUnread,
    canClearUnread, clearUnreadSides, clearingUnread, clearUnread, loading, error, serviceReadError, refreshService, stopRefresh, bindAccount };
});
