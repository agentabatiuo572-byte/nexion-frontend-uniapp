<!--
  Lite registration shows its account-bound receipt and the iOS / Android /
  official-site download links before continuing to Home. download=1 is the
  public App-download entry; neither mode performs phone initialization.
-->
<template>
  <StandalonePageShell class="rs-root" :reserve-bottom="false">
    <view v-if="successVisible" class="rs-wrap" :class="{ 'rs-wrap--gift': giftState !== 'none' }">
      <view class="rs-main">
        <view class="rs-content">
          <view class="rs-badge">
            <view class="rs-badge__in">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--v5-on-brand)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 6 9 17l-5-5" /></svg>
            </view>
          </view>
          <!-- #ifdef H5 -->
          <text class="rs-title" role="heading" aria-level="1" tabindex="-1">{{ downloadOnly ? t.register.doneOfficialDownloadLink : t.register.doneTitle }}</text>
          <text class="rs-sub">{{ downloadOnly ? t.phonePolicy.webNotice : subLine }}</text>
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <text class="rs-title" role="heading" aria-level="1" tabindex="-1">{{ t.register.doneTitle }}</text>
          <text class="rs-sub">{{ subLine }}</text>
          <!-- #endif -->

          <!-- 礼包确认(giftRoute 两态;无礼包注册则整块省略) -->
          <view v-if="giftState !== 'none'" class="rs-gift">
            <text class="rs-gift__cap">{{ t.share.posterGiftCap }}</text>
            <!-- Each credited coin once, in the bills' writing (06 §6.2: USDT is not shown as dollars); a coin at 0 is left out. -->
            <view class="rs-gift__amt">
              <text v-for="part in giftParts" :key="part.unit" :class="part.lead ? ['rs-gift__lead', { 'rs-gift__lead--uvt': part.unit === 'UVT' }] : 'rs-gift__nex'">
                <template v-if="part.lead">{{ part.int }}<text v-if="part.dec" class="rs-gift__dec">{{ part.dec }}</text><text class="rs-gift__unit">{{ "\u00A0" + part.unit }}</text></template>
                <template v-else>+ {{ part.int + part.dec }}{{ "\u00A0" + part.unit }}</template>
              </text>
            </view>
            <!-- Status tag (03 §3.8): credited, expected within X hours, or credited once confirmed. A gift held until the first
                 order keeps the one-line credited tag and says so on the line below. -->
            <NxTag class="rs-gift__status" :tone="giftStatus.tone" :label="giftStatus.label" />
            <text v-if="giftStatus.held" class="rs-gift__note">{{ t.register.doneGiftHeld }}</text>
            <text v-if="giftState === 'pending'" class="rs-gift__note">{{ t.register.doneGiftPendingNote }}</text>
          </view>

          <!-- #ifdef H5 -->
          <!-- H5 才解释安装 APP 的收益;App 壳内不重复提醒。 -->
          <view class="rs-why">
            <view class="rs-why__r">
              <view class="rs-why__ic" style="background: color-mix(in srgb, var(--v5-brand) 14%, transparent)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></svg>
              </view>
              <text class="rs-why__t">{{ t.register.doneWhyApp1 }}</text>
            </view>
            <view class="rs-why__r">
              <view class="rs-why__ic" style="background: color-mix(in srgb, var(--v5-tech-cyan) 14%, transparent)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--v5-tech-cyan)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
              </view>
              <text class="rs-why__t">{{ t.register.doneWhyApp2 }}</text>
            </view>
            <view class="rs-why__r">
              <view class="rs-why__ic" style="background: color-mix(in srgb, var(--v5-warning) 14%, transparent)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20V10" /><path d="M18 20V4" /><path d="M6 20v-4" /></svg>
              </view>
              <text class="rs-why__t">{{ t.register.doneWhyApp3 }}</text>
            </view>
          </view>
          <!-- #endif -->
        </view>
      </view>

      <!-- #ifdef H5 -->
      <view class="rs-h5-download">
        <view class="rs-platform-downloads">
          <view v-for="item in platformDownloads" :key="item.platform" class="rs-platform-download">
            <view v-if="item.url" class="rs-h5-download__action active-press" role="link" tabindex="0"
              @click="openDownload(item.url, item.platform)">
              <text class="rs-h5-download__action-text nx-after-external">{{ item.label }}</text>
            </view>
            <view v-else class="rs-h5-download__action rs-h5-download__action--disabled" role="status" aria-disabled="true">
              <text class="rs-h5-download__pending">{{ item.label }}</text>
            </view>
            <text v-if="!item.url" class="rs-platform-download__pending">{{ t.register.donePackagePending }}</text>
          </view>
        </view>
        <text class="rs-h5-download__hint">{{ t.register.doneOfficialDownloadHint }}</text>
        <view
          v-if="officialDownloadUrl"
          class="rs-h5-download__action active-press"
          role="link"
          tabindex="0"
          @click="openOfficialDownload"
          @keydown.enter.prevent="openOfficialDownload"
        >
          <text class="rs-h5-download__action-text">{{ t.register.doneOfficialDownloadLink }}</text>
          <view class="rs-h5-download__arrow" aria-hidden="true"><NxIcon name="arrow-up-right" /></view>
        </view>
        <view v-else class="rs-h5-download__action rs-h5-download__action--disabled" role="status" aria-disabled="true">
          <text class="rs-h5-download__pending">{{ t.register.doneOfficialDownloadPending }}</text>
        </view>
      </view>
      <!-- #endif -->

      <view class="rs-footer">
        <view
          class="rs-cta rs-continue active-press"
          data-system-chrome-primary
          role="button"
          tabindex="0"
          @click="continueWeb"
          @keydown.enter.prevent="continueWeb"
          @keydown.space.prevent="continueWeb"
        >
          <!-- #ifdef H5 -->
          <text class="rs-cta__t">{{ t.register.doneContinue }}</text>
          <!-- #endif -->
          <!-- #ifndef H5 -->
          <text class="rs-cta__t">{{ t.register.doneContinue }}</text>
          <!-- #endif -->
        </view>
      </view>
    </view>
    <view v-else class="rs-pending" role="status" aria-live="polite"><text>…</text></view>
    <GlobalUi />
  </StandalonePageShell>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { formatWalletBillAmount } from "@/lib/wallet-bill-display";
import { navReset } from "@/lib/route";
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { onBackPress, onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import StandalonePageShell from "@/components/device/standalone-page-shell.vue";
import GlobalUi from "@/components/global-ui.vue";
import { useDialogBackHeld } from "@/composables/use-dialog-a11y";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { useConfig } from "@/store/config";
import { pickSponsor } from "@/mock/sponsors";
import { useAuth } from "@/store/auth";
import { resolveAuthAccountById } from "@/store/auth-account";
import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { consumeRemoteRegistrationReceipt } from "@/auth/remote-registration-receipt";
import { readRegistrationWelcomeGift, scheduleWelcomeGiftExpiry, welcomeGiftFromReceipt, type RegistrationWelcomeGift } from "@/auth/registration-welcome-gift";
import { appReadForeground, appReadOnline, documentReadVisible } from "@/lib/foreground-read";
import { canRenderRegistrationSuccess } from "@/lib/registration-success-session";
import type { RegistrationReceipt } from "@/api/contracts";
// #ifdef H5
import { appDownloadUrl } from "@/lib/app-download-url";
import { reportDownloadClick, type DownloadClickTarget } from "@/services/client-reporting";
// #endif

type GiftState = "posted" | "pending" | "none";

const t = useT();
const cfg = useConfig();
const auth = useAuth();
// #ifdef H5
const downloadOnly = ref(false);
// #endif
const registrationReceipt = shallowRef<{ accountId: string; receipt: RegistrationReceipt } | null>(null);
const remoteReceipt = computed(() => registrationReceipt.value?.accountId === auth.accountId
  ? registrationReceipt.value.receipt : null);
onLoad((options) => {
  // #ifdef H5
  downloadOnly.value = options?.download === "1";
  if (downloadOnly.value) return;
  // #endif
  const accountId = auth.accountId;
  const receipt = consumeRemoteRegistrationReceipt(accountId);
  if (receipt) registrationReceipt.value = { accountId, receipt };
});
const sessionGateTick = ref(0);
const successVisible = computed(() => {
  // #ifdef H5
  if (downloadOnly.value) return true;
  // #endif
  sessionGateTick.value;
  const session = sessionVault.read();
  return canRenderRegistrationSuccess({
    remote: remoteApiEnabled,
    authenticated: auth.isAuthenticated,
    accountId: auth.accountId,
    accessToken: session?.accessToken,
    serverUserId: session?.user.userId,
  });
});

const shown = ref(false);
onShow(() => { shown.value = true; });
onHide(() => { shown.value = false; });
onUnload(() => { shown.value = false; });
const remoteGift = shallowRef<{ accountId: string; gift: RegistrationWelcomeGift } | null>(null);
const welcomeGiftPresentation = computed(() => remoteGift.value?.accountId === auth.accountId
  ? remoteGift.value.gift : welcomeGiftFromReceipt(remoteReceipt.value));
const readAccount = computed(() => {
  // #ifdef H5
  if (downloadOnly.value) return null;
  // #endif
  return remoteApiEnabled && successVisible.value && shown.value && appReadForeground.value && documentReadVisible.value
    ? auth.accountId : null;
});
const giftReadFinishedFor = ref<string | null>(null);
const giftReadAccount = computed(() =>
  appReadOnline.value || giftReadFinishedFor.value === readAccount.value ? readAccount.value : null,
);
// Session restore sets the auth identity and then rebinds account-scoped stores in the same tick.
watch(giftReadAccount, (accountId, _previous, onCleanup) => {
  if (!accountId || giftReadFinishedFor.value === accountId) return;
  onCleanup(readRegistrationWelcomeGift(accountId, gift => {
    giftReadFinishedFor.value = accountId;
    if (gift) remoteGift.value = { accountId, gift };
  }));
});
watch([readAccount, remoteGift], ([accountId, saved], _previous, onCleanup) => {
  if (!accountId || saved?.accountId !== accountId) return;
  const stopExpiry = scheduleWelcomeGiftExpiry(saved.gift, gift => { remoteGift.value = { accountId, gift }; });
  if (stopExpiry) onCleanup(stopExpiry);
});

// Mock registration still reads the active account's recorded gift.
const registration = computed(() => {
  if (remoteApiEnabled) return null;
  const resolved = resolveAuthAccountById(auth.accountId);
  return resolved.ok && resolved.account?.status === "active" ? resolved.account.registration : null;
});
const giftState = computed<GiftState>(() => {
  // #ifdef H5
  if (downloadOnly.value) return "none";
  // #endif
  if (remoteApiEnabled) {
    const gift = welcomeGiftPresentation.value;
    if (!gift.amounts) return "none";
    return gift.kind === "credited" || gift.kind === "held" ? "posted" : "pending";
  }
  const receipt = registration.value;
  if (!receipt?.sponsorCode) return "none";
  return receipt.giftRoute === "withdrawable" ? "posted" : "pending";
});

// Rows 1–4 of the H8 copy table. The mock registration only knows credited or pending.
const giftStatus = computed<{ tone: "success" | "warning"; label: string; held?: boolean }>(() => {
  const gift = remoteApiEnabled ? welcomeGiftPresentation.value : null;
  if (gift ? gift.kind === "credited" : giftState.value === "posted") return { tone: "success", label: t.value.register.doneGiftPosted };
  if (gift?.kind === "held") return { tone: "success", label: t.value.register.doneGiftPosted, held: true };
  if (gift?.kind === "expected") return { tone: "warning", label: fmt(t.value.register.doneGiftExpected, { n: gift.hours }) };
  return { tone: "warning", label: t.value.register.doneGiftPending };
});

const giftUsdt = computed(() => remoteApiEnabled
  ? welcomeGiftPresentation.value.amounts?.usdtAmount ?? 0
  : registration.value?.giftUsdt ?? cfg.config.rewards.welcomeGift.usdtAmount);
const giftNex = computed(() => remoteApiEnabled
  ? welcomeGiftPresentation.value.amounts?.nexAmount ?? 0
  : registration.value?.giftNex ?? cfg.config.rewards.welcomeGift.nexAmount);
// Split the ledger-formatted value for the existing decimal styling.
const giftParts = computed(() => ([[giftUsdt.value, "USDT"], [giftNex.value, "UVT"]] as const)
  .filter(([amount]) => amount > 0)
  .map(([amount, unit], index) => {
    const locale = dateLocale();
    const shown = formatWalletBillAmount(undefined, amount, unit, locale);
    const decimalAt = shown.indexOf(locale.startsWith("vi") ? "," : ".");
    const whole = decimalAt < 0 ? shown.length : decimalAt;
    return { unit, lead: index === 0, int: shown.slice(0, whole), dec: shown.slice(whole) };
  }));
const sponsor = computed(() => {
  if (remoteApiEnabled) return remoteReceipt.value?.sponsorDisplayName
    ? { name: remoteReceipt.value.sponsorDisplayName }
    : null;
  return registration.value?.sponsorCode ? pickSponsor(registration.value.sponsorCode) : null;
});
const subLine = computed(() =>
  sponsor.value ? fmt(t.value.register.doneSubTeam, { name: sponsor.value.name }) : t.value.register.doneSubSolo,
);

let sessionGateTimer: ReturnType<typeof setTimeout> | undefined;
let sessionGateAttempts = 0;
function focusSuccessTitle() {
  // #ifdef H5
  void nextTick(() => document.querySelector<HTMLElement>(".rs-title")?.focus());
  // #endif
}
function checkSuccessSession() {
  sessionGateTick.value += 1;
  if (successVisible.value) { focusSuccessTitle(); return; }
  if (sessionGateAttempts >= 100) {
    navReset(auth.isAuthenticated && auth.accountId.startsWith("user:")
      ? "/pages/login/login?notice=server-session-reload"
      : "/pages/onboarding/intro");
    return;
  }
  sessionGateAttempts += 1;
  sessionGateTimer = setTimeout(checkSuccessSession, 100);
}
onMounted(() => {
  checkSuccessSession();
});
onUnmounted(() => {
  if (sessionGateTimer) clearTimeout(sessionGateTimer);
});

// #ifdef H5
const officialDownloadUrl = computed(() => appDownloadUrl(
  cfg.config.share.appDownload.officialUrl,
));
const platformDownloads = computed(() => [
  { platform: "ios", label: t.value.register.doneIosDownload, url: appDownloadUrl(cfg.config.share.appDownload.iosUrl) },
  { platform: "android", label: t.value.register.doneAndroidDownload, url: appDownloadUrl(cfg.config.share.appDownload.androidUrl) },
] as const);

function openOfficialDownload() {
  openDownload(officialDownloadUrl.value, "official");
}
function openDownload(url: string, target: DownloadClickTarget) {
  if (!url) return;
  reportDownloadClick(target);
  window.location.assign(url);
}
useAutoRecovery({ failed: () => cfg.configStatus === "failed" && !cfg.loading, retry: () => cfg.load() });
// #endif

function continueWeb() {
  // #ifdef H5
  navReset({ url: "/pages/index/index", fail: () => {} });
  // #endif
}
// 禁回注册流:返回键视同「继续」(App 端;H5 hash 回退由浏览器承担)。
// A dialog on the page (the global confirm) takes this press first (02 §2.7.1).
const dialogHoldsBack = useDialogBackHeld();
onBackPress((event) => {
  if (dialogHoldsBack(event)) return true;
  continueWeb();
  return true;
});
</script>

<style scoped>
.rs-root { position: fixed; inset: 0; background: var(--v5-bg); overflow-y: auto; }
.rs-pending { min-height: 100%; display: flex; align-items: center; justify-content: center; color: var(--v5-ink-3); }
.rs-wrap { position: relative; display: flex; flex-direction: column; min-height: 100%; padding: 0 24px calc(env(safe-area-inset-bottom, 0px) + 114px); box-sizing: border-box; text-align: center; }
.rs-main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 24px 0 20px; box-sizing: border-box; }
.rs-content { width: 100%; }
.rs-badge { width: 74px; height: 74px; border-radius: 9999px; margin: 0 auto; background: color-mix(in srgb, var(--v5-brand) 16%, transparent); display: flex; align-items: center; justify-content: center; }
.rs-badge__in { width: 52px; height: 52px; border-radius: 9999px; background: var(--v5-brand); display: flex; align-items: center; justify-content: center; }
.rs-title { display: block; margin-top: 16px; font-family: var(--font-v5); font-size: 20px; font-weight: 600; letter-spacing: -0.02em; color: var(--v5-ink); }
.rs-title:focus { outline: none; }
.rs-sub { display: block; margin-top: 6px; font-size: 12px; color: var(--v5-ink-2); line-height: 1.5; text-wrap: pretty; }
.rs-gift { margin-top: 18px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); padding: var(--ui-space-inset); }
.rs-gift__cap { display: block; font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); letter-spacing: 0.04em; color: var(--v5-ink-3); }
.rs-gift__amt { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 0 6px; margin-top: 8px; }
.rs-gift__lead { font-family: var(--font-amount); font-size: 34px; font-weight: 500; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: var(--v5-ink); white-space: nowrap; }
.rs-gift__lead--uvt { color: var(--v5-nex-ink); }
.rs-gift__unit { font-family: var(--font-v5); font-size: max(12px, 0.4em); font-weight: 500; letter-spacing: 0; color: var(--v5-ink-3); }
.rs-gift__dec { color: var(--v5-ink-3); }
.rs-gift__nex { font: var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-v5); font-variant-numeric: tabular-nums; color: var(--v5-nex-ink); white-space: nowrap; }
.rs-gift__status { margin-top: 12px; }
.rs-gift__note { display: block; margin-top: 8px; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3); overflow-wrap: break-word; }
.rs-why { margin-top: 12px; border-radius: 16px; background: var(--v5-surface); overflow: hidden; text-align: left; }
.rs-why__r { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid color-mix(in srgb, var(--v5-surface-2) 70%, transparent); }
.rs-why__r:last-child { border-bottom: none; }
.rs-why__ic { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.rs-why__t { flex: 1; font-size: 12px; color: var(--v5-ink-2); line-height: 1.5; text-wrap: pretty; }
.rs-h5-download { flex-shrink: 0; margin-bottom: 16px; }
.rs-retry { min-height: 44px; margin-top: 4px; display: flex; align-items: center; justify-content: center; border-radius: 9999px; background: var(--v5-surface); color: var(--v5-brand); font: 600 13px/20px var(--font-v5); }
.rs-retry:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.rs-h5-download__hint { display: block; font-size: 12px; color: var(--v5-ink-2); line-height: 1.5; text-wrap: pretty; }
.rs-h5-download__action { min-height: 44px; margin-top: 4px; display: flex; align-items: center; justify-content: center; gap: 5px; border-radius: 9999px; color: var(--v5-brand); background: color-mix(in srgb, var(--v5-brand) 10%, transparent); }
.rs-h5-download__action--disabled { color: var(--v5-ink-3); background: var(--v5-surface); }
.rs-h5-download__action-text, .rs-h5-download__pending { font-size: 12px; font-weight: 500; }
.rs-h5-download__arrow { font-size: var(--ui-type-list-subtitle); line-height: 1; }
.rs-footer { position: fixed; z-index: 3; right: 24px; bottom: 0; left: 24px; padding-top: 12px; padding-bottom: var(--nx-overlay-safe-bottom); background: var(--v5-bg); }
.rs-cta { min-height: 52px; border-radius: 9999px; background: var(--v5-brand); display: flex; align-items: center; justify-content: center; gap: 8px; box-shadow: 0 0 24px color-mix(in srgb, var(--v5-brand) 30%, transparent); }
.rs-cta__t { font-size: var(--ui-type-button); font-weight: 500; color: var(--v5-on-brand); }
.active-press:active { transform: scale(0.985); opacity: 0.9; }
.rs-platform-downloads { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
.rs-platform-download__pending { display: block; margin-top: 5px; font-size: 12px; color: var(--v5-ink-3); }
.rs-h5-download__action:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }

@media (max-height: 720px) {
  .rs-badge { width: 56px; height: 56px; }
  .rs-badge__in { width: 40px; height: 40px; }
  .rs-title { margin-top: 8px; }
  .rs-sub { margin-top: 3px; }
  .rs-gift { margin-top: 10px; padding: 10px 12px; }
  .rs-gift__amt { margin-top: 6px; }
  .rs-gift__lead { font-size: 26px; }
  .rs-gift__status { margin-top: 6px; }
  .rs-gift__note { margin-top: 5px; }
  .rs-why { margin-top: 6px; }
  .rs-why__r { padding: 4px 12px; }
  .rs-wrap--gift { height: auto; min-height: 100%; padding-top: 18px; padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 114px); }
  .rs-wrap--gift .rs-main { position: static; flex: 1; min-height: 0; padding: 0 0 12px; }
  .rs-wrap--gift .rs-h5-download { margin-bottom: 12px; }
}
</style>
