import { formatGroupedAmount } from "@/lib/amount-display";
import { displayTimestamp, formatDayMonth, formatDisplayDate, formatDisplayTime } from "@/lib/display-date";
import { dateLocale } from "@/i18n/format";

/** Standard gift-code length (24 characters displayed in 6 groups of 4). */
export const GIFT_CODE_STANDARD_LENGTH = 24;
export const GIFT_CODE_GROUP_SIZE = 4;
export const GIFT_CODE_STANDARD_GROUPS = 6;

export type GiftCodeSheetState =
  | "form"
  | "submitting"
  | "unconfirmed"
  | "result"
  | "slot-full";

export type GiftCodeInlineErrorKind =
  | "invalid_format"
  | "not_found"
  | "already_claimed"
  | "expired"
  | "voided"
  | "not_active";

export type GiftCodeToastRejectionKind =
  | "limit_reached"
  | "already_claimed_by_self"
  | "trial_unavailable";

export type GiftCodeHintRejectionKind =
  | "lock10"
  | "locked"
  | "locked_past"
  | "paused"
  | "account_ineligible";

export type GiftCodeRejectionKind =
  | GiftCodeInlineErrorKind
  | GiftCodeToastRejectionKind
  | GiftCodeHintRejectionKind;

export interface GiftCodeRejection {
  kind: GiftCodeRejectionKind;
  /** ISO 8601 timestamp with timezone (or epoch ms) for `lock10` / `locked`; missing renders "—". */
  lockedUntil?: string | number | null;
  /** Monotonic sequence for re-triggering toast rejections on repeated attempts. */
  seq?: number;
}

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
  dailyUvt?: string | number | null;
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

/**
 * Normalizes user-typed or pasted gift code input per PRD §2:
 * removes whitespace and hyphens and uppercases without silently truncating.
 */
export function normalizeGiftCode(raw: string): string {
  return raw.replace(/[\s\-–—−]+/g, "").toUpperCase();
}

export interface GiftCodeDisplayGroup {
  index: number;
  beforeCaret: string;
  hasCaret: boolean;
  afterCaret: string;
  dots: number;
}

/**
 * Splits normalized code characters into 4-character groups (minimum 6 groups when non-empty),
 * placing dot placeholders for unfilled slots up to 24 characters and optional caret placement.
 */
export function buildGiftCodeGroups(
  normalized: string,
  showCaret: boolean,
  caretIndex: number,
): GiftCodeDisplayGroup[] {
  const len = normalized.length;
  const groupCount = Math.max(GIFT_CODE_STANDARD_GROUPS, Math.ceil(len / GIFT_CODE_GROUP_SIZE));
  const clampedCaret = Math.max(0, Math.min(caretIndex, len));
  // At exactly 24 filled chars with caret at end, omit trailing caret to match prototype sheet-filled.
  const renderCaret = showCaret && !(len === GIFT_CODE_STANDARD_LENGTH && clampedCaret === len);
  const caretGroup = renderCaret ? Math.min(Math.floor(clampedCaret / GIFT_CODE_GROUP_SIZE), groupCount - 1) : -1;
  const caretOffset = renderCaret
    ? (clampedCaret === len && len > GIFT_CODE_STANDARD_LENGTH && len % GIFT_CODE_GROUP_SIZE === 0
        ? GIFT_CODE_GROUP_SIZE
        : clampedCaret % GIFT_CODE_GROUP_SIZE)
    : -1;
  const targetCaretGroup = renderCaret && clampedCaret === len && len > GIFT_CODE_STANDARD_LENGTH && len % GIFT_CODE_GROUP_SIZE === 0
    ? groupCount - 1
    : caretGroup;

  const groups: GiftCodeDisplayGroup[] = [];
  for (let g = 0; g < groupCount; g++) {
    const chunk = normalized.slice(g * GIFT_CODE_GROUP_SIZE, (g + 1) * GIFT_CODE_GROUP_SIZE);
    const dots = g < GIFT_CODE_STANDARD_GROUPS ? Math.max(0, GIFT_CODE_GROUP_SIZE - chunk.length) : 0;
    const hasCaret = renderCaret && g === targetCaretGroup;
    if (hasCaret) {
      const splitAt = Math.min(caretOffset, chunk.length);
      groups.push({
        index: g,
        beforeCaret: chunk.slice(0, splitAt),
        hasCaret: true,
        afterCaret: chunk.slice(splitAt),
        dots,
      });
    } else {
      groups.push({
        index: g,
        beforeCaret: chunk,
        hasCaret: false,
        afterCaret: "",
        dots,
      });
    }
  }
  return groups;
}

export function formatGiftMaskedCode(raw: string | null | undefined): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "—";
  const match = /^([A-Za-z0-9]{4})\s*([·•*.…-]+)\s*([A-Za-z0-9]{4})$/.exec(value);
  if (!match) return value;
  return `${match[1]}\u00A0····\u00A0${match[3]}`;
}

export function formatGiftAmount(value: string | number | null | undefined): string {
  const formatted = formatGroupedAmount(value, "full");
  return formatted === "-" ? "—" : formatted;
}

export function formatGiftLockedTime(value: string | number | null | undefined): string {
  return formatDisplayTime(value);
}

export function formatGiftExpiryTime(value: string | number | null | undefined, lang: string): string {
  const timestamp = displayTimestamp(value);
  if (timestamp === null) return "—";
  const time = formatDisplayTime(timestamp);
  if (time === "—") return "—";
  const date = new Date(timestamp);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const sameYear = date.getFullYear() === new Date().getFullYear();
  if (!sameYear) return `${formatDisplayDate(timestamp, lang)} ${time}`;
  const dotted = lang === "ru" || lang === "kk" || lang === "uz";
  try {
    const tag = dateLocale();
    if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
      const formatted = new Intl.DateTimeFormat(tag, { month: "short", day: "numeric" }).format(date);
      if (formatted && !/\bM\d+\b/.test(formatted)) {
        const compact = formatted.replace(/\s+/g, "\u00A0");
        return dotted ? `${compact}, ${time}` : `${compact} ${time}`;
      }
    }
  } catch { /* Fallback to numeric day-month below when native Intl is incomplete. */ }
  const fallback = formatDayMonth(month, day, lang);
  return dotted ? `${fallback}, ${time}` : `${fallback} ${time}`;
}

export function splitTemplatePlaceholder(template: string, token: string): { before: string; after: string } {
  const idx = template.indexOf(token);
  if (idx === -1) return { before: template, after: "" };
  return { before: template.slice(0, idx), after: template.slice(idx + token.length) };
}

export type GiftCodeDict = Readonly<Record<string, string | undefined>>;

const PLURAL_SUFFIX: Readonly<Record<string, string>> = {
  one: "One",
  few: "Few",
  many: "Many",
};

/**
 * Selects a localized plural template from `dict` via `Intl.PluralRules(locale).select(n)`
 * (`${baseKey}One` / `${baseKey}Few` / `${baseKey}Many`), falling back to `dict[baseKey]`
 * when no plural-category key exists or `n` is not finite.
 */
export function selectGiftPluralTemplate(
  dict: GiftCodeDict,
  baseKey: string,
  n: number | null | undefined,
  locale: string,
): string {
  const fallback = dict[baseKey] ?? "";
  if (n == null || !Number.isFinite(n)) return fallback;
  let category: string | null = null;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.PluralRules === "function") {
      category = new Intl.PluralRules(locale).select(n);
    }
  } catch {
    category = null;
  }
  if (!category && n === 1) category = "one";
  const suffix = category ? PLURAL_SUFFIX[category] : undefined;
  if (suffix) {
    const candidate = dict[`${baseKey}${suffix}`];
    if (typeof candidate === "string" && candidate.length > 0) return candidate;
  }
  return fallback;
}

export function getGiftOptionalCopy(dict: GiftCodeDict, key: string): string | undefined {
  const value = dict[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function splitSpinTicketDisplay(
  rawCount: number | null | undefined,
  dict: GiftCodeDict,
  locale: string,
): { before: string; count: string; after: string } {
  const missing = rawCount == null || !Number.isFinite(rawCount);
  const template = selectGiftPluralTemplate(dict, "spins", rawCount, locale);
  const countText = missing ? "—" : formatGroupedAmount(rawCount, "full");
  const idx = template.indexOf("{n}");
  if (idx !== -1) {
    return {
      before: template.slice(0, idx).trim(),
      count: countText,
      after: template.slice(idx + 3).trim(),
    };
  }
  if (!missing && rawCount === 1) {
    const match = /^([\s\S]*?)1([\s\S]*)$/.exec(template);
    if (match) return { before: match[1].trim(), count: "1", after: match[2].trim() };
    return { before: "", count: "1", after: "" };
  }
  return { before: "", count: countText, after: template.trim() };
}

export function splitDailyUvtDisplay(
  rawDailyUvt: string | number | null | undefined,
  template: string,
): { before: string; num: string; mid: string; hasUvt: boolean; after: string } {
  const num = formatGiftAmount(rawDailyUvt);
  const { before, after: rest } = splitTemplatePlaceholder(template, "{n}");
  const uvtIdx = rest.indexOf("UVT");
  if (uvtIdx === -1) {
    return { before, num, mid: rest, hasUvt: false, after: "" };
  }
  return {
    before,
    num,
    mid: rest.slice(0, uvtIdx),
    hasUvt: true,
    after: rest.slice(uvtIdx + 3),
  };
}

export const GIFT_CODE_INLINE_ERROR_KINDS: ReadonlySet<GiftCodeRejectionKind> = new Set<GiftCodeRejectionKind>([
  "invalid_format",
  "not_found",
  "already_claimed",
  "expired",
  "voided",
  "not_active",
]);

export const GIFT_CODE_TOAST_REJECTION_KINDS: ReadonlySet<GiftCodeRejectionKind> = new Set<GiftCodeRejectionKind>([
  "limit_reached",
  "already_claimed_by_self",
  "trial_unavailable",
]);
