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

type PendingChannel = { channel: "bank" } | { channel: "pay"; trialTopup: string };
let pendingChannel: PendingChannel | null = null;
/** The home reads this on show: a sub-page asked it to open the bank channel, or to run its own 「返回继续支付」 for a trial. */
export function takePendingTopupChannel(): PendingChannel | null {
  const channel = pendingChannel;
  pendingChannel = null;
  return channel;
}

const HOME = "pages/me/wallet-topup";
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
