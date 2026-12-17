import { defineStore } from "pinia";
import { ref } from "vue";
import { pointsApi, remoteApiEnabled } from "@/api/runtime";
import { commandSettlesFrom } from "@/api/errors";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { createAccountRowCommit } from "./account-scoped-storage";
import { normalizeAccountKey } from "./account-cloud";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";

/**
 * Ported from Nexion-prototype/lib/store/daily-powerup.ts (zustand persist →
 * Pinia + uni storage). Tracks which streak-tied conversion power-ups the user
 * has claimed (activated). Unlock state is derived from current streak vs
 * threshold at the call site, not stored here — only the "activated" decision
 * is durable.
 */

export type StreakPowerUpId =
  | "royalty_boost"
  | "streak_badge"
  | "checkin_boost"
  | "nex_boost"
  | "staking_boost"
  | "genesis_whitelist";

export type PowerUpClaimResult =
  | { outcome: "activated"; powerUpId: number; powerUpCode: string }
  | { outcome: "unknown"; powerUpId: number; idempotencyKey: string; cause: unknown }
  | { outcome: "failed" };

interface DailyPowerUpData {
  claimed: StreakPowerUpId[];
  claimedAt: Record<string, number>;
}

// 旧设备级单键 "nexgrid-daily-powerup-v1" 废弃(存量无账号归属,mock 可重建);增益领取态按账号分行。
const ACCOUNTS_KEY = "nexgrid-daily-powerup-accounts-v1"; // { [accountKey]: DailyPowerUpData }

function defaults(): DailyPowerUpData {
  return { claimed: [], claimedAt: {} };
}

/** 磁盘行 → 领取态。格式不认识 → null(调用方退回 defaults / 内存态)。 */
function parseRow(raw: unknown): DailyPowerUpData | null {
  const row = raw as Partial<DailyPowerUpData> | null;
  if (!row || !Array.isArray(row.claimed)) return null;
  return {
    claimed: row.claimed,
    claimedAt: row.claimedAt && typeof row.claimedAt === "object" ? row.claimedAt : {},
  };
}

export const useDailyPowerUp = defineStore("dailyPowerUp", () => {
  // 账号维度:boot 期落 "default",账号确定后由 lib/account-scope 统一重绑。
  const claimed = ref<StreakPowerUpId[]>([]);
  const claimedAt = ref<Record<string, number>>({});
  const remotePowerUpIds = ref<Record<string, number>>({});
  const pendingVerification = ref<Record<string, { powerUpId: number; idempotencyKey: string }>>({});
  // The badge whose activation is on its way; kept here so leaving the check-in page and coming back still shows it.
  const claimingId = ref<StreakPowerUpId | null>(null);
  let boundKey = "default";
  const remoteAccountEpoch = createRemoteAccountEpoch(boundKey);

  function clearRemoteFacts() {
    claimed.value = [];
    claimedAt.value = {};
    remotePowerUpIds.value = {};
    pendingVerification.value = {};
  }

  function recordActivated(id: StreakPowerUpId, powerUpCode?: string) {
    const nextClaimed = new Set<StreakPowerUpId>(claimed.value);
    nextClaimed.add(id);
    if (powerUpCode) nextClaimed.add(powerUpCode.toLowerCase() as StreakPowerUpId);
    claimed.value = [...nextClaimed];
    if (pendingVerification.value[id]) {
      const next = { ...pendingVerification.value };
      delete next[id];
      pendingVerification.value = next;
    }
  }

  function reconcileRemotePowerUps(rows: ReadonlyArray<{ powerUpId: number; powerUpCode: string; status: string }>) {
    if (!remoteApiEnabled) return;
    remotePowerUpIds.value = Object.fromEntries(rows.flatMap((powerUp) => [
      [powerUp.powerUpCode, powerUp.powerUpId],
      [powerUp.powerUpCode.toLowerCase(), powerUp.powerUpId],
    ]));
    const nextClaimed = new Set<StreakPowerUpId>(claimed.value);
    let pendingChanged = false;
    const nextPending = { ...pendingVerification.value };
    for (const powerUp of rows) {
      const code = powerUp.powerUpCode.toLowerCase() as StreakPowerUpId;
      if (powerUp.status === "ACTIVATED") {
        nextClaimed.add(code);
        if (nextPending[code]) {
          delete nextPending[code];
          pendingChanged = true;
        }
      } else if (powerUp.status === "LOCKED") {
        // The server took it back (the check-in boost ends when the streak restarts).
        nextClaimed.delete(code);
      }
    }
    claimed.value = [...nextClaimed];
    if (pendingChanged) pendingVerification.value = nextPending;
  }

  async function refreshRemote(request: RemoteAccountRequest = remoteAccountEpoch.snapshot()): Promise<boolean> {
    if (!remoteApiEnabled) return true;
    if (!remoteAccountEpoch.isCurrent(request)) return false;
    try {
      const snapshot = await pointsApi.state();
      if (!remoteAccountEpoch.isCurrent(request)) return false;
      reconcileRemotePowerUps(snapshot.powerUps);
      return true;
    } catch {
      return false;
    }
  }

  async function claimRemote(id: StreakPowerUpId, explicitPowerUpId?: number): Promise<PowerUpClaimResult> {
    if (!remoteApiEnabled || !protectedReadReady(boundKey)) return { outcome: "failed" };
    const request = remoteAccountEpoch.snapshot();
    const pending = pendingVerification.value[id];
    let powerUpId = pending?.powerUpId
      ?? (typeof explicitPowerUpId === "number" && Number.isSafeInteger(explicitPowerUpId) && explicitPowerUpId > 0
        ? explicitPowerUpId
        : remotePowerUpIds.value[id]);
    if (!powerUpId) {
      if (!await refreshRemote(request) || !remoteAccountEpoch.isCurrent(request)) return { outcome: "failed" };
      powerUpId = remotePowerUpIds.value[id];
      if (!powerUpId) return { outcome: "failed" };
    }
    const idempotencyKey = pending?.idempotencyKey ?? `h5-power-up:${powerUpId}`;
    try {
      const receipt = await pointsApi.activatePowerUp(powerUpId, idempotencyKey);
      if (!remoteAccountEpoch.isCurrent(request)) return { outcome: "failed" };
      // Preserve and apply the authoritative ACTIVATED receipt even if any
      // subsequent points/state readback fails transiently.
      recordActivated(id, receipt.powerUpCode);
      return { outcome: "activated", powerUpId: receipt.powerUpId, powerUpCode: receipt.powerUpCode };
    } catch (cause) {
      if (!remoteAccountEpoch.isCurrent(request)) return { outcome: "failed" };
      if (commandSettlesFrom(cause) !== null) {
        // Keep the original idempotency key and pending-verification state until
        // readback reconciles whether the server committed the activation.
        pendingVerification.value = {
          ...pendingVerification.value,
          [id]: { powerUpId, idempotencyKey },
        };
        return { outcome: "unknown", powerUpId, idempotencyKey, cause };
      }
      if (pendingVerification.value[id]) {
        const next = { ...pendingVerification.value };
        delete next[id];
        pendingVerification.value = next;
      }
      // Keep the last canonical AVAILABLE row and id so a definitive refusal
      // or transient client failure leaves the CTA cleanly retryable.
      return { outcome: "failed" };
    }
  }

  // 落盘唯一出口:乐观并发提交器(每日一次性增益被两个标签页各领一次 = 白送一档增益)。
  const rows = createAccountRowCommit<DailyPowerUpData>({
    tableKey: ACCOUNTS_KEY,
    parse: parseRow,
    snapshot: () => ({ claimed: claimed.value, claimedAt: claimedAt.value }),
    sync: (row) => {
      claimed.value = row.claimed;
      claimedAt.value = row.claimedAt;
    },
  });

  /** 账号切换重绑:装载该账号的增益领取态(P2-8 设备级泄漏修复)。 */
  function bindAccount(rawAccountKey: string) {
    boundKey = normalizeAccountKey(rawAccountKey);
    remoteAccountEpoch.bind(boundKey);
    claimingId.value = null;
    if (remoteApiEnabled) {
      clearRemoteFacts();
      return;
    }
    const row = rows.bind(boundKey) ?? defaults();
    claimed.value = row.claimed;
    claimedAt.value = row.claimedAt;
  }
  bindAccount("default");

  /** 领一档增益。🔴 已领判定跑在**磁盘最新状态**上:别处领过的这里就被挡住,不会二次激活。 */
  function claim(id: StreakPowerUpId): { ok: boolean; conflict?: boolean } {
    if (remoteApiEnabled) return { ok: false };
    const r = rows.commit((cur) => {
      if (cur.claimed.includes(id)) return null;
      return {
        next: { claimed: [...cur.claimed, id], claimedAt: { ...cur.claimedAt, [id]: Date.now() } },
        result: true as const,
      };
    });
    return r.ok ? { ok: true } : { ok: false, conflict: r.conflict };
  }

  function hasClaimed(id: StreakPowerUpId): boolean {
    return claimed.value.includes(id);
  }

  function reset() {
    if (remoteApiEnabled) {
      clearRemoteFacts();
      return;
    }
    // persist-verdict-ok: 每日加成状态重置,失败下一次进入重算(非资金)
    rows.commit(() => ({ next: defaults(), result: true as const }));
  }

  function isPendingVerification(id: StreakPowerUpId): boolean {
    return !!pendingVerification.value[id];
  }

  return { claimed, claimedAt, claimingId, pendingVerification, isPendingVerification, reconcileRemotePowerUps, claim, claimRemote, hasClaimed, reset, bindAccount, refreshRemote };
});
