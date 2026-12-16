// Map a prototype-style LOGICAL path (the web routes baked into support /
// notification CTA data, e.g. "/team/commissions", "/genesis",
// "/me/wallet/exchange", "/store") to the actual uni-app route, then navigate.
//
// uni flattens the prototype's nested paths and doubles single-segment landings:
//   /genesis            -> /pages/genesis/genesis      (single segment landing)
//   /team/commissions   -> /pages/team/commissions     (2-seg passes through)
//   /me/wallet/exchange -> /pages/me/wallet-exchange    (3+ seg flattened w/ dashes)
//   /store /team /earn /me / -> tab roots, reLaunch to /pages/x/x
//
// Without this, navigating raw logical hrefs (message-drawer did) or naive
// `/pages${href}` prefixing (the retired chat drawer did) hits non-existent routes and
// uni's navigateTo silently fails → "点击无跳转". (P-046)

import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { useVoucherClaimSheet } from "@/store/voucher-claim-sheet";
import { toast } from "@/store/ui";
import { getT } from "@/i18n/use-t";
import { useGenesisConfig } from "@/store/genesis-config";
import { waitForDialogPageEntry } from "@/composables/use-dialog-a11y";
import { requestCheckoutPush, requestCheckoutLeave, hasCheckoutLeaveGuard, clearCheckoutLeaveForReset } from "@/lib/promotion-leave-guard";
import { useConfig } from "@/store/config";
import { isLiteNativeRoute } from "@/lib/lite-scope";

const TAB_ROOT: Record<string, string> = {
  "/": "/pages/index/index",
  "/home": "/pages/index/index",
  "/store": "/pages/store/store",
  "/team": "/pages/team/team",
  "/earn": "/pages/earn/earn",
  "/me": "/pages/me/me",
};

function reportNavigationFailure(): void {
  toast.error(getT().ui.navigationFailed);
}

function closeTransientNavigationSheets(): void {
  // Navigation can be triggered by startup/deep-link code before Pinia is
  // active. Overlay cleanup is best-effort and must never block routing.
  try { useTrialClaimSheet().closeTransient(); } catch { /* store unavailable */ }
  try { useVoucherClaimSheet().closeTransient(); } catch { /* store unavailable */ }
}

function isUsableNavigationHref(href: unknown): href is string {
  return typeof href === "string" && !!href.trim() && href.trim() !== "#";
}

export function toUniRoute(href: string): { url: string; tab: boolean } {
  const qi = href.indexOf("?");
  const path = qi >= 0 ? href.slice(0, qi) : href;
  const query = qi >= 0 ? href.slice(qi) : "";
  if (path === "/me/payment-password") return { url: "/pages/me/payment-password" + query, tab: false };
  if (["/me/wallet", "/pages/me/wallet", "/me/wallet/repurchase", "/me/wallet-repurchase", "/pages/me/wallet-repurchase", "/me/wallet/repurchase/how", "/me/wallet-repurchase-how", "/pages/me/wallet-repurchase-how"].includes(path)) {
    return { url: "/pages/me/me" + query, tab: true };
  }
  // Already a uni route → pass through, while still recognizing real tab roots.
  // Calling navigateTo for a tabBar page fails on App/mini-program runtimes.
  if (path.startsWith("/pages/")) {
    return { url: href, tab: Object.values(TAB_ROOT).includes(path) };
  }
  if (TAB_ROOT[path]) return { url: TAB_ROOT[path] + query, tab: true };
  const segs = path.split("/").filter(Boolean);
  if (segs.length === 0) return { url: "/pages/index/index" + query, tab: true };
  if (segs.length === 1) return { url: `/pages/${segs[0]}/${segs[0]}` + query, tab: false };
  // 2+ segments: first segment is the directory; flatten the rest with dashes
  // (matches uni's flattened filenames: me/wallet/exchange → me/wallet-exchange).
  return { url: `/pages/${segs[0]}/${segs.slice(1).join("-")}` + query, tab: false };
}

type ForcedNavigationOptions = UniApp.ReLaunchOptions;

/** Keep auth/terms resets as resets; never fall back to pushing a business page. */
export function navReset(target: string | ForcedNavigationOptions): Promise<boolean> {
  clearCheckoutLeaveForReset();
  return forceNavigation(target, false);
}

/** Replace the current page, with a same-destination reset if replacement fails. */
export function navReplace(target: string | ForcedNavigationOptions): Promise<boolean> {
  return forceNavigation(target, true);
}

function forceNavigation(target: string | ForcedNavigationOptions, replace: boolean): Promise<boolean> {
  closeTransientNavigationSheets();
  const options = typeof target === "string" ? { url: target } : target;
  if (!options || !isUsableNavigationHref(options.url)) {
    reportNavigationFailure();
    return Promise.resolve(false);
  }
  const { url } = toUniRoute(options.url.trim());
  if (isLiteNativeRoute(url)) return Promise.resolve(false);
  return new Promise((resolve) => {
    let settled = false;
    const invoke = (callback: Function | undefined, result: unknown) => {
      try { callback?.(result); } catch { reportNavigationFailure(); }
    };
    const finish = (ok: boolean, result: unknown) => {
      if (settled) return;
      settled = true;
      if (!ok) reportNavigationFailure();
      invoke(ok ? options.success : options.fail, result);
      invoke(options.complete, result);
      resolve(ok);
    };
    const attempt = (retry: boolean) => {
      let responded = false;
      const success = (result: unknown) => {
        if (responded || settled) return;
        responded = true;
        finish(true, result);
      };
      const fail = (result: unknown) => {
        if (responded || settled) return;
        responded = true;
        if (!retry) attempt(true);
        else finish(false, result);
      };
      try {
        if (replace && !retry) uni.redirectTo({ ...options, url, success, fail, complete: undefined });
        else uni.reLaunch({ ...options, url, success, fail, complete: undefined });
      } catch (cause) { fail(cause); }
    };
    attempt(false);
  });
}

// Focus across a child page and back (07 DS-A13): a page that opens a child page keeps the entry that opened it, and when the
// user comes back focus returns there, or to the page's fallback when that entry is gone or unusable. Only H5 has a DOM;
// the App's logic layer leaves focus to the platform.
// An entry belongs to the page instance that opened the child page: a later visit to the same route is a new page and takes
// no old entry, and the entry of a page that has left the stack (the child page went elsewhere, never back) is dropped.
const returnFocusEntries = new Map<object, Element>();
function currentReturnFocusPage(): object | undefined {
  let pages: object[] = [];
  try { pages = getCurrentPages(); } catch { /* unavailable → no page to return to */ }
  for (const page of returnFocusEntries.keys()) if (!pages.includes(page)) returnFocusEntries.delete(page);
  return pages[pages.length - 1];
}
export function rememberReturnFocus(): void {
  if (typeof document === "undefined") return;
  const page = currentReturnFocusPage();
  const held = document.activeElement;
  if (page && held && held !== document.body) returnFocusEntries.set(page, held);
}
export function restoreReturnFocus(fallbackSelector: string): void {
  if (typeof document === "undefined") return;
  const page = currentReturnFocusPage();
  const held = page && returnFocusEntries.get(page);
  if (!page || !held) return;
  returnFocusEntries.delete(page);
  // The page may still be re-reading and show its list a moment later: look again for up to 2s, never taking focus the
  // user has already placed. A hidden or disabled candidate is no hit: the next one is tried, and while none takes focus
  // the look goes on.
  let tries = 0;
  const attempt = () => {
    if (document.activeElement && document.activeElement !== document.body) return;
    for (const target of [held, ...Array.from(document.querySelectorAll(fallbackSelector))]) {
      if (!(target instanceof HTMLElement) || target.getClientRects().length === 0 || target.getAttribute("aria-disabled") === "true") continue;
      target.focus();
      if (document.activeElement === target) return;
    }
    if (++tries < 20) setTimeout(attempt, 100);
  };
  setTimeout(attempt, 0);
}

/**
 * Go back one page, falling back to a declared href on cold-open / empty stack.
 *
 * uni-app H5 quirk (P-054): on a single-entry page stack (deep-link / refresh →
 * getCurrentPages().length === 1) `uni.navigateBack()` returns SUCCESS as a
 * silent no-op — the `fail` callback NEVER fires. So the old
 * `navigateBack({ fail: () => <fallback> })` pattern left the back button dead on
 * cold-open ("点返回无反应"). Guard on the real stack depth instead.
 */
export function navBack(fallbackHref?: string, delta = 1): void {
  if (hasCheckoutLeaveGuard()) {
    void requestCheckoutLeave().then(allowed => { if (allowed) performNavBack(fallbackHref, delta); });
    return;
  }
  performNavBack(fallbackHref, delta);
}

function performNavBack(fallbackHref: string | undefined, delta: number): void {
  // Back navigation is still navigation: a Home offer may have been opened
  // just before the current page was pushed. Close only the in-memory sheets
  // before popping/replacing so their backdrop cannot consume the next tap on
  // the destination page. Cooldown and server state remain untouched.
  closeTransientNavigationSheets();
  let len = 1;
  try { len = getCurrentPages().length; } catch { /* unavailable → treat as cold-open */ }
  if (len > delta) {
    // Real history: pop (restores the previous page + its scroll position).
    uni.navigateBack({
      delta,
      fail: () => {
        if (fallbackHref) void navReplace(fallbackHref);
        else reportNavigationFailure();
      },
    });
    return;
  }
  // Cold-open / no history: navigateBack would no-op here, so go to the declared
  // back target. reLaunch (not navigateTo) replaces the lone page instead of stacking.
  if (fallbackHref !== undefined && !isUsableNavigationHref(fallbackHref)) {
    reportNavigationFailure();
    return;
  }
  if (fallbackHref && !isLiteNativeRoute(toUniRoute(fallbackHref).url)) {
    const { url } = toUniRoute(fallbackHref);
    uni.reLaunch({ url, fail: () => void navReplace(fallbackHref) });
    return;
  }
  // No declared back target on a singleton stack — never leave the back button a
  // dead end; fall back to home so a cold-opened caller without a backHref still moves.
  void navReset("/pages/index/index");
}

/** The router retains these links in the browser entry after a reload clears the uni page stack. */
export function browserRouteEntry(): { current: string; back: string | null } | null {
  if (typeof window === "undefined") return null;
  const state = window.history.state;
  if (typeof state?.current !== "string") return null;
  return { current: state.current, back: typeof state.back === "string" ? state.back : null };
}

/** Follow known earlier browser entries, leaving any intervening dialog entries to the browser back guard. */
export function navBackThroughBrowserHistory(target: string, intermediates: readonly string[]): void {
  function step() {
    const entry = browserRouteEntry();
    if (entry?.current === target) {
      // The history entry can belong to a checkout dialog from before reload, with no live uni page to reveal.
      setTimeout(() => { if (browserRouteEntry()?.current === target) void navReplace(target); }, 0);
      return;
    }
    if (!entry?.back || !intermediates.includes(entry.current.split("?")[0])) return;
    if (entry.back !== target && !intermediates.includes(entry.back.split("?")[0])) return;
    window.addEventListener("popstate", step, { once: true });
    window.history.back();
  }
  closeTransientNavigationSheets();
  step();
}

type NavigationAttempt = (
  success: (result: unknown) => void,
  fail: (result: unknown) => void,
) => void;

// Uni H5 can drop a navigateTo query from the visible hash route. Keep only
// this navigation's query until the destination page consumes it.
let pendingNavigationQuery: { path: string; query: string } | null = null;

export function takeNavigationQuery(path: string): string {
  let query = pendingNavigationQuery?.path === path ? pendingNavigationQuery.query : "";
  pendingNavigationQuery = null;
  // A hard refresh has no in-memory navigation. Uni H5 may omit the hash
  // query from onLoad, so read it only when it belongs to this page.
  if (!query) {
    try {
      const hash = typeof window === "undefined" ? "" : window.location.hash.replace(/^#/, "");
      const question = hash.indexOf("?");
      if (question >= 0 && hash.slice(0, question) === path) query = hash.slice(question);
    } catch { /* native runtime has no location */ }
  }
  return query;
}

// Forwarded navigation carries the caller's query. On a cold H5 entry the hash
// also carries Vue Router's transport escaping. Mirror uni's decodedQuery for
// identifiers from the hash only. Native onLoad already receives parsed values.
export function takeNavigationParameters(path: string, identifiers: readonly string[]): URLSearchParams {
  const forwarded = pendingNavigationQuery?.path === path;
  const params = new URLSearchParams(takeNavigationQuery(path));
  if (!forwarded) {
    for (const name of identifiers) {
      const values = params.getAll(name);
      if (values.length !== 1 || !values[0].includes("%")) continue;
      try { params.set(name, decodeURIComponent(values[0])); } catch { /* same fallback as uni */ }
    }
  }
  return params;
}

function runNavigationChain(attempts: NavigationAttempt[], quiet: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    let cursor = 0;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (!ok && !quiet) reportNavigationFailure();
      resolve(ok);
    };
    const attemptNext = () => {
      if (settled) return;
      const attempt = attempts[cursor++];
      if (!attempt) {
        finish(false);
        return;
      }
      let responded = false;
      const success = (result: unknown) => {
        if (responded || settled) return;
        responded = true;
        finish(true);
      };
      const fail = (result: unknown) => {
        if (responded || settled) return;
        responded = true;
        attemptNext();
      };
      try { attempt(success, fail); } catch (cause) { fail(cause); }
    };
    attemptNext();
  });
}

/** Navigate to a logical-or-uni href, picking reLaunch for tab roots. */
export function isStakingVisibilityRoute(href: string): boolean {
  const path = href.split("?")[0];
  return path.startsWith("/pages/staking/")
    || path === "/pages/me/wallet-repurchase"
    || path === "/pages/me/wallet-repurchase-how";
}

const GENESIS_SHOWCASE_ROUTES = new Set([
  "/pages/genesis/genesis",
  "/pages/genesis/marketplace",
  "/pages/genesis/how-it-works",
  "/pages/market/genesis",
]);

export function genesisShowcaseRouteUnavailable(href: string): boolean {
  const { url } = toUniRoute(href.trim());
  return GENESIS_SHOWCASE_ROUTES.has(url.split(/[?#]/, 1)[0])
    && useGenesisConfig().showcaseState !== "open";
}

export function navTo(href: string, { quiet = false } = {}): Promise<boolean> {
  const navigate = () => performNavTo(href, false, quiet);
  if (hasCheckoutLeaveGuard()) return requestCheckoutLeave().then(allowed => allowed ? navigate() : false);
  return navigate();
}

/** Keep the reminder's origin in the stack, after any checkout or dialog guard. */
export async function navPushFromReminder(href: string, current: () => boolean): Promise<boolean> {
  if (!await requestCheckoutPush() || !current() || !await waitForDialogPageEntry() || !current()) return false;
  return performNavTo(href, true);
}

function performNavTo(href: string, pushOnly = false, quiet = false): Promise<boolean> {
  // A transient Home offer must never remain above the destination page and
  // steal its first tap. Persistent cooldown state is intentionally untouched;
  // this only arbitrates the in-memory overlay before navigation.
  closeTransientNavigationSheets();
  if (!isUsableNavigationHref(href)) {
    if (!quiet) reportNavigationFailure();
    return Promise.resolve(false);
  }
  const { url, tab } = toUniRoute(href);
  if ((pushOnly && tab) || isLiteNativeRoute(url) || (isStakingVisibilityRoute(url) && !useConfig().isEnabled("stakingVisible"))) return Promise.resolve(false);
  if (genesisShowcaseRouteUnavailable(url)) return Promise.resolve(false);
  const question = url.indexOf("?");
  pendingNavigationQuery = question < 0 ? null : { path: url.slice(0, question), query: url.slice(question) };
  const queryForThisNavigation = pendingNavigationQuery;
  const push: NavigationAttempt = (success, fail) => uni.navigateTo({ url, success, fail });
  const result = runNavigationChain(pushOnly ? [push] : tab
    ? [
      (success, fail) => uni.reLaunch({ url, success, fail }),
      (success, fail) => uni.redirectTo({ url, success, fail }),
      push,
    ]
    : [
      push,
      (success, fail) => uni.redirectTo({ url, success, fail }),
      (success, fail) => uni.reLaunch({ url, success, fail }),
    ], quiet);
  return result.then((ok) => {
    if (!ok && pendingNavigationQuery === queryForThisNavigation) pendingNavigationQuery = null;
    return ok;
  });
}
