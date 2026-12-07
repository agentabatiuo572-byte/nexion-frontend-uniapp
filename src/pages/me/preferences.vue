<!--
  Preferences (ported from Nexion-prototype/app/(main)/me/preferences/page.tsx).
  Two toggle blocks: interface sound, and per-kind notification mute filters.
  State persists via the preferences store. Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <view class="message-family" style="padding-bottom: 24px">
      <SubPageHeader back="/pages/me/me" plain />
      <!-- #ifdef APP-PLUS -->
      <view class="mx-4" style="margin-bottom: 20px" data-testid="system-notifications">
        <text class="block pref-heading" :style="headingStyle">{{ pushCopy.title }}</text>
        <view class="nx-glass-card" :style="cardStyle">
          <view class="push-settings-row" role="button" tabindex="0" :aria-label="nativePushPermission === 'unknown' ? pushCopy.enable : pushCopy.settings" @click="managePushPermission" @keydown.enter.prevent="managePushPermission" @keydown.space.prevent="managePushPermission">
            <view class="push-settings-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
            </view>
            <text class="push-settings-status">{{ pushCopy[nativePushPermission] }}</text>
            <text class="push-settings-action">{{ nativePushPermission === 'unknown' ? pushCopy.enable : pushCopy.settings }}</text>
            <view class="push-settings-chevron" aria-hidden="true"><NxIcon name="chevron-right" /></view>
          </view>
          <EarningPushSetting />
        </view>
        <text v-if="pushSettingsFailed" class="block mx-1" :style="footerStyle" role="alert">{{ pushCopy.settingsFailed }}</text>
        <view v-if="nativePushRegistrationUnavailable" class="mx-1" role="status" aria-live="polite">
          <text class="block" :style="footerStyle">{{ pushCopy.connectionUnavailable }}</text>
          <view class="family-control family-control--text" role="button" tabindex="0" :aria-label="t.ui.retry" @click="refreshNativePush" @keydown.enter.prevent="refreshNativePush" @keydown.space.prevent="refreshNativePush"><text>{{ t.ui.retry }}</text></view>
        </view>
      </view>
      <!-- #endif -->
      <!-- Sound -->
      <view class="mx-4">
        <text class="block pref-heading" :style="headingStyle">{{ w.feedbackHeading }}</text>
        <view class="nx-glass-card" :style="cardStyle">
          <ToggleRow :label="w.soundLabel" :hint="w.soundHint" :value="prefs.soundEnabled" last @toggle="prefs.toggleSound">
            <template #icon>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" /><path d="M16 9a5 5 0 0 1 0 6" /><path d="M19.364 18.364a9 9 0 0 0 0-12.728" /></svg>
            </template>
          </ToggleRow>
        </view>
      </view>

      <!-- Notification kinds -->
      <view class="mx-4" style="margin-top: 20px">
        <text class="block pref-heading" :style="headingStyle">{{ w.notifHeading }}</text>
        <view class="nx-glass-card" :style="cardStyle">
          <ToggleRow
            v-for="(k, i) in notifKinds"
            :key="k"
            :label="w.notifKinds[k]"
            :value="prefs.remoteReady ? prefs.notifPrefs[k] : null"
            :locked="notifSwitchesUnwritable"
            :busy="!prefs.canWrite"
            :unknown-label="w.notifUnknown"
            :last="i === notifKinds.length - 1"
            @toggle="saveNotificationPreference(k)"
          >
            <template #icon>
              <view :style="dotStyle(k)" />
            </template>
          </ToggleRow>
        </view>
        <!-- Until the server answers, the switches show "—"; one line under the card says why, so the card itself never moves (03 §3.4). -->
        <!-- A refusal is the short result with its next step, 联系客服 (03 §3.4 无权限; 03 §3.9 文字链接). -->
        <view v-if="notifSwitchesUnwritable" class="mx-1 pref-notif-status-row">
          <text class="pref-notif-status" role="status" aria-live="polite">{{ notificationStatus }}</text>
          <NxButton v-if="prefs.readDenied" class="pref-notif-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </view>
        <text class="block mx-1" :style="footerStyle">{{ w.notifFooter }}</text>
      </view>
      <!-- #ifdef APP-PLUS -->
      <view class="mx-4" style="margin-top: 20px">
        <text class="block pref-heading" :style="headingStyle">{{ words.about }}</text>
        <view class="nx-glass-card" :style="cardStyle">
          <view class="push-settings-row" role="button" tabindex="0" @click="navTo(updateRoute)" @keydown.enter.prevent="navTo(updateRoute)">
            <text style="flex: 1">{{ words.title }}</text><text class="push-settings-action">{{ nativeVersion }}</text>
            <NxIcon name="chevron-right" />
          </view>
        </view>
      </view>
      <!-- #endif -->
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { computed, onUnmounted, ref, watch, type CSSProperties } from "vue";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import ToggleRow from "@/components/me/preference-toggle-row.vue";
// #ifdef APP-PLUS
import EarningPushSetting from "@/components/me/earning-push-setting.vue";
// #endif
import { useT } from "@/i18n/use-t";
import { isMandatoryNotifKind, usePreferences, type NotifKind } from "@/store/preferences";
import { onHide, onShow } from "@dcloudio/uni-app";
import { remoteApiEnabled } from "@/api/runtime";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { toast } from "@/store/ui";
// #ifdef APP-PLUS
import { nativePushPermission, nativePushRegistrationUnavailable, manageNativePushPermission, refreshNativePush } from "@/services/native-push";
import { nativePushCopy } from "@/i18n/native-push";
import { useLocaleStore } from "@/store/locale";
import { uiLocale } from "@/i18n";
import { navTo } from "@/lib/route";
import { installed, updateRoute, words } from "@/services/native-update";
const nativeVersion = computed(() => installed.value?.name || plus.runtime.version || "—");
const pushLocale = useLocaleStore();
const pushSettingsFailed = ref(false);
const pushCopy = computed(() => nativePushCopy[uiLocale(pushLocale.code)]);
function managePushPermission() {
  pushSettingsFailed.value = false;
  void manageNativePushPermission(() => { pushSettingsFailed.value = true; });
}
// #endif

const t = useT();
const w = computed(() => t.value.preferences);
const prefs = usePreferences();
const notifSwitchesUnwritable = computed(() => remoteApiEnabled && (!prefs.remoteReady || prefs.readDenied));
const notificationStatus = computed(() => {
  if (prefs.readDenied) {
    return prefs.readDenial ? t.value.geoPolicyShort[prefs.readDenial] : t.value.rewards.readDeniedShort;
  }
  return prefs.readError ? w.value.notifUnavailable : w.value.loading;
});
useAutoRecovery({
  failed: () => remoteApiEnabled && prefs.readRetryable && !prefs.loading,
  retry: () => prefs.refreshRemote(),
  retryNotBefore: prefs.readRetryNotBefore,
});
function refreshPreferencesOnEvent() {
  if (remoteApiEnabled && !prefs.readRetryable && foregroundReadAllowed()) return prefs.refreshRemote(true);
}
let pageVisit = 0;
const pageVisible = ref(false);
let releaseActiveRefresh = () => {};
useBoundAccountRead({
  visible: pageVisible,
  enabled: () => remoteApiEnabled,
  perVisit: true,
  read: () => refreshPreferencesOnEvent(),
});
onShow(() => {
  pageVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(async () => {
    if (await refreshPreferencesOnEvent() === false) throw new Error("NOTIFICATION_PREFERENCES_READ_UNAVAILABLE");
  }, "pages/me/preferences");
});
watch(foregroundReadAllowed, allowed => {
  if (allowed && pageVisible.value) void refreshPreferencesOnEvent();
});
function leavePreferences() {
  pageVisible.value = false;
  pageVisit++;
  releaseActiveRefresh();
}
onHide(leavePreferences);
onUnmounted(leavePreferences);
// #ifdef APP-PLUS
onShow(() => refreshNativePush());
// #endif
async function saveNotificationPreference(kind: NotifKind) {
  if (!pageVisible.value || !prefs.canWrite) return;
  const visit = pageVisit;
  const account = remoteAccountScope.snapshot();
  const result = await prefs.toggleNotifKind(kind);
  if (result === "failed" && pageVisible.value && visit === pageVisit && remoteAccountScope.isCurrent(account)) {
    toast.error(t.value.preferences.updateFailed);
  }
}

// Mandatory kinds cannot be switched off, so they are not listed.
const notifKinds = (["commission", "team", "market", "genesis", "system"] as NotifKind[]).filter(k => !isMandatoryNotifKind(k));
const NOTIF_COLOR: Record<NotifKind, string> = {
  commission: "var(--v5-brand)",
  team: "var(--v5-tech-cyan)",
  staking: "var(--v5-brand)",
  market: "var(--v5-warning)",
  genesis: "var(--v5-brand-2)",
  system: "var(--v5-tech-cyan)",
};

function dotStyle(k: NotifKind): CSSProperties {
  return { width: "8px", height: "8px", borderRadius: "999px", background: NOTIF_COLOR[k] };
}

// Section label (de-card spec): 15/600/ink, sentence-case, sits above the group.
const headingStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-section)",
  fontWeight: 600,
  color: "var(--v5-ink)",
  marginBottom: "12px",
  paddingLeft: "2px",
};
// Settings group (form b): single surface container, no border — the toggle rows
// carry their own internal hairline dividers (PreferenceToggleRow `last` prop).
const cardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  borderRadius: "var(--nx-glass-radius)",
  background: "var(--nx-glass-fill)",
  overflow: "hidden",
};
// The note states a rule, so it is read: auxiliary ink in the note role, never the disabled ink (01 §1.1.1, 10.1 注释).
const footerStyle: CSSProperties = {
  marginTop: "8px",
  fontSize: "var(--ui-type-note)",
  lineHeight: "var(--ui-type-note-lh)",
  color: "var(--v5-ink-3)",
};


</script>

<style src="@/styles/message-family.css"></style>

<style scoped>
/* Section titles: -0.01em for 17px Latin titles, none for Chinese (01 §1.2); a class, since an inline style cannot follow :lang. */
.pref-heading { letter-spacing: -0.01em; }
.pref-heading:lang(zh) { letter-spacing: 0; }
.pref-notif-status-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 8px; margin-top: var(--v5-space-2); }
.pref-notif-support { flex: none; margin-left: auto; }
.pref-notif-status { flex: 1 1 160px; min-width: 0; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3); }
.push-settings-row { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 12px 14px; cursor: pointer; }
.push-settings-row:active { opacity: .75; }
.push-settings-icon { display: grid; place-items: center; flex-shrink: 0; width: 28px; height: 28px; border-radius: 6px; background: var(--v5-surface-2); color: var(--v5-brand); }
.push-settings-status { flex: 1; min-width: 0; font-size: var(--ui-type-list-subtitle); color: var(--v5-ink-3); }
/* A short action stays on one line; the status beside it wraps instead (design-rules: short buttons never fold). */
.push-settings-action { flex-shrink: 0; font-size: var(--ui-type-list-subtitle); color: var(--v5-brand); text-align: right; white-space: nowrap; }
.push-settings-chevron { flex-shrink: 0; color: var(--v5-ink-4); }
</style>
