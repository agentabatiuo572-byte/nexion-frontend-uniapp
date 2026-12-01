import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { runForegroundStoreRead, invalidatePassiveTabRead, invalidateBeforePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { normalizeAccountKey } from "./account-cloud";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { defaultNickname } from "@/lib/nickname";
import { remoteApiEnabled } from "@/api/runtime";
import { apiClient, apiRuntimeConfig, profileApi, sessionVault } from "@/api/runtime";
import { isAmbiguousOutcome } from "@/api/errors";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { protectedReadReady } from "@/lib/protected-read-ready";
import type { UserSession } from "@/api/contracts";
import { acquireProfileCommandKey, finishProfileCommand } from "@/lib/profile-command-key";
import { createRemoteAccountEpoch } from "@/lib/remote-account-epoch";
import type { ProfileAvatar, ProfileProjection } from "@/api/profile-api";

// Ported from Nexion-prototype/lib/store/profile.ts (zustand → Pinia).
// 旧设备级单键 "nexgrid-profile-v1" 废弃(存量无账号归属,mock 可重建);资料按账号分行。
const ACCOUNTS_KEY = "nexgrid-profile-accounts-v1"; // { [accountKey]: Persisted }

// region/timezone 不再持久:2026-07-15 起由设备派生(lib/device-region.ts),资料页只读展示。
interface Persisted {
  displayName: string;
  avatarSeed: string;
}

function defaultSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

function hydrate(accountKey: string): Persisted {
  const row = readAccountRow<Persisted>(ACCOUNTS_KEY, accountKey);
  if (row && row.displayName) return row;
  // 默认昵称按账号 key 确定性派生(词库构造,2026-07-15 昵称治理:无自由文本)。
  return {
    displayName: defaultNickname(accountKey),
    avatarSeed: "alex-seed",
  };
}

export const useProfile = defineStore("profile", () => {
  // 账号维度:boot 期落 "default",账号确定后由 lib/account-scope 统一重绑。
  let boundKey = "default";
  const remoteAccountEpoch = createRemoteAccountEpoch(boundKey);
  // Remote profile fields are an auth-session projection.  Never render a
  // browser seed before that projection arrives.
  const init = remoteApiEnabled ? { displayName: "", avatarSeed: "" } : hydrate(boundKey);
  const displayName = ref(init.displayName);
  const avatarSeed = ref(init.avatarSeed);
  const avatarUrl = ref("");
  const avatarRevision = ref("");
  let avatarReadEpoch = 0;
  let avatarHasSnapshot = false;
  const profileSnapshot = ref<ProfileProjection | null>(null);
  const profileDenied = ref(false);
  const profileRetryable = ref(false);
  const profileRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/app/profile") ?? 0;
  let profileInFlight: Promise<ProfileProjection | null> | null = null;
  let environmentInvalidated = false;
  const phoneE164 = ref("");
  const uid = ref("");
  const nicknameCandidates = ref<string[]>([]);
  const candidatesDenied = ref(false);
  const candidatesRetryable = ref(false);
  const candidatesRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/app/profile/nickname-candidates") ?? 0;
  let candidatesInFlight: Promise<boolean> | null = null;

  function clearAvatar() {
    invalidatePassiveTabRead("profile-avatar");
    clearAvatarProjection();
    profileDenied.value = false;
    profileRetryable.value = false;
    nicknameCandidates.value = [];
    candidatesDenied.value = false;
    candidatesRetryable.value = false;
    candidatesInFlight = null;
  }

  function clearAvatarProjection() {
    avatarReadEpoch += 1;
    profileInFlight = null;
    avatarHasSnapshot = false;
    profileSnapshot.value = null;
    avatarUrl.value = "";
    avatarRevision.value = "";
  }
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    environmentInvalidated = true;
    clearAvatar();
  }, { flush: "sync" });
  sessionVault.subscribe?.((_previous, _next, continuation) => { if (!continuation) clearAvatar(); });

  function persist() {
    writeAccountRow<Persisted>(ACCOUNTS_KEY, boundKey, {
      displayName: displayName.value,
      avatarSeed: avatarSeed.value,
    });
  }

  /** 账号切换重绑:装载该账号的资料(P2-8 设备级泄漏修复)。 */
  function bindAccount(rawAccountKey: string) {
    boundKey = normalizeAccountKey(rawAccountKey);
    remoteAccountEpoch.bind(boundKey);
    clearAvatar();
    uid.value = "";
    // A server session must never inherit a prior browser profile row. The
    // authoritative auth response is projected immediately after this bind;
    // until then leave an honest blank state rather than a demo identity.
    if (remoteApiEnabled) {
      displayName.value = "";
      avatarSeed.value = "";
      phoneE164.value = "";
      nicknameCandidates.value = [];
      return;
    }
    const next = hydrate(boundKey);
    displayName.value = next.displayName;
    avatarSeed.value = next.avatarSeed;
    phoneE164.value = "";
  }

  /** Ephemeral server projection: authentication, not local storage, owns it. */
  function projectServerIdentity(identity: UserSession) {
    if (!remoteApiEnabled) return;
    // 🔴 这里存服务端原值,不做品牌归一:displayName 是昵称改写的 CAS 期望值
    //    (setDisplayName 发 expectedNickname,后端按 nickname=#{expected} 匹配),改一个字符
    //    就等于改名永远失败。旧品牌归一放在**渲染**层 —— 见 lib/brand-copy.ts 与调用点。
    displayName.value = identity.nickname;
    avatarSeed.value = `user:${identity.userId}`;
    phoneE164.value = `${identity.countryCode}${identity.phone}`;
    uid.value = String(identity.userId);
  }

  /** Reconcile the mutable profile projection with an authoritative GET. */
  function projectServerNickname(nickname: string) {
    if (!remoteApiEnabled) return;
    const normalized = nickname.trim();
    if (normalized) displayName.value = normalized;
  }

  function projectServerAvatar(avatar: ProfileAvatar) {
    if (!remoteApiEnabled) return;
    invalidatePassiveTabRead("profile-avatar");
    avatarReadEpoch += 1;
    profileInFlight = null;
    avatarHasSnapshot = true;
    avatarUrl.value = avatar.avatarUrl;
    avatarRevision.value = avatar.avatarRevision;
  }

  function ensureRemoteProfile(): Promise<ProfileProjection | null> {
    if (profileDenied.value || Date.now() < profileRetryNotBefore()) return Promise.resolve(null);
    return runForegroundStoreRead("profile-avatar", () => profileInFlight ?? refreshRemoteProfile(), undefined,
      () => avatarHasSnapshot, 60_000);
  }

  async function ensureAvatar(): Promise<boolean> {
    return !remoteApiEnabled || !!await ensureRemoteProfile();
  }

  async function refreshAvatar(): Promise<boolean> {
    return !remoteApiEnabled || !!await refreshRemoteProfile();
  }

  function refreshRemoteProfile(recoverDenied = false): Promise<ProfileProjection | null> {
    if (!protectedReadReady(boundKey) || (profileDenied.value && !recoverDenied)
      || Date.now() < profileRetryNotBefore()) return Promise.resolve(null);
    if (profileInFlight) return profileInFlight;
    invalidateBeforePassiveTabRead("profile-avatar");
    const promise = readRemoteProfile();
    profileInFlight = promise;
    rememberPassiveTabRead("profile-avatar", promise, undefined, undefined, () => avatarHasSnapshot);
    const clear = () => { if (profileInFlight === promise) profileInFlight = null; };
    void promise.then(clear, clear);
    return promise;
  }

  async function readRemoteProfile(): Promise<ProfileProjection | null> {
    if (!remoteApiEnabled || environmentInvalidated) return null;
    const account = remoteAccountEpoch.snapshot();
    const readEpoch = ++avatarReadEpoch;
    try {
      const projection = await profileApi.profile();
      if (!remoteAccountEpoch.isCurrent(account) || readEpoch !== avatarReadEpoch) return null;
      avatarUrl.value = projection.avatarUrl;
      avatarRevision.value = projection.avatarRevision;
      avatarHasSnapshot = true;
      profileSnapshot.value = projection;
      profileDenied.value = false;
      profileRetryable.value = false;
      return projection;
    } catch (cause) {
      if (remoteAccountEpoch.isCurrent(account) && readEpoch === avatarReadEpoch) {
        if (isReadAuthorizationDenial(cause)) profileDenied.value = true;
        profileRetryable.value = !profileDenied.value && isTransientReadFailure(cause);
        if (!profileRetryable.value) clearAvatarProjection();
      }
      throw cause;
    }
  }

  function refreshNicknameCandidates(recoverDenied = false): Promise<boolean> {
    if (!remoteApiEnabled) return Promise.resolve(true);
    if (environmentInvalidated || !protectedReadReady(boundKey) || (candidatesDenied.value && !recoverDenied)
      || Date.now() < candidatesRetryNotBefore()) return Promise.resolve(false);
    if (candidatesInFlight) return candidatesInFlight;
    const request = remoteAccountEpoch.snapshot();
    const current = () => remoteAccountEpoch.isCurrent(request) && candidatesInFlight === promise;
    const promise = profileApi.nicknameCandidates().then(candidates => {
      if (!current()) return false;
      nicknameCandidates.value = candidates;
      candidatesDenied.value = false;
      candidatesRetryable.value = false;
      return true;
    }).catch(cause => {
      if (!current()) return false;
      if (isReadAuthorizationDenial(cause)) candidatesDenied.value = true;
      candidatesRetryable.value = !candidatesDenied.value && isTransientReadFailure(cause);
      if (!candidatesRetryable.value) nicknameCandidates.value = [];
      return false;
    }).finally(() => { if (candidatesInFlight === promise) candidatesInFlight = null; });
    candidatesInFlight = promise;
    return promise;
  }

  async function setDisplayName(v: string): Promise<boolean> {
    if (remoteApiEnabled) {
      if (profileDenied.value || candidatesDenied.value) return false;
      const expected = displayName.value;
      const desired = v.trim();
      if (!expected || !desired || desired === expected) return false;
      const commandKey = acquireProfileCommandKey(boundKey, expected, desired);
      const request = remoteAccountEpoch.snapshot();
      try {
        const updated = await profileApi.updateNickname(expected, desired, commandKey);
        if (!remoteAccountEpoch.isCurrent(request)) return false;
        displayName.value = updated;
        finishProfileCommand(boundKey, expected, desired);
        return true;
      } catch (error) {
        if (!isAmbiguousOutcome(error)) finishProfileCommand(boundKey, expected, desired);
        throw error;
      }
    }
    displayName.value = v;
    persist();
    return true;
  }
  function regenerateAvatar() {
    if (remoteApiEnabled) return false;
    avatarSeed.value = defaultSeed();
    persist();
    return true;
  }

  return {
    displayName, avatarSeed, avatarUrl, avatarRevision, phoneE164, uid, nicknameCandidates,
    profileSnapshot, profileDenied, profileRetryable, profileRetryNotBefore,
    candidatesDenied, candidatesRetryable, candidatesRetryNotBefore,
    setDisplayName, regenerateAvatar, bindAccount, projectServerIdentity, projectServerNickname,
    refreshNicknameCandidates, projectServerAvatar, refreshAvatar, ensureAvatar, ensureRemoteProfile, refreshRemoteProfile,
  };
});
