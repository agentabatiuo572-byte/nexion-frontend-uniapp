// iOS 26+ App only: the shell's bottom navigation and round header buttons are drawn by UIKit
// (uni_modules/uvel-native-chrome) over the page's own WebView. Everywhere else, or whenever the probe or the
// mount fails, the web chrome stays exactly as it is.
// #ifdef APP-PLUS
import { listenNativeChrome, mountNativeChrome, probeNativeChrome, unmountNativeChrome, updateNativeChrome } from "@/uni_modules/uvel-native-chrome";
// #endif

export type NativeChromeTab = { key: string; label: string };
export type NativeChromeButton = { key: "search" | "scan" | "bell" | "back" | "navbell"; label: string; badge?: string; dot?: boolean; disabled?: boolean };
/** Pushed on every change. Native reads frames and colours from the host page's DOM placeholders itself. */
export type NativeChromeState = {
  host: string;
  theme: "light" | "dark";
  shown: boolean;
  interactive: boolean;
  /** Why the controls are shown or withdrawn; logged natively. */
  reason: string;
  selected?: string;
  tabs: NativeChromeTab[];
  buttons: NativeChromeButton[];
  revision: string;
};
export type NativeChromeEvent = {
  type: "mounted" | "layout" | "failed" | "action";
  host: string;
  action?: "tab" | "search" | "scan" | "notifications" | "back";
  tab?: string;
  reason?: string;
  chain?: string;
  slot?: string;
  bar?: number[];
  dom?: number[];
  scale?: number;
  candidates?: number;
};

let eligibility: { ok: boolean; reason: string } | undefined;
/** null: not an iOS App, nothing to report. */
export function nativeChromeEligibility(): { ok: boolean; reason: string } | null {
  // #ifdef APP-PLUS
  if (typeof plus === "undefined" || plus.os.name !== "iOS") return null;
  if (eligibility) return eligibility;
  const major = Number.parseInt(String(plus.os.version ?? ""), 10);
  if (!(major >= 26)) return (eligibility = { ok: false, reason: `ios-${Number.isFinite(major) ? major : "unknown"}` });
  try {
    const probe = JSON.parse(probeNativeChrome()) as { supported?: boolean; reason?: string };
    eligibility = probe.supported === true ? { ok: true, reason: "probe-ok" } : { ok: false, reason: probe.reason ?? "probe-unsupported" };
  } catch {
    // Native bases built before this plugin have no such module.
    eligibility = { ok: false, reason: "plugin-missing" };
  }
  return eligibility;
  // #endif
  // #ifndef APP-PLUS
  return null;
  // #endif
}

// One keepAlive callback serves every page; an event whose host is no longer registered is dropped.
const handlers = new Map<string, (event: NativeChromeEvent) => void>();
let listening = false;

export function mountNativeChromeHost(state: NativeChromeState, onEvent: (event: NativeChromeEvent) => void): () => void {
  handlers.set(state.host, onEvent);
  // #ifdef APP-PLUS
  if (!listening) {
    listening = true;
    listenNativeChrome(raw => {
      const event = JSON.parse(raw) as NativeChromeEvent;
      handlers.get(event.host)?.(event);
    });
  }
  mountNativeChrome(JSON.stringify(state));
  // #endif
  return () => {
    if (handlers.get(state.host) !== onEvent) return;
    handlers.delete(state.host);
    // #ifdef APP-PLUS
    unmountNativeChrome(state.host);
    // #endif
  };
}

export function pushNativeChrome(state: NativeChromeState): void {
  // #ifdef APP-PLUS
  if (handlers.has(state.host)) updateNativeChrome(JSON.stringify(state));
  // #endif
}

/** data-native-chrome-reason: failure reason, host view chain, native frame vs the DOM placeholder it was placed on. */
export function describeNativeChrome(event: NativeChromeEvent): string {
  const parts = [event.reason ?? event.type];
  if (event.candidates !== undefined) parts.push(`candidates=${event.candidates}`);
  if (event.chain) parts.push(`chain=${event.chain}`);
  if (event.slot) parts.push(`slot=${event.slot}`);
  if (event.bar) parts.push(`native=${event.bar.map(value => Math.round(value * 10) / 10).join(",")}`);
  if (event.dom) parts.push(`dom=${event.dom.map(value => Math.round(value * 10) / 10).join(",")}`);
  if (event.scale !== undefined) parts.push(`scale=${Math.round(event.scale * 1000) / 1000}`);
  return parts.join(" · ");
}
