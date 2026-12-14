import { displayTimestamp, formatDayMonth, formatDisplayDateTime, formatDisplayTime } from "@/lib/display-date";
import { formatGroupedAmount } from "@/lib/amount-display";
import { fmt } from "@/i18n/format";
import { getProductMedia } from "@/lib/product-media";
import type { Messages } from "@/i18n/messages/en";
import type { Device } from "@/store/types";

export type GiftTrialCopy = Messages["giftTrial"];

export type GiftTrialRemaining =
  | { readonly ms: number; readonly unit: "due" }
  | { readonly ms: number; readonly unit: "days"; readonly count: number }
  | { readonly ms: number; readonly unit: "hours"; readonly count: number }
  | { readonly ms: number; readonly unit: "under-hour" }
  | null;

export interface GiftTrialEndsAtParts {
  before: string;
  time: string;
  after: string;
}

const COMMA_TIME_LOCALES = new Set(["en", "ru"]);
const NUMERIC_DAY_MONTH_LOCALES = new Set(["vi", "kk", "uz"]);

/** Floors days/hours per store remaining model; unknown returns "—". */
export function formatGiftTrialRemaining(
  remaining: GiftTrialRemaining,
  copy: Pick<GiftTrialCopy, "remainingDaysOne" | "remainingDays" | "remainingHoursOne" | "remainingHours" | "remainingUnderHour">,
): string {
  if (!remaining) return "—";
  if (remaining.unit === "days") {
    return remaining.count === 1 ? copy.remainingDaysOne : fmt(copy.remainingDays, { n: remaining.count });
  }
  if (remaining.unit === "hours") {
    return remaining.count === 1 ? copy.remainingHoursOne : fmt(copy.remainingHours, { n: remaining.count });
  }
  // Both under-hour and due (awaiting authoritative owner read) stay under 1h until server confirms ENDED.
  return copy.remainingUnderHour;
}

/** Compact local deadline/end timestamp matching the approved prototype; includes year across years. */
export function formatGiftTrialDateTime(
  value: number | string | null | undefined,
  locale: string,
  referenceNow = Date.now(),
): string {
  const ts = displayTimestamp(value);
  if (ts === null) return "—";
  const date = new Date(ts);
  const current = new Date(referenceNow);
  if (Number.isNaN(date.getTime())) return "—";
  if (Number.isFinite(current.getTime()) && date.getFullYear() !== current.getFullYear()) {
    return formatDisplayDateTime(ts, locale, false);
  }
  const time = formatDisplayTime(ts, false);
  const lang = locale.split("-")[0];
  const month = date.getMonth() + 1;
  const day = date.getDate();
  if (NUMERIC_DAY_MONTH_LOCALES.has(lang)) {
    return `${formatDayMonth(month, day, locale, true)} ${time}`;
  }
  let dayLabel = "";
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function"
      && Intl.DateTimeFormat.supportedLocalesOf(locale).length) {
      const formatted = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(date);
      if (!/\bM\d+\b/.test(formatted)) dayLabel = formatted;
    }
  } catch {
    // Fall back to numeric day/month when native Intl is incomplete.
  }
  if (!dayLabel) dayLabel = formatDayMonth(month, day, locale, true);
  return COMMA_TIME_LOCALES.has(lang) ? `${dayLabel}, ${time}` : `${dayLabel} ${time}`;
}

/** Splits the localized "{time} 到期" / "Ends {time}" template so the timestamp keeps emphasis in every locale. */
export function splitGiftTrialEndsAt(template: string, timeText: string): GiftTrialEndsAtParts {
  const token = "{time}";
  const idx = template.indexOf(token);
  if (idx < 0) return { before: template, time: "", after: "" };
  return {
    before: template.slice(0, idx),
    time: timeText,
    after: template.slice(idx + token.length),
  };
}

/** Formats daily UVT config string; "0" is a real value, missing/invalid is "—". */
export function formatGiftTrialDailyUvt(raw: string | null | undefined): string {
  if (raw == null || raw.trim() === "") return "—";
  const formatted = formatGroupedAmount(raw, "full");
  return formatted === "-" ? "—" : formatted;
}

/** Formats earn-stage realized today UVT; real zero omits "+". */
export function formatGiftTrialTodayUvt(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const formatted = formatGroupedAmount(value, "full");
  if (formatted === "-") return "—";
  return value > 0 ? `+${formatted}` : formatted;
}

/** Formats ended reason + timestamp; unknown reason or missing timestamp returns "—". */
export function formatGiftTrialEndedAt(
  reason: "USER_STOPPED" | "EXPIRED" | null | undefined,
  endedAt: number | null | undefined,
  copy: Pick<GiftTrialCopy, "endedStopped" | "endedExpired">,
  locale: string,
  referenceNow = Date.now(),
): string {
  if (endedAt == null) return "—";
  const time = formatGiftTrialDateTime(endedAt, locale, referenceNow);
  if (time === "—") return "—";
  if (reason === "USER_STOPPED") return fmt(copy.endedStopped, { time });
  if (reason === "EXPIRED") return fmt(copy.endedExpired, { time });
  return time;
}

/** Resolves SKU artwork strictly from this device's own imageUrl or catalog productNo, never another device. */
export function resolveGiftTrialImage(
  device: Pick<Device, "imageUrl" | "productNo" | "productCode"> | null | undefined,
  productNo?: string | null,
): string | null {
  if (device?.imageUrl) return device.imageUrl;
  const code = productNo || device?.productNo || device?.productCode;
  return code ? getProductMedia(code)?.src ?? null : null;
}
