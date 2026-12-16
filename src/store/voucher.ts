import { captureTabSnapshotWrite, saveTabSnapshot, invalidateTabSnapshots } from "@/lib/tab-first-screen-snapshot";
import { isHttpReadRateLimit, isReadRefusal, isTransientReadFailure } from "@/lib/remote-read-failure";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { runPassiveTabRead, invalidateBeforePassiveTabRead, rememberPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { ref, shallowRef, computed, onScopeDispose, watch } from "vue";
import { apiClient, apiRuntimeClientOrigin, apiRuntimeConfig, remoteApiEnabled, voucherApi } from "@/api/runtime";
import { ApiError, isAmbiguousEnvelopeOutcome, isApiRefusal } from "@/api/errors";
import type { CanonicalVoucher, VoucherSnapshot } from "@/api/voucher-api";
import { getT } from "@/i18n/use-t";
import { toast } from "@/store/ui";
import {
  captureRuntimeRevision,
  isCurrentRuntimeRevision,
  subscribeRuntimeRevision,
  type RuntimeRevisionScope,
} from "@/api/order-api";
import { mockServerNow } from "./server-time";
import { createAccountRowCommit } from "./account-scoped-storage";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { remoteClaimable, remoteVoucherPopupPolicy } from "./voucher-home-authority";
import { voucherSupportsSurface } from "@/lib/voucher-sheet-authority";
import {
  listVouchers,
  getVoucher,
  isVoucherValid,
  computeVoucherDiscount,
  voucherAppliesToSku,
  VOUCHER_POPUP,
  type VoucherDef,
  type VoucherSurface,
} from "@/mock/vouchers";

/**
 * Voucher wallet — the per-user claim ledger (which vouchers were claimed, and
 * whether each has been redeemed). The voucher CATALOG (operator config) lives
 * in src/mock/vouchers.ts; this store only tracks the user's relationship to it.
 *
 * Persistence: `claimed` survives across sessions (nexgrid-voucher-v1), mirroring
 * cart.ts hydrate→ref→watch→persist. MOCK-ONLY — real backend contract (vouchers
 * are a NEW feature; these endpoints are the canonical proposal, to be added to
 * PRD §9.11 on sync):
 *   claim(id)    → POST /api/vouchers/:id/claim   (server checks audience + validity
 *                  window + idempotency, then persists the claim — authoritative)
 *   markUsed(id) → NOT a separate client call: redemption is server-side. The
 *                  checkout sends `voucherId` in the POST /api/orders body; the
 *                  server validates + marks the voucher redeemed atomically with
 *                  order creation. markUsed() here is the mock's optimistic mirror.
 *   claimed[]    → GET /api/vouchers   (self-scoped canonical catalog + grant state; an OPERATOR reads a
 *                  specific user's vouchers via GET /api/users/:id/vouchers — same
 *                  resource, different actor scope; see admin user-ops-store).
 *
 * Audience gating ("new" vs "all") is server-canonical: GET /api/vouchers (the
 * catalog) is filtered by the caller's cohort server-side. The mock surfaces all
 * valid + unclaimed vouchers (no cross-store import on app.devices) — the field is
 * carried for the admin + real backend, displayed but not hard-enforced client-side.
 * ⚠️ MOCK risk: claimed/used state is client-only here; the real backend MUST own
 * it (else clearing storage could re-claim/re-use) — the POST endpoints above are
 * that enforcement point.
 */

interface ClaimRecord {
  id: string;
  claimedAt: number;
  usedAt: number | null;
}

type PendingClaim = {
  surface: VoucherSurface;
  key: string;
  status: "checking" | "unconfirmed";
};
type ClaimOutcome = "claimed" | "already-claimed" | "rejected" | "unknown" | "pending" | "cooldown" | "skipped";

// 旧设备级单键 "nexgrid-voucher-v1" 废弃(存量无账号归属,mock 可重建);券包账本按账号分行。
const ACCOUNTS_KEY = "nexgrid-voucher-accounts-v1"; // { [accountKey]: { claimed: ClaimRecord[] } }

interface VoucherRow {
  claimed: ClaimRecord[];
}

/** 磁盘行 → 券包账本。格式不认识 → null(调用方退回空账本 / 内存态)。 */
function parseRow(raw: unknown): VoucherRow | null {
  const row = raw as { claimed?: ClaimRecord[] } | null;
  return row && Array.isArray(row.claimed) ? { claimed: row.claimed } : null;
}

export interface VoucherMatch {
  def: VoucherDef;
  discountUSD: number;
}

export const useVoucher = defineStore("voucher", () => {
  // 账号维度。boot 期落 "default";账号确定后由 lib/account-scope 统一重绑(P-031 store 不互 import)。
  const claimed = ref<ClaimRecord[]>([]);
  const remoteCatalog = ref<CanonicalVoucher[]>([]);
  const catalogLoadedAt = ref(0);
  const remoteStatus = ref<"idle" | "loading" | "ready" | "error">(remoteApiEnabled ? "idle" : "ready");
  const remoteError = ref("");
  const nonTransientCatalogFailure = ref(false);
  const remoteDenial = shallowRef<unknown>();
  const claimingVoucherId = ref<string | null>(null);
  const pendingClaims = ref(new Map<string, PendingClaim>());
  // The code of the refusal that settled the last sheet or checkout claim, so the sheet can give the real reason.
  let lastClaimRefusal = "";
  const needsClaimRead = computed(() => [...pendingClaims.value.keys()].some(id => id !== claimingVoucherId.value));
  function claimState(id: string) {
    return pendingClaims.value.get(id)?.status;
  }
  // Display only: runtime invalidation still clears every selectable voucher.
  const presentationOffers = ref<VoucherDef[]>([]);
  const presentationClaimable = ref<VoucherDef[]>([]);
  const remoteAccountEpoch = createRemoteAccountEpoch("default");
  let remoteGeneration = 0;
  let remoteAuthorityGeneration = 0;
  const retryNotBefore = () => apiClient.readCooldownUntil?.("/api/vouchers") ?? 0;
  const environmentCurrent = () => apiRuntimeConfig.environment === apiRuntimeClientOrigin.environment
    && apiRuntimeConfig.baseUrl === apiRuntimeClientOrigin.baseUrl;
  let readInFlight: { generation: number; promise: Promise<boolean> } | null = null;
  let paidReadPending = false;
  let paidReadTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * 目录是否已到货。mock 档目录是同步字面量,恒为 true;remote 档要等 refreshRemote 落地。
   * 🔴 存在的意义:空目录有**两种**含义 —— 「还没拉回来」与「拉回来了确实没有可领券」。
   * 自动弹层编排必须能区分:前者要等(否则低优先级的试用弹层会抢跑,这正是实测缺陷),
   * 后者要立刻让位。仅凭 `claimableVouchers.length === 0` 两者不可区分。
   */
  const catalogReady = ref(!remoteApiEnabled);

  function clearRemoteFacts(clearPresentation = true) {
    if (!remoteApiEnabled) return;
    const cooling = Date.now() < retryNotBefore();
    if (clearPresentation) { presentationOffers.value = []; presentationClaimable.value = []; }
    claimed.value = [];
    remoteCatalog.value = [];
    catalogLoadedAt.value = 0;
    nonTransientCatalogFailure.value = false;
    catalogReady.value = cooling || !!remoteDenial.value || !remoteApiEnabled;
    remoteStatus.value = cooling || remoteDenial.value ? "error" : "idle";
    if (!cooling && !remoteDenial.value) remoteError.value = "";
  }

  function applyRemoteSnapshot(snapshot: VoucherSnapshot) {
    remoteCatalog.value = snapshot.vouchers;
    claimed.value = snapshot.vouchers
      .filter((voucher) => voucher.grantStatus === "AVAILABLE" || voucher.grantStatus === "USED")
      .map((voucher) => ({
        id: voucher.id,
        claimedAt: 0,
        usedAt: voucher.grantStatus === "USED" ? 0 : null,
      }));
    catalogLoadedAt.value = mockServerNow();
    catalogReady.value = true;
    nonTransientCatalogFailure.value = false;
    remoteStatus.value = "ready";
    remoteError.value = "";
    presentationClaimable.value = claimableVouchers.value;
    presentationOffers.value = [...new Map([...claimableVouchers.value, ...claimedUnused.value].map(offer => [offer.id, offer])).values()];
  }

  function resolvePendingClaims(snapshot?: VoucherSnapshot) {
    let confirmed = false;
    for (const [id, pending] of pendingClaims.value) {
      if (id === claimingVoucherId.value) continue;
      const grant = snapshot?.vouchers.find(voucher => voucher.id === id);
      if (grant?.grantId && grant.grantStatus !== "UNCLAIMED") {
        pendingClaims.value.delete(id);
        confirmed = true;
      } else {
        pending.status = "unconfirmed";
      }
    }
    if (confirmed) toast.success(getT().voucher.claimedToast);
  }

  function remoteRequestIsCurrent(
    request: RemoteAccountRequest,
    runScope: RuntimeRevisionScope,
    generation: number,
  ): boolean {
    return generation === remoteGeneration
      && remoteAccountEpoch.isCurrent(request)
      && isCurrentRuntimeRevision(runScope);
  }

  /**
   * A failed popup/claim command may have superseded an in-flight catalogue
   * read. If its own scope is still current, replace that orphaned read with a
   * fresh GET; otherwise a new account/runtime/request already owns recovery.
   */
  function recoverCurrentRemoteRead(
    request: RemoteAccountRequest,
    runScope: RuntimeRevisionScope,
    generation: number,
  ): Promise<boolean> {
    return remoteRequestIsCurrent(request, runScope, generation) ? refreshRemote() : Promise.resolve(false);
  }

  const passiveReadOwner = () => [remoteAccountEpoch.snapshot(), captureRuntimeRevision()];
  function revalidateRemote(): Promise<boolean> {
    if (!protectedReadReady(remoteAccountEpoch.accountKey()) || Date.now() < retryNotBefore()) return Promise.resolve(false);
    return runPassiveTabRead("voucher", () => readInFlight?.generation === remoteGeneration
      ? readInFlight.promise : refreshRemote(), passiveReadOwner());
  }

  function startRemoteRead(): Promise<boolean> | undefined {
    if (!environmentCurrent() || !foregroundReadAllowed() || !protectedReadReady(remoteAccountEpoch.accountKey())) return;
    if (Date.now() < retryNotBefore()) {
      if (!remoteDenial.value && remoteStatus.value === "idle") {
        remoteStatus.value = "error";
        catalogReady.value = true;
      }
      return;
    }
    if (readInFlight?.generation === remoteGeneration) return readInFlight.promise;
    invalidateBeforePassiveTabRead("voucher");
    const generation = remoteGeneration + 1;
    const promise = readRemote();
    rememberPassiveTabRead("voucher", promise, passiveReadOwner());
    readInFlight = { generation, promise };
    void promise.finally(() => { if (readInFlight?.promise === promise) readInFlight = null; });
    return promise;
  }

  function refreshRemote(_recoverDenied = false): Promise<boolean> {
    return startRemoteRead() ?? Promise.resolve(false);
  }

  async function retryRemoteRead(): Promise<boolean> {
    const read = startRemoteRead();
    if (!read) return false;
    await read;
    return true;
  }

  /** Confirmations need a GET initiated after the explicit action. */
  async function readBackRemote(currentRoute: () => boolean): Promise<boolean> {
    const request = remoteAccountEpoch.snapshot();
    const authority = remoteAuthorityGeneration;
    const current = () => currentRoute() && environmentCurrent() && authority === remoteAuthorityGeneration
      && remoteAccountEpoch.isCurrent(request) && protectedReadReady(request.accountKey);
    if (!current() || remoteDenial.value || Date.now() < retryNotBefore()) return false;
    if (readInFlight?.generation === remoteGeneration && !await readInFlight.promise) return false;
    return current() && await refreshRemote() && current();
  }

  function clearPaidRead() {
    clearTimeout(paidReadTimer);
    paidReadTimer = undefined;
    paidReadPending = false;
  }

  function schedulePaidRead() {
    if (!paidReadPending || paidReadTimer !== undefined || !foregroundReadAllowed()) return;
    paidReadTimer = setTimeout(() => {
      paidReadTimer = undefined;
      if (Date.now() < retryNotBefore()) { schedulePaidRead(); return; }
      clearPaidRead();
      void refreshRemote();
    }, Math.max(0, retryNotBefore() - Date.now()));
  }
  watch(foregroundReadAllowed, allowed => {
    if (allowed) schedulePaidRead();
    else { clearTimeout(paidReadTimer); paidReadTimer = undefined; }
  });
  onScopeDispose(clearPaidRead);

  /** The voucher owner reads back redemption even if its paid checkout has closed. */
  async function readBackAfterPayment() {
    const request = remoteAccountEpoch.snapshot();
    const authority = remoteAuthorityGeneration;
    const current = () => environmentCurrent() && remoteAccountEpoch.isCurrent(request) && authority === remoteAuthorityGeneration;
    if (await readBackRemote(current) || !current() || remoteDenial.value || Date.now() >= retryNotBefore()) return;
    paidReadPending = true;
    schedulePaidRead();
  }

  async function readRemote(): Promise<boolean> {
    if (!remoteApiEnabled) return true;
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const generation = ++remoteGeneration;
    const snapshotWrite = captureTabSnapshotWrite();
    if (!remoteDenial.value) {
      remoteStatus.value = "loading";
      remoteError.value = "";
    }
    try {
      const snapshot = await voucherApi.state();
      if (!remoteRequestIsCurrent(request, runScope, generation)) return false;
      clearPaidRead();
      remoteDenial.value = undefined;
      applyRemoteSnapshot(snapshot);
      resolvePendingClaims(snapshot);
      saveTabSnapshot(snapshotWrite, "vouchers", presentationOffers.value.filter(offer => !presentationClaimable.value.some(item => item.id === offer.id) || voucherSupportsSurface(offer, "store")).map(offer => ({
        id: offer.id, startAt: offer.startAt, endAt: offer.endAt, claimableOnStore: presentationClaimable.value.some(item => item.id === offer.id && voucherSupportsSurface(item, "store")),
        type: offer.type, amountUSD: offer.amountUSD ?? null, percent: offer.percent ?? null, maxDiscountUSD: offer.maxDiscountUSD ?? null,
      })), null);
      return true;
    } catch (cause) {
      if (!remoteRequestIsCurrent(request, runScope, generation)) return false;
      remoteDenial.value = isReadRefusal(cause) ? cause : undefined;
      if (remoteDenial.value) {
        clearPaidRead();
        clearRemoteFacts();
        invalidateTabSnapshots(["vouchers"], snapshotWrite);
      }
      // A failed read is not an empty catalogue. Keep the last display; only ready permits a new claim.
      nonTransientCatalogFailure.value = !isTransientReadFailure(cause);
      // 拉取失败也算「等到头了」:再等下去只会把自动弹层无限期卡住,让位给下一个候选。
      catalogReady.value = true;
      remoteStatus.value = "error";
      if (!remoteDenial.value || !isHttpReadRateLimit(cause))
        remoteError.value = cause instanceof Error ? cause.message : "VOUCHER_CATALOG_UNAVAILABLE";
      resolvePendingClaims();
      return false;
    }
  }

  async function markPopupSeen(id: string): Promise<boolean> {
    if (!remoteApiEnabled) return true;
    if (remoteDenial.value) return false;
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const generation = remoteGeneration;
    try {
      await voucherApi.popupSeen(id);
      const current = () => remoteAccountEpoch.isCurrent(request) && isCurrentRuntimeRevision(runScope) && !remoteDenial.value;
      if (!current()) return false;
      void readBackRemote(current);
      return true;
    } catch {
      void recoverCurrentRemoteRead(request, runScope, generation);
      return false;
    }
  }

  function claimRemote(id: string, surface: VoucherSurface): Promise<ClaimOutcome> {
    return submitRemoteClaim(id, surface);
  }

  function retryClaimFromSheet(id: string): Promise<ClaimOutcome> {
    const pending = pendingClaims.value.get(id);
    if (pending?.status !== "unconfirmed") return Promise.resolve("skipped");
    return submitRemoteClaim(id, pending.surface, pending);
  }

  async function submitRemoteClaim(id: string, surface: VoucherSurface, original?: PendingClaim): Promise<ClaimOutcome> {
    lastClaimRefusal = "";
    if (!original && pendingClaims.value.has(id)) return "pending";
    if (!remoteApiEnabled || remoteDenial.value || claimingVoucherId.value !== null) return "skipped";
    if (original ? !environmentCurrent() || !protectedReadReady(remoteAccountEpoch.accountKey())
      : remoteStatus.value !== "ready") return "skipped";
    if (Date.now() < retryNotBefore()) return original ? "cooldown" : "skipped";
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const generation = remoteGeneration;
    const authority = remoteAuthorityGeneration;
    const assertSession = apiClient.captureSessionGuard?.();
    const claimIsCurrent = () => {
      if (authority !== remoteAuthorityGeneration || !remoteAccountEpoch.isCurrent(request)) return false;
      try {
        assertSession?.();
        return true;
      } catch {
        return false;
      }
    };
    const key = original?.key ?? `h7-voucher-claim:${id}`;
    claimingVoucherId.value = id;
    if (original) original.status = "checking";
    try {
      const receipt = await voucherApi.claim(id, surface, key);
      if (receipt.voucherId !== id) throw new ApiError({ kind: "protocol", message: "VOUCHER_CLAIM_RESPONSE_INVALID" });
      if (!claimIsCurrent()) return "skipped";
      if (original) pendingClaims.value.delete(id);
      // The receipt confirms the claim. Current usability comes from the voucher catalogue.
      await readBackRemote(claimIsCurrent);
      return claimIsCurrent() ? "claimed" : "skipped";
    } catch (cause) {
      if (!claimIsCurrent()) return "skipped";
      // Only these business conflicts settle the claim. Idempotency conflicts still need read-back.
      if (isApiRefusal(cause, 409,
        "USER_EVENT_ATTRIBUTION_UNAVAILABLE",
        "VOUCHER_NOT_CLAIMABLE_FROM_SURFACE",
        "VOUCHER_AUDIENCE_NOT_ELIGIBLE",
        "H7_VOUCHER_USER_NOT_ACTIVE",
        "H7_VOUCHER_NOT_GRANTABLE",
        "H7_VOUCHER_INVENTORY_EXHAUSTED",
        "VOUCHER_ALREADY_CLAIMED")) {
        if (original) pendingClaims.value.delete(id);
        lastClaimRefusal = cause instanceof ApiError ? cause.message : "";
        const refreshed = await readBackRemote(claimIsCurrent);
        if (!claimIsCurrent()) return "skipped";
        if (isApiRefusal(cause, 409, "VOUCHER_ALREADY_CLAIMED")) {
          const grant = refreshed && remoteCatalog.value.find(item => item.id === id && item.grantId);
          return grant && isClaimed(id) ? "claimed" : "already-claimed";
        }
        return "rejected";
      }
      if (isAmbiguousEnvelopeOutcome(cause)) {
        // A catalogue request started before the submission finished cannot check this attempt.
        remoteGeneration += 1;
        pendingClaims.value.set(id, { surface, key, status: "checking" });
        return "unknown";
      }
      if (original) pendingClaims.value.delete(id);
      await recoverCurrentRemoteRead(request, runScope, generation);
      return claimIsCurrent() ? "rejected" : "skipped";
    } finally {
      if (authority === remoteAuthorityGeneration && remoteAccountEpoch.isCurrent(request)) claimingVoucherId.value = null;
    }
  }

  // 落盘唯一出口:乐观并发提交器。此前是 `watch(claimed, persist, {deep:true})` —— 纯覆盖式,
  // 两个标签页各领同一张券时后写的把先写的整份账本顶掉,两边都以为自己领到了。
  // 🔴 watch 必须一并删掉:留着它就是一条绕过 CAS 的旁路,这道闸等于没接。
  const rows = createAccountRowCommit<VoucherRow>({
    tableKey: ACCOUNTS_KEY,
    parse: parseRow,
    snapshot: () => ({ claimed: claimed.value }),
    sync: (row) => {
      claimed.value = row.claimed;
    },
  });

  /** 账号切换重绑:装载该账号的券包账本。 */
  function bindAccount(rawAccountKey: string) {
    if (remoteApiEnabled) {
      clearPaidRead();
      remoteAccountEpoch.bind(rawAccountKey);
      remoteDenial.value = undefined;
      claimingVoucherId.value = null;
      pendingClaims.value.clear();
      remoteGeneration += 1;
      clearRemoteFacts();
      return;
    }
    claimed.value = rows.bind(rawAccountKey)?.claimed ?? [];
  }
  const unsubscribeCommerceRun = subscribeRuntimeRevision((_scope, reason) => {
    if (reason === "authority") {
      clearPaidRead();
      remoteAuthorityGeneration += 1;
      remoteDenial.value = undefined;
      claimingVoucherId.value = null;
      pendingClaims.value.clear();
      remoteGeneration += 1;
      clearRemoteFacts(false);
      return;
    }
    if (!remoteApiEnabled || remoteAccountEpoch.snapshot().accountKey === "default") return;
    // A runtime revision invalidates both in-flight reads and existing voucher
    // facts. Clear selectable old vouchers before requesting the new catalog.
    remoteGeneration += 1;
    clearRemoteFacts(false);
    void refreshRemote();
  });
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    remoteGeneration += 1;
    remoteAuthorityGeneration += 1;
    clearPaidRead();
    remoteDenial.value = undefined;
    claimingVoucherId.value = null;
    pendingClaims.value.clear();
    clearRemoteFacts();
  }, { flush: "sync" });
  onScopeDispose(unsubscribeCommerceRun);
  bindAccount("default");

  function record(id: string): ClaimRecord | undefined {
    return claimed.value.find((c) => c.id === id);
  }
  function isClaimed(id: string): boolean {
    return !!record(id);
  }
  function isUsed(id: string): boolean {
    return record(id)?.usedAt != null;
  }

  /**
   * Claim a voucher (idempotent). ok=false if already claimed or invalid.
   * 🔴 「是否已领」复核跑在**磁盘最新**账本上 —— 别的标签页刚领过的券在这里就被挡住,
   * 同一张券绝不会被领第二次(conflict=true 让页面提示「已在别处领取」而不是静默无反应)。
   */
  function claim(id: string): { ok: boolean; conflict?: boolean } {
    if (remoteApiEnabled) {
      return { ok: false };
    }
    const def = getVoucher(id);
    if (!def || !isVoucherValid(def)) return { ok: false, conflict: false }; // 券本身不合格,与并发无关
    const r = rows.commit((cur) => {
      if (cur.claimed.some((c) => c.id === id)) return null;
      return {
        next: { claimed: [{ id, claimedAt: mockServerNow(), usedAt: null }, ...cur.claimed] },
        result: true as const,
      };
    });
    return r.ok ? { ok: true } : { ok: false, conflict: r.conflict };
  }

  /**
   * 核销一张已领的单次券 —— **先占后花**:结算块在扣款之前调用,CAS 在磁盘最新账本上要求「已领且未用」,
   * 抢到才返 true。别的标签页 / 页面实例已经用掉它、或 storage 写不进去 → false,调用方拒单重报价。
   * (审计 R5 P0:此前返回 void、排在建单之后,两处各结算一次同一张券,后到者的 CAS 失败被吞,双花不留痕。)
   * 远端档由服务端在建单事务里核销,这里恒 true。
   */
  function markUsed(id: string): boolean {
    if (remoteApiEnabled) {
      // Order creation owns voucher redemption atomically on the server.
      void refreshRemote();
      return true;
    }
    const now = mockServerNow();
    return rows.commit((cur) => {
      if (!cur.claimed.some((c) => c.id === id && c.usedAt == null)) return null;
      return {
        next: { claimed: cur.claimed.map((c) => (c.id === id && c.usedAt == null ? { ...c, usedAt: now } : c)) },
        result: true as const,
      };
    }).ok;
  }

  /** 结算在核销之后失败(扣款 / 建单 / 下架落盘)→ 把这张券放回「已领未用」。远端档无此动作(服务端事务整体回滚)。 */
  function release(id: string): boolean {
    if (remoteApiEnabled) return true;
    return rows.commit((cur) => {
      if (!cur.claimed.some((c) => c.id === id && c.usedAt != null)) return null;
      return {
        next: { claimed: cur.claimed.map((c) => (c.id === id ? { ...c, usedAt: null } : c)) },
        result: true as const,
      };
    }).ok;
  }

  const catalog = computed<VoucherDef[]>(() => remoteApiEnabled ? remoteCatalog.value : listVouchers());

  /** Vouchers the user can still CLAIM (active, in-window, not yet claimed). */
  const claimableVouchers = computed<VoucherDef[]>(() => remoteApiEnabled
    ? remoteClaimable(remoteCatalog.value)
    : catalog.value.filter((d) => isVoucherValid(d) && !isClaimed(d.id)));

  const autoPopupCadence = computed(() => {
    if (remoteApiEnabled) return remoteVoucherPopupPolicy(remoteCatalog.value, "home");
    const voucher = claimableVouchers.value.find((candidate) => candidate.popupEnabled);
    return voucher ? {
      voucherId: voucher.id,
      delayMs: VOUCHER_POPUP.autoPushDelayMs,
      cooldownHours: VOUCHER_POPUP.cooldownHours,
      maxPerSession: VOUCHER_POPUP.maxPerSession,
      nextEligibleAt: 0,
    } : null;
  });

  const autoPopupDueNow = computed(() => {
    const cadence = autoPopupCadence.value;
    return cadence !== null
      && (cadence.nextEligibleAt === 0 || cadence.nextEligibleAt <= mockServerNow());
  });

  function popupEvaluationReady(): boolean {
    if (!catalogReady.value) return false;
    const cadence = autoPopupCadence.value;
    if (cadence === null) return true;
    const now = mockServerNow();
    return now >= catalogLoadedAt.value + cadence.delayMs
      && (cadence.nextEligibleAt === 0 || now >= cadence.nextEligibleAt);
  }

  /** Claimed, unused, still-valid vouchers — the user's redeemable wallet. */
  const claimedUnused = computed<VoucherDef[]>(() => {
    if (remoteApiEnabled) {
      // Pausing/deleting the offer stops new claims, not already granted rights.
      const now = mockServerNow();
      return remoteCatalog.value.filter((voucher) => voucher.grantStatus === "AVAILABLE"
        && (voucher.startAt === 0 || voucher.startAt <= now)
        && (voucher.endAt === 0 || voucher.endAt >= now));
    }
    const out: VoucherDef[] = [];
    for (const c of claimed.value) {
      if (c.usedAt != null) continue;
      const def = (remoteApiEnabled ? remoteCatalog.value.find((voucher) => voucher.id === c.id) : getVoucher(c.id));
      if (def && isVoucherValid(def)) out.push(def);
    }
    return out;
  });

  /** Claimed, unused, but now past their validity window — shown as expired in
   *  the My Rewards page. */
  const expiredVouchers = computed<VoucherDef[]>(() => {
    if (remoteApiEnabled) {
      const now = mockServerNow();
      return remoteCatalog.value.filter((voucher) => voucher.grantStatus === "EXPIRED"
        || voucher.grantStatus === "AVAILABLE" && voucher.endAt > 0 && voucher.endAt < now);
    }
    const out: VoucherDef[] = [];
    for (const c of claimed.value) {
      if (c.usedAt != null) continue;
      const def = (remoteApiEnabled ? remoteCatalog.value.find((voucher) => voucher.id === c.id) : getVoucher(c.id));
      if (def && !isVoucherValid(def)) out.push(def);
    }
    return out;
  });

  /** Whether any claim banner should advertise on `surface` (claimable vouchers
   *  targeting it). */
  function hasClaimableForSurface(surface: VoucherDef["claimSurfaces"][number]): boolean {
    return claimableVouchers.value.some((d) => voucherSupportsSurface(d, surface));
  }

  /**
   * Best redeemable voucher for a SKU at a given subtotal — the claimed-unused,
   * applicable voucher yielding the largest discount (> 0). null = none applies.
   * opts.stackWithTrial (FEAT-TRIAL02 checkout conversion mode): only vouchers
   * whose def.stackWithTrial is true participate — non-stackable ones neither
   * appear nor apply on a trial order (server re-validates the same rule).
   */
  function bestVoucherFor(
    skuId: string,
    subtotalUSD: number,
    opts?: { stackWithTrial?: boolean },
  ): VoucherMatch | null {
    let best: VoucherMatch | null = null;
    for (const def of claimedUnused.value) {
      if (opts?.stackWithTrial && !def.stackWithTrial) continue;
      if (!voucherAppliesToSku(def, skuId)) continue;
      const discountUSD = computeVoucherDiscount(def, subtotalUSD);
      if (discountUSD <= 0) continue;
      if (!best || discountUSD > best.discountUSD) best = { def, discountUSD };
    }
    return best;
  }

  return {
    claimed,
    bindAccount,
    isClaimed,
    isUsed,
    claim,
    claimRemote,
    claimFromSheet: claimRemote,
    retryClaimFromSheet,
    lastClaimRefusal: () => lastClaimRefusal,
    claimState,
    needsClaimRead,
    claimingVoucherId,
    markUsed, release,
    refreshRemote,
    retryRemoteRead,
    readBackRemote,
    readBackAfterPayment,
    revalidateRemote,
    retryNotBefore,
    markPopupSeen,
    claimableVouchers,
    autoPopupCadence,
    autoPopupDueNow,
    popupEvaluationReady,
    catalog,
    catalogReady,
    remoteStatus,
    remoteError,
    nonTransientCatalogFailure,
    remoteDenial,
    catalogLoadedAt,
    presentationOffers,
    presentationClaimable,
    claimedUnused,
    expiredVouchers,
    hasClaimableForSurface,
    bestVoucherFor,
  };
});
