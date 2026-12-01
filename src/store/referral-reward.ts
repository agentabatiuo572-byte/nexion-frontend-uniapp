import { captureTabSnapshotWrite, saveTabSnapshot, invalidateTabSnapshots } from "@/lib/tab-first-screen-snapshot";
import { runPassiveTabRead, invalidatePassiveTabRead, invalidateBeforePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { ref, watch } from "vue";
import { defineStore } from "pinia";
import { apiRuntimeConfig, referralRewardApi, remoteApiEnabled } from "@/api/runtime";
import type { ReferralRewardSnapshot } from "@/api/referral-reward-api";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";

export const useReferralReward = defineStore("referralReward", () => {
  const snapshot = ref<ReferralRewardSnapshot | null>(null);
  const referralCode = ref("");
  let savedReferralCode = "";
  const codeCacheKey = `nexgrid-referral-code:${apiRuntimeConfig.environment}:${apiRuntimeConfig.baseUrl}-accounts-v1`;
  const loading = ref(false);
  const error = ref<string | null>(null);
  const accountScope = createRemoteAccountEpoch();
  let refreshGeneration = 0;
  const rateLimited = ref(false);
  const codeReadDenied = ref(false);
  const transientFailure = ref(false);
  const retryNotBefore = (limit = 10) => referralRewardApi.retryNotBefore(limit);
  let environmentInvalidated = false;
  let inFlight: { account: RemoteAccountRequest; limit: number; promise: Promise<boolean> } | null = null;

  function ensure(limit = 10): Promise<boolean> {
    if (codeReadDenied.value || !protectedReadReady(accountScope.accountKey()) || Date.now() < retryNotBefore(limit)) return Promise.resolve(false);
    return runPassiveTabRead("referral-reward", () => inFlight && inFlight.limit === limit && accountScope.isCurrent(inFlight.account)
      ? inFlight.promise : refresh(limit), [accountScope.snapshot(), limit]);
  }

  function refresh(limit = 10, allowDenied = false): Promise<boolean> {
    if (codeReadDenied.value && !allowDenied || !protectedReadReady(accountScope.accountKey()) || environmentInvalidated || Date.now() < retryNotBefore(limit)) return Promise.resolve(false);
    if (inFlight && inFlight.limit === limit && accountScope.isCurrent(inFlight.account)) {
      return inFlight.promise;
    }
    invalidateBeforePassiveTabRead("referral-reward");
    const account = accountScope.snapshot();
    const owner = refreshGeneration;
    // The referral snapshot is independent of catalog publishes.
    const promise = Promise.resolve().then(() =>
      owner === refreshGeneration && accountScope.isCurrent(account) && !environmentInvalidated ? read(limit) : false);
    rememberPassiveTabRead("referral-reward", promise, [account, limit]);
    inFlight = { account, limit, promise };
    const clear = () => { if (inFlight?.promise === promise) inFlight = null; };
    void promise.then(clear, clear);
    return promise;
  }

  async function read(limit: number): Promise<boolean> {
    if (!remoteApiEnabled) {
      snapshot.value = null;
      error.value = "REFERRAL_REWARD_SERVER_REQUIRED";
      return false;
    }
    const request: RemoteAccountRequest = accountScope.snapshot();
    const generation = ++refreshGeneration;
    const snapshotWrite = captureTabSnapshotWrite();
    loading.value = true;
    // 🔴 error **不在 await 之前清**。清早了的后果:出错态的「点击重试」是靠 error 渲染的,
    //   用户一点,这一句同步把 error 置空 → 下一次 flush 就把那个按钮从 DOM 上换掉,
    //   请求还在路上,按钮却已经在手指底下消失了(再点一次落空)。
    //   改成「成功才清」:重试期间错误态原样留着,请求回来才翻页;失败由 catch 覆写。
    try {
      const next = await referralRewardApi.snapshot(limit);
      if (generation !== refreshGeneration || !accountScope.isCurrent(request)) return false;
      snapshot.value = next;
      referralCode.value = request.accountKey === "default" ? "" : next.referralCode;
      if (request.accountKey !== "default" && savedReferralCode !== next.referralCode
          && writeAccountRow(codeCacheKey, request.accountKey, { code: next.referralCode })) savedReferralCode = next.referralCode;
      error.value = null; codeReadDenied.value = false; rateLimited.value = false; transientFailure.value = false;
      saveTabSnapshot(snapshotWrite, "referral", { enabled: next.rewardEnabled, amount: next.inviterRewardNex, invited: next.invitedCount }, next.refreshedAt);
      return true;
    } catch (cause) {
      if (generation === refreshGeneration && accountScope.isCurrent(request)) {
        const denied = isReadAuthorizationDenial(cause);
        if (denied) codeReadDenied.value = true;
        rateLimited.value = !codeReadDenied.value && isHttpReadRateLimit(cause);
        transientFailure.value = !codeReadDenied.value && isTransientReadFailure(cause);
        if (!transientFailure.value) { snapshot.value = null; invalidateTabSnapshots(["referral"], snapshotWrite); }
        if (denied || !codeReadDenied.value) error.value = cause instanceof Error ? cause.message : "REFERRAL_REWARD_LOAD_FAILED";
      } else if (generation === refreshGeneration) {
        snapshot.value = null;
        error.value = null;
      }
      return false;
    } finally {
      if (generation === refreshGeneration) loading.value = false;
    }
  }

  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    invalidatePassiveTabRead("referral-reward");
    environmentInvalidated = true; refreshGeneration += 1; inFlight = null; codeReadDenied.value = false;
    snapshot.value = null; error.value = null; loading.value = false; rateLimited.value = false; transientFailure.value = false;
    referralCode.value = "";
    savedReferralCode = "";
  }, { flush: "sync" });

  function invalidateReadOwner(): void {
    invalidatePassiveTabRead("referral-reward");

    transientFailure.value = false;
    refreshGeneration += 1; inFlight = null; snapshot.value = null; loading.value = false;
    if (!codeReadDenied.value && Date.now() >= retryNotBefore()) { error.value = null; rateLimited.value = false; }
  }

  function bindAccount(accountKey: string) {
    accountScope.bind(accountKey);
    const cached = remoteApiEnabled && accountKey !== "default" && !environmentInvalidated
      ? readAccountRow<{ code: string }>(codeCacheKey, accountKey) : null;
    referralCode.value = typeof cached?.code === "string" ? cached.code.trim() : "";
    savedReferralCode = referralCode.value;
    refreshGeneration += 1;
    inFlight = null; codeReadDenied.value = false; rateLimited.value = false; transientFailure.value = false;
    snapshot.value = null;
    loading.value = false;
    error.value = null;
    void refresh();
  }
  const recoverRead = () => refresh(10, true);
  return { snapshot, referralCode, loading, error, codeReadDenied, rateLimited, transientFailure, retryNotBefore, refresh, recoverRead, ensure, invalidateReadOwner, bindAccount };
});
