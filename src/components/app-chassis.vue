<!--
  AppChassis — page shell (uni has no root layout / App.vue renders no template,
  P-004). Route-aware like the prototype's root layout (header.tsx + tab-bar.tsx):
    · TAB routes (home/earn/store/team/me): brand row (N badge + UVEL/title +
      search + bell-badge) + FLOATING frosted-glass pill TabBar (5 tabs, active =
      sliding refractive lens) + home indicator.
    · SUB routes (everything else): NO brand row + NO 5-tab pill (the page carries
      its own in-page back/title row); only the status bar + home indicator. This
      keeps all ~56 sub-pages correct with zero per-page edits.
  Route is read from getCurrentPages() so the chassis self-detects mode; the
  `active` prop is an optional fallback for the very first frame.
-->
<template>
  <view v-bind="$attrs" :id="chassisHostId" class="nx-chassis" :class="{ 'nx-chassis--dialog-lifted': liftedLocks > 0, 'nx-chassis--reminder-in': reminderShift === 'in', 'nx-chassis--reminder-out': reminderShift === 'out' }" :lang="contentLang" :data-tab-key="tabHost ? tabLocationKey : undefined" :data-tab-revision="tabHost ? tabRevision : undefined" :data-page-visit="pageVisit" :data-page-visible="pageVisible && hostVisible ? 'true' : 'false'" style="background: var(--v5-bg)" :chrome-config="chromeConfiguration" :change:chrome-config="chromeView.update" :data-native-chrome="nativeChromeAttr" :data-native-chrome-reason="nativeChromeAttr ? nativeChromeReasonText : undefined" :data-native-chrome-active="nativeChromeOnScreen ? 'true' : undefined" :data-native-chrome-shown="webChromeHidden ? 'true' : undefined">
    <!-- Status bar safe area (real on device, ~0 on desktop H5) -->
    <DeviceStatusBar />

    <!-- Header brand row — TAB routes only (sub-pages carry their own back row) -->
    <view v-if="isTabRoute" class="nx-header" :style="{ top: statusBarHeight + 'px' }">
      <view class="nx-header__l">
        <BrandLockup :height="50" style="width:100%;height:100%" />
      </view>
      <view class="nx-header__center" />
      <view class="nx-header__r" :aria-hidden="nativeChromeOnScreen ? 'true' : undefined">
        <template v-if="activeTab === 'me'">
          <!-- #ifdef APP-PLUS -->
          <InviteScanEntry ref="scanEntry" icon-only :label="t.me.shortcutLabels.scan" data-header-action="scan" data-native-slot="scan">
            <LiquidGlass :radius="22" tone="control" backdrop=".nx-page-enter" />
            <view class="nx-header-scan-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M3 12h18" /></svg></view>
          </InviteScanEntry>
          <!-- #endif -->
          <!-- #ifndef APP-PLUS -->
          <view class="nx-icon-btn nx-design-glass" data-header-action="scan" role="button" tabindex="0" :aria-label="t.me.shortcutLabels.scan" @click="toast.info(t.me.scanAppOnly)" @keydown.enter.prevent="toast.info(t.me.scanAppOnly)" @keydown.space.prevent="toast.info(t.me.scanAppOnly)">
            <LiquidGlass :radius="22" tone="control" backdrop=".nx-page-enter" />
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3M3 12h18" /></svg>
          </view>
          <!-- #endif -->
        </template>
        <view v-else class="nx-icon-btn nx-design-glass" data-native-slot="search" role="button" tabindex="0" :aria-label="t.headerTitles.search" @click="goSearch"  @keydown.enter.prevent="onKeyboardActivate($event, goSearch)" @keydown.space.prevent="onKeyboardActivate($event, goSearch)">
          <LiquidGlass :radius="22" tone="control" backdrop=".nx-page-enter" />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </view>
	        <view class="nx-icon-btn nx-bell nx-design-glass" data-native-slot="bell" role="button" tabindex="0" :aria-label="unread !== null && unread > 0 ? t.notifs.drawerTitle + ' · ' + unreadLabel : unread === null ? t.notifs.drawerTitle + ' · ' + t.notifs.unreadUnavailable : t.notifs.drawerTitle" @click="goNotifications"  @keydown.enter.prevent="onKeyboardActivate($event, goNotifications)" @keydown.space.prevent="onKeyboardActivate($event, goNotifications)">
          <LiquidGlass :radius="22" tone="control" backdrop=".nx-page-enter" />
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
          <view v-if="unread !== null && unread > 0" class="nx-badge"><text class="nx-badge__t">{{ unreadLabel }}</text></view>
        </view>
      </view>
    </view>

    <!-- Registered sub-page header: round glass controls stay available while
         the bare title hides as content scrolls into the reserved header gap. -->
    <view v-if="!isTabRoute && navHeader" class="nx-navheader" :class="{ 'nx-navheader--capsule': navCapsule }" :style="{ top: statusBarHeight + 'px', height: navHeaderH + 'px' }">
      <LiquidGlass v-if="navCapsule" :radius="navHeaderH / 2" tone="navigation" backdrop=".nx-page-enter" />
      <view v-if="navHeader.noBack" class="nx-nav-side" aria-hidden="true" />
      <view v-else class="nx-nav-side" role="button" tabindex="0" :aria-label="t.privacy.back" :aria-hidden="nativeChromeOnScreen ? 'true' : undefined" @click="navBack"  @keydown.enter.prevent="onKeyboardActivate($event, navBack)" @keydown.space.prevent="onKeyboardActivate($event, navBack)">
        <view class="nx-nav-glass" data-native-slot="back">
          <LiquidGlass v-if="!navCapsule" :radius="18" tone="navigation" backdrop=".nx-page-enter" />
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </view>
      </view>
      <view class="nx-nav-titlewrap" :data-persistent="navCapsule ? 'true' : undefined">
        <text class="nx-nav-title">{{ navHeader.title }}</text>
        <text v-if="navHeader.subtitle" class="nx-nav-sub">{{ navHeader.subtitle }}</text>
      </view>
	      <view class="nx-nav-side" role="button" tabindex="0" :aria-label="unread !== null && unread > 0 ? t.notifs.drawerTitle + ' · ' + unreadLabel : unread === null ? t.notifs.drawerTitle + ' · ' + t.notifs.unreadUnavailable : t.notifs.drawerTitle" :aria-hidden="nativeChromeOnScreen ? 'true' : undefined" @click="goNotifications"  @keydown.enter.prevent="onKeyboardActivate($event, goNotifications)" @keydown.space.prevent="onKeyboardActivate($event, goNotifications)">
        <view class="nx-nav-glass" data-native-slot="navbell">
          <LiquidGlass v-if="!navCapsule" :radius="18" tone="navigation" backdrop=".nx-page-enter" />
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
          <view v-if="unread !== null && unread > 0" class="nx-nav-belldot" />
        </view>
      </view>
    </view>

    <!-- Scrollable content — a plain overflow:auto <view> (NOT <scroll-view>):
         uni's <scroll-view> renders on its own compositing layer, which makes
         the fixed chrome's backdrop-filter unable to frost the scrolled content
         (P-039) → chrome looks flat/opaque. A normal overflow:auto view shares
         the paint surface (exactly what the prototype's `absolute inset-0
         overflow-y-auto` div does) so the frosted glass renders. Pull-to-refresh
         is the prototype's own touch-gesture port (themed brand spinner). -->
    <view
      ref="scrollEl"
      class="nx-content nx-scroll"
      :class="{ 'nx-content--locked': scrollLocks > 0, 'nx-content--lifted': liftedLocks > 0 }"
    >
      <!-- themed pull-to-refresh indicator — anchored just below the header,
           centered in the pull gap. -->
      <view
        class="nx-refresher"
        :style="{ top: pullInset + 'px' }" style="transform: translate(-50%, -18px); opacity: 0; transition: transform .28s cubic-bezier(.16,1,.3,1), opacity .2s"
      >
        <view class="nx-refresher-icon">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M21 12a9 9 0 1 1-6.2-8.5" stroke="var(--v5-brand)" stroke-width="2.4" stroke-linecap="round" /><path d="M21 3v6h-6" stroke="var(--v5-brand)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </view>
      </view>
      <!-- pull translate wrapper — transform applies ONLY while pulling/refreshing.
           When idle it MUST carry NO transform: a lingering `translateY(0)`
           promotes this content to its own compositing layer, which the chrome's
           backdrop-filter cannot sample → the frosted glass shows nothing (looks
           opaque). Mirrors the prototype PullableContent ("transform must be
           ABSENT, not translateY(0), when idle"). (P-041) -->
      <view>
        <!-- Padded so content sits BELOW the header / ABOVE the tabbar, while the
             scroll container (.nx-content) spans the FULL chassis (top:0/bottom:0).
             This is the crux: content then scrolls BEHIND the frosted chrome and
             actually gets frosted. With the old top:contentTop inset, .nx-content
             clipped everything above the header so there was nothing behind the
             chrome to frost → it read as solid black. (P-041) `backwards` fill on
             the entrance so no transform lingers. -->
        <view class="nx-page-enter" :class="{ 'nx-page-enter--tab': isTabRoute }" :style="{ paddingTop: (contentTop + topInset) + 'px', paddingBottom: contentBottom }">
          <ChassisDialogScope :acquire="acquireLiftedScrollLock">
          <slot name="pageTop" />
          <!-- #ifdef APP-PLUS -->
          <view v-if="isTabRoute && pageVisible && hostVisible && noticeKey" class="nx-update-notice" role="status">
            <view><text class="block">{{ words.available }}</text><text class="nx-update-version">{{ current?.policy?.versionName }}</text></view>
            <button @click="viewUpdate">{{ words.view }}</button><button class="nx-update-close" :aria-label="words.close" @click="noticeKey = ''">×</button>
          </view>
          <!-- #endif -->
          <!-- Voucher fallback banner — chassis-injected at content top so the
               5 protected tab pages stay untouched (ALIGNMENT red-line). Self-
               hides unless a claimable voucher targets the current surface. -->
          <slot />
          </ChassisDialogScope>
        </view>
      </view>
    </view>

    <slot name="pageFixed" :top="contentTop + topInset" :nav-row-gap="ownNavRow ? reminderBarInset : 0" />
    <ReceiptModal v-if="active === 'earn'" :receipt="taskCenterReceipt" @close="taskCenterReceipt = null" />

    <!-- Bottom chrome: floating pill TabBar (tab routes) + home indicator (always) -->
    <view class="nx-tabbar-wrap">
      <!-- Anchor to the actual navigation height, including its safe area. -->
      <SupportBubble v-if="showFloatingSupport" :active="pageVisible && hostVisible" :dimmed="scrolling" :lift="supportLift" />
      <GlassSegments v-if="isTabRoute" :key="navigationReset" class="nx-tabbar-pill" data-native-slot="tabbar" :aria-hidden="nativeChromeOnScreen ? 'true' : undefined" variant="navigation" selection="flat" :options="navigationOptions" :model-value="activeTab" :from-value="navigationReset || nativeChromeOnScreen ? undefined : navigationFrom" :navigation-on-arrival="tabHost ? false : undefined" :still="nativeChromeOnScreen" @select="selectNavigation">
        <template #option="{ option: tab, selected }">
          <view class="nx-tab__icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none"
              :stroke="selected ? 'var(--v5-brand)' : 'var(--v5-ink-2)'"
              :stroke-width="selected ? 2.3 : 1.8" stroke-linecap="round" stroke-linejoin="round">
              <path :d="tab.icon" />
              <template v-if="tab.icon2"><path :d="tab.icon2" /></template>
            </svg>
          </view>
        </template>
      </GlassSegments>
      <DeviceHomeIndicator />
    </view>

    <!-- Chassis-level overlays (each self-gates on its own store's open state,
         mirroring the prototype IOSFrame). Ported P-043. -->
    <template v-if="showBusinessOverlays">
      <TrialClaimSheet />
      <VoucherClaimSheet />
      <SlotActionSheet />
      <TradeinSheets ref="tradeinSheets" :active="pageVisible && hostVisible" :checkout-capacity-target="checkoutCapacityTarget" @checkout-capacity-cleared="emit('checkout-capacity-cleared', $event)" />
      <LuckySpinSheet />
      <StickyCtaBar />
      <!-- 待支付浮动条:结算扫码步开出的那笔发票还没付,全站置顶提醒 + 一键回到同一笔。
           自隐藏:无在途会话 / 已过期 / 结算页正在展示它。位置见 pendingBarTop / pendingBarInset。 -->
      <PendingCheckoutBar :top="pendingBarTop" />
      <!-- 客服强提醒(03 §3.5 / 04 §4.5):弹窗只在可见页挂,悬浮条与让位同一谓词。 -->
      <StrongReminderBar :show="reminderBarVisible && reminderBarPlaced" :top="reminderBarTop" :active="pageVisible && hostVisible" />
      <StrongReminderDialog :active="pageVisible && hostVisible" />
    </template>

    <!-- Global overlay host (toast / confirm / netError) -->
    <GlobalUi />
  </view>
</template>

<script setup lang="ts">
import { rememberGlassNavigation, consumeGlassNavigation } from "@/lib/liquid-glass-core";
import { ref, readonly, computed, watch, onMounted, onUnmounted, inject, provide, getCurrentInstance, shallowRef, type ComputedRef } from "vue";
import { CHASSIS_QUERY_SCOPE, CHASSIS_SCROLLING } from "@/composables/use-loops-in-view";
import { checkoutKeepResumeKey, openCheckoutCapacityProgressKey, reportCheckoutKeepResumeKey } from "@/components/checkout/checkout-keep-resume";
import { onShow, onHide } from "@dcloudio/uni-app";
import BrandLockup from "@/components/brand-lockup.vue";
// #ifdef APP-PLUS
import InviteScanEntry from "@/components/team/invite-scan-entry.vue";
// #endif
import GlobalUi from "@/components/global-ui.vue";
import ChassisDialogScope from "@/components/chassis-dialog-scope.vue";
import ReceiptModal from "@/components/me/receipt-modal.vue";
import { taskCenterReceiptKey, type OpenTaskReceipt } from "@/store/receipts";
import { toast } from "@/store/ui";
import SupportBubble from "@/components/support/support-bubble.vue";
import { PAYMENT_BAR_HEIGHT_KEY } from "@/store/purchase-payment";
import TrialClaimSheet from "@/components/trial-claim-sheet.vue";
import SlotActionSheet from "@/components/slot-action-sheet.vue";
import StickyCtaBar from "@/components/sticky-cta-bar.vue";
import PendingCheckoutBar from "@/components/pending-checkout-bar.vue";
import StrongReminderBar from "@/components/support/strong-reminder-bar.vue";
import StrongReminderDialog from "@/components/support/strong-reminder-dialog.vue";
import { useStrongReminder } from "@/store/strong-reminder";
import TradeinSheets from "@/components/tradein-sheets.vue";
import LuckySpinSheet from "@/components/lucky-spin-sheet.vue";
import VoucherClaimSheet from "@/components/voucher-claim-sheet.vue";
import DeviceHomeIndicator from "@/components/device/device-home-indicator.vue";
import DeviceStatusBar from "@/components/device/device-status-bar.vue";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
// #ifdef APP-PLUS
import { current, noticeKey, updateRoute, words } from "@/services/native-update";
// #endif
import { useNotifications } from "@/store/notifications";
import { useConversations } from "@/store/conversations";
import { useMessageDrawer } from "@/store/message-drawer";
import { formatUnreadBadge } from "@/lib/unread-badge";
import { useRefresh } from "@/store/refresh";
import { DIALOG_SCROLL_LOCK } from "@/composables/use-dialog-a11y";
import { useVisibleModalHost, visibleModalExiting, visibleModalOccupied } from "@/composables/use-visible-modal";
import { useTheme } from "@/store/theme";
import { useConfig } from "@/store/config";
import { describeNativeChrome, mountNativeChromeHost, NATIVE_SEGMENTS, nativeChromeEligibility, pushNativeChrome, type NativeChromeButton, type NativeChromeEvent, type NativeChromeState, type NativeSegmentEntry } from "@/lib/native-chrome";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { remoteApiEnabled } from "@/api/runtime";
import { runPassiveTabRead } from "@/lib/passive-tab-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { usePageHeader } from "@/store/page-header";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialConfig } from "@/store/trial-config";
import { useVoucher } from "@/store/voucher";
import { useVoucherClaimSheet } from "@/store/voucher-claim-sheet";
import { usePendingCheckout } from "@/store/pending-checkout";
import { PENDING_BAR_INSET_KEY, REMINDER_BAR_INSET_KEY, SUB_PAGE_HEADER_HEIGHT_KEY } from "@/store/pending-checkout-core";
import { usePopupArbiter, type PopupId } from "@/store/popup-arbiter";
import { navBack as navBackTo, navTo } from "@/lib/route";
import { isCurrentNativeTab } from "@/lib/native-tab-navigation";
import { isStaticReviewRoute } from "@/lib/static-review-routes";
import { h5DevicePreviewStatusBarHeight } from "@/lib/device-preview";
import { resolveChassisScrollElement, scrollCurrentTabToTop, scrollNativeCurrentTabToTop } from "@/lib/chassis-scroll";
import { registerPageRecovery, registerVisiblePullRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { createVoucherPopupScheduler } from "@/lib/voucher-popup-scheduler";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { captureRuntimeRevision, isCurrentRuntimeRevision, subscribeRuntimeRevision, type RuntimeRevisionScope } from "@/api/order-api";
import type { RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { isAcceptanceObservationModalOpen, onAcceptanceObservationModalClosed, onAcceptanceObservationModalOpened } from "@/services/behavior-analytics";

// #ifdef APP-PLUS
function viewUpdate() {
  noticeKey.value = "";
  navTo(updateRoute);
}
// #endif

// Uni forwards query parameters such as product `id` through the page root.
// Bind fallthrough attrs explicitly so they cannot replace the view adapter's ID.
defineOptions({ inheritAttrs: false, methods: {
  // App-Plus callMethod resolves vm.proxy, which does not expose script-setup bindings.
  onChassisScrolling(this: { $: { exposed: { receiveChassisScrolling(value: boolean): void } | null } }, value: boolean) { this.$.exposed?.receiveChassisScrolling(value); },
  onChassisRefresh(this: { $: { exposed: { receiveChassisRefresh(visit: string): void } | null } }, visit: string) { this.$.exposed?.receiveChassisRefresh(visit); },
  onNativeScrollLoadMore(this: { $: { exposed: { receiveNativeScrollLoadMore(key: string): void } | null } }, key: string) { this.$.exposed?.receiveNativeScrollLoadMore(key); },
} });
const taskCenterReceipt = ref<OpenTaskReceipt>(null);
provide(taskCenterReceiptKey, taskCenterReceipt);

const props = withDefaults(defineProps<{
  active?: "home" | "earn" | "store" | "team" | "me";
  logicalRoute?: string;
  tabLocationKey?: string;
  tabHost?: boolean;
  hostVisible?: boolean;
  navCapsule?: boolean;
  scrollLoadKey?: string;
  checkoutCapacityTarget?: string | null;
  // The page draws its own navigation row at the top of #pageFixed and reports where it ends (reportPageNavRow).
  fixedNavRow?: boolean;
}>(), { hostVisible: true });

const emit = defineEmits<{
  (event: "scroll-load-more"): void;
  (event: "checkout-capacity-cleared", target: string): void;
}>();
const checkoutKeepResume = inject(checkoutKeepResumeKey, null);
const tradeinSheets = ref<InstanceType<typeof TradeinSheets> | null>(null);
if (checkoutKeepResume) {
  provide(reportCheckoutKeepResumeKey, resume => {
    if (!resume || resume.target === props.checkoutCapacityTarget) checkoutKeepResume.value = resume;
  });
  provide(openCheckoutCapacityProgressKey, row => tradeinSheets.value?.openCapacityProgress(row) ?? false);
}
const t = useT();
// The App build has no document in the logic layer; the shell root carries the language for :lang() rules.
const contentLang = computed(() => useLocaleStore().code);
const notifications = useNotifications();
const conversations = useConversations();
const messageDrawer = useMessageDrawer();
const refresh = useRefresh();
const trialClaimSheet = useTrialClaimSheet();
const pageHeader = usePageHeader();
const freeTrial = useFreeTrial();
const trialConfig = useTrialConfig();
const voucher = useVoucher();
const voucherClaimSheet = useVoucherClaimSheet();
const pendingCheckout = usePendingCheckout();
const popupArbiter = usePopupArbiter();

type VoucherPopupRequestScope = {
  account: RemoteAccountRequest;
  commerce: RuntimeRevisionScope;
};

function captureVoucherPopupScope(): VoucherPopupRequestScope {
  return { account: captureAccountScope(), commerce: captureRuntimeRevision() };
}

function isCurrentVoucherPopupScope(scope: VoucherPopupRequestScope): boolean {
  return isCurrentAccountScope(scope.account) && isCurrentRuntimeRevision(scope.commerce);
}

let autoPushMounted = false;
const voucherPopupScheduler = createVoucherPopupScheduler<VoucherPopupRequestScope>({
  isHome: () => false, // Marketing is user-initiated from the single home benefit slot.
  isObservationModalOpen: isAcceptanceObservationModalOpen,
  isBlockingSheetOpen: () => popupArbiter.automaticEntryBlocked,
  sessionShownCount: () => voucherClaimSheet.sessionShownCount,
  cadence: () => voucher.autoPopupCadence,
  captureScope: captureVoucherPopupScope,
  isCurrentScope: isCurrentVoucherPopupScope,
  tryAutoPush: (options) => {
    if (!popupArbiter.acquire("voucher-claim")) return false;
    const opened = voucherClaimSheet.tryAutoPush({ surface: "home", ...options });
    if (!opened) popupArbiter.release("voucher-claim"); // persist-verdict-ok: 弹层令牌释放(popup-arbiter),void 无判决,非资金 / 落盘原语
    else stopAutoPush();
    return opened;
  },
  markPopupSeen: (voucherId) => voucher.markPopupSeen(voucherId),
});
let stopObservationOpened: (() => void) | null = null;
let stopObservationClosed: (() => void) | null = null;
let stopVoucherRunScope: (() => void) | null = null;

function bindVoucherClaimSheetScope(): void {
  const account = captureAccountScope();
  const commerce = captureRuntimeRevision();
  voucherClaimSheet.bindScope({
    accountKey: account.accountKey,
    accountEpoch: account.epoch,
    runId: commerce.runId,
    runEpoch: commerce.epoch,
  });
}

// ── 首页自动弹层编排(主人 2026-08-16 拍板 A1 / B1 / C1)──────────────────────
// 旧写法是两条各自独立的定时器 + 两两手写 `!对方.open`,优先级只体现为 1300ms 与
// 1500ms 的延迟之差 —— 那是一段 200ms 的赛跑,不是一条规则。实测出的三条缺陷:
//   ① 庆祝浮层对谁都不让,画在领取弹层之上并模糊背景(两两互斥不封闭,加第三个面必漏);
//   ② 资格在挂载那一刻就锁死,而 remote 档下代金券目录是异步拉回来的,那时还是空的
//      → 代金券的定时器根本没排上,试用无人竞争地弹出,漏斗顺序被静默反转;
//   ③ 谁先弹取决于两个延迟数字,改延迟 = 不知情地改掉漏斗顺序。
// 现在:一条安顿定时器 + 一张优先级表(store/popup-arbiter)。到点后按优先级顺序
// 逐个问「你现在够条件吗」,第一个够的拿走令牌。
// 🔴 B1「一次进首页只弹一个」由「只评出一个赢家、评出即停表」自然成立 —— 不另设闩:
//    赢家关掉之后不会再有第二个候选被评,因为表已经停了。
// Marketing sheets open only after an explicit user action.
function stopAutoPush() { voucherPopupScheduler.cancel(); }

// 令牌跟着弹层的真实开合走 —— 从 banner 手动打开的也算占屏,庆祝浮层同样要让路。
// 写成 watch 而不是散在各个关闭路径上:关闭出口有好几个(hide / closeTransient /
// 直接置 open),漏接任何一个都会把令牌永久扣住,之后谁都再弹不出来。
function syncSheetToken(id: PopupId, open: boolean) {
  if (open) popupArbiter.acquire(id);
  else popupArbiter.release(id); // persist-verdict-ok: 弹层令牌释放(popup-arbiter),void 无判决,非资金 / 落盘原语
}
watch(
  [() => voucherClaimSheet.open, () => trialClaimSheet.open],
  ([voucherOpen, trialOpen]) => {
    syncSheetToken("voucher-claim", voucherOpen);
    syncSheetToken("trial-claim", trialOpen);
  },
  { immediate: true },
);

// Real DOM scrolling, position memory and pull gestures belong to renderjs on
// both App and H5. Only scrolling edges and an explicit refresh intent cross back.
const scrollEl = ref<unknown>(null);
const scrolling = ref(false);
provide(CHASSIS_SCROLLING, readonly(scrolling));
provide(CHASSIS_QUERY_SCOPE, getCurrentInstance()!.proxy!);
const scrollLocks = ref(0);
// Locks held by dialogs inside the scroller (ChassisDialogScope): they also lift the scroller over the chrome (see the
// .nx-content--lifted rule). Dialogs outside it only hold the page still.
const liftedLocks = ref(0);
function holdScrollLock(lifted: boolean): () => void {
  scrollLocks.value += 1;
  if (lifted) liftedLocks.value += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    scrollLocks.value -= 1;
    if (lifted) liftedLocks.value -= 1;
  };
}
provide(DIALOG_SCROLL_LOCK, () => holdScrollLock(false));
const acquireLiftedScrollLock = () => holdScrollLock(true);

// H5-only DOM access for the existing same-tab return-to-top action.
function chassisScrollDom(): HTMLElement | null {
  return resolveChassisScrollElement(scrollEl.value, () => null);
}

// ── route self-detection (mirrors the prototype root layout) ──
const TAB_ROUTE_KEY: Record<string, "home" | "earn" | "store" | "team" | "me"> = {
  "pages/index/index": "home",
  "pages/earn/earn": "earn",
  "pages/store/store": "store",
  "pages/team/team": "team",
  "pages/me/me": "me",
};
function readRoute(): string {
  if (props.logicalRoute) return props.logicalRoute;
  try {
    const ps = getCurrentPages();
    const route = ps.length ? ((ps[ps.length - 1] as { route?: string }).route ?? "") : "";
    if (route) return route;
  } catch {
    // fall through to H5 hash fallback
  }
  // #ifdef H5
  try {
    return window.location.hash.replace(/^#\/?/, "").replace(/^\//, "");
  } catch {
    return "";
  }
  // #endif
  return "";
}
const route = ref(readRoute());
const pageVisible = ref(true);
useVisibleModalHost(() => pageVisible.value && props.hostVisible, route);
onMounted(() => {
  autoPushMounted = true;
  bindVoucherClaimSheetScope();
  stopVoucherRunScope = subscribeRuntimeRevision(() => {
    bindVoucherClaimSheetScope();
    voucherPopupScheduler.cancel();
    if (readRoute() === "pages/index/index") voucherPopupScheduler.schedule();
  });
  route.value = readRoute();
  const closeTransient = (trialClaimSheet as { closeTransient?: () => void }).closeTransient;
  if (typeof closeTransient === "function") closeTransient();
  else trialClaimSheet.open = false;
  voucherClaimSheet.closeTransient();

  // 首页自动弹层编排入口(编排规则见文件上半部 autoPushCandidates / runAutoPushRound)。
  // 挂载即排一条安顿定时器;到点评一轮,评不出赢家就有界重试(等异步目录到货),
  // 直到有人弹出 / 离开首页 / 超时。isHome 守卫让受保护的 index.vue 不必被编辑
  // (ALIGNMENT 红线);路由在**触发时**复检,绝不弹到延迟期间跳过去的别的页上。
  beginHomeAutoPush(true);
});
function beginHomeAutoPush(newVisit: boolean) {
  stopAutoPush();
  voucherPopupScheduler.cancel();
  stopObservationOpened?.(); stopObservationOpened = null;
  stopObservationClosed?.(); stopObservationClosed = null;
  if (props.hostVisible && isHome.value) {
    if (newVisit) popupArbiter.beginHomeVisit();
    voucherPopupScheduler.schedule();
    stopObservationOpened = onAcceptanceObservationModalOpened(() => {
      voucherPopupScheduler.onObservationModalOpened(captureVoucherPopupScope());
    });
    stopObservationClosed = onAcceptanceObservationModalClosed(({ token }) => {
      voucherPopupScheduler.onObservationModalClosed(token);
    });

  }
}
watch(() => [props.logicalRoute, props.tabLocationKey], () => {
  if (!props.tabHost) return;
  route.value = readRoute();
  // The view controller restores each tab after its retained content is visible.
});
watch(() => [route.value, props.hostVisible], ([current], [previous]) => {
  if (autoPushMounted && props.tabHost) beginHomeAutoPush(current !== previous);
});
onUnmounted(() => {
  autoPushMounted = false;
  voucherPopupScheduler.cancel();
  stopVoucherRunScope?.();
  stopVoucherRunScope = null;
  stopObservationOpened?.();
  stopObservationOpened = null;
  stopObservationClosed?.();
  stopObservationClosed = null;
  stopAutoPush();
});

watch(
  () => voucher.autoPopupCadence,
  () => {
    if (autoPushMounted) voucherPopupScheduler.schedule();
  },
  { deep: true },
);

const routeTab = computed(() => TAB_ROUTE_KEY[route.value]);
const showBusinessOverlays = computed(() => !!route.value && !isStaticReviewRoute(route.value));
// Tab route when the current route is one of the 5 mains. First-frame fallback:
// if the route isn't resolved yet but the page passed a tab `active` prop AND no
// route string, treat as tab (the 5 tab pages always pass it; sub-pages resolve
// their route synchronously so won't be mis-flagged).
const isTabRoute = computed(() => routeTab.value !== undefined || (route.value === "" && !!props.active));
const activeTab = computed(() => routeTab.value ?? props.active ?? "home");
const isHome = computed(() => activeTab.value === "home");

// Sub-page nav header (registered via useSetPageHeader). Null on tab routes → brand
// row. navHeaderH drives both the row height and the content-top inset, so only
// converted sub-pages get the inset (un-converted ones keep contentTop+0, unchanged).
// iOS 26+ native chrome only: the native gate and mount state live here because the held header below needs them.
const nativeChromeGate = nativeChromeEligibility();
const nativeChromeStatus = ref<"off" | "pending" | "on">("off");
const liveNavHeader = computed(() => (isTabRoute.value ? null : pageHeader.header));
// A page covered by another page loses its entry in the global header store on onHide. While its native back and bell are
// mounted it keeps the header it had at that moment, so they stay in place (with their DOM placeholders) and move with the
// page; the foreground removing the header, or unmounting, still takes them down. Native chrome off: the live header, as before.
const heldNavHeader = shallowRef(liveNavHeader.value);
if (nativeChromeGate?.ok) watch([liveNavHeader, pageVisible, () => props.hostVisible], ([header, visible, hostShown]) => {
  if (visible && hostShown) heldNavHeader.value = header;
});
const navHeader = computed(() => (nativeChromeStatus.value !== "off" && !(pageVisible.value && props.hostVisible)
  ? heldNavHeader.value : liveNavHeader.value));
const navHeaderH = computed(() => (navHeader.value ? (navHeader.value.subtitle ? 56 : 44) : 0));
function navBack() {
  // Stack-aware back: pop real history (restores prev page + scroll), else fall
  // back to the declared backHref. navigateBack alone no-ops on cold-open (P-054).
  navBackTo(navHeader.value?.backHref);
}

function onKeyboardActivate(event: KeyboardEvent, action: () => void) {
  if (event.repeat) return;
  action();
}

const unread = computed(() => messageDrawer.actionableUnread);
const unreadLabel = computed(() => formatUnreadBadge(unread.value));

// ── layout insets ──
const statusBarHeight = computed(() => {
  try {
    return uni.getSystemInfoSync().statusBarHeight || h5DevicePreviewStatusBarHeight();
  } catch {
    return h5DevicePreviewStatusBarHeight();
  }
});
const HEADER_H = 56;
// Preserve the existing floor clearance while the navigation rail changes height.
// Gaps above the home-indicator spacer (var(--nx-tray-bottom): 22px, more above Android's three buttons).
const TABBAR_CLEARANCE = 14; // in addition to the responsive rail height
const SUB_BOTTOM = 18;
const contentTop = computed(() => statusBarHeight.value + (isTabRoute.value ? HEADER_H : navHeaderH.value));
const showFloatingSupport = computed(() => isTabRoute.value && ['home', 'earn', 'team'].includes(activeTab.value));
// The floating payment bar writes its measured height here (0 while hidden); this side only reads it (user 2026-11-24).
const paymentBarHeight = ref(0);
provide(PAYMENT_BAR_HEIGHT_KEY, paymentBarHeight);
const paymentBarClearance = computed(() => (paymentBarHeight.value > 0 ? paymentBarHeight.value + 12 : 0));
// The support shortcut moves up above the bar while it shows, and back when it closes.
const supportLift = computed(() => (showFloatingSupport.value ? paymentBarClearance.value : 0));
// Let the last page action scroll fully above the floating support shortcut and the payment bar.
const contentBottom = computed(() => isTabRoute.value
  ? `calc(var(--nx-tabbar-height, 56px) + var(--nx-tray-bottom) + ${TABBAR_CLEARANCE + (showFloatingSupport.value ? 60 : 0) + paymentBarClearance.value}px)`
  : `calc(var(--nx-tray-bottom) + ${SUB_BOTTOM + paymentBarClearance.value}px)`);
// ── 待支付浮动条的落位 ──
// 浮动条永远占 chrome 之下自己的一条带(top = contentTop + 8),页面内容整体下让 PENDING_BAR_INSET,
// 任何页都不被盖住:tab 页 / useSetPageHeader 子页的 chassis 头在带之上;用 sub-page-header(内容内
// sticky 行)的子页,那一行随内容一起下让,并经 provide 拿到同一个内缩值当自己的 sticky top —— 滚动时
// 钉在带的下沿,不再从浮动条底下穿过。(此前只给有 chassis 头的页内缩,~55 个 sub-page-header 子页的
// 首屏被压 36px:独立审查按像素常量推算 + Playwright 实测 daily / wallet-nex 页 overlap=36。)
const PENDING_BAR_INSET = 60;
// 与渲染条件同谓词:静态审查路由 / 首帧 route 未解析时条不渲染,内容也不能白让一带。
const pendingBarVisible = computed(() => !!pendingCheckout.barSession && showBusinessOverlays.value);
const pendingBarTop = computed(() => contentTop.value + 8);
const pendingBarInset = computed(() => (pendingBarVisible.value ? PENDING_BAR_INSET : 0));
provide(PENDING_BAR_INSET_KEY, pendingBarInset);
// ── 客服强提醒悬浮条的落位(04 §4.5)──
// 条在本页导航行下沿 +8:Tab 页 / useSetPageHeader 子页是 chassis 头(contentTop),用 SubPageHeader 的子页是内容里那一行
// (它把实测行高写进 subPageHeaderHeight)。有条时内容让出 72(8+56+8),无条 0,只在这里算一次:
//   · 没有页内操作栏:72 进内容上缘、页面顶部固定区和下拉指示(topInset / pullInset);
//   · 有 SubPageHeader:那一行仍钉在状态栏下(sticky top 只吃待支付条),72 加在它自己的下边距上;
//     下拉指示由 renderjs 加该行实测高(含这段边距),落在条与内容之间。
const strongReminder = useStrongReminder();
const REMINDER_BAR_INSET = 72;
// Once up, the bar stays until surface is "none": a newer reminder's dialog opens over it, the bar keeps its last message
// under the mask and the content keeps its 72 (the bar swaps its words after the dialog collapses).
const reminderBarHeld = ref(strongReminder.surface === "bar");
watch(() => strongReminder.surface, (surface) => { if (surface !== "dialog") reminderBarHeld.value = surface === "bar"; });
const reminderBarVisible = computed(() => showBusinessOverlays.value && strongReminder.reminder !== null
  && (strongReminder.surface === "bar" || (strongReminder.surface === "dialog" && reminderBarHeld.value)));
const reminderBarInset = computed(() => (reminderBarVisible.value ? REMINDER_BAR_INSET : 0));
provide(REMINDER_BAR_INSET_KEY, reminderBarInset);
const subPageHeaderHeight = ref(0);
provide(SUB_PAGE_HEADER_HEIGHT_KEY, subPageHeaderHeight);
// A page whose own navigation row sits in #pageFixed (fixedNavRow: pages/me/notifications) cannot inject, so it reports
// where that row ends, measured from the slot's top, through the chassis ref. The row counts like SubPageHeader's from the
// first frame: the slot's top leaves out the 72, the page puts the slot's navRowGap under its row and marks the parts below
// it .nx-reminder-yield, which tween with the content; the bar itself waits for the measurement, then sits 8 below the row.
function reportPageNavRow(bottom: number) { if (bottom > 0) subPageHeaderHeight.value = bottom; }
const ownNavRow = computed(() => props.fixedNavRow || subPageHeaderHeight.value > 0);
const reminderBarPlaced = computed(() => !props.fixedNavRow || subPageHeaderHeight.value > 0);
const topInset = computed(() => pendingBarInset.value + (ownNavRow.value ? 0 : reminderBarInset.value));
const pullInset = computed(() => contentTop.value + topInset.value);
const reminderBarTop = computed(() => contentTop.value + pendingBarInset.value + subPageHeaderHeight.value + 8);
// 弹窗收起成条 / 条撤下时,可见页的内容用位移补间让出或收回 72(只动 transform,结束后不留 transform,P-041);
// 不可见页直接让位。SubPageHeader 那一行用反向补间留在原位(见样式里的 :deep(.spv))。
const reminderShift = ref<"in" | "out" | null>(null);
let reminderShiftTimer: ReturnType<typeof setTimeout> | undefined;
watch(() => [reminderBarVisible.value, strongReminder.surface] as const, ([shown], [wasShown, previousSurface]) => {
  if (shown === wasShown || !pageVisible.value || !props.hostVisible) return;
  if (shown && previousSurface !== "dialog") return;
  clearTimeout(reminderShiftTimer);
  reminderShift.value = shown ? "in" : "out";
  reminderShiftTimer = setTimeout(() => { reminderShift.value = null; }, shown ? 360 : 240);
});
onUnmounted(() => clearTimeout(reminderShiftTimer));

// lucide-style outline paths (Home / Zap / ShoppingBag / Users / User)
const tabs = computed(() => [
  { key: "home", route: "/pages/index/index", label: t.value.tabs.home, icon: "M3 10.5 11.2 3.2a1.2 1.2 0 0 1 1.6 0L21 10.5", icon2: "M5 9.5V20a1 1 0 0 0 1 1h3v-6h6v6h3a1 1 0 0 0 1-1V9.5" },
  { key: "earn", route: "/pages/earn/earn", label: t.value.tabs.earn, icon: "M13 2 4.5 13.5H11l-1 8.5L19.5 10H13z" },
  { key: "store", route: "/pages/store/store", label: t.value.tabs.store, icon: "M5 8h14l-1 12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z", icon2: "M9 8V6a3 3 0 0 1 6 0v2" },
  { key: "team", route: "/pages/team/team", label: t.value.tabs.team, icon: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", icon2: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 20v-2a4 4 0 0 0-3-3.8" },
  { key: "me", route: "/pages/me/me", label: t.value.tabs.me, icon: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", icon2: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8" },
]);

function go(tab: { key: string; route: string }, reason = "activation") {
  if (props.tabHost) {
    const attempt = ++navigationAttempt;
    // Props can still describe A while the service has already selected B.
    // Decide same-tab taps from the host's synchronous route, including B→A.
    if (isCurrentNativeTab(tab.route)) {
      const pages = getCurrentPages();
      scrollNativeCurrentTabToTop(pages[pages.length - 1]);
    } else {
      void navTo(tab.route).then(ok => { if (!ok && attempt === navigationAttempt) navigationReset.value++; });
    }
    return;
  }
  // #ifdef APP-PLUS
  if (navigationPending) return;
  // #endif
  // 再点当前 tab = 回到顶部(《05》§5.3);原实现直接 return,实测 scrollTop
  // 900→900 零位移,是全站唯一「点了没反应」的控件。
  // behavior 显式跟随系统「减少动态」偏好——CSS 的 scroll-behavior 兜底管不到
  // JS scrollTo 的显式 behavior 参数。App 端无 matchMedia,try 兜住即可。
  if (tab.key === activeTab.value) {
    // #ifdef APP-PLUS
    const pages = typeof getCurrentPages === "function" ? getCurrentPages() : [];
    scrollNativeCurrentTabToTop(pages[pages.length - 1]);
    // #endif
    // #ifndef APP-PLUS
    const dom = chassisScrollDom();
    if (!dom) return;
    let reduce = false;
    try { reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { /* App 端无 matchMedia */ }
    scrollCurrentTabToTop(dom, reduce);
    // #endif
    return;
  }
  let from: string = activeTab.value;
  // A native drag already moved the lens under the finger in the outgoing view.
  // #ifdef APP-PLUS
  if (reason === "drag") from = tab.key;
  // #endif
  // The native bar animates its own selection; no web flight is handed to the next page meanwhile.
  if (!nativeChromeOnScreen.value) rememberGlassNavigation(from, tab.key);
  // #ifdef APP-PLUS
  navigationPending = true;
  void navTo(tab.route).then(ok => {
    navigationPending = false;
    if (!ok) {
      if (!nativeChromeOnScreen.value) rememberGlassNavigation(activeTab.value, activeTab.value);
      navigationReset.value++;
    }
  });
  // #endif
  // #ifndef APP-PLUS
  void navTo(tab.route);
  // #endif
}
function goSearch() {
  navTo("/pages/search/search");
}
// Every bell opens the full-page center; back restores its origin page.
function goNotifications() {
  messageDrawer.show();
}

import LiquidGlass from "@/components/liquid-glass.vue";
import GlassSegments from "@/components/glass-segments.vue";

const chassisHostId = `nx-chassis-host-${getCurrentInstance()!.uid}`;
const shellVisible = computed(() => pageVisible.value && props.hostVisible && showBusinessOverlays.value);
const shellActive = () => shellVisible.value && foregroundReadAllowed();
useBoundAccountRead({
  visible: shellVisible,
  sharedKey: "shell-unread-summary",
  read: () => Promise.allSettled([
    runPassiveTabRead(
      "notifications",
      () => notifications.refreshRemote(undefined, shellActive),
      undefined,
      () => notifications.hasRemoteSnapshot && !notifications.loading && !notifications.readError,
    ),
    conversations.readReady()
      ? runPassiveTabRead(
          "conversations",
          () => conversations.refresh(shellActive),
          { owner: conversations.scopeInvalidated },
          () => conversations.inboxRead && !conversations.loading && !conversations.error,
        )
      : undefined,
  ]),
});
const currentRoutePath = computed(() => route.value.split("?")[0]);
const shellNotificationsRecoveryHost = computed(() => shellVisible.value && currentRoutePath.value !== "pages/me/notifications");
const shellConversationsRecoveryHost = computed(() => shellVisible.value
  && currentRoutePath.value !== "pages/me/notifications"
  && currentRoutePath.value !== "pages/support/messages");
useAutoRecovery({
  active: () => shellNotificationsRecoveryHost.value && remoteApiEnabled && protectedReadReady(),
  failed: () => notifications.readRetryable && !notifications.loading,
  retry: () => notifications.refreshRemote(undefined, () => shellNotificationsRecoveryHost.value && foregroundReadAllowed()),
  retryNotBefore: () => notifications.retryNotBefore(),
});
useAutoRecovery({
  active: () => shellConversationsRecoveryHost.value && remoteApiEnabled && protectedReadReady(),
  failed: () => conversations.inboxRetryable && !conversations.loading,
  retry: () => conversations.refresh(() => shellConversationsRecoveryHost.value && foregroundReadAllowed()),
  retryNotBefore: conversations.inboxRetryNotBefore,
});
const voucherReadHost = computed(() => pageVisible.value && props.hostVisible && [
  "pages/index/index", "pages/store/store", "pages/me/me", "pages/me/rewards", "pages/me/rewards-list",
].includes(route.value.split("?")[0]));
useAutoRecovery({
  active: () => voucherReadHost.value && (voucherClaimSheet.open || voucher.needsClaimRead),
  failed: () => !voucher.remoteDenial && (voucher.needsClaimRead || (voucherClaimSheet.open && voucher.remoteStatus === "error")),
  retry: voucher.retryRemoteRead,
  retryNotBefore: voucher.retryNotBefore,
  eventRead: true,
  repeatMs: 30_000,
});
function recoverVisibleVoucher() {
  return voucherReadHost.value && voucher.remoteDenial ? voucher.refreshRemote(true) : Promise.resolve(false);
}
watch(voucherReadHost, (visible, _previous, onCleanup) => {
  if (!visible) return;
  onCleanup(registerPageRecovery({
    failed: () => !!voucher.remoteDenial, pending: () => false, retry: recoverVisibleVoucher, quiet: () => false,
  }));
}, { immediate: true });
watch(() => voucherReadHost.value && foregroundReadAllowed(), visible => {
  if (visible) void recoverVisibleVoucher();
}, { immediate: true, flush: "post" });
const canPullRefresh = computed(() => pageVisible.value && props.hostVisible && scrollLocks.value === 0);
watch(canPullRefresh, (available, _previous, onCleanup) => {
  if (available) onCleanup(registerVisiblePullRefresh());
}, { immediate: true });
const scrollVisit = ref(0);
const pageVisit = ref(0);
watch(() => props.scrollLoadKey, () => { scrollVisit.value++; }, { flush: "sync" });
const tabRevision = ref(0);
watch(() => props.tabLocationKey, () => { tabRevision.value += 1; }, { flush: "sync" });
onShow(() => { scrollVisit.value++; pageVisit.value++; pageVisible.value = true; });
onHide(() => { scrollVisit.value++; pageVisible.value = false; });
let scrollDiagnostics = false;
let nativeScrollBridge = false;
// #ifdef APP-PLUS
scrollDiagnostics = import.meta.env.VITE_UVEL_SCROLL_DEBUG === "true";
nativeScrollBridge = true;
// #endif
const chromeConfiguration = computed(() => ({ hostId: chassisHostId, tabKey: props.tabHost ? props.tabLocationKey : undefined, tabRevision: props.tabHost ? tabRevision.value : undefined, visible: pageVisible.value && props.hostVisible, pageVisit: pageVisit.value, memoryKey: !props.tabHost && isTabRoute.value ? route.value || props.active : undefined, visit: `${scrollVisit.value}:${tabRevision.value}`, isRefreshing: refresh.isRefreshing, scrollLocks: scrollLocks.value, pullInset: pullInset.value, debug: scrollDiagnostics, scrollKey: nativeScrollBridge && props.scrollLoadKey !== undefined ? `${scrollVisit.value}:${props.scrollLoadKey}` : undefined }));
// renderjs owns the real WebView scroller; only this visible list may consume its receipt.
function receiveNativeScrollLoadMore(key: string) {
  if (nativeScrollBridge && pageVisible.value && props.hostVisible && key === chromeConfiguration.value.scrollKey) emit("scroll-load-more");
}
function receiveChassisScrolling(value: boolean) {
  scrolling.value = value;
}
function receiveChassisRefresh(visit: string) {
  if (canPullRefresh.value && visit === chromeConfiguration.value.visit && !refresh.isRefreshing) void refresh.refresh();
}
defineExpose({ receiveNativeScrollLoadMore, receiveChassisScrolling, receiveChassisRefresh, reportPageNavRow });
declare const chromeView: { update(value: import("@/lib/liquid-glass-view").ChassisConfiguration): void };
const navigationOptions = computed(() => tabs.value.map(tab => ({ ...tab, value: tab.key })));
const navigationFrom = consumeGlassNavigation(activeTab.value);
let navigationPending = false;
let navigationAttempt = 0;
const navigationReset = ref(0);
function selectNavigation(value: string, reason: string) {
  const tab = tabs.value.find(item => item.key === value);
  if (tab) go(tab, reason);
}

// ── iOS 26+ native chrome (lib/native-chrome.ts) ──
// UIKit draws the tab bar and the round header buttons over this page's WebView. The web controls stay in the layout,
// hidden, so contentBottom, the payment bar, the support bubble and StickyCtaBar keep measuring the same rects. A modal
// over this page brings the web chrome back under its mask (03 §3.5); a page covered by another page keeps the native
// controls (they move with it) but turns off their touches and VoiceOver.
const theme = useTheme();
const nativeChromeReason = ref(nativeChromeGate?.reason ?? "");
const nativeChromeAttr = computed(() => (nativeChromeGate ? (nativeChromeStatus.value === "on" ? "on" : "off") : undefined));
let nativeChromeFailed = false;
// Remote off-switch (featureFlags.iosNativeChrome, absent = on). Read straight from the store, not isEnabled(): a failed
// config read must not change it, and before the first read the store's default (on) applies.
const platformConfig = useConfig();
const nativeChromeRemoteOn = computed(() => platformConfig.config.featureFlags.iosNativeChrome !== false);
const nativeChromeWanted = computed(() => !!nativeChromeGate?.ok && nativeChromeRemoteOn.value && (isTabRoute.value || !!navHeader.value));
// Covered from the modal's opening until its mask has really gone: a layer with an exit animation holds visibleModalExiting
// for its exit (strong reminder: 240ms after 「稍后」); layers without one release it on close and native returns at once.
const nativeChromeCovered = computed(() => pageVisible.value && props.hostVisible && (visibleModalOccupied.value || visibleModalExiting.value));
// Which set is in charge: it alone takes touches and is read aloud. The incoming set paints first and the outgoing one
// stops painting a moment later, so the swap never leaves a gap.
const nativeChromeOnScreen = computed(() => nativeChromeStatus.value === "on" && !nativeChromeCovered.value);
const nativeChromeVisible = ref(false);
const webChromeHidden = ref(false);
let nativeChromeSwap: ReturnType<typeof setTimeout> | undefined;
// Android, H5, iOS below 26 and bases without the plugin never get past this gate: nothing below runs for them.
if (nativeChromeGate?.ok) watch(nativeChromeOnScreen, onScreen => {
  clearTimeout(nativeChromeSwap);
  if (onScreen) {
    nativeChromeVisible.value = true;
    nativeChromeSwap = setTimeout(() => { webChromeHidden.value = true; }, 80);
  } else {
    webChromeHidden.value = false;
    nativeChromeSwap = setTimeout(() => { nativeChromeVisible.value = false; }, 80);
  }
});
// In-content segmented controls (GlassSegments nativeSlot) register here. Each has its own placement report: a control
// whose scroller or placeholder native cannot find (or whose tab is not shown) stays web, without touching the shell controls.
const nativeSegments = shallowRef<ComputedRef<NativeSegmentEntry>[]>([]);
const nativeSegmentPlaced = ref<Record<string, boolean>>({});
const nativeSegmentHidden = ref<Record<string, boolean>>({});
const nativeSegmentReason = ref("");
const nativeSegmentSwaps = new Map<string, ReturnType<typeof setTimeout>>();
if (nativeChromeGate?.ok) provide(NATIVE_SEGMENTS, {
  register(entry) {
    nativeSegments.value = [...nativeSegments.value, entry];
    return () => { nativeSegments.value = nativeSegments.value.filter(item => item !== entry); };
  },
  takeover: slot => (!nativeChromeOnScreen.value || !nativeSegmentPlaced.value[slot] ? "web"
    : webChromeHidden.value && nativeSegmentHidden.value[slot] ? "hidden" : "native"),
});
function placeNativeSegment(slot: string, placed: boolean, reason: string) {
  clearTimeout(nativeSegmentSwaps.get(slot));
  nativeSegmentPlaced.value = { ...nativeSegmentPlaced.value, [slot]: placed };
  // Native paints first; the web control stops painting a moment later, and comes back at once.
  if (placed) nativeSegmentSwaps.set(slot, setTimeout(() => { nativeSegmentHidden.value = { ...nativeSegmentHidden.value, [slot]: true }; }, 80));
  else nativeSegmentHidden.value = { ...nativeSegmentHidden.value, [slot]: false };
  nativeSegmentReason.value = placed ? "" : `segment=${slot}:${reason}`;
}
// A tab switch in the shared tab host hands every slot back to the web control at once (native hides them on the same
// state push); the returning tab's slot is native again only after a fresh placement report.
if (nativeChromeGate?.ok) watch(activeTab, () => {
  nativeSegmentSwaps.forEach(clearTimeout);
  nativeSegmentPlaced.value = {};
  nativeSegmentHidden.value = {};
});
const nativeChromeReasonText = computed(() => (nativeSegmentReason.value ? `${nativeChromeReason.value} · ${nativeSegmentReason.value}` : nativeChromeReason.value));
const scanEntry = ref<{ scan(): Promise<void>; busy: boolean } | null>(null);
const bellLabel = computed(() => (unread.value !== null && unread.value > 0 ? t.value.notifs.drawerTitle + " · " + unreadLabel.value
  : unread.value === null ? t.value.notifs.drawerTitle + " · " + t.value.notifs.unreadUnavailable : t.value.notifs.drawerTitle));
const nativeChromeState = computed<NativeChromeState>(() => {
  const unreadShown = unread.value !== null && unread.value > 0;
  const buttons: NativeChromeButton[] = isTabRoute.value
    ? [activeTab.value === "me" ? { key: "scan", label: t.value.me.shortcutLabels.scan, disabled: !!scanEntry.value?.busy } : { key: "search", label: t.value.headerTitles.search },
      { key: "bell", label: bellLabel.value, badge: unreadShown ? unreadLabel.value : "" }]
    : [...(navHeader.value?.noBack ? [] : [{ key: "back" as const, label: t.value.privacy.back }]),
      { key: "navbell", label: bellLabel.value, dot: unreadShown }];
  return {
    host: chassisHostId,
    theme: theme.resolved,
    shown: nativeChromeVisible.value,
    interactive: nativeChromeOnScreen.value && pageVisible.value && props.hostVisible,
    reason: nativeChromeCovered.value ? "modal" : !pageVisible.value || !props.hostVisible ? "page-hidden" : nativeChromeStatus.value,
    selected: isTabRoute.value ? activeTab.value : undefined,
    tabs: isTabRoute.value ? tabs.value.map(tab => ({ key: tab.key, label: tab.label })) : [],
    buttons,
    segments: nativeSegments.value.map(entry => ({ slot: entry.value.slot, label: entry.value.label, value: entry.value.value, options: entry.value.options, active: entry.value.active })),
    // Bars fixed under the header (the support reminder strip after 「稍后」, the pending-payment bar) cover the content
    // scrolling beneath them; the native controls stop there too.
    contentClipTop: topInset.value > 0 ? contentTop.value + topInset.value : 0,
    // A header height change re-measures; a failed route re-sends the selection it fell back to.
    revision: `${navHeaderH.value}:${navigationReset.value}`,
  };
});
let releaseNativeChrome: (() => void) | null = null;
function stopNativeChrome() {
  releaseNativeChrome?.();
  releaseNativeChrome = null;
  nativeChromeStatus.value = "off";
  nativeSegmentSwaps.forEach(clearTimeout);
  nativeSegmentPlaced.value = {};
  nativeSegmentHidden.value = {};
  nativeSegmentReason.value = "";
}
function onNativeChromeEvent(event: NativeChromeEvent) {
  if (event.type === "action") {
    if (!nativeChromeOnScreen.value || !pageVisible.value || !props.hostVisible) return;
    if (event.action === "tab" && event.tab) selectNavigation(event.tab, "activation");
    else if (event.action === "search") goSearch();
    else if (event.action === "scan") void scanEntry.value?.scan();
    else if (event.action === "notifications") goNotifications();
    // A page that turned into a result page (noBack) since the tap reached UIKit keeps the user on it.
    else if (event.action === "back") { if (!navHeader.value?.noBack) navBack(); }
    // Only the slot native is in charge of right now: a tap landing during a tab switch or a hand-back is dropped.
    else if (event.action === "segment") { if (event.slot && nativeSegmentPlaced.value[event.slot]) nativeSegments.value.find(entry => entry.value.slot === event.slot)?.value.select(event.value ?? ""); }
    return;
  }
  if (event.type === "segment") {
    if (event.slot) placeNativeSegment(event.slot, event.placed === true, event.reason ?? "");
    return;
  }
  nativeChromeReason.value = describeNativeChrome(event);
  if (event.type === "mounted") nativeChromeStatus.value = "on";
  else if (event.type === "failed") {
    // A page whose DOM was still on its way tries again on its next show; anything else stays on the web chrome.
    nativeChromeFailed = event.reason !== "no-host-match" && !event.reason?.startsWith("missing-slot");
    stopNativeChrome();
  }
}
// Switched off remotely while this page is up: the web chrome stays until the page's next show, even if the flag returns.
let nativeChromeRemoteHeld = false;
if (nativeChromeGate?.ok) watch([nativeChromeWanted, pageVisit], ([wanted, visit], previous) => {
  if (!nativeChromeRemoteOn.value) nativeChromeRemoteHeld = true;
  else if (visit !== previous?.[1]) nativeChromeRemoteHeld = false;
  if (nativeChromeRemoteHeld) {
    if (releaseNativeChrome) stopNativeChrome();
    nativeChromeReason.value = "remote-off";
    return;
  }
  if (wanted && !releaseNativeChrome && !nativeChromeFailed) {
    nativeChromeStatus.value = "pending";
    nativeChromeReason.value = "pending";
    releaseNativeChrome = mountNativeChromeHost(nativeChromeState.value, onNativeChromeEvent);
  } else if (!wanted && releaseNativeChrome) {
    stopNativeChrome();
    nativeChromeReason.value = "no-shell-controls";
  } else if (!wanted && nativeChromeStatus.value === "off" && !nativeChromeFailed) {
    nativeChromeReason.value = "no-shell-controls";
  }
}, { immediate: true });
if (nativeChromeGate?.ok) watch(nativeChromeState, state => { if (releaseNativeChrome) pushNativeChrome(state); });
onUnmounted(() => {
  clearTimeout(nativeChromeSwap);
  nativeSegmentSwaps.forEach(clearTimeout);
  releaseNativeChrome?.();
  releaseNativeChrome = null;
});
</script>

<script module="chromeView" lang="renderjs">
import { chassisView } from "@/lib/liquid-glass-view";
// @ts-expect-error vue-tsc 1.x treats uni renderjs as a second normal script.
export default chassisView;
</script>

<style scoped>
.nx-chassis {
  --nx-tabbar-height: 56px;
  position: fixed;
  inset: 0;
  overflow: hidden;
}
@media (min-width: 360px) { .nx-chassis { --nx-tabbar-height: 60px; } }
@media (min-width: 375px) { .nx-chassis { --nx-tabbar-height: 62px; } }
@media (min-width: 390px) { .nx-chassis { --nx-tabbar-height: 64px; } }
@media (min-width: 414px) { .nx-chassis { --nx-tabbar-height: 68px; } }
.nx-header {
  isolation: isolate;
  position: absolute;
  left: 0;
  right: 0;
  z-index: 100;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  gap: 12px;
}
/* Sub-page row has no shared surface; each control owns its round glass. */
.nx-navheader {
  position: absolute;
  left: 12px;
  right: 12px;
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 8px;
  /* No extra inset: the 44px hit areas start at 12px, so each 36px glass circle sits on the 16px page margin like the tab header. */
  padding: 0;
  border-radius: 28px;
}
.nx-navheader--capsule { box-shadow: 0 0 0 1px var(--v5-liquid-rim); }
.nx-nav-side {
  position: relative;
  z-index: 1;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.nx-nav-side:active {
  opacity: 0.7;
}
.nx-nav-glass {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  transition: transform 100ms cubic-bezier(.2,.8,.2,1);
}
.nx-nav-glass > svg, .nx-nav-glass > .nx-native-svg { position: relative; z-index: 1; }
.nx-nav-titlewrap {
  position: relative;
  z-index: 1;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  transition: transform 200ms cubic-bezier(.23,1,.32,1), opacity 200ms, visibility 0s;
}
.nx-nav-titlewrap[data-hidden="true"] { transform: translateY(-18px); opacity: 0; visibility: hidden; transition-delay: 0s, 0s, 200ms; }
@media (prefers-reduced-motion: reduce) { .nx-nav-titlewrap { transition: none; } .nx-nav-titlewrap[data-hidden="true"] { transform: none; } }
.nx-nav-title {
  max-width: 100%;
  font-family: var(--font-v5);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: -0.014em;
  color: var(--v5-ink);
  line-height: 1.2;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.nx-nav-sub {
  max-width: 100%;
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.2;
  color: var(--v5-ink-3);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.nx-nav-belldot {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ui-unread-dot);
}
.nx-header__l {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  width: 146px;
  height: 50px;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 200ms cubic-bezier(.23,1,.32,1), opacity 200ms, visibility 0s;
}
.nx-header__l[data-hidden="true"] { transform: translateY(-18px); opacity: 0; visibility: hidden; transition-delay: 0s, 0s, 200ms; }
@media (prefers-reduced-motion: reduce) { .nx-header__l { transition: none; } .nx-header__l[data-hidden="true"] { transform: none; } }
.nx-header__center {
  position: absolute;
  left: 50%;
  top: 0;
  height: 52px;
  /* 两侧各让出一个槽宽(120px),左右都不会压到居中区。原值 208 = 旧槽宽 104×2。 */
  max-width: calc(100% - 240px);
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 0;
  text-align: center;
  pointer-events: none;
}
.nx-brand {
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--v5-ink);
  white-space: nowrap;
}
.nx-ver {
  font-size: 12px;
  font-weight: 500;
  color: var(--v5-ink-4);
  white-space: nowrap;
}
.nx-header__r {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 3px;
  flex-shrink: 0;
}
.nx-icon-btn {
  /* 《07》tap ≥44pt — 原 38×38 不足;图标视觉尺寸不变,只扩热区 */
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  transition: transform 100ms cubic-bezier(.2,.8,.2,1);
}
.nx-icon-btn:active, .nx-nav-side:active .nx-nav-glass { transform: scale(.92); }
.nx-icon-btn:focus-visible, .nx-nav-side:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; border-radius: 24px; }
.nx-badge {
  position: absolute;
  top: 4px;
  right: 2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--v5-brand-2);
  display: flex;
  align-items: center;
  justify-content: center;
}
.nx-badge__t {
  font-size: 12px;
  font-weight: 600;
  color: var(--v5-on-brand-2);
  font-family: var(--font-v5);
  line-height: 1;
}
.nx-content {
  /* absolute (NOT fixed) inside the fixed chassis — mirrors the prototype's
     `absolute inset-0 overflow-y-auto`. And NO -webkit-overflow-scrolling:touch:
     that promotes a separate iOS momentum compositing layer which (like
     <scroll-view>) the fixed/absolute chrome's backdrop-filter cannot frost.
     Plain absolute overflow:auto stays on the chassis paint surface → the
     frosted glass actually renders. (P-039 / P-040) */
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior-y: contain;
}
/* An open dialog keeps the page under its mask still. */
.nx-content--locked {
  overflow-y: hidden;
}
/* A dialog mounted inside this scroller: iOS WebKit stacks it with the scroller itself, below the
   header (100), the tab bar (30) and the bottom trays (36) whatever its own z-index; raising the
   scroller puts its mask over the chrome. 785 also keeps it above the milestone celebration (780),
   as on other engines, while chassis sheets (790+) and the global overlay host stay above it.
   Only these dialogs lift it: under a dialog outside the scroller (#pageFixed, the global overlay
   host) the page content stays below the trays' glass, and their own mask covers both (04 §4.0). */
.nx-content--lifted {
  z-index: 785;
}
/* hide scrollbar (match the prototype's no-scrollbar utility) */
.nx-content::-webkit-scrollbar {
  display: none;
}
/* themed pull-to-refresh indicator — dark chip + brand spinner */
.nx-refresher {
  position: absolute;
  top: 0;
  left: 50%;
  z-index: 5;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--v5-surface);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  display: grid;
  place-items: center;
  pointer-events: none;
}
.nx-refresher-icon {
  display: grid;
  place-items: center;
  transition: transform 0.15s;
}
.nx-spinning {
  animation: nx-spin 0.8s linear infinite;
}
@keyframes nx-spin {
  to {
    transform: rotate(360deg);
  }
}
/* page entrance — fade + slight-y, re-fires on each page (chassis) mount.
   `backwards` (NOT `both`): applies the `from` state before start for a clean
   fade-in, but does NOT hold a `transform` after the animation ends — a lingering
   transform would composite the content and block the chrome's backdrop-filter
   frosting (P-041). After 0.36s the element reverts to its base (no transform). */
.nx-page-enter {
  animation: nx-page-in 0.36s cubic-bezier(0.16, 1, 0.3, 1) backwards;
}
/* Native tab roots replace the webview; another content translation makes that
   replacement look like a second transition underneath the moving lens. */
/* #ifdef APP-PLUS */
.nx-page-enter--tab { animation: none; }
/* #endif */
@keyframes nx-page-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.nx-tabbar-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  /* transparent wrapper — the pill's own backdrop blurs content behind it */
}
/* The reminder tween joins the entrance in one list: nx-page-in keeps its finished state while the list changes, so it
   never replays when the class comes and goes. The SubPageHeader row counter-moves so it stays put. */
.nx-chassis--reminder-in .nx-page-enter { animation: nx-page-in 0.36s cubic-bezier(0.16, 1, 0.3, 1) backwards, nx-reminder-push 240ms cubic-bezier(.32, .72, 0, 1) 120ms backwards; }
.nx-chassis--reminder-out .nx-page-enter { animation: nx-page-in 0.36s cubic-bezier(0.16, 1, 0.3, 1) backwards, nx-reminder-pull 240ms cubic-bezier(.32, .72, 0, 1) backwards; }
/* #ifdef APP-PLUS */
.nx-chassis--reminder-in .nx-page-enter--tab { animation: nx-reminder-push 240ms cubic-bezier(.32, .72, 0, 1) 120ms backwards; }
.nx-chassis--reminder-out .nx-page-enter--tab { animation: nx-reminder-pull 240ms cubic-bezier(.32, .72, 0, 1) backwards; }
/* #endif */
.nx-chassis--reminder-in .nx-page-enter :deep(.spv), .nx-chassis--reminder-in :deep(.nx-reminder-yield .spv) { animation: nx-reminder-pull 240ms cubic-bezier(.32, .72, 0, 1) 120ms backwards; }
.nx-chassis--reminder-out .nx-page-enter :deep(.spv), .nx-chassis--reminder-out :deep(.nx-reminder-yield .spv) { animation: nx-reminder-push 240ms cubic-bezier(.32, .72, 0, 1) backwards; }
/* What moves with the content in a #pageFixed page (see reportPageNavRow; risk-disclosure's scroller). */
.nx-chassis--reminder-in :deep(.nx-reminder-yield) { animation: nx-reminder-push 240ms cubic-bezier(.32, .72, 0, 1) 120ms backwards; }
.nx-chassis--reminder-out :deep(.nx-reminder-yield) { animation: nx-reminder-pull 240ms cubic-bezier(.32, .72, 0, 1) backwards; }
@keyframes nx-reminder-push { from { transform: translateY(-72px); } to { transform: translateY(0); } }
@keyframes nx-reminder-pull { from { transform: translateY(72px); } to { transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) {
  .nx-chassis--reminder-in .nx-page-enter, .nx-chassis--reminder-out .nx-page-enter { animation: nx-page-in 0.36s cubic-bezier(0.16, 1, 0.3, 1) backwards; }
  /* #ifdef APP-PLUS */
  .nx-chassis--reminder-in .nx-page-enter--tab, .nx-chassis--reminder-out .nx-page-enter--tab { animation: none; }
  /* #endif */
  .nx-chassis--reminder-in .nx-page-enter :deep(.spv), .nx-chassis--reminder-in :deep(.nx-reminder-yield .spv), .nx-chassis--reminder-out .nx-page-enter :deep(.spv), .nx-chassis--reminder-out :deep(.nx-reminder-yield .spv) { animation: none; }
  .nx-chassis--reminder-in :deep(.nx-reminder-yield), .nx-chassis--reminder-out :deep(.nx-reminder-yield) { animation: none; }
}
.nx-update-notice { display: flex; align-items: center; gap: 10px; margin: 8px 16px 12px; padding: 12px 14px; border-radius: 16px; background: var(--v5-surface-2); color: var(--v5-ink); box-shadow: var(--nx-glass-edge); }
.nx-update-notice > view { flex: 1; font-weight: 600; }
.nx-update-version { font-size: 12px; color: var(--v5-ink-3); }
.nx-update-notice button { margin: 0; padding: 4px; min-height: 36px; line-height: 28px; font-size: 14px; color: var(--v5-brand); background: transparent; }
.nx-update-notice button::after { border: none; }
.nx-update-notice .nx-update-close { min-width: 34px; font-size: 23px; color: var(--v5-ink-3); }
.nx-tabbar-pill {
  margin: 0 12px;
}
/* iOS 26+ native chrome: the replaced web controls keep their layout but neither paint (the system glass must refract
   the page, not this glass; the !important outranks the inline visibility the glass renderer writes) nor take touches. */
.nx-chassis[data-native-chrome-active="true"] .nx-header__r,
.nx-chassis[data-native-chrome-active="true"] .nx-nav-side,
.nx-chassis[data-native-chrome-active="true"] .nx-tabbar-pill { pointer-events: none; }
.nx-chassis[data-native-chrome-shown="true"] .nx-header__r,
.nx-chassis[data-native-chrome-shown="true"] .nx-header__r :deep(*),
.nx-chassis[data-native-chrome-shown="true"] .nx-nav-side,
.nx-chassis[data-native-chrome-shown="true"] .nx-nav-side :deep(*),
.nx-chassis[data-native-chrome-shown="true"] .nx-tabbar-pill,
.nx-chassis[data-native-chrome-shown="true"] .nx-tabbar-pill :deep(*) { visibility: hidden !important; }
/* APP's view thread supplies this state when the logic thread has no DOM. */
.nx-chassis[data-scrolling="true"] :deep(.nx-support-bubble) { opacity: 0; pointer-events: none; }
.nx-chassis[data-scrolling="true"] :deep(.nx-support-motion),
.nx-chassis[data-scrolling="true"] :deep(.nx-support-beat) { animation-play-state: paused; }
</style>

<style scoped>
.nx-header { height:56px;padding-inline:16px; }
.nx-header__r { gap:8px;padding:0; }
.nx-icon-btn { isolation:isolate;border-radius:50%; }
.nx-icon-btn > svg, .nx-icon-btn > .nx-native-svg { position:relative;z-index:1; }
.nx-header-scan-icon { position:relative;z-index:1;display:flex;align-items:center;justify-content:center; }
@media (max-width:374px) {
  .nx-header__l { width:124px; height:43px; }
}
@media (max-width:350px) {
  .nx-header__l { width:112px; height:39px; }
}
</style>

<style scoped>
.nx-badge {right:4px;background:var(--ui-unread-badge);z-index:2;} .nx-badge__t {font-size:10.5px;color:var(--ui-unread-badge-ink);}
</style>

<style scoped>.nx-header__l {justify-content:flex-start;}</style>
