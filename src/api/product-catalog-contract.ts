import { parseEstimateRange } from "./estimate-range";
import { parseProductNo } from "@/lib/product-number";
import { isLiteProduct } from "@/lib/lite-scope";
import type { Product, ProductBadgeKind, ProductSeriesCode, ProductTaskLevel, PurchaseGate } from "@/mock/products";
import type { PhaseId } from "@/store/product-phase";

export type CatalogProduct = Product;

export interface CatalogLadderSeries {
  code: string;
  name: string;
  ruleFamily: ProductSeriesCode;
  representativeProductNo: string | null;
}

export interface ProductCatalogSnapshot {
  source: string;
  serverCanonical: true;
  revision: string | null;
  products: CatalogProduct[];
  publishedProductIds: string[];
  sourceEnvironment: "PRODUCTION";
  runId: "";
  ladderSeries?: CatalogLadderSeries[];
  ownedLadderSeries?: Record<string, string>;
}

export class ProductCatalogContractError extends Error {
  constructor() {
    super("PRODUCT_CATALOG_RESPONSE_INVALID");
    this.name = "ProductCatalogContractError";
  }
}

const TIERS = new Set<Product["tier"]>(["Entry", "Pro", "Flagship", "Share"]);
const SERIES_CODES = new Set<ProductSeriesCode>(["S1", "PRO", "PRO_V2", "RACK_P1", "RACK_P2", "CLOUD_SHARE"]);
const PHASES = new Set<PhaseId>(["P1", "P2", "P3", "P4", "P5", "P6"]);
const LIFECYCLES = new Set<NonNullable<Product["status"]>>(["active", "legacy"]);
const GATE_MODES = new Set<PurchaseGate["mode"]>(["all", "either"]);
const GATE_PERIODS = new Set<NonNullable<PurchaseGate["quotaPeriod"]>>(["month", "lifetime"]);
const PRODUCT_TYPES = new Set<NonNullable<Product["productType"]>>(["DEVICE", "SHARE"]);
const INVENTORY_MODES = new Set<NonNullable<Product["inventoryMode"]>>(["FINITE", "UNLIMITED"]);
const BADGE_KINDS = new Set<ProductBadgeKind>([
  "recommended", "bestSeller", "trending", "upgradePick", "flagship", "lowBarrier", "custom",
]);
const TASK_LEVELS: readonly ProductTaskLevel[] = [1, 2, 3, 4];

function invalid(): never {
  throw new ProductCatalogContractError();
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function requiredString(value: unknown): string {
  if (typeof value !== "string") return invalid();
  return value;
}

function nonEmptyString(value: unknown): string {
  const normalized = requiredString(value).trim();
  if (!normalized) return invalid();
  return normalized;
}

function optionalString(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value !== "string") return invalid();
  return value;
}

function seriesCode(value: unknown): ProductSeriesCode | null {
  if (value == null) return null;
  if (!SERIES_CODES.has(value as ProductSeriesCode)) return invalid();
  return value as ProductSeriesCode;
}

function badgeKind(value: unknown): Product["badgeKind"] {
  if (value === null || value === undefined) return value;
  if (!BADGE_KINDS.has(value as ProductBadgeKind)) return invalid();
  return value as ProductBadgeKind;
}

function finiteNumber(value: unknown, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) return invalid();
  return value;
}

function optionalNumber(value: unknown, minimum = 0): number | undefined {
  if (value === null || value === undefined) return undefined;
  return finiteNumber(value, minimum);
}

function optionalEstimate(value: unknown): number | undefined {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return optionalNumber(parsed);
}

function integer(value: unknown, minimum = 0): number {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isInteger(parsed) || parsed < minimum) return invalid();
  return parsed;
}

/**
 * Server sentinel for "this spec has no certified value". A deliberate server
 * truth, never a client fallback — render it through a locale string, never raw.
 */
export const SPEC_UNAVAILABLE = "unavailable";

/**
 * Server-owned display spec. Absent / null / blank means "the server has no value
 * here" and degrades to a locale string at render time (see specText); a present
 * value of the wrong type is still a contract breach and fails the payload.
 *
 * 🔴 This used to be `nonEmptyString`, i.e. all eight spec fields were mandatory.
 * That was fatal rather than strict: the parser throws for the WHOLE payload, so
 * one absent spec emptied the entire store. And absence is the normal case —
 * The managed-service fields (`uptime` / `warranty` / `phoneDailyEarn` /
 * `phoneDailyEarnNEX`) are optional server-owned projections just like the
 * nullable hardware fields (`gpu` / `vram` / `power` / `datacenter`). The
 * console sends `undefined` for any field an operator leaves blank.
 * Spec incompleteness already has a graceful, purpose-built channel —
 * `purchaseBlocked` + `purchaseBlockedReason` — so hard-failing here was a second,
 * catastrophic implementation of the same concern.
 */
function displayString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const normalized = requiredString(value).trim();
  return normalized || undefined;
}

export function productMediaUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const parsed = new URL(value);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:")
      || parsed.username || parsed.password || parsed.hash) return undefined;
    return parsed.toString();
  } catch {
    // An invalid optional image must not blank the whole canonical catalogue.
    // The renderer shows a neutral placeholder instead.
    return undefined;
  }
}

function booleanValue(value: unknown): boolean {
  if (typeof value !== "boolean") return invalid();
  return value;
}

function optionalInteger(value: unknown, minimum = 0): number | undefined {
  if (value === null || value === undefined) return undefined;
  return integer(value, minimum);
}

function purchaseGate(value: unknown): PurchaseGate | undefined {
  if (value === null || value === undefined) return undefined;
  const gate = record(value);
  if (!GATE_MODES.has(gate.mode as PurchaseGate["mode"]) || typeof gate.enforce !== "boolean") return invalid();
  const quotaPeriod = optionalString(gate.quotaPeriod);
  if (quotaPeriod && !GATE_PERIODS.has(quotaPeriod as NonNullable<PurchaseGate["quotaPeriod"]>)) return invalid();
  return {
    rankMin: optionalInteger(gate.rankMin) ?? 0,
    activeDirectMin: optionalInteger(gate.activeDirectMin) ?? 0,
    teamComputePointsMin: optionalNumber(gate.teamComputePointsMin) ?? 0,
    mode: gate.mode as PurchaseGate["mode"],
    quotaCap: optionalInteger(gate.quotaCap),
    quotaSold: optionalInteger(gate.quotaSold),
    quotaPeriod: quotaPeriod as PurchaseGate["quotaPeriod"],
    enforce: gate.enforce,
  };
}

function phase(value: unknown): PhaseId | undefined {
  const raw = optionalString(value);
  if (!raw) return undefined;
  // nx_admin_device_sku historically stores phases as 1..6; map exactly those
  // server enum values to the App's P1..P6 model. Unknown values stay invalid.
  const canonical = /^[1-6]$/.test(raw) ? `P${raw}` : raw;
  if (!PHASES.has(canonical as PhaseId)) return invalid();
  return canonical as PhaseId;
}

function product(value: unknown): CatalogProduct {
  const source = record(value);
  const tier = nonEmptyString(source.tier);
  if (!TIERS.has(tier as Product["tier"])) return invalid();
  const lifecycle = optionalString(source.status);
  if (lifecycle && !LIFECYCLES.has(lifecycle as NonNullable<Product["status"]>)) return invalid();
  const unlocksAtPhase = phase(source.unlocksAtPhase);
  if (!Array.isArray(source.features) || !source.features.every((entry) => typeof entry === "string")) return invalid();
  const purchaseBlocked = source.purchaseBlocked === undefined ? false : booleanValue(source.purchaseBlocked);
  const purchaseBlockedReason = optionalString(source.purchaseBlockedReason);
  if (purchaseBlocked && !purchaseBlockedReason) return invalid();
  const productType = nonEmptyString(source.productType) as NonNullable<Product["productType"]>;
  const inventoryMode = nonEmptyString(source.inventoryMode) as NonNullable<Product["inventoryMode"]>;
  if (!PRODUCT_TYPES.has(productType) || !INVENTORY_MODES.has(inventoryMode)) return invalid();
  if (inventoryMode === "UNLIMITED" && (productType !== "SHARE" || source.stock != null)) return invalid();
  if (inventoryMode === "FINITE" && source.stock == null) return invalid();
  const shareYieldMin = optionalNumber(source.shareYieldMin);
  const shareYieldMax = optionalNumber(source.shareYieldMax);
  if (productType === "SHARE" && ((shareYieldMin === undefined) !== (shareYieldMax === undefined)
    || (shareYieldMin !== undefined && (shareYieldMin <= 0 || shareYieldMax! < shareYieldMin)))) return invalid();
  const usdtRange = parseEstimateRange(source.dailyEstimateLowUsdt, source.dailyEstimateHighUsdt);
  // UVT range field names are provisional until backend B75-BE-02 ships.
  const nexRange = parseEstimateRange(source.dailyEstimateLowNex, source.dailyEstimateHighNex);
  const taskLevels: unknown[] = Array.isArray(source.taskLevels) ? source.taskLevels : [];

  return {
    id: parseProductNo(nonEmptyString(source.id)) ?? invalid(),
    name: nonEmptyString(source.name),
    storeSortRank: optionalInteger(source.storeSortRank),
    tier: tier as Product["tier"],
    seriesCode: seriesCode(source.seriesCode),
    catalogSeriesCode: source.catalogSeriesCode === undefined ? undefined : nonEmptyString(source.catalogSeriesCode),
    seriesRepresentative: source.seriesRepresentative === undefined ? false : booleanValue(source.seriesRepresentative),
    tagline: requiredString(source.tagline),
    badge: optionalString(source.badge),
    badgeKind: badgeKind(source.badgeKind),
    gpu: displayString(source.gpu),
    vram: displayString(source.vram),
    hashRate: optionalString(source.hashRate),
    power: displayString(source.power),
    uptime: displayString(source.uptime),
    specDocumentTitle: optionalString(source.specDocumentTitle),
    specDocumentUrl: optionalString(source.specDocumentUrl),
    datacenter: displayString(source.datacenter),
    // 质保直接消费 nx_admin_device_sku.warranty 的服务端原文；它可能是月数、年数或
    // 限定条款，客户端不得改造成并不存在的 warrantyMonths 再猜单位。
    warranty: displayString(source.warranty),
    dailyEarn: finiteNumber(source.dailyEarn),
    dailyEarnNEX: finiteNumber(source.dailyEarnNEX),
    monthlyEstimateUsdt: optionalEstimate(source.monthlyEstimateUsdt),
    dailyEstimateLowUsdt: usdtRange?.low,
    dailyEstimateHighUsdt: usdtRange?.high,
    dailyEstimateLowNex: nexRange?.low,
    dailyEstimateHighNex: nexRange?.high,
    shareYieldMin,
    shareYieldMax,
    computePoints: optionalInteger(source.computePoints),
    price: finiteNumber(source.price, Number.EPSILON),
    sold: integer(source.sold),
    // Absent on catalogues that predate the per-product switch: the live-activity overlay stays on.
    liveActivityVisible: source.liveActivityVisible === undefined ? true : booleanValue(source.liveActivityVisible),
    imageUrl: productMediaUrl(source.imageUrl),
    videoUrl: productMediaUrl(source.videoUrl),
    productType,
    inventoryMode,
    stock: optionalInteger(source.stock),
    features: [...source.features],
    taskLevels: TASK_LEVELS.filter((level) => taskLevels.includes(level)),
    status: lifecycle as Product["status"],
    available: booleanValue(source.available),
    releaseState: optionalString(source.releaseState),
    releasePhaseId: optionalString(source.releasePhaseId),
    unlocksAtPhase,
    purchaseGate: purchaseGate(source.purchaseGate),
    purchaseBlocked,
    purchaseBlockedReason,
  };
}

export function parseProductCatalogPayload(payload: unknown): ProductCatalogSnapshot {
  const source = record(payload);
  const catalogSource = nonEmptyString(source.source);
  if (source.serverCanonical !== true) return invalid();
  if (source.revision !== null && typeof source.revision !== "string") return invalid();
  if (!Array.isArray(source.products)) return invalid();
  if (catalogSource !== "nx_product" || source.sourceEnvironment !== "PRODUCTION" || source.runId !== "") {
    return invalid();
  }
  const publishedProducts = source.products.map(product);
  const ladderSeries = source.ladderSeries;
  const codes = new Set<string>();
  const configured = ladderSeries === undefined ? undefined : (Array.isArray(ladderSeries) ? ladderSeries : invalid()).map((value): CatalogLadderSeries => {
    const row = record(value);
    const code = nonEmptyString(row.code), name = nonEmptyString(row.name), family = seriesCode(row.ruleFamily);
    if (!family || !/^[A-Z][A-Z0-9_]{0,31}$/.test(code) || codes.has(code)) return invalid();
    const representative = row.representativeProductNo === null ? null : parseProductNo(row.representativeProductNo);
    if (row.representativeProductNo !== null && (!representative || !publishedProducts.some(p => p.id === representative && p.seriesCode === family))) return invalid();
    codes.add(code);
    return { code, name, ruleFamily: family, representativeProductNo: representative ?? null };
  });
  const owned = source.ownedLadderSeries === undefined ? undefined : Object.fromEntries(
    Object.entries(record(source.ownedLadderSeries)).map(([key, value]) => {
      const code = nonEmptyString(value);
      if (!parseProductNo(key) || !/^[A-Z][A-Z0-9_]{0,31}$/.test(code)) return invalid();
      return [key, code];
    }),
  );
  return {
    source: catalogSource,
    serverCanonical: true,
    sourceEnvironment: "PRODUCTION",
    runId: "",
    revision: source.revision as string | null,
    products: publishedProducts.filter(isLiteProduct),
    publishedProductIds: publishedProducts.map(({ id }) => id),
    ...(configured === undefined ? {} : { ladderSeries: configured }),
    ...(owned === undefined ? {} : { ownedLadderSeries: owned }),
  };
}
