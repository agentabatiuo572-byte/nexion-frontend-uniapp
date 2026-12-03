import { browserRouteEntry, navBack, navBackThroughBrowserHistory, navReplace } from "@/lib/route";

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
export function previousRouteIs(route: string, delta = 1): boolean {
  const routes = stackRoutes();
  return routes[routes.length - 1 - delta] === route;
}

type PendingChannel = { channel: "bank" } | { channel: "pay"; trialTopup: string } | { channel: "leave" };
let pendingChannel: PendingChannel | null = null;
/** The home reads this on show: a sub-page asked it to open the bank channel, or to run its own 「返回继续支付」 for a trial. */
export function takePendingTopupChannel(): PendingChannel | null {
  const channel = pendingChannel;
  pendingChannel = null;
  return channel;
}

const HOME = "pages/me/wallet-topup";
const PURCHASE = "/pages/store/checkout";
const TOPUP_ROUTES = [`/${HOME}`, "/pages/me/usdt-topup", "/pages/me/usdt-address"];
const pathOf = (href: string | null) => href?.split("?")[0];
let lastPurchaseTopupEntry: { current: string; checkout: string } | null = null;

/** Keep the existing checkout link on each top-up history entry, outside the shareable URL. */
export function purchaseTopupCheckoutInHistory(): string | null {
  const entry = browserRouteEntry();
  if (!entry?.back || !TOPUP_ROUTES.includes(pathOf(entry.current) ?? "")) return null;
  const state = window.history.state;
  const previous = lastPurchaseTopupEntry;
  const checkout = pathOf(entry.current) === `/${HOME}` && pathOf(entry.back) === PURCHASE
    ? entry.back
    : TOPUP_ROUTES.includes(pathOf(entry.back) ?? "")
      ? state.__nxPurchaseTopupBack ?? (previous?.current === entry.back ? previous.checkout : null)
      : null;
  if (typeof checkout !== "string" || pathOf(checkout) !== PURCHASE) return null;
  lastPurchaseTopupEntry = { current: entry.current, checkout };
  if (state.__nxPurchaseTopupBack !== checkout) window.history.replaceState({ ...state, __nxPurchaseTopupBack: checkout }, "");
  return checkout;
}

/**
 * Back to the top-up home under this page, with the request it reads on show; false when no home is under this page. On
 * H5 a dialog closed by a navigation leaves its history entry between two pages (use-dialog-a11y layer entries), so one
 * back over several pages stops a page short of the home (accept 4, 6): the back repeats until the home is on top. The
 * App's page stack has no such entries and gets there in one step.
 */
function backToTopupHome(pending: PendingChannel): boolean {
  const start = stackRoutes();
  const home = start.lastIndexOf(HOME);
  if (home < 0 || home === start.length - 1) return false;
  pendingChannel = pending;
  void (async () => {
    for (let step = 0; step < 4; step++) {
      const routes = stackRoutes();
      const at = routes.lastIndexOf(HOME);
      if (at < 0 || at === routes.length - 1) break;
      const ok = await new Promise<boolean>((resolve) =>
        uni.navigateBack({ delta: routes.length - 1 - at, success: () => resolve(true), fail: () => resolve(false) }));
      if (!ok) break;
      for (let wait = 0; wait < 40 && stackRoutes().length === routes.length; wait++) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    // Not back on the home: nothing is left waiting for a later show to act on.
    const routes = stackRoutes();
    if (routes.lastIndexOf(HOME) !== routes.length - 1) pendingChannel = null;
  })();
  return true;
}

/**
 * 改用银行卡支付 from a USDT sub-page: back to the top-up home already in the stack (it keeps its purchase, order or trial
 * context and its trial record) and open its bank channel; with no home under it, open one with the carried context.
 */
export function openTopupBank(context: string): void {
  if (backToTopupHome({ channel: "bank" })) return;
  void navReplace(withTopupContext("/pages/me/wallet-topup", context, "channel=bank"));
}

/**
 * A trial 「返回继续支付」 from a USDT sub-page goes back to the top-up home under it and lets the home forward to the
 * checkout itself (patch ND4): for the same trial return the home reads the quote and the wallet again, then replaces
 * itself with the checkout and marks the return as forwarded, so its APP-PLUS unload keeps the trial record. False when no home is under this page (the caller forwards directly; a
 * sub-page clears nothing on unload).
 */
export function returnThroughTopupHome(trialTopup: string): boolean {
  return backToTopupHome({ channel: "pay", trialTopup });
}

/**
 * A trade-in or keep-old-device 「返回继续支付」 (B157): use the live stack when it still has the checkout.
 * After reload, the same browser tab can still go back through its own top-up history.
 */
export function returnToPurchase(checkout: string): void {
  const routes = stackRoutes();
  const home = routes.lastIndexOf(HOME);
  if (home > 0 && routes[home - 1] === PURCHASE.slice(1)) {
    if (backToTopupHome({ channel: "leave" })) return;
    navBack();
    return;
  }
  navBackThroughBrowserHistory(checkout, TOPUP_ROUTES);
}

/**
 * 去充值 from the payment sheet fixes a network (B157). The sheet keeps a one-time token in memory and puts it in the home's
 * link; the home forwards to that network once, only while the token is still held, so a reload or a later visit of the
 * same link (the token is gone) shows the home as it is.
 */
let entryToken: string | null = null;
export function holdTopupEntry(): string {
  entryToken = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return entryToken;
}
export function takeTopupEntry(token: string | null | undefined): boolean {
  const held = !!token && token === entryToken;
  if (held) entryToken = null;
  return held;
}
