<!-- Account overview, essential shortcuts, network tiles and grouped settings. -->
<template>
  <AppChassis active="me">
    <CardStagger class="px-4 pt-3 pb-4 space-y-3" style="color: var(--v5-ink)">
      <ProfileRow />

      <WalletCard compact />
      <WalletOverview />

      <NxSection :title="t.me.frequentFunctions" :action="t.me.deviceAddLabel" class="me-shortcuts" @action="navTo('/pages/store/store')">
        <view class="me-shortcut-grid">
          <template v-for="item in frequentItems" :key="item.key">
          <view class="me-shortcut" :data-quick-key="item.key" role="button" tabindex="0" :aria-label="item.dot ? fmt(item.key === 'rewards' ? t.me.shortcutRewardsAria : item.key === 'orders' && placedOrder ? t.me.shortcutPendingPaymentAria : t.me.shortcutNewAria, { entry: item.label }) : undefined" @click="handleQuickItem(item)" @keydown.enter.prevent="handleQuickItem(item)" @keydown.space.prevent="handleQuickItem(item)">
            <NxIconTile :tone="tileTone(item.tone)" size="m"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="path in iconPaths[item.icon]" :key="path" :d="path" /></svg><view v-if="item.dot || item.badge" class="me-row-dot" /></NxIconTile>
            <text class="me-shortcut__label">{{ item.label }}</text>
          </view>
          </template>
        </view>
      </NxSection>
      <NxSection :title="t.me.myNetwork">
        <view class="me-shortcut-grid me-network-grid">
          <view v-for="item in networkItems" :key="item.key" class="me-shortcut me-network-item" :data-quick-key="item.key" role="button" tabindex="0" @click="handleQuickItem(item)" @keydown.enter.prevent="handleQuickItem(item)" @keydown.space.prevent="handleQuickItem(item)">
            <NxIconTile :tone="tileTone(item.tone)" size="m"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="path in iconPaths[item.icon]" :key="path" :d="path" /></svg></NxIconTile>
            <text class="me-shortcut__label">{{ item.label }}</text>
            <text v-if="item.meta" class="me-network-item__meta">{{ item.key === 'rank' ? visibility.mask(item.meta) : item.meta }}</text>
          </view>
        </view>
      </NxSection>
      <NxSection v-for="section in settingSections" :key="section.key" :title="section.title" :meta="section.count == null ? undefined : visibility.mask(section.count)">
        <NxListGroup>
          <NxListRow v-for="item in section.items" :key="item.key" :data-quick-key="item.key" :title="item.label" :disabled="item.disabled" :aria-label="listRowLabel(item)" :value="listRowValue(item)" @click="handleQuickItem(item)">
            <template #leading><NxIconTile :tone="tileTone(item.tone)" size="s">
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path v-for="path in iconPaths[item.icon]" :key="path" :d="path" /></svg>
              <view v-if="item.dot || item.badge" class="me-row-dot me-row-dot--surface" />
            </NxIconTile></template>
            <template #trailing><NxTag v-if="item.disabled" tone="unavailable" :label="auditCopy.comingSoon" /></template>
          </NxListRow>
        </NxListGroup>
      </NxSection>

      <view v-if="showOrdersLoading" class="mx-0 flex items-center" style="gap: 8px; min-height: 32px" data-me-orders-state="loading">
        <text style="font-size: 12px; color: var(--v5-ink-3)">{{ t.orders.refreshing }}</text>
      </view>

      <!-- Sign out -->
      <view class="w-full inline-flex items-center justify-center active:opacity-90 nx-reverse-action" :style="signOutStyle" data-me-action="sign-out" role="button" tabindex="0" :aria-label="t.me.signOut" @click="handleSignOut"  @keydown.enter.prevent="handleSignOut" @keydown.space.prevent="handleSignOut">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" x2="9" y1="12" y2="12" /></svg>
        <text style="margin-left: 6px">{{ t.me.signOut }}</text>
      </view>

      <!-- i18n-en-ok: 品牌、平台及当前资源版本指纹，报障时逐字保留；? 表示未知 -->
      <text class="block text-center font-mono-tabular" style="margin-top: 16px; font-size: 12px; color: var(--v5-ink-4)">{{ versionFooter }}</text>
    </CardStagger>
  </AppChassis>

  <ThemePickerSheet :open="themePickerOpen" @close="themePickerOpen = false" />
</template>

<script setup lang="ts">
import { useWeeklyQuestTargetClosed } from "@/composables/use-quest-target-availability";
import { useMeEntryRead } from "@/composables/use-me-entry-read";
import { useNow } from "@/composables/use-now";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useTrialAuthorityRead } from "@/composables/use-trial-authority-read";
import { runPassiveTabRead, invalidatePassiveTabRead, passiveTabReadScope } from "@/lib/passive-tab-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { useDataVisibility } from "@/store/data-visibility";
import { formatAmount } from "@/lib/amount-display";
import { computed, nextTick, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow, onUnload, useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import AppChassis from "@/components/tab-page-frame.vue";
import CardStagger from "@/components/card-stagger.vue";
import NxSection from "@/components/ui/nx-section.vue";
import NxListGroup from "@/components/ui/nx-list-group.vue";
import NxListRow from "@/components/ui/nx-list-row.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import ProfileRow from "@/components/me/profile-row.vue";
import WalletCard from "@/components/me/wallet-card.vue";
import WalletOverview from "@/components/me/wallet-overview.vue";
import { useCommission } from "@/store/commission";

import ThemePickerSheet from "@/components/me/theme-picker-sheet.vue";
import { useT } from "@/i18n/use-t";
import { fmt, openSlotsTemplate } from "@/i18n/format";
import { navReset, navTo } from "@/lib/route";
import { displayNickname } from "@/lib/brand-copy";
import { formatUnreadBadge } from "@/lib/unread-badge";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useSession } from "@/store/session";
import { useProfile } from "@/store/profile";
import { useDeposits } from "@/store/deposits";
import { useOrders } from "@/store/orders";
import { useQuest } from "@/store/quest";
import { meEntryLocalDay, useMeEntrySeen, type SeenOrders } from "@/store/me-entry-seen";
import { hasNewMeOrders, isShownInventoryDevice, latestMeOrders, meMissionFacts } from "@/lib/me-entry-facts";
import { readMeReceiptSummary, meReceiptSummaryRetryNotBefore } from "@/lib/me-receipt-summary";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { useLocaleStore } from "@/store/locale";
import { trialReservesSlotNow, useFreeTrial } from "@/store/free-trial";
import { useSecurity } from "@/store/security";
import { usePaymentPassword } from "@/store/payment-password";
import { captureAccountScope, isCurrentAccountScope, rebindAccountScopedStores } from "@/lib/account-scope";
import { useNotifications } from "@/store/notifications";
import { useConversations } from "@/store/conversations";
import { advisorChatRoute } from "@/lib/advisor-chat-route";
import { useMessageDrawer } from "@/store/message-drawer";
import { useGenesis } from "@/store/genesis";
import { useGenesisConfig } from "@/store/genesis-config";
import { useAuditUiCopy } from "@/i18n/audit-ui";
import { useConfig } from "@/store/config";
import { useVoucher } from "@/store/voucher";
import { useRewardsSeen } from "@/store/rewards-seen";
import { useVRank } from "@/store/v-rank";
import { useTheme } from "@/store/theme";
import { useBills } from "@/store/bills";
import { useMarket } from "@/store/market";
import { confirm as uiConfirm, toast } from "@/store/ui";
import { accountApi, apiClient, authApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import type { SecurityState } from "@/api/contracts";
import { subscribeRuntimeRevision } from "@/api/order-api";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { settleRemoteMeLoaders } from "@/lib/remote-me-refresh";
import { revalidateProductCatalog } from "@/store/product-catalog";
import { earningsReleaseStatus, ensureEarningsReleaseStatus, refreshEarningsReleaseStatus } from "@/store/earning-release";
import { compiledResourceVersion, formatResourceVersion, readNativeResourceVersion } from "@/lib/app-version";

const versionFooter = ref("UVEL");
// #ifdef H5
versionFooter.value = formatResourceVersion("H5", compiledResourceVersion);
// #endif
// #ifdef APP-PLUS
versionFooter.value = formatResourceVersion("APP");
let resourceVersionRequest = 0;
onShow(() => {
  const request = ++resourceVersionRequest;
  versionFooter.value = formatResourceVersion("APP");
  readNativeResourceVersion((version) => {
    if (request === resourceVersionRequest) versionFooter.value = formatResourceVersion("APP", version);
  });
});
onUnload(() => { ++resourceVersionRequest; });
// #endif

const t = useT();
const auditCopy = useAuditUiCopy();
const visibility = useDataVisibility();
const app = useApp();
const auth = useAuth();
const session = useSession();
const profile = useProfile();
// These summaries only consume authenticated server projections. Explicit
// Mock mode therefore shows unavailable instead of loading fixture stores.
const deposits = useDeposits();
const orders = useOrders();
const locale = useLocaleStore();
const trial = useFreeTrial();
const security = useSecurity();
const paymentPassword = usePaymentPassword();
useVisibleInterval(paymentPassword.tick, 1000, () => !!paymentPassword.display.state?.lockedUntil && !paymentPassword.ui.visible);
const paymentPasswordSummary = computed(() => {
  // The vault and global account scope aren't reactive.
  void app.accountBindingEpoch;
  if (!protectedReadReady(app.accountKey)) return "…";
  const state = paymentPassword.display.state;
  if (!state) return paymentPassword.display.loading ? "…" : t.value.paymentPin.unavailable;
  if (!state.configured) return t.value.paymentPin.notConfigured;
  return t.value.paymentPin.configured + (paymentPassword.displayLocked() ? ` · ${t.value.paymentPin.lockedLabel}` : "");
});
async function refreshPaymentPassword(fresh = false) {
  if (protectedReadReady(app.accountKey)) await paymentPassword.ensureStatus(fresh);
}
const notifications = useNotifications();
const conversations = useConversations();
const messageCenter = useMessageDrawer();
const voucher = useVoucher();
const rewardsSeen = useRewardsSeen();
const vrank = useVRank();
const theme = useTheme();
const bills = useBills();
const commission = useCommission();
const market = useMarket();
const themePickerOpen = ref(false);
const remoteSecurity = ref<SecurityState | null>(null);
const securityReadRetryable = ref(false);
const securityRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/app/security") ?? 0;
const remoteOrdersLoading = ref(false);

const remoteOrdersHasRead = ref(false);
const showOrdersLoading = computed(() => {
  void app.accountBindingEpoch;
  return remoteApiEnabled && !remoteOrdersHasRead.value
    && (remoteOrdersLoading.value || !protectedReadReady(orders.currentAccountKey()));
});
let remoteSecurityRequest = 0;
let remoteOrdersRequest = 0;
const remoteMeActive = ref(false);
const trialAuthority = useTrialAuthorityRead(() => remoteMeActive.value, { eligibilityFallback: true });
let meEntryReadPending = true;
const entryRead = useMeEntryRead(() => remoteMeActive.value);
const entrySeen = useMeEntrySeen();
const quest = useQuest();
const config = useConfig();
const meClock = useNow(() => entryRead.visible.value);
const weeklyTargetClosed = useWeeklyQuestTargetClosed(() => meClock.value * 1000);
const meLocalDay = computed(() => meEntryLocalDay(meClock.value * 1000));
const latestOrders = ref<SeenOrders | null>(null);
const placedOrder = ref(false);
const missionSnapshotRead = computed(() => {
  const result = quest.remoteSnapshotRead;
  return entryRead.visible.value && entryRead.ready.value && result
    && result.scope.accountKey === app.accountKey && isCurrentAccountScope(result.scope) ? result : null;
});
const latestReceipt = ref<number | null>(null);
const fleetDeviceIds = ref<string[]>([]);
const missionReadFailed = ref(false);
const receiptSummaryFailed = ref(false);

const entryDots = computed(() => {
  const seen = entrySeen.entries;
  const today = meLocalDay.value;
  const orders = seen.orders;
  const missions = seen.missions;
  const receipts = seen.receipts;
  const inventory = seen.inventory;
  const taskFacts = missionSnapshotRead.value
    ? meMissionFacts(missionSnapshotRead.value.snapshot, meClock.value * 1000, config.isEnabled("stakingVisible"), weeklyTargetClosed)
    : null;
  return {
    orders: entryRead.ready.value && (placedOrder.value || Boolean(orders && latestOrders.value
      && orders.localDay !== today && hasNewMeOrders(latestOrders.value, orders.facts))),
    missions: Boolean(entryRead.ready.value && missions && taskFacts && missions.localDay !== today
      && (taskFacts.participating.some(id => !missions.facts.participating.includes(id))
        || taskFacts.claimable.some(id => !missions.facts.claimable.includes(id)))),
    receipts: Boolean(entryRead.ready.value && receipts && receipts.localDay !== today && latestReceipt.value !== null
      && (receipts.facts === null || latestReceipt.value > receipts.facts)),
    inventory: Boolean(entryRead.ready.value && inventory && inventory.localDay !== today
      && fleetDeviceIds.value.some(id => !inventory.facts.includes(id))),
  };
});

const iconPaths = {
  network: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 7a4 4 0 1 0 0 .01", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  rank: ["m12 3 2.6 5.3 5.9.9-4.3 4.2 1 5.9L12 16.7l-5.2 3.2 1-5.9-4.3-4.2 5.9-.9z"],
  invite: ["M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7", "M16 6l-4-4-4 4", "M12 2v14"],
  commission: ["M12 2v20", "M17 5H9.5a3.5 3.5 0 0 0 0 7H14a3.5 3.5 0 0 1 0 7H6"],
  device: ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2", "M12 18h.01"],
  plus: ["M12 5v14", "M5 12h14"],
  slots: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  target: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4"],
  trend: ["M3 3v18h18", "m6 15 5-5 4 3 6-7", "M16 6h5v5"],
  trophy: ["M6 9H4.5a2.5 2.5 0 0 1 0-5H6", "M18 9h1.5a2.5 2.5 0 0 0 0-5H18", "M4 22h16", "M10 14.7V17c0 .55-.47.98-.97 1.2A4 4 0 0 0 7 22", "M14 14.7V17c0 .55.47.98.97 1.2A4 4 0 0 1 17 22", "M18 2H6v7a6 6 0 0 0 12 0z"],
  flame: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.1-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
  book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
  lock: ["M7 11V7a5 5 0 0 1 10 0v4", "M5 11h14v10H5z"],
  crown: ["M2 6l5 4 5-7 5 7 5-4-3 13H5z", "M5 22h14"],
  gift: ["M20 12v10H4V12", "M2 7h20v5H2z", "M12 22V7", "M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z", "M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"],
  sparkle: ["m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"],
  user: ["M20 21a8 8 0 1 0-16 0", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8"],
  shield: ["M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z", "m9 12 2 2 4-4"],
  bell: ["M10.3 21a2 2 0 0 0 3.4 0", "M4 17h16", "M18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8"],
  receipt: ["M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2z", "M8 7h8", "M8 12h8", "M8 17h5"],
  package: ["M16.5 9.4 7.55 4.24", "M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z", "m3.3 7 8.7 5 8.7-5", "M12 22V12"],
  warning: ["M12 9v4", "M12 17h.01", "m10.3 4.3-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-2.7l-8-14a2 2 0 0 0-3.4 0z"],
  trust: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10", "m9 12 2 2 4-4"],
  sliders: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M2 14h4", "M10 8h4", "M18 16h4"],
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"],
  monitor: ["M3 4h18v12H3z", "M8 20h8", "M12 16v4"],
  sun: ["M12 2v2", "M12 20v2", "m4.93 4.93 1.41 1.41", "m17.66 17.66 1.41 1.41", "M2 12h2", "M20 12h2", "m6.34 17.66-1.41 1.41", "m19.07 4.93-1.41 1.41", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8"],
  globe: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20", "M2 12h20", "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"],
  rewind: ["M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8", "M3 3v5h5"],
  help: ["M9.1 9a3 3 0 1 1 5.8 1c0 2-3 3-3 3", "M12 17h.01", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20"],
  chat: ["M21 15a4 4 0 0 1-4 4H7l-4 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"],
  mail: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"],
  code: ["m16 18 6-6-6-6", "m8 6-6 6 6 6"],
  messages: ["M4 4h16v11H7l-3 3z", "M8 8h8", "M8 11h5"],
  card: ["M2 7h20v10H2z", "M2 11h20", "M6 15h4"],
} as const;

type QuickIcon = keyof typeof iconPaths;
type QuickTone = "brand" | "blue" | "purple" | "orange" | "success" | "warning" | "muted" | "danger" | "sky" | "teal" | "coral";
const TILE_TONES = { brand: "brand", blue: "device", purple: "purple", orange: "amber", warning: "amber", success: "success", muted: "muted", danger: "danger", sky: "sky", teal: "teal", coral: "coral" } as const;
function tileTone(tone?: QuickTone) { return TILE_TONES[tone ?? "muted"]; }

interface QuickItem {
  key: string;
  label: string;
  href: string;
  icon: QuickIcon;
  meta?: string;
  badge?: string;
  disabled?: boolean;
  /** Plain unread dot (no count) on the icon tile — distinct from `badge`. */
  dot?: boolean;
  tone?: QuickTone;
}

interface QuickSection {
  key: string;
  title: string;
  count?: string;
  items: QuickItem[];
}

const profileName = computed(() => displayNickname(profile.displayName));
const orderCount = computed(() => orders.visibleOrders.length);
const localeUpper = computed(() => locale.code.toUpperCase());
const trialReady = computed(() => !remoteApiEnabled || trial.authorityStatus === "ready"
  || (trial.authorityStatus === "loading" && trial.authorityServerState !== null));
const slotsReadable = computed(() => !remoteApiEnabled || (app.remoteFleetHasSnapshot && (app.remoteSlotsUsed != null || trialReady.value)));
const activeCount = computed(() => app.visibleDevices.filter((d) => d.activatedAt !== null).length);
const trialSlot = computed(() => (trialReservesSlotNow() ? 1 : 0));
const slotsUsed = computed(() => app.remoteSlotsUsed ?? (app.activeSlotCount + trialSlot.value));
const emptySlots = computed(() => Math.max(0, app.slotCap - slotsUsed.value));
const deviceSectionCount = computed(() => slotsReadable.value ? fmt(t.value.myDevices.sectionCount, { n: slotsUsed.value, total: app.slotCap }) : "—");
const activatedLabel = computed(() => slotsReadable.value ? fmt(t.value.myDevices.activatedLabel, { n: activeCount.value }) : "—");
const emptySlotsLabel = computed(() => slotsReadable.value ? fmt(openSlotsTemplate(t.value.myDevices.emptySlots, emptySlots.value), { n: emptySlots.value }) : "—");
const deviceOrdersMeta = computed(() => fmt(orderCount.value === 1 ? t.value.me.deviceOrdersMetaOne : t.value.me.deviceOrdersMeta, { n: orderCount.value }));
const rankValue = computed(() => remoteApiEnabled && !vrank.remoteReady ? "—" : `V${vrank.myRank}`);
const themeModeLabel = computed(() =>
  theme.mode === "system"
    ? t.value.me.themeMetaSystem
    : theme.mode === "dark"
      ? t.value.me.themeMetaDark
      : t.value.me.themeMetaLight,
);

const genesis = useGenesis();
const genesisCfg = useGenesisConfig();
const ownsGenesis = computed(() => genesis.myOwned > 0);
const myGenesisValue = computed(() => fmt(t.value.me.myGenesisNodeValue, { n: String(genesis.myOwned) }));
const genesisEntry = computed<QuickItem | null>(() => {
  if (!ownsGenesis.value && genesisCfg.showcaseState === "hidden") return null;
  return {
    key: "genesis",
    label: t.value.me.genesisNode,
    href: ownsGenesis.value ? "/genesis/holder" : "/genesis",
    icon: "crown",
    meta: ownsGenesis.value ? myGenesisValue.value : undefined,
    disabled: !ownsGenesis.value && genesisCfg.showcaseState === "teaser",
    tone: "orange",
  };
});

// ── Secondary display values, wired to the live ported stores (matches source) ──
const twoFactorEnabled = computed<boolean | null>(() => remoteApiEnabled
  ? remoteSecurity.value?.twoFactorEnabled ?? null
  : security.twoFactorEnabled);
const twoFactorSummary = computed(() => twoFactorEnabled.value === null ? "—"
  : twoFactorEnabled.value ? t.value.security.twoFactorOn : t.value.security.twoFactorOff);
// The Me entry and both bells share the notification + human conversation unread total.
const messageUnread = computed(() => messageCenter.actionableUnread);
// My Rewards unread dot — unused valid vouchers keep it lit (state-based)
// OR reward credits newer than the seen-watermark (cleared on page open).
const rewardsDot = computed(() => voucher.claimedUnused.length > 0 || rewardsSeen.hasUnseen);
const quickSections = computed<QuickSection[]>(() => [
  {
    key: "network",
    title: t.value.me.myNetwork,
    items: [
      { key: "team", label: t.value.me.team, href: "/team", icon: "network", meta: t.value.me.networkOverviewMeta, tone: "sky" },
      { key: "invite", label: t.value.me.networkInviteLabel, href: "/team", icon: "invite", meta: config.config.rewards.enabled ? fmt(t.value.me.networkInviteMeta, { nex: formatAmount(config.config.rewards.inviterReward.nexAmount) }) : t.value.me.networkInviteMetaDisabled, tone: "orange" },
      { key: "commissions", label: t.value.me.networkCommissionsLabel, href: "/team/commissions", icon: "commission", meta: t.value.me.networkCommissionsMeta, tone: "coral" },
      { key: "rank", label: t.value.me.currentRank, href: "/team/rank", icon: "rank", meta: rankValue.value, tone: "purple" },
    ],
  },
  {
    key: "devices",
    title: t.value.myDevices.sectionTitle,
    count: deviceSectionCount.value,
    items: [
      { key: "inventory", dot: entryDots.value.inventory, label: t.value.myDevices.inventoryTitle, href: "/me/devices", icon: "device", meta: activatedLabel.value, tone: "success" },
      { key: "add", label: t.value.me.deviceAddLabel, href: "/store", icon: "plus", meta: t.value.me.deviceAddMeta, tone: "brand" },
      { key: "slots", label: t.value.myDevices.inventorySlotsLabel, href: "/me/devices", icon: "slots", meta: emptySlotsLabel.value, tone: "purple" },
      { key: "goals", label: t.value.me.goalsRow, href: "/me/goals", icon: "target", meta: t.value.me.setTarget, tone: "orange" },
    ],
  },
  {
    key: "account",
    title: t.value.me.secAccount,
    items: [
      { key: "missions", dot: entryDots.value.missions, label: t.value.me.missionsRow, href: "/pages/missions/missions", icon: "target", tone: "brand" },
      { key: "rewards", label: t.value.rewards.entry, href: "/me/rewards", icon: "gift", dot: rewardsDot.value, tone: "brand" },
      { key: "receipts", dot: entryDots.value.receipts, label: t.value.me.receiptsRow, href: "/me/receipts", icon: "receipt", tone: "brand" },
      { key: "orders", dot: entryDots.value.orders, label: t.value.store.ordersChip, href: "/store/orders?from=me", icon: "package", meta: remoteApiEnabled && !remoteOrdersHasRead.value ? "—" : orderCount.value > 0 ? deviceOrdersMeta.value : undefined, tone: "purple" },
      ...(genesisEntry.value ? [genesisEntry.value] : []),
      { key: "cards", label: t.value.me.walletCardsRow, href: "/me/wallet-cards", icon: "card", meta: t.value.me.walletCardsMeta, tone: "muted" },
      { key: "profile", label: t.value.me.profile, href: "/me/profile", icon: "user", meta: profileName.value, tone: "muted" },
      { key: "security", label: t.value.me.security, href: "/me/security", icon: "lock", meta: twoFactorSummary.value, tone: twoFactorEnabled.value === null ? "muted" : twoFactorEnabled.value ? "muted" : "orange" },
      { key: "payment-password", label: t.value.paymentPin.title, href: "/me/payment-password", icon: "lock", meta: paymentPasswordSummary.value, tone: "muted" },
    ],
  },
  {
    key: "preferences",
    title: t.value.me.secPreferences,
    items: [
      { key: "preferences", label: t.value.me.preferencesRow, href: "/me/preferences", icon: "sliders", tone: "muted" },
      { key: "theme", label: t.value.me.themeRow, href: "/me/preferences", icon: theme.mode === "system" ? "monitor" : theme.mode === "dark" ? "moon" : "sun", meta: themeModeLabel.value, tone: "purple" },
      { key: "language", label: t.value.me.languageRow, href: "/me/language", icon: "globe", meta: localeUpper.value, tone: "teal" },
    ],
  },
  {
    key: "help",
    title: t.value.me.secHelp,
    items: [
      { key: "messages", label: t.value.notifs.drawerTitle, href: "/me/notifications", icon: "messages", badge: formatUnreadBadge(messageUnread.value) || undefined, tone: "purple" },
      // This opens the advisor chat directly (handleQuickItem); availability is not inferred from a local badge.
      { key: "support", label: t.value.me.supportHubRow, href: "/me/support", icon: "chat", meta: t.value.me.supportHubMeta, tone: "sky" },
      // The support hub lists the official mailboxes right under live chat.
      { key: "email", label: t.value.me.emailRow, href: "/me/support", icon: "mail", meta: t.value.me.emailRowMeta, tone: "orange" },
      { key: "faq", label: t.value.me.helpFaq, href: "/me/help", icon: "help", tone: "muted" },
      { key: "trust", label: t.value.me.trustCenter, href: "/trust", icon: "trust", meta: t.value.me.auditsPartners, tone: "teal" },
      { key: "learning", label: t.value.me.learningRow, href: "/learn/courses", icon: "book", tone: "brand" },
      { key: "developer", label: t.value.me.developer, href: "/developer", icon: "code", tone: "muted" },
    ],
  },
]);
const frequentKeys = ['inventory', 'orders', 'missions', 'rewards', 'receipts', 'goals', 'learning'] as const;
const frequentItems = computed<QuickItem[]>(() => frequentKeys.map((key) => {
  const item = quickSections.value.flatMap(section => section.items).find(item => item.key === key)!;
  const tones: Record<string, QuickTone> = { inventory:'blue', orders:'purple', missions:'sky', rewards:'orange', receipts:'blue', goals:'purple', genesis:'orange', learning:'purple' };
  return { ...item, label: t.value.me.shortcutLabels[key], icon: key === 'goals' ? 'trend' as const : item.icon, tone: tones[key] };
}));
const networkItems = computed(() => quickSections.value.find(section => section.key === 'network')?.items ?? []);
const settingSections = computed(() => quickSections.value.filter(section => !['network','devices'].includes(section.key)).map(section => ({ ...section, items: section.items.filter(item => !frequentKeys.some(key => key === item.key) && item.key !== 'profile') })));

async function refreshRemoteFunds() {
  const visible = () => remoteMeActive.value && foregroundReadAllowed();
  if (!visible() || !protectedReadReady(deposits.currentAccountKey())
    || deposits.remoteReceiptInitialFailure?.kind === "denied") return;
  await runPassiveTabRead('vietqr-receipts', () => deposits.refreshRemoteVietQrReceipts({ visible }),
    undefined, () => deposits.remoteReceiptConfirmedAt !== null && !deposits.remoteReceiptInitialFailure);
}

async function refreshRemoteOrders(passive = false, recoverDenied = false) {
  if (!remoteApiEnabled || !remoteMeActive.value || !foregroundReadAllowed() || !protectedReadReady(orders.currentAccountKey())
    || (passive && (orders.remoteListFailed || orders.remoteListDenied))) return false;
  const request = ++remoteOrdersRequest;
  const dotRead = entryRead.capture("orders");
  remoteOrdersLoading.value = true;
  try {
    const batch = passive
      ? await runPassiveTabRead("orders", () => orders.refreshRemote())
      : await orders.refreshRemote({ recoverDenied });
    if (request !== remoteOrdersRequest || !dotRead.current() || !batch?.isCurrent()) return false;
    placedOrder.value = batch.visible.some(order => order.status === "placed");
    if (!batch.filteredEmpty) {
      const facts = latestMeOrders(batch.visible);
      entrySeen.record("orders", facts, dotRead.scope, false);
      latestOrders.value = facts;
    }
    remoteOrdersHasRead.value = true;
    return true;
  } finally {
    if (request === remoteOrdersRequest) remoteOrdersLoading.value = false;
  }
}
watch(() => orders.remoteListDenied, denied => {
  if (!denied) return;
  remoteOrdersHasRead.value = false;
  latestOrders.value = null;
  placedOrder.value = false;
}, { flush: "sync" });
watch(() => orders.visibleOrders, items => {
  if (remoteOrdersHasRead.value && !orders.remoteListDenied) placedOrder.value = items.some(order => order.status === "placed");
});

async function refreshMissionDots(force = false, allowDenied = false) {
  const read = entryRead.capture("missions");
  if (!read.current()) return;
  const success = await (allowDenied ? quest.recoverDeniedRead() : force ? quest.refreshRemote() : quest.ensureRemote());
  if (read.current()) missionReadFailed.value = !success;
}

watch([() => quest.remoteSnapshotRead, missionSnapshotRead], ([readback, visibleReadback], [previous]) => {
  if (!readback || readback !== visibleReadback) return;
  if (readback !== previous) missionReadFailed.value = false;
  if (entrySeen.entries.missions) return;
  const facts = meMissionFacts(readback.snapshot, Date.now(), config.isEnabled("stakingVisible"), weeklyTargetClosed);
  entrySeen.record("missions", facts, readback.scope, false);
});

async function refreshReceiptDots(force = false) {
  const read = entryRead.capture("receipts");
  if (!read.current()) return;
  try {
    const summary = await readMeReceiptSummary(force);
    if (!read.current()) return;
    receiptSummaryFailed.value = false;
    entrySeen.record("receipts", summary.latestAt, read.scope, false);
    latestReceipt.value = summary.latestAt;
  } catch (cause) {
    if (read.current()) {
      receiptSummaryFailed.value = true;
      if (isReadAuthorizationDenial(cause)) latestReceipt.value = null;
    }
    throw cause;
  }
}

async function refreshFleetDots(recover = false) {
  const read = entryRead.capture("inventory");
  const success = await (recover ? app.refreshRemoteFleet(undefined, { coalesce: true }) : app.ensureRemoteFleet());
  if (!read.current()) return;
  if (!success || !app.remoteFleetHasSnapshot) {
    if (!app.remoteFleetHasSnapshot) fleetDeviceIds.value = [];
    return;
  }
  const devices = app.visibleDevices.filter(isShownInventoryDevice);
  entrySeen.record("inventory", devices.map(device => device.id), read.scope, false);
  fleetDeviceIds.value = devices.filter(device => device.serverPurchasedAt != null).map(device => device.id);
}

useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => (missionReadFailed.value || quest.remoteReadFailed) && !quest.readDenial,
  denied: () => !!quest.readDenial,
  retry: () => refreshMissionDots(true),
  retryOnPullOrReconnect: () => refreshMissionDots(true, true),
  retryNotBefore: quest.retryNotBefore,
});
useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => receiptSummaryFailed.value,
  retryNotBefore: meReceiptSummaryRetryNotBefore,
  retry: () => refreshReceiptDots(true),
});
useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => app.remoteFleetStatus === "error",
  retry: () => refreshFleetDots(true),
  retryNotBefore: app.fleetRetryNotBefore,
});

const orderRecovery = useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => orders.remoteListFailed,
  retry: () => refreshRemoteOrders(),
  retryNotBefore: orders.listRetryNotBefore,
  pullManagedByPage: true,
  eventRead: true,
});
useAutoRecovery({
  active: () => remoteMeActive.value,
  failed: () => paymentPassword.display.retryable && !paymentPassword.display.loading,
  retry: () => refreshPaymentPassword(true),
  retryNotBefore: paymentPassword.displayRetryNotBefore,
  pullManagedByPage: true,
});
useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => profile.profileRetryable,
  retry: () => profile.refreshAvatar(),
  retryNotBefore: profile.profileRetryNotBefore,
});
useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => securityReadRetryable.value,
  retry: () => refreshRemoteSecurity(true),
  retryNotBefore: securityRetryNotBefore,
});

useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => bills.summaryStatus === "error" && !bills.summaryDenied,
  retry: () => bills.refreshSummary(),
  retryNotBefore: bills.summaryRetryNotBefore,
});
useAutoRecovery({
  active: () => entryRead.ready.value,
  failed: () => remoteApiEnabled && !!vrank.remoteError && !vrank.readDenial,
  denied: () => !!vrank.readDenial,
  retry: () => vrank.refreshCanonicalVRank(),
  retryOnPullOrReconnect: vrank.recoverDeniedRead,
  retryNotBefore: vrank.retryNotBefore,
});

async function refreshRemoteSecurity(fresh = false) {
  if (!remoteApiEnabled || !remoteMeActive.value || !binarySessionReady({
    remote: remoteApiEnabled, authenticated: auth.isAuthenticated,
    accountId: auth.accountId, appAccountKey: app.accountKey,
    sessionUserId: sessionVault.read()?.user.userId ?? null,
  }) || Date.now() < securityRetryNotBefore()) return;
  const request = ++remoteSecurityRequest;
  const accountKey = app.accountKey;
  const binding = app.accountBindingEpoch;
  const scope = captureAccountScope();
  const readScope = passiveTabReadScope();
  const current = () => remoteMeActive.value && request === remoteSecurityRequest
    && accountKey === app.accountKey && binding === app.accountBindingEpoch && isCurrentAccountScope(scope) && readScope === passiveTabReadScope();
  try {
    const snapshot = await runPassiveTabRead('security-overview', () => accountApi.securityOverview(), undefined, undefined, fresh ? 0 : undefined);
    if (!current()) return;
    remoteSecurity.value = snapshot;
    securityReadRetryable.value = false;
  } catch (cause) {
    if (!current()) return;
    securityReadRetryable.value = isTransientReadFailure(cause);
    if (!securityReadRetryable.value) remoteSecurity.value = null;
  }
}

async function refreshRemoteMe(explicit = false) {
  if (!remoteApiEnabled) return;
  await settleRemoteMeLoaders([
    ...(protectedReadReady(app.accountKey) ? [
      ["profile-avatar", () => profile.profileRetryable ? undefined
        : explicit || profile.profileDenied ? profile.refreshRemoteProfile() : profile.ensureAvatar()],
      ["home", () => app.homeTruthStatus === "error" && app.homeTruthTransientFailure ? undefined : app.ensureHomeTruth()],
      ["commission", () => commission.eventsStatus === "error" ? undefined : commission.ensureCanonicalEvents()],
      ["withdrawals", () => app.remoteWithdrawalListStatus === "error" ? undefined : runPassiveTabRead('withdrawals', () => app.refreshRemoteWithdrawalList())],
      ["fleet", async () => {
        await revalidateProductCatalog();
        await Promise.all([
          app.remoteFleetStatus !== "error" ? refreshFleetDots() : undefined,
          earningsReleaseStatus.value === "error" ? undefined
            : explicit ? refreshEarningsReleaseStatus() : ensureEarningsReleaseStatus(),
        ]);
      }],
      ...(!explicit ? [["funds", refreshRemoteFunds] as const] : []),
      ["orders", () => explicit ? undefined : refreshRemoteOrders(true)],
      ["missions", () => missionReadFailed.value ? undefined : refreshMissionDots(explicit)],
      ["receipt-summary", () => receiptSummaryFailed.value ? undefined : refreshReceiptDots()],
      ["security", () => securityReadRetryable.value ? undefined : refreshRemoteSecurity(explicit)],
      ["notifications", () => runPassiveTabRead('notifications', () => notifications.refreshRemote(), undefined, () => notifications.hasRemoteSnapshot && !notifications.loading && !notifications.readError)],
      ["conversations", () => conversations.readReady() ? runPassiveTabRead(
        'conversations', () => conversations.refresh(), { owner: conversations.scopeInvalidated },
        () => conversations.inboxRead && !conversations.loading && !conversations.error,
      ) : undefined],
      ["trial", () => trialAuthority.failed() ? undefined : trialAuthority.refresh()],
      ["vouchers", () => voucher.revalidateRemote()],
      ["bills", () => bills.summaryStatus === "error" && !bills.summaryDenied ? undefined : runPassiveTabRead('bills-summary', () => bills.refreshSummary(), undefined, () => bills.summaryStatus === 'ready')],
    ] as const : []),
    ["rank", () => explicit && vrank.readDenial ? vrank.recoverDeniedRead() : vrank.ensureCanonicalVRank()],
    ["genesis", () => genesis.ensureSummary()],
    ["genesis-config", () => genesisCfg.ensure()],
    ["market", () => runPassiveTabRead('market', () => market.syncRemote())],
    ["config", () => config.configStatus === "failed" ? undefined : config.revalidate()],
  ]);
}

watch([() => app.accountKey, () => app.accountBindingEpoch, () => auth.accountId, () => auth.isAuthenticated], () => {
  remoteSecurityRequest += 1;
  remoteSecurity.value = null;
  securityReadRetryable.value = false;
  remoteOrdersHasRead.value = false;
  remoteOrdersLoading.value = false;
  remoteOrdersRequest += 1;
  latestOrders.value = null;
  placedOrder.value = false;
  latestReceipt.value = null;
  fleetDeviceIds.value = [];
  missionReadFailed.value = false;
  receiptSummaryFailed.value = false;
}, { flush: "sync" });
watch(() => [app.accountKey, app.accountBindingEpoch] as const, () => {
  if (remoteApiEnabled && remoteMeActive.value && foregroundReadAllowed()) void refreshVisibleMe();
});
let releaseActiveRefresh = () => {};
let meVisit = 0;
async function refreshVisibleMe(explicit = false) {
  if (!remoteMeActive.value) return;
  const visit = meVisit;
  const owner = captureAccountScope();
  const current = () => remoteMeActive.value && visit === meVisit && isCurrentAccountScope(owner);
  const readOrders = explicit && remoteApiEnabled && protectedReadReady(orders.currentAccountKey());
  const [orderResult] = await Promise.allSettled([
    readOrders ? orders.remoteListFailed ? orderRecovery.retry() : refreshRemoteOrders(false, true) : true,
    refreshPaymentPassword(explicit),
    refreshRemoteMe(explicit),
  ]);
  if (readOrders && current() && (orders.remoteListDenial || orders.remoteListError
    || orderResult.status === "rejected" || !orderResult.value)) {
    throw new Error("ME_ORDER_PULL_UNAVAILABLE");
  }
}
onShow(() => {
  meVisit += 1;
  meEntryReadPending = true;
  remoteMeActive.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(() => refreshVisibleMe(true));
});
watch([remoteMeActive, foregroundReadAllowed], ([active, allowed], [, wasAllowed]) => {
  if (!active || !allowed) return;
  if (!wasAllowed && orders.remoteListDenied) void refreshRemoteOrders(false, true).catch(() => {});
  if (meEntryReadPending) {
    meEntryReadPending = false;
    void refreshVisibleMe();
  }
  else if (remoteApiEnabled && protectedReadReady(app.accountKey)) {
    void refreshPaymentPassword(true);
    if (!securityReadRetryable.value) void refreshRemoteSecurity(true);
    if (profile.profileDenied) void profile.refreshRemoteProfile().catch(() => {});
    void app.refreshRemoteWithdrawalList();
    if (!orders.remoteListDenied && !orders.remoteListFailed) void refreshRemoteOrders(true).catch(() => {});
    if (quest.readDenial) void refreshMissionDots(true, true);
    else if (!missionReadFailed.value) void refreshMissionDots();
    if (vrank.readDenial) void vrank.recoverDeniedRead();
    if (!receiptSummaryFailed.value) void refreshReceiptDots().catch(() => {});
    if (app.remoteFleetStatus !== "error") void refreshFleetDots();
  }
});
onHide(() => {
  meVisit += 1;
  releaseActiveRefresh();
  remoteMeActive.value = false;
  remoteSecurityRequest += 1;
  remoteOrdersRequest += 1;
  remoteOrdersLoading.value = false;
});
// Catalog replacement clears the shared order list even without an account change.
const unsubscribeOrdersRevision = subscribeRuntimeRevision((_scope, reason) => {
  if (reason === "authority") {
    remoteOrdersHasRead.value = false;
    latestOrders.value = null;
    placedOrder.value = false;
  }
  if (!remoteApiEnabled || !protectedReadReady(orders.currentAccountKey())) return;
  invalidatePassiveTabRead("orders");
  const binding = orders.currentAccountBindingRevision();
  // Account restoration notifies catalog subscribers before the orders store rebinds.
  // The page's account watcher owns the first read after that bind.
  void nextTick(() => {
    if (binding === orders.currentAccountBindingRevision() && remoteMeActive.value && foregroundReadAllowed()) {
      void refreshRemoteOrders(true).catch(() => {});
    }
  });
});
onUnmounted(() => {
  releaseActiveRefresh();
  remoteMeActive.value = false;
  remoteSecurityRequest += 1;
  remoteOrdersRequest += 1;
  unsubscribeOrdersRevision();
});

function listRowLabel(item: QuickItem) {
  if (item.disabled) return `${item.label} · ${auditCopy.value.comingSoon}`;
  if (item.key === "messages" && item.badge) return fmt(t.value.me.messagesUnreadAria, { entry: item.label });
  return item.label;
}

function listRowValue(item: QuickItem) {
  if (item.disabled) return undefined;
  return item.meta && ["inventory", "slots", "orders", "genesis"].includes(item.key)
    ? visibility.mask(item.meta) : item.meta;
}

function handleQuickItem(item: QuickItem) {
  if (item.disabled) return;
  if (item.key === "theme") {
    themePickerOpen.value = true;
    return;
  }
  if (item.key === "support") { void openSupportChat(); return; }
  navTo(item.href);
}

// Same route as the support hub's live chat; the guard keeps a double tap from pushing twice, and a
// route that resolves after the user has left Me does not navigate.
const openingChat = ref(false);
async function openSupportChat() {
  if (openingChat.value) return;
  openingChat.value = true;
  try {
    const route = await advisorChatRoute(conversations);
    if (remoteMeActive.value) await navTo(route);
  } finally {
    openingChat.value = false;
  }
}

function toneColor(tone: QuickTone = "muted"): string {
  switch (tone) {
    case "brand":
      return "var(--v5-brand)";
    case "purple":
      return "var(--v5-tech-cyan)";
    case "orange":
      return "var(--v5-brand-2)";
    case "success":
      return "var(--v5-success)";
    case "warning":
      return "var(--v5-warning)";
    case "danger":
      return "var(--v5-danger)";
    default:
      return "var(--v5-ink-2)";
  }
}

// BUG 173 骨架:高度对齐 TrialPromoBanner 的 18px+4px+18px 上下留白 + 两行文本,
// 让 pending → visible 的替换不发生任何纵向位移。
const trialSkeletonStyle: CSSProperties = {
  padding: "18px 0",
  display: "flex",
  alignItems: "center",
  gap: "14px",
};
const trialSkeletonTitleStyle: CSSProperties = {
  width: "58%",
  height: "20px",
  borderRadius: "6px",
  background: "color-mix(in srgb, var(--v5-ink) 8%, transparent)",
};
const trialSkeletonSubStyle: CSSProperties = {
  marginLeft: "14px",
  width: "34%",
  height: "18px",
  borderRadius: "6px",
  background: "color-mix(in srgb, var(--v5-ink) 6%, transparent)",
};

const quickGridCardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  padding: "18px 10px",
  background: "var(--nx-glass-fill)",
  borderRadius: "var(--nx-glass-radius)",
};
const quickGridStyle: CSSProperties = {
  display: "grid",
  columnGap: "4px",
  rowGap: "18px",
};
const quickItemStyle: CSSProperties = {
  minHeight: "76px",
  padding: "4px 2px",
  borderRadius: "12px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "7px",
};
function quickIconStyle(tone: QuickTone = "muted"): CSSProperties {
  const color = toneColor(tone);
  return {
    position: "relative",
    width: "44px",
    height: "44px",
    borderRadius: "14px",
    display: "grid",
    placeItems: "center",
    background: `color-mix(in srgb, ${color} 14%, transparent)`,
    color,
  };
}
const quickLabelStyle: CSSProperties = {
  maxWidth: "100%",
  fontFamily: "var(--font-v5)",
  fontSize: "clamp(10px, 3vw, 12px)",
  fontWeight: 500,
  lineHeight: 1.2,
  color: "var(--v5-ink)",
  textAlign: "center",
  whiteSpace: "normal",
  wordBreak: "normal",
};
function quickMetaStyle(tone: QuickTone = "muted"): CSSProperties {
  return {
    maxWidth: "100%",
    marginTop: "-3px",
    fontFamily: "var(--font-v5)",
    fontSize: "12px",
    lineHeight: 1.2,
    color: toneColor(tone),
    textAlign: "center",
    opacity: 0.9,
    whiteSpace: "normal",
    overflowWrap: "break-word",
  };
}

async function handleSignOut() {
  const ok = await uiConfirm({
    title: t.value.me.signOutConfirmTitle,
    message: t.value.me.signOutConfirmMsg,
    danger: true,
    icon: "warn",
    confirmLabel: t.value.me.signOutConfirmLabel,
  });
  if (ok) {
    const logoutAccount = auth.accountId;
    const logoutRevision = sessionVault.revision();
    conversations.suspendForReauthentication();
    // Self sign-out: void in-flight tasks (rollback) + release the shared
    // session record (other tabs see "logged-out") before clearing auth.
    app.interruptAllTasks("logged-out");
    try {
      if (remoteApiEnabled) {
        // Stop new heartbeats, let any healthy POST finish, then pause this phone
        // before the authenticated session is revoked. Offline failure falls
        // back to the server's 120-second heartbeat timeout.
        await app.pauseLocalPhoneRuntimeBeforeSignOut();
        if (auth.accountId !== logoutAccount || (sessionVault.revision() !== logoutRevision
            && !sessionVault.isRefreshContinuation(logoutRevision))) return;
        await authApi.logout();
      }
    } catch {
      // Local shell cleanup still runs. A native deletion marker is retried
      // by platform preparation on the next startup; do not claim success.
      toast.warn(t.value.session.nativeStorageFailure);
    }
    // The vault's logout CAS protects a newer login; its page shell must obey
    // the same result after the awaited remote request.
    if (remoteApiEnabled && (sessionVault.read() || auth.accountId !== logoutAccount)) return;
    session.signOutSession();
    auth.signOut();
    // 登出兜底:清全部账号级数据的内存残留(P2-8 纵深防御;下次登录会重绑真账号)。
    // app(余额/设备/收益,account-cloud 快照)+ 其余 28 个账号级 store 一并归 default。
    app.bindAccount("default");
    rebindAccountScopedStores("default");
    navReset({ url: "/pages/login/login", fail: () => {} });
  }
}

const signOutStyle: CSSProperties = {
  gap: "6px",
  // Footer action: separated from the last settings section by the page's own
  // section rhythm (24px), not crammed against it (was 6px — tighter than the
  // 12px base gap, so the exit action read as part of Help & Support).
  marginTop: "24px",
  height: "44px",
  padding: "0 18px",
  // Signing out is a reverse action (user): a plain page-bottom row; ink and type come from .nx-reverse-action.
  background: "transparent",
  borderRadius: "999px",
  letterSpacing: "-0.005em",
};


</script>

<style scoped>
.me-shortcut-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--v5-space-3) var(--v5-space-1); padding: var(--v5-space-3) 0 var(--v5-space-1); }
.me-shortcut { display: flex; flex-direction: column; align-items: center; gap: var(--v5-space-2); min-width: 0; min-height: 80px; cursor: pointer; }
.me-shortcut__label { font-size: var(--ui-type-list-subtitle); line-height: var(--ui-type-list-subtitle-lh); text-align: center; overflow-wrap: break-word; }
.me-row-dot { position: absolute; right: 0; top: 0; width: var(--v5-space-2); height: var(--v5-space-2); border-radius: var(--v5-radius-full); background: var(--ui-unread-dot); box-shadow: 0 0 0 2px var(--v5-bg); }
/* List-row dots sit on the settings card, so the ring takes the card surface. */
.me-row-dot--surface { box-shadow: 0 0 0 2px var(--v5-surface); }
.me-network-item__meta { margin-top: -4px; font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); text-align: center; overflow-wrap: break-word; }
.me-shortcut:focus-visible, .me-network-item:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; border-radius: var(--v5-radius-s); }
.me-shortcut:active, .me-network-item:active { opacity: .72; }
</style>
