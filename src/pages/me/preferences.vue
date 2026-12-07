<!--
  Preferences (ported from Nexion-prototype/app/(main)/me/preferences/page.tsx).
  Two toggle blocks: interface sound, and per-kind notification mute filters.
  State persists via the preferences store. Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <view class="message-family" style="padding-bottom: 24px">
      <SubPageHeader back="/pages/me/me" plain />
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
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import NxButton from "@/components/ui/nx-button.vue";
import { computed, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import ToggleRow from "@/components/me/preference-toggle-row.vue";
import { useT } from "@/i18n/use-t";
import { remoteApiEnabled } from "@/api/runtime";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navTo } from "@/lib/route";
import { isMandatoryNotifKind, usePreferences, type NotifKind } from "@/store/preferences";
import { toast } from "@/store/ui";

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
// Footer note: 注释 role in ink-3; ink-4 carries no information (01 §1.1.1, 10 §10.1).
const footerStyle: CSSProperties = {
  marginTop: "8px",
  fontSize: "var(--ui-type-note)",
  color: "var(--v5-ink-3)",
  lineHeight: "var(--ui-type-note-lh)",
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
</style>
