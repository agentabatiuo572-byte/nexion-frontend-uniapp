<template>
  <AppChassis ref="chassis" class="message-chassis" active="me" fixed-nav-row>
    <template #pageFixed="{ top, navRowGap }">
      <view class="message-center message-page" @click="onPageBackgroundClick">
        <!-- Unified frosted backdrop behind status bar + nav row once scrolled (04 §4.5). -->
        <view
          class="message-nav-frost"
          :class="{ 'message-nav-frost--visible': scrolled }"
          :style="{ height: `${top + 56}px` }"
          aria-hidden="true"
        />

        <!-- Top navigation row: Back · centered Title · Clear unread (broom) + Settings (gear).
             Placed before the scroller so keyboard Tab and screen readers reach header controls first (07 §7.2). -->
        <view class="message-nav" :style="{ top: `${top}px` }">
          <view class="message-nav__side">
            <view
              class="message-nav-btn nx-design-glass"
              role="button"
              tabindex="0"
              :aria-label="t.profile.back"
              @click.stop="navBack('/pages/me/me')"
              @keydown.enter.stop.prevent="navBack('/pages/me/me')"
              @keydown.space.stop.prevent="navBack('/pages/me/me')"
            >
              <LiquidGlass :radius="22" tone="navigation" rendering="frosted" />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 6-6 6 6 6" />
              </svg>
            </view>
          </view>

          <view class="message-nav__title" role="heading" aria-level="1">
            <text>{{ navTitle }}</text>
          </view>

          <view class="message-nav__side message-nav__side--end">
            <view
              ref="clearUnreadBtn"
              class="message-nav-btn nx-design-glass"
              role="button"
              :tabindex="clearUnreadDisabled || clearUnreadBusy ? -1 : 0"
              :aria-label="clearUnreadBusy ? t.wallet.processing : centerCopy.clearUnread"
              :aria-disabled="clearUnreadDisabled"
              :aria-busy="clearUnreadBusy"
              @click.stop="onClearUnreadClick"
              @keydown.enter.stop.prevent="onClearUnreadClick"
              @keydown.space.stop.prevent="onClearUnreadClick"
            >
              <LiquidGlass :radius="22" tone="navigation" rendering="frosted" />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m16 22-1-4" />
                <path d="M19 13.99a1 1 0 0 0 1-1V12a2 2 0 0 0-2-2h-3a1 1 0 0 1-1-1V4a2 2 0 0 0-4 0v5a1 1 0 0 1-1 1H6a2 2 0 0 0-2 2v.99a1 1 0 0 0 1 1" />
                <path d="M5 14h14l1.973 6.767A1 1 0 0 1 20 22H4a1 1 0 0 1-.973-1.233z" />
                <path d="m8 22 1-4" />
              </svg>
              <view v-if="clearUnreadBusy" class="message-nav__spinner" aria-hidden="true" />
            </view>

            <view
              ref="settingsBtn"
              class="message-nav-btn nx-design-glass"
              role="button"
              tabindex="0"
              :aria-label="t.notifs.preferences"
              @click.stop="openPreferences"
              @keydown.enter.stop.prevent="openPreferences"
              @keydown.space.stop.prevent="openPreferences"
            >
              <LiquidGlass :radius="22" tone="navigation" rendering="frosted" />
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </view>
          </view>
        </view>

        <!-- Scrollable unified feed: runs underneath the status bar and nav row so the frosted bar blurs it (P-039). -->
        <view
          ref="scrollEl"
          class="message-scroll"
          data-chassis-pull-scroll
          @scroll="onMessageScroll"
        >
          <NxRefresher />
          <view
            class="message-feed nx-reminder-yield"
            :class="{ 'message-feed--page-state': showPageFailed }"
            :style="{ paddingTop: `${top + 56 + 8 + navRowGap}px` }"
            :aria-busy="feedBusy"
          >
            <!-- Whole-page cold failure: both sources failed without data, or notifications failed while service is omitted (03 §3.5.2). -->
            <view
              v-if="showPageFailed"
              data-testid="message-page-error"
              class="message-page-state"
              role="alert"
            >
              <text id="message-page-result" class="message-state__text" tabindex="-1">{{ centerCopy.pageLoadFailed }}</text>
              <view
                class="nx-card-recovery-action nx-card-recovery-action--quiet message-reload-btn"
                role="button"
                :tabindex="pageReloadBusy || pageReloadCooling ? -1 : 0"
                :aria-disabled="pageReloadBusy || pageReloadCooling"
                :aria-busy="pageReloadBusy"
                :aria-label="pageReloadBusy ? t.wallet.processing : t.ui.reload"
                :aria-describedby="pageReloadCooling ? 'message-page-cooling' : undefined"
                @click.stop="retryPage"
                @keydown.enter.stop.prevent="retryPage"
                @keydown.space.stop.prevent="retryPage"
              >
                <text class="message-state__label">{{ t.ui.reload }}</text>
                <view v-if="pageReloadBusy" class="message-state__spinner" aria-hidden="true" />
              </view>
              <text v-if="pageReloadCooling" id="message-page-cooling" class="message-state__note">{{ t.ui.refreshFailed }}</text>
            </view>

            <template v-else>
              <!-- Pinned Service card (04 §4.5): omitted cleanly when empty and advisor is disabled. -->
              <view
                v-if="serviceCardMode === 'skeleton'"
                class="message-card"
              >
                <!-- Static first-load / single-source failure placeholder (2 rows, 03 §3.4). -->
                <view
                  class="message-skeleton"
                  role="status"
                  aria-live="polite"
                  data-placeholder="service"
                >
                  <text class="nx-sr-only">{{ t.help.loadingMore }}</text>
                  <view v-for="n in 2" :key="n" class="message-cell" aria-hidden="true">
                    <view class="message-row message-row--skeleton">
                      <view class="message-skeleton__avatar" />
                      <view class="message-body">
                        <view class="message-skeleton__line message-skeleton__line--title" />
                        <view class="message-skeleton__line message-skeleton__line--preview" />
                      </view>
                      <view class="message-meta">
                        <view class="message-skeleton__line message-skeleton__line--time" />
                      </view>
                    </view>
                  </view>
                </view>
              </view>

              <!-- Service denied without rows: single centered sentence inside its card, no reload button. -->
              <view
                v-else-if="serviceCardMode === 'denied'"
                class="message-card"
              >
                <view
                  data-testid="service-denied"
                  class="message-card-state"
                  role="alert"
                >
                  <text id="service-result" class="message-state__text" tabindex="-1">{{ serviceDenialText }}</text>
                </view>
              </view>

              <!-- Active service rows (advisor + online support). -->
              <view
                v-else-if="serviceCardMode === 'rows'"
                class="message-card"
                role="list"
                :aria-label="centerCopy.serviceCardLabel"
              >
                <view v-for="row in serviceRows" :key="row.key" class="message-cell" role="listitem">
                  <ConversationSwipeRow
                    :label="row.title"
                    :actions="serviceSwipeActions(row)"
                    :open="openedSwipeKey === row.key"
                    :busy="isServiceRowBusy(row)"
                    @swipe-start="onRowSwipeStart(row.key)"
                    @update:open="onRowSwipeToggle(row.key, $event)"
                    @action="onServiceSwipeAction(row, $event)"
                  >
                    <view
                      class="message-row"
                      role="button"
                      tabindex="0"
                      :aria-label="serviceRowAriaLabel(row)"
                      @click.stop="openServiceRow(row)"
                      @keydown.enter.stop.prevent="openServiceRow(row)"
                      @keydown.space.stop.prevent="openServiceRow(row)"
                    >
                      <image
                        v-if="servicePhotoUrl(row)"
                        class="service-avatar-img"
                        :class="{ 'service-avatar-img--light': theme.resolved === 'light' }"
                        :src="servicePhotoUrl(row)!"
                        mode="aspectFill"
                        aria-hidden="true"
                        @error="onAdvisorPhotoError(row)"
                      />
                      <SupportAvatar
                        v-else-if="row.advisorVisual"
                        class="service-avatar-cartoon"
                        :size="32"
                        :appearance="theme.resolved"
                        aria-hidden="true"
                      />
                      <view v-else class="service-avatar-icon nx-home-arrow" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
                          <path d="M21 16a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM3 16a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2z" />
                        </svg>
                      </view>

                      <view class="message-body">
                        <view class="message-top">
                          <view class="message-heading">
                            <text class="message-title">{{ row.title }}</text>
                          </view>
                        </view>
                        <text v-if="row.summary" class="message-preview">{{ row.summary }}</text>
                      </view>

                      <view v-if="rowTime(row.ts) || row.unread === null || row.unread > 0" class="message-meta">
                        <text v-if="rowTime(row.ts)" class="message-time">{{ rowTime(row.ts) }}</text>
                        <text v-if="row.unread === null" class="service-unread-unknown">—</text>
                        <view v-else-if="row.unread > 0" class="service-unread">
                          <text>{{ formatUnreadBadge(row.unread) }}</text>
                        </view>
                      </view>
                    </view>
                  </ConversationSwipeRow>
                </view>
              </view>

              <!-- Notification section (04 §4.5): flat reverse-chronological card, or skeleton / denied / empty / more-to-check. -->
              <view
                v-if="noticeSectionMode === 'skeleton'"
                class="message-card"
              >
                <view
                  class="message-skeleton"
                  role="status"
                  aria-live="polite"
                  data-placeholder="notifications"
                >
                  <text class="nx-sr-only">{{ t.help.loadingMore }}</text>
                  <view v-for="n in 5" :key="n" class="message-cell" aria-hidden="true">
                    <view class="message-row message-row--skeleton">
                      <view class="message-skeleton__tile" />
                      <view class="message-body">
                        <view class="message-skeleton__line message-skeleton__line--title" />
                        <view class="message-skeleton__line message-skeleton__line--preview" />
                      </view>
                      <view class="message-meta">
                        <view class="message-skeleton__line message-skeleton__line--time" />
                      </view>
                    </view>
                  </view>
                </view>
              </view>

              <view
                v-else-if="noticeSectionMode === 'denied'"
                data-testid="notification-error"
                class="message-card"
              >
                <view class="message-card-state" role="alert">
                  <text id="notification-result" class="message-state__text" tabindex="-1">{{ notifsDenialText }}</text>
                  <NxButton
                    variant="link"
                    size="small"
                    icon="chevron-right"
                    :label="t.help.contactSupport"
                    @click="navTo('/pages/me/support')"
                  />
                </view>
              </view>

              <EmptyState
                v-else-if="noticeSectionMode === 'empty'"
                class="message-empty"
                kind="empty-list"
                :title="t.notifs.emptyAllTitle"
                :desc="t.notifs.emptyBody"
              />

              <view
                v-else-if="noticeSectionMode === 'rows'"
                class="message-card"
                role="list"
                :aria-label="t.notifs.notificationsTab"
              >
                <view
                  v-for="row in notificationRows"
                  :key="row.key"
                  class="message-cell"
                  :class="{ 'message-cell--expanded': expandedId === row.notification.id }"
                  role="listitem"
                >
                  <ConversationSwipeRow
                    :label="noticeAriaLabel(row.notification)"
                    :actions="noticeSwipeActions(row)"
                    :open="openedSwipeKey === row.key"
                    :busy="deletingNoticeId === row.notification.id"
                    @swipe-start="onRowSwipeStart(row.key)"
                    @update:open="onRowSwipeToggle(row.key, $event)"
                    @action="onNoticeSwipeAction(row, $event)"
                  >
                    <view class="notification-shell">
                      <view
                        class="message-row notification-row"
                        role="button"
                        tabindex="0"
                        :aria-label="noticeAriaLabel(row.notification)"
                        :aria-haspopup="row.notification.earning ? 'dialog' : undefined"
                        :aria-expanded="row.notification.earning || directNotice(row.notification) ? undefined : expandedId === row.notification.id"
                        @click.stop="toggle(row.notification)"
                        @keydown.enter.stop.prevent="toggle(row.notification)"
                        @keydown.space.stop.prevent="toggle(row.notification)"
                      >
                        <NxIconTile class="notification-tile" :tone="CATEGORY_TONES[notificationCategory(row.notification)]" size="s">
                          <view class="notification-glyph" v-html="kindIcon(row.notification)" />
                        </NxIconTile>

                        <!-- Earnings credited (04 §4.5): Montserrat amounts on line 1, summary on line 2. -->
                        <view v-if="row.notification.earning" class="message-body">
                          <view class="notification-amounts">
                            <view class="notification-amounts__list">
                              <view
                                v-for="(amount, ai) in earningAmounts(row.notification.earning)"
                                :key="amount.unit"
                                class="notification-amount-item"
                                :class="{ 'notification-amount-item--sep': ai > 0 }"
                              >
                                <view v-if="ai > 0" class="notification-amount__sep" aria-hidden="true" />
                                <text class="notification-amount">{{ amount.sign }}{{ amountsHidden ? '••••' : amount.value }}&nbsp;<text class="notification-amount__unit">{{ amount.unit }}</text></text>
                              </view>
                            </view>
                          </view>
                          <text class="message-preview notification-earning-summary">
                            <template v-for="(part, pi) in earningSummary(row.notification.earning)" :key="pi">
                              <text v-if="pi">&nbsp;· </text>
                              <text :class="{ 'notification-earning-device': part.device }">{{ part.text }}</text>
                            </template>
                          </text>
                        </view>

                        <!-- Standard notification row -->
                        <view v-else class="message-body">
                          <view class="message-top">
                            <view class="message-heading">
                              <text class="message-title">{{ keepUnits(platformDisplayText(row.notification.title)) }}</text>
                              <text v-if="row.notification.priority === 'critical' || row.notification.priority === 'high'" class="notification-important">{{ t.notifs.important }}</text>
                            </view>
                          </view>
                          <text v-if="row.notification.body && expandedId !== row.notification.id" class="message-preview" :class="{ 'message-preview--full': fullPreview(row.notification) }">{{ keepUnits(platformDisplayText(row.notification.body)) }}</text>
                        </view>

                        <view class="message-meta">
                          <text class="message-time">{{ rowTime(row.notification.ts) }}</text>
                          <view v-if="row.unread === 1" class="message-status-dot" aria-hidden="true" />
                        </view>
                      </view>

                      <!-- Expanded notification body + footer action -->
                      <view v-if="!row.notification.earning && expandedId === row.notification.id" class="notification-detail">
                        <text v-if="row.notification.body" class="notification-body">{{ keepUnits(platformDisplayText(row.notification.body)) }}</text>
                        <view v-if="hasNoticeAction(row.notification)" class="nx-card-footer notification-footer">
                          <view
                            class="nx-card-action"
                            role="button"
                            tabindex="0"
                            :aria-label="platformDisplayText(row.notification.ctaLabel || t.me.open)"
                            @click.stop="onTap(row.notification)"
                            @keydown.enter.stop.prevent="onTap(row.notification)"
                            @keydown.space.stop.prevent="onTap(row.notification)"
                          >
                            <text>{{ platformDisplayText(row.notification.ctaLabel || t.me.open) }}</text>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                              <path d="M4 12h16m-6-6 6 6-6 6" />
                            </svg>
                          </view>
                        </view>
                      </view>
                    </view>
                  </ConversationSwipeRow>
                </view>
              </view>

              <!-- Load more button below notification card when cursor exists and notifications are not failed/denied. -->
              <view v-if="showLoadMore" class="message-more">
                <NxButton
                  variant="text"
                  size="small"
                  :label="t.notifs.loadMore"
                  :busy="notifs.loadingMore"
                  :busy-label="t.help.loadingMore"
                  :disabled="notifs.loading"
                  @click="loadMoreNotifications"
                />
              </view>
            </template>
          </view>
        </view>
      </view>

      <ReceiptModal
        :receipt="earningDetail?.receipt ?? null"
        :state="earningDetail ? earningDetail.state : 'ready'"
        :title="earningCopy.detailTitle"
        :credited-amount="earningDetail?.earning"
        :view-all-label="earningCopy.viewAll"
        @view-all="viewAllEarnings"
        @close="earningDetail = null"
      />
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { onHide, onLoad, onResize, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxRefresher from "@/components/nx-refresher.vue";
import EmptyState from "@/components/empty-state.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import ReceiptModal from "@/components/me/receipt-modal.vue";
import ConversationSwipeRow, { type SwipeAction } from "@/components/support/conversation-swipe-row.vue";
import SupportAvatar from "@/components/support/support-avatar.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import { ApiError } from "@/api/errors";
import type { NotificationEarning } from "@/api/notification-api";
import { apiClient, remoteApiEnabled, taskAssignmentApi } from "@/api/runtime";
import type { CanonicalComputeReceipt } from "@/api/task-assignment-api";
import { useAdvisorAvatars } from "@/composables/use-advisor-avatars";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { useConversationDelete } from "@/composables/use-conversation-delete";
import { useHeaderSystemBack } from "@/composables/use-dialog-a11y";
import { useMessageCenterRows, type MessageCenterRow } from "@/composables/use-message-center-rows";
import { useNow } from "@/composables/use-now";
import { uiLocale } from "@/i18n";
import { earningCreditCopy } from "@/i18n/earning-credit";
import { dateLocale, fmt } from "@/i18n/format";
import { messageCenterCopy } from "@/i18n/message-center";
import { useT } from "@/i18n/use-t";
import { hasVisiblePullRefresh, registerActivePageRefresh } from "@/lib/active-page-refresh";
import { creditedAmounts } from "@/lib/amount-display";
import { platformDisplayText } from "@/lib/brand-copy";
import { formatMessageListTime } from "@/lib/display-date";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { notificationCategory, type NotificationCategory } from "@/lib/notification-category";
import { isDirectNotificationSummary } from "@/lib/notification-summary";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { genesisShowcaseRouteUnavailable, navBack, navTo, takeNavigationQuery } from "@/lib/route";
import { formatUnreadBadge } from "@/lib/unread-badge";
import { workloadLabel } from "@/lib/workload-label";
import { useApp } from "@/store/app";
import { useConversations } from "@/store/conversations";
import { useDataVisibility } from "@/store/data-visibility";
import { useGenesisConfig } from "@/store/genesis-config";
import { useLocaleStore } from "@/store/locale";
import { useMessageDrawer } from "@/store/message-drawer";
import { EARNING_NOTIFICATION_REMOVED, useNotifications, type Notification } from "@/store/notifications";
import { useImportantNotice } from "@/store/important-notice";
import { useTheme } from "@/store/theme";
import { confirm, toast, useUI } from "@/store/ui";

type ServiceRow = Extract<MessageCenterRow, { kind: "service" }>;
type NoticeRow = Extract<MessageCenterRow, { kind: "notification" }>;

const t = useT();
const locale = useLocaleStore();
const theme = useTheme();
const app = useApp();
const ui = useUI();
const notifs = useNotifications();
const importantNotice = useImportantNotice();
const conversations = useConversations();
const center = useMessageDrawer();
const genesisCfg = useGenesisConfig();
const dataVisibility = useDataVisibility();
const serviceDelete = useConversationDelete();
const { rows: allRows, advisorEntryPending } = useMessageCenterRows();
const nowClock = useNow();

const centerCopy = computed(() => messageCenterCopy[uiLocale(locale.code)]);
// Title count sums the reading-unread of the trusted sides, the same sides the broom clears (04 §4.5).
const navTitle = computed(() => {
  const n = (notifs.unreadAvailable ? notifs.unread : 0) + (conversations.unreadAvailable ? center.serviceUnread : 0);
  return n > 0 ? fmt(centerCopy.value.titleUnread, { n: n > 99 ? "99+" : String(n) }) : t.value.notifs.drawerTitle;
});
const earningCopy = computed(() => earningCreditCopy[uiLocale(locale.code)]);
// Hidden amounts mask only the digits on these rows; units stay (03.10). The detail sheet is not masked.
const amountsHidden = computed(() => dataVisibility.hidden);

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

onLoad(() => {
  // Consume older notification deep links without selecting a partition or filter.
  takeNavigationQuery("/pages/me/notifications");
});

// ── Split unified rows into pinned service card and notification card ──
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
const notifsFirstReadDue = computed(() =>
  remoteApiEnabled ? (!notifs.hasRemoteSnapshot && !notifs.readError) : (notifs.loading && notificationRows.value.length === 0),
);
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
  if (serviceFailedHeld.value && !serviceCooling.value) {
    void clearedAdvisorRecovery.retry();
    void refreshHealthyService();
  }
}

// ── Auto-recovery for both sources ──
const repeatWithoutPull = { repeatMs: 30_000, repeatWhile: () => !hasVisiblePullRefresh(), quiet: true };
const notificationRecovery = useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => remoteApiEnabled && notifs.readRetryable,
  retry: () => notifs.loading ? Promise.resolve() : notifs.refreshRemote(undefined, () => pageVisible.value),
  retryNotBefore: () => notifs.retryNotBefore(),
  ...repeatWithoutPull,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.inboxRetryable && !conversations.loading,
  retry: () => conversations.refresh(() => pageVisible.value),
  retryNotBefore: conversations.inboxRetryNotBefore,
  ...repeatWithoutPull,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.categoryRetryable && !conversations.categoryLoading,
  retry: () => conversations.refreshCategories(() => pageVisible.value),
  retryNotBefore: conversations.categoryRetryNotBefore,
  ...repeatWithoutPull,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => conversations.advisorRetryable && !conversations.advisorLoading,
  retry: () => conversations.refreshAdvisor(),
  retryNotBefore: conversations.advisorRetryNotBefore,
  pullManagedByPage: true,
});
const activeClearedAdvisorLookup = () => !disposed && pageVisible.value && foregroundReadAllowed();
const clearedAdvisorRecovery = useAutoRecovery({
  active: () => pageVisible.value,
  failed: () => {
    const id = conversations.clearedAdvisorLookupId;
    return !!id && conversations.detailFailed[id] !== false;
  },
  denied: () => {
    const id = conversations.clearedAdvisorLookupId;
    return !!id && !!conversations.detailDenials[id];
  },
  retry: () => conversations.readClearedUnassignedAdvisor(activeClearedAdvisorLookup),
  retryOnPullOrReconnect: () => conversations.readClearedUnassignedAdvisor(activeClearedAdvisorLookup, true),
  retryNotBefore: () => conversations.detailRetryNotBefore(conversations.clearedAdvisorLookupId ?? ""),
  repeatMs: 30_000,
  pullManagedByPage: true,
});
watch(() => conversations.clearedAdvisorLookupId, id => {
  if (id) void clearedAdvisorRecovery.retry();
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

const advisorPhotos = useAdvisorAvatars(() => serviceRows.value.map(row => row.avatar), () => pageVisible.value);
function servicePhotoUrl(row: ServiceRow) { return advisorPhotos.source(row.avatar); }
function onAdvisorPhotoError(row: ServiceRow) { advisorPhotos.reject(row.avatar); }

function rowTime(ts: number | null): string {
  return formatMessageListTime(ts, dateLocale(), t.value.notifs.yesterday, nowClock.value * 1_000);
}

function serviceRowAriaLabel(row: ServiceRow): string {
  if (row.unread !== null && row.unread > 0) {
    return `${row.title} · ${fmt(t.value.notifs.unreadCount, { n: row.unread })}`;
  }
  return row.title;
}

const CATEGORY_TONES = { finance: "success", device: "device", team: "coral", rewards: "amber", system: "purple" } as const;
const categoryIcons: Record<NotificationCategory, string> = {
  finance: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 14h.01"/>',
  device: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  rewards: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v9H5v-9M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>',
  system: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
};
function keepUnits(text: string) { return text.replace(/(\d) (USDT|UVT|VND)\b/g, "$1\u00a0$2"); }
function kindIcon(n: Notification) { return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${categoryIcons[notificationCategory(n)]}</svg>`; }

function earningAmounts(earning: NotificationEarning) { return creditedAmounts(earning.usdt, earning.uvt); }
function earningSummary(earning: NotificationEarning) {
  return [
    { text: earningCopy.value.credited, device: false },
    ...(earning.deviceName ? [{ text: earning.deviceName, device: true }] : []),
    ...(earning.taskClass ? [{ text: workloadLabel(t.value, earning.taskClass), device: false }] : []),
  ];
}
function earningRowLabel(earning: NotificationEarning) {
  const amounts = earningAmounts(earning).map(({ sign, value, unit }) => `${sign}${amountsHidden.value ? "••••" : value}\u00a0${unit}`).join(" · ");
  return `${amounts}, ${earningSummary(earning).map(part => part.text).join(" · ")}`;
}
function noticeAriaLabel(n: Notification) {
  return n.earning ? earningRowLabel(n.earning) : platformDisplayText(n.title);
}
function noticeConfirmTitle(n: Notification) {
  if (!n.earning) return platformDisplayText(n.title);
  if (amountsHidden.value) return earningCopy.value.credited;
  return earningAmounts(n.earning).map(({ sign, value, unit }) => `${sign}${value}\u00a0${unit}`).join(" · ");
}

function hasNoticeAction(n: Notification) {
  return !!n.ctaHref && !genesisShowcaseRouteUnavailable(n.ctaHref);
}
function directNotice(n: Notification) {
  return hasNoticeAction(n) && isDirectNotificationSummary(n.body, n.rawKind, n.ctaHref);
}
// Expiry reminders open the device directly, so the list row is the only place their deadline is read.
function fullPreview(n: Notification) {
  return n.rawKind === "device_expiry" && directNotice(n);
}

// ── Swipe row state and actions ──
const openedSwipeKey = ref("");
const markingServiceKeys = ref<Record<string, boolean>>({});
const deletingNoticeId = ref<string | null>(null);
let confirmingNotice: ReturnType<typeof captureIntent> | null = null;
const expandedId = ref<string | null>(null);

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

function serviceSwipeActions(row: ServiceRow): SwipeAction[] {
  const actions: SwipeAction[] = [];
  if (row.canMarkRead) {
    actions.push({ key: "read", label: t.value.notifs.swipeRead, ariaLabel: centerCopy.value.markReadAria, tone: "brand", icon: "check" });
  }
  if (row.canDelete && row.conversationId) {
    actions.push({ key: "delete", label: t.value.notifs.swipeDelete, tone: "danger", icon: "trash" });
  }
  return actions;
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

function noticeSwipeActions(row: NoticeRow): SwipeAction[] {
  const actions: SwipeAction[] = [];
  if (row.canMarkRead) {
    actions.push({ key: "read", label: t.value.notifs.swipeRead, ariaLabel: centerCopy.value.markReadAria, tone: "brand", icon: "check" });
  }
  if (row.canDelete) {
    actions.push({ key: "delete", label: t.value.notifs.swipeDelete, tone: "danger", icon: "trash" });
  }
  return actions;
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
        focusAfterRemoval();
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

function focusAfterRemoval() {
  if (typeof document === "undefined") return;
  void nextTick(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    document.querySelector<HTMLElement>('.nx-chassis[data-page-visible="true"] .message-nav-btn')?.focus({ preventScroll: true });
  });
}

// ── Top bar Clear Unread (broom) action ──
const clearUnreadBtn = ref<{ $el?: HTMLElement } | HTMLElement | null>(null);
const settingsBtn = ref<{ $el?: HTMLElement } | HTMLElement | null>(null);
let clearConfirmIntent: ReturnType<typeof captureIntent> | null = null;
const clearUnreadBusy = computed(() => center.clearingUnread);
const clearUnreadDisabled = computed(() => !clearUnreadBusy.value && !center.canClearUnread);

function domElement(target: { $el?: HTMLElement } | HTMLElement | null): HTMLElement | null {
  if (typeof HTMLElement === "undefined" || !target) return null;
  if ("$el" in target && target.$el instanceof HTMLElement) return target.$el;
  return target instanceof HTMLElement ? target : null;
}

function handoffClearUnreadFocus(intent: ReturnType<typeof captureIntent>) {
  if (typeof document === "undefined") return;
  void nextTick(() => {
    if (!isCurrentIntent(intent) || !clearUnreadDisabled.value) return;
    const broom = domElement(clearUnreadBtn.value);
    const active = document.activeElement;
    if (!broom || !active || (active !== broom && !broom.contains(active))) return;
    domElement(settingsBtn.value)?.focus({ preventScroll: true });
  });
}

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
    if (isCurrentIntent(intent)) handoffClearUnreadFocus(intent);
  } finally {
    if (clearConfirmIntent === intent) clearConfirmIntent = null;
  }
}

function openPreferences() {
  closeOpenSwipe();
  navTo("/pages/me/preferences");
}

// ── Row tap actions ──
function openServiceRow(row: ServiceRow) {
  if (openedSwipeKey.value) { closeOpenSwipe(); return; }
  navTo(row.route);
}

let noticeTap = 0;
async function toggle(n: Notification) {
  if (openedSwipeKey.value) { closeOpenSwipe(); return; }
  const tap = ++noticeTap;
  const opening = expandedId.value !== n.id;
  if (n.noticeNo) {
    if (!opening) { expandedId.value = null; return; }
    const intent = captureIntent();
    const language = locale.code;
    const current = () => tap === noticeTap && isCurrentIntent(intent) && language === locale.code
      && notifs.items.some(item => item.id === n.id && item.noticeNo === n.noticeNo);
    await notifs.markRead(n.id);
    if (!current()) return;
    const opened = await importantNotice.openFromNotification(n.noticeNo, current);
    if (current()) expandedId.value = opened ? null : n.id;
    return;
  }
  if (n.earning) { void openEarningDetail(n, n.earning); return; }
  if (directNotice(n)) { void onTap(n); return; }
  void notifs.markRead(n.id);
  expandedId.value = opening ? n.id : null;
}

async function onTap(n: Notification) {
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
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
}

async function loadMoreNotifications() {
  closeOpenSwipe();
  const intent = captureIntent();
  if (!isCurrentIntent(intent)) return;
  if (await notifs.loadMoreRemote() === false && isCurrentIntent(intent)) toast.error(t.value.ui.loadMoreFailed);
}

// Clear Unread handles its returned result. Other notification commands publish their own error.
watch(() => notifs.commandError, error => {
  if (!error || !pageVisible.value) return;
  if (error === EARNING_NOTIFICATION_REMOVED) toast.info(earningCopy.value.removed);
  else toast.error(t.value.notifs.updateFailed);
}, { flush: "sync" });

// ── Earning receipt detail flow (retained) ──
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
    const unavailable = cause instanceof ApiError && (cause.status === 404 || cause.status === 403
      || (cause.kind === "business" && (cause.code === 404 || cause.code === 403 || cause.message === "TASK_RECEIPT_UNAVAILABLE")));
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
  if (!isCurrentIntent(intent) || pendingEarningAction || earningDetail.value) return;
  pendingEarningAction = intent;
  try {
    const route = await notifs.recordCta(n.id, earning.receiptNo);
    if (!route || !isCurrentIntent(intent)) return;
    closeOpenSwipe();
    earningDetail.value = { notificationId: n.id, earning, state: "loading", receipt: null };
    void readEarningDetail().catch(() => { /* The failed state starts read recovery. */ });
  } finally {
    if (pendingEarningAction === intent) pendingEarningAction = null;
  }
}

// ── Scroll tracking, frosted nav trigger, and return scroll restoration ──
const scrollEl = ref<{ $el?: HTMLElement } | HTMLElement | null>(null);
const scrolled = ref(false);

function messageScroller(): HTMLElement | undefined {
  if (typeof HTMLElement === "undefined") return undefined;
  const node = scrollEl.value;
  if (node && "$el" in node && node.$el instanceof HTMLElement) return node.$el;
  if (node instanceof HTMLElement) return node;
  if (typeof document === "undefined") return undefined;
  return document.querySelector<HTMLElement>('.nx-chassis[data-page-visible="true"] .message-scroll') ?? undefined;
}

function onMessageScroll(event: Event) {
  const target = event.target as { scrollTop?: number } | null;
  const top = typeof target?.scrollTop === "number" ? target.scrollTop : (messageScroller()?.scrollTop ?? 0);
  scrolled.value = top > 2;
  if (openedSwipeKey.value) openedSwipeKey.value = "";
}

function viewAllEarnings() {
  const scrollTop = messageScroller()?.scrollTop;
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
    const scroller = messageScroller();
    if (scroller) {
      scroller.scrollTop = scrollTop;
      scrolled.value = scrollTop > 2;
    }
  }));
}

// ── Focus landing when a source turns into a refusal ──
function landFocusOnResult(elementId: string, scopeSelector: string) {
  if (typeof document === "undefined") return;
  const focused = document.activeElement;
  if (focused !== document.body && !(focused instanceof HTMLElement && focused.closest(scopeSelector))) return;
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== focused) return;
    if (focused !== document.body && focused?.isConnected && active === focused) {
      if (++tries < 20) setTimeout(land, 50);
      return;
    }
    document.getElementById(elementId)?.focus({ preventScroll: true });
  };
  void nextTick(land);
}

watch(() => notifs.readDenial, (denial, was) => {
  if (!denial || was) return;
  earningDetail.value = null;
  expandedId.value = null;
  closeOpenSwipe();
  landFocusOnResult("notification-result", ".message-feed");
}, { flush: "sync" });

watch(serviceDenied, (denied, was) => {
  if (!denied || was) return;
  closeOpenSwipe();
  landFocusOnResult("service-result", ".message-feed");
}, { flush: "sync" });

// ── Report nav row height to AppChassis so StrongReminderBar sits 8px below it ──
useHeaderSystemBack(() => () => navBack("/pages/me/me"));
const instance = getCurrentInstance();
const chassis = ref<{ reportPageNavRow: (bottom: number) => void } | null>(null);

async function reportNavRow() {
  await nextTick();
  if (disposed || typeof uni === "undefined" || typeof uni.createSelectorQuery !== "function" || !instance?.proxy) return;
  uni.createSelectorQuery().in(instance.proxy)
    .select(".message-nav").boundingClientRect()
    .exec((boxes: Array<{ height?: number } | null>) => {
      const nav = boxes[0];
      if (!disposed && typeof nav?.height === "number" && nav.height > 0) {
        chassis.value?.reportPageNavRow(nav.height);
      }
    });
}
onMounted(reportNavRow);
onResize(reportNavRow);

// ── Lifecycle & account rebind resets ──
let releaseActiveRefresh = () => {};

function invalidatePendingIntents() {
  pageGeneration += 1;
  clearConfirmIntent = null;
  confirmingNotice = null;
  deletingNoticeId.value = null;
  markingServiceKeys.value = {};
  openedSwipeKey.value = "";
  pendingEarningAction = null;
  ui.clearConfirmsBy(confirmOwner);
}

function invalidatePage() {
  pageVisible.value = false;
  importantNotice.cancelManualPreload();
  releaseActiveRefresh();
  invalidatePendingIntents();
}

watch(() => [app.accountKey, app.accountBindingEpoch] as const, () => {
  expandedId.value = null;
  earningDetail.value = null;
  earningReturnScroll = undefined;
  serviceFailedHeld.value = false;
  notifsFailedHeld.value = false;
  scrolled.value = false;
  const scroller = messageScroller();
  if (scroller) scroller.scrollTop = 0;
  invalidatePendingIntents();
}, { flush: "sync" });

onShow(() => {
  if (disposed) return;
  void genesisCfg.ensure();
  pageVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(async () => {
    void importantNotice.refresh();
    const intent = captureIntent();
    void clearedAdvisorRecovery.retry();
    const [, detailsReady] = await Promise.all([
      notifs.readRetryable ? notificationRecovery.retry() : refreshHealthyNotifications(),
      refreshHealthyService(),
    ]);
    if (isCurrentIntent(intent) && (notifs.readError || !detailsReady || conversations.error || conversations.inboxDenial
      || conversations.categoryAvailabilityStatus === "failed" || conversations.advisorError
      || conversations.managementUnavailable || conversations.managementDenial)) {
      throw new Error("MESSAGE_CENTER_READ_UNAVAILABLE");
    }
  }, "pages/me/notifications");
  restoreEarningReturnScroll();
});

useBoundAccountRead({
  visible: pageVisible,
  perVisit: true,
  async read() {
    if (earningDetail.value?.state === "loading") {
      void readEarningDetail().catch(() => { /* The failed state starts read recovery. */ });
    }
    void importantNotice.refresh();
    await Promise.all([refreshHealthyNotifications(), refreshHealthyService()]);
  },
});

onHide(invalidatePage);
onUnmounted(() => {
  disposed = true;
  invalidatePage();
});
</script>

<style src="@/styles/message-center.css"></style>
<style scoped>
/* Hide DeviceStatusBar's 4-band material on this page so it does not double-blur under .message-nav-frost. */
.message-chassis :deep(.nx-statusbar-material) { display: none; }

/* Unified frosted backdrop behind status bar + nav row when list scrolls under them (04 §4.5). */
.message-nav-frost {
  position: absolute;
  z-index: 20;
  top: 0;
  left: 0;
  right: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 180ms ease;
  background: color-mix(in srgb, var(--v5-bg) 72%, transparent);
  -webkit-backdrop-filter: blur(12px) saturate(125%);
  backdrop-filter: blur(12px) saturate(125%);
  box-shadow: 0 1px 0 var(--v5-border);
}
:global([data-theme="light"] .message-nav-frost) {
  background: color-mix(in srgb, var(--v5-bg) 62%, transparent);
  box-shadow: 0 1px 0 color-mix(in srgb, var(--v5-border) 70%, transparent), var(--v5-glass-shadow);
}
.message-nav-frost--visible { opacity: 1; }

/* Navigation row: equal 96px side slots keep the centered title optically aligned (04 §4.5). */
.message-nav {
  position: absolute;
  z-index: 41;
  left: 0;
  right: 0;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--v5-space-3);
  pointer-events: none;
}
.message-nav__side {
  display: flex;
  align-items: center;
  gap: var(--v5-space-2);
  width: 96px;
  pointer-events: auto;
}
.message-nav__side--end { justify-content: flex-end; }
.message-nav__title {
  position: absolute;
  left: 116px;
  right: 116px;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font: var(--ui-type-nav-title-weight) var(--ui-type-nav-title)/var(--ui-type-nav-title-lh) var(--font-v5);
  color: var(--v5-ink);
  text-align: center;
  overflow: hidden;
}
.message-nav__title > text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.message-nav-btn {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: var(--v5-radius-full);
  display: grid;
  place-items: center;
  color: var(--v5-ink);
  cursor: pointer;
  transition: transform 100ms ease, opacity 120ms ease;
  -webkit-tap-highlight-color: transparent;
}
.message-nav-btn > svg,
.message-nav-btn > .nx-native-svg { position: relative; z-index: 1; }
.message-nav-btn:active { transform: scale(.94); }
.message-nav-btn[aria-disabled="true"] { opacity: .5; pointer-events: none; }
.message-nav-btn[aria-busy="true"] { opacity: 1; pointer-events: none; }
.message-nav-btn[aria-busy="true"] > svg,
.message-nav-btn[aria-busy="true"] > .nx-native-svg { opacity: 0; }
.message-nav-btn:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
.message-nav-btn :deep(.nx-liquid-glass) {
  background: linear-gradient(145deg, var(--ui-button-sheen), transparent 38%, transparent 66%, var(--ui-button-sheen)), color-mix(in srgb, var(--v5-ink) 7%, transparent);
  box-shadow: var(--ui-glass-edge-shadow);
  -webkit-backdrop-filter: blur(12px) saturate(125%);
  backdrop-filter: blur(12px) saturate(125%);
}
:global([data-theme="light"] .message-center .message-nav-btn .nx-liquid-glass) {
  background-color: color-mix(in srgb, var(--v5-surface) 78%, transparent);
  box-shadow: var(--v5-glass-shadow), var(--ui-glass-edge-shadow);
}
.message-nav__spinner {
  position: absolute;
  z-index: 2;
  left: 50%;
  top: 50%;
  width: 18px;
  height: 18px;
  margin: -9px 0 0 -9px;
  box-sizing: border-box;
  border-radius: var(--v5-radius-full);
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: message-spin 800ms linear infinite;
}

/* Unified scrollable feed */
.message-feed {
  /* One pixel taller than the scroller even for a short list, so the scroller always owns the vertical gesture:
     overscroll-behavior on .message-scroll then contains it and iOS Safari never bounces the page and the fixed
     nav row (02 §2.3). The 1px range stays below the frosted-bar threshold. */
  min-height: calc(100% + 1px);
  box-sizing: border-box;
  padding: 0 var(--ui-space-inset) calc(var(--nx-tray-bottom) + 18px);
}
.message-feed--page-state {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-bottom: 111px;
}

/* Cards: 22px surface corners clip swipe actions cleanly; 12px gap between service and notification cards. */
.message-card {
  border-radius: var(--ui-radius-surface);
  overflow: hidden;
  background: var(--v5-surface);
}
:global([data-theme="light"] .message-center .message-card) {
  box-shadow: var(--v5-glass-shadow);
}
.message-card + .message-card { margin-top: var(--ui-space-card-gap); }
.message-cell {
  --swipe-content-bg: var(--v5-surface);
}
.message-cell + .message-cell { border-top: 1px solid var(--v5-border); }

/* Shared row geometry for both service and notification rows */
.message-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--ui-space-inline);
  padding: 14px var(--ui-space-inset);
  min-height: 44px;
  box-sizing: border-box;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.message-row:active { opacity: .75; }
.message-row--skeleton { cursor: default; }
.message-row--skeleton:active { opacity: 1; }
.message-row:focus-visible { outline: none; }
.message-row:focus-visible::before {
  content: "";
  position: absolute;
  inset: 0;
  box-shadow: inset 0 0 0 2px var(--v5-brand);
  pointer-events: none;
}

.message-body { flex: 1; min-width: 0; }
.message-top { display: flex; align-items: flex-start; flex-wrap: nowrap; min-width: 0; }
.message-heading { display: flex; align-items: flex-start; flex-wrap: nowrap; gap: var(--v5-space-2); min-width: 0; max-width: 100%; }
.message-title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--v5-ink);
  font: 500 var(--ui-type-message-title)/var(--ui-type-message-title-lh) var(--font-v5);
}
.message-title :deep(span) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.message-cell--expanded .message-title :deep(span) {
  white-space: normal;
  overflow-wrap: break-word;
}
.message-preview {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: break-word;
  margin-top: var(--v5-space-1);
  color: var(--v5-ink-3);
  font: 400 var(--ui-type-message-preview)/var(--ui-type-message-preview-lh) var(--font-v5);
}
.message-preview--full {
  display: block;
  -webkit-line-clamp: unset;
  overflow: visible;
}
.message-meta {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--v5-space-2);
  min-height: 20px;
}
.message-time {
  color: var(--v5-ink-3);
  font: 400 var(--ui-type-message-meta)/var(--ui-type-message-meta-lh) var(--font-v5);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* Service row avatars and unread indicators */
.service-avatar-img,
.service-avatar-cartoon {
  flex: none;
  align-self: center;
}
.service-avatar-img {
  display: block;
  width: 32px;
  height: 32px;
  border-radius: var(--v5-radius-full);
  box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .12), 0 4px 10px rgba(0, 0, 0, .35);
}
.service-avatar-img--light {
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--v5-ink) 8%, transparent), 0 4px 10px rgba(0, 0, 0, .12);
}
.service-avatar-icon {
  position: relative;
  flex: none;
  align-self: center;
  width: 32px;
  height: 32px;
  border-radius: var(--v5-radius-full);
  display: grid;
  place-items: center;
  color: var(--v5-ink-2);
  background: linear-gradient(145deg, var(--ui-button-sheen), transparent 38%, transparent 66%, var(--ui-button-sheen)), color-mix(in srgb, var(--v5-ink) 7%, transparent);
  box-shadow: var(--ui-glass-edge-shadow);
}
:global([data-theme="light"] .message-center .service-avatar-icon) {
  background: linear-gradient(145deg, var(--ui-button-sheen), transparent 38%, transparent 66%, var(--ui-button-sheen)), color-mix(in srgb, var(--v5-ink) 5%, var(--v5-surface-2));
}
.service-unread {
  flex-shrink: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  box-sizing: border-box;
  border-radius: var(--v5-radius-full);
  display: grid;
  place-items: center;
  background: var(--ui-unread-badge);
  color: var(--ui-unread-badge-ink);
  font: 600 11px/1 var(--font-v5);
  font-variant-numeric: tabular-nums;
}
.service-unread-unknown {
  min-width: 18px;
  text-align: center;
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
}

/* Notification tiles, priority tag, earning amounts, and expanded body */
.notification-shell { position: relative; }
.notification-tile { margin: 0; align-self: center; }
.notification-glyph { display: grid; place-items: center; }
.notification-tile :deep(svg) { width: 16px; height: 16px; }
.notification-important {
  flex: none;
  color: var(--v5-warning-ink);
  font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-message-title-lh) var(--font-v5);
  white-space: nowrap;
}
.notification-amounts {
  overflow: hidden;
  min-width: 0;
}
/* Attach the 3px separator to the following amount (6px + 3px + 6px = 15px); when it wraps to a new line,
   the dot falls into the clipped start gutter instead of dangling at line 1's end (04 §4.5). */
.notification-amounts__list {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  margin-inline-start: -15px;
}
.notification-amount-item {
  display: inline-flex;
  align-items: baseline;
  margin-inline-start: 15px;
  min-width: 0;
}
.notification-amount-item--sep {
  margin-inline-start: 6px;
  gap: 6px;
}
.notification-amount {
  white-space: nowrap;
  color: var(--v5-success-ink);
  font: var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount);
  font-variant-numeric: tabular-nums;
}
.notification-amount__unit {
  color: var(--v5-ink-3);
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
  white-space: nowrap;
}
/* Decorative 3px dot between earning amounts (04 §4.5): drawn rather than typed so screen readers stay clean. */
.notification-amount__sep {
  display: inline-block;
  width: 3px;
  height: 3px;
  border-radius: var(--v5-radius-full);
  background: var(--v5-ink-4);
  flex: none;
  align-self: baseline;
  transform: translateY(-4px);
}
.notification-earning-summary { margin-top: var(--v5-space-1); }

/* Expanded notification: 4px title-to-body gap (01 §1.3), top-aligned tile, 44px touch target via ::after. */
.message-cell--expanded .notification-shell { min-height: 60px; }
.message-cell--expanded .notification-row { padding-bottom: var(--v5-space-1); min-height: 0; }
.message-cell--expanded .notification-row::after { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 44px; }
.message-cell--expanded .message-meta { flex-direction: row; align-items: center; min-height: 0; }
.message-cell--expanded .notification-tile { align-self: flex-start; margin-bottom: -32px; }
.notification-detail { padding: 0 var(--ui-space-inset) 14px 60px; }
.notification-body {
  display: block;
  color: var(--v5-ink-3);
  font: 400 var(--ui-type-message-preview)/var(--ui-type-message-preview-lh) var(--font-v5);
  overflow-wrap: break-word;
  white-space: pre-wrap;
}
.notification-footer { margin-top: var(--v5-space-3); }

/* Static skeleton rows matching loaded row height (03 §3.4, no shimmer). */
.message-skeleton { pointer-events: none; }
.message-skeleton__avatar,
.message-skeleton__tile {
  flex: none;
  align-self: center;
  width: 32px;
  height: 32px;
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.message-skeleton__avatar { border-radius: var(--v5-radius-full); }
.message-skeleton__tile { border-radius: 10px; }
.message-skeleton__line { display: flex; align-items: center; }
.message-skeleton__line::before {
  content: "";
  height: 10px;
  border-radius: var(--v5-radius-full);
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.message-skeleton__line--title { height: var(--ui-type-message-title-lh); }
.message-skeleton__line--title::before { width: 45%; }
.message-skeleton__line--preview { height: var(--ui-type-message-preview-lh); margin-top: var(--v5-space-1); }
.message-skeleton__line--preview::before { width: 70%; }
.message-skeleton__line--time { height: var(--ui-type-message-meta-lh); }
.message-skeleton__line--time::before { width: 40px; }

/* Card state (denied), page cold failure, empty state, and load-more */
.message-card-state,
.message-page-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;
  color: var(--v5-ink-3);
  font: var(--ui-type-empty-note-weight) var(--ui-type-empty-note)/var(--ui-type-empty-note-lh) var(--font-v5);
}
.message-card-state { padding: 26px var(--ui-space-inset); }
.message-page-state { padding: var(--v5-space-6) var(--v5-space-2); }
.message-state__text { display: block; overflow-wrap: break-word; }
.message-state__text:focus { outline: none; }
.message-reload-btn { position: relative; margin: 0; align-self: center; }
.message-reload-btn[aria-disabled="true"] { opacity: .5; pointer-events: none; }
.message-reload-btn[aria-busy="true"] { opacity: 1; }
.message-reload-btn[aria-busy="true"] > .message-state__label { opacity: 0; }
.message-state__spinner {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 14px;
  height: 14px;
  margin: -7px 0 0 -7px;
  box-sizing: border-box;
  border-radius: var(--v5-radius-full);
  border: 2px solid currentColor;
  border-right-color: transparent;
  animation: message-spin 800ms linear infinite;
}
.message-state__note {
  margin-top: -10px;
  max-width: 260px;
  font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);
  color: var(--v5-ink-3);
}
.message-empty { margin-top: var(--ui-space-card-gap); }
.message-more { display: flex; justify-content: center; padding: var(--v5-space-3) 0 0; }

@keyframes message-spin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
  .message-nav-frost,
  .message-nav-btn { transition: none; }
  .message-nav__spinner,
  .message-state__spinner { animation: none; }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .message-nav-frost {
    background: var(--v5-bg);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
@media (forced-colors: active) {
  .message-row:focus-visible::before {
    box-shadow: none;
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
  .message-nav-frost {
    background: Canvas;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    box-shadow: none;
    border-bottom: 1px solid CanvasText;
  }
}
</style>
