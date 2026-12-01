import { apiRuntimeClientOrigin } from "@/api/runtime";

const historyKey = "nxVietQrHostedReturn";

type HostedReturn = {
  accountKey: string;
  environment: string;
  baseUrl: string;
  intentNo: string;
  fromHome: boolean;
};

export function readVietQrHostedReturn(accountKey: string): HostedReturn | null {
  // #ifdef H5
  if (typeof window === "undefined") return null;
  const entry = window.history.state?.[historyKey] as Partial<HostedReturn> | undefined;
  if (!entry || entry.accountKey !== accountKey
    || entry.environment !== apiRuntimeClientOrigin.environment || entry.baseUrl !== apiRuntimeClientOrigin.baseUrl
    || typeof entry.intentNo !== "string" || !entry.intentNo.trim() || entry.intentNo.length > 64
    || typeof entry.fromHome !== "boolean") return null;
  return entry as HostedReturn;
  // #endif
  // #ifndef H5
  return null;
  // #endif
}

export function recordVietQrHostedReturn(accountKey: string, intentNo: string, fromHome: boolean): void {
  // #ifdef H5
  if (typeof window === "undefined") return;
  window.history.replaceState({
    ...window.history.state,
    [historyKey]: { ...apiRuntimeClientOrigin, accountKey, intentNo, fromHome },
  }, "");
  // #endif
}

export function clearVietQrHostedReturn(): void {
  // #ifdef H5
  if (typeof window === "undefined" || !window.history.state?.[historyKey]) return;
  const state = { ...window.history.state };
  delete state[historyKey];
  window.history.replaceState(state, "");
  // #endif
}
