import { isLiteProduct } from "@/lib/lite-scope";
import { getProduct } from "@/mock/products";
import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { normalizeAccountKey } from "./account-cloud";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { apiClient, apiRuntimeConfig, goalsApi, remoteApiEnabled } from "@/api/runtime";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";

// Ported from Nexion-prototype/lib/store/goals.ts (zustand+persist → Pinia).
// User-defined earning goals (Sprint A-3 / F.3). Mock mode keeps the legacy
// account row for demos; remote and explicit sandbox modes are server-owned.
// 旧设备级单键 "nexgrid-goals-v1" 废弃(存量无账号归属,mock 可重建);目标按账号分行。
const ACCOUNTS_KEY = "nexgrid-goals-accounts-v1"; // { [accountKey]: { goals: Goal[] } }

export interface Goal {
  id: string;
  targetUSDT: number;
  deadlineMs: number; // user-set deadline (timestamp)
  createdAt: number;
  achieved: boolean;
}

export type GoalsLoadStatus = "idle" | "loading" | "ready" | "error";
export type GoalSaveOutcome = "saved" | "stale";
type GoalSaveInput = Pick<Goal, "targetUSDT" | "deadlineMs"> & { idempotencyKey: string };

function hydrate(accountKey: string): Goal[] {
  if (remoteApiEnabled) return [];
  const row = readAccountRow<{ goals?: Goal[] }>(ACCOUNTS_KEY, accountKey);
  if (row && Array.isArray(row.goals)) return row.goals;
  return [];
}

export const useGoals = defineStore("goals", () => {
  // 账号维度:boot 期落 "default",账号确定后由 lib/account-scope 统一重绑。
  let boundKey = "default";
  let scopeEpoch = 0;
  let readEpoch = 0;
  let recommendationEpoch = 0;
  let pendingGoalRead: { scopeEpoch: number; readEpoch: number; promise: Promise<void> } | null = null;
  let pendingGoalSave: { scopeEpoch: number; promise: Promise<GoalSaveOutcome> } | null = null;
  const accountEpoch = ref(0);
  const readBindingEpoch = ref(scopeEpoch);
  const readSuccessRevision = ref(0);
  const readSuccessScope = ref<{accountKey: string; epoch: number} | null>(null);
  const captureReadBinding = () => ({accountKey: boundKey, epoch: scopeEpoch});
  const goals = ref<Goal[]>(remoteApiEnabled ? [] : hydrate(boundKey));
  const lifetimeEarningsUsdt = ref(0);
  const status = ref<GoalsLoadStatus>(remoteApiEnabled ? "idle" : "ready");
  const error = ref("");
  const readDenied = ref<GeoPolicyErrorKind | "unknown" | null>(null);
  const readRetryable = ref(false);
  const readRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/goals") ?? 0;
  const recommendation = ref<Awaited<ReturnType<typeof goalsApi.recommendation>> | null>(null);
  const recommendationStatus = ref<GoalsLoadStatus>(remoteApiEnabled ? "idle" : "ready");
  const recommendationError = ref<string | null>(null);
  const recommendationRetryable = ref(false);
  let recommendationRetryAt = 0;
  const recommendationRetryNotBefore = () => recommendationRetryAt;
  let recommendationQuery: { target: number; deadline: number } | null = null;
  let environmentInvalidated = false;

  function persist() {
    if (remoteApiEnabled) return;
    writeAccountRow<{ goals: Goal[] }>(ACCOUNTS_KEY, boundKey, { goals: goals.value });
  }

  /** 账号切换重绑:装载该账号的目标(P2-8 设备级泄漏修复)。 */
  function bindAccount(rawAccountKey: string) {
    const nextBoundKey = normalizeAccountKey(rawAccountKey);
    const accountChanged = nextBoundKey !== boundKey;
    boundKey = nextBoundKey;
    if (accountChanged) accountEpoch.value += 1;
    if (remoteApiEnabled) {
      scopeEpoch += 1;
      recommendationEpoch += 1;
      goals.value = [];
      lifetimeEarningsUsdt.value = 0;
      recommendation.value = null;
      recommendationError.value = null;
      recommendationStatus.value = "idle";
      recommendationQuery = null;
      recommendationRetryAt = 0;
      recommendationRetryable.value = false;
      readDenied.value = null;
      readRetryable.value = false;
      readSuccessScope.value = null;
      error.value = "";
      status.value = "loading";
      readBindingEpoch.value = scopeEpoch;
      void ensure(scopeEpoch);
    } else {
      goals.value = hydrate(boundKey);
    }
  }
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    environmentInvalidated = true;
    bindAccount("default");
  }, { flush: "sync" });

  function invalidatePendingReads() {
    readEpoch += 1;
    pendingGoalRead = null;
  }

  function refresh(expectedEpoch = scopeEpoch, recoverDenied = false): Promise<void> {
    if (!remoteApiEnabled || environmentInvalidated || !protectedReadReady(boundKey) || (readDenied.value && !recoverDenied)
      || Date.now() < readRetryNotBefore()) return Promise.resolve();
    if (pendingGoalRead?.scopeEpoch === expectedEpoch) return pendingGoalRead.promise;
    const expectedReadEpoch = ++readEpoch;
    status.value = "loading";
    const promise = (async () => {
      try {
        const snapshot = await goalsApi.list();
        if (expectedEpoch !== scopeEpoch || expectedReadEpoch !== readEpoch) return;
        readSuccessRevision.value++;
        readSuccessScope.value = captureReadBinding();
        goals.value = snapshot.goals.map((goal) => ({
          id: String(goal.id), targetUSDT: goal.targetUsdt, deadlineMs: goal.deadlineAt,
          createdAt: goal.createdAt, achieved: goal.achieved,
        }));
        lifetimeEarningsUsdt.value = snapshot.lifetimeEarningsUsdt;
        readDenied.value = null;
        readRetryable.value = false;
        error.value = "";
        status.value = "ready";
      } catch (cause) {
        if (expectedEpoch !== scopeEpoch || expectedReadEpoch !== readEpoch) return;
        if (isReadAuthorizationDenial(cause)) {
          readDenied.value = geoPolicyErrorKind(cause) ?? "unknown";
          readSuccessScope.value = null;
          goals.value = [];
          lifetimeEarningsUsdt.value = 0;
        }
        readRetryable.value = !readDenied.value && isTransientReadFailure(cause);
        error.value = cause instanceof Error ? cause.message : "GOALS_UNAVAILABLE";
        status.value = "error";
      }
    })();
    const pending = { scopeEpoch: expectedEpoch, readEpoch: expectedReadEpoch, promise };
    pendingGoalRead = pending;
    void promise.finally(() => {
      if (pendingGoalRead === pending) pendingGoalRead = null;
    });
    return promise;
  }

  function ensure(expectedEpoch = scopeEpoch): Promise<void> {
    if (!remoteApiEnabled) return Promise.resolve();
    if (pendingGoalRead?.scopeEpoch === expectedEpoch) return pendingGoalRead.promise;
    return refresh(expectedEpoch);
  }

  async function refreshRecommendation(targetUSDT: number, deadlineMs: number) {
    if (!remoteApiEnabled || environmentInvalidated || !protectedReadReady(boundKey)) return;
    const sameQuery = recommendationQuery?.target === targetUSDT && recommendationQuery.deadline === deadlineMs;
    if (!sameQuery) {
      recommendationQuery = { target: targetUSDT, deadline: deadlineMs };
      recommendation.value = null;
      recommendationRetryAt = 0;
      recommendationRetryable.value = false;
    } else if (Date.now() < recommendationRetryAt || recommendationStatus.value === "loading") return;
    const expectedScopeEpoch = scopeEpoch;
    const expectedRecommendationEpoch = ++recommendationEpoch;
    recommendationStatus.value = "loading";
    try {
      const nextRecommendation = await goalsApi.recommendation(targetUSDT, deadlineMs);
      if (expectedScopeEpoch !== scopeEpoch || expectedRecommendationEpoch !== recommendationEpoch) return;
      if (nextRecommendation.purchaseRequired && !isLiteProduct(getProduct(nextRecommendation.productNo ?? "")
        ?? { id: nextRecommendation.productNo ?? "" })) {
        recommendationError.value = "GOAL_NO_ELIGIBLE_PRODUCT";
        recommendationStatus.value = "error";
        return;
      }
      recommendation.value = nextRecommendation;
      recommendationRetryAt = 0;
      recommendationRetryable.value = false;
      recommendationError.value = null;
      recommendationStatus.value = "ready";
    } catch (cause) {
      if (expectedScopeEpoch !== scopeEpoch || expectedRecommendationEpoch !== recommendationEpoch) return;
      recommendationRetryable.value = isTransientReadFailure(cause);
      recommendationRetryAt = readRateLimitDeadline(cause);
      if (!recommendationRetryable.value) recommendation.value = null;
      recommendationError.value = cause instanceof Error ? cause.message : "GOALS_RECOMMENDATION_UNAVAILABLE";
      recommendationStatus.value = "error";
    }
  }
  function retryRecommendation() {
    const query = recommendationQuery;
    if (query) return refreshRecommendation(query.target, query.deadline);
    return Promise.resolve();
  }

  async function setGoal(g: GoalSaveInput): Promise<GoalSaveOutcome> {
    if (remoteApiEnabled) {
      const expectedEpoch = scopeEpoch;
      if (pendingGoalSave?.scopeEpoch === expectedEpoch) return pendingGoalSave.promise;
      if (!protectedReadReady(boundKey) || status.value !== "ready" || readDenied.value) return "stale";
      const promise = (async () => {
        const goal = await goalsApi.create({
          targetUsdt: g.targetUSDT,
          deadlineAt: g.deadlineMs,
          idempotencyKey: g.idempotencyKey,
        });
        if (expectedEpoch !== scopeEpoch || readDenied.value) return "stale";
        invalidatePendingReads();
        goals.value = [...goals.value, {
          id: String(goal.id), targetUSDT: goal.targetUsdt, deadlineMs: goal.deadlineAt,
          createdAt: goal.createdAt, achieved: goal.achieved,
        }];
        lifetimeEarningsUsdt.value = goal.lifetimeEarningsUsdt;
        status.value = "ready";
        error.value = "";
        return "saved";
      })();
      const pending = { scopeEpoch: expectedEpoch, promise };
      pendingGoalSave = pending;
      try {
        return await promise;
      } finally {
        if (pendingGoalSave === pending) pendingGoalSave = null;
      }
    }
    goals.value = [
      ...goals.value,
      { targetUSDT: g.targetUSDT, deadlineMs: g.deadlineMs, id: `goal-${Date.now()}`, createdAt: Date.now(), achieved: false },
    ];
    persist();
    return "saved";
  }

  async function markAchieved(id: string) {
    if (remoteApiEnabled) {
      if (status.value !== "ready" || readDenied.value) return;
      const expectedEpoch = scopeEpoch;
      const goal = await goalsApi.setStatus(Number(id), true);
      if (expectedEpoch !== scopeEpoch || readDenied.value) return;
      invalidatePendingReads();
      goals.value = goals.value.map((item) => item.id === id ? { ...item, achieved: goal.achieved } : item);
      status.value = "ready";
      error.value = "";
      return;
    }
    goals.value = goals.value.map((g) => (g.id === id ? { ...g, achieved: true } : g));
    persist();
  }

  async function remove(id: string) {
    if (remoteApiEnabled) {
      if (status.value !== "ready" || readDenied.value) return;
      const expectedEpoch = scopeEpoch;
      await goalsApi.remove(Number(id));
      if (expectedEpoch !== scopeEpoch || readDenied.value) return;
      invalidatePendingReads();
    }
    goals.value = goals.value.filter((g) => g.id !== id);
    if (remoteApiEnabled) {
      status.value = "ready";
      error.value = "";
    }
    if (!remoteApiEnabled) persist();
  }

  function clear() {
    if (remoteApiEnabled) {
      goals.value = [];
      return;
    }
    goals.value = [];
    persist();
  }

  return {
    goals, lifetimeEarningsUsdt, status, error, recommendation, recommendationStatus, recommendationError, accountEpoch, readBindingEpoch, readSuccessRevision, readSuccessScope, captureReadBinding,
    readDenied, readRetryable, readRetryNotBefore, recommendationRetryable, recommendationRetryNotBefore,
    refresh, ensure, refreshRecommendation, retryRecommendation, setGoal, markAchieved, remove, clear, bindAccount,
  };
});
