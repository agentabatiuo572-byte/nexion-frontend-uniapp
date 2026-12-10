<!--
  Profile — ported from Nexion-prototype/app/(main)/me/profile/page.tsx.
  Display name is picked from curated pool candidates via NicknameSheet
  (free-text input + bio + region/timezone all removed 2026-07-15, content
  governance — the page has zero manual input); avatar upload,
  tier guidance, wallet-binding link, save bar (disabled until dirty).

  Wrapped in <AppChassis active="me">; SubPageHeader (back chevron) scrolls
  with content.
  The first-day quest (markComplete) is omitted — no quest store is ported
  in this batch.
-->
<template>
  <AppChassis active="me">
    <view class="profile-page" :class="{ 'profile-page--tray-note': !!saveTrayNote }" style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/me/me" :title="t.profile.title" />

      <!-- Avatar + email — de-carded: identity sits on the page floor. -->
      <view :style="avatarBlockStyle">
        <view class="flex items-center" style="gap: var(--ui-space-inset)">
          <view class="relative">
            <view class="grid place-items-center overflow-hidden" :style="avatarStyle">
              <image v-if="avatarUrl" :src="avatarUrl" mode="aspectFill" style="width: 64px; height: 64px" />
              <image v-else src="/static/img/brand/uvel-symbol.png" mode="aspectFit" style="width: 64%; height: 64%" aria-hidden="true" />
            </view>
            <!-- The shared round S button in brand glass (03 §3.1 卡片内次操作; 保存 stays the screen's one primary): a 32px badge on the
                 avatar's corner inside a 44px target (01 §1.3). It is disabled
                 while a write cannot start (refused, or no confirmed profile yet), with the reason under the nickname. -->
            <NxButton
              class="profile-avatar-regen"
              :class="{ 'profile-avatar-regen--locked': avatarLocked && !avatarWriteDisabled }"
              variant="brand"
              size="small"
              round
              :label="t.profile.avatarRegenerate"
              :disabled="avatarWriteDisabled"
              :aria-describedby="avatarDenied ? 'profile-denied-reason' : avatarWriteDisabled ? 'profile-wait-reason' : undefined"
              @click="handleRegen"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M3 21v-5h5" /></svg>
            </NxButton>
          </view>
          <view class="flex-1 min-w-0">
            <text class="block truncate" :style="nameStyle">{{ displayName }}</text>
            <text class="block truncate" :style="emailStyle">{{ email }}</text>
            <ProfileUid />
            <view class="flex items-center" style="gap: 6px; margin-top: 2px">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
              <text :style="joinedStyle">{{ t.profile.joinedOn }} {{ joinedDate }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- Editable fields — de-carded: section label + fields on the floor. -->
      <text class="block" :style="sectionLabelStyle">{{ t.profile.sectionPublic }}</text>
      <view :style="fieldsWrapStyle">
        <view>
          <view class="flex items-center" style="gap: 6px">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-3)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            <text :style="fieldLabelStyle">{{ t.profile.displayName }}</text>
          </view>
          <view
            class="flex items-center active:opacity-80"
            :style="[nameRowStyle, profileEditDenied || profileWaitReason ? { opacity: 0.5 } : {}]"
            role="button"
            tabindex="0"
            :aria-disabled="profileEditDenied || profileWaitReason ? 'true' : 'false'"
            :aria-describedby="profileEditDenied ? 'profile-denied-reason' : profileWaitReason ? 'profile-wait-reason' : undefined"
            :aria-label="t.profile.nicknameChange"
            @click="openNicknameSheet"
          >
            <text class="flex-1 truncate" :style="nameValueStyle">{{ displayNickname(name) }}</text>
            <text class="shrink-0" :style="[nameChangeStyle, nicknameLocked ? { color: 'var(--v5-ink-4)' } : {}]">{{ t.profile.nicknameChange }}</text>
          </view>
          <!-- The server refused the profile or its nickname choices (R4): the result in the hint's place, with support as the
               next step; changing the nickname and the avatar wait until a read is allowed again (03 §3.1, §3.4). -->
          <view v-if="profileEditDenied" class="profile-denied">
            <svg class="profile-denied__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
            <text id="profile-denied-reason" class="profile-denied__title" role="status" tabindex="-1">{{ t.rewards.readDeniedShort }}</text>
            <NxButton class="profile-denied__link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
          </view>
          <!-- No confirmed profile to write over yet, or its read failed: why the nickname and avatar wait, in the hint's place
               (03 §3.1 禁用 + 原因). A re-read over a confirmed profile keeps the look; taps wait for it. -->
          <text v-else-if="profileWaitReason" id="profile-wait-reason" class="block" :style="fieldHintStyle" role="status">{{ profileWaitReason }}</text>
          <text v-else class="block" :style="fieldHintStyle">{{ nicknameHint }}</text>
        </view>

      </view>

      <!-- Tier — de-carded: section label + progress on the floor. -->
      <view class="flex items-center justify-between" :style="tierHeaderStyle">
        <text :style="tierTitleStyle">{{ t.profile.tierTitle }}</text>
        <text :style="tierLabelStyle">{{ tierLabel }}</text>
      </view>
      <text class="block" :style="tierProgressStyle">{{ tierProgressLine }}</text>

      <!-- Wallet binding — navigates to address management, so it is a link. -->
      <view class="profile-wallet-entry nx-glass-card mx-4 flex items-center active:opacity-90" :style="walletCardStyle" role="link" tabindex="0" :aria-label="`${t.profile.walletAddress} · ${walletAction}`" @click="goWallet">
        <view class="grid place-items-center shrink-0" :style="walletIconStyle">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></svg>
        </view>
        <view class="flex-1 min-w-0">
          <view class="flex items-center" style="gap: 6px">
            <text :style="walletTitleStyle">{{ t.profile.walletAddress }}</text>
            <svg v-if="paired" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
          </view>
          <text class="block truncate" :style="walletSubStyle">{{ walletSub }}</text>
        </view>
        <text :style="walletActionStyle">{{ walletAction }}</text>
      </view>


      <NicknameSheet
        :open="nicknameSheetOpen"
        :authoritative="remoteApiEnabled"
        :server-candidates="profile.nicknameCandidates"
        @close="nicknameSheetOpen = false"
        @pick="onNicknamePick"
        @reroll="loadProfileCandidates"
      />
    </view>
    <template #pageFixed>
      <!-- Saving is the page's main action, so it sits in the bottom bar (04 §4.0) as the shared primary L (03 §3.1). It is
           disabled only while a changed nickname cannot be written; the reason then sits above it. With nothing changed it
           stays tappable: it answers 「没有需要保存的修改」 or claims the setup-profile reward (handleSave). -->
      <view class="profile-save-bar nx-glass-bar">
        <text v-if="saveTrayNote" id="profile-save-note" class="nx-tray-note" role="status">{{ saveTrayNote }}</text>
        <NxButton variant="primary" size="large" :label="t.profile.saveChanges" :disabled="saveWriteBlocked" :busy="isSaving" :aria-describedby="saveTrayNote ? 'profile-save-note' : undefined" @click="handleSave" />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerActivePageRefresh, hasVisiblePullRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import ProfileUid from "@/components/me/profile-uid.vue";
import { navTo, rememberReturnFocus, restoreReturnFocus } from "@/lib/route";
import NxButton from "@/components/ui/nx-button.vue";
import { displayNickname } from "@/lib/brand-copy";
import { computed, onMounted, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { profileApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { asApiError } from "@/api/errors";
import AppChassis from "@/components/app-chassis.vue";
import NicknameSheet from "@/components/me/nickname-sheet.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale } from "@/i18n/format";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { useProfile } from "@/store/profile";
import { usePayoutAddress } from "@/store/payout-address";
import { useQuest } from "@/store/quest";
import { useVRank } from "@/store/v-rank";
import { useLocaleStore } from "@/store/locale";
import { maskAddressMid, PAYOUT_NETWORKS } from "@/store/payout-address-core";
import { confirm, toast, useUI } from "@/store/ui";
import { formatDisplayDateTime } from "@/lib/display-date";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { claimSetupProfileQuest } from "@/lib/remote-profile-quest";
import { reconcileProfileEdit } from "@/lib/profile-save-flow";
import { requireCryptoUuid } from "@/lib/secure-command-id";
import { formatJoinedDate } from "@/lib/profile-date";
import { profileVRankProjection, type ProfileVRankDefinition } from "@/lib/profile-vrank-display";
import { rankName } from "@/lib/v-rank-copy";
import { subscribeRuntimeRevision } from "@/api/order-api";
import { createP318AccountPageFence, type P318AccountPageScope } from "./p3-18-account-page-fence";

const TIERS = ["L0", "L1", "L2", "L3", "L4", "L5"] as const;
type Tier = (typeof TIERS)[number];

const t = useT();
const app = useApp();
const auth = useAuth();
const profile = useProfile();
const payout = usePayoutAddress();
const quest = useQuest();
const vRank = useVRank();
const locale = useLocaleStore();
const profilePageFence = createP318AccountPageFence(
  () => String(app.accountKey),
  () => app.accountBindingEpoch,
);
let profilePageVisible = true;
onMounted(() => {
  // 合并裁决(2026-08-14):取远端那侧(保留 .catch + 收下新增的两个加载调用)。
  //   本地这侧只是把 payout 那行的 .catch 去掉了 —— 理由是缝已自吞、这层是死代码。
  //   但「死代码」和「有害」不是一回事:留着它,万一将来有人把缝的自吞改回抛,
  //   这个调用点仍是安全的。少一行的收益抵不上那个风险,所以不坚持本地那侧。
  if (remoteApiEnabled) refreshProfileForCurrentAccount();
});

// Local edit buffer (committed on Save), mirroring the source useState.
const name = ref(profile.displayName);
const saveFeedback = ref("");
const isSaving = ref(false);
const nicknameSheetOpen = ref(false);
const avatarUrl = ref("");
const avatarRevision = ref("");
const avatarUploading = ref(false);
type AndroidAvatarPicker = { resume?: () => void; profileRead?: Promise<boolean> };
let androidAvatarPicker: AndroidAvatarPicker | null = null;
const setupProfileQuestPending = ref(false);
// Server-owned change interval from the profile read; null until the first read.
const changeIntervalDays = ref<number | null>(null);
const nicknameChangeAvailableAt = ref<number | null>(null);
const avatarChangeAvailableAt = ref<number | null>(null);
const ui = useUI();
const confirmOwner = `profile:${Date.now()}-${Math.random().toString(36).slice(2)}`;

function isCurrentProfileRequest(
  pageScope: P318AccountPageScope,
  accountScope = captureAccountScope(),
  accountKey = auth.accountId,
): boolean {
  return profilePageVisible
    && profilePageFence.isCurrent(pageScope)
    && isCurrentAccountScope(accountScope)
    && auth.accountId === accountKey;
}

function clearProfileAccountState() {
  profilePageFence.invalidate();
  name.value = profile.displayName;
  saveFeedback.value = "";
  isSaving.value = false;
  nicknameSheetOpen.value = false;
  avatarUrl.value = "";
  avatarRevision.value = "";
  avatarUploading.value = false;
  setupProfileQuestPending.value = false;
  changeIntervalDays.value = null;
  nicknameChangeAvailableAt.value = null;
  avatarChangeAvailableAt.value = null;
  ui.clearConfirmsBy(confirmOwner);
}

function cancelAndroidAvatarPicker() {
  const picker = androidAvatarPicker;
  androidAvatarPicker = null;
  picker?.resume?.();
}

function refreshProfileForCurrentAccount(refreshAfterAvatarPicker = false) {
  if (!profilePageVisible || !remoteApiEnabled) return;
  // A restored UI shell can mount before its server session is ready.
  // The account-binding watcher refreshes after successful session restore.
  if (!sessionVault.read()?.accessToken) return;
  void refreshPayoutForCurrentAccount();
  if (!profile.candidatesRetryable) void profile.refreshNicknameCandidates(true);
  const profileRead = loadRemoteProfile(!refreshAfterAvatarPicker);
  void refreshVRankForCurrentAccount();
  return profileRead;
}

const rankReadPending = ref(false);
async function refreshVRankForCurrentAccount(recoverDenied = false) {
  const pageScope = profilePageFence.capture("v-rank");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
  rankReadPending.value = true;
  try { await (recoverDenied ? vRank.recoverDeniedRead() : vRank.refreshCanonicalVRank()); } finally { rankReadPending.value = false; }
  // The store fences account, request generation, and runtime revision before
  // applying its projection; this page fence prevents a hidden/rebound page
  // from treating the completed read as current work.
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
}
useAutoRecovery({
  failed: () => remoteApiEnabled && !!vRank.remoteError && !rankReadPending.value && !vRank.readDenial,
  denied: () => !!vRank.readDenial,
  retry: refreshVRankForCurrentAccount,
  retryOnPullOrReconnect: () => refreshVRankForCurrentAccount(true),
  retryNotBefore: vRank.retryNotBefore,
});

async function refreshPayoutForCurrentAccount() {
  const pageScope = profilePageFence.capture("payout-address");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
  await payout.refreshRemote(true).catch(() => undefined);
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
}
useAutoRecovery({
  failed: () => remoteApiEnabled && payout.readStatusFor(app.accountKey) === "error" && !payout.remoteReadDenied,
  retry: () => payout.refreshRemote(),
  retryNotBefore: payout.retryNotBefore,
});

let releaseProfileRefresh = () => {};
onShow(() => {
  // Back from address management: focus returns to the address row (DS-A13).
  restoreReturnFocus(".profile-wallet-entry");
  profilePageVisible = true;
  releaseProfileRefresh();
  releaseProfileRefresh = registerActivePageRefresh(async () => {
    const results = await Promise.all([loadRemoteProfile(false, true), profile.refreshNicknameCandidates(true)]);
    if (results.includes(false)) throw new Error("PROFILE_READ_UNAVAILABLE");
  });
  const profileRead = refreshProfileForCurrentAccount(!!androidAvatarPicker);
  if (androidAvatarPicker) {
    androidAvatarPicker.profileRead = profileRead;
    androidAvatarPicker.resume?.();
  }
});
watch(foregroundReadAllowed, allowed => {
  if (allowed && profilePageVisible && (profile.profileDenied || profile.candidatesDenied)) refreshProfileForCurrentAccount();
});
const unsubscribeProfileRankRuntime = subscribeRuntimeRevision(() => {
  if (!profilePageVisible || !remoteApiEnabled) return;
  void refreshVRankForCurrentAccount();
});
onHide(() => {
  profilePageVisible = false;
  releaseProfileRefresh();
  clearProfileAccountState();
});
onUnmounted(() => {
  unsubscribeProfileRankRuntime();
  releaseProfileRefresh();
  profilePageVisible = false;
  cancelAndroidAvatarPicker();
  clearProfileAccountState();
});
watch([() => String(app.accountKey), () => app.accountBindingEpoch], () => {
  cancelAndroidAvatarPicker();
  clearProfileAccountState();
  refreshProfileForCurrentAccount();
});

const displayName = computed(() => displayNickname(profile.displayName));
// A remote session's user-id key is internal routing state, never profile copy.
// Until the backend supplies a phone projection, show an honest blank field.
const email = computed(() => remoteApiEnabled ? profile.phoneE164 : (auth.email || app.user.email));
// 提现地址(payout-address 单源;展示第一个已设网络的当前地址,掩码中段)
const paired = computed(() => payout.hasAnyAddress);
// 展示与跳转必须同源同网络:入口显示的是哪个网络的地址,点进去就落哪个网络 ——
// 否则 BEP20/ERC20 用户点「管理」落到 TRC20 空槽,看起来像地址丢失(审计 P1)。
const walletNetwork = computed(() => PAYOUT_NETWORKS.find((network) => payout.currentFor(network)));
const walletAddress = computed(() => (walletNetwork.value ? payout.currentFor(walletNetwork.value)?.address : undefined));
const walletReadConfirmed = computed(() => !remoteApiEnabled || payout.provenance !== null);
const walletSub = computed(() =>
  walletAddress.value
    ? maskAddressMid(walletAddress.value)
    : walletReadConfirmed.value ? t.value.profile.walletEmpty : t.value.profile.walletUnknown,
);
const walletAction = computed(() =>
  paired.value || !walletReadConfirmed.value ? t.value.profile.walletPaired : t.value.profile.walletPair,
);

const userTier = computed<Tier>(() => (app.user.tier as Tier) ?? "L0");
const remoteTier = computed(() => profileVRankProjection(vRank.remoteReady, vRank.myRank, vRank.ladder));
function configuredRankName(rank: ProfileVRankDefinition): string {
  return rankName(rank, locale.code);
}
const tierLabel = computed(() => {
  if (!remoteApiEnabled) return t.value.profile.tierLabels[userTier.value];
  const projection = remoteTier.value;
  return projection ? [`V${projection.current.v}`, configuredRankName(projection.current)].filter(Boolean).join(" · ") : "—";
});
const tierProgressLine = computed(() => {
  if (remoteApiEnabled) {
    const projection = remoteTier.value;
    if (!projection || !projection.next) return "—";
    return t.value.profile.tierProgress.replace(
      "{next}",
      [`V${projection.next.v}`, configuredRankName(projection.next)].filter(Boolean).join(" · "),
    );
  }
  const idx = TIERS.indexOf(userTier.value);
  const nextTier: Tier = idx >= 0 && idx < TIERS.length - 1 ? TIERS[idx + 1] : "L5";
  return t.value.profile.tierProgress.replace("{next}", t.value.profile.tierLabels[nextTier]);
});

const joinedDate = computed(() => formatJoinedDate(app.user.joinedAt, dateLocale()));

const dirty = computed(() => name.value !== profile.displayName);
// Display only: a write that cannot start now. Before a profile is confirmed (or after its read failed) the nickname and
// avatar wait with a reason; a re-read over a confirmed profile keeps their look (03 §3.5.2 查询过程不提示).
const profileWaitReason = computed(() => {
  const reason = profileWriteBlockReason.value;
  if (!reason || reason === "denied" || (reason === "loading" && profile.profileSnapshot)) return "";
  return reason === "unavailable" ? t.value.profile.editWaitUnavailable : t.value.profile.editWaitLoading;
});
const avatarWriteDisabled = computed(() => avatarDenied.value
  || (!!avatarWriteBlockReason.value && !(avatarWriteBlockReason.value === "loading" && !!profile.profileSnapshot)));
const saveWriteBlocked = computed(() => dirty.value && (profileEditDenied.value || !!profileWaitReason.value));
const saveTrayNote = computed(() => saveWriteBlocked.value
  // The refusal's 联系客服 is in the result beside the nickname, so the tray says only the short reason for 保存 (03 §3.1 底部操作栏).
  ? (profileEditDenied.value ? t.value.profile.saveUnavailable : profileWaitReason.value) : saveFeedback.value);

const profileEditDenied = computed(() => remoteApiEnabled && (profile.profileDenied || profile.candidatesDenied));
const avatarDenied = computed(() => remoteApiEnabled && profile.profileDenied);
// A refusal that closes the nickname sheet, or meets focus on the page root, hands focus to the result beside the now
// disabled entry: the next step, not the page title (03 §3.5). Focus elsewhere on the page stays.
watch(profileEditDenied, (denied, was) => {
  if (!denied || was || typeof document === "undefined") return;
  const from = document.activeElement;
  if (from && from !== document.body && !from.closest(".nx-nickname-sheet-root")) return;
  let tries = 0;
  const land = () => {
    const result = document.getElementById("profile-denied-reason");
    if (!result || document.querySelector(".nx-nickname-sheet-root")) { if (++tries < 20) setTimeout(land, 50); return; }
    result.focus({ preventScroll: true });
  };
  setTimeout(land, 0);
}, { flush: "sync" });
const nicknameLocked = computed(() => (nicknameChangeAvailableAt.value ?? 0) > Date.now());
const avatarLocked = computed(() => (avatarChangeAvailableAt.value ?? 0) > Date.now());
const nicknameHint = computed(() => {
  const days = changeIntervalDays.value;
  if (!remoteApiEnabled || days === null) return t.value.profile.displayNameHint;
  const rule = nicknameLocked.value
    ? t.value.profile.nicknameLockedHint.replace("{date}", formatDisplayDateTime(nicknameChangeAvailableAt.value, dateLocale()))
    : t.value.profile.changeIntervalHint.replace("{days}", String(days));
  return `${t.value.profile.displayNameHint} · ${rule}`;
});

function showChangeLocked(field: "nickname" | "avatar") {
  const at = field === "nickname" ? nicknameChangeAvailableAt.value : avatarChangeAvailableAt.value;
  const copy = t.value.profile;
  const title = field === "nickname" ? copy.nicknameLockedTitle : copy.avatarLockedTitle;
  const hint = field === "nickname" ? copy.nicknameLockedHint : copy.avatarLockedHint;
  toast.info(title, at ? hint.replace("{date}", formatDisplayDateTime(at, dateLocale())) : undefined);
}

function showAvatarRejected(reason: "type" | "size" | "empty") {
  const copy = t.value.profile;
  if (reason === "type") toast.info(copy.avatarTypeInvalidTitle, copy.avatarTypeInvalidHint);
  else if (reason === "empty") toast.info(copy.avatarEmptyTitle, copy.avatarEmptyHint);
  else toast.info(copy.avatarSizeInvalidTitle, copy.avatarSizeInvalidHint);
}

async function loadProfileCandidates() {
  const pageScope = profilePageFence.capture("nickname-candidates");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
  const ok = await profile.refreshNicknameCandidates();
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
  if (!ok) toast.error(t.value.profile.serverMutationFailed);
}

async function openNicknameSheet() {
  const pageScope = profilePageFence.capture("nickname-sheet");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey) || (remoteApiEnabled && !profileWriteReady())) return;
  if (remoteApiEnabled && nicknameLocked.value) {
    showChangeLocked("nickname");
    return;
  }
  if (remoteApiEnabled && profile.nicknameCandidates.length === 0) {
    const ok = await profile.refreshNicknameCandidates();
    if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
    if (!ok) {
      toast.error(t.value.profile.serverMutationFailed);
      return;
    }
  }
  nicknameSheetOpen.value = true;
}

function onNicknamePick(v: string) {
  if (!profilePageVisible) return;
  name.value = v;
  nicknameSheetOpen.value = false;
}

async function handleSave() {
  if (isSaving.value) return;
  const pageScope = profilePageFence.capture("profile-save");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
  if (!dirty.value) {
    if (remoteApiEnabled && setupProfileQuestPending.value) {
      isSaving.value = true;
      try {
        const claimed = await claimSetupProfileQuest(quest);
        if (isCurrentProfileRequest(pageScope, accountScope, accountKey) && claimed) {
          setupProfileQuestPending.value = false;
        }
      } finally {
        if (isCurrentProfileRequest(pageScope, accountScope, accountKey)) isSaving.value = false;
      }
      if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
      // The nickname is already authoritative at this point. A missing or
      // temporarily unavailable setup-profile reward must never turn the
      // completed profile mutation into a visible profile-service failure.
      if (setupProfileQuestPending.value) toast.info(quest.claimNotice
        ? t.value.questClaim[quest.claimNotice] : t.value.profile.noChangesToast);
      else toast.success(t.value.profile.savedToast);
      return;
    }
    saveFeedback.value = t.value.profile.noChangesToast;
    toast.info(t.value.profile.noChangesToast);
    return;
  }
  const days = changeIntervalDays.value;
  if (remoteApiEnabled && days !== null) {
    const ok = await confirm({
      owner: confirmOwner,
      title: t.value.profile.nicknameConfirmTitle,
      message: t.value.profile.nicknameConfirmMessage.replace("{days}", String(days)),
      confirmLabel: t.value.ui.save,
    });
    if (!ok || !isCurrentProfileRequest(pageScope, accountScope, accountKey) || isSaving.value) return;
  }
  if (remoteApiEnabled && !profileWriteReady()) return;
  isSaving.value = true;
  try {
    let outcome: { saved: boolean; questPending: boolean; claimNotice: typeof quest.claimNotice };
    if (remoteApiEnabled) {
      const saved = await profile.setDisplayName(name.value);
      if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
      const claimed = saved ? await claimSetupProfileQuest(quest).catch(() => false) : false;
      const claimNotice = saved && !claimed ? quest.claimNotice : null;
      if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
      outcome = { saved, questPending: saved && !claimed, claimNotice };
    } else {
      const saved = await profile.setDisplayName(name.value);
      if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
      outcome = { saved, questPending: false, claimNotice: null };
    }
    if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
    if (!outcome.saved) return;
    name.value = profile.displayName;
    setupProfileQuestPending.value = outcome.questPending;
    saveFeedback.value = t.value.profile.savedToast;
    toast.success(t.value.profile.savedToast,
      remoteApiEnabled && days !== null ? t.value.profile.nicknameSavedHint.replace("{days}", String(days)) : undefined);
    if (outcome.claimNotice) toast.info(t.value.questClaim[outcome.claimNotice]);
    if (remoteApiEnabled) void loadRemoteProfile();
  } catch (cause) {
    if (!isCurrentProfileRequest(pageScope, accountScope, accountKey)) return;
    if (asApiError(cause).message === "USER_NICKNAME_CHANGE_TOO_SOON") {
      name.value = profile.displayName;
      await loadRemoteProfile();
      if (isCurrentProfileRequest(pageScope, accountScope, accountKey)) showChangeLocked("nickname");
      return;
    }
    toast.error(t.value.profile.serverMutationFailed);
  } finally {
    if (isCurrentProfileRequest(pageScope, accountScope, accountKey)) isSaving.value = false;
  }
}

const profileReadFailed = ref(false);
const profileReadPending = ref(false);
const avatarWriteBlockReason = computed(() => {
  if (!remoteApiEnabled) return null;
  if (profile.profileDenied) return "denied";
  if (profileReadPending.value) return "loading";
  if (profileReadFailed.value) return "unavailable";
  return profile.profileSnapshot ? null : "unconfirmed";
});
const profileWriteBlockReason = computed(() => {
  if (profileEditDenied.value) return "denied";
  return avatarWriteBlockReason.value ?? (remoteApiEnabled && profile.candidatesRetryable ? "unavailable" : null);
});
defineExpose({ avatarWriteBlockReason, profileWriteBlockReason });

function profileWriteReady() {
  return profileWriteBlockReason.value === null;
}
async function loadRemoteProfile(passive = false, recoverDenied = false) {
  const pageScope = profilePageFence.capture("profile");
  const scope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return false;
  profileReadPending.value = true;
  let projection = null;
  try {
    projection = await (passive && !profile.profileDenied ? profile.ensureRemoteProfile()
      : profile.refreshRemoteProfile());
  } catch {
    // The store retains the last confirmation for the current account.
  }
  if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return false;
  profileReadPending.value = false;
  profileReadFailed.value = !projection;
  const display = projection ?? profile.profileSnapshot;
  if (projection) {
    name.value = reconcileProfileEdit(profile.displayName, name.value, projection.nickname);
    profile.projectServerNickname(projection.nickname);
  }
  avatarUrl.value = display?.avatarUrl ?? "";
  avatarRevision.value = display?.avatarRevision ?? "";
  changeIntervalDays.value = display?.changeIntervalDays ?? null;
  nicknameChangeAvailableAt.value = display?.nicknameChangeAvailableAt ?? null;
  avatarChangeAvailableAt.value = display?.avatarChangeAvailableAt ?? null;
  return !!projection;
}

watch(() => profile.profileDenied || profile.candidatesDenied, denied => {
  if (!denied) return;
  nicknameSheetOpen.value = false;
  ui.clearConfirmsBy(confirmOwner);
});
useAutoRecovery({
  failed: () => remoteApiEnabled && profile.profileRetryable && !profileReadPending.value,
  retry: loadRemoteProfile,
  retryNotBefore: profile.profileRetryNotBefore,
  pullManagedByPage: true,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && profile.candidatesRetryable,
  retry: () => profile.refreshNicknameCandidates(),
  retryNotBefore: profile.candidatesRetryNotBefore,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
  pullManagedByPage: true,
});

async function handleRegen() {
  if (avatarUploading.value || androidAvatarPicker) return;
  let pageScope = profilePageFence.capture("avatar-upload");
  const scope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
  if (remoteApiEnabled) {
    if (avatarWriteBlockReason.value) return;
    if (avatarLocked.value) {
      showChangeLocked("avatar");
      return;
    }
    const days = changeIntervalDays.value;
    if (days !== null) {
      const ok = await confirm({
        owner: confirmOwner,
        title: t.value.profile.avatarConfirmTitle,
        message: t.value.profile.avatarConfirmMessage.replace("{days}", String(days)),
      });
      if (!ok || !isCurrentProfileRequest(pageScope, scope, accountKey) || avatarUploading.value) return;
    }
    let picker: AndroidAvatarPicker | undefined;
    try {
      // #ifdef APP-PLUS
      if (typeof plus !== "undefined" && plus.os.name === "Android") {
        picker = {};
        androidAvatarPicker = picker;
      }
      // #endif
      const chosen = await new Promise<UniApp.ChooseImageSuccessCallbackResult | null>((resolve, reject) => {
        uni.chooseImage({ count: 1, sizeType: ["compressed"], sourceType: ["album", "camera"], success: resolve, fail: (cause) => {
          let cancelled = /^(?:chooseImage:fail\s+)?cancel(?:led|ed)?$/i.test(cause instanceof Error ? cause.message : cause.errMsg);
          // #ifdef APP-PLUS
          // Uni's native source actionSheet reports cancellation without a message.
          cancelled = cancelled || cause.errMsg === "chooseImage:fail" && (cause as { code?: unknown }).code === 0
            && Object.getOwnPropertyNames(cause).every(key => key === "errMsg" || key === "code");
          // #endif
          if (cancelled) resolve(null); else reject(cause);
        } });
      });
      if (!chosen) return;
      if (picker) {
        const activePicker = picker;
        if (androidAvatarPicker !== activePicker) return;
        // The Android picker hides this page and can return before onShow.
        if (!profilePageVisible) await new Promise<void>(resolve => { activePicker.resume = resolve; });
        await activePicker.profileRead;
        if (androidAvatarPicker !== activePicker) return;
        pageScope = profilePageFence.capture("avatar-upload");
      }
      const filePath = chosen.tempFilePaths[0];
      if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
      if (!filePath) return;
      // Same rule as the server (≤ 2 MB; PNG / JPEG / WebP by file signature), checked before upload so the user sees why.
      const picked = Array.isArray(chosen.tempFiles) ? chosen.tempFiles[0] : chosen.tempFiles;
      if (picked.size <= 0) { showAvatarRejected("empty"); return; }
      if (picked.size > 2 * 1024 * 1024) { showAvatarRejected("size"); return; }
      // #ifdef H5
      // H5 uploads the original file; the native compressed pick is re-encoded and left to the server check.
      const head = Array.from(new Uint8Array(await (picked as File).slice(0, 12).arrayBuffer()), b => b.toString(16).padStart(2, "0")).join("");
      if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
      if (!head.startsWith("89504e470d0a1a0a") && !head.startsWith("ffd8ff")
          && !(head.startsWith("52494646") && head.slice(16, 24) === "57454250")) { showAvatarRejected("type"); return; }
      // #endif
      if (profileReadPending.value || profileReadFailed.value || profile.profileDenied) return;
      if (picker && avatarLocked.value) {
        showChangeLocked("avatar");
        return;
      }
      avatarUploading.value = true;
      const key = `app-profile:avatar:${requireCryptoUuid()}`;
      const before = avatarRevision.value;
      try {
        const result = await profileApi.uploadAvatar(filePath, key);
        if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
        avatarUrl.value = result.avatarUrl;
        avatarRevision.value = result.avatarRevision;
        profile.projectServerAvatar(result);
      } catch (cause) {
        if (picker && asApiError(cause).message === "USER_AVATAR_CHANGE_TOO_SOON") throw cause;
        const authoritative = await profileApi.profile().catch(() => null);
        if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
        if (!authoritative || !authoritative.avatarRevision || authoritative.avatarRevision === before) throw cause;
        avatarUrl.value = authoritative.avatarUrl;
        avatarRevision.value = authoritative.avatarRevision;
        profile.projectServerAvatar(authoritative);
      }
      if (isCurrentProfileRequest(pageScope, scope, accountKey)) {
        toast.success(t.value.profile.avatarSavedToast,
          days !== null ? t.value.profile.avatarSavedHint.replace("{days}", String(days)) : undefined);
        void loadRemoteProfile();
      }
    } catch (cause) {
      if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
      const code = asApiError(cause).message;
      if (code === "USER_AVATAR_CHANGE_TOO_SOON") {
        await loadRemoteProfile();
        if (isCurrentProfileRequest(pageScope, scope, accountKey)) showChangeLocked("avatar");
        return;
      }
      if (code === "USER_AVATAR_TYPE_INVALID" || code === "USER_AVATAR_SIZE_INVALID") {
        showAvatarRejected(code === "USER_AVATAR_TYPE_INVALID" ? "type" : "size");
        return;
      }
      toast.error(t.value.profile.serverMutationFailed);
    } finally {
      if (picker && androidAvatarPicker === picker) androidAvatarPicker = null;
      if (isCurrentProfileRequest(pageScope, scope, accountKey)) avatarUploading.value = false;
    }
    return;
  }
  if (!isCurrentProfileRequest(pageScope, scope, accountKey)) return;
  if (!profile.regenerateAvatar()) return;
  toast.info(t.value.profile.avatar, t.value.profile.avatarHint);
}

function goWallet() {
  // 提现地址行 → 地址管理页(带展示中的网络参数,与 wallet-withdraw.goManage 同模式)
  const query = walletNetwork.value ? `?network=${walletNetwork.value}` : "";
  rememberReturnFocus();
  navTo(`/pages/me/wallet-address-rebind${query}`);
}

// ── styles ──
// De-carded: identity block sits on the page floor (2px optical inset aligns it
// with the section labels + fields below; header→content gap is global).
const avatarBlockStyle: CSSProperties = {
  margin: "0 16px",
  padding: "0 2px",
};
const avatarStyle: CSSProperties = {
  width: "64px",
  height: "64px",
  borderRadius: "50%",
  background: "var(--v5-brand)",
};
const nameStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-card-title)",
  fontWeight: "var(--ui-type-card-title-weight)",
  color: "var(--v5-ink)",
};
const emailStyle: CSSProperties = {
  marginTop: "1px",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
const joinedStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  color: "var(--v5-ink-4)",
};
// Section label (de-card spec): 15/600/ink at the 18px content edge.
const sectionLabelStyle: CSSProperties = {
  margin: "22px 18px 12px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-section)",
  fontWeight: 600,
  letterSpacing: "-0.012em",
  color: "var(--v5-ink)",
};
// Fields sit on the floor, separated by whitespace (form idiom — no hairlines).
const fieldsWrapStyle: CSSProperties = {
  margin: "0 16px",
  padding: "0 2px",
  display: "flex",
  flexDirection: "column",
  gap: "var(--ui-space-inset)",
};
const fieldLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
// 昵称行:只读可点(唯一改名路径=候选 sheet),44pt tap target。
const nameRowStyle: CSSProperties = {
  marginTop: "4px",
  minHeight: "44px",
  // 外层 fieldsWrap 无背景,此行直接坐在页面底上;surface-2 对页面底亮色 ΔE 2.2 不可辨 → 改 L1 surface。
  background: "var(--v5-surface)",
  borderRadius: "8px",
  padding: "0 12px",
  gap: "var(--ui-space-row-y)",
};
const nameValueStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  color: "var(--v5-ink)",
};
const nameChangeStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-brand)",
};
const fieldHintStyle: CSSProperties = {
  marginTop: "4px",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  // The rule it states is read, so auxiliary ink, never the disabled ink (01 §1.1.1).
  color: "var(--v5-ink-3)",
};
const readOnlyHoldStyle: CSSProperties = {
  marginTop: "6px",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 600,
  color: "var(--v5-warning)",
};
// De-carded tier: section-label header (title + tier badge) then factual
// next-tier guidance on the floor. No client-invented progress percentage.
const tierHeaderStyle: CSSProperties = {
  margin: "22px 16px 8px",
  padding: "0 2px",
};
const tierTitleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-card-title)",
  fontWeight: "var(--ui-type-card-title-weight)",
  letterSpacing: "-0.012em",
  color: "var(--v5-ink)",
};
const tierLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  fontWeight: 600,
  color: "var(--v5-brand)",
};
const tierProgressStyle: CSSProperties = {
  margin: "8px 18px 0",
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  color: "var(--v5-ink-4)",
};
// Wallet-binding nav row keeps its surface (nav-list whitelist) — border dropped.
const walletCardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  marginTop: "20px",
  gap: "var(--ui-space-inline)",
  background: "var(--nx-glass-fill)",
  borderRadius: "var(--nx-glass-radius)",
  padding: "var(--ui-space-inset)",
};
const walletIconStyle: CSSProperties = {
  width: "40px",
  height: "40px",
  borderRadius: "12px",
  background: "var(--v5-surface-2)",
};
const walletTitleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  fontWeight: 500,
  color: "color-mix(in srgb, var(--v5-ink) 90%, transparent)",
};
const walletSubStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
};
const walletActionStyle = computed<CSSProperties>(() => ({
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  fontWeight: 500,
  color: paired.value ? "var(--v5-ink-2)" : "var(--v5-brand)",
}));


</script>

<style scoped>
/* Refused profile read (R4): warning icon, the result in the description role, support as a text link on the right,
   as the orders page's refused source (03 §3.4). */
.profile-denied { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px; margin-top: 4px; }
.profile-denied__icon { flex: none; margin-top: 2px; color: var(--v5-warning-ink); }
.profile-denied__title { flex: 1 1 160px; min-width: 0; color: var(--v5-ink); font: 500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.profile-denied__link { flex: none; margin-left: auto; }
/* Bottom bar (04 §4.0): the page's own position only; its form and skin come from the shared .nx-glass-bar rules. The page
   clears a floating L button (48 + bar offset + 16), or the note-and-button tray (92 + offset + 16). */
.profile-page { padding-bottom: calc(48px + var(--nx-tray-bottom) + 16px); }
.profile-page--tray-note { padding-bottom: calc(92px + var(--nx-tray-bottom) + 16px); }
.profile-save-bar { position: absolute; z-index: 36; display: flex; flex-wrap: wrap; }
.profile-save-bar > * { flex: 1; }
.profile-save-bar > .nx-tray-note { flex: 1 1 100%; }
/* The badge's 32px surface sits on the avatar's corner where the old 28px badge was; its 44px target overhangs the avatar,
   which takes no taps (01 §1.3). The doubled class outranks the button's own position. */
.profile-avatar-regen.profile-avatar-regen { position: absolute; right: -14px; bottom: -14px; }
.profile-avatar-regen--locked { opacity: .5; }
</style>
