import type { ApiClient } from "./api-client";
import { ApiError, isRobotOperationForbidden } from "./errors";
import { parseServerTimestamp } from "./server-time";

export interface GiftCodeRewardUsdt {
  amount?: string | null;
  status?: "AVAILABLE" | "PENDING_REVIEW" | string | null;
}

export interface GiftCodeRewardUvt {
  amount?: string | null;
}

export interface GiftCodeRewardSpinTickets {
  count?: number | null;
  usableNow?: boolean | null;
}

export interface GiftCodeRewardDevice {
  deviceId?: string | number | null;
  productNo?: string | null;
  productCode?: string | null;
  productName?: string | null;
  trialDays?: number | null;
  endsAt?: string | number | null;
  dailyUvt?: string | null;
  state?: "ACTIVE" | "ENDED" | null;
}

export interface GiftCodeClaimResult {
  claimId?: string | null;
  claimedAt?: string | number | null;
  maskedCode?: string | null;
  replayed?: boolean | null;
  rewards: {
    usdt?: GiftCodeRewardUsdt | null;
    uvt?: GiftCodeRewardUvt | null;
    spinTickets?: GiftCodeRewardSpinTickets | null;
    device?: GiftCodeRewardDevice | null;
  };
}

export type GiftCodeRecordItem = GiftCodeClaimResult & { claimId: string };
interface ClaimsPage { items: GiftCodeRecordItem[]; nextCursor: string | null }

const refusals = {
  GIFT_CODE_ACCOUNT_INELIGIBLE: "account_ineligible",
  GIFT_CODE_RISK_RESTRICTED: "account_ineligible",
  GIFT_CODE_LOCKED: "locked_past",
  GIFT_CODE_PAUSED: "paused",
  GIFT_CODE_INVALID_FORMAT: "invalid_format",
  GIFT_CODE_NOT_FOUND: "not_found",
  GIFT_CODE_ALREADY_CLAIMED: "already_claimed",
  GIFT_CODE_ALREADY_CLAIMED_BY_SELF: "already_claimed_by_self",
  GIFT_CODE_EXPIRED: "expired",
  GIFT_CODE_VOIDED: "voided",
  GIFT_CODE_NOT_ACTIVE: "not_active",
  GIFT_CODE_LIMIT_REACHED: "limit_reached",
  GIFT_CODE_SLOT_FULL: "slot-full",
  GIFT_CODE_OUT_OF_STOCK: "trial_unavailable",
  GIFT_CODE_PRODUCT_UNAVAILABLE: "trial_unavailable",
  GIFT_CODE_NO_CAPACITY: "trial_unavailable",
} as const;
const acceptedResponses = Object.keys(refusals).map(message => ({ status: 409, code: 409, message }));

export type GiftClaimResponse =
  | { ok: true; result: GiftCodeClaimResult }
  | { ok: false; kind: typeof refusals[keyof typeof refusals]; message: string; lockedUntil: number | null };

function invalid(): never {
  throw new ApiError({ kind: "protocol", message: "GIFT_CODE_RESPONSE_INVALID" });
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function id(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? String(value) : text(value);
}

function amount(value: unknown) {
  return typeof value === "string" && /^\d+(?:\.\d{1,6})?$/.test(value) ? value : null;
}

function timestamp(value: unknown) {
  return typeof value === "string" && /(Z|[+-]\d{2}:\d{2})$/.test(value) ? parseServerTimestamp(value) : null;
}

// Optional facts stay unknown. A missing reward group cannot confirm a claim.
function claim(value: unknown): GiftCodeRecordItem {
  const row = object(value);
  const claimId = id(row?.claimId);
  const rewards = object(row?.rewards);
  const usdt = object(rewards?.usdt);
  const uvt = object(rewards?.uvt);
  const spin = object(rewards?.spinTickets);
  const device = object(rewards?.device);
  if (!row || !claimId || !(usdt || uvt || spin || device)) return invalid();
  return {
    claimId,
    claimedAt: timestamp(row.claimedAt),
    maskedCode: text(row.maskedCode),
    replayed: typeof row.replayed === "boolean" ? row.replayed : null,
    rewards: {
      usdt: usdt && { amount: amount(usdt.amount), status: text(usdt.status) },
      uvt: uvt && { amount: amount(uvt.amount) },
      spinTickets: spin && {
        count: typeof spin.count === "number" && Number.isSafeInteger(spin.count) ? spin.count : null,
        usableNow: typeof spin.usableNow === "boolean" ? spin.usableNow : null,
      },
      device: device && {
        deviceId: id(device.deviceId),
        productNo: text(device.productNo) ?? text(device.productCode),
        productName: text(device.productName),
        trialDays: typeof device.trialDays === "number" && Number.isSafeInteger(device.trialDays) ? device.trialDays : null,
        endsAt: timestamp(device.endsAt),
        dailyUvt: device.dailyUvt === 0 ? "0" : amount(device.dailyUvt),
        state: device.state === "ACTIVE" || device.state === "ENDED" ? device.state : null,
      },
    },
  };
}

const claimsPath = (cursor = "") => `/api/gift-codes/claims?cursor=${encodeURIComponent(cursor)}&limit=20`;

export function createGiftCodeApi(client: ApiClient) {
  return {
    async claim(code: string, idempotencyKey: string): Promise<GiftClaimResponse> {
      try {
        return await client.request<GiftClaimResponse>({
          method: "POST", path: "/api/gift-codes/claim", body: { code }, idempotencyKey,
          retryAfterAuth: "refresh-only", acceptedResponses,
          parseResponseData(data, status, { message }): GiftClaimResponse {
            if (status !== 409) return { ok: true, result: claim(data) };
            return { ok: false, message, kind: refusals[message as keyof typeof refusals],
              lockedUntil: timestamp(object(data)?.lockedUntil) };
          },
        });
      } catch (error) {
        // The robot filter can omit data entirely. Terminal session errors stay with api-client.
        if (error instanceof ApiError && (isRobotOperationForbidden(error) || error.kind === "http" && error.status === 403)) {
          return { ok: false, message: error.message, kind: "account_ineligible", lockedUntil: null };
        }
        throw error;
      }
    },
    async claims(cursor = ""): Promise<ClaimsPage> {
      const page = object(await client.request({ method: "GET", path: claimsPath(cursor) }));
      if (!page || !Array.isArray(page.items) || !(page.nextCursor === null
          || typeof page.nextCursor === "string" && page.nextCursor.trim())) return invalid();
      return { items: page.items.map(claim), nextCursor: page.nextCursor };
    },
    retryNotBefore: () => client.readCooldownUntil?.(claimsPath()) ?? 0,
  };
}
