import { invalidateBeforePassiveTabRead, passiveTabReadScope, runPassiveTabRead } from "@/lib/passive-tab-read";
import { defineStore } from "pinia";
import { ref, computed, onScopeDispose, shallowRef } from "vue";
import { normalizeAccountKey } from "@/store/account-cloud";
import { readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";
import {
  useGenesisConfig,
  ensureGenesisPublicSummary,
  readGenesisPublicSummary,
  readGenesisAccountSummary,
  tierForSold,
  genesisPurchaseBlock,
  genesisSecondaryBlock,
  GENESIS_TIERS_DEFAULT as GENESIS_TIERS,
  type GenesisTier,
} from "@/store/genesis-config";
import { genesisApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { createRemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { hasGenesisAuthorityForAccount } from "@/lib/genesis-auth-scope";
import { captureRuntimeRevision, isCurrentRuntimeRevision, subscribeRuntimeRevision, type RuntimeRevisionScope } from "@/api/order-api";
import { resolveRemoteGenesisPurchase } from "@/lib/genesis-remote-purchase";
import type { RemoteGenesisPurchaseFailure } from "@/lib/genesis-remote-purchase";
import { eligibilityReadError, readGenesisRemoteFacts } from "@/lib/genesis-remote-sync";
import { isHttpReadRateLimit, isReadAuthorizationDenial, isReadRefusal, isTransientReadFailure } from "@/lib/remote-read-failure";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { genesisHoldingId } from "@/lib/genesis-holding-id";
import { requireCryptoUuid } from "@/lib/secure-command-id";
import { parseGenesisListingPrice } from "@/lib/genesis-listing-price";
import { withGenesisCommandLock } from "@/lib/genesis-command-lock";
import { hydrateGenesisMarketCommands, type GenesisMarketCommand, type GenesisMarketOperation,
  type GenesisCommandOutcome } from "@/lib/genesis-market-command";
import type {
  GenesisAccountState,
  GenesisEmission,
  GenesisHolding,
  GenesisEligibility,
  GenesisMarketStats,
  GenesisPublicState,
  GenesisTransaction,
} from "@/api/genesis-api";

// 阶梯档位类型 + 默认值现定义在 genesis-config.ts(叶子,避免 TDZ 循环);
// re-export 兼容既有 import 方(canon-sentinel 改读 genesis-config,见 Step 5)。
export { GENESIS_TIERS, type GenesisTier };

/** Projection read state stays separate from the fact values: an empty list is
 * only a real empty market/account after its corresponding remote read is ready. */
export type GenesisRemoteReadState = "loading" | "ready" | "unavailable";

/**
 * Genesis Node 创世节点 — 高价稀缺 OG 席位（1000 限量）。
 *
 * 改造（分红延期 → 上所排放权益化，规格 FEAT-GEN-dividend-defer-emission）：
 *  - 定价：单一 $9,999 → 3 档阶梯，累计售出决定当前档，售罄硬跳价。
 *  - 收益：每日分红（挂平台交易量）→ NEX 协议排放，**上所后才开阀**（nexListed，
 *    fail-closed）；上所前只有「预留额度 + 排放优先权」，无 live 排放/无可领余额。
 *  - 排放：一次性空投 → vesting 曲线（TGE 解锁 + 线性 + 每 N 月减半）。
 *  所有值 backend-replaceable：nexListed/tier 价/排放曲线在真后台是 server-canonical，
 *  这里用可序列化 mock；运营可配对应 admin G4（G.genesis.*）。
 */

const TOTAL_SLOTS = 1000;

// 阶梯档位(GENESIS_TIERS)+ tierForSold 现在是运营可配的,单源在 genesis-config
// store(admin G4 `G.genesis.tiers`)。累计售出决定当前档,售罄硬跳价——派生逻辑
// 见下方 currentTier/unitPriceUSDT/tierRemaining,全部读 live config。

/** 上所后排放曲线。运营可配 → admin G4 `G.genesis.emissionCurve` / `airdropPct`。
 *  nominalPerNodeNEX = 每节点名义预留额度（NEX），展示为「预留额度」非保证死数。
 *  🔴 前低后高（back-loaded）:TGE 解锁一小部分,其余在 vesting 窗口内**早慢后快**释放——
 *  刻意延后负债 + 不在上所(M7-8)当口放大卖压（圆桌操盘手设计意图）。 */
export const GENESIS_EMISSION = {
  tgeUnlockPct: 0.1, // TGE 先释放 10%
  vestMonths: 18, // 上所后 vesting 窗口(月)
  backloadExp: 1.6, // 前低后高指数(>1 = 早期慢、后期快)
  nominalPerNodeNEX: 80_000,
} as const;

const MONTH_MS = 30 * 86400_000;

/** 上所后 vesting 累计释放比例（0..1，单调增）。t=0 → TGE 10%；其余 90% 在 vestMonths 内
 *  按 `t^backloadExp` 前低后高释放（早期慢、后期快），t=vestMonths 时释放完。 */
export function emissionReleasedFraction(monthsSinceListing: number): number {
  if (monthsSinceListing <= 0) return GENESIS_EMISSION.tgeUnlockPct;
  const t = Math.min(1, monthsSinceListing / GENESIS_EMISSION.vestMonths);
  return Math.min(1, GENESIS_EMISSION.tgeUnlockPct + (1 - GENESIS_EMISSION.tgeUnlockPct) * Math.pow(t, GENESIS_EMISSION.backloadExp));
}

/** 排放快照（server-canonical mock）。页面据此渲染上所后 NEX 计价收益。 */
export interface EmissionSnapshot {
  pctReleased: number; // 0..1
  emittedNEX: number;
  lockedNEX: number;
  nextReleaseAt: number; // ms epoch
  monthsSinceListing: number;
}

/** 当前创世认购资格策略。生产环境只接受服务端投影；此对象仅供 5174/离线演示镜像。 */
export interface GenesisEligibilityPolicy {
  enabled: boolean;
  maxPerUser: number;
  minAccountAgeDays: number;
}
export const GENESIS_ELIGIBILITY_POLICY: GenesisEligibilityPolicy = Object.freeze({
  enabled: true,
  maxPerUser: 5,
  minAccountAgeDays: 0,
});

export interface GenesisEligibilityContext {
  accountAgeDays: number;
  myOwned: number;
}

export interface GenesisGateResult {
  eligible: boolean;
  reasons: string[];
  capReached: boolean;
  capRemaining: number;
}

/** 新策略的离线镜像求值；生产环境始终以 GET /api/genesis/eligibility 为准。 */
export function evaluateGenesisSalePolicy(
  policy: GenesisEligibilityPolicy,
  ctx: GenesisEligibilityContext,
): GenesisGateResult {
  const ageEligible = Number.isFinite(ctx.accountAgeDays)
    && ctx.accountAgeDays >= policy.minAccountAgeDays;
  const eligible = policy.enabled === false || ageEligible;
  const capRemaining = Math.max(0, policy.maxPerUser - ctx.myOwned);
  return {
    eligible,
    reasons: eligible ? [] : ["ACCOUNT_AGE_REQUIRED"],
    capReached: capRemaining <= 0,
    capRemaining,
  };
}

/** A user's active secondary-market listing */
export interface MyListing {
  tokenId: string | number;
  askPriceUSDT: number;
  listedAt: number;
}

/** 全平台市场态(账号无关,设备共享):售出进度 + 上所信号。 */
interface GenesisGlobalData {
  soldSlots: number;
  /** 全平台一次性上所信号（server-canonical mock）。fail-closed：默认 false = 上所前。 */
  nexListed: boolean;
  nexListedAt: number | null;
}

/** 用户持仓片(per-account 行,随账号走;P2-8 设备级泄漏修复)。 */
interface GenesisUserData {
  myOwned: number;
  ownedTokenIds: Array<string | number>;
  myListings: MyListing[];
  idempotencyKeys?: Record<string, string>;
  marketCommands?: Record<string, GenesisMarketCommand>;
}

const STORAGE_KEY = "nexgrid-genesis"; // 仅全平台片
const ACCOUNTS_KEY = "nexgrid-genesis-accounts-v1"; // { [accountKey]: GenesisUserData }

function globalDefaults(): GenesisGlobalData {
  return {
    soldSlots: 847, // 启动状态 → 当前处 T2 尾盘档
    nexListed: false, // fail-closed：未上所，排放未开阀
    nexListedAt: null,
  };
}

function userDefaults(): GenesisUserData {
  return { myOwned: 0, ownedTokenIds: [], myListings: [], idempotencyKeys: {} };
}

// 旧全局键里的存量 myOwned/ownedTokenIds/myListings 不迁移:设备级数据无账号
// 归属,迁给任何账号都是臆断(mock 可重建);下次 persist 全局片时自然清除。
function hydrateGlobal(): GenesisGlobalData {
  try {
    const s = uni.getStorageSync(STORAGE_KEY) as Partial<GenesisGlobalData> | "";
    if (s && typeof s === "object" && typeof s.soldSlots === "number") {
      return {
        soldSlots: s.soldSlots,
        // fail-closed：老 schema 无 nexListed → 视为未上所。
        nexListed: s.nexListed === true,
        nexListedAt: typeof s.nexListedAt === "number" ? s.nexListedAt : null,
      };
    }
  } catch {
    // first run
  }
  return globalDefaults();
}

function hydrateUser(accountKey: string, soldSlots: number): GenesisUserData {
  const row = readAccountRow<Partial<GenesisUserData>>(ACCOUNTS_KEY, accountKey);
  if (!row || typeof row.myOwned !== "number") return userDefaults();
  const owned = row.myOwned;
  const ids = Array.isArray(row.ownedTokenIds) ? [...row.ownedTokenIds] : [];
  // Backfill missing token IDs (partial/seeded rows) so owned nodes still
  // render in Mine — sequential IDs from the soldSlots range.
  for (let i = ids.length; i < owned; i++) {
    ids.push(soldSlots - (owned - i - 1));
  }
  return {
    myOwned: owned,
    ownedTokenIds: ids,
    myListings: Array.isArray(row.myListings) ? row.myListings : [],
    idempotencyKeys: row.idempotencyKeys && typeof row.idempotencyKeys === "object"
      ? { ...row.idempotencyKeys } : {},
    marketCommands: row.marketCommands,
  };
}

function remoteDefaults(): GenesisGlobalData {
  // Remote mode starts unknown, never with the mock's seeded 847 slots.
  return { soldSlots: 0, nexListed: false, nexListedAt: null };
}

function purchaseIntentScope(accountKey: string, n: number, tokenIds?: number[]): string {
  return `${accountKey}|purchase|${n}|${(tokenIds ?? []).join(",")}`;
}

function purchasePriceScope(intentScope: string): string {
  return `${intentScope}|price`;
}

export function claimGenesisPurchaseIntent(
  keys: Record<string, string>,
  accountKey: string,
  n: number,
  tokenIds?: number[],
): { key: string; keys: Record<string, string> } | null {
  const pendingScope = purchaseIntentScope(accountKey, n, tokenIds);
  const pending = keys[pendingScope];
  if (pending) return { key: pending, keys: { ...keys } };

  // Independent devices can confirm different purchases for the same account.
  let key: string;
  try { key = `genesis-purchase:${requireCryptoUuid()}`; } catch { return null; }
  return {
    key,
    keys: { ...keys, [pendingScope]: key },
  };
}

export function retireGenesisPurchaseIntent(
  keys: Record<string, string>,
  accountKey: string,
  n: number,
  tokenIds?: number[],
): Record<string, string> {
  const pendingScope = purchaseIntentScope(accountKey, n, tokenIds);
  if (!(pendingScope in keys)) return { ...keys };
  const next = { ...keys };
  delete next[pendingScope];
  delete next[purchasePriceScope(pendingScope)];
  return next;
}

import { createGenesisActivityPager } from "@/lib/genesis-activity-pager";

export const useGenesis = defineStore("genesis", () => {
  const cfg = useGenesisConfig(); // 单向读配置(档位定价);同 free-trial→trial-config 先例
  const initGlobal = remoteApiEnabled ? remoteDefaults() : hydrateGlobal();
  // 账号维度。boot 期与 app store 同款落 "default";账号确定后由
  // lib/account-scope 的 rebindAccountScopedStores 统一重绑(P-031 store 不互 import)。
  let boundKey = "default";
  const initUser = remoteApiEnabled ? userDefaults() : hydrateUser(boundKey, initGlobal.soldSlots);
  const totalSlots = ref(remoteApiEnabled ? 0 : TOTAL_SLOTS);
  const soldSlots = ref(initGlobal.soldSlots);
  // A numeric zero is a valid server fact. Keep its availability separately so
  // pages never present the remote bootstrap/failure sentinel as a sale count.
  const remoteSupplyKnown = ref(!remoteApiEnabled);
  const myOwned = ref(initUser.myOwned);
  const ownedTokenIds = ref<Array<string | number>>(initUser.ownedTokenIds);
  const myListings = ref<MyListing[]>(initUser.myListings);
  const nexListed = ref(initGlobal.nexListed);
  const nexListedAt = ref<number | null>(initGlobal.nexListedAt);
  const lastTickTs = ref(0);
  const holdingNoByTokenId = ref<Record<string, string>>({});
  const listingNoByTokenId = ref<Record<string, string>>({});
  const remoteListings = ref<Array<{ tokenId: string; holdingNo: string; priceUSDT: number; seller: string; listedAt: number }>>([]);
  const activityPager = createGenesisActivityPager((cursor) => genesisApi.transactionPage(cursor));
  const remoteTransactions = computed(() => activityPager.state.items);
  const orderPager = createGenesisActivityPager((cursor) => genesisApi.orderPage(cursor));
  const orderAsOf = ref<number | null>(null);
  const orderLoading = ref(false);
  const orderError = shallowRef<unknown>();
  const orderDenial = shallowRef<unknown>();
  const orderFailed = computed(() => !orderDenial.value && isTransientReadFailure(orderError.value));
  const receiptOrders = ref(new Map<string, GenesisTransaction>());
  let orderRead: Promise<boolean> | null = null;
  const accountSummaryFailure = shallowRef<unknown>();
  const remoteOrders = computed(() => {
    if (orderDenial.value) return [];
    const byId = new Map(receiptOrders.value);
    for (const row of orderPager.state.items) byId.set(row.orderNo, row);
    return [...byId.values()];
  });
  const remoteMarketStats = ref<GenesisMarketStats>({
    floorUsdt: null, volume24hUsdt: null, owners: null, floorDeltaPct: null, lastSaleUsdt: null,
  });
  // The active series projects this rate from the same canonical source that settles trades.
  // Null means the public projection is unavailable; pages must not replace it with 0%.
  const remoteRoyaltyPct = ref<number | null>(null);
  const remoteEligibility = ref<GenesisEligibility | null>(null);
  const remoteEligibilityError = ref<string | null>(null);
  const remoteEligibilityDenial = shallowRef<unknown>();
  const remoteEligibilityReadFailed = ref(false);
  const remoteEligibilityAuthorized = ref(false);
  const remoteHolderEligibility = ref<GenesisEligibility | null>(null);
  let eligibilityRead: { owner: string; promise: Promise<boolean> } | null = null;
  const remotePublicError = ref<string | null>(null);
  const remotePublicReadState = ref<GenesisRemoteReadState>(remoteApiEnabled ? "loading" : "ready");
  const remoteAccountReadState = ref<GenesisRemoteReadState>(remoteApiEnabled ? "loading" : "ready");
  const remoteHalted = ref(remoteApiEnabled);
  const remoteHoldings = ref<GenesisHolding[]>([]);
  const emissionPager = createGenesisActivityPager((cursor) => genesisApi.emissionPage(cursor), (item) => `${item.batchNo}:${item.holdingNo}`);
  const remoteEmissions = computed(() => emissionPager.state.items);
  const emissionLoading = ref(false);
  const emissionAsOf = ref<number | null>(null);
  const emissionError = shallowRef<unknown>();
  const emissionDenied = computed(() => isReadAuthorizationDenial(emissionError.value));
  const emissionReadFailed = computed(() => isTransientReadFailure(emissionError.value));
  let emissionRead: Promise<boolean> | null = null;
  const remoteEmissionTotals = ref<GenesisAccountState["emissionTotals"]>(null);
  const intentKeys = ref<Record<string, string>>(initUser.idempotencyKeys ?? {});
  const marketCommands = ref<Record<string, GenesisMarketCommand>>({});
  let marketJournalReady = true;
  const marketLocks = new Map<string, symbol>();
  const remoteSecondaryCommandProtocol = ref(0);
  const remoteAccountEpoch = createRemoteAccountEpoch(boundKey);
  let remoteReadGeneration = 0;
  let remotePending: { scope: string; promise: Promise<boolean> } | null = null;
  let summaryReadGeneration = 0;
  // Read-only success evidence for consumers; never a command capability.
  const remotePublicSuccessRevision = ref(0);
  const remoteAccountSuccessRevision = ref(0);
  const remotePublicSuccessScope = ref<RemoteAccountRequest | null>(null);
  const remoteAccountSuccessScope = ref<RemoteAccountRequest | null>(null);

  function clearOrderHistory(denial?: unknown) {
    orderRead = null;
    orderAsOf.value = null;
    orderLoading.value = false;
    orderError.value = undefined;
    orderDenial.value = denial;
    if (denial === undefined) receiptOrders.value.clear();
    orderPager.reset([], null);
  }

  onScopeDispose(subscribeRuntimeRevision((_scope, reason) => {
    if (reason === "authority") {
      clearEligibility();
      clearOrderHistory();
      clearEmissionHistory();
      accountSummaryFailure.value = undefined;
    }
  }));

  function loadMoreGenesisOrders() {
    if (orderDenial.value) return;
    return orderPager.more(cause => {
      // Revoking the source also invalidates any first page that was already in flight.
      if (isReadAuthorizationDenial(cause)) clearOrderHistory(cause);
    });
  }

  function refreshOrders(recoverDenied = false): Promise<boolean> {
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !foregroundReadAllowed()
      || (orderDenial.value && !recoverDenied) || Date.now() < genesisApi.orderRetryNotBefore()) return Promise.resolve(false);
    if (orderRead) return orderRead;
    const current = remoteAccountEpoch.snapshot();
    const sessionGuard = sessionVault.read()?.user.userId;
    orderLoading.value = true;
    const sameOwner = () => orderRead === read && remoteAccountEpoch.isCurrent(current)
      && sessionVault.read()?.user.userId === sessionGuard;
    const read = genesisApi.orderPage(undefined).then(page => {
      if (!sameOwner()) return false;
      orderPager.reset(page.items, page.nextCursor);
      for (const row of page.items) receiptOrders.value.delete(row.orderNo);
      orderAsOf.value = Date.now();
      orderError.value = undefined;
      orderDenial.value = undefined;
      return true;
    }).catch(cause => {
      if (!sameOwner()) return false;
      if (isReadAuthorizationDenial(cause) || !isTransientReadFailure(cause)) {
        orderAsOf.value = null;
        orderPager.reset([], null);
      }
      if (isReadAuthorizationDenial(cause)) orderDenial.value = cause;
      if (!orderDenial.value) orderError.value = cause;
      throw cause;
    }).finally(() => {
      if (orderRead !== read) return;
      orderRead = null;
      orderLoading.value = false;
    });
    orderRead = read;
    return read;
  }

  function clearEmissionHistory(cause?: unknown) {
    emissionRead = null;
    emissionLoading.value = false;
    emissionAsOf.value = null;
    emissionError.value = cause;
    emissionPager.reset([], null);
  }

  function loadMoreEmissions() {
    if (emissionDenied.value || emissionLoading.value) return;
    return emissionPager.more(cause => {
      if (isReadAuthorizationDenial(cause)) clearEmissionHistory(cause);
    });
  }

  function refreshEmissions(recoverDenied = false): Promise<boolean> {
    if (!remoteApiEnabled || !protectedReadReady(boundKey) || !foregroundReadAllowed()
      || (emissionDenied.value && !recoverDenied)
      || Date.now() < genesisApi.emissionRetryNotBefore()) return Promise.resolve(false);
    if (emissionRead) return emissionRead;
    const owner = remoteAccountEpoch.snapshot();
    const sameOwner = () => emissionRead === read && remoteAccountEpoch.isCurrent(owner)
      && hasGenesisAuthorityForAccount(sessionVault.read(), owner.accountKey);
    const read = genesisApi.emissionPage().then(page => {
      if (!sameOwner()) return false;
      emissionPager.reset(page.items, page.nextCursor);
      emissionAsOf.value = Date.now();
      emissionError.value = undefined;
      return true;
    }).catch(cause => {
      if (!sameOwner()) return false;
      if (emissionDenied.value && !isReadAuthorizationDenial(cause)) throw cause;
      emissionError.value = cause;
      if (!emissionReadFailed.value) {
        emissionAsOf.value = null;
        emissionPager.reset([], null);
      }
      throw cause;
    }).finally(() => {
      if (emissionRead !== read) return;
      emissionRead = null;
      emissionLoading.value = false;
    });
    emissionRead = read;
    emissionLoading.value = true;
    return read;
  }

  function recordOrderReceipt(state: GenesisAccountState, orderNo: string | undefined, orderType: GenesisTransaction["orderType"]) {
    if (!orderNo) return;
    const row = state.orders.find(order => order.orderNo === orderNo && order.orderType === orderType);
    if (row) receiptOrders.value.set(orderNo, row);
  }

  const tokenIdFor = genesisHoldingId;

  function applyPublicState(state: GenesisPublicState): void {
    remotePublicSuccessRevision.value++;
    remotePublicSuccessScope.value = remoteAccountEpoch.snapshot();
    remotePublicError.value = null;
    remoteSecondaryCommandProtocol.value = state.secondaryCommandProtocol === 2 ? 2 : 0;
    remotePublicReadState.value = "ready";
    totalSlots.value = state.series.totalSupply;
    soldSlots.value = state.series.soldSupply;
    remoteSupplyKnown.value = true;
    nexListed.value = state.emissionOpen;
    activityPager.reset(state.transactions, state.transactionsNextCursor ?? null);
    remoteMarketStats.value = state.marketStats;
    remoteRoyaltyPct.value = state.series.royaltyPct;
    remoteHalted.value = state.halted;
    const listingMap: Record<string, string> = Object.create(null);
    remoteListings.value = state.listings.map((listing) => {
      const tokenId = tokenIdFor(listing.holdingNo);
      listingMap[tokenId] = listing.holdingNo;
      return { tokenId, holdingNo: listing.holdingNo, priceUSDT: listing.askPriceUsdt, seller: listing.seller, listedAt: listing.listedAt };
    });
    listingNoByTokenId.value = listingMap;
  }

  function applyAccountState(state: GenesisAccountState): void {
    accountSummaryFailure.value = undefined;
    remoteAccountSuccessRevision.value++;
    remoteAccountSuccessScope.value = remoteAccountEpoch.snapshot();
    remoteAccountReadState.value = "ready";
    // Account responses are canonical development/production facts. Supply is
    // still owned by GET /api/genesis/state; account reads cannot replace it.
    const holdingMap: Record<string, string> = Object.create(null);
    remoteRoyaltyPct.value = state.series?.royaltyPct ?? null;
    const ids = state.holdings.map((holding) => {
      const tokenId = tokenIdFor(holding.holdingNo);
      holdingMap[tokenId] = holding.holdingNo;
      return tokenId;
    });
    holdingNoByTokenId.value = holdingMap;
    remoteHoldings.value = [...state.holdings];
    remoteEmissionTotals.value = state.emissionTotals ?? null;
    ownedTokenIds.value = ids;
    myOwned.value = ids.length;
    remoteHolderEligibility.value = state.eligibility;
    myListings.value = state.holdings
      .filter((holding) => holding.status === "LISTED" && holding.listingPriceUsdt !== null)
      .map((holding) => ({ tokenId: tokenIdFor(holding.holdingNo), askPriceUSDT: holding.listingPriceUsdt!, listedAt: holding.listedAt ?? Date.now() }));
  }

  function recheckEligibilityAfterPurchase() {
    if (remoteEligibilityDenial.value) return;
    eligibilityRead = null;
    remoteEligibilityAuthorized.value = false;
    remoteEligibilityReadFailed.value = true;
    void refreshEligibility();
  }

  /** A successful mutation response is the canonical committed receipt. Apply
   * both its account facts and supply before any later readback can fail. */
  function applyCommittedPurchaseReceipt(state: GenesisAccountState): void {
    if (state.series) {
      totalSlots.value = state.series.totalSupply;
      soldSlots.value = state.series.soldSupply;
    }
    applyAccountState(state);
    recheckEligibilityAfterPurchase();
    recordOrderReceipt(state, state.billNo, "PRIMARY");
  }

  function applySecondaryCommandReceipt(state: GenesisAccountState, operation: GenesisMarketOperation, request: RemoteAccountRequest, runScope: RuntimeRevisionScope): void {
    // Invalidate older reads before applying the committed account receipt.
    // Only market facts need refreshing: a failed GET must not erase the
    // holding/listing that the successful command has just confirmed.
    const generation = ++remoteReadGeneration;
    applyAccountState(state);
    if (operation === "buy") {
      recheckEligibilityAfterPurchase();
      recordOrderReceipt(state, state.tradeOrderNo, "SECONDARY");
    }
    remotePublicReadState.value = "loading";
    void genesisApi.state(readGenesisPublicSummary).then((publicState) => {
      if (generation === remoteReadGeneration && remoteScopeCurrent(request, runScope)) applyPublicState(publicState);
    }).catch(() => {
      if (generation === remoteReadGeneration && remoteScopeCurrent(request, runScope)) clearRemotePublicFacts();
    });
  }

  function clearRemoteAccountFacts(failure?: unknown): void {
    accountSummaryFailure.value = failure;
    remoteAccountReadState.value = "unavailable";
    remoteHoldings.value = [];
    remoteEmissionTotals.value = null;
    holdingNoByTokenId.value = {};
    ownedTokenIds.value = [];
    myListings.value = [];
    myOwned.value = 0;
    remoteHolderEligibility.value = null;
  }

  function clearRemotePublicFacts(): void {
    remotePublicError.value = null;
    remoteSecondaryCommandProtocol.value = 0;
    remotePublicReadState.value = "unavailable";
    // Zero means the public supply is unknown. Do not render the local 1,000-slot
    // fallback as if it were a server fact after a failed public-state hydrate.
    totalSlots.value = 0;
    soldSlots.value = 0;
    remoteSupplyKnown.value = false;
    nexListed.value = false;
    nexListedAt.value = null;
    remoteListings.value = [];
    activityPager.reset([], null);
    listingNoByTokenId.value = {};
    remoteHalted.value = true;
    remoteMarketStats.value = { floorUsdt: null, volume24hUsdt: null, owners: null, floorDeltaPct: null, lastSaleUsdt: null };
    remoteRoyaltyPct.value = null;
  }

  function clearRemoteFacts(accountFailure?: unknown): void {
    clearRemotePublicFacts();
    clearRemoteAccountFacts(accountFailure);
  }

  function remoteScopeCurrent(request: RemoteAccountRequest, runScope: RuntimeRevisionScope): boolean {
    return remoteAccountEpoch.isCurrent(request) && isCurrentRuntimeRevision(runScope);
  }

  function refreshEligibility(recoverDenied = false): Promise<boolean> {
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const hasAuthority = () => hasGenesisAuthorityForAccount(sessionVault.read(), boundKey);
    if (!remoteApiEnabled || !hasAuthority() || !foregroundReadAllowed()
      || remoteEligibilityDenial.value && !recoverDenied
      || Date.now() < genesisApi.eligibilityRetryNotBefore()) return Promise.resolve(false);
    const owner = JSON.stringify([request.accountKey, request.epoch, runScope.epoch]);
    if (eligibilityRead?.owner === owner) return eligibilityRead.promise;
    const current = () => eligibilityRead?.promise === promise && remoteScopeCurrent(request, runScope) && hasAuthority();
    const promise = genesisApi.eligibility().then(eligibility => {
      if (!current()) return false;
      remoteEligibility.value = eligibility;
      remoteEligibilityError.value = null;
      remoteEligibilityDenial.value = undefined;
      remoteEligibilityReadFailed.value = false;
      remoteEligibilityAuthorized.value = true;
      return true;
    }).catch(cause => {
      if (!current()) return false;
      remoteEligibilityAuthorized.value = false;
      if (isReadAuthorizationDenial(cause)) {
        remoteEligibilityDenial.value = cause;
        remoteEligibility.value = null;
      } else if (!remoteEligibilityDenial.value && !isTransientReadFailure(cause)) {
        remoteEligibility.value = null;
      }
      if (!remoteEligibilityDenial.value || isReadAuthorizationDenial(cause)) {
        remoteEligibilityError.value = eligibilityReadError(cause);
      }
      remoteEligibilityReadFailed.value = !remoteEligibilityDenial.value
        && isTransientReadFailure(cause) && remoteEligibilityError.value !== "GENESIS_SERIES_UNAVAILABLE";
      return true;
    }).finally(() => {
      if (eligibilityRead?.promise === promise) eligibilityRead = null;
    });
    eligibilityRead = { owner, promise };
    return promise;
  }

  function clearEligibility() {
    eligibilityRead = null;
    remoteEligibility.value = null;
    remoteEligibilityError.value = null;
    remoteEligibilityDenial.value = undefined;
    remoteEligibilityReadFailed.value = false;
    remoteEligibilityAuthorized.value = false;
  }

  function syncRemote(
    request: RemoteAccountRequest = remoteAccountEpoch.snapshot(),
    runScope: RuntimeRevisionScope = captureRuntimeRevision(),
  ): Promise<boolean> {
    if (!remoteApiEnabled) return Promise.resolve(true);
    if (!remoteScopeCurrent(request, runScope)) return Promise.resolve(false);
    const hasAuthority = hasGenesisAuthorityForAccount(sessionVault.read(), boundKey);
    if (hasAuthority) void refreshEligibility();
    else clearEligibility();
    const readScope = passiveTabReadScope();
    const owner = JSON.stringify([readScope, request.accountKey, request.epoch, runScope.epoch]);
    if (remotePending?.scope === owner) return remotePending.promise;
    invalidateBeforePassiveTabRead("genesis-state");
    summaryReadGeneration++;
    const readGeneration = ++remoteReadGeneration;
    remotePublicReadState.value = "loading";
    remoteAccountReadState.value = "loading";
    activityPager.reset(activityPager.state.items, null);
    // Public supply/market facts are readable without a user session. The
    // orchestrator independently fences protected account/eligibility reads
    // by bearer authority and account/RunID epoch.
    const promise = readGenesisRemoteFacts({
      ...genesisApi,
      state: () => genesisApi.state(readGenesisPublicSummary),
      account: () => isHttpReadRateLimit(accountSummaryFailure.value) && Date.now() < genesisApi.accountSummaryRetryNotBefore()
        ? Promise.reject(accountSummaryFailure.value) : readGenesisAccountSummary(),
    }, {
      hasAuthority: () => hasGenesisAuthorityForAccount(sessionVault.read(), boundKey),
      isCurrent: () => readGeneration === remoteReadGeneration && remoteScopeCurrent(request, runScope) && readScope === passiveTabReadScope(),
      clear: clearRemoteFacts,
      clearPublic: clearRemotePublicFacts,
      clearAccount: clearRemoteAccountFacts,
      applyPublicError: (reason) => { remotePublicError.value = reason; },
      applyPublicState,
      applyAccount: applyAccountState,
    }).then(loaded => {
      if (readGeneration === remoteReadGeneration && remoteScopeCurrent(request, runScope) && readScope === passiveTabReadScope()) {
        if (remotePublicReadState.value === "loading") remotePublicReadState.value = "unavailable";
        if (remoteAccountReadState.value === "loading") remoteAccountReadState.value = "unavailable";
      }
      return loaded;
    });
    if (hasAuthority) void refreshOrders().catch(() => {});
    else clearEmissionHistory();
    // Wait for the independent emissions read for this refresh without letting
    // its outcome decide whether the summary or public facts were confirmed.
    const emissions = hasAuthority ? refreshEmissions().catch(() => false) : Promise.resolve(false);
    const refresh = Promise.all([promise, emissions]).then(([loaded]) => loaded).finally(() => {
      if (remotePending?.promise === refresh) remotePending = null;
    });
    remotePending = { scope: owner, promise: refresh };
    return refresh;
  }

  function ensureSummary(): Promise<boolean> {
    return runPassiveTabRead("genesis-summary", async () => {
      if (!remoteApiEnabled) return true;
      const request = remoteAccountEpoch.snapshot();
      const runScope = captureRuntimeRevision();
      const readScope = passiveTabReadScope();
      const owner = JSON.stringify([readScope, request.accountKey, request.epoch, runScope.epoch]);
      if (remotePending?.scope === owner) return remotePending.promise;
      const generation = ++summaryReadGeneration;
      const hasAccount = hasGenesisAuthorityForAccount(sessionVault.read(), boundKey);
      const [publicResult, accountResult] = await Promise.allSettled([
        ensureGenesisPublicSummary(),
        hasAccount ? runPassiveTabRead("genesis-account-summary", readGenesisAccountSummary, runScope) : Promise.resolve(null),
      ]);
      if (generation !== summaryReadGeneration || !remoteScopeCurrent(request, runScope) || readScope !== passiveTabReadScope()) return false;
      // These are display summaries only. Full read states, success evidence,
      // qualification and every history page remain owned by syncRemote.
      if (publicResult.status === "fulfilled") {
        totalSlots.value = publicResult.value.series.totalSupply;
        soldSlots.value = publicResult.value.series.soldSupply;
        remoteSupplyKnown.value = true;
      } else if (!isTransientReadFailure(publicResult.reason)) remoteSupplyKnown.value = false;
      if (accountResult.status === "fulfilled") myOwned.value = accountResult.value?.holdings.length ?? 0;
      else if (!isTransientReadFailure(accountResult.reason)) myOwned.value = 0;
      return publicResult.status === "fulfilled" && accountResult.status === "fulfilled";
    }, captureRuntimeRevision());
  }

  let commandStorageOwned = false;

  function reloadCommandJournal(): boolean {
    try {
      const table = uni.getStorageSync(ACCOUNTS_KEY);
      if (table && (typeof table !== "object" || Array.isArray(table))) throw new Error("GENESIS_COMMAND_JOURNAL_INVALID");
      const row = table?.[boundKey] as Partial<GenesisUserData> | undefined;
      if (row && (typeof row !== "object" || Array.isArray(row))) throw new Error("GENESIS_COMMAND_JOURNAL_INVALID");
      const keys = row?.idempotencyKeys ?? {};
      if (typeof keys !== "object" || Array.isArray(keys)
        || Object.values(keys).some((key) => typeof key !== "string")) throw new Error("GENESIS_COMMAND_JOURNAL_INVALID");
      const commands = hydrateGenesisMarketCommands(row?.marketCommands, keys, boundKey);
      // A failed terminal-marker write is still known in this context. Keep it
      // only while the corresponding durable pending record still exists.
      for (const [id, command] of Object.entries(commands)) {
        const known = marketCommands.value[id];
        if (known?.state === "confirmed" && known.key === command.key
          && known.operation === command.operation && known.holdingNo === command.holdingNo
          && known.priceUsdt === command.priceUsdt) commands[id] = { ...command, state: "confirmed" };
      }
      intentKeys.value = { ...keys };
      marketCommands.value = commands;
      marketJournalReady = true;
      return true;
    } catch {
      marketJournalReady = false;
      return false;
    }
  }

  function persist(): boolean {
    if (!marketJournalReady || (remoteApiEnabled && !commandStorageOwned)) return false;
    try {
      uni.setStorageSync(STORAGE_KEY, {
        soldSlots: soldSlots.value,
        nexListed: nexListed.value,
        nexListedAt: nexListedAt.value,
      });
    } catch {
      // storage unavailable
    }
    return writeAccountRow<GenesisUserData>(ACCOUNTS_KEY, boundKey, {
      myOwned: myOwned.value,
      ownedTokenIds: ownedTokenIds.value,
      myListings: myListings.value,
      idempotencyKeys: intentKeys.value,
      marketCommands: marketCommands.value,
    });
  }

  /** 账号切换重绑:装载该账号的持仓行,全平台片顺带刷新(多端可能已推进)。
   *  业务变更处处即时 persist,旧账号无需先落盘。 */
  function bindAccount(rawAccountKey: string) {
    boundKey = normalizeAccountKey(rawAccountKey);
    if (remoteApiEnabled) {
      remoteAccountEpoch.bind(boundKey);
      clearEligibility();
      clearOrderHistory();
      clearEmissionHistory();
      const hydrated = hydrateUser(boundKey, 0);
      intentKeys.value = hydrated.idempotencyKeys ?? {};
      marketLocks.clear();
      try {
        marketCommands.value = hydrateGenesisMarketCommands(hydrated.marketCommands, intentKeys.value, boundKey);
        marketJournalReady = true;
      } catch {
        marketJournalReady = false;
        marketCommands.value = {};
      }
      clearRemoteFacts();
      return;
    }
    const g = hydrateGlobal();
    soldSlots.value = g.soldSlots;
    nexListed.value = g.nexListed;
    nexListedAt.value = g.nexListedAt;
    const u = hydrateUser(boundKey, g.soldSlots);
    myOwned.value = u.myOwned;
    ownedTokenIds.value = u.ownedTokenIds;
    myListings.value = u.myListings;
    intentKeys.value = u.idempotencyKeys ?? {};
    void syncRemote();
  }

  function remaining() {
    return Math.max(0, totalSlots.value - soldSlots.value);
  }
  function soldPct() {
    return totalSlots.value > 0 ? soldSlots.value / totalSlots.value : 0;
  }

  // ── 阶梯定价（单源派生，售罄硬跳价；档位读 live config，运营 G4 可配）──
  const currentTier = computed(() => tierForSold(cfg.config.tiers, soldSlots.value));
  /** 当前档单价。兼容旧读法 `genesis.unitPriceUSDT`（原为固定 $9,999，现随档位）。 */
  const unitPriceUSDT = computed(() => currentTier.value.priceUSDT);
  /** 某档剩余席位（售罄档 = 0）。 */
  function tierRemaining(id: GenesisTier["id"]): number {
    const tier = cfg.config.tiers.find((t) => t.id === id);
    if (!tier) return 0;
    return Math.max(0, tier.to - Math.max(tier.from, soldSlots.value));
  }

  // ── 上所开阀门（全平台一次性事件；fail-closed）──
  /** 派生门：仅 nexListed === true 才开；脏/未知数据默认不开（不误显 live 排放）。 */
  const dividendsOpen = computed(() => nexListed.value === true);
  /**
   * 翻转上所信号。真后台为 server-canonical（GET /api/config/genesis），此处 mock。
   * 幂等记录首次上所时间锚，排放 vesting 从此刻起算。
   */
  function setNexListed(v: boolean) {
    if (remoteApiEnabled) return;
    nexListed.value = v;
    if (v && nexListedAt.value == null) nexListedAt.value = Date.now();
    if (!v) nexListedAt.value = null;
    persist();
  }

  // ── 排放快照（上所后；backend-replaceable mock）──
  function emissionSnapshot(): EmissionSnapshot {
    const listedAt = nexListedAt.value;
    const months = dividendsOpen.value && listedAt != null ? Math.max(0, (Date.now() - listedAt) / MONTH_MS) : 0;
    const pct = dividendsOpen.value ? emissionReleasedFraction(months) : 0;
    const nominal = myOwned.value * GENESIS_EMISSION.nominalPerNodeNEX;
    const emitted = nominal * pct;
    const nextRelease = listedAt != null ? listedAt + (Math.floor(months) + 1) * MONTH_MS : Date.now() + MONTH_MS;
    return {
      pctReleased: pct,
      emittedNEX: emitted,
      lockedNEX: nominal - emitted,
      nextReleaseAt: nextRelease,
      monthsSinceListing: months,
    };
  }
  /** 每节点名义预留额度（NEX）—— 展示为「预留额度」，非保证。 */
  function reservedAllocationNEX() {
    return myOwned.value * GENESIS_EMISSION.nominalPerNodeNEX;
  }

  // Keep the original payload with the pending key, even when refreshed market
  // facts have a different price. Older keys have only a quantity to replay.
  const pendingPurchase = computed(() => {
    const prefix = `${boundKey}|purchase|`;
    const keys = intentKeys.value;
    for (const [scope, key] of Object.entries(keys)) {
      if (!scope.startsWith(prefix) || scope.endsWith("|price")) continue;
      const [n, ids] = scope.slice(prefix.length).split("|");
      const price = keys[purchasePriceScope(scope)];
      return { key, quantity: Number(n), tokenIds: ids ? ids.split(",").map(Number) : undefined,
        expectedPriceUsdt: price === undefined ? null : Number(price) };
    }
    return null;
  });

  function purchaseIdempotencyKey(n: number, expectedPriceUsdt: number, tokenIds?: number[]): string | null {
    const previous = intentKeys.value;
    const claimed = claimGenesisPurchaseIntent(previous, boundKey, n, tokenIds);
    if (!claimed) return null;
    const scope = purchaseIntentScope(boundKey, n, tokenIds);
    intentKeys.value = { ...claimed.keys, [purchasePriceScope(scope)]: String(expectedPriceUsdt) };
    if (persist()) return claimed.key;
    intentKeys.value = previous;
    return null;
  }

  async function refreshPurchasePrice(): Promise<number | null> {
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const state = await readGenesisPublicSummary(true).catch(() => null);
    if (!remoteScopeCurrent(request, runScope) || !state?.tradeAvailable
        || state.marketOpenState !== "open" || state.halted || !state.sale.open
        || state.series.soldSupply >= state.series.totalSupply) return null;
    return tierForSold(state.tiers, state.series.soldSupply).priceUSDT;
  }
  /** 清除已结束的请求，保留账号行里的其他记录。 */
  function clearPurchaseIntent(n: number, tokenIds?: number[]): boolean {
    const previous = intentKeys.value;
    intentKeys.value = retireGenesisPurchaseIntent(previous, boundKey, n, tokenIds);
    if (persist()) return true;
    intentKeys.value = previous;
    return false;
  }

  function claimMarketCommand(operation: GenesisMarketOperation, holdingNo: string, priceUsdt: number | null): GenesisMarketCommand | null {
    const previousKeys = intentKeys.value;
    const previousCommands = marketCommands.value;
    const sequenceScope = `${boundKey}|market-command-sequence`;
    const stored = previousKeys[sequenceScope];
    const sequence = stored === undefined ? 0 : /^\d+$/.test(stored) ? Number(stored) : NaN;
    if (!Number.isSafeInteger(sequence) || sequence >= Number.MAX_SAFE_INTEGER) return null;
    const namespaceScope = `${boundKey}|market-command-namespace`;
    const namespace = previousKeys[namespaceScope] || requireCryptoUuid();
    const key = `genesis:v2:${namespace}:${sequence + 1}`;
    const command: GenesisMarketCommand = { version: 2, key, holdingNo, operation, priceUsdt,
      createdAt: Date.now(), state: "pending" };
    intentKeys.value = { ...previousKeys, [namespaceScope]: namespace, [sequenceScope]: String(sequence + 1) };
    marketCommands.value = { ...previousCommands, [key]: command };
    if (persist()) return command;
    intentKeys.value = previousKeys;
    marketCommands.value = previousCommands;
    return null;
  }

  function settleMarketCommand(id: string): boolean {
    const command = marketCommands.value[id];
    if (!command) return true;
    // Save a terminal marker before deletion. If either storage write fails,
    // retain the in-memory marker and lock; a later attempt is storage-only.
    marketCommands.value = { ...marketCommands.value, [id]: { ...command, state: "confirmed" } };
    if (!persist()) return false;
    const previousCommands = marketCommands.value;
    const previousKeys = intentKeys.value;
    const commands = { ...previousCommands };
    const keys = { ...previousKeys };
    delete commands[id];
    if (command.legacySlot && keys[command.legacySlot] === command.key) delete keys[command.legacySlot];
    marketCommands.value = commands;
    intentKeys.value = keys;
    if (persist()) return true;
    marketCommands.value = previousCommands;
    intentKeys.value = previousKeys;
    return false;
  }

  async function runMarketCommand(operation: GenesisMarketOperation, holdingNo: string, priceUsdt: number | null,
    execute: (key: string) => Promise<GenesisAccountState>): Promise<GenesisCommandOutcome> {
    if (remoteSecondaryCommandProtocol.value !== 2 || marketLocks.has(holdingNo)) return false;
    const owner = Symbol(holdingNo);
    marketLocks.set(holdingNo, owner);
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    const current = () => remoteScopeCurrent(request, runScope);
    try {
      return await withGenesisCommandLock<GenesisCommandOutcome>(async () => {
        if (!current() || !reloadCommandJournal()) return false;
        commandStorageOwned = true;
        try {
          const previous = Object.entries(marketCommands.value).filter(([, row]) => row.holdingNo === holdingNo);
          if (previous.length) {
            for (const [id, command] of previous) {
              if (command.state !== "confirmed") {
                const status = await genesisApi.commandStatus(command.operation, holdingNo, command.key, command.priceUsdt);
                if (!current()) return false;
                // Missing/unknown/in-progress records never authorize a second mutation.
                if (status !== "SUCCEEDED" && status !== "FAILED") return false;
              }
              if (!settleMarketCommand(id)) return "local-retirement-pending";
            }
            // The lookup establishes only the historical outcome. Render fresh account
            // facts, never an old replay response or a success for this new button press.
            await syncRemote(request, runScope);
            return current() && remoteAccountReadState.value === "ready" ? "recovered" : false;
          }
          if (operation === "buy" && (!remoteEligibilityAuthorized.value || !remoteEligibility.value?.eligible)) return false;
          const command = claimMarketCommand(operation, holdingNo, priceUsdt);
          if (!command) return false;
          const state = await execute(command.key);
          if (!current()) return false;
          applySecondaryCommandReceipt(state, operation, request, runScope);
          return settleMarketCommand(command.key) ? true : "local-retirement-pending";
        } finally { commandStorageOwned = false; }
      }, false);
    } finally {
      if (marketLocks.get(holdingNo) === owner) marketLocks.delete(holdingNo);
    }
  }

  async function purchase(
    n: number,
    confirmedPriceUsdt: number | null,
    pendingKey?: string,
    tokenIds?: number[],
  ): Promise<{ ok: boolean; cost: number; walletBalanceUsdt?: number; walletReceiptSourceEnvironment?: GenesisAccountState["sourceEnvironment"]; reason?: RemoteGenesisPurchaseFailure | "run-conflict" | "review-pending" }> {
    // 🔴🔴 2026-08-13:这道 `if (remoteApiEnabled)` 曾经**漏写**,后果是下面整段本地实现
    //   (mock 的 server 同构面)成了死代码 —— TypeScript 开 allowUnreachableCode:false
    //   直接点名本文件 5 处不可达(purchase / listNode / cancelListing / acquireSecondary /
    //   tickSales)。实测 mock 模式下点购买必然失败,还谎报「市场暂未开放」。
    //   同批迁移的其它 store 都是「守卫 ≥ 远端调用」(app.ts 11/8 · cards 7/1),创世是唯一例外。
    //   机器门:verify.sh 的 `store-unreachable-code` 哨兵钉死 src/store/** 不可达数 = 0。
    if (remoteApiEnabled) {
      const request = remoteAccountEpoch.snapshot();
      const runScope = captureRuntimeRevision();
      return withGenesisCommandLock(async () => {
        if (!remoteScopeCurrent(request, runScope) || !reloadCommandJournal()) return { ok: false, cost: 0, reason: "unavailable" as const };
        commandStorageOwned = true;
        try {
          const pending = pendingPurchase.value;
          if (pending?.key !== pendingKey || (pending && (pending.quantity !== n
            || pending.expectedPriceUsdt !== confirmedPriceUsdt)))
            return { ok: false, cost: 0, reason: "review-pending" as const };
          if (!pending && (!remoteEligibilityAuthorized.value || !remoteEligibility.value?.eligible || n > remoteEligibility.value.remainingCap))
            return { ok: false, cost: 0, reason: "not-eligible" as const };
          const idempotencyKey = pending?.key ?? (confirmedPriceUsdt !== null && Number.isFinite(confirmedPriceUsdt)
            && confirmedPriceUsdt > 0 ? purchaseIdempotencyKey(n, confirmedPriceUsdt, tokenIds) : null);
          if (!idempotencyKey) return { ok: false, cost: 0, reason: "unavailable" as const };
          const resolution = await resolveRemoteGenesisPurchase({
            execute: () => genesisApi.purchase(n, confirmedPriceUsdt, idempotencyKey),
            isCurrent: () => remoteScopeCurrent(request, runScope),
            applyReceipt: applyCommittedPurchaseReceipt,
            retireIntent: () => clearPurchaseIntent(n, pending ? pending.tokenIds : tokenIds),
            recoverUnknown: () => syncRemote(request, runScope),
          });
          if (!resolution.ok) return { ok: false, cost: 0, reason: resolution.reason };
          const state = resolution.state;
          return {
            ok: true,
            cost: state.orders.find(order => order.orderNo === state.billNo && order.orderType === "PRIMARY")?.amountUsdt
              ?? n * (confirmedPriceUsdt ?? unitPriceUSDT.value),
            walletBalanceUsdt: state.walletBalanceUsdt,
            walletReceiptSourceEnvironment: state.sourceEnvironment,
          };
        } finally { commandStorageOwned = false; }
      }, { ok: false, cost: 0, reason: "unavailable" as const });
    }

    // ↓↓ mock 模式(remoteApiEnabled=false)走这里:本仓的 server 同构面,不是遗留死码。
    // 🔴 **服务端侧拒单**(规格 FEAT-GEN10 异常1/异常4)。前端置灰只挡住「正常点」,
    //   挡不住深链直达结算、也挡不住「用户已打开购买半屏、运营此刻切关闭」。
    //   这一层是 mock 的 server 同构面:**不管谁调、从哪调,关闭态一律拒**。
    //   判定复用 genesisPurchaseBlock 同一条链 —— 页面与 store 不是两套规则。
    const cfgStore = useGenesisConfig();
    // 🔴 动钱前重读权威源(独立验收 P0→P1「hydrate-once」):不 refresh 的话,判定读的是
    //   store 构造时的内存快照 —— 运营切关闭后,已打开的会话照样买(实测 $23,998)。
    //   真后台此行即「下单前服务端校验」,mock 期读盘就是读 server。
    // 🔴 必须 await:不 await 的话这句只是发出一个 promise 就往下走,下面读到的仍是**旧**快照 ——
    //    「动钱前重读权威源」这个 P0 修法整整一直是空转。三处同型(purchase/listNode/acquireSecondary)。
    await cfgStore.refresh();
    const blocked = genesisPurchaseBlock({
      configLoaded: cfgStore.loaded,
      marketOpenState: cfgStore.config.marketOpenState,
      halted: false, // 熔断槽位;见 genesis-config.ts 的 GenesisPurchaseInput.halted
      remaining: remaining(),
      saleStartAt: cfgStore.config.saleStartAt,
      now: Date.now(),
    });
    // sold-out / cap 沿用下方原有的更精确回执;这里只拦「不该卖」的那几种。
    if (blocked === "marketClosed" || blocked === "halted" || blocked === "configUnavailable") {
      return { ok: false, cost: 0, reason: "market-closed" };
    }
    const rem = remaining();
    if (n > rem) return { ok: false, cost: 0, reason: "sold-out" };
    // 5174 离线镜像上限；生产认购由服务端配置再次原子校验。
    if (myOwned.value + n > GENESIS_ELIGIBILITY_POLICY.maxPerUser) return { ok: false, cost: 0, reason: "cap" };
    if (confirmedPriceUsdt !== unitPriceUSDT.value) return { ok: false, cost: 0, reason: "price-changed" };
    const cost = n * confirmedPriceUsdt;
    const requestedIds = tokenIds ?? [];
    const ids: number[] =
      requestedIds.length === n
        ? [...requestedIds]
        : Array.from({ length: n }, (_, i) => soldSlots.value + 1 + i);
    soldSlots.value = Math.min(TOTAL_SLOTS, soldSlots.value + n);
    myOwned.value = myOwned.value + n;
    ownedTokenIds.value = [...ownedTokenIds.value, ...ids];
    persist();
    return { ok: true, cost };
  }

  async function listNode(tokenId: string | number, askPriceUSDT: number): Promise<GenesisCommandOutcome> {
    if (parseGenesisListingPrice(String(askPriceUSDT)) === null) return false;
    // 🔴 守卫必须在 holdingNo 之前:holdingNo 由服务端状态派生,mock 下恒空 ——
    //   守卫放在 lookup 之后的话,本地路径照样被 `if (!holdingNo) return false` 挡死。
    if (remoteApiEnabled) {
    const holdingNo = holdingNoByTokenId.value[tokenId];
    if (!holdingNo) return false;
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    try {
      return await runMarketCommand("list", holdingNo, askPriceUSDT, (key) => genesisApi.list(holdingNo, askPriceUSDT, key));
    } catch { await syncRemote(request, runScope); return false; }
    }

    // ↓↓ mock 模式走这里(本仓的 server 同构面)。
    // 🔴 挂单出售与承接走**同一个**关闭闸(规格 FEAT-GEN10 ② 明写要锁的两个入口是
    //   「购买 / 二级市场挂单」;「挂单」在本产品词汇表里是卖方动作,买方叫「承接」)。
    //   不接闸的后果不是「少拦一次」,而是关闭态下产出一批**谁也接不了的死单**:
    //   卖家以为在等买家,运营以为已停市而挂单数还在涨,客服查不出这单从一开始就无效。
    //   用 genesisSecondaryBlock 而非 genesisPurchaseBlock:挂单是二级动作,
    //   主售售罄 / 未开售都不该妨碍转让,只有「市场关闭 / 熔断 / 配置未知」才拦。
    const cfgStore = useGenesisConfig();
    await cfgStore.refresh(); // 动状态前重读权威源,同 purchase(hydrate-once 修复;必须 await)
    if (
      genesisSecondaryBlock({
        loaded: cfgStore.loaded,
        marketOpenState: cfgStore.config.marketOpenState,
        now: Date.now(),
      }) !== null
    ) {
      return false;
    }
    if (!ownedTokenIds.value.includes(tokenId)) return false;
    if (myListings.value.some((l) => l.tokenId === tokenId)) return false;
    if (askPriceUSDT <= 0) return false;
    myListings.value = [...myListings.value, { tokenId, askPriceUSDT, listedAt: Date.now() }];
    persist();
    return true;
  }

  // 🔴 **撤单刻意不接闸** —— 它是**离场手段**,不是市场参与入口。
  //   规格 ② 点名要锁的是「购买 / 挂单」两个**入口**,撤单不在其中。
  //   若关闭态连撤单也拦,用户的席位就被困在一张永远卖不掉的单里,既不能撤回也无人承接
  //   —— 那是拿「停止交易」当借口没收用户的处置权,比漏拦一次严重得多。
  //   (同理由已登记进机器门 selfcheck-genesis-gate.mjs 的豁免台账,不是漏做。)
  async function cancelListing(tokenId: string | number): Promise<GenesisCommandOutcome> {
    if (remoteApiEnabled) {                                   // 同 listNode:守卫必须在 holdingNo 之前
    const holdingNo = holdingNoByTokenId.value[tokenId];
    if (!holdingNo) return false;
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    try {
      return await runMarketCommand("cancel", holdingNo, null, (key) => genesisApi.cancel(holdingNo, key));
    } catch { await syncRemote(request, runScope); return false; }
    }

    // ↓↓ mock 模式走这里(本仓的 server 同构面)。
    if (!myListings.value.some((l) => l.tokenId === tokenId)) return false;
    myListings.value = myListings.value.filter((l) => l.tokenId !== tokenId);
    persist();
    return true;
  }

  /**
   * 二级市场承接:买入一个**已存在**的 token（转让,非铸造）。
   * 🔴 不动 soldSlots（该 token 早已计入一级「已铸」+ 派生档价）、不走售罄门 —— 二级承接
   * 与一级供应无关。已持有该 token 则 no-op 返 false（调用方须退款）。
   * 新资格策略固定覆盖一级与二级交易；生产端在原子成交事务内再次校验。
   * 真后台 = POST /api/genesis/secondary/fulfill（原子:校验挂单+资格→扣买家→贷卖家扣版税→转 token）。
   */
  async function acquireSecondary(tokenId: string | number, expectedPriceUsdt: number): Promise<GenesisCommandOutcome> {
    if (parseGenesisListingPrice(String(expectedPriceUsdt)) === null) return false;
    if (remoteApiEnabled) {                                   // 同 listNode:守卫必须在 holdingNo 之前
    const holdingNo = listingNoByTokenId.value[tokenId];
    if (!holdingNo) return false;
    const request = remoteAccountEpoch.snapshot();
    const runScope = captureRuntimeRevision();
    try {
      return await runMarketCommand("buy", holdingNo, expectedPriceUsdt, (key) => genesisApi.buy(holdingNo, expectedPriceUsdt, key));
    } catch (error) {
      await syncRemote(request, runScope);
      // Preserve the backend policy/error token for the visible purchase surface.
      // Treating every rejection as "insufficient funds" hides geo-policy and
      // fail-closed responses and makes the user retry an action that cannot pass.
      throw error;
    }
    }

    // ↓↓ mock 模式走这里(本仓的 server 同构面)。
    // 🔴 二级市场与主售用**同一个**关闭闸(规格 FEAT-GEN10 ⑥)。只锁前端入口不锁这里,
    //   深链照样能承接。
    //   注意:这里**不**看 soldOut / preSale —— 二级卖的是别人手里的存量,
    //   主售售罄或未开售都不妨碍转让;只有「市场关闭 / 熔断 / 配置未知」才拦。
    //
    // 🔴 判定必须**走同一个纯函数**,不许在这手写条件(独立验收 P1-5):
    //   上一版这里写的是 `!loaded || marketOpenState === "closed"`,而注释却声称
    //   「熔断也拦」—— 注释与代码不符,且熔断接线当天二级承接会漏。
    //   现改为喂给 genesisPurchaseBlock,再按「与二级相关的阻断原因」筛,
    //   这样将来往优先级链里加档,这里自动跟上。
    const cfgStore = useGenesisConfig();
    await cfgStore.refresh(); // 动钱前重读权威源,同 purchase(hydrate-once 修复;必须 await)
    const blocked = genesisSecondaryBlock({
      loaded: cfgStore.loaded,
      marketOpenState: cfgStore.config.marketOpenState,
      now: Date.now(),
    });
    if (blocked !== null) return false;
    if (ownedTokenIds.value.includes(tokenId)) return false;
    // 单人限购同样约束二级承接（持有增长的另一唯一入口）。
    if (myOwned.value + 1 > GENESIS_ELIGIBILITY_POLICY.maxPerUser) return false;
    ownedTokenIds.value = [...ownedTokenIds.value, tokenId];
    myOwned.value = myOwned.value + 1;
    persist();
    return true;
  }

  function tickSales() {
    // 接了服务端就以服务端的售出数为准,绝不本地瞎涨;mock 下才跑原型的售出模拟。
    if (remoteApiEnabled) { void syncRemote(); return; }
    const t = Date.now();
    if (t - lastTickTs.value < 30_000) return;
    const inc = 1 + Math.floor(Math.random() * 3); // 1-3
    soldSlots.value = Math.min(TOTAL_SLOTS, soldSlots.value + inc);
    lastTickTs.value = t;
    persist();
  }

  return {
    totalSlots, soldSlots, remoteSupplyKnown, myOwned, ownedTokenIds, myListings, unitPriceUSDT, lastTickTs,
    nexListed, nexListedAt, dividendsOpen, currentTier,
    remaining, soldPct, tierRemaining, setNexListed, emissionSnapshot, reservedAllocationNEX,
    remoteListings, remoteTransactions, remoteMarketStats, remoteRoyaltyPct, remoteEligibility, remoteEligibilityError, remotePublicError,
    remoteEligibilityAuthorized, remoteEligibilityDenial, remoteEligibilityReadFailed, remoteHolderEligibility,
    refreshEligibility, eligibilityRetryNotBefore: genesisApi.eligibilityRetryNotBefore,
    remoteAccountReadRetryable: computed(() => remoteAccountReadState.value === "unavailable" && !isReadRefusal(accountSummaryFailure.value)),
    remotePublicReadState, remoteAccountReadState, remotePublicSuccessRevision, remoteAccountSuccessRevision, remotePublicSuccessScope, remoteAccountSuccessScope,
    captureRemoteReadBinding: remoteAccountEpoch.snapshot, remoteHalted,
    activityPage: activityPager.state, loadMoreActivity: activityPager.more,
    orderPage: orderPager.state, loadMoreGenesisOrders,
    refreshOrders, orderAsOf, orderLoading, orderError, orderDenial, orderFailed, orderRetryNotBefore: genesisApi.orderRetryNotBefore,
    emissionPage: emissionPager.state, loadMoreEmissions, remoteEmissionTotals,
    refreshEmissions, emissionLoading, emissionAsOf, emissionError, emissionDenied, emissionReadFailed, emissionRetryNotBefore: genesisApi.emissionRetryNotBefore,
    remoteHoldings, remoteEmissions, remoteOrders, syncRemote, ensureSummary,
    purchase, pendingPurchase, refreshPurchasePrice, listNode, cancelListing, acquireSecondary, tickSales, bindAccount,
  };
});
