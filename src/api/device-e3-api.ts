import { productMediaUrl } from "./product-catalog-contract";
import type { ApiClient } from "./api-client";
import { ApiError } from "./errors";
import type { ApiEnvironment } from "./runtime-config";
import { matchesRuntimeProvenance } from "./runtime-provenance";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { parseServerTimestamp } from "./server-time";
import { readMonotonicNowMs } from "@/lib/server-deadline-clock";
import { parseProductNo } from "@/lib/product-number";

const E3_FLEET_SOURCE = "nx_user_device + nx_compute_receipt + nx_compute_e3_config";

export interface PendingDeviceReplacement {
  oldDeviceId: number;
  newDeviceId: number;
  oldDeviceName: string;
  newDeviceName: string;
}

export type SlotReplacementTiming = "IMMEDIATE" | "PENDING" | "UNKNOWN";

export interface DeviceReplacementRequest {
  newDeviceId: number;
  oldDeviceId: number;
  newExpectedVersion: number;
  oldExpectedVersion: number;
}

export interface DeviceReplacementResult {
  status: "PENDING" | "COMPLETED" | "CANCELLED";
  oldDeviceId: number;
  newDeviceId: number;
}

export const GIFT_TRIAL_SOURCE = "GIFT_CODE_TRIAL";

export interface GiftTrialFields {
  source?: string;
  productNo?: string;
  dailyUvt?: string;
  availableActions?: "STOP_NOW"[];
  sameProductPurchasable?: boolean;
}

export interface GiftTrialFleetFields extends GiftTrialFields {
  trialStartedAt?: number;
  trialEndsAt?: number;
}

export interface GiftTrialEnd {
  deviceId: string;
  state: "ENDED";
  endedAt: number;
  reason: "USER_STOPPED" | "EXPIRED";
}

export type GiftTrialStopReceipt = GiftTrialEnd & { reason: "USER_STOPPED" };

/** Owner reads have no fleet runtime, earnings or assignment facts. */
export type OwnedGiftTrial = GiftTrialFields & {
  source: typeof GIFT_TRIAL_SOURCE;
  deviceId: string;
  instanceNo?: string;
  productName?: string;
  startedAt?: number;
  endsAt?: number;
  rowVersion?: number;
  serverNow?: number;
  receivedAt: number;
} & ({ state: "ACTIVE"; endedAt: null; reason: null } | GiftTrialEnd);

export interface CanonicalE3Device extends GiftTrialFleetFields {
  id: number;
  rowVersion?: number;
  instanceNo?: string;
  name: string;
  deviceType: string;
  productCode: string;
  imageUrl?: string;
  monthlyTargetActive: boolean;
  status: string;
  runtimeStatus?: "ONLINE" | "OFFLINE" | "UNKNOWN";
  pendingDeactivate: boolean;
  replacement?: PendingDeviceReplacement;
  slotReplacementTiming?: SlotReplacementTiming;
  activatedAt: number | null;
  /** Absent in older backend responses; the parser normalizes it to null. */
  deactivatedAt: number | null;
  purchasedAt: number | null;
  dailyUsdt: number;
  dailyNex: number;
  todayEarningsUsdt: number;
  todayEarningsNex: number;
  gpuModel: string;
  /** Server-calibrated phone throughput; absent on older fleet responses. */
  capabilityTops: number | null;
  capabilityTier: number | null;
  vramTotalGb: number;
  basePowerW: number;
  location: string;
  capacityPct: number;
  capacityAgeMonths: number;
  capacityConfigKey: string;
  capacitySubsidized: boolean;
  capacitySubsidyDays: number;
  capacitySubsidyRemainingDays: number;
  capacitySubsidyEndsAt: number | null;
  actualPaidUsdt: number;
  cumulativeOutputUsdt: number;
}

export function isCanonicalDeviceActiveLifecycle(status: string): boolean {
  return ["ACTIVE", "ONLINE", "BUSY", "RUNNING", "OFFLINE"].includes(status);
}

export const DEVICE_RESTRICTED_FEATURES = ["DEVICE_CONTROL"] as const;

export type DeviceRestrictedFeature = (typeof DEVICE_RESTRICTED_FEATURES)[number];

export interface CanonicalE3Fleet {
  dailyUsdt: number;
  dailyNex: number;
  realizedTodayUsdt: number;
  realizedTodayNex: number;
  walletUsdt: number;
  walletNex: number;
  userJoinedAt: number;
  serverNow: number;
  timezone: string;
  slotCap: number;
  /** Authoritative capacity includes order reservations and the trial exactly once. */
  slotsUsed?: number;
  reservedSlotCount?: number;
  trialSlotCount?: number;
  devices: CanonicalE3Device[];
  capacitySchedule: Record<string, string>;
  source: string;
  sourceEnvironment: "PRODUCTION" | "SANDBOX";
  runId: string;
  serverCanonical: true;
  restrictedFeatures: DeviceRestrictedFeature[];
}

export interface CanonicalTradeinConfig {
  enabled: boolean;
  eligibility: string;
  outputRatioCutsPct: number[];
  creditRatesPct: number[];
  requireHigherPrice: boolean;
  maxDevicesPerOrder: number;
  earlyAccessEnabled: boolean;
  earlyAccessLeadDays: number;
  source: string;
}

export interface CanonicalTradeinEligibilitySource {
  sourceDeviceId: number;
  sourceProductName: string | null;
  eligible: boolean;
  reasonCode: string;
}

export interface CanonicalTradeinEligibility {
  enabled: boolean;
  eligible: boolean;
  decisionCode: string;
  targetProductId: number | null;
  targetProductNo: string;
  targetProductName: string | null;
  targetPriceUsdt: number | null;
  requireHigherPrice: boolean;
  maxDevicesPerOrder: number;
  sources: CanonicalTradeinEligibilitySource[];
  decisionSource: "server";
}

export interface CanonicalTradeinQuote {
  sourceDeviceId: number;
  sourceRowVersion: number;
  targetDeviceStatus: "ACTIVE" | "INACTIVE";
  sourceProductName: string;
  targetProductId: number;
  targetProductNo: string;
  targetProductName: string;
  sourceActualPaidUsdt: number;
  sourceCurrentPriceUsdt: number;
  cumulativeOutputUsdt: number;
  outputRatioPct: number;
  creditRatePct: number;
  discountUsdt: number;
  targetPriceUsdt: number;
  payableUsdt: number;
  walletBalanceUsdt: number;
  walletShortfallUsdt: number;
  sufficientFunds: boolean;
  discountToWallet: false;
  pricingSource: string;
}

export interface CanonicalTradeinResult {
  paymentMethod?: 'HDPAY_BANK' | 'CREGIS_USDT_BSC' | 'CREGIS_USDT_ERC20' | 'CREGIS_USDT_TRC20';
  amountUsdt?: number;
  paidTotalUsdt?: string;
  tradeinNo: string;
  orderNo: string;
  sourceDeviceId: number;
  targetDeviceId: number;
  targetDeviceStatus?: "ACTIVE" | "INACTIVE";
  applicationStatus: string;
  orderStatus: string;
  discountUsdt: number;
  walletDebitUsdt: number;
  walletBalanceAfterUsdt: number;
}

export interface CanonicalCapacityKeepResult {
  paymentMethod?: 'HDPAY_BANK' | 'CREGIS_USDT_BSC' | 'CREGIS_USDT_ERC20' | 'CREGIS_USDT_TRC20';
  amountUsdt?: number;
  paidTotalUsdt?: string;
  operationNo: string;
  orderNo: string;
  targetDeviceId: number;
  deviceStatus: "ACTIVE" | "INACTIVE";
  orderStatus: "COMPLETED";
  walletDebitUsdt: number;
  walletBalanceAfterUsdt: number;
}

export interface CanonicalDeviceCommandResult {
  deviceId: number;
  instanceNo: string;
  status: "ACTIVE" | "DEACTIVATED" | "PENDING_DEACTIVATE";
  rowVersion: number;
  alreadyApplied: boolean;
}

export type CapacityReplaceDecision = "CAPACITY_AVAILABLE" | "INVENTORY_ONLY" | "NO_ACTIVE_DEVICE" | "REPLACE_REQUIRED";

export interface CanonicalCapacityReplaceQuote {
  decision: CapacityReplaceDecision;
  activeDevices: number;
  maxActiveDevices: number;
  assignableSlots?: number;
  sourceDeviceId: number | null;
  sourceDeviceName: string | null;
  targetProductId: number;
  targetProductNo: string;
  targetProductName: string;
  targetPriceUsdt: number;
  payableUsdt: number;
  walletBalanceUsdt: number;
  sufficientFunds: boolean;
  decisionSource: "server";
}

const FLEET_PATH = "/api/devices/earnings";

export interface DeviceE3Api {
  fleet(): Promise<CanonicalE3Fleet>;
  /** Only HTTP 404 resolves to null. Other read failures reject. */
  giftTrial(deviceId: string): Promise<OwnedGiftTrial | null>;
  stopGiftTrial(deviceId: string, expectedVersion: number, idempotencyKey: string): Promise<GiftTrialStopReceipt>;
  fleetReadCooldownUntil(): number | undefined;
  tradeinConfig(): Promise<CanonicalTradeinConfig>;
  eligibility(targetProductNo: string): Promise<CanonicalTradeinEligibility>;
  quote(sourceDeviceId: number, targetProductNo: string): Promise<CanonicalTradeinQuote>;
  capacityQuote(targetProductNo: string): Promise<CanonicalCapacityReplaceQuote>;
  capacityReplace(
    sourceDeviceId: number,
    targetProductNo: string,
    idempotencyKey: string,
    expectedQuote: CanonicalCapacityReplaceQuote,
    authorization?: import('./payment-password-api').PaymentPasswordAuthorization,
  ): Promise<CanonicalTradeinResult>;
  capacityKeep(
    targetProductNo: string,
    idempotencyKey: string,
    expectedQuote: CanonicalCapacityReplaceQuote,
    authorization?: import('./payment-password-api').PaymentPasswordAuthorization,
  ): Promise<CanonicalCapacityKeepResult>;
  /** Replay only an existing durable command with its original payable and key. */
  replayCapacityKeep(targetProductNo: string, idempotencyKey: string, expectedPayableUsdt: number,
    authorization?: import('./payment-password-api').PaymentPasswordAuthorization): Promise<CanonicalCapacityKeepResult>;
  submit(
    sourceDeviceId: number,
    targetProductNo: string,
    idempotencyKey: string,
    expectedQuote: CanonicalTradeinQuote,
    authorization?: import('./payment-password-api').PaymentPasswordAuthorization,
  ): Promise<CanonicalTradeinResult>;
  activate(deviceId: number, expectedVersion: number, clientMaxDevices: number, idempotencyKey: string): Promise<CanonicalDeviceCommandResult>;
  deactivate(deviceId: number, expectedVersion: number, idempotencyKey: string): Promise<CanonicalDeviceCommandResult>;
  deactivateAfterTask(deviceId: number, expectedVersion: number, idempotencyKey: string): Promise<CanonicalDeviceCommandResult>;
  replaceDevice(request: DeviceReplacementRequest, idempotencyKey: string): Promise<DeviceReplacementResult>;
  cancelDeviceReplacement(request: DeviceReplacementRequest, idempotencyKey: string): Promise<DeviceReplacementResult>;
}

function invalid(message = "E3_CANONICAL_RESPONSE_INVALID"): never {
  throw new ApiError({ kind: "protocol", message });
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  return value as Record<string, unknown>;
}

function string(value: unknown, allowEmpty = false): string {
  if (typeof value !== "string") return invalid();
  const normalized = value.trim();
  if (!allowEmpty && !normalized) return invalid();
  return normalized;
}

function number(value: unknown, minimum = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) return invalid();
  return value;
}

function integer(value: unknown, minimum = 0): number {
  const parsed = number(value, minimum);
  if (!Number.isInteger(parsed)) return invalid();
  return parsed;
}

function boolean(value: unknown): boolean {
  if (typeof value !== "boolean") return invalid();
  return value;
}

function timestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  return invalid();
}

function integerTimestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return integer(value);
}

function numberArray(value: unknown, length: number): number[] {
  if (!Array.isArray(value) || value.length !== length) return invalid();
  return value.map((entry) => number(entry));
}

function stringMap(value: unknown): Record<string, string> {
  const source = record(value);
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(source)) {
    if (!key.trim() || typeof entry !== "string" || !entry.trim()) return invalid();
    result[key] = entry;
  }
  return result;
}

function trialTime(value: unknown): number | undefined {
  if (value == null) return undefined;
  const raw = string(value);
  if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw)) return invalid();
  return parseServerTimestamp(raw) ?? invalid();
}

function trialFields(row: Record<string, unknown>): GiftTrialFields {
  const { dailyUvt, availableActions } = row;
  if (dailyUvt != null && (typeof dailyUvt !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(dailyUvt))) return invalid();
  if (availableActions != null && !Array.isArray(availableActions)) return invalid();
  return {
    productNo: parseProductNo(row.productNo ?? row.productCode),
    dailyUvt: dailyUvt ?? undefined,
    availableActions: availableActions?.filter((action): action is "STOP_NOW" => action === "STOP_NOW"),
    sameProductPurchasable: row.sameProductPurchasable == null ? undefined : boolean(row.sameProductPurchasable),
  };
}

function trialDeviceId(id: string): string {
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) return invalid();
  return id;
}

function trialEnd(row: Record<string, unknown>, deviceId: string): GiftTrialEnd {
  const endedAt = trialTime(row.endedAt);
  if (String(integer(row.deviceId, 1)) !== deviceId || row.state !== "ENDED" || endedAt == null
    || (row.reason !== "USER_STOPPED" && row.reason !== "EXPIRED")) return invalid();
  return { deviceId, state: "ENDED", endedAt, reason: row.reason };
}

function ownedTrial(value: unknown, deviceId: string, serverNow?: number): OwnedGiftTrial {
  const row = record(value);
  if (String(integer(row.deviceId, 1)) !== deviceId) return invalid();
  const fields = {
    ...trialFields(row), deviceId, source: GIFT_TRIAL_SOURCE,
    instanceNo: nullableString(row.instanceNo) ?? undefined,
    productName: nullableString(row.productName) ?? undefined,
    startedAt: trialTime(row.startedAt),
    endsAt: trialTime(row.endsAt),
    rowVersion: row.rowVersion == null ? undefined : integer(row.rowVersion),
    serverNow, receivedAt: readMonotonicNowMs(),
  } as const;
  if (row.state === "ACTIVE" && row.endedAt === null && row.reason === null)
    return { ...fields, state: "ACTIVE", endedAt: null, reason: null };
  return { ...fields, ...trialEnd(row, deviceId) };
}

function device(value: unknown): CanonicalE3Device {
  const source = record(value);
  if (!Object.prototype.hasOwnProperty.call(source, "capacitySubsidyEndsAt")) return invalid();
  const capacityPct = number(source.capacityPct);
  const capabilityTier = source.capabilityTier == null ? null : integer(source.capabilityTier, 1);
  if (capabilityTier !== null && capabilityTier > 5) return invalid();
  const id = integer(source.id, 1);
  let replacement: PendingDeviceReplacement | undefined;
  if (source.replacement != null) {
    const pending = record(source.replacement);
    const oldDeviceId = integer(pending.oldDeviceId, 1);
    const newDeviceId = integer(pending.newDeviceId, 1);
    if (oldDeviceId === newDeviceId || (id !== oldDeviceId && id !== newDeviceId)
        || !Number.isSafeInteger(oldDeviceId) || !Number.isSafeInteger(newDeviceId)) return invalid();
    replacement = { oldDeviceId, newDeviceId, oldDeviceName: string(pending.oldDeviceName),
      newDeviceName: string(pending.newDeviceName) };
  }
  const timing = source.slotReplacementTiming;
  const giftTrial = source.source === GIFT_TRIAL_SOURCE;
  return {
    id,
    ...(typeof source.source === "string" && { source: source.source }),
    ...(giftTrial && {
      ...trialFields(source),
      trialStartedAt: trialTime(source.trialStartedAt),
      trialEndsAt: trialTime(source.trialEndsAt),
    }),
    ...(replacement && { replacement }),
    ...(timing === "IMMEDIATE" || timing === "PENDING" || timing === "UNKNOWN" ? { slotReplacementTiming: timing } : {}),
    rowVersion: giftTrial && source.rowVersion == null ? undefined : integer(source.rowVersion),
    instanceNo: giftTrial && source.instanceNo == null ? undefined : string(source.instanceNo),
    name: string(source.name),
    deviceType: string(source.deviceType),
    productCode: string(source.productCode),
    imageUrl: productMediaUrl(source.imageUrl),
    monthlyTargetActive: source.monthlyTargetActive === undefined ? false : boolean(source.monthlyTargetActive),
    status: string(source.status).toUpperCase(),
    runtimeStatus: source.runtimeStatus === "ONLINE" || source.runtimeStatus === "OFFLINE" ? source.runtimeStatus : "UNKNOWN",
    pendingDeactivate: boolean(source.pendingDeactivate),
    activatedAt: timestamp(source.activatedAt),
    deactivatedAt: timestamp(source.deactivatedAt),
    purchasedAt: timestamp(source.purchasedAt),
    dailyUsdt: number(source.dailyUsdt),
    dailyNex: number(source.dailyNex),
    todayEarningsUsdt: number(source.todayEarningsUsdt),
    todayEarningsNex: number(source.todayEarningsNex),
    gpuModel: string(source.gpuModel),
    capabilityTops: source.capabilityTops == null ? null : number(source.capabilityTops, Number.MIN_VALUE),
    capabilityTier,
    vramTotalGb: integer(source.vramTotalGb),
    basePowerW: number(source.basePowerW),
    location: string(source.location),
    capacityPct,
    capacityAgeMonths: integer(source.capacityAgeMonths),
    capacityConfigKey: string(source.capacityConfigKey),
    capacitySubsidized: boolean(source.capacitySubsidized),
    capacitySubsidyDays: integer(source.capacitySubsidyDays),
    capacitySubsidyRemainingDays: integer(source.capacitySubsidyRemainingDays),
    capacitySubsidyEndsAt: integerTimestamp(source.capacitySubsidyEndsAt),
    actualPaidUsdt: giftTrial && typeof source.actualPaidUsdt === "string" && /^0(?:\.0{1,6})?$/.test(source.actualPaidUsdt)
      ? 0 : number(source.actualPaidUsdt),
    cumulativeOutputUsdt: number(source.cumulativeOutputUsdt),
  };
}

const SUBSIDY_DAY_MS = 86_400_000;

const knownDeviceRestrictedFeatures = new Set<string>(DEVICE_RESTRICTED_FEATURES);

function parseRestrictedFeatures(value: unknown): DeviceRestrictedFeature[] {
  if (!Array.isArray(value)) return [];
  const features = new Set<DeviceRestrictedFeature>();
  for (const item of value) {
    if (typeof item === "string" && knownDeviceRestrictedFeatures.has(item)) {
      features.add(item as DeviceRestrictedFeature);
    }
  }
  return Array.from(features);
}

function fleet(value: unknown, mode: ApiEnvironment): CanonicalE3Fleet {
  const source = record(value);
  if (!Array.isArray(source.devices)) return invalid();
  const sourceEnvironment = string(source.sourceEnvironment).toUpperCase();
  const runId = typeof source.runId === "string" ? source.runId.trim() : invalid();
  const provenanceMatches = source.serverCanonical === true
    && matchesRuntimeProvenance({ ...source, sourceEnvironment, runId }, mode, E3_FLEET_SOURCE);
  if (!provenanceMatches) return invalid("E3_FLEET_PROVENANCE_INVALID");
  const serverNow = integer(source.serverNow);
  const devices = source.devices.map(device);
  if (new Set(devices.map((entry) => entry.id)).size !== devices.length) return invalid();
  // Recycled and retired devices are gone for the user; their realized earnings stay in the totals (BUG-942).
  const visibleDevices = devices.filter((entry) => entry.status !== "RECYCLED" && entry.status !== "RETIRED");
  if (devices.some((entry) => {
    const canonicalRemainingDays = entry.capacitySubsidyEndsAt !== null
      && entry.capacitySubsidyEndsAt > serverNow
      ? Math.ceil((entry.capacitySubsidyEndsAt - serverNow) / SUBSIDY_DAY_MS)
      : 0;
    const hasLiveDeadline = canonicalRemainingDays > 0;
    return entry.capacitySubsidyRemainingDays > entry.capacitySubsidyDays
      || entry.capacitySubsidyRemainingDays !== canonicalRemainingDays
      || entry.capacitySubsidized !== hasLiveDeadline;
  })) return invalid();
  const slotsUsed = source.slotsUsed === undefined ? undefined : integer(source.slotsUsed);
  const reservedSlotCount = source.reservedSlotCount === undefined ? undefined : integer(source.reservedSlotCount);
  const trialSlotCount = source.trialSlotCount === undefined ? undefined : integer(source.trialSlotCount);
  const realizedTodayUsdt = number(source.realizedTodayUsdt);
  const realizedTodayNex = number(source.realizedTodayNex);
  if (visibleDevices.length === 0 && slotsUsed !== undefined
    && slotsUsed !== (reservedSlotCount ?? 0) + (trialSlotCount ?? 0)) return invalid();
  return {
    dailyUsdt: number(source.dailyUsdt),
    dailyNex: number(source.dailyNex),
    realizedTodayUsdt,
    realizedTodayNex,
    walletUsdt: number(source.walletUsdt, -Infinity),
    walletNex: number(source.walletNex),
    userJoinedAt: integer(source.userJoinedAt),
    serverNow,
    timezone: string(source.timezone),
    slotCap: integer(source.slotCap, 1),
    slotsUsed,
    reservedSlotCount,
    trialSlotCount,
    devices: visibleDevices,
    capacitySchedule: stringMap(source.capacitySchedule),
    source: string(source.source),
    sourceEnvironment: sourceEnvironment as "PRODUCTION" | "SANDBOX",
    runId,
    serverCanonical: true,
    restrictedFeatures: parseRestrictedFeatures(source.restrictedFeatures),
  };
}

function config(value: unknown): CanonicalTradeinConfig {
  const source = record(value);
  const cuts = numberArray(source.outputRatioCutsPct, 4);
  const credits = numberArray(source.creditRatesPct, 5);
  if (!cuts.every((entry, index) => index === 0 || cuts[index - 1] < entry)) return invalid();
  if (!credits.every((entry, index) => index === 0 || credits[index - 1] > entry)) return invalid();
  const earlyAccessLeadDays = integer(source.earlyAccessLeadDays, 7);
  if (![7, 14, 30, 60, 90].includes(earlyAccessLeadDays)) return invalid();
  return {
    enabled: boolean(source.enabled),
    eligibility: string(source.eligibility),
    outputRatioCutsPct: cuts,
    creditRatesPct: credits,
    requireHigherPrice: boolean(source.requireHigherPrice),
    maxDevicesPerOrder: integer(source.maxDevicesPerOrder, 1),
    earlyAccessEnabled: boolean(source.earlyAccessEnabled),
    earlyAccessLeadDays,
    source: string(source.source),
  };
}

function quote(value: unknown): CanonicalTradeinQuote {
  const source = record(value);
  const targetDeviceStatus = string(source.targetDeviceStatus).toUpperCase();
  if (targetDeviceStatus !== "ACTIVE" && targetDeviceStatus !== "INACTIVE") return invalid();
  const discountToWallet = boolean(source.discountToWallet);
  if (discountToWallet) return invalid("TRADEIN_WALLET_CREDIT_FORBIDDEN");
  const result: CanonicalTradeinQuote = {
    sourceDeviceId: integer(source.sourceDeviceId, 1),
    sourceRowVersion: integer(source.sourceRowVersion),
    targetDeviceStatus,
    sourceProductName: string(source.sourceProductName),
    targetProductId: integer(source.targetProductId, 1),
    targetProductNo: string(source.targetProductNo),
    targetProductName: string(source.targetProductName),
    sourceActualPaidUsdt: number(source.sourceActualPaidUsdt),
    sourceCurrentPriceUsdt: number(source.sourceCurrentPriceUsdt),
    cumulativeOutputUsdt: number(source.cumulativeOutputUsdt),
    // Lifetime output can exceed the current catalog price.
    outputRatioPct: number(source.outputRatioPct),
    creditRatePct: number(source.creditRatePct),
    discountUsdt: number(source.discountUsdt),
    targetPriceUsdt: number(source.targetPriceUsdt),
    payableUsdt: number(source.payableUsdt),
    walletBalanceUsdt: number(source.walletBalanceUsdt, -Infinity),
    walletShortfallUsdt: number(source.walletShortfallUsdt),
    sufficientFunds: boolean(source.sufficientFunds),
    discountToWallet: false,
    pricingSource: string(source.pricingSource),
  };
  if (
    result.sourceCurrentPriceUsdt <= 0
    || result.discountUsdt > result.targetPriceUsdt
    || result.discountUsdt > result.sourceCurrentPriceUsdt
    || result.creditRatePct > 100
    || Math.abs((result.targetPriceUsdt - result.discountUsdt) - result.payableUsdt) > 0.00001
    || Math.abs(result.walletShortfallUsdt - Math.max(0, result.payableUsdt - result.walletBalanceUsdt)) > 0.00001
    || result.sufficientFunds !== (result.walletBalanceUsdt >= result.payableUsdt)
  ) return invalid();
  return result;
}

function purchaseReceiptRecord(value: unknown): Record<string, unknown> {
  const source = { ...record(value) };
  if (source.paymentMethod === 'HDPAY_BANK' || source.paymentMethod === 'CREGIS_USDT_BSC' || source.paymentMethod === 'CREGIS_USDT_ERC20' || source.paymentMethod === 'CREGIS_USDT_TRC20') {
    for (const key of ['amountUsdt', 'walletDebitUsdt', 'walletBalanceAfterUsdt', 'discountUsdt']) {
      const raw = source[key];
      if (typeof raw === 'string') {
        const decimal = key === 'walletBalanceAfterUsdt'
          ? /^-?(0|[1-9]\d{0,11})(\.\d{1,6})?$/
          : /^(0|[1-9]\d{0,11})(\.\d{1,6})?$/;
        if (!decimal.test(raw)) return invalid();
        source[key] = Number(raw);
      }
    }
  }
  return source;
}
function externalPurchaseFields(source: Record<string, unknown>): Pick<CanonicalTradeinResult, "paymentMethod" | "amountUsdt" | "paidTotalUsdt"> {
  if (source.paymentMethod !== 'HDPAY_BANK' && source.paymentMethod !== 'CREGIS_USDT_BSC' && source.paymentMethod !== 'CREGIS_USDT_ERC20' && source.paymentMethod !== 'CREGIS_USDT_TRC20') return {};
  if (number(source.walletDebitUsdt) !== 0) return invalid();
  const paidTotalUsdt = source.paidTotalUsdt;
  if (paidTotalUsdt != null && (typeof paidTotalUsdt !== 'string' || !/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(paidTotalUsdt))) return invalid();
  return { paymentMethod: source.paymentMethod, amountUsdt: number(source.amountUsdt), paidTotalUsdt: paidTotalUsdt ?? undefined };
}
export function purchasePrincipalUsdt(receipt: CanonicalTradeinResult | CanonicalCapacityKeepResult): number {
  return receipt.paymentMethod ? receipt.amountUsdt! : receipt.walletDebitUsdt;
}
export function parseCanonicalTradeinResult(value: unknown): CanonicalTradeinResult {
  const source = purchaseReceiptRecord(value);
  const targetDeviceStatus = source.targetDeviceStatus == null ? undefined : string(source.targetDeviceStatus).toUpperCase();
  if (targetDeviceStatus !== undefined && targetDeviceStatus !== "ACTIVE" && targetDeviceStatus !== "INACTIVE") return invalid();
  const parsed = {
    ...externalPurchaseFields(source),
    tradeinNo: string(source.tradeinNo),
    orderNo: string(source.orderNo),
    sourceDeviceId: integer(source.sourceDeviceId, 1),
    targetDeviceId: integer(source.targetDeviceId, 1),
    targetDeviceStatus: targetDeviceStatus as CanonicalTradeinResult["targetDeviceStatus"],
    applicationStatus: string(source.applicationStatus).toUpperCase(),
    orderStatus: string(source.orderStatus).toUpperCase(),
    discountUsdt: number(source.discountUsdt),
    walletDebitUsdt: number(source.walletDebitUsdt),
    walletBalanceAfterUsdt: number(source.walletBalanceAfterUsdt, -Infinity),
  };
  if (parsed.applicationStatus !== "COMPLETED" || parsed.orderStatus !== "COMPLETED") return invalid();
  return parsed;
}

export function parseCanonicalCapacityKeepResult(value: unknown): CanonicalCapacityKeepResult {
  const source = purchaseReceiptRecord(value);
  const deviceStatus = string(source.deviceStatus).toUpperCase();
  const orderStatus = string(source.orderStatus).toUpperCase();
  if ((deviceStatus !== "ACTIVE" && deviceStatus !== "INACTIVE") || orderStatus !== "COMPLETED") return invalid();
  return {
    ...externalPurchaseFields(source),
    operationNo: string(source.operationNo),
    orderNo: string(source.orderNo),
    targetDeviceId: integer(source.targetDeviceId, 1),
    deviceStatus,
    orderStatus: "COMPLETED",
    walletDebitUsdt: number(source.walletDebitUsdt),
    walletBalanceAfterUsdt: number(source.walletBalanceAfterUsdt, -Infinity),
  };
}

function eligibility(value: unknown): CanonicalTradeinEligibility {
  const source = record(value);
  const decisionCodes = new Set([
    "ELIGIBLE", "NO_ELIGIBLE_SOURCE", "TRADEIN_DISABLED", "TRADEIN_ELIGIBILITY_NOT_MET",
    "TARGET_NOT_ACTIVE", "TARGET_OUT_OF_STOCK", "TARGET_NOT_RELEASED",
  ]);
  const sourceReasonCodes = new Set([
    "OK", "SOURCE_PAID_PRICE_UNAVAILABLE", "SOURCE_CURRENT_PRICE_UNAVAILABLE", "TARGET_MUST_DIFFER", "HIGHER_PRICE_REQUIRED",
  ]);
  const decisionCode = string(source.decisionCode);
  if (!decisionCodes.has(decisionCode)) return invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID");
  if (!Array.isArray(source.sources)) return invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID");
  const sources = source.sources.map((value) => {
    const row = record(value);
    const eligible = boolean(row.eligible);
    const reasonCode = string(row.reasonCode);
    if (!sourceReasonCodes.has(reasonCode)
        || eligible !== (reasonCode === "OK")) return invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID");
    const sourceProductName = nullableString(row.sourceProductName);
    if (eligible && sourceProductName === null) return invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID");
    return {
      sourceDeviceId: integer(row.sourceDeviceId, 1),
      sourceProductName,
      eligible,
      reasonCode,
    };
  });
  const targetProductId = nullableInteger(source.targetProductId);
  const targetProductName = nullableString(source.targetProductName);
  const targetPriceUsdt = nullableNumber(source.targetPriceUsdt);
  const parsed: CanonicalTradeinEligibility = {
    enabled: boolean(source.enabled),
    eligible: boolean(source.eligible),
    decisionCode,
    targetProductId,
    targetProductNo: string(source.targetProductNo),
    targetProductName,
    targetPriceUsdt,
    requireHigherPrice: boolean(source.requireHigherPrice),
    maxDevicesPerOrder: integer(source.maxDevicesPerOrder, 1),
    sources,
    decisionSource: source.decisionSource === "server" ? "server" : invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID"),
  };
  const hasTarget = parsed.targetProductId !== null;
  const hasEligibleSource = parsed.sources.some((row) => row.eligible);
  if ((hasTarget !== (parsed.targetProductName !== null && parsed.targetPriceUsdt !== null))
      || parsed.eligible !== (parsed.decisionCode === "ELIGIBLE" && hasEligibleSource)
      || (parsed.decisionCode === "ELIGIBLE" && !hasTarget)
      || (parsed.decisionCode === "TRADEIN_DISABLED" && parsed.enabled)
      || (!parsed.enabled && parsed.decisionCode !== "TRADEIN_DISABLED")
      || (parsed.decisionCode === "TRADEIN_DISABLED" && sources.length > 0)) {
    return invalid("TRADEIN_ELIGIBILITY_RESPONSE_INVALID");
  }
  return parsed;
}

function deviceCommand(
  value: unknown,
  expectedStatus: CanonicalDeviceCommandResult["status"] | ReadonlyArray<CanonicalDeviceCommandResult["status"]>,
): CanonicalDeviceCommandResult {
  const source = record(value);
  const status = string(source.status).toUpperCase();
  const expected = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
  if (!expected.includes(status as CanonicalDeviceCommandResult["status"])) return invalid("DEVICE_COMMAND_RESPONSE_INVALID");
  return {
    deviceId: integer(source.deviceId, 1),
    instanceNo: string(source.instanceNo),
    status: status as CanonicalDeviceCommandResult["status"],
    rowVersion: integer(source.rowVersion),
    alreadyApplied: status === "ACTIVE"
      ? boolean(source.alreadyActive)
      : status === "PENDING_DEACTIVATE"
        ? boolean(source.alreadyPending)
        : boolean(source.alreadyDeactivated),
  };
}

function sameMoney(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= 0.000001;
}

function assertResultMatchesQuote(
  parsed: CanonicalTradeinResult,
  expected: { sourceDeviceId: number; discountUsdt: number; payableUsdt: number; targetDeviceStatus?: "ACTIVE" | "INACTIVE" },
): CanonicalTradeinResult {
  if (parsed.sourceDeviceId !== expected.sourceDeviceId
      || (expected.targetDeviceStatus != null && parsed.targetDeviceStatus !== expected.targetDeviceStatus)
      || !sameMoney(parsed.discountUsdt, expected.discountUsdt)
      || !sameMoney(parsed.walletDebitUsdt, expected.payableUsdt)) {
    return invalid("E3_TRADEIN_RESULT_QUOTE_MISMATCH");
  }
  return parsed;
}

function nullableInteger(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return integer(value, 1);
}

function nullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return string(value);
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return number(value);
}

function capacityQuote(value: unknown): CanonicalCapacityReplaceQuote {
  const source = record(value);
  const decision = string(source.decision).toUpperCase() as CapacityReplaceDecision;
  if (!["CAPACITY_AVAILABLE", "INVENTORY_ONLY", "NO_ACTIVE_DEVICE", "REPLACE_REQUIRED"].includes(decision)) return invalid();
  const parsed: CanonicalCapacityReplaceQuote = {
    decision,
    activeDevices: integer(source.activeDevices),
    maxActiveDevices: integer(source.maxActiveDevices, 1),
    ...(source.assignableSlots !== undefined && { assignableSlots: integer(source.assignableSlots) }),
    sourceDeviceId: nullableInteger(source.sourceDeviceId),
    sourceDeviceName: nullableString(source.sourceDeviceName),
    targetProductId: integer(source.targetProductId, 1),
    targetProductNo: string(source.targetProductNo),
    targetProductName: string(source.targetProductName),
    targetPriceUsdt: number(source.targetPriceUsdt),
    payableUsdt: number(source.payableUsdt),
    walletBalanceUsdt: number(source.walletBalanceUsdt, -Infinity),
    sufficientFunds: boolean(source.sufficientFunds),
    decisionSource: source.decisionSource === "server" ? "server" : invalid(),
  };
  if (parsed.payableUsdt !== parsed.targetPriceUsdt
      || parsed.sufficientFunds !== (parsed.walletBalanceUsdt >= parsed.payableUsdt)
      || (parsed.sourceDeviceId === null) !== (parsed.sourceDeviceName === null)) return invalid();
  // Trial and unfulfilled-order reservations can fill slots below the active-device cap.
  if (parsed.assignableSlots !== undefined
      && parsed.assignableSlots > Math.max(0, parsed.maxActiveDevices - parsed.activeDevices)) return invalid();
  if (decision === "CAPACITY_AVAILABLE") {
    if (parsed.activeDevices >= parsed.maxActiveDevices || parsed.sourceDeviceId !== null || parsed.assignableSlots === 0) return invalid();
  } else if (decision === "INVENTORY_ONLY") {
    if (parsed.sourceDeviceId !== null || parsed.assignableSlots !== 0) return invalid();
  } else if (decision === "REPLACE_REQUIRED") {
    if (parsed.sourceDeviceId === null || parsed.sourceDeviceName === null) return invalid();
  } else if (decision === "NO_ACTIVE_DEVICE") {
    if (parsed.sourceDeviceId !== null || parsed.sourceDeviceName !== null) return invalid();
  } else {
    return invalid();
  }
  return parsed;
}

function validTargetNo(value: string): string {
  if (typeof value !== "string") {
    throw new ApiError({ kind: "configuration", message: "TRADEIN_TARGET_PRODUCT_INVALID" });
  }
  const normalized = value.trim();
  if (!/^[A-Za-z0-9._:-]{1,64}$/.test(normalized)) {
    throw new ApiError({ kind: "configuration", message: "TRADEIN_TARGET_PRODUCT_INVALID" });
  }
  return normalized;
}

async function sendCapacityKeep(client: ApiClient, targetProductNo: string, idempotencyKey: string, expectedPayableUsdt: number,
  authorization?: import('./payment-password-api').PaymentPasswordAuthorization): Promise<CanonicalCapacityKeepResult> {
  const key = idempotencyKey.trim();
  if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
  const payable = number(expectedPayableUsdt);
  const parsed = parseCanonicalCapacityKeepResult(await client.request<unknown>({
    method: "POST", path: "/api/app/trade-in/capacity-keep",
    retryAfterAuth: false,
    body: { ...authorization, targetProductNo: validTargetNo(targetProductNo), expectedPayableUsdt: payable }, idempotencyKey: key,
  }));
  if (!sameMoney(parsed.walletDebitUsdt, payable)) return invalid("E3_CAPACITY_KEEP_RESULT_QUOTE_MISMATCH");
  return parsed;
}

async function sendDeviceReplacement(client: ApiClient, path: string, request: DeviceReplacementRequest,
  idempotencyKey: string): Promise<DeviceReplacementResult> {
  const key = idempotencyKey.trim();
  if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
  const body = {
    oldDeviceId: integer(request.oldDeviceId, 1),
    newDeviceId: integer(request.newDeviceId, 1),
    oldExpectedVersion: integer(request.oldExpectedVersion),
    newExpectedVersion: integer(request.newExpectedVersion),
  };
  const result = record(await client.request<unknown>({ method: "POST", path, body, idempotencyKey: key }));
  const status = result.status;
  if ((status !== "PENDING" && status !== "COMPLETED" && status !== "CANCELLED")
      || result.oldDeviceId !== body.oldDeviceId || result.newDeviceId !== body.newDeviceId) return invalid();
  return { status, oldDeviceId: body.oldDeviceId, newDeviceId: body.newDeviceId };
}

export function createDeviceE3Api(client: ApiClient, mode: ApiEnvironment = "prod"): DeviceE3Api {
  const eligibilityInFlight = new Map<string, ReturnType<DeviceE3Api["eligibility"]>>();
  return {
    async fleet() {
      return fleet(await client.request<unknown>({ path: FLEET_PATH }), mode);
    },
    async giftTrial(deviceId) {
      try {
        return await client.request<OwnedGiftTrial>({
          path: `/api/devices/gift-trials/${trialDeviceId(deviceId)}`,
          parseResponseData: (data, _status, _envelope, serverNow) => ownedTrial(data, deviceId, serverNow),
        });
      } catch (cause) {
        if (cause instanceof ApiError && cause.kind === "http" && cause.status === 404) return null;
        throw cause;
      }
    },
    async stopGiftTrial(deviceId, expectedVersion, idempotencyKey) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      const receipt = trialEnd(record(await client.request<unknown>({
        method: "POST",
        path: `/api/device/${trialDeviceId(deviceId)}/deactivate`,
        body: { expectedVersion: integer(expectedVersion) },
        idempotencyKey: key,
        retryAfterAuth: "refresh-only",
      })), deviceId);
      if (receipt.reason !== "USER_STOPPED") return invalid("GIFT_TRIAL_STOP_RESPONSE_INVALID");
      return { ...receipt, reason: receipt.reason };
    },
    fleetReadCooldownUntil() {
      return client.readCooldownUntil?.(FLEET_PATH);
    },
    async tradeinConfig() {
      return config(await client.request<unknown>({ path: "/api/app/trade-in/config" }));
    },
    async eligibility(targetProductNo) {
      const normalizedTarget = validTargetNo(targetProductNo);
      const scope = remoteAccountScope.snapshot();
      const flightKey = `${scope.accountKey}:${scope.epoch}:${normalizedTarget}`;
      const pending = eligibilityInFlight.get(flightKey);
      if (pending) return pending;
      const request = client.request<unknown>({
        method: "POST",
        path: "/api/app/trade-in/eligibility",
        body: { targetProductNo: normalizedTarget },
      }).then((payload) => eligibility(payload)).finally(() => {
        if (eligibilityInFlight.get(flightKey) === request) eligibilityInFlight.delete(flightKey);
      });
      eligibilityInFlight.set(flightKey, request);
      return request;
    },
    async quote(sourceDeviceId, targetProductNo) {
      return quote(await client.request<unknown>({
        method: "POST",
        path: "/api/app/trade-in/quote",
        body: { sourceDeviceId: integer(sourceDeviceId, 1), targetProductNo: validTargetNo(targetProductNo) },
      }));
    },
    async capacityQuote(targetProductNo) {
      return capacityQuote(await client.request<unknown>({
        method: "POST",
        path: "/api/app/trade-in/capacity-quote",
        body: { targetProductNo: validTargetNo(targetProductNo) },
      }));
    },
    async capacityReplace(sourceDeviceId, targetProductNo, idempotencyKey, expectedQuote, authorization) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      if (expectedQuote.decision !== "REPLACE_REQUIRED"
          || expectedQuote.sourceDeviceId !== sourceDeviceId
          || expectedQuote.targetProductNo !== targetProductNo
          || expectedQuote.decisionSource !== "server") {
        throw new ApiError({ kind: "configuration", message: "CAPACITY_REPLACEMENT_QUOTE_CONTEXT_INVALID" });
      }
      return assertResultMatchesQuote(parseCanonicalTradeinResult(await client.request<unknown>({
        method: "POST",
        path: "/api/app/trade-in/capacity-replace",
        retryAfterAuth: false,
        body: {
          ...authorization,
          sourceDeviceId: integer(sourceDeviceId, 1),
          targetProductNo: validTargetNo(targetProductNo),
          expectedPayableUsdt: number(expectedQuote.payableUsdt),
        },
        idempotencyKey: key,
      })), {
        sourceDeviceId,
        discountUsdt: 0,
        payableUsdt: expectedQuote.payableUsdt,
      });
    },
    async capacityKeep(targetProductNo, idempotencyKey, expectedQuote, authorization) {
      if (expectedQuote.decision !== "CAPACITY_AVAILABLE"
          || expectedQuote.targetProductNo !== targetProductNo
          || expectedQuote.decisionSource !== "server") {
        throw new ApiError({ kind: "configuration", message: "CAPACITY_KEEP_QUOTE_CONTEXT_INVALID" });
      }
      return sendCapacityKeep(client, targetProductNo, idempotencyKey, expectedQuote.payableUsdt, authorization);
    },
    async replayCapacityKeep(targetProductNo, idempotencyKey, expectedPayableUsdt, authorization) {
      return sendCapacityKeep(client, targetProductNo, idempotencyKey, expectedPayableUsdt, authorization);
    },
    async submit(sourceDeviceId, targetProductNo, idempotencyKey, expectedQuote, authorization) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      if (expectedQuote.sourceDeviceId !== sourceDeviceId
          || expectedQuote.targetProductNo !== targetProductNo
          || !["ACTIVE", "INACTIVE"].includes(expectedQuote.targetDeviceStatus)) {
        throw new ApiError({ kind: "configuration", message: "TRADEIN_QUOTE_CONTEXT_INVALID" });
      }
      return assertResultMatchesQuote(parseCanonicalTradeinResult(await client.request<unknown>({
        method: "POST",
        path: "/api/app/trade-in/submit",
        retryAfterAuth: false,
        body: {
          ...authorization,
          sourceDeviceId: integer(sourceDeviceId, 1),
          expectedSourceVersion: integer(expectedQuote.sourceRowVersion),
          targetProductNo: validTargetNo(targetProductNo),
          expectedPayableUsdt: number(expectedQuote.payableUsdt),
          expectedDiscountUsdt: number(expectedQuote.discountUsdt),
        },
        idempotencyKey: key,
      })), expectedQuote);
    },
    replaceDevice(request, idempotencyKey) {
      return sendDeviceReplacement(client, "/api/devices/slot-replacement", request, idempotencyKey);
    },
    cancelDeviceReplacement(request, idempotencyKey) {
      return sendDeviceReplacement(client, "/api/devices/slot-replacement/cancel", request, idempotencyKey);
    },
    async activate(deviceId, expectedVersion, clientMaxDevices, idempotencyKey) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      const id = integer(deviceId, 1);
      const result = deviceCommand(await client.request<unknown>({
        method: "POST",
        path: "/api/devices/activate",
        body: { deviceId: id, expectedVersion: integer(expectedVersion), clientMaxDevices: integer(clientMaxDevices, 1) },
        idempotencyKey: key,
      }), "ACTIVE");
      if (result.deviceId !== id || result.rowVersion < expectedVersion) return invalid("DEVICE_COMMAND_RESPONSE_INVALID");
      return result;
    },
    async deactivate(deviceId, expectedVersion, idempotencyKey) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      const id = integer(deviceId, 1);
      const result = deviceCommand(await client.request<unknown>({
        method: "POST",
        path: `/api/device/${deviceId}/deactivate`,
        body: { expectedVersion: integer(expectedVersion) },
        idempotencyKey: key,
      }), ["PENDING_DEACTIVATE", "DEACTIVATED"]);
      if (result.deviceId !== id || result.rowVersion < expectedVersion) return invalid("DEVICE_COMMAND_RESPONSE_INVALID");
      return result;
    },
    async deactivateAfterTask(deviceId, expectedVersion, idempotencyKey) {
      const key = idempotencyKey.trim();
      if (!key) throw new ApiError({ kind: "configuration", message: "IDEMPOTENCY_KEY_REQUIRED" });
      const id = integer(deviceId, 1);
      const result = deviceCommand(await client.request<unknown>({
        method: "POST",
        path: `/api/device/${deviceId}/deactivate-after-task`,
        body: { expectedVersion: integer(expectedVersion) },
        idempotencyKey: key,
      }), ["PENDING_DEACTIVATE", "DEACTIVATED"]);
      if (result.deviceId !== id || result.rowVersion < expectedVersion) return invalid("DEVICE_COMMAND_RESPONSE_INVALID");
      return result;
    },
  };
}
