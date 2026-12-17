import { runPassiveTabRead, invalidateBeforePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";
import { pointsApi, remoteApiEnabled } from "@/api/runtime";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import type { CanonicalTopStreaker, CanonicalDailyMilestone, CanonicalDailyPowerUp, DailyMilestoneClaimResult, DailySnapshot } from "@/api/points-api";
import { createAccountRowCommit } from "./account-scoped-storage";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { captureRuntimeRevision, isCurrentRuntimeRevision } from "@/api/order-api";
import { commandSettlesFrom, type CommandOutcome } from "@/api/errors";
import { coverageRefusal, type CoverageRefusal } from "@/lib/coverage-refusal";

/**
 * NEX 水龙头 + 提现闸 — 由旧 points.ts 演化(积分系统下线,NEX 接管)。
 *
 * 两件事:
 *  1) 提现费抵扣:NEX 可抵扣提现手续费(取代旧积分门槛)。纯函数 `computeWithdrawFee`;
 *     无 NEX 不拦截;NEX 抵扣为用户自选开关(FEAT-WD02)。实际扣减由 wallet-withdraw
 *     调 app.debitNex 完成(store 不 import app — 架构铁律)。
 *  2) 签到回访水龙头:每日签到 + 连胜 + 里程碑机制保留,奖励币种从积分换成少量 NEX。
 *     本 store 只管「签到状态机」(连胜/里程碑/saver)+ 一份展示用 history;真正把 NEX 计入钱包,
 *     由 daily 页 compose `app.creditNex(gained)` 完成,这里不持有余额(余额单源 = app.user.nexBalance)。
 *
 * 旧 key(points-v1 时代)已废弃,不做迁移——存量无账号归属,mock 可重建;hydrate() 只读
 * ACCOUNTS_KEY(与下方注释同口径;旧「一次性搬数据」逻辑已移除,勿按本段臆想它存在)。
 *
 * ⚠️ MOCK-ONLY: lucky multiplier + day-boundary check are client-side.
 * PRODUCTION: POST /api/nex/sign-in → server returns {gained, streak, multiplier} and credits NEX server-side;
 * server enforces day boundary in platform TZ, prevents tampered clocks.
 */

const ONE_DAY = 86400 * 1000;

/** A check-in command, with what its effect in a later snapshot is compared with. */
export type DailyCommand =
  | { kind: "checkIn"; date: string; until: number }
  | { kind: "milestone"; day: number }
  | { kind: "earning"; id: string }
  | { kind: "saver"; date: string; savers: number }
  | { kind: "powerUp"; id: number };

/** The one result of a command, told by the page in front. `checkIn` and `reward` are what the server's receipt says was
 *  paid; a result shown by a later read has neither (the snapshot carries the current setting). */
export interface SettledCommand {
  command: DailyCommand;
  done: boolean;
  reason?: CoverageRefusal;
  checkIn?: { gained: number; streak: number; multiplier: number; streakBefore: number };
  reward?: DailyMilestoneClaimResult;
}

function commandKey(command: DailyCommand): string {
  switch (command.kind) {
    case "milestone": return `milestone:${command.day}`;
    case "earning": case "powerUp": return `${command.kind}:${command.id}`;
    default: return command.kind;
  }
}

export interface FaucetEvent {
  ts: number;
  delta: number; // NEX gained on this event
  reason: string;
}

interface FaucetData {
  history: FaucetEvent[];
  lastSignedInAt: number;
  signInStreak: number;
  longestStreak: number;
  streakSavers: number;
  claimedMilestones: number[];
}

// 旧设备级单键 "nexgrid-nex-faucet-v1" + 旧积分键 "nexgrid-points-v1" 均废弃(存量无账号归属,
// 不臆断迁移,mock 可重建);签到状态机按账号分行。
const ACCOUNTS_KEY = "nexgrid-nex-faucet-accounts-v1"; // { [accountKey]: FaucetData }

// 签到奖励档(小额 NEX,水龙头定位):基础 +2 NEX / 7 连胜额外 +5 NEX。
const SIGNIN_BASE_NEX = 2;
const SIGNIN_STREAK7_BONUS_NEX = 5;

function defaults(): FaucetData {
  return {
    history: [
      { ts: Date.now() - 1 * ONE_DAY, delta: SIGNIN_BASE_NEX, reason: "Daily check-in" },
      { ts: Date.now() - 2 * ONE_DAY, delta: SIGNIN_BASE_NEX, reason: "Daily check-in" },
      { ts: Date.now() - 4 * ONE_DAY, delta: SIGNIN_BASE_NEX, reason: "Daily check-in" },
    ],
    lastSignedInAt: 0,
    signInStreak: 0,
    longestStreak: 0,
    streakSavers: 1,
    claimedMilestones: [],
  };
}

/** 磁盘行 → 签到状态机。格式不认识 → null(调用方退回 defaults / 内存态)。
 *  旧设备级 points 迁移已废除:设备级存量无账号归属,迁给任一账号=臆断多发,mock 可重建。 */
function parseRow(raw: unknown): FaucetData | null {
  const row = raw as Partial<FaucetData> | null;
  if (
    !row ||
    !Array.isArray(row.claimedMilestones) || !Array.isArray(row.history) ||
    typeof row.lastSignedInAt !== "number"
  ) {
    return null;
  }
  const d = defaults();
  const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
  return {
    history: row.history,
    lastSignedInAt: row.lastSignedInAt,
    signInStreak: num(row.signInStreak, d.signInStreak),
    longestStreak: num(row.longestStreak, d.longestStreak),
    streakSavers: num(row.streakSavers, d.streakSavers),
    claimedMilestones: row.claimedMilestones,
  };
}

export const useNexFaucet = defineStore("nexFaucet", () => {
  // 账号维度。boot 期落 "default";账号确定后由 lib/account-scope 统一重绑(P-031 store 不互 import)。
  const history = ref<FaucetEvent[]>([]);
  const lastSignedInAt = ref(0);
  const signInStreak = ref(0);
  const longestStreak = ref(0);
  const streakSavers = ref(0);
  const claimedMilestones = ref<number[]>([]);
  const claimedEarnings = ref<string[]>([]);
  const remoteMilestoneIds = ref<Record<number, number>>({});
  const remoteMilestones = ref<CanonicalDailyMilestone[]>([]);
  const remotePowerUps = ref<CanonicalDailyPowerUp[]>([]);
  const remoteRules = ref<Array<{ key: string; value: string }>>([]);
  const topStreakers = ref<CanonicalTopStreaker[]>([]);
  const remoteServerDate = ref("");
  const remoteCheckedInToday = ref(false);
  const remoteNextResetAt = ref(0);
  const remoteAccountEpoch = createRemoteAccountEpoch();
  const remoteReadState = ref<"idle" | "loading" | "ready" | "error">(remoteApiEnabled ? "idle" : "ready");
  // Stays set through the next read, until one succeeds.
  const remoteReadFailed = ref(false);
  watch(remoteReadState, (state) => { if (state !== "loading") remoteReadFailed.value = state === "error"; }, { flush: "sync" });
  const remoteHasSnapshot = ref(false);
  const remoteReadRetryable = ref(false);
  const remoteReadDenial = shallowRef<unknown>();
  const remoteSnapshot = shallowRef<DailySnapshot | null>(null);
  // Shared by every page that offers a command: the ones on their way to the server ("checkIn", "saver", "milestone:7"),
  // and the ones sent whose result only a read can show.
  const sending = shallowRef<ReadonlySet<string>>(new Set());
  const unresolvedCommands = shallowRef<{ command: DailyCommand; settlesFrom: number }[]>([]);
  const unresolved = computed<ReadonlySet<string>>(() => new Set(unresolvedCommands.value.map(({ command }) => commandKey(command))));
  const underWay = computed<ReadonlySet<string>>(() => new Set([...sending.value, ...unresolved.value]));
  // Every result waits here until a page in front tells it. Only a badge activation the user watches to its end is told on
  // the spot, by the badge lighting up.
  const settledCommands = shallowRef<SettledCommand[]>([]);
  let remoteRefreshGeneration = 0;

  let retryAt = 0;
  const retryNotBefore = () => retryAt;

  function clearRemoteFacts() {
    remoteHasSnapshot.value = false;
    remoteReadRetryable.value = false;
    remoteReadDenial.value = undefined;

    retryAt = 0;
    remoteReadState.value = "idle";
    history.value = [];
    lastSignedInAt.value = 0;
    signInStreak.value = 0;
    longestStreak.value = 0;
    streakSavers.value = 0;
    claimedMilestones.value = [];
    claimedEarnings.value = [];
    remoteSnapshot.value = null;
    remoteMilestoneIds.value = {};
    remoteMilestones.value = [];
    remotePowerUps.value = [];
    remoteRules.value = [];
    topStreakers.value = [];
    remoteServerDate.value = "";
    remoteCheckedInToday.value = false;
    remoteNextResetAt.value = 0;
  }

  let readInFlight: { key: string; promise: Promise<boolean> } | null = null;
  function readScopeKey(request: RemoteAccountRequest) {
    const runtime = captureRuntimeRevision();
    return JSON.stringify([request.accountKey, request.epoch, runtime.runId, runtime.epoch]);
  }
  function recoverRuntimeRead(request: RemoteAccountRequest, generation: number): Promise<boolean> {
    if (!remoteAccountEpoch.isCurrent(request)) return Promise.resolve(false);
    if (generation !== remoteRefreshGeneration) {
      return readInFlight?.key === readScopeKey(request) ? readInFlight.promise : Promise.resolve(false);
    }
    if (remoteReadDenial.value) return Promise.resolve(false);
    if (Date.now() < retryAt) { remoteReadState.value = "error"; return Promise.resolve(false); }
    // Only an external runtime change reaches here; join/start its current read once.
    return ensureRemote();
  }
  function ensureRemote(maxAgeMs = 0, allowDenied = false): Promise<boolean> {
    const request = remoteAccountEpoch.snapshot();
    if (!protectedReadReady(request.accountKey)) {
      clearRemoteFacts();
      return Promise.resolve(false);
    }
    if (remoteReadDenial.value && !allowDenied) return Promise.resolve(false);
    if (Date.now() < retryAt) return Promise.resolve(false);
    const read = () => {
      const key = readScopeKey(request);
      return readInFlight?.key === key ? readInFlight.promise : refreshRemote(request, allowDenied);
    };
    return maxAgeMs > 0 ? runPassiveTabRead("points", read, [request, captureRuntimeRevision()]) : read();
  }

  function refreshRemote(request: RemoteAccountRequest = remoteAccountEpoch.snapshot(), allowDenied = false): Promise<boolean> {
    if (!protectedReadReady(request.accountKey) || !remoteAccountEpoch.isCurrent(request)) return Promise.resolve(false);
    if (remoteReadDenial.value && !allowDenied) return Promise.resolve(false);
    invalidateBeforePassiveTabRead("points");
    if (Date.now() < retryAt) return Promise.resolve(false);
    const key = readScopeKey(request);
    const promise = readRemote(request);
    rememberPassiveTabRead("points", promise, [request, captureRuntimeRevision()]);
    readInFlight = { key, promise };
    const clear = () => { if (readInFlight?.promise === promise) readInFlight = null; };
    void promise.then(clear, clear);
    return promise;
  }
  /** A read replaced by a newer one of the same account has not failed: its caller gets the newer one's answer. */
  function newerRead(request: RemoteAccountRequest): Promise<boolean> {
    return readInFlight?.key === readScopeKey(request) ? readInFlight.promise : Promise.resolve(remoteReadState.value === "ready");
  }
  function recoverDeniedRead(): Promise<boolean> {
    return refreshRemote(remoteAccountEpoch.snapshot(), true);
  }
  async function readRemote(request: RemoteAccountRequest): Promise<boolean> {
    if (!remoteApiEnabled) return true;
    const refreshGeneration = ++remoteRefreshGeneration;
    const runtime = captureRuntimeRevision();
    const startedAt = Date.now();
    if (!remoteReadDenial.value) remoteReadState.value = "loading";
    try {
      const snapshot = await pointsApi.state();
      if (!isCurrentRuntimeRevision(runtime)) return recoverRuntimeRead(request, refreshGeneration);
      if (!remoteAccountEpoch.isCurrent(request)) return false;
      if (refreshGeneration !== remoteRefreshGeneration) return newerRead(request);
      remoteServerDate.value = snapshot.serverDate;
      remoteCheckedInToday.value = snapshot.streak.checkedInToday;
      remoteNextResetAt.value = Date.parse(snapshot.nextResetAtUtc);
      topStreakers.value = snapshot.topStreakers;
      remoteMilestones.value = snapshot.dailyMilestones;
      remotePowerUps.value = snapshot.powerUps;
      remoteRules.value = snapshot.rules;
      const last = snapshot.streak.lastCheckInDate ? Date.parse(`${snapshot.streak.lastCheckInDate}T00:00:00Z`) : 0;
      lastSignedInAt.value = Number.isFinite(last) ? last : 0;
      signInStreak.value = snapshot.streak.currentStreak;
      longestStreak.value = snapshot.streak.longestStreak;
      streakSavers.value = snapshot.streak.streakSavers;
      claimedMilestones.value = snapshot.dailyMilestones
        .filter((milestone) => milestone.status === "CLAIMED")
        .map((milestone) => milestone.milestoneDay);
      claimedEarnings.value = snapshot.earningMilestones
        .filter((milestone) => milestone.status === "FIRED")
        .map((milestone) => milestone.milestoneId);
      remoteMilestoneIds.value = Object.fromEntries(snapshot.dailyMilestones
        .map((milestone) => [milestone.milestoneDay, milestone.milestoneId]));
      remoteSnapshot.value = snapshot;
      remoteReadState.value = "ready";
      remoteHasSnapshot.value = true;
      remoteReadRetryable.value = false;
      remoteReadDenial.value = undefined;

      retryAt = 0;
      if (unresolvedCommands.value.length) settleCommands(startedAt);
      return true;
    } catch (cause) {
      if (!isCurrentRuntimeRevision(runtime)) return recoverRuntimeRead(request, refreshGeneration);
      if (!remoteAccountEpoch.isCurrent(request)) return false;
      if (refreshGeneration !== remoteRefreshGeneration) return newerRead(request);
      if (isReadAuthorizationDenial(cause)) {
        clearRemoteFacts();
        remoteReadDenial.value = cause;
        remoteReadState.value = "error";
        return false;
      }
      if (isHttpReadRateLimit(cause)) retryAt = Date.now() + (cause.retryAfterMs ?? 30_000);
      remoteReadRetryable.value = !remoteReadDenial.value && isTransientReadFailure(cause);
      remoteReadState.value = "error";
      return false;
    }
  }

  /** Whether the latest snapshot shows the command's effect. */
  function commandShown(command: DailyCommand): boolean {
    switch (command.kind) {
      case "checkIn": return remoteCheckedInToday.value && remoteServerDate.value === command.date;
      case "milestone": return claimedMilestones.value.includes(command.day);
      case "earning": return claimedEarnings.value.includes(command.id);
      // A check-in moves the last date too, so only the day before and a used-up saver prove the restore.
      case "saver": return lastSignedInAt.value === Date.parse(`${command.date}T00:00:00Z`) - ONE_DAY || streakSavers.value < command.savers;
      case "powerUp": return remotePowerUps.value.some((item) => item.powerUpId === command.id && item.status === "ACTIVATED");
    }
  }

  /** Yesterday's check-in: the week row shows it, and a word about "today" would be wrong. */
  function outdated(command: DailyCommand): boolean {
    return command.kind === "checkIn"
      && (Date.now() >= command.until || remoteServerDate.value !== "" && command.date !== remoteServerDate.value);
  }

  function settleCommands(readStartedAt: number) {
    const open: typeof unresolvedCommands.value = [];
    const settled = [...settledCommands.value];
    for (const pending of unresolvedCommands.value) {
      const { command, settlesFrom } = pending;
      if (outdated(command)) continue;
      const done = commandShown(command);
      if (done || readStartedAt >= settlesFrom) settled.push({ command, done });
      else open.push(pending);
    }
    unresolvedCommands.value = open;
    settledCommands.value = settled;
  }

  /** The results a page in front can tell now, handed out once. */
  function takeSettled(match: (command: DailyCommand) => boolean): SettledCommand[] {
    const told: SettledCommand[] = [], kept: SettledCommand[] = [];
    for (const item of settledCommands.value) if (!outdated(item.command)) (match(item.command) ? told : kept).push(item);
    if (kept.length < settledCommands.value.length) settledCommands.value = kept;
    return told;
  }

  /** After a failed command: read at once; what that cannot settle stays unresolved and the page's read recovery goes on. */
  async function readBackCommand(command: DailyCommand, cause: unknown, request = remoteAccountEpoch.snapshot()): Promise<CommandOutcome> {
    const settlesFrom = commandSettlesFrom(cause);
    if (settlesFrom === null) return "refused";
    const read = await refreshRemote(request);
    if (outdated(command)) return "unknown";
    if (read && commandShown(command)) return "done";
    if (read && settlesFrom === 0) return "refused";
    if (remoteAccountEpoch.isCurrent(request)) unresolvedCommands.value = [...unresolvedCommands.value, { command, settlesFrom }];
    return "unknown";
  }

  function settle(request: RemoteAccountRequest, result: SettledCommand) {
    if (remoteAccountEpoch.isCurrent(request)) settledCommands.value = [...settledCommands.value, result];
  }
  /** The badge shelf sends its own command: a refusal, or a result that came after the page was left, is told from here. */
  function settlePowerUp(id: number, done: boolean) {
    settle(remoteAccountEpoch.snapshot(), { command: { kind: "powerUp", id }, done });
  }
  async function settleFailed(request: RemoteAccountRequest, command: DailyCommand, cause: unknown) {
    const outcome = await readBackCommand(command, cause, request);
    if (outcome !== "unknown") settle(request, { command, done: outcome === "done", reason: coverageRefusal(cause) });
  }

  /** A command already under way is not sent again, from whichever page. */
  async function send(key: string, run: (request: RemoteAccountRequest) => Promise<void>): Promise<void> {
    if (!remoteApiEnabled || underWay.value.has(key)) return;
    const request = remoteAccountEpoch.snapshot();
    sending.value = new Set(sending.value).add(key);
    try {
      await run(request);
    } finally {
      if (remoteAccountEpoch.isCurrent(request)) sending.value = new Set([...sending.value].filter((item) => item !== key));
    }
  }

  // 写命令的 canonical 响应已经证明成功：结果立即给出，随后的读只补全快照，读失败不能把成功降级成失败。
  const checkInRemote = () => send("checkIn", async (request) => {
    // 签到的幂等日必须来自 Java 的权威业务日；浏览器 UTC 日在 H5 业务时区边界会产生错键。
    const read = await refreshRemote(request);
    const command = { kind: "checkIn", date: remoteServerDate.value, until: remoteNextResetAt.value || Infinity } as const;
    if (!read || !/^\d{4}-\d{2}-\d{2}$/.test(command.date)) { settle(request, { command, done: false }); return; }
    const streakBefore = signInStreak.value;
    try {
      const result = await pointsApi.checkIn(`h5-check-in:${command.date}`);
      if (!remoteAccountEpoch.isCurrent(request)) return;
      const checkedAt = Date.parse(`${result.checkInDate}T00:00:00Z`);
      remoteCheckedInToday.value = true;
      remoteServerDate.value = result.checkInDate;
      if (Number.isFinite(checkedAt)) lastSignedInAt.value = checkedAt;
      signInStreak.value = result.streakDays;
      longestStreak.value = Math.max(longestStreak.value, result.streakDays);
      settle(request, { command: { ...command, date: result.checkInDate }, done: true,
        checkIn: { gained: result.rewardNex, streak: result.streakDays, multiplier: result.multiplier, streakBefore } });
      void refreshRemote(request);
    } catch (cause) {
      await settleFailed(request, command, cause);
    }
  });

  const claimMilestoneRemote = (day: number) => send(`milestone:${day}`, async (request) => {
    const command = { kind: "milestone", day } as const;
    const milestoneId = remoteMilestoneIds.value[day];
    if (!milestoneId || Date.now() < retryAt) { settle(request, { command, done: false }); return; }
    try {
      const reward = await pointsApi.claimMilestone(milestoneId, `h5-milestone:${milestoneId}`);
      if (!remoteAccountEpoch.isCurrent(request)) return;
      claimedMilestones.value = Array.from(new Set([...claimedMilestones.value, day]));
      remoteMilestones.value = remoteMilestones.value.map((milestone) => (
        milestone.milestoneId === reward.milestoneId
          ? { ...milestone, status: "CLAIMED" as const }
          : milestone
      ));
      settle(request, { command, done: true, reward });
      void refreshRemote(request);
    } catch (cause) {
      await settleFailed(request, command, cause);
    }
  });

  const claimEarningRemote = (id: string) => send(`earning:${id}`, async (request) => {
    const command = { kind: "earning", id } as const;
    try {
      await pointsApi.evaluateEarningMilestones(`h5-achievement-earning:${id}`, id);
      if (!remoteAccountEpoch.isCurrent(request)) return;
      claimedEarnings.value = [...claimedEarnings.value, id];
      settle(request, { command, done: true });
      void refreshRemote(request);
    } catch (cause) {
      await settleFailed(request, command, cause);
    }
  });

  const useSaverRemote = () => send("saver", async (request) => {
    const read = await refreshRemote(request);
    const command = { kind: "saver", date: remoteServerDate.value, savers: streakSavers.value } as const;
    if (!read || !/^\d{4}-\d{2}-\d{2}$/.test(command.date)) { settle(request, { command, done: false }); return; }
    try {
      const result = await pointsApi.useSaver(`h5-streak-saver:${command.date}`);
      if (!remoteAccountEpoch.isCurrent(request)) return;
      signInStreak.value = result.restoredStreak;
      longestStreak.value = Math.max(longestStreak.value, result.restoredStreak);
      streakSavers.value = result.streakSavers;
      const restoredAt = Date.parse(`${result.effectiveLastCheckInDate}T00:00:00Z`);
      if (Number.isFinite(restoredAt)) lastSignedInAt.value = restoredAt;
      settle(request, { command, done: true });
      void refreshRemote(request);
    } catch (cause) {
      await settleFailed(request, command, cause);
    }
  });

  // 落盘唯一出口:乐观并发提交器。签到 / 里程碑 / saver 都是**每日或一次性配额**,
  // 覆盖式写会让两个标签页各领一次(daily 页领完直接 app.creditNex → 白发币)。
  const rows = createAccountRowCommit<FaucetData>({
    tableKey: ACCOUNTS_KEY,
    parse: parseRow,
    snapshot: () => ({
      history: history.value,
      lastSignedInAt: lastSignedInAt.value,
      signInStreak: signInStreak.value,
      longestStreak: longestStreak.value,
      streakSavers: streakSavers.value,
      claimedMilestones: claimedMilestones.value,
    }),
    sync: (row) => {
      history.value = row.history;
      lastSignedInAt.value = row.lastSignedInAt;
      signInStreak.value = row.signInStreak;
      longestStreak.value = row.longestStreak;
      streakSavers.value = row.streakSavers;
      claimedMilestones.value = row.claimedMilestones;
    },
  });

  /** 账号切换重绑:装载该账号的签到状态机(防跨账号继承连胜/里程碑/saver)。 */
  function bindAccount(rawAccountKey: string) {
    if (remoteApiEnabled) {
      remoteAccountEpoch.bind(rawAccountKey);
      remoteRefreshGeneration += 1;
      clearRemoteFacts();
      sending.value = new Set();
      unresolvedCommands.value = [];
      settledCommands.value = [];
      return;
    }
    const next = rows.bind(rawAccountKey) ?? defaults();
    history.value = next.history;
    lastSignedInAt.value = next.lastSignedInAt;
    signInStreak.value = next.signInStreak;
    longestStreak.value = next.longestStreak;
    streakSavers.value = next.streakSavers;
    claimedMilestones.value = next.claimedMilestones;
  }
  bindAccount("default");

  /**
   * 签到。更新连胜状态 + 记一条 history 事件,返回本次获得的 NEX。
   * 不在此计入钱包余额 — 调用方(daily 页)负责 `app.creditNex(gained)`(架构铁律:store 不 import app)。
   *
   * 🔴 「今天签过没」按**磁盘最新**的 lastSignedInAt 判 —— 别的标签页刚签过的,这里就被挡住,
   * 一天绝不发两次币。幸运倍率只摇一次(重试沿用同一结果,不给重试当抽奖机)。
   */
  function signIn(): { ok: boolean; gained: number; streak: number; multiplier: number; conflict?: boolean } {
    if (remoteApiEnabled) return { ok: false, gained: 0, streak: 0, multiplier: 1 };
    const t = Date.now();
    // Lucky multiplier: 1.0x baseline, 15% chance of 1.5x, 5% chance of 2x.
    const roll = Math.random();
    const multiplier = roll < 0.05 ? 2 : roll < 0.20 ? 1.5 : 1;
    const r = rows.commit((cur) => {
      const last = cur.lastSignedInAt;
      // 同一天不可重复
      if (last && new Date(last).toDateString() === new Date(t).toDateString()) return null;
      const continuous = last && t - last < 2 * ONE_DAY;
      const newStreak = continuous ? cur.signInStreak + 1 : 1;
      const baseGain = SIGNIN_BASE_NEX;
      const bonus = newStreak > 0 && newStreak % 7 === 0 ? SIGNIN_STREAK7_BONUS_NEX : 0;
      const gained = Math.round((baseGain + bonus) * multiplier);
      return {
        next: {
          ...cur,
          lastSignedInAt: t,
          signInStreak: newStreak,
          longestStreak: Math.max(cur.longestStreak, newStreak),
          history: [
            {
              ts: t,
              delta: gained,
              reason:
                multiplier > 1
                  ? `Daily +${baseGain + bonus} × ${multiplier}x lucky`
                  : bonus
                    ? `Day-${newStreak} streak bonus`
                    : "Daily check-in",
            },
            ...cur.history.slice(0, 49),
          ],
        },
        result: { gained, streak: newStreak },
      };
    });
    if (!r.ok) {
      return { ok: false, gained: 0, streak: signInStreak.value, multiplier: 1, conflict: r.conflict };
    }
    return { ok: true, gained: r.result.gained, streak: r.result.streak, multiplier };
  }

  function useSaver(): { ok: boolean; conflict?: boolean } {
    if (remoteApiEnabled) return { ok: false };
    const now = Date.now();
    const r = rows.commit((cur) => {
      // 🔴 saver 存量与「连胜是否真断了」都按磁盘最新态判:别处刚用掉的那张不会被再用一次。
      if (cur.streakSavers <= 0) return null;
      if (cur.signInStreak !== 0 && cur.lastSignedInAt > 0 && now - cur.lastSignedInAt < 2 * ONE_DAY) {
        return null; // Streak isn't actually broken
      }
      return {
        next: {
          ...cur,
          streakSavers: cur.streakSavers - 1,
          lastSignedInAt: now - ONE_DAY,
          signInStreak: Math.max(1, Math.min(30, cur.longestStreak || 1)),
          history: [{ ts: now, delta: 0, reason: "Streak saver used" }, ...cur.history.slice(0, 49)],
        },
        result: true as const,
      };
    });
    return r.ok ? { ok: true } : { ok: false, conflict: r.conflict };
  }

  /**
   * 领取里程碑。校验未领 + 连胜达标后标记已领 + 记 history,返回是否成功。
   * NEX 计入钱包由调用方负责(`app.creditNex(gainedNex)`)——
   * 🔴 调用方必须先看 ok:里程碑奖励是一次性的,失败还照发就是白送一份。
   */
  function claimMilestone(day: number, gainedNex: number, reason: string): { ok: boolean; conflict?: boolean } {
    if (remoteApiEnabled) return { ok: false };
    const now = Date.now();
    const r = rows.commit((cur) => {
      if (cur.claimedMilestones.includes(day)) return null;
      if (cur.signInStreak < day) return null;
      return {
        next: {
          ...cur,
          claimedMilestones: [...cur.claimedMilestones, day],
          history: [{ ts: now, delta: gainedNex, reason }, ...cur.history.slice(0, 49)],
        },
        result: true as const,
      };
    });
    return r.ok ? { ok: true } : { ok: false, conflict: r.conflict };
  }

  function applyActivatedPowerUp(powerUpId: number, powerUpCode?: string): void {
    if (!remoteApiEnabled) return;
    const normalizedCode = powerUpCode?.toUpperCase();
    remotePowerUps.value = remotePowerUps.value.map((item) =>
      item.powerUpId === powerUpId || (normalizedCode && item.powerUpCode.toUpperCase() === normalizedCode)
        ? { ...item, status: "ACTIVATED" }
        : item,
    );
  }

  return {
    history, lastSignedInAt, signInStreak, longestStreak, streakSavers, claimedMilestones, claimedEarnings,
    remoteSnapshot, remoteCheckedInToday, remoteNextResetAt, remoteReadState, remoteReadFailed, remoteHasSnapshot, remoteReadRetryable, remoteReadDenial, retryNotBefore,
    topStreakers, remoteMilestones, remotePowerUps, remoteRules,
    signIn, useSaver, claimMilestone, bindAccount, refreshRemote, ensureRemote, recoverDeniedRead,
    checkInRemote, claimMilestoneRemote, claimEarningRemote, useSaverRemote, applyActivatedPowerUp, readBackCommand, settlePowerUp,
    sending, unresolved, underWay, settledCommands, takeSettled,
  };
});

/**
 * 提现费 + NEX 自选抵扣模型(FEAT-WD02,取代 WD01c「网络费夹逼 + 按金额比例平台费」双费模型)。
 *
 * 🔴 费用 = **每笔固定的网络确认费**,按提现网络取值(后台 D5 networkConfirmFeeUsd 可配,
 *    种子 TRC20/BEP20 $1.00 · ERC20 $5.00,值域 [0, 25]);旧「按金额比例的平台留存费」与 grossFee 概念已删除。
 *  - networkConfirmUsd = 金额 ≤ 0 ? 0 : 配置值(没转账就没有这笔费;不再按金额比例)
 *  - NEX 抵扣是**用户自选**(offsetWithNex,默认关):server 侧无此意图**永不烧 NEX**(规格 ③)
 *  - requiredNex = offsetRate > 0 ? ceil(费 / offsetRate) : 0(整数 NEX,2026-08-02 拍板项1)
 *  - nexBurned  = 开着才烧:min(用户 NEX, requiredNex);offsetRate ≤ 0 → 0(禁除零烧光)
 *  - feeWaived  = min(费, nexBurned × offsetRate)(🔴 必须封顶费本身:ceil 会过烧 ≤1 NEX,
 *                 3 NEX × $0.40 = $1.20 > $1.00 费 —— 账单只准记实际减免 $1.00,不记 $1.20)
 *  - actualFee  = max(0, 费 − nexBurned × offsetRate)(server 权威校验等式,不出负数)
 *  - netReceive = max(0, 金额 − actualFee)
 *
 * ⚠️ 这段文档头必须与实现同步改 —— 2026-07-31 本文件曾被误用 git checkout 整段回滚,
 *    是**照着注释重建**的。一份写着旧公式的文档头 = 下一次回滚的复发引信。
 *
 * offsetRate 远高于市价(#3:抵扣价值高于实际兑换价值),权威 §13.4(phase 全档 $0.40)。
 * networkConfirmFeeUsd 三键走 admin D5。
 */
export interface WithdrawFee {
  /** 本笔网络确认费(金额 ≤ 0 时为 0) */
  networkConfirmUsd: number;
  /** 全额抵扣所需 NEX(整数,ceil;费 0 或 offsetRate ≤ 0 时为 0) */
  requiredNex: number;
  nexBurned: number;
  feeWaived: number;
  actualFee: number;
  netReceive: number;
}

export type WithdrawNetworkKey = "trc20" | "bep20" | "erc20";

/** D5 网络确认费值域上限(USD)。admin normalize pin 同数字系,单边改会被 verify 的
 *  跨仓 parity 哨兵与两侧固定靶(uniapp 26→false / admin 30→invalid)拦住。 */
export const NETWORK_CONFIRM_FEE_MAX_USD = 25;

/**
 * 网络确认费配置可用性(规格 FEAT-WD02 ② 异常2)。
 * 三键(trc20/bep20/erc20)齐全、均为有限数、∈[0, 25];任一违反 → 不可用。
 * 0 合法($0 免费网络,显示 $0.00 不藏行)。
 *
 * 🔴 不可用时调用方必须**禁止下单**,绝不回退写死值 —— 与汇率牌价同口径(isFxQuoteUsable)。
 * 理由:回退写死值 = 用户按 A 费下单、平台按 B 费扣款,资金面对不上账。
 * 🔴 [0, 25] 是后台 D5 的法定值域,本函数是 uniapp 侧**唯一执行者**。
 */
export function isNetworkFeeConfigUsable(
  cfg: Partial<Record<WithdrawNetworkKey, number>> | undefined | null,
): boolean {
  if (!cfg) return false;
  const keys: WithdrawNetworkKey[] = ["trc20", "bep20", "erc20"];
  return keys.every((k) => {
    const v = cfg[k];
    return Number.isFinite(v) && (v as number) >= 0 && (v as number) <= NETWORK_CONFIRM_FEE_MAX_USD;
  });
}

/**
 * 🔴 FEAT-WD02 费用引擎。公式见文件头文档(与实现同笔改)。
 * networkConfirmFeeUsd 传**单网络费值**(调用方按当前绑定网络取键);
 * 合法性在信任边界(config.ts feeConfigValid)裁决,本函数只对负数做防御性钳零。
 */
export function computeWithdrawFee(
  amountUSDT: number,
  userNex: number,
  offsetWithNex: boolean,
  nexFeeOffsetRate: number,
  networkConfirmFeeUsd: number,
): WithdrawFee {
  const amount = Math.max(0, amountUSDT);
  // 金额 0 → 费 0(保留「没转账就没这笔费」不变量,违者会渲染 总费 > 提现额)。
  const fee = amount <= 0 ? 0 : Math.max(0, networkConfirmFeeUsd);
  const rate = nexFeeOffsetRate;
  // 🔴 offsetRate ≤ 0 守卫:纯函数入参外部可喂,少了它 ceil(fee/0) = Infinity →
  //    nexBurned = min(userNex, ∞) = 烧光全部 NEX 抵 $0(独立证伪构造出的反例)。
  const requiredNex = fee > 0 && rate > 0 ? Math.ceil(fee / rate) : 0;
  const nexBurned = offsetWithNex && rate > 0 ? Math.min(Math.max(0, userNex), requiredNex) : 0;
  const feeWaived = Math.min(fee, nexBurned * rate);
  const actualFee = Math.max(0, fee - nexBurned * rate);
  const netReceive = Math.max(0, amount - actualFee);
  return { networkConfirmUsd: fee, requiredNex, nexBurned, feeWaived, actualFee, netReceive };
}

/**
 * 🔴 server 侧费用快照校验(mock 同构;PROD = POST /api/withdrawals 里 server 以权威
 * 费率重算并拒不一致单)。app.submitWithdrawal 入口调用,拦三类坏单:
 *  ① 意图守恒:offsetWithNex=false 时 nexBurned 必须为 0(无意图永不烧 NEX,规格 ③);
 *  ② 等式:|actualFeeUsd − max(0, networkConfirmUsd − nexBurned × offsetRate)| ≤ 0.0001
 *    (页面拼装错 / 过期报价落盘,一律 fail-closed 拒单);
 *  ③ 权威交叉核对(2026-08-03 资金 P1):networkConfirmUsd 必须与权威配置里当前网络的
 *    费值一致,容差同 ②(|Δ| ≤ 0.0001 —— 严格 !== 会把 UI toFixed 反算值与配置存值的
 *    浮点误差误判成攻击)。只校 ①② 时任意「自洽三元组」如 {0,0,0} 一路放行 =
 *    客户端改配置即可 $0 费提现,真后台按此同构接线就是平台吃 gas。
 *    权威 map 缺失 / 超值域(isNetworkFeeConfigUsable=false)/ 该网络键取不到 →
 *    一律 fail-closed 拒单;$0 是合法权威值(免费网络),用 Number.isFinite 判存在性。
 *
 * network + authoritativeFeeMap 在**提交边界(app.submitWithdrawal)必传**(权威 map 走
 * config.currentNetworkConfirmFeeUsd() 单源);页面的 staleness 预检(报价过期提示)
 * 可不传,只走 ①② —— UI 预检不是资金门,资金门在 store 提交边界。两参传任一即启用 ③,
 * 传了一半(另一半缺)按 fail-closed 拒。
 */
export function isWithdrawalFeeSnapshotValid(
  fee: { networkConfirmUsd: number; nexBurned: number; actualFeeUsd: number } | null | undefined,
  offsetWithNex: boolean,
  nexFeeOffsetRate: number,
  network?: WithdrawNetworkKey,
  authoritativeFeeMap?: Partial<Record<WithdrawNetworkKey, number>> | null,
): boolean {
  if (!fee) return false;
  const parts = [fee.networkConfirmUsd, fee.nexBurned, fee.actualFeeUsd];
  if (!parts.every((v) => Number.isFinite(v) && v >= 0)) return false;
  if (network !== undefined || authoritativeFeeMap !== undefined) {
    if (!isNetworkFeeConfigUsable(authoritativeFeeMap)) return false;
    const authoritative = network !== undefined ? authoritativeFeeMap?.[network] : undefined;
    // Number.isFinite 而非 truthy:$0 免费网络的权威值 0 是合法值,`!authoritative` 会把它当缺失误拒。
    if (!Number.isFinite(authoritative)) return false;
    if (Math.abs(fee.networkConfirmUsd - (authoritative as number)) > 0.0001) return false;
  }
  if (!offsetWithNex && fee.nexBurned !== 0) return false;
  return Math.abs(fee.actualFeeUsd - Math.max(0, fee.networkConfirmUsd - fee.nexBurned * nexFeeOffsetRate)) <= 0.0001;
}
