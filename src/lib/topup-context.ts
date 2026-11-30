import { navReplace } from "@/lib/route";

/**
 * The purchase / order / trial context of the top-up home (wallet-topup onLoad), carried through the USDT sub-pages as
 * query parameters so a way back to the home or the bank channel keeps it (hd-design-topup2 §3.2 B).
 */
const KEYS = ["orderNo", "amount", "shortfall", "name", "deadline", "trialTopup"] as const;

export function topupContextQuery(query: Record<string, string | undefined> | undefined): string {
  const params: string[] = [];
  for (const key of KEYS) {
    const value = query?.[key];
    if (value !== undefined && value !== "") params.push(`${key}=${encodeURIComponent(decodeSafe(value))}`);
  }
  return params.join("&");
}

function decodeSafe(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function withTopupContext(path: string, context: string, extra = ""): string {
  const query = [extra, context].filter(Boolean).join("&");
  return query ? `${path}?${query}` : path;
}

function stackRoutes(): string[] {
  try { return getCurrentPages().map((page) => (page.route ?? "").replace(/^\//, "")); }
  catch { return []; }
}

/** True when the page right under this one is the given route (a back then returns to it). */
export function previousRouteIs(route: string): boolean {
  const routes = stackRoutes();
  return routes[routes.length - 2] === route;
}

let pendingChannel: "bank" | "pay" | null = null;
/** The home reads this on show: a sub-page asked it to open the bank channel, or to run its own 「返回继续支付」. */
export function takePendingTopupChannel(): "bank" | "pay" | null {
  const channel = pendingChannel;
  pendingChannel = null;
  return channel;
}

/**
 * 改用银行卡支付 from a USDT sub-page: back to the top-up home already in the stack (it keeps its purchase, order or trial
 * context and its trial record) and open its bank channel; with no home under it, open one with the carried context.
 */
export function openTopupBank(context: string): void {
  const routes = stackRoutes();
  const home = routes.lastIndexOf("pages/me/wallet-topup");
  if (home >= 0 && home < routes.length - 1) {
    pendingChannel = "bank";
    uni.navigateBack({ delta: routes.length - 1 - home, fail: () => { pendingChannel = null; } });
    return;
  }
  void navReplace(withTopupContext("/pages/me/wallet-topup", context, "channel=bank"));
}

/**
 * A trial 「返回继续支付」 from a USDT sub-page goes back to the top-up home under it and lets the home forward to the
 * checkout itself (patch ND4): the home replaces itself with the checkout and marks the return as forwarded, so its
 * APP-PLUS unload keeps the trial record. False when no home is under this page (the caller forwards directly; a
 * sub-page clears nothing on unload).
 */
export function returnThroughTopupHome(): boolean {
  const routes = stackRoutes();
  const home = routes.lastIndexOf("pages/me/wallet-topup");
  if (home < 0 || home === routes.length - 1) return false;
  pendingChannel = "pay";
  uni.navigateBack({ delta: routes.length - 1 - home, fail: () => { pendingChannel = null; } });
  return true;
}
