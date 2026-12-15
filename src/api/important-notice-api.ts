import type { ServerLanguage } from "@/i18n";
import type { ApiClient } from "./api-client";
import { ApiError } from "./errors";

export type ImportantNoticeAction =
  | { type: "IM"; imTool: "TELEGRAM" | "WHATSAPP" | "OTHER"; url: string }
  | { type: "SUPPORT_CHAT" }
  | { type: "PAGE"; route: string };

export interface ImportantNotice {
  noticeNo: string;
  eventKey: `VRANK_V${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}` | "FIRST_PURCHASE" | "FIRST_WITHDRAWAL" | "WITHDRAWAL_FROZEN" | "PURCHASE_REVIEW";
  category: "CONGRATS" | "FUNDS";
  title: string;
  reward: string;
  body: string;
  note: string;
  buttonLabel: string;
  action: ImportantNoticeAction;
  advisorId?: number;
  createdAt: string;
  expiresAt: string;
}

const root = "/api/app/important-notice";
function invalid(): never {
  throw new ApiError({ kind: "protocol", message: "IMPORTANT_NOTICE_RESPONSE_INVALID" });
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}
function text(value: unknown, optional = false): string {
  return typeof value === "string" && (optional || value.trim()) ? value : invalid();
}

function parseAction(value: unknown): ImportantNoticeAction {
  const { type, imTool, url, route } = record(value);
  if (type === "SUPPORT_CHAT") return { type };
  if (type === "PAGE" && typeof route === "string" && /^\/(?!\/)[^\s\\]*$/.test(route)) return { type, route };
  if (type !== "IM" || typeof url !== "string") return invalid();
  // App Plus has no browser URL constructor. Only pass absolute HTTPS links to the system.
  const parts = /^https:\/\/(\[[\da-f:.]+\]|[a-z\d.-]+)(?::(\d{1,5}))?(\/[^?#\s\\]*)?(?:[?#][^\s\\]*)?$/i.exec(url);
  if (!parts || Number(parts[2]) > 65535) return invalid();
  if (imTool === "OTHER") return { type, imTool, url };
  if (imTool !== "TELEGRAM" && imTool !== "WHATSAPP") return invalid();
  if (parts[1].toLowerCase() !== (imTool === "TELEGRAM" ? "t.me" : "wa.me") || !parts[3]?.replace(/\//g, "")) return invalid();
  return { type, imTool, url };
}

function parseNotice(value: unknown, expectedNo?: string): ImportantNotice | null {
  if (value === null) return null;
  const row = record(value);
  const noticeNo = text(row.noticeNo);
  const eventKey = text(row.eventKey);
  const { category, advisorId } = row;
  const action = parseAction(row.action);
  const reward = text(row.reward, true);
  if (expectedNo && (noticeNo !== expectedNo || category !== "CONGRATS")) return invalid();
  if (category === "FUNDS") {
    if (!["WITHDRAWAL_FROZEN", "PURCHASE_REVIEW"].includes(eventKey) || reward || action.type !== "SUPPORT_CHAT") return invalid();
  } else if (category !== "CONGRATS" || !/^(VRANK_V[1-8]|FIRST_PURCHASE|FIRST_WITHDRAWAL)$/.test(eventKey)) return invalid();
  if (advisorId != null && (action.type !== "IM" || typeof advisorId !== "number" || !Number.isSafeInteger(advisorId) || advisorId < 1)) return invalid();
  return { noticeNo, eventKey: eventKey as ImportantNotice["eventKey"], category, action, reward,
    title: text(row.title), body: text(row.body).replace(/\r\n?|\n/g, " "), note: text(row.note, true).replace(/\r\n?|\n/g, " "),
    buttonLabel: text(row.buttonLabel),
    ...(typeof advisorId === "number" && { advisorId }), createdAt: text(row.createdAt), expiresAt: text(row.expiresAt) };
}

export function createImportantNoticeApi(client: ApiClient) {
  return {
    async pending(locale: ServerLanguage, signal: AbortSignal) {
      try {
        const data = await client.request({ method: "GET", path: `${root}?locale=${locale}`, signal });
        return parseNotice(record(data).pending);
      } catch (cause) {
        if (cause instanceof ApiError && (cause.status === 404 || cause.code === 404)) return null;
        throw cause;
      }
    },
    async detail(no: string, locale: ServerLanguage, signal: AbortSignal) {
      const data = await client.request({ method: "GET", path: `${root}/${encodeURIComponent(no)}?locale=${locale}`, signal });
      return parseNotice(record(data).notice, no);
    },
    async report(no: string, event: "shown" | "acted", signal: AbortSignal) {
      await client.request({ method: "POST", path: `${root}/${encodeURIComponent(no)}/${event}`, signal });
    },
  };
}
