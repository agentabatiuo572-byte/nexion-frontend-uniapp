import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { apiClient, apiRuntimeConfig, notificationPreferencesApi, remoteApiEnabled } from "@/api/runtime";
import { NOTIFICATION_PREFERENCES_PATH, type EarningPush, type NotificationPreferences } from "@/api/notification-preferences-api";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { accountErrorMessageKey, type AccountErrorMessageKey } from "@/lib/account-error-message";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";

/**
 * User preferences. Ported from Nexion-prototype/lib/store/preferences.ts
 * (zustand persist → Pinia + uni storage). Lightweight toggles persisted
 * across sessions: sound and per-kind notification mute flags.
 *
 * NotifKind mirrors lib/v3/notifications NotifKind (kept local to avoid a
 * store→store import; backend-replaceable shape).
 */

export type NotifKind = "commission" | "team" | "staking" | "market" | "genesis" | "system";

const ALL_NOTIF_KINDS: NotifKind[] = ["commission", "team", "staking", "market", "genesis", "system"];

/**
 * 简报 #214:关键合规通知不可禁用。
 *
 * `system` 这一类的界面标签就是「系统 / 合规 / 监管」,而页脚一直声明「关键合规通知不可禁用」——
 * 但此前它和其它类一样能被关掉,声明与行为直接矛盾:用户以为合规通知仍然送达,实际已被静音。
 * 约束落在数据层(而不是只把开关画灰):即便有人从别处调用 toggle,也关不掉它。
 */
const MANDATORY_NOTIF_KINDS: readonly NotifKind[] = ["system"];
export function isMandatoryNotifKind(k: NotifKind): boolean {
  return MANDATORY_NOTIF_KINDS.includes(k);
}

type NotifPrefs = Record<NotifKind, boolean>;
type RemotePreferenceKey = keyof NotificationPreferences;

const STORAGE_KEY = "nexgrid-preferences-v1";

// Market (行情 + UVT 价格) is off until the user turns it on; every other kind starts on.
function defaultNotifPrefs(): NotifPrefs {
  return ALL_NOTIF_KINDS.reduce((acc, k) => {
    acc[k] = k !== "market";
    return acc;
  }, {} as NotifPrefs);
}

interface PrefsData {
  soundEnabled: boolean;
  notifPrefs: NotifPrefs;
}

function hydrate(): PrefsData {
  try {
    const s = uni.getStorageSync(STORAGE_KEY) as Partial<PrefsData> | "";
    if (s && typeof s === "object") {
      const np = s.notifPrefs && typeof s.notifPrefs === "object" ? s.notifPrefs : {};
      const merged = defaultNotifPrefs();
      for (const k of ALL_NOTIF_KINDS) {
        if (typeof (np as Record<string, unknown>)[k] === "boolean") {
          merged[k] = (np as NotifPrefs)[k];
        }
      }
      return {
        soundEnabled: typeof s.soundEnabled === "boolean" ? s.soundEnabled : true,
        notifPrefs: merged,
      };
    }
  } catch {
    // first run
  }
  return { soundEnabled: true, notifPrefs: defaultNotifPrefs() };
}

export const usePreferences = defineStore("preferences", () => {
  const init = hydrate();
  const soundEnabled = ref<boolean>(init.soundEnabled);
  const notifPrefs = ref<NotifPrefs>(init.notifPrefs);
  const earningPush = ref<EarningPush>();
  const loading = ref(false);
  const remoteReady = ref(!remoteApiEnabled);
  const readError = ref<AccountErrorMessageKey | null>(null);
  const readDenied = ref(false);
  const readDenial = ref<GeoPolicyErrorKind | null>(null);
  const readRetryable = ref(false);
  const readRetryNotBefore = () => apiClient.readCooldownUntil?.(NOTIFICATION_PREFERENCES_PATH) ?? 0;
  const mutationError = ref<AccountErrorMessageKey | null>(null);
  const error = computed(() => mutationError.value ?? readError.value);
  const readFailedWithoutData = computed(() => !!readError.value && !remoteReady.value);
  const canWrite = computed(() => !remoteApiEnabled || (remoteReady.value && !readDenied.value && !loading.value));
  const remoteAccountEpoch = createRemoteAccountEpoch("default");
  let generation = 0;
  let canonicalNotifPrefs: NotificationPreferences = init.notifPrefs;
  let mutationTail: Promise<void> = Promise.resolve();
  let nextMutationId = 0;
  const pendingNotifMutations = new Map<RemotePreferenceKey, { id: number; patch: Partial<NotificationPreferences> }>();
  const failedNotifMutations = new Map<RemotePreferenceKey, AccountErrorMessageKey>();
  let nextReadRequestId = 0;
  let activeReadRequestId = 0;
  let readInFlight: Promise<boolean> | null = null;

  function isCurrent(request: RemoteAccountRequest, expectedGeneration: number): boolean {
    return generation === expectedGeneration && remoteAccountEpoch.isCurrent(request);
  }

  function isCurrentRead(request: RemoteAccountRequest, expectedGeneration: number, readRequestId: number): boolean {
    return isCurrent(request, expectedGeneration) && activeReadRequestId === readRequestId;
  }

  function persist() {
    try {
      uni.setStorageSync(STORAGE_KEY, {
        soundEnabled: soundEnabled.value,
        ...(remoteApiEnabled ? {} : { notifPrefs: notifPrefs.value }),
      });
    } catch {
      // storage unavailable
    }
  }

  function applyVisibleNotifPrefs() {
    const visible = { ...canonicalNotifPrefs };
    if (!readDenied.value) {
      for (const pending of pendingNotifMutations.values()) Object.assign(visible, pending.patch);
    }
    // Remote mandatory delivery is enforced by the server. Retain its confirmed
    // value on failure rather than disguising legacy false data as a successful write.
    if (!remoteApiEnabled) {
      for (const kind of MANDATORY_NOTIF_KINDS) visible[kind] = true;
    }
    const { earningPush: visibleEarningPush, ...visibleNotifPrefs } = visible;
    notifPrefs.value = visibleNotifPrefs;
    earningPush.value = visibleEarningPush;
  }

  function syncMutationError() {
    let latest: AccountErrorMessageKey | null = null;
    for (const message of failedNotifMutations.values()) latest = message;
    mutationError.value = latest;
  }

  function toggleSound() {
    soundEnabled.value = !soundEnabled.value;
    persist();
  }

  async function toggleNotifKind(k: NotifKind): Promise<"saved" | "failed" | "superseded"> {
    // 简报 #214:强制类只能保持开启 —— 页脚声明「关键合规通知不可禁用」,这里让它成为事实。
    if (isMandatoryNotifKind(k) && notifPrefs.value[k]) return "superseded";
    if (!remoteApiEnabled) {
      notifPrefs.value = { ...notifPrefs.value, [k]: !notifPrefs.value[k] };
      persist();
      return "saved";
    }
    return saveRemoteNotifPreference(k, !notifPrefs.value[k]);
  }

  async function setEarningPush(value: EarningPush): Promise<"saved" | "failed" | "superseded"> {
    if (!remoteApiEnabled || earningPush.value === undefined || earningPush.value === value) return "superseded";
    return saveRemoteNotifPreference("earningPush", value);
  }

  function saveRemoteNotifPreference<K extends RemotePreferenceKey>(k: K, value: NonNullable<NotificationPreferences[K]>) {
    if (!canWrite.value || !protectedReadReady(remoteAccountEpoch.accountKey())) return Promise.resolve("superseded" as const);
    const request = remoteAccountEpoch.snapshot();
    const mutationId = ++nextMutationId;
    const patch = { [k]: value };
    generation += 1;
    pendingNotifMutations.set(k, { id: mutationId, patch });
    failedNotifMutations.delete(k);
    applyVisibleNotifPrefs();
    syncMutationError();
    // A mutation supersedes any in-flight read for this account. Do not leave
    // the settings screen in a perpetual read-loading state when that old
    // response is intentionally discarded by the generation guard.
    loading.value = false;
    readInFlight = null;

    const run = async (): Promise<"saved" | "failed" | "superseded"> => {
      if (!remoteAccountEpoch.isCurrent(request)) return "superseded";
      if (readDenied.value) {
        if (pendingNotifMutations.get(k)?.id === mutationId) pendingNotifMutations.delete(k);
        return "superseded";
      }
      try {
        const canonical = await notificationPreferencesApi.patch(patch);
        if (!remoteAccountEpoch.isCurrent(request)) return "superseded";
        if (pendingNotifMutations.get(k)?.id === mutationId) pendingNotifMutations.delete(k);
        failedNotifMutations.delete(k);
        if (!readDenied.value) {
          generation += 1;
          canonicalNotifPrefs = canonical;
          remoteReady.value = true;
        }
        applyVisibleNotifPrefs();
        syncMutationError();
        return "saved";
      } catch (cause) {
        if (!remoteAccountEpoch.isCurrent(request)) return "superseded";
        if (!readDenied.value) generation += 1;
        if (pendingNotifMutations.get(k)?.id !== mutationId) return "superseded";
        pendingNotifMutations.delete(k);
        failedNotifMutations.set(k, accountErrorMessageKey(cause instanceof Error ? cause : "NOTIFICATION_PREFERENCES_UPDATE_FAILED"));
        applyVisibleNotifPrefs();
        syncMutationError();
        return "failed";
      }
    };
    const operation = mutationTail.then(run, run);
    mutationTail = operation.then(() => undefined, () => undefined);
    return operation;
  }

  function refreshRemote(recoverDenied = false): Promise<boolean> {
    const request = remoteAccountEpoch.snapshot();
    if (!remoteApiEnabled || !protectedReadReady(request.accountKey) || (readDenied.value && !recoverDenied)
      || Date.now() < readRetryNotBefore()) return Promise.resolve(false);
    if (readInFlight) return readInFlight;
    const expectedGeneration = generation;
    const environment = apiRuntimeConfig.environment;
    const baseUrl = apiRuntimeConfig.baseUrl;
    const readRequestId = ++nextReadRequestId;
    activeReadRequestId = readRequestId;
    loading.value = true;
    const current = () => isCurrentRead(request, expectedGeneration, readRequestId)
      && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
    const promise = notificationPreferencesApi.get().then(canonical => {
      if (!current()) return false;
      canonicalNotifPrefs = canonical;
      remoteReady.value = true;
      readError.value = null;
      readDenied.value = false;
      readDenial.value = null;
      readRetryable.value = false;
      applyVisibleNotifPrefs();
      return true;
    }).catch(cause => {
      if (!current()) return false;
      if (isReadAuthorizationDenial(cause)) {
        readDenied.value = true;
        readDenial.value = geoPolicyErrorKind(cause);
        remoteReady.value = false;
        canonicalNotifPrefs = defaultNotifPrefs();
        applyVisibleNotifPrefs();
      }
      if (!readDenied.value || isReadAuthorizationDenial(cause)) readError.value = accountErrorMessageKey(cause);
      readRetryable.value = !readDenied.value && isTransientReadFailure(cause);
      return false;
    }).finally(() => {
      if (readInFlight !== promise) return;
      readInFlight = null;
      loading.value = false;
    });
    readInFlight = promise;
    return promise;
  }

  function bindAccount(accountKey: string) {
    generation += 1;
    remoteAccountEpoch.bind(accountKey);
    if (remoteApiEnabled) {
      remoteReady.value = false;
      canonicalNotifPrefs = defaultNotifPrefs();
      pendingNotifMutations.clear();
      failedNotifMutations.clear();
      mutationTail = Promise.resolve();
      applyVisibleNotifPrefs();
      loading.value = false;
      readInFlight = null;
      readError.value = null;
      readDenied.value = false;
      readDenial.value = null;
      readRetryable.value = false;
      mutationError.value = null;
      return;
    }
    const local = hydrate();
    soundEnabled.value = local.soundEnabled;
    canonicalNotifPrefs = local.notifPrefs;
    notifPrefs.value = local.notifPrefs;
  }

  return { soundEnabled, notifPrefs, earningPush, loading, remoteReady, canWrite, error, readError, mutationError, readFailedWithoutData, readDenied, readDenial, readRetryable, readRetryNotBefore, toggleSound, toggleNotifKind, setEarningPush, bindAccount, refreshRemote };
});
