<template>
  <AppChassis ref="chassis" active="me" fixed-nav-row>
    <template #pageFixed="{ top, navRowGap }">
    <view class="message-center message-page" :style="{ top: top + 'px' }">
      <view class="message-nav" :style="navRowGap ? { marginBottom: navRowGap + 'px' } : undefined">
        <view class="message-button message-icon-button nx-design-glass" role="button" tabindex="0" :aria-label="t.profile.back" @click="navBack('/pages/me/me')"><LiquidGlass :radius="22" tone="navigation" rendering="frosted" /><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg></view>
        <view class="message-button message-icon-button nx-design-glass" role="button" tabindex="0" :aria-label="t.notifs.preferences" @click="navTo('/pages/me/preferences')"><LiquidGlass :radius="22" tone="navigation" rendering="frosted" /><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></view>
      </view>
      <view class="message-compact" :class="{ 'message-compact--visible': !headerState.title }" :aria-hidden="headerState.title"><text>{{ t.notifs.drawerTitle }} · {{ section === 'service' ? t.notifs.serviceTab : t.notifs.notificationsTab }}</text></view>
      <view class="message-collapse nx-reminder-yield" :class="{ 'message-collapse--hidden': !headerState.title }" :style="collapseStyle('title')" :aria-hidden="!headerState.title" :inert="!headerState.title ? true : undefined" @focusin="headerFocused = true" @focusout="headerFocused = false">
        <view class="message-heading">
          <view class="message-heading-row">
            <text class="message-title" :class="{ 'message-title--hidden': !headerState.title }" :aria-hidden="!headerState.title" role="heading" aria-level="1">{{ t.notifs.drawerTitle }}</text>
            <view class="message-subtitle" role="status"><view v-if="center.unreadAvailable && center.totalUnread" class="message-status-dot" aria-hidden="true" /><text>{{ unreadLabel }}</text></view>
            <NxButton v-if="canManageNotifications && notifs.unread > 0" class="message-mark-all" variant="text" size="small" :label="t.notifs.markAll" :busy="markingAll" :busy-label="t.wallet.processing" :disabled="clearHoldsMarkAll" :tabindex="headerState.title && !markingAll && !clearHoldsMarkAll ? 0 : -1" @click="markAll"><text>{{ actionCopy.markAllShort }}</text></NxButton>
          </view>
        </view>
      </view>
      <view class="message-collapse message-primary-wrap nx-reminder-yield" :class="{ 'message-collapse--hidden': !headerState.primary }" :style="collapseStyle('primary')" :aria-hidden="!headerState.primary" :inert="!headerState.primary ? true : undefined" @focusin="headerFocused = true" @focusout="headerFocused = false">
        <view class="message-primary-inner"><GlassSegments v-model="section" :options="accessibleSectionOptions" :label="t.notifs.drawerTitle" surface="glass" selection="flat" class="message-primary">
          <template #option="{ option }"><text class="message-option-label">{{ option.label }}</text><view v-if="option.hasUnread" class="message-status-dot" aria-hidden="true" /></template>
        </GlassSegments></view>
      </view>
      <GlassSegments v-if="section !== 'service'" :label="t.notifs.filterGroupLabel" semantics="radio" v-model="filter" :options="filterOptions" layout="scroll" class="message-filters nx-reminder-yield">
        <template #option="{ option }"><text class="message-option-label">{{ option.label }}</text><view v-if="option.hasUnread && option.value !== 'all'" class="message-category-dot" aria-hidden="true" /></template>
      </GlassSegments>
      <scroll-view :key="section" scroll-y class="message-scroll nx-reminder-yield" :scroll-top="listScrollTop" :class="{ 'message-scroll--notifications': section === 'notifications' }" :show-scrollbar="false" @scroll="onMessageScroll" @wheel="onScrollInput" @touchmove="onScrollInput" @keydown.up="onScrollInput" @keydown.down="onScrollInput" @keydown.home="onScrollInput" @keydown.end="onScrollInput" @keydown.page-up="onScrollInput" @keydown.page-down="onScrollInput">
      <ServiceMessageList v-if="section === 'service'" :retry="refreshHealthyService" />
      <view v-else class="notification-feed" :class="{ 'notification-feed--failed': notifs.readFailedWithoutData, 'notification-feed--clear-bar': showClearRead }" :aria-busy="notifs.loading">
        <!-- A read this category already confirmed stays on screen while it is read again (03 §3.4); only a category never read
             successfully shows the first-load placeholder. -->
        <view v-if="!notifsFirstReadDue && !notifs.readFailedWithoutData && notifs.nextCursor && filtered.length === 0" role="status" class="message-state"><text>{{ t.notifs.moreToCheck }}</text></view>
        <EmptyState v-if="!notifsFirstReadDue && !notifs.readFailedWithoutData && !notifs.nextCursor && filtered.length === 0" kind="empty-list" :title="emptyTitle" :desc="filter === 'all' ? t.notifs.emptyBody : undefined" />
        <view v-for="(n, index) in filtered" :key="n.id" class="notification-item" :class="{ 'notification-item--read': !!n.readAt, 'notification-item--last': index === filtered.length - 1, 'notification-item--expanded': expandedId === n.id, 'notification-item--group-first': index === 0 || dateHeading(n.ts) !== dateHeading(filtered[index - 1].ts), 'notification-item--group-last': index === filtered.length - 1 || dateHeading(n.ts) !== dateHeading(filtered[index + 1].ts) }">
          <text v-if="index === 0 || dateHeading(n.ts) !== dateHeading(filtered[index - 1].ts)" class="notification-date" role="heading" aria-level="2">{{ dateHeading(n.ts) }}</text>
          <!-- Title row, expanded body and action are one card: the group's corners, divider and light shadow sit on it. -->
          <view class="notification-card">
          <view class="notification-row" role="button" tabindex="0" :aria-label="n.earning ? earningRowLabel(n.earning) : platformDisplayText(n.title)" :aria-haspopup="n.earning ? 'dialog' : undefined" :aria-expanded="n.earning || directNotice(n) ? undefined : expandedId === n.id" @click="toggle(n)" @touchstart="onTouchStart(n, $event)" @touchend="onTouchEnd(n, $event)">
            <NxIconTile class="notification-tile" :tone="CATEGORY_TONES[notificationCategory(n)]" size="s"><view class="notification-glyph" v-html="kindIcon(n)" /></NxIconTile>
            <!-- Earnings credited (04.5): the amount takes the title slot; 收益到账 · device · job is the summary. -->
            <view v-if="n.earning" class="notification-content"><view class="notification-amounts"><text v-for="(amount, ai) in earningAmounts(n.earning)" :key="amount.unit" class="notification-amount">{{ amount.sign }}{{ amountsHidden ? '••••' : amount.value }}&nbsp;<text class="notification-amount__unit">{{ amount.unit }}</text><text v-if="ai === 0 && earningAmounts(n.earning).length > 1" class="notification-amount__sep">&nbsp;·</text></text></view><text class="notification-preview notification-earning-summary"><template v-for="(part, pi) in earningSummary(n.earning)" :key="pi"><text v-if="pi">&nbsp;· </text><text :class="{ 'notification-earning-device': part.device }">{{ part.text }}</text></template></text></view>
            <view v-else class="notification-content"><view class="notification-top"><view class="notification-heading"><text class="notification-title">{{ keepUnits(platformDisplayText(n.title)) }}</text><text v-if="n.priority === 'critical' || n.priority === 'high'" class="notification-important">{{ t.notifs.important }}</text></view></view><text v-if="n.body && expandedId !== n.id" class="notification-preview">{{ keepUnits(platformDisplayText(n.body)) }}</text></view>
<view class="notification-meta"><text class="notification-time">{{ timeAgo(n.ts) }}</text><view v-if="!n.readAt && notifs.unreadAvailable" class="message-status-dot" aria-hidden="true" /></view>
          </view>
          <view v-if="expandedId === n.id" class="notification-detail"><text v-if="n.body" class="notification-body">{{ keepUnits(platformDisplayText(n.body)) }}</text><view v-if="hasNoticeAction(n)" class="nx-card-footer notification-footer"><view class="nx-card-action" role="button" tabindex="0" :aria-label="platformDisplayText(n.ctaLabel || t.me.open)" @click.stop="onTap(n)"><text>{{ platformDisplayText(n.ctaLabel || t.me.open) }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6" /></svg></view></view></view>
          </view>
        </view>
        <view v-if="notifs.readFailedWithoutData" data-testid="notification-error" class="message-state" role="alert"><text id="notification-result" tabindex="-1">{{ notifsErrorText }}</text><NxButton v-if="notifs.readDenial" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" /><view class="nx-card-recovery-action nx-card-recovery-action--quiet" role="button" :tabindex="notifs.loading || notifsCooling ? -1 : 0" :aria-disabled="notifs.loading || notifsCooling" :aria-busy="notifs.loading" :aria-label="t.ui.reload" :aria-describedby="notifsCooling ? (notifs.readDenial ? 'notification-result' : 'notification-cooling') : undefined" @click="retryNotifications" @keydown.enter.prevent="retryNotifications" @keydown.space.prevent="retryNotifications"><text class="message-state__label">{{ t.ui.reload }}</text><view v-if="notifs.loading" class="message-state__spinner" aria-hidden="true" /></view><!-- Inside a 429 window 重新加载 is dimmed with the reason under it; a refusal keeps its result alone (PLAN R4′, R5). --><text v-if="notifsCooling && !notifs.readDenial" id="notification-cooling" class="message-state__note">{{ t.ui.refreshFailed }}</text></view>
        <!-- First read with nothing to show yet (03 §3.4): a still date line and one card group of rows at a loaded row's size,
             on the loaded feed's own classes, so the feed does not jump when it lands; no shimmer. Screen readers still hear 加载中. -->
        <view v-if="notifsFirstReadDue && !filtered.length && !notifs.readFailedWithoutData" class="notification-skeleton" role="status" aria-live="polite" data-placeholder="notifications"><text class="nx-sr-only">{{ t.help.loadingMore }}</text>
          <view v-for="n in 5" :key="n" class="notification-item" :class="{ 'notification-item--group-first': n === 1, 'notification-item--group-last': n === 5 }" aria-hidden="true">
            <view v-if="n === 1" class="notification-date notification-skeleton__line notification-skeleton__line--date" />
            <view class="notification-card"><view class="notification-row"><view class="notification-skeleton__tile" /><view class="notification-content"><view class="notification-skeleton__line notification-skeleton__line--title" /><view class="notification-skeleton__line notification-skeleton__line--preview" /></view><view class="notification-meta"><view class="notification-skeleton__line notification-skeleton__line--time" /></view></view></view>
          </view>
        </view>
        <view v-if="notifs.nextCursor" class="message-more"><NxButton variant="text" size="small" :label="t.notifs.loadMore" :busy="notifs.loadingMore" :busy-label="t.help.loadingMore" :disabled="notifs.loading" @click="loadMoreNotifications()" /></view>
      </view>
      <!-- Only the service list keeps the list-end compensation; notifications read the collapse clamp in onMessageScroll. -->
      <view v-if="section === 'service'" class="message-scroll-compensation" :style="{ height: headerCompensation + 'px' }" aria-hidden="true" />
      </scroll-view>
      <!-- 清空已读 (04 §4.5): one centred low-emphasis text row fixed at the page bottom, outside the scroll area (03 §3.1 reverse
           action, page-bottom row). Its 44px target ends on --nx-tray-bottom; a 12px still fade sits over the scroll area's edge. -->
      <view v-if="showClearRead" class="notification-clear">
        <NxButton class="nx-reverse-action" variant="text" size="small" :label="actionCopy.clearRead" :busy="clearBusy" :busy-label="t.wallet.processing" :disabled="markingAll || clearRowWaiting" @click="confirmClearRead" />
      </view>
    </view>
    <ReceiptModal :receipt="earningDetail?.receipt ?? null" :state="earningDetail ? earningDetail.state : 'ready'" :title="earningCopy.detailTitle" :credited-amount="earningDetail?.earning" :view-all-label="earningCopy.viewAll" @view-all="viewAllEarnings" @close="closeEarningDetail" />
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { useConversationDelete } from "@/composables/use-conversation-delete";
import { useMessageCenterRows, type MessageCenterRow } from "@/composables/use-message-center-rows";
import { displayTimestamp, formatDisplayDate, formatMessageListTime } from "@/lib/display-date";
import { platformDisplayText } from "@/lib/brand-copy";
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { useNow } from "@/composables/use-now";
import { onShow, onHide, onLoad, onResize } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import ReceiptModal from "@/components/me/receipt-modal.vue";
import { earningCreditCopy } from "@/i18n/earning-credit";
import { creditedAmounts } from "@/lib/amount-display";
import { workloadLabel } from "@/lib/workload-label";
import { useDataVisibility } from "@/store/data-visibility";
import type { NotificationEarning } from "@/api/notification-api";
import type { CanonicalComputeReceipt } from "@/api/task-assignment-api";
import { isReceiptUnavailable } from "@/lib/earning-receipt-status";
import LiquidGlass from "@/components/liquid-glass.vue";
import ServiceMessageList from "@/components/support/service-message-list.vue";
import { useConversations } from "@/store/conversations";
import { useMessageDrawer, type MessageSection } from "@/store/message-drawer";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { notificationCategory, type NotificationCategory } from "@/lib/notification-category";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { dateLocale, fmt } from "@/i18n/format";
import { messageCenterCopy } from "@/i18n/message-center";
import { EARNING_NOTIFICATION_REMOVED, NOTIFICATION_CLEAR_REJECTED, NOTIFICATION_CLEAR_UNKNOWN, useNotifications, type Notification } from "@/store/notifications";
import { genesisShowcaseRouteUnavailable, navTo, navBack, takeNavigationQuery } from "@/lib/route";
import { useGenesisConfig } from "@/store/genesis-config";
import { useHeaderSystemBack } from "@/composables/use-dialog-a11y";
import { apiClient, remoteApiEnabled, taskAssignmentApi } from "@/api/runtime";
import { isLeftConversionSwipe, type SwipePoint } from "@/lib/notification-swipe";
import { useApp } from "@/store/app";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { isDirectNotificationSummary } from "@/lib/notification-summary";
import { notificationActionsCopy } from "@/i18n/notification-actions";
import { confirm, toast, useUI } from "@/store/ui";
import { uiLocale } from "@/i18n";

const t = useT();
const locale = useLocaleStore();
const notifs = useNotifications();
const genesisCfg = useGenesisConfig();
const app = useApp();
const ui = useUI();
const centerCopy = computed(() => messageCenterCopy[uiLocale(locale.code)]);
const actionCopy = computed(() => notificationActionsCopy[uiLocale(locale.code)]);
const earningCopy = computed(() => earningCreditCopy[uiLocale(locale.code)]);
const dataVisibility = useDataVisibility();
// Hidden amounts mask only the digits on these rows; units stay (03.10). The detail sheet is not masked.
const amountsHidden = computed(() => dataVisibility.hidden);
// clearingRead spans the confirm and the request (mutual exclusion with 全部已读); clearRequesting is the request alone,
// which starts the spinner: an open confirm only locks the row (guarded in confirmClearRead). The store's clearSettling
// carries the spinner on to the end of the first list read after the clear.
const clearingRead = ref(false);
const clearRequesting = ref(false);
const confirmOwner = `notification-center:${Date.now()}-${Math.random().toString(36).slice(2)}`;
let pageGeneration = 0;
const pageVisible = ref(false);
let disposed = false;
function captureIntent() {
  return { generation: pageGeneration, account: remoteAccountScope.snapshot() };
}
function isCurrentIntent(intent: ReturnType<typeof captureIntent>) {
  return !disposed && pageVisible.value && intent.generation === pageGeneration
    && remoteAccountScope.isCurrent(intent.account);
}
// store 保留机器码(SESSION_EXPIRED / NOTIFICATION_UNAVAILABLE / 服务端 envelope 原文…),
// 视图侧统一映射成用户文案 —— 裸插值会把工程码上屏,违反「页面文案禁止错误码」。
// 写法与 risk-disclosure.vue:108 同源。
// This category was never read successfully and has no failure: its first read is running or waits for the session to be
// restored (BUG-838), so the feed holds the first-load placeholder; it shows no empty state it has not confirmed (03 §3.4).
const notifsFirstReadDue = computed(() => remoteApiEnabled ? !notifs.hasRemoteSnapshot && !notifs.readError : notifs.loading);
const notifsErrorText = computed(() => {
  if (notifs.readDenial === "unknown") return t.value.rewards.readDeniedShort;
  if (notifs.readDenial) return t.value.geoPolicyShort[notifs.readDenial];
  return notifs.readFailedWithoutData ? t.value.notifs.loadFailed : "";
});
// 清空已读 has its own two results, each toasted once here (IMPLEMENTATION-NOTES 提示从哪里弹); other command failures keep
// the shared sentence, and a failed read after a clear goes to read recovery without a toast.
watch(() => notifs.commandError, error => {
  if (!error || !pageVisible.value) return;
  if (error === EARNING_NOTIFICATION_REMOVED) toast.info(earningCopy.value.removed);
  else if (error === NOTIFICATION_CLEAR_REJECTED) toast.error(actionCopy.value.clearRejected);
  else if (error === NOTIFICATION_CLEAR_UNKNOWN) toast.warn(actionCopy.value.clearUnknown);
  else toast.error(t.value.notifs.updateFailed);
}, { flush: "sync" });

async function loadMoreNotifications() {
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
  if (await notifs.loadMoreRemote() === false && isCurrentIntent(intent)) toast.error(t.value.ui.loadMoreFailed);
}

const center = useMessageDrawer();
const conversations = useConversations();
const serviceDelete = useConversationDelete();
type ServiceRow = Extract<MessageCenterRow, { kind: "service" }>;
type NoticeRow = Extract<MessageCenterRow, { kind: "notification" }>;
const { rows: allRows, advisorEntryPending } = useMessageCenterRows();
const nowClock = useNow();

// The original section/filter bindings are still used by the split template.
type Filter = "all" | NotificationCategory;
const filter = ref<Filter>("all");
let sectionLoaded = false;
let sectionAccountWasBound = app.accountKey !== "default";
const initialSectionAccountEpoch = app.accountBindingEpoch;
let sectionEntryAllowed = true;
let initialSection: MessageSection | null = sectionAccountWasBound ? null : center.section;
let initialFilter: Filter = "all";
const section = computed({ get: () => center.section, set: (value: MessageSection) => {
  center.section = value;
  if (!sectionAccountWasBound && sectionEntryAllowed) initialSection = value;
  preserveSectionInH5();
} });
const serviceRows = computed<ServiceRow[]>(() =>
  allRows.value.filter((row): row is ServiceRow => row.kind !== "notification"),
);
const notificationRows = computed<NoticeRow[]>(() =>
  allRows.value.filter((row): row is NoticeRow => row.kind === "notification"),
);

// ── Source readiness / failure / denial state machine ──
const serviceLoading = computed(() => conversations.loading || conversations.categoryLoading || conversations.advisorLoading);
const serviceDenied = computed(() => !!(conversations.inboxDenial || conversations.categoryDenial));
const serviceDenialText = computed(() => {
  const denial = conversations.inboxDenial || conversations.categoryDenial;
  if (denial === "unknown") return t.value.rewards.readDeniedShort;
  return denial ? t.value.geoPolicyShort[denial] : "";
});
const serviceWithoutSnapshot = computed(() =>
  remoteApiEnabled && (!conversations.inboxRead || advisorEntryPending.value),
);
const serviceReadError = computed(() =>
  (!conversations.inboxRead && !!conversations.error) || (advisorEntryPending.value
    && (conversations.advisorError || conversations.categoryAvailabilityStatus === "failed")),
);
// View hold: keep cold-failure status stable during retries so the page does not flash between failure and skeleton.
const serviceFailedHeld = ref(false);
watch([serviceReadError, serviceLoading, () => serviceRows.value.length, serviceWithoutSnapshot, serviceDenied],
  ([failed, loading, count, withoutSnapshot, denied]) => {
    if (count > 0 || !withoutSnapshot || denied) serviceFailedHeld.value = false;
    else if (failed) serviceFailedHeld.value = true;
    else if (!loading) serviceFailedHeld.value = false;
  }, { immediate: true });

const notifsDenied = computed(() => !!notifs.readDenial);
const notifsDenialText = computed(() => {
  if (notifs.readDenial === "unknown") return t.value.rewards.readDeniedShort;
  return notifs.readDenial ? t.value.geoPolicyShort[notifs.readDenial] : "";
});
const notifsFailedHeld = ref(false);
watch([() => notifs.readFailedWithoutData, () => notifs.loading, () => notificationRows.value.length, () => notifs.hasRemoteSnapshot, notifsDenied],
  ([failed, loading, count, snap, denied]) => {
    if (count > 0 || snap || denied) notifsFailedHeld.value = false;
    else if (failed) notifsFailedHeld.value = true;
    else if (!loading) notifsFailedHeld.value = false;
  }, { immediate: true });

const serviceCardMode = computed<"omitted" | "skeleton" | "denied" | "rows">(() => {
  if (serviceRows.value.length > 0) return "rows";
  if (serviceDenied.value) return "denied";
  if (serviceFailedHeld.value || serviceWithoutSnapshot.value) return "skeleton";
  return "omitted";
});

const noticeSectionMode = computed<"skeleton" | "denied" | "rows" | "empty">(() => {
  if (notificationRows.value.length > 0) return "rows";
  if (notifsDenied.value) return "denied";
  if (notifsFailedHeld.value || notifsFirstReadDue.value) return "skeleton";
  return "empty";
});

// Whole-page cold failure: both failed without data, or notifications failed while service is cleanly omitted.
const showPageFailed = computed(() =>
  notifsFailedHeld.value && !notifsDenied.value && notificationRows.value.length === 0
  && (serviceFailedHeld.value || serviceCardMode.value === "omitted"),
);
const showLoadMore = computed(() =>
  noticeSectionMode.value === "rows" && !!notifs.nextCursor,
);
const feedBusy = computed(() => notifs.loading || serviceLoading.value);

// 429 cooldown for whole-page reload (only failed sources gate reload).
const notifsCooling = computed(() => { void nowClock.value; return Date.now() < notifs.retryNotBefore(); });
const serviceCooling = computed(() => {
  void nowClock.value;
  const deadlines = [
    conversations.error && !conversations.inboxRead ? conversations.inboxRetryNotBefore() : Infinity,
    conversations.categoryAvailabilityStatus === "failed" ? conversations.categoryRetryNotBefore() : Infinity,
    conversations.advisorError && advisorEntryPending.value ? conversations.advisorRetryNotBefore() : Infinity,
  ];
  return Math.min(...deadlines) > Date.now();
});
const pageReloadBusy = computed(() => notifs.loading || (serviceFailedHeld.value && serviceLoading.value));
const pageReloadCooling = computed(() => {
  if (!showPageFailed.value) return false;
  if (serviceFailedHeld.value) return notifsCooling.value && serviceCooling.value;
  return notifsCooling.value;
});

function retryNotifications() {
  if (notifs.loading || Date.now() < notifs.retryNotBefore()) return;
  if (notifs.readRetryable) return notificationRecovery.retry();
  return notifs.refreshRemote(undefined, undefined, true);
}
function retryPage() {
  if (pageReloadBusy.value || pageReloadCooling.value) return;
  if (notifsFailedHeld.value && !notifsCooling.value) void retryNotifications();
  if (serviceFailedHeld.value && !serviceCooling.value) void refreshHealthyService();
}

// ── Auto-recovery for both sources ──
const notificationRecovery = useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => remoteApiEnabled && notifs.readRetryable,
  retry: () => notifs.loading ? Promise.resolve() : notifs.refreshRemote(undefined, () => pageVisible.value),
  retryNotBefore: () => notifs.retryNotBefore(),
  repeatMs: 30_000,
  pullManagedByPage: true,
});
// A refusal that empties the feed turns it into its result (R4): focus that sat on a removed row or on the page root moves
// to that result instead of being lost (03 §3.5), as on the conversation center; focus on a control still there stays.
watch(() => notifs.readDenial, (denial, was) => {
  if (!denial || was || typeof document === "undefined") return;
  const focused = document.activeElement;
  if (focused !== document.body && !(focused instanceof HTMLElement && focused.closest(".notification-feed"))) return;
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== focused) return;
    if (focused !== document.body && focused?.isConnected && active === focused) { if (++tries < 20) setTimeout(land, 50); return; }
    document.getElementById("notification-result")?.focus({ preventScroll: true });
  };
  void nextTick(land);
}, { flush: "sync" });
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.inboxRetryable && !conversations.loading,
  retry: () => conversations.refresh(() => pageVisible.value),
  retryNotBefore: conversations.inboxRetryNotBefore,
  repeatMs: 30_000,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.categoryRetryable && !conversations.categoryLoading,
  retry: () => conversations.refreshCategories(() => pageVisible.value),
  retryNotBefore: conversations.categoryRetryNotBefore,
  repeatMs: 30_000,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.advisorRetryable && !conversations.advisorLoading,
  retry: () => conversations.refreshAdvisor(),
  retryNotBefore: conversations.advisorRetryNotBefore,
  pullManagedByPage: true,
});

function refreshHealthyNotifications() {
  if (remoteApiEnabled && !notifs.loading && !notifs.readRetryable) {
    const intent = captureIntent();
    return notifs.refreshRemote(undefined, () => isCurrentIntent(intent), true);
  }
}
async function refreshHealthyService(): Promise<boolean> {
  await center.refreshService(true);
  return conversations.recheckDeniedInboxDetails(() => !disposed && pageVisible.value);
}

let releaseActiveRefresh = () => {};
function preserveSectionInH5() {
  if (!sectionLoaded || disposed || !pageVisible.value || typeof window === "undefined"
    || typeof window.history?.replaceState !== "function") return;
  const hash = window.location.hash.replace(/^#/, "");
  const question = hash.indexOf("?");
  const path = question < 0 ? hash : hash.slice(0, question);
  if (path !== "/pages/me/notifications") return;
  const query = new URLSearchParams(question < 0 ? "" : hash.slice(question + 1));
  if (query.get("section") === section.value) return;
  query.set("section", section.value);
  try {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${path}?${query}`);
  } catch { /* Unsupported history leaves the existing in-memory selection intact. */ }
}
onLoad(query => {
  const pending = new URLSearchParams(takeNavigationQuery("/pages/me/notifications"));
  const initial = query?.section ?? pending.get("section");
  sectionLoaded = true;
  if (sectionEntryAllowed && (initial === "notifications" || initial === "service")) {
    section.value = initial;
    if (initial === "notifications" && (query?.filter ?? pending.get("filter")) === "finance") {
      initialFilter = "finance";
      filter.value = initialFilter;
    }
  }
  else preserveSectionInH5();
});
const sectionOptions = computed(() => [
  // Each tab's dot needs its own section's unread authority; a revoked count is unknown and shows no dot (01 §1.2, 04 §4.5).
  { value: "notifications", label: t.value.notifs.notificationsTab, hasUnread: notifs.unreadAvailable && notifs.unread > 0 },
  { value: "service", label: t.value.notifs.serviceTab, hasUnread: conversations.unreadAvailable && center.serviceUnread > 0 },
]);
const unreadLabel = computed(() => {
  if (!center.unreadAvailable) return t.value.notifs.unreadUnavailable;
  if (center.totalUnread > 0) return fmt(t.value.notifs.unreadCount, { n: center.totalUnread });
  return t.value.notifs.allCaughtUp;
});
const filterIds: Filter[] = ["all", "finance", "device", "team", "rewards", "system"];
const visibleFilterIds = computed(() => filterIds);
const expandedId = ref<string | null>(null);
const categoryKeys = { finance: "categoryFinance", device: "categoryDevice", team: "kindTeam", rewards: "categoryRewards", system: "kindSystem" } as const;
const CATEGORY_TONES = { finance: "success", device: "device", team: "coral", rewards: "amber", system: "purple" } as const;
const categoryIcons: Record<NotificationCategory, string> = {
  finance: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 14h.01"/>',
  device: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  rewards: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  system: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
};
// Message text arrives with plain spaces; on screen an amount and its unit never split across lines (display only).
function keepUnits(text: string) { return text.replace(/(\d) (USDT|UVT|VND)\b/g, "$1\u00a0$2"); }
function kindIcon(n: Notification) { return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${categoryIcons[notificationCategory(n)]}</svg>`; }
function countOf(id: Filter) { return id === "all" ? notifs.items.length : notifs.items.filter(n => notificationCategory(n) === id).length; }
const filtered = computed(() => {
  const rows = filter.value === "all" ? notifs.items : notifs.items.filter(n => notificationCategory(n) === filter.value);
  if (!notifs.earningsReadConfirmed) return rows;
  // The existing row uses readAt for its dot and emphasis. Project it for display only.
  return rows.map(n => n.earning && n.readAt === null ? { ...n, readAt: n.ts } : n);
});
function filterLabel(id: Filter) { return id === "all" ? t.value.notifs.filterAll : t.value.notifs[categoryKeys[id]]; }
const emptyTitle = computed(() => filter.value === "all" ? t.value.notifs.emptyAllTitle : fmt(t.value.notifs.emptyFilterTitle, { filter: filterLabel(filter.value) }));
function hasNoticeAction(n: Notification) {
  return !!n.ctaHref && !genesisShowcaseRouteUnavailable(n.ctaHref);
}
function directNotice(n: Notification) { return !!n.earning || (hasNoticeAction(n) && isDirectNotificationSummary(n.body)); }
function noticeConfirmTitle(n: Notification) {
  if (!n.earning) return platformDisplayText(n.title);
  if (amountsHidden.value) return earningCopy.value.credited;
  return earningAmounts(n.earning).map(({ sign, value, unit }) => `${sign}${value}\u00a0${unit}`).join(" · ");
}

const openedSwipeKey = ref("");
const markingServiceKeys = ref<Record<string, boolean>>({});
const deletingNoticeId = ref<string | null>(null);
let confirmingNotice: ReturnType<typeof captureIntent> | null = null;
function closeOpenSwipe() {
  if (openedSwipeKey.value) openedSwipeKey.value = "";
}
function onPageBackgroundClick() {
  closeOpenSwipe();
}
function onRowSwipeStart(key: string) {
  if (openedSwipeKey.value && openedSwipeKey.value !== key) openedSwipeKey.value = "";
}
function onRowSwipeToggle(key: string, open: boolean) {
  if (open) openedSwipeKey.value = key;
  else if (openedSwipeKey.value === key) openedSwipeKey.value = "";
}

function isServiceRowBusy(row: ServiceRow): boolean {
  return !!(markingServiceKeys.value[row.key] || (row.conversationId && conversations.deletingIds[row.conversationId]));
}

async function onServiceSwipeAction(row: ServiceRow, actionKey: string) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent) || !row.conversationId) return;
  if (actionKey === "read") {
    if (markingServiceKeys.value[row.key]) return;
    openedSwipeKey.value = "";
    markingServiceKeys.value = { ...markingServiceKeys.value, [row.key]: true };
    try {
      const result = await conversations.markInboxRead(row.conversationId);
      if (result.status === "failed" && isCurrentIntent(intent)) {
        toast.error(centerCopy.value.markReadFailed);
      }
    } finally {
      if (isCurrentIntent(intent)) {
        const next = { ...markingServiceKeys.value };
        delete next[row.key];
        markingServiceKeys.value = next;
      }
    }
    return;
  }
  if (actionKey === "delete") {
    try {
      await serviceDelete.remove(row.conversationId);
    } finally {
      if (isCurrentIntent(intent) && openedSwipeKey.value === row.key) openedSwipeKey.value = "";
    }
  }
}

async function onNoticeSwipeAction(row: NoticeRow, actionKey: string) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
  const n = row.notification;
  if (actionKey === "read") {
    openedSwipeKey.value = "";
    const result = await notifs.markRead(n.id, { reportCommandError: false });
    if (result === false && isCurrentIntent(intent)) toast.error(centerCopy.value.markReadFailed);
    return;
  }
  if (actionKey === "delete") {
    if (confirmingNotice || deletingNoticeId.value) return;
    confirmingNotice = intent;
    try {
      const accepted = await confirm({
        owner: confirmOwner,
        title: centerCopy.value.deleteNoticeTitle,
        message: fmt(centerCopy.value.deleteNoticeMessage, { title: noticeConfirmTitle(n) }),
        confirmLabel: t.value.notifs.swipeDelete,
        cancelLabel: t.value.ui.cancel,
        icon: "warn",
        danger: true,
      });
      if (!accepted || !isCurrentIntent(intent)) return;
      deletingNoticeId.value = n.id;
      const result = await notifs.deleteNotification(n.id, () => isCurrentIntent(intent));
      if (!isCurrentIntent(intent)) return;
      if (result === "removed") {
        if (expandedId.value === n.id) expandedId.value = null;
      } else if (result === "protected") {
        toast.error(centerCopy.value.deleteNoticeProtected);
      } else if (result === "failed") {
        toast.error(centerCopy.value.deleteNoticeFailed);
      }
    } finally {
      if (confirmingNotice === intent) confirmingNotice = null;
      if (isCurrentIntent(intent)) {
        if (openedSwipeKey.value === row.key) openedSwipeKey.value = "";
        if (deletingNoticeId.value === n.id) deletingNoticeId.value = null;
      }
    }
  }
}

let clearConfirmIntent: ReturnType<typeof captureIntent> | null = null;
const clearUnreadBusy = computed(() => center.clearingUnread);
const clearUnreadDisabled = computed(() => !clearUnreadBusy.value && !center.canClearUnread);

async function onClearUnreadClick() {
  closeOpenSwipe();
  const intent = captureIntent();
  if (!isCurrentIntent(intent) || clearConfirmIntent || clearUnreadBusy.value || !center.canClearUnread) return;
  const sides = center.clearUnreadSides;
  const copy = centerCopy.value;
  const message = sides.notifications && sides.service ? copy.clearUnreadConfirmMessage
    : sides.notifications ? copy.clearUnreadConfirmNotices : copy.clearUnreadConfirmService;
  clearConfirmIntent = intent;
  try {
    const accepted = await confirm({
      owner: confirmOwner,
      title: centerCopy.value.clearUnreadConfirmTitle,
      message,
      confirmLabel: centerCopy.value.clearUnreadConfirm,
      cancelLabel: t.value.ui.cancel,
    });
    if (!accepted || !isCurrentIntent(intent) || !center.canClearUnread) return;
    const result = await center.clearUnread(sides, () => isCurrentIntent(intent));
    if (isCurrentIntent(intent) && (result.notifications === "failed" || result.service.status === "failed")) {
      const anySucceeded = result.notifications === "success" || result.service.succeededCount > 0;
      toast.warn(anySucceeded ? centerCopy.value.clearUnreadPartialTitle : centerCopy.value.clearUnreadFailedTitle,
        centerCopy.value.clearUnreadPartialDesc);
    }
  } finally {
    if (clearConfirmIntent === intent) clearConfirmIntent = null;
  }
}

function openServiceRow(row: ServiceRow) {
  if (openedSwipeKey.value) { closeOpenSwipe(); return; }
  navTo(row.route);
}

function toggle(n: Notification) {
  if (openedSwipeKey.value) { closeOpenSwipe(); return; }
  if (suppressedClick?.id === n.id && Date.now() <= suppressedClick.until) {
    suppressedClick = null;
    return;
  }
  if (n.earning) { void openEarningDetail(n, n.earning); return; }
  if (directNotice(n)) { void onTap(n); return; }
  const opening = expandedId.value !== n.id;
  void notifs.markRead(n.id);
  expandedId.value = opening ? n.id : null;
  // Only opening an unread notice can bring the 清空已读 row with its read receipt; that one open may reveal its card.
  cancelReveal();
  if (opening && n.readAt === null) revealOpen.value = { id: n.id, generation: pageGeneration, filter: filter.value, cancelled: false };
}
const canManageNotifications = computed(() => section.value === "notifications" && notifs.canWrite);
// 清空已读 keeps its eligibility, its shown state and its execution guard apart from canManageNotifications, so 全部已读
// stays in a category that only has unread rows (IMPLEMENTATION-NOTES 显示和状态).
// Eligibility: the store's current category (it moves with the read, after the filter) has a loaded raw row the server
// would clear; raw rows, not `filtered`, which projects earnings as read (设计报告 A 稿「显示判断」).
const UNLISTED_EARNING_KINDS = new Set(["earning_first", "earning_realtime", "earning_daily", "earning_half_hourly"]);
const clearableHere = computed(() => (notifs.category === "all" ? notifs.items : notifs.items.filter(n => notificationCategory(n) === notifs.category))
  .some(n => n.readAt !== null && n.priority !== "critical" && !UNLISTED_EARNING_KINDS.has(n.rawKind ?? "")));
// The category's rows are not settled: a read is running or due (never confirmed, or asked for by a clear), or a clear
// waits for its read. A failed read settles them on whatever rows are still cached.
const clearRowWaiting = computed(() => notifs.loading || notifs.clearSettling
  || (remoteApiEnabled && (!notifs.hasRemoteSnapshot || notifs.rereadPending) && !notifs.readError));
// Shown state: while the rows are not settled the row keeps whether it was there before the switch or read (at 50%,
// not clickable), then follows the settled rows. The service section, a first read failed without data and an account
// change (reset in the account watcher below) hide it at once and drop what it kept.
const clearRowKept = ref(false);
watch([canManageNotifications, clearableHere, clearRowWaiting], ([manage, clearable, waiting]) => {
  if (!manage) clearRowKept.value = false;
  else if (!waiting) clearRowKept.value = clearable;
}, { immediate: true });
const clearBusy = computed(() => clearRequesting.value || notifs.clearSettling);
const showClearRead = computed(() => canManageNotifications.value && (clearBusy.value || clearRowKept.value));
const markingAll = ref(false);
// Opening the confirm checks the live conditions.
function clearReadAllowed() {
  return canManageNotifications.value && clearableHere.value && !clearRowWaiting.value && !markingAll.value;
}
// Submitting gives up only when the section was left, the account changed or was bound again (the intent), 全部已读 is
// running, or settled rows show nothing to clear. A read still running does not stop it: the read after the clear settles it.
function clearSubmitAllowed() {
  return canManageNotifications.value && !markingAll.value && (clearRowWaiting.value || clearableHere.value);
}
// 全部已读 and 清空已读 exclude each other for the whole clear: from its confirm until the first read after it has landed.
const clearHoldsMarkAll = computed(() => clearingRead.value || notifs.clearSettling);
async function markAll() { if (!canManageNotifications.value || markingAll.value || clearHoldsMarkAll.value) return; markingAll.value = true; try { await notifs.markAllRead(); } finally { markingAll.value = false; } }
async function confirmClearRead() {
  const intent = captureIntent();
  if (!isCurrentIntent(intent) || clearingRead.value || !clearReadAllowed()) return;
  clearingRead.value = true;
  try {
    const copy = actionCopy.value;
    const accepted = await confirm({ owner: confirmOwner, title: copy.title, message: copy.message,
      confirmLabel: copy.confirm, cancelLabel: copy.cancel, icon: 'warn', danger: true });
    if (accepted && isCurrentIntent(intent) && clearSubmitAllowed()) {
      const request = notifs.clearRead(() => isCurrentIntent(intent));
      // The closing confirm hands focus back to this row first; the row turns busy only after that, so focus stays on it
      // (its name becomes 处理中) instead of waiting on a date heading off screen and scrolling the list there.
      await new Promise(resolve => setTimeout(resolve, 0));
      // A refusal ends the spinner when the request returns; a clear or an unknown result keeps it (clearSettling) until
      // the first list read after the clear has landed.
      if (isCurrentIntent(intent)) clearRequesting.value = true;
      await request;
    }
  } finally {
    if (isCurrentIntent(intent)) { clearingRead.value = false; clearRequesting.value = false; }
  }
}
watch(() => [app.accountKey, app.accountBindingEpoch] as const, ([nextKey, nextEpoch], [previousKey]) => {
  // Reapply only the first startup intent after the existing store reset.
  // A second bind (including the same account) is a real reset, even in one tick.
  const firstBinding = remoteApiEnabled && !sectionAccountWasBound && previousKey === "default"
    && nextKey !== "default" && nextEpoch === initialSectionAccountEpoch + 1;
  if (nextKey !== "default") sectionAccountWasBound = true;
  if (firstBinding && initialSection) section.value = initialSection;
  else if (!firstBinding) {
    sectionEntryAllowed = false;
    initialSection = null;
    initialFilter = "all";
    section.value = "notifications";
  }
  preserveSectionInH5();
  expandedId.value = null; filter.value = initialFilter; resetHeader();
  if (notifs.category !== filter.value) void notifs.selectCategory(filter.value);
});

function rowTime(ts: number | null): string {
  return formatMessageListTime(ts, dateLocale(), t.value.notifs.yesterday, nowClock.value * 1_000);
}

function dateHeading(ts: number): string {
  if (displayTimestamp(ts) === null) return "—";
  const date = new Date(ts), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return t.value.notifs.today;
  if (date.toDateString() === yesterday.toDateString()) return t.value.notifs.yesterday;
  return formatDisplayDate(ts, locale.code);
}

function timeAgo(ts: number): string {
  if (displayTimestamp(ts) === null) return "—";
  const date = new Date(ts), now = new Date(), yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    const clock = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    return `${t.value.notifs.yesterday} ${clock}`;
  }
  // Compare local calendar dates, not elapsed 24-hour periods (including DST).
  const days = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
    - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86_400_000);
  if (days > 1) return fmt(t.value.notifs.timeDaysAgo, { n: days });
  const mins = Math.max(1, Math.floor((now.getTime() - ts) / 60_000));
  if (mins < 60) return fmt(t.value.notifs.timeMinutesAgo, { n: mins });
  return fmt(t.value.notifs.timeHoursAgo, { n: Math.floor(mins / 60) });
}

// Earnings credited rows (04.5). Amount lines and summary are rendered here from the message's earning data.
function earningAmounts(earning: NotificationEarning) { return creditedAmounts(earning.usdt, earning.uvt); }
function earningSummary(earning: NotificationEarning) {
  return [{ text: earningCopy.value.credited, device: false },
    ...(earning.deviceName ? [{ text: earning.deviceName, device: true }] : []),
    ...(earning.taskClass ? [{ text: workloadLabel(t.value, earning.taskClass), device: false }] : [])];
}
// Screen readers get the same words as the screen, masked the same way.
function earningRowLabel(earning: NotificationEarning) {
  const amounts = earningAmounts(earning).map(({ sign, value, unit }) => `${sign}${amountsHidden.value ? "••••" : value}\u00a0${unit}`).join(" · ");
  return `${amounts}, ${earningSummary(earning).map(part => part.text).join(" · ")}`;
}
type EarningDetailState = "loading" | "ready" | "failed" | "unavailable";
const earningDetail = ref<{ notificationId: string; earning: NotificationEarning; state: EarningDetailState; receipt: CanonicalComputeReceipt | null } | null>(null);
let pendingEarningAction: ReturnType<typeof captureIntent> | null = null;
let detailReadGeneration = 0;
let earningReturnScroll: number | undefined;

const earningDetailRetryNotBefore = () => {
  const no = earningDetail.value?.earning.receiptNo;
  return no ? apiClient.readCooldownUntil?.(`/api/tasks/receipts/${encodeURIComponent(no)}`) ?? 0 : 0;
};
async function readEarningDetail() {
  const detail = earningDetail.value;
  const intent = captureIntent();
  if (!detail || !isCurrentIntent(intent) || !foregroundReadAllowed()) return;
  if (Date.now() < earningDetailRetryNotBefore()) {
    detail.state = "failed";
    return;
  }
  const generation = ++detailReadGeneration;
  const isCurrent = () => generation === detailReadGeneration && earningDetail.value === detail
    && isCurrentIntent(intent) && foregroundReadAllowed();
  try {
    const receipt = await taskAssignmentApi.receipt(detail.earning.receiptNo);
    if (!isCurrent()) return;
    detail.receipt = receipt;
    detail.state = "ready";
  } catch (cause) {
    if (!isCurrent()) return;
    const unavailable = isReceiptUnavailable(cause);
    detail.state = unavailable ? "unavailable" : "failed";
    if (!unavailable) throw cause;
  }
}

useAutoRecovery({
  active: () => pageVisible.value && earningDetail.value !== null,
  failed: () => earningDetail.value?.state === "failed",
  retry: readEarningDetail,
  retryNotBefore: earningDetailRetryNotBefore,
  repeatMs: 30_000,
});

async function openEarningDetail(n: Notification, earning: NotificationEarning) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent) || pendingEarningAction || earningDetail.value || section.value !== "notifications") return;
  const requestedFilter = filter.value;
  pendingEarningAction = intent;
  try {
    const route = await notifs.recordCta(n.id, earning.receiptNo);
    if (!route || !isCurrentIntent(intent) || requestedFilter !== filter.value || section.value !== "notifications") return;
    cancelReveal();
    earningDetail.value = { notificationId: n.id, earning, state: "loading", receipt: null };
    void readEarningDetail().catch(() => { /* The failed state starts read recovery. */ });
  } finally {
    if (pendingEarningAction === intent) pendingEarningAction = null;
  }
}

function closeEarningDetail() {
  earningDetail.value = null;
}

function earningMessageScroller() {
  if (typeof document === "undefined") return;
  return document.querySelector<HTMLElement>('.nx-chassis[data-page-visible="true"] .message-scroll .uni-scroll-view-scrollbar-hidden');
}

function viewAllEarnings() {
  // H5 may scroll the retained list when shared focus handling selects a heading on return.
  const scrollTop = earningMessageScroller()?.scrollTop;
  earningReturnScroll = scrollTop;
  earningDetail.value = null;
  void navTo("/pages/me/receipts").then(navigated => {
    if (!navigated && earningReturnScroll === scrollTop) earningReturnScroll = undefined;
  });
}

function restoreEarningReturnScroll() {
  const scrollTop = earningReturnScroll;
  earningReturnScroll = undefined;
  if (scrollTop === undefined) return;
  const intent = captureIntent();
  void nextTick(() => requestAnimationFrame(() => {
    if (!isCurrentIntent(intent)) return;
    const scroller = earningMessageScroller();
    if (scroller) scroller.scrollTop = scrollTop;
  }));
}

async function onTap(n: Notification) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
  if (suppressedClick?.id === n.id && Date.now() <= suppressedClick.until) {
    suppressedClick = null;
    return;
  }
  if (n.ctaHref && hasNoticeAction(n)) {
    if (remoteApiEnabled) {
      const canonicalRoute = await notifs.recordCta(n.id);
      if (canonicalRoute && isCurrentIntent(intent)) navTo(canonicalRoute);
    } else {
      await notifs.markRead(n.id);
      if (isCurrentIntent(intent)) navTo(n.ctaHref);
    }
    return;
  }
  await notifs.markRead(n.id);
  // Missing CTA is the PC operator's explicit "no navigation" choice.
}

type UniTouchEvent = { changedTouches?: ArrayLike<{ clientX: number; clientY: number }> };
const touchStarts = new Map<string, { point: SwipePoint; intent: ReturnType<typeof captureIntent> }>();
let suppressedClick: { id: string; until: number } | null = null;

function touchPoint(event: UniTouchEvent): SwipePoint | null {
  const touch = event.changedTouches?.[0];
  return touch ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
}

function onTouchStart(n: Notification, event: UniTouchEvent) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
  const point = touchPoint(event);
  if (point) touchStarts.set(n.id, { point, intent });
}

function onTouchEnd(n: Notification, event: UniTouchEvent) {
  const start = touchStarts.get(n.id);
  touchStarts.delete(n.id);
  const end = touchPoint(event);
  if (start && end && isCurrentIntent(start.intent) && isLeftConversionSwipe(start.point, end)) {
    suppressedClick = { id: n.id, until: Date.now() + 800 };
  }
}
function invalidatePendingIntents() {
  pageGeneration += 1;
  clearConfirmIntent = null;
  confirmingNotice = null;
  deletingNoticeId.value = null;
  markingServiceKeys.value = {};
  closeOpenSwipe();
  clearingRead.value = false;
  clearRequesting.value = false;
  // A clear's re-read still running belongs to the visit that sent it: a later visit neither spins nor locks 全部已读 on it.
  notifs.clearSettling = false;
  ui.clearConfirmsBy(confirmOwner);
  cancelReveal();
  touchStarts.clear();
  suppressedClick = null;
  pendingEarningAction = null;
}
function invalidatePage() {
  pageVisible.value = false;
  closeEarningDetail();
  releaseActiveRefresh();
  invalidatePendingIntents();
}
watch(() => notifs.readDenial, denial => {
  if (!denial) return;
  earningDetail.value = null;
  expandedId.value = null;
  invalidatePendingIntents();
});
watch(() => [app.accountKey, app.accountBindingEpoch], () => {
  // Another account (or a rebind) never inherits this row; its first read decides it.
  clearRowKept.value = false;
  serviceFailedHeld.value = false;
  notifsFailedHeld.value = false;
  closeEarningDetail();
  earningReturnScroll = undefined;
  invalidatePendingIntents();
}, { flush: "sync" });
onShow(() => {
  if (disposed) return;
  void genesisCfg.ensure();
  pageVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(async () => {
    const intent = captureIntent();
    const [, detailsReady] = await Promise.all([
      notifs.readRetryable ? notificationRecovery.retry() : refreshHealthyNotifications(),
      refreshHealthyService(),
    ]);
    if (isCurrentIntent(intent) && (notifs.readError || !detailsReady || conversations.error || conversations.inboxDenial
      || conversations.categoryAvailabilityStatus === "failed" || conversations.advisorError || conversations.managementDenial)) {
      throw new Error("MESSAGE_CENTER_READ_UNAVAILABLE");
    }
  }, "pages/me/notifications");
  preserveSectionInH5();
  restoreEarningReturnScroll();
});
useBoundAccountRead({
  visible: pageVisible,
  perVisit: true,
  async read() {
    if (earningDetail.value?.state === "loading") {
      void readEarningDetail().catch(() => { /* The failed state starts read recovery. */ });
    }
    await Promise.all([refreshHealthyNotifications(), refreshHealthyService()]);
  },
});

onHide(invalidatePage);
onUnmounted(() => { disposed = true; invalidatePage(); });

import GlassSegments from "@/components/glass-segments.vue";
const filterOptions = computed(() => visibleFilterIds.value.map(value => {
  const count = value === 'all' ? notifs.unread : notifs.unreadByCategory[value];
  // Same rule as the section tabs: a category dot needs the notification unread authority (01 §1.2, 04 §4.5).
  return { value, label: filterLabel(value), hasUnread: notifs.unreadAvailable && count > 0 };
}));

import { advanceMessageHeader, createMessageHeaderState } from "@/lib/message-header-scroll";
// Alone on the stack, the system back does what the header back does (02 §2.7.3).
useHeaderSystemBack(() => () => navBack('/pages/me/me'));
const headerState = ref(createMessageHeaderState());
const headerFocused = ref(false);
const headerInstance = getCurrentInstance();
const chassis = ref<{ reportPageNavRow: (bottom: number) => void } | null>(null);
const headerHeights = ref<{ title: number; primary: number } | null>(null);
// The scroll view plus both collapse wrappers: constant while the header opens or closes, so the list's visible height
// for any header layout is this minus the parts still open.
const scrollFrameHeight = ref(0);
const accessibleSectionOptions = computed(() => sectionOptions.value.map(option => ({ ...option, disabled: !headerState.value.primary })));
const headerCompensation = computed(() => headerHeights.value
  ? (headerState.value.title ? 0 : headerHeights.value.title) + (headerState.value.primary ? 0 : headerHeights.value.primary) : 0);
function collapseStyle(part: 'title' | 'primary') {
  return headerHeights.value ? { height: (headerState.value[part] ? headerHeights.value[part] : 0) + 'px' } : undefined;
}
// Measure the always-mounted inner content, even while its outer wrapper is
// clipped. The same heights drive the header and list-end compensation.
async function measureHeader() {
  await nextTick();
  if (disposed || typeof uni === 'undefined' || typeof uni.createSelectorQuery !== 'function' || !headerInstance?.proxy) return;
  uni.createSelectorQuery().in(headerInstance.proxy)
    .select('.message-heading').boundingClientRect()
    .select('.message-primary-inner').boundingClientRect()
    .select('.message-scroll').boundingClientRect()
    .selectAll('.message-collapse').boundingClientRect()
    .select('.message-page').boundingClientRect()
    .select('.message-nav').boundingClientRect()
    .exec((boxes: Array<{ height?: number } | Array<{ height?: number } | null> | null>) => {
      const [heading, inner, scroll, wrappers, page, nav] = boxes as [{ height?: number } | null, { height?: number } | null, { height?: number } | null, Array<{ height?: number } | null> | null, { top?: number } | null, { bottom?: number } | null];
      // This page's navigation row lives in #pageFixed: the chassis places the strong-reminder bar 8 below it (04 §4.5).
      if (!disposed && typeof page?.top === 'number' && typeof nav?.bottom === 'number') chassis.value?.reportPageNavRow(nav.bottom - page.top);
      const title = heading?.height, primary = inner?.height;
      if (!disposed && typeof title === 'number' && title > 0 && typeof primary === 'number' && primary > 0) headerHeights.value = { title, primary };
      if (!disposed && typeof scroll?.height === 'number' && Array.isArray(wrappers)) {
        scrollFrameHeight.value = scroll.height + wrappers.reduce((sum, box) => sum + (box?.height ?? 0), 0);
      }
    });
}
onMounted(measureHeader);
onResize(measureHeader);
watch([unreadLabel, sectionOptions, section, () => center.error, showClearRead], measureHeader);
let lastScrollInputAt = -Infinity;
// Until then a scroll the page made itself (the open card brought into view) is layout, not a header gesture.
let layoutScrollUntil = 0;
const listScrollTop = ref(0);
const revealOpen = shallowRef<{ id: string; generation: number; filter: Filter; cancelled: boolean } | null>(null);
// scroll-top only reacts to a changed value: when it is already 0, step through the tracked position first.
function scrollListToTop() {
  if (listScrollTop.value !== 0) { listScrollTop.value = 0; return; }
  const top = headerState.value.top;
  if (top <= 0) return;
  listScrollTop.value = top;
  void nextTick(() => { listScrollTop.value = 0; });
}
function cancelReveal() {
  if (revealOpen.value) revealOpen.value.cancelled = true;
  revealOpen.value = null;
}
function onScrollInput() { lastScrollInputAt = Date.now(); cancelReveal(); }
function onMessageScroll(event: { detail: { scrollTop: number; scrollHeight?: number } }) {
  const now = Date.now();
  const userInput = now - lastScrollInputAt < 160;
  const heights = headerHeights.value, frame = scrollFrameHeight.value, scrollHeight = event.detail.scrollHeight;
  // Notifications keep no list-end compensation (IMPLEMENTATION-NOTES 位置和留白 2): the header reads scroll positions
  // against the maximum its current layout allows, so the browser clamping scrollTop as the list grows is no back-swipe.
  const maxTop = section.value === 'notifications' && heights && frame > 0 && typeof scrollHeight === 'number'
    ? scrollHeight - (frame - (headerState.value.title ? heights.title : 0) - (headerState.value.primary ? heights.primary : 0))
    : Infinity;
  const layout = !userInput && now < layoutScrollUntil;
  headerState.value = advanceMessageHeader(headerState.value, event.detail.scrollTop, headerFocused.value || layout, now, userInput, maxTop);
}
function resetHeader() { headerState.value = createMessageHeaderState(); }
// The scroll view is redrawn per section: a new one starts at the top, not at a position set for the old one.
watch(section, () => { closeEarningDetail(); resetHeader(); listScrollTop.value = 0; preserveSectionInH5(); });
// The row goes away while it holds focus (cleared, nothing left to clear): focus moves to the checked category, on
// screen above the list, before the shared fallback can take a date heading off screen and scroll the list to it.
watch(showClearRead, visible => {
  if (visible || typeof document === 'undefined') return;
  const row = document.querySelector('.nx-chassis[data-page-visible="true"] .notification-clear');
  if (!row?.contains(document.activeElement)) return;
  void nextTick(() => {
    const active = document.activeElement;
    if (active && active !== document.body) return;
    document.querySelector<HTMLElement>('.nx-chassis[data-page-visible="true"] .message-filters [role="radio"][aria-checked="true"]')?.focus();
  });
});
// The row appearing makes the list 74px shorter. The notification the user just opened, if the row now cuts it, is
// scrolled just into view: the whole card when it fits, else its title and the start of its body (位置和留白 5). Only for
// the open whose read receipt brings the row: the user scrolling, switching category, leaving or opening a detail drops
// it, and so does the receipt landing without the row, so a later background read never moves the list.
watch(() => {
  const open = revealOpen.value;
  return open ? notifs.items.find(item => item.id === open.id)?.readAt ?? null : null;
}, readAt => {
  const open = revealOpen.value;
  if (readAt !== null && open) void nextTick(() => { if (revealOpen.value === open) revealOpen.value = null; });
});
watch(showClearRead, (visible, wasVisible) => {
  const id = expandedId.value;
  const proxy = headerInstance?.proxy;
  const open = revealOpen.value;
  if (!visible || wasVisible || !id || !open || open.id !== id || open.generation !== pageGeneration || open.filter !== filter.value
    || notifs.items.find(item => item.id === id)?.readAt == null || earningDetail.value || !proxy || typeof uni === 'undefined') return;
  const intent = captureIntent(), shownFilter = filter.value;
  void nextTick(() => uni.createSelectorQuery().in(proxy)
    .select('.message-scroll').boundingClientRect()
    .select('.notification-item--expanded .notification-card').boundingClientRect()
    .select('.notification-clear').boundingClientRect()
    .exec((boxes: Array<{ top?: number; bottom?: number } | null>) => {
      const [view, card, row] = boxes;
      // Scrolled on, switched category, left or opened a detail meanwhile: the old card is not chased.
      if (open.cancelled || !isCurrentIntent(intent) || expandedId.value !== id || filter.value !== shownFilter || earningDetail.value) return;
      if (view?.top === undefined || view.bottom === undefined || card?.top === undefined || card.bottom === undefined || row?.bottom === undefined) return;
      // The card was not on screen before the row came.
      if (card.top >= row.bottom || card.bottom <= view.top) return;
      // Fully visible ends at the fade's top edge, 12px above the scroll area's bottom.
      const delta = Math.min(card.bottom - (view.bottom - 12), card.top - view.top);
      if (delta <= 0) return;
      const target = headerState.value.top + delta;
      layoutScrollUntil = Date.now() + 300;
      // scroll-top only reacts to a changed value.
      listScrollTop.value = target === listScrollTop.value ? target + 1 : target;
    }));
});
// A clear that leaves less than a screen returns the list to the top (board 05a), instead of resting the few dozen px down
// that the space kept for the row made scrollable. Measured on the remaining cards, without that space.
watch(clearBusy, (busy, wasBusy) => {
  const proxy = headerInstance?.proxy;
  if (busy || !wasBusy || section.value !== 'notifications' || !proxy || typeof uni === 'undefined') return;
  const intent = captureIntent(), shownFilter = filter.value;
  void nextTick(() => uni.createSelectorQuery().in(proxy)
    .select('.message-scroll').boundingClientRect()
    .select('.notification-feed').boundingClientRect()
    .select('.notification-item--last').boundingClientRect()
    .exec((boxes: Array<{ top?: number; bottom?: number; height?: number } | null>) => {
      const [view, feed, last] = boxes;
      if (!isCurrentIntent(intent) || filter.value !== shownFilter || view?.height === undefined || feed?.top === undefined) return;
      const content = last?.bottom === undefined ? 0 : last.bottom - feed.top;
      if (content + 16 <= view.height) scrollListToTop();
    }));
});
watch(filter, value => {
  closeEarningDetail();
  expandedId.value = null;
  cancelReveal();
  // Another category starts at the top of its list.
  scrollListToTop();
  resetHeader();
  void notifs.selectCategory(value);
}, { immediate: true });
</script>

<style src="@/styles/message-center.css"></style>
<style scoped>
.message-page { bottom:0!important; }
.message-center .message-nav { position:relative; z-index:41; height:70px; margin:-7px -4px 0; }
.message-center .message-nav .message-icon-button { color:var(--v5-ink); }
.message-nav .message-icon-button > svg { position:relative; z-index:1; }
.message-nav :deep(.nx-liquid-glass) { background:linear-gradient(145deg,var(--ui-button-sheen),transparent 38%,transparent 66%,var(--ui-button-sheen)),color-mix(in srgb,var(--v5-ink) 7%,transparent); box-shadow:var(--ui-glass-edge-shadow); backdrop-filter:blur(12px) saturate(125%); }
:global([data-theme="light"] .message-center .message-nav .nx-liquid-glass) { background-color:color-mix(in srgb,var(--v5-surface) 78%,transparent); box-shadow:var(--v5-glass-shadow),var(--ui-glass-edge-shadow); }
.message-center .message-heading { padding:0 4px; }
.message-center .message-heading-row { min-height:44px; gap:10px; }
.message-center .message-title { font-size:var(--ui-type-page-title); line-height:var(--ui-type-page-title-lh); font-weight:var(--ui-type-page-title-weight); }
.message-center .message-subtitle { font-size:var(--ui-type-list-subtitle); line-height:var(--ui-type-list-subtitle-lh); font-weight:var(--ui-type-list-subtitle-weight); color:var(--v5-ink-3); gap:6px; }
.message-center .message-primary-inner { padding-top:12px; }
.message-center .message-primary { height:40px; box-sizing:border-box; padding:var(--v5-space-1); gap:var(--v5-space-1); }
.message-center .message-primary :deep(.nx-glass-track) { --v5-liquid-shadow:none; }
.message-center .message-primary :deep(.nx-glass-option) { min-height:32px; height:32px; padding:0 10px; gap:6px; font-size:var(--ui-type-segment); line-height:var(--ui-type-segment-lh); font-weight:var(--ui-type-segment-weight); }
.message-primary .message-status-dot { width:5px; height:5px; }
.message-filters :deep(.nx-liquid-glass--selection) { background:linear-gradient(145deg,var(--ui-button-sheen),transparent 38%,transparent 66%,var(--ui-button-sheen)),color-mix(in srgb,var(--v5-brand) 14%,transparent); box-shadow:var(--ui-glass-edge-shadow); backdrop-filter:blur(12px) saturate(125%); }
.message-filters :deep(.nx-liquid-glass--selection .nx-liquid-tint) { background:none; box-shadow:none; }
.message-filters :deep(.nx-liquid-glass--selection .nx-liquid-rim) { box-shadow:none; }
.message-filters :deep(.nx-liquid-glass--selection .nx-liquid-specular) { background:none; }
.message-option-label, .message-category-dot { position: relative; z-index: 1; }
.message-center .message-filters { align-self:flex-start; width:fit-content; max-width:100%; box-sizing:border-box; height:44px; min-height:44px; margin:6px 0 -6px; padding:6px 0; gap:var(--v5-space-1); border-radius:0; background:transparent; }
.message-center .message-filters :deep(.nx-glass-option) { min-height:32px; height:32px; padding:0 12px; gap:var(--v5-space-1); border:0; border-radius:var(--v5-radius-full); font-size:13px; line-height:18px; font-weight:500; }
.message-center .message-filters :deep(.nx-glass-option:not(.nx-glass-option--selected)) { color:var(--v5-ink-3); }
.message-category-dot { width:5px; height:5px; border-radius:50%; background:var(--ui-unread-dot); flex-shrink:0; align-self:center; }
.message-center .message-scroll--notifications { width:calc(100% + 32px); margin-inline:-16px; }
/* List end (04 §4.5): 16px above the 清空已读 row; without the row the list keeps the row's place (16 + 52 + --nx-tray-bottom),
   so the row coming or going moves nothing in the list. One flag swaps both in the same frame. */
.message-center .notification-feed { padding:0 16px calc(16px + 52px + var(--nx-tray-bottom)); }
.message-center .notification-feed--clear-bar { padding-bottom:16px; }
.message-center .notification-item { border:0; }
.message-center .notification-date { margin:var(--v5-space-5) 4px 8px; font-size:var(--ui-type-message-meta); line-height:var(--ui-type-message-meta-lh); font-weight:500; }
.message-center .notification-card { background:var(--v5-surface); }
.message-center .notification-row { padding:14px 16px; }
.message-center .notification-item--group-first .notification-card { border-top-left-radius:22px; border-top-right-radius:22px; }
.message-center .notification-item--group-last .notification-card { border-bottom-left-radius:22px; border-bottom-right-radius:22px; }
.message-center .notification-item:not(.notification-item--group-first) .notification-card { border-top:1px solid var(--v5-border); }
/* First-read placeholder: the loaded date heading, card, row and tile boxes with each text line on its role's line height,
   so a row is as tall as a loaded title-and-summary row in every tier; still neutral bars (03 §3.4, 07). */
.message-center .notification-skeleton { pointer-events:none; }
.message-center .notification-skeleton .notification-row { cursor:default; }
.message-center .notification-skeleton__tile { flex:none; align-self:center; width:32px; height:32px; border-radius:10px; background:color-mix(in srgb,var(--v5-ink) 8%,transparent); }
.message-center .notification-skeleton__line { display:flex; align-items:center; }
.message-center .notification-skeleton__line::before { content:""; height:10px; border-radius:999px; background:color-mix(in srgb,var(--v5-ink) 8%,transparent); }
.message-center .notification-skeleton__line--date { height:var(--ui-type-message-meta-lh); }
.message-center .notification-skeleton__line--date::before { width:48px; }
.message-center .notification-skeleton__line--title { height:var(--ui-type-message-title-lh); }
.message-center .notification-skeleton__line--title::before { width:45%; }
/* The preview holds one line (04 §4.5 标题和摘要各一行). */
.message-center .notification-skeleton__line--preview { height:var(--ui-type-message-preview-lh); margin-top:4px; }
.message-center .notification-skeleton__line--preview::before { width:70%; }
.message-center .notification-skeleton__line--time { height:var(--ui-type-message-meta-lh); }
.message-center .notification-skeleton__line--time::before { width:40px; }
/* The 32px list-row tile (NxIconTile s) sits centred on the row's two text lines so it stays quieter than the text. */
.message-center .notification-tile { margin:0; align-self:center; }
.notification-glyph { display:grid; place-items:center; }
.message-center .notification-tile :deep(svg) { width:16px; height:16px; }
/* 04 §4.5: title and summary one line each. 重要 always stays on the title line right after the title; a title that does
   not fit ends in an ellipsis instead (uni-app puts the words in an inner span, so the clip sits on it). Opened, the title
   shows in full and 重要 stays beside its first line. */
.message-center .notification-top { flex-wrap:nowrap; }
.message-center .notification-heading { flex-wrap:nowrap; align-items:flex-start; gap:var(--v5-space-2); }
.message-center .notification-title { flex:0 1 auto; overflow:hidden; }
.message-center .notification-title :deep(span) { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.message-center .notification-item--expanded .notification-title :deep(span) { white-space:normal; overflow-wrap:break-word; }
.message-center .notification-preview { -webkit-line-clamp:1; margin-top:4px; font-size:var(--ui-type-message-preview); line-height:var(--ui-type-message-preview-lh); }
.message-center .notification-meta { flex-direction:column; align-items:flex-end; gap:var(--v5-space-2); margin:0; }
.message-center .notification-time { font-size:var(--ui-type-message-meta); line-height:var(--ui-type-message-meta-lh); }
.message-center .notification-meta .message-status-dot { width:8px; height:8px; }
/* The expanded body starts on the title's text line (16 + 32 tile + 12); the action sits in the card footer (03 §3.1 P-67). */
.message-center .notification-detail { padding:0 16px 14px 60px; }
.message-center .notification-footer { margin-top:12px; }
/* Expanded, the body follows the title 4px below (01 §1.3) instead of under the 32px tile; the card keeps the tile's height.
   Neither the 44px row floor nor the time/unread column may stretch the title row: the column lies flat beside the time,
   and the 44px touch area moves to ::after, which reaches from the card top over the body's first line. */
.message-center .notification-card { position:relative; }
.message-center .notification-item--expanded .notification-row { padding-bottom:4px; min-height:0; }
.message-center .notification-item--expanded .notification-row::after { content:""; position:absolute; top:0; left:0; right:0; height:44px; }
.message-center .notification-item--expanded .notification-meta { flex-direction:row; align-items:center; min-height:0; }
/* Keyboard focus rings the whole card along its inner edge and corners: it holds the icon tile even where the expanded
   tile reaches below the title row, and neighbouring cards or the scroll edge cannot cover or clip it. */
.message-center .notification-row { border-radius:inherit; }
.message-center .notification-row:focus-visible { outline:none; }
.message-center .notification-row:focus-visible::before { content:""; position:absolute; inset:0; border-radius:inherit; box-shadow:inset 0 0 0 2px var(--v5-brand); pointer-events:none; }
@media (forced-colors: active) { .message-center .notification-row:focus-visible::before { box-shadow:none; outline:2px solid Highlight; outline-offset:-2px; } }
.message-center .notification-item--expanded .notification-tile { align-self:flex-start; margin-bottom:-32px; }
.message-center .notification-item--expanded .notification-card { min-height:60px; }
/* Earnings credited row (04.5, 10.1): each amount is the card figure in Montserrat and the success colour, its unit the
   auxiliary figure; an amount and its unit never split, a second amount wraps whole. */
.message-center .notification-amounts { display:flex; flex-wrap:wrap; align-items:baseline; column-gap:6px; min-width:0; }
.message-center .notification-amount { white-space:nowrap; color:var(--v5-success-ink); font:var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); font-variant-numeric:tabular-nums; }
.message-center .notification-amount__unit { color:var(--v5-ink-3); font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space:nowrap; }
.message-center .notification-amount__sep { color:var(--v5-ink-4); font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space:nowrap; }
.message-center .notification-earning-summary { margin-top:4px; }
/* The summary is one line (04 §4.5); what does not fit ends in an ellipsis (the row's label and the detail carry it in full). */
/* 清空已读 (04 §4.5, 03 §3.1 page-bottom reverse row): 52px below the list (8px of page floor, then the 44px target), no fill,
   line or blur; the target's bottom sits on --nx-tray-bottom with the nav pill and the bottom bar. The page pads 16px each
   side and the notification scroll view bleeds past it, so the row does too. */
.message-center .notification-clear { position:relative; flex:none; display:flex; align-items:center; justify-content:center; box-sizing:border-box; height:52px; padding-top:8px; margin:0 -16px var(--nx-tray-bottom); }
/* A 12px still fade over the scroll area's last 12px (page floor at the bottom): cards cut by the edge fade out. It takes
   no layout and no taps, and goes with the row. */
.message-center .notification-clear::before { content:""; position:absolute; left:0; right:0; bottom:100%; height:12px; background:linear-gradient(to bottom, transparent, var(--v5-bg)); pointer-events:none; }
@media (forced-colors: active) { .message-center .notification-clear::before { display:none; } }
:global([data-theme="light"] .message-center .notification-card) { box-shadow:var(--v5-glass-shadow); }
</style>
