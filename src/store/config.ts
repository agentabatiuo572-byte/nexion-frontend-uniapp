import { invalidatePassiveTabRead, invalidateBeforePassiveTabRead, rememberPassiveTabRead, runPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import type { ComputeShareContent, FeatureFlagKey, PlatformConfig } from "./config-types";
import { DEFAULT_PLATFORM_CONFIG } from "@/mock/platform-config";
import { isNetworkFeeConfigUsable } from "@/store/nex-faucet";
import { completePlatformConfigSeed } from "@/lib/platform-config-compat";
import { apiRuntimeConfig, apiRuntimeClientOrigin, platformConfigApi, remoteApiEnabled } from "@/api/runtime";
import { parseInterfaceLanguages, type PlatformPublicStatsAuthority } from "@/api/platform-config-api";
import { ApiError } from "@/api/errors";
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { LOCALES, type UiLocale } from "@/i18n";
import { foregroundReadAllowed } from "@/lib/foreground-read";

const IS_PRODUCTION = import.meta.env.PROD;
const CONFIG_REFRESH_MS = 30 * 60_000;
const CONFIG_INVALIDATION_MS = 90_000;
const CONFIG_RETRY_MS = 60_000;
function restoreInterfaceLanguages(cacheKey: string): UiLocale[] | null {
  try {
    return parseInterfaceLanguages(uni.getStorageSync(cacheKey));
  } catch {
    return null;
  }
}

// Platform config / feature-flag store. Single source for client-side feature
// flags + tunable platform config across all carriers (signed APP / H5 /
// janus-loaded real-disc).
//
// Remote builds read a versioned platform snapshot; demo builds retain their seed.
export const useConfig = defineStore("config", () => {
  const interfaceLanguagesCacheKey = `nexgrid-interface-languages-v1:${JSON.stringify([apiRuntimeClientOrigin.environment, apiRuntimeClientOrigin.baseUrl])}`;
  const mockConfig = completePlatformConfigSeed(DEFAULT_PLATFORM_CONFIG);
  // Remote mode never exposes plausible server-owned seed values while the
  // authority request is pending or failed. The full structural shape keeps
  // rendering deterministic, but every server-owned value starts closed.
  const unavailableServerConfig: PlatformConfig = {
    ...mockConfig,
    inviteCodeRequired: false,
    featureFlags: {
      computeShareEnabled: false,
      homeNewcomerTasksEnabled: false,
      homeWeeklyPromoEnabled: false,
      stakingVisible: false,
    },
    publicStats: {
      // 🔴 三个 -1 是**故意的非法值**,不是随手写的 0(2026-08-12 合并收口;
      // compat 的 RUNTIME_PUBLIC_STATS_DEFAULT 同款,那边有完整说明)。
      // 原因:publicStatsHealth 的合法域里 **0 是合法值**(jitter 判 0-500、
      // 增速判 0-50、虚拟人口判 0-10,000,000)。全 0 会让这三维判成「可用」,
      // 于是服务端数据还没到,首页就把占位当真数据渲染出去(实测「Members 0 · +0%/mo」)。
      // 判据:remote-config-merge-contract 的「load 前六维必须全 false」那格看住。
      fleetDevices: 0,
      onlineRatePct: 0,
      onlineJitter: -1,
      registeredUsersBase: 0,
      registeredUsersMonthlyGrowthPct: -1,
      registeredUsersAnchorAt: 0,
      activeJobsBase: null,
      realUserCount: 0,
      virtualUserCount: -1,
      hashratePercentileTable: [],
    },
    onlineBonus: { h5BaseFactor: 0, continuityFullHours: 0 },
    // These K/D5 policy branches are not part of the current public platform
    // projection.  They must therefore never inherit their mock values in
    // remote mode.  The values below are deliberately inert; real writes use
    // their dedicated server endpoints (auth, payout-address, withdrawals).
    riskCluster: {
      freePhoneSlotsPerCluster: 0,
      duplicateAccountPendingFrom: 0,
      duplicateAccountFreezeFrom: 0,
      pendingReleaseHours: 0,
      appAttestationReleaseHours: 0,
      maxSignupPerIp24h: 0,
      maxAccountsPerDevice: 0,
      maxAccountsPerPaymentInstrument: 0,
      clusterFreezeSuggestThreshold: 0,
      releaseMode: "manual_only",
      freeSlotRequiresBinding: true,
    },
    withdrawRules: {
      minWithdrawableUsdt: 0,
      sameAddressRoute: "reject",
      firstWithdrawalManual: true,
      newAddressHoldHours: 0,
      rebindCooldownDays: 0,
      smallAmountThresholdUsd: 0,
      payoutSlaHours: 0,
      payoutReviewWindowDays: 0,
      networkConfirmFeeUsd: { trc20: 0, bep20: 0, erc20: 0 },
    },
    rewards: {
      enabled: false,
      effectiveAt: null,
      welcomeGift: { lockMode: "risk_bucket", usdtAmount: 0, nexAmount: 0 },
      inviterReward: { nexAmount: 0 },
    },
    riskScore: {
      dimensionWeights: {
        serverDeviceId: 0,
        ipBucket: 0,
        withdrawAddress: 0,
        paymentInstrument: 0,
        sponsor: 0,
        uaFingerprint: 0,
        signupTiming: 0,
      },
      weakSignalClusterThreshold: 0,
    },
    otpGate: {
      resendSeconds: 0,
      captchaAfterSends: 0,
      otpTtlSeconds: 0,
      maxVerifyAttempts: 0,
      captchaTicketTtlSeconds: 0,
      captchaAlwaysScenes: [],
    },
    computeShare: {
      downloadUrl: "",
      content: { zhTitle: "", zhGuide: "", enTitle: "", enGuide: "" },
      gpuTiers: [],
    },
    share: {
      baseUrl: "",
      channels: [],
      appDownload: {
        officialUrl: "",
        iosUrl: "",
        androidUrl: "",
        apkUrl: "",
        version: "",
        releaseNotes: { zh: "", en: "" },
        source: "unavailable",
      },
    },
  };
  const config = ref<PlatformConfig>(remoteApiEnabled ? unavailableServerConfig : mockConfig);
  const inviteCodeRequiredConfigured = ref(false);
  const presenceHeartbeatSeconds = ref<number | null>(null);
  const platformSnapshotRevision = ref(0);
  const publicStatsAuthority = ref<PlatformPublicStatsAuthority | null>(null);
  const transientFailure = ref(false);
  const configStatus = ref<"idle" | "loading" | "ready" | "failed">(remoteApiEnabled ? "idle" : "ready");
  // Language eligibility alone is cached, without restoring platform readiness, version or timers.
  const interfaceLanguages = ref<readonly UiLocale[] | null>(restoreInterfaceLanguages(interfaceLanguagesCacheKey));
  /** Until this source has a confirmed list, only the mandatory English language is offered. */
  const offeredLocales = computed(() => {
    const switchedOn = interfaceLanguages.value;
    return LOCALES.filter((locale) => (switchedOn ?? ["en"]).some((code) => code === locale.code));
  });

  // SPEC-7 FEAT-RISK02 异常3: 配置拉取失败态。true = 结算暂停、钱包显示
  // 「收益结算稍后同步」;禁止回退到前端写死默认值继续结算。
  // PROD: GET /api/config/platform 失败/超时时由请求层置位。
  // 配置重拉的合成延迟(mock)。对齐 refresh.ts 的 REFRESH_LATENCY_MS 量级 ——
  // 必须 > 0 且够长到能画出一帧骨架,否则加载态是死 UI。

  const syncFailed = ref(true);

  /**
   * 🔴 提现费率配置是否合法 —— **在信任边界校验,不在消费点校验**。
   *
   * 为什么放这儿(2026-07-31 第 5 轮复验结论):原先是页面自己拿 withdrawRules 现判,
   * 属于「消费点校验」—— 任何人在页面读到值**之前**动手脚(例如给它套一层
   * 防御性默认值)就能让校验器永远看不到坏值,失败态永不触发、按写死值收费,
   * 而所有文本哨兵全绿。补文本断言补了三次、每次都被「保留被 pin 的串、改掉喂给它的数据」绕过。
   *
   * 挪到这里后,「在页面塞默认值」这个动作本身失去意义:裁决在上游已经做出,
   * 页面只消费结论。这也正是本项目 coding-style 的原话:
   * 「Validate at system boundaries / never trust external data (API responses)」。
   *
   * PROD:同一个判据用在 GET /api/config/platform 的响应上,不合法即置 syncFailed。
   */
  const feeConfigValid = computed(() =>
    !syncFailed.value && isNetworkFeeConfigUsable(config.value.withdrawRules.networkConfirmFeeUsd),
  );

  function isEnabled(flag: FeatureFlagKey): boolean {
    return !syncFailed.value && config.value.featureFlags[flag] === true;
  }

  /**
   * 重拉平台配置(失败态的重试出口)。
   * MOCK:清 syncFailed 即恢复(种子本就在内存)。
   * PROD:GET /api/config/platform → 成功覆盖 config 并清 syncFailed;失败保持置位。
   * 🔴 失败时**不得**把 config 重置成前端种子 —— 那等于回退写死值(FEAT-RISK02 异常3)。
   */
  const loading = ref(false);
  let currentLoad: Promise<void> | null = null;
  let currentLoadStartedAt = 0;
  let snapshotVersion: string | null = null;
  let invalidation = 0;
  let nextCheckAt = 0;
  let retryAt = 0;
  let retryAfterAt = 0;
  const guestSlot = Math.floor(Math.random() * CONFIG_REFRESH_MS);
  let refreshSlot = guestSlot;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const originKey = () => JSON.stringify([apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]);
  const clientOrigin = JSON.stringify([apiRuntimeClientOrigin.environment, apiRuntimeClientOrigin.baseUrl]);
  let environmentInvalidated = false;

  function clearRemotePlatformAuthority() {
    if (!remoteApiEnabled) return;
    publicStatsAuthority.value = null;
    config.value = {
      ...config.value,
      publicStats: { ...unavailableServerConfig.publicStats },
      verifiedStats: null,
      networkPulse: null,
      rewards: {
        enabled: false,
        effectiveAt: null,
        welcomeGift: { ...unavailableServerConfig.rewards.welcomeGift },
        inviterReward: { ...unavailableServerConfig.rewards.inviterReward },
      },
      share: unavailableServerConfig.share,
    };
    syncFailed.value = true;
  }

  function invalidateEnvironment(): void {
    environmentInvalidated = true;
    currentLoad = null;
    invalidation += 1;
    snapshotVersion = null;
    clearTimeout(refreshTimer);
    invalidatePassiveTabRead("config");
    loading.value = false;
    presenceHeartbeatSeconds.value = null;
    clearRemotePlatformAuthority();
    config.value.inviteCodeRequired = false;
    inviteCodeRequiredConfigured.value = false;
    interfaceLanguages.value = null;
    configStatus.value = "failed";
    transientFailure.value = false;
  }
  function currentClient(): boolean {
    if (originKey() !== clientOrigin && !environmentInvalidated) invalidateEnvironment();
    return !environmentInvalidated;
  }
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], invalidateEnvironment, { flush: "sync" });

  function nextSlot(now: number): number {
    return (Math.floor((now - refreshSlot) / CONFIG_REFRESH_MS) + 1) * CONFIG_REFRESH_MS + refreshSlot;
  }

  function scheduleRefresh(): void {
    clearTimeout(refreshTimer);
    if (!remoteApiEnabled || !currentClient() || !foregroundReadAllowed() || currentLoad) return;
    const delay = Math.max(nextCheckAt, retryAt) - Date.now();
    if (delay <= 0) void load();
    else refreshTimer = setTimeout(scheduleRefresh, delay);
  }

  function startRefresh(accountKey: () => string): void {
    watch([foregroundReadAllowed, accountKey], ([, key], previous) => {
      if (key !== previous?.[1]) {
        let hash = 2166136261;
        for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
        refreshSlot = key.startsWith("user:") ? (hash >>> 0) % CONFIG_REFRESH_MS : guestSlot;
        nextCheckAt = Math.min(nextCheckAt, nextSlot(Date.now()));
      }
      scheduleRefresh();
    }, { immediate: true });
  }

  function invalidate(): void {
    invalidation += 1;
    nextCheckAt = Math.min(nextCheckAt, Date.now() + refreshSlot % CONFIG_INVALIDATION_MS);
    scheduleRefresh();
  }

  function load(force = false, recovering = false): Promise<void> {
    if (!currentClient()) return Promise.resolve();
    if (currentLoad) return currentLoad;
    const now = Date.now();
    if (remoteApiEnabled && (!foregroundReadAllowed() || now < retryAfterAt
      || (!force && (now < nextCheckAt || (!recovering && now < retryAt))))) {
      return Promise.resolve();
    }
    invalidateBeforePassiveTabRead("config");
    const previousStatus = configStatus.value;
    loading.value = true;
    configStatus.value = "loading";
    const startedAt = Date.now();
    const startedInvalidation = invalidation;
    let flight!: Promise<void>;
    // Start in a microtask so even a synchronous API mock/adapter throw cannot
    // run finally before currentLoad has received this flight.
    flight = Promise.resolve().then(async () => {
      const current = () => currentClient() && currentLoad === flight && invalidation === startedInvalidation;
      try {
        if (!current() || (remoteApiEnabled && !foregroundReadAllowed())) return;
        const { version, snapshot: remote } = await platformConfigApi.platformConfig(snapshotVersion);
        if (!current()) return;
        if (remote) {
          if (remote.publicStatsAuthority.sourceEnvironment !== "PRODUCTION"
              || remote.publicStatsAuthority.runId !== "") {
            throw new Error("H9_PUBLIC_STATS_ENVIRONMENT_MISMATCH");
          }
          config.value = {
            // The server snapshot is authoritative for every field it provides.
            // Keep only the client-only structural branches that are not part of
            // this bounded context; no fetched field is allowed to fall back to a
            // mock value by precedence.
            ...config.value,
            inviteCodeRequired: remote.inviteCodeRequired,
            // Platform's public endpoint owns only this subset. Keep unrelated
            // client feature declarations structurally present, but never use a
            // mock value for a server-supplied flag.
            featureFlags: { ...config.value.featureFlags, ...remote.featureFlags },
            // 🔴 publicStats 是 H9 的**唯一**来源:种子里没有它(819a6da 把它移出 mock 数据),
            //   compat 只补一个「故意非法」哨兵。这里漏写 = 服务端投影解析完就被丢掉,
            //   publicStatsHealth 六位恒 false,16 个消费点永久走「不可用」占位(z1 独立审计 P0-3)。
            //   本行由 scripts/remote-config-merge-contract.test.mjs 的覆盖等式钉着:
            //   解析器返回的每个属于 PlatformConfig 的字段都必须在这里落地,漏一个即红。
            publicStats: remote.publicStats,
            verifiedStats: remote.verifiedStats,
            networkPulse: remote.networkPulse,
            onlineBonus: remote.onlineBonus,
            rewards: remote.rewards,
            computeShare: remote.computeShare,
            share: remote.share,
          };
          if (!current()) return;
          presenceHeartbeatSeconds.value = remote.presenceHeartbeatSeconds;
          inviteCodeRequiredConfigured.value = remote.inviteCodeRequiredConfigured;
          publicStatsAuthority.value = remote.publicStatsAuthority;
          if (remote.interfaceLanguages) {
            interfaceLanguages.value = remote.interfaceLanguages;
            try {
              uni.setStorageSync(interfaceLanguagesCacheKey, remote.interfaceLanguages);
            } catch {
              // A storage failure must not invalidate the successful in-memory platform read.
            }
          }
          platformSnapshotRevision.value += 1;
        }
        if (!current()) return;
        snapshotVersion = version;
        nextCheckAt = nextSlot(Date.now());
        retryAt = 0;
        retryAfterAt = 0;
        transientFailure.value = false;
        syncFailed.value = false;
        if (!current()) return;
        configStatus.value = "ready";
      } catch (error) {
        if (!current()) return;
        snapshotVersion = null;
        nextCheckAt = 0;
        const failedAt = Date.now();
        const retryAfterMs = error instanceof ApiError ? error.retryAfterMs ?? 0 : 0;
        retryAfterAt = failedAt + retryAfterMs;
        retryAt = failedAt + Math.max(CONFIG_RETRY_MS, retryAfterMs);
        transientFailure.value = isTransientReadFailure(error);
        // A failed refresh leaves the last accepted heartbeat setting in effect.
        clearRemotePlatformAuthority();
        if (!current()) return;
        configStatus.value = "failed";
      } finally {
        if (currentLoad === flight) {
          currentLoad = null;
          loading.value = false;
          if (configStatus.value === "loading") configStatus.value = previousStatus;
          scheduleRefresh();
        }
      }
    });
    currentLoad = flight;
    currentLoadStartedAt = startedAt;
    rememberPassiveTabRead("config", flight, undefined, startedAt, () => configStatus.value === "ready");
    return flight;
  }

  /** Passive visitors join startup work without requesting a queued manual reload. */
  function revalidate(): Promise<void> {
    if (!currentClient()) return Promise.resolve();
    if (currentLoad) return rememberPassiveTabRead("config", currentLoad, undefined, currentLoadStartedAt, () => configStatus.value === "ready");
    return runPassiveTabRead("config", () => load(), undefined, () => configStatus.value === "ready");
  }

  /** Join startup work without turning a page's wait into an extra reload. */
  function ensureLoaded(): Promise<void> {
    if (!currentClient()) return Promise.resolve();
    if (currentLoad) return currentLoad;
    return load();
  }

  // ⚠️ DEV/DEMO-ONLY: 模拟配置拉取失败,演 FEAT-RISK02 异常3。
  function _devSetConfigSyncFailed(value: boolean) {
    if (remoteApiEnabled || IS_PRODUCTION) return;
    syncFailed.value = value;
  }

  // ⚠️ MOCK-ONLY demo helper: lets reviewers flip a flag locally to preview a
  // gated entry without an admin round-trip (front/back are not wired in the
  // prototype, DR-7). PROD: flags come from the server only; client never
  // mutates — remove this when wiring the real endpoint.
  function _devSetFlag(flag: FeatureFlagKey, value: boolean) {
    if (remoteApiEnabled || IS_PRODUCTION) return;
    config.value = {
      ...config.value,
      featureFlags: { ...config.value.featureFlags, [flag]: value },
    };
  }

  function _devSetComputeShareContent(content: Partial<ComputeShareContent>) {
    if (remoteApiEnabled || IS_PRODUCTION) return;
    config.value = {
      ...config.value,
      computeShare: {
        ...config.value.computeShare,
        content: { ...config.value.computeShare.content, ...content },
      },
    };
  }

  return { config, inviteCodeRequiredConfigured, presenceHeartbeatSeconds, platformSnapshotRevision, publicStatsAuthority, configStatus, transientFailure, interfaceLanguages, offeredLocales, syncFailed, loading,
    load, refresh: () => load(true), recover: () => load(false, true), recoveryNotBefore: () => retryAfterAt,
    revalidate, ensureLoaded, startRefresh, invalidate,
    feeConfigValid, isEnabled, _devSetFlag, _devSetComputeShareContent, _devSetConfigSyncFailed };
});

// currentNetworkConfirmFeeUsd(权威网络费跨 store 纯函数)已随 c37e642 的 D5 policy
// 权威化成为零调用死码,z1 判决包删除 —— 费用快照第 5 参权威源现为页面层
// withdrawalPolicy.networkConfirmFeeUsd(服务端 /api/withdrawals/policy),留着死函数
// 会诱使未来哨兵钉上它假绿。
