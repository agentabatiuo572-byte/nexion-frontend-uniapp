import { defineStore } from "pinia";
import { ref } from "vue";

// Ported from Nexion-prototype/lib/store/ui.ts (zustand → Pinia).
// Global toast / confirm / netError primitives. The convenience helpers
// (toast.* / confirm() / netError.*) are importable anywhere and call the
// store imperatively — pinia must be active (app.use(createPinia) in main.ts).

// ───── Toast ─────
export type ToastKind = "success" | "info" | "warn" | "error";

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  durationMs: number;
}

// ───── Confirm Dialog ─────
// NOTE: original had `content?: ReactNode` for a structured body. In Vue that
// becomes a named slot — deferred. MVP uses `message` text only.
export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  hideCancel?: boolean;
  icon?: "danger" | "warn" | "info" | "success" | null;
  /** 谁开的框(如页面实例的 owner 标记)—— 页面卸载时只收自己开的,不碰别人排队中的框。 */
  owner?: string;
  /** Optional detail list (label/value rows) — switches the dialog to the centred detail layout. */
  /** `code`: a string to check character by character (a payout address): whole, under its label (03 §3.6.1). */
  rows?: { label: string; value: string; amount?: boolean; code?: boolean }[];
  /** Badge above the title in the detail layout. */
  glyph?: "withdraw";
  /** 03 §3.5: when the confirmed object is a device, this block stands in for the message, one row per device with its
   *  art, name, number and where it goes. */
  devices?: { name: string; code?: string; fate: string; image?: string | null }[];
  /** 03 §3.5: when the confirmed object is a pending payment, the object (machine art and name, once) and its own amount
   *  line (label and figure) stand in for the message. */
  payment?: { name: string; image?: string | null; label: string; amount: string; currency: "USD" | "USDT"; precision?: 2 | 4 | 6 | "full" };
  /** One consequence line under the device block (10.2 弹层提示行: warning icon, ink text). */
  note?: string;
  /** A titled list of numbered rules under the detail rows (the withdrawal confirm carries its rules, user 2026-11-27).
   *  With it, only the rows and the rules scroll; the glyph, title and actions stay on screen. */
  rules?: { title: string; items: RuleItem[] };
}

/** One numbered rule: {placeholders} in body take a figures value (ink 500, kept on one line) or a plain values value. */
export interface RuleItem {
  title: string;
  body: string;
  figures?: Record<string, string>;
  values?: Record<string, string>;
}

interface ConfirmInternal extends ConfirmOptions {
  id: string;
  resolve: (ok: boolean) => void;
}

// ───── Network-error Overlay ─────
export interface NetErrorState {
  visible: boolean;
  title: string;
  message: string;
  retryAfterMs: number | null;
  onRetry?: () => void;
}

let toastSeq = 0;
let confirmSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastStartedAt = 0;

export const useUI = defineStore("ui", () => {
  const activeToast = ref<Toast | null>(null);
  const confirmQueue = ref<ConfirmInternal[]>([]);
  const netError = ref<NetErrorState>({
    visible: false,
    title: "",
    message: "",
    retryAfterMs: null,
  });

  function pushToast(t: Omit<Toast, "id" | "durationMs"> & { durationMs?: number }) {
    // One toast at a time (design system 3.5.1): a new one replaces the old one and its timer.
    const id = `tst-${++toastSeq}`;
    const durationMs = t.durationMs ?? ((t.kind === "warn" || t.kind === "error" ? 3000 : 2000) + (t.description ? 1000 : 0));
    toastStartedAt = Date.now();
    activeToast.value = { ...t, id, durationMs };
    scheduleToastDismissal(id, durationMs);
    return id;
  }

  function scheduleToastDismissal(id: string, durationMs: number) {
    clearTimeout(toastTimer);
    if (durationMs > 0) {
      const remaining = toastStartedAt + durationMs - Date.now();
      if (remaining > 0) toastTimer = setTimeout(() => dismissToast(id), remaining);
      else dismissToast(id);
    }
  }

  function setToastDuration(id: string, durationMs: number) {
    const current = activeToast.value;
    if (!current || current.id !== id || current.durationMs === durationMs) return;
    current.durationMs = durationMs;
    scheduleToastDismissal(id, durationMs);
  }

  function dismissToast(id: string) {
    if (activeToast.value?.id === id) activeToast.value = null;
  }

  function confirm(opts: ConfirmOptions) {
    return new Promise<boolean>((resolve) => {
      const id = `cnf-${++confirmSeq}`;
      confirmQueue.value = [...confirmQueue.value, { ...opts, id, resolve }];
    });
  }

  function resolveConfirm(id: string, ok: boolean) {
    const item = confirmQueue.value.find((c) => c.id === id);
    // Settle queue state first, then notify the awaiter.
    confirmQueue.value = confirmQueue.value.filter((c) => c.id !== id);
    if (item) item.resolve(ok);
  }

  function clearAllConfirms() {
    const pending = confirmQueue.value;
    if (pending.length === 0) return;
    confirmQueue.value = [];
    for (const item of pending) item.resolve(false);
  }

  /** 只收掉某个 owner 开的确认框(按「取消」结掉);别人的原样排队。 */
  function clearConfirmsBy(owner: string) {
    const mine = confirmQueue.value.filter((c) => c.owner === owner);
    if (mine.length === 0) return;
    confirmQueue.value = confirmQueue.value.filter((c) => c.owner !== owner);
    for (const item of mine) item.resolve(false);
  }

  function showNetError(s: Omit<NetErrorState, "visible">) {
    netError.value = { visible: true, ...s };
  }

  function hideNetError() {
    netError.value = { visible: false, title: "", message: "", retryAfterMs: null };
  }

  return {
    activeToast,
    confirmQueue,
    netError,
    pushToast,
    setToastDuration,
    dismissToast,
    confirm,
    resolveConfirm,
    clearAllConfirms,
    clearConfirmsBy,
    showNetError,
    hideNetError,
  };
});

// ───── Convenience helpers (importable anywhere, no hook needed) ─────
export const toast = {
  success: (title: string, description?: string, durationMs?: number) =>
    useUI().pushToast({ kind: "success", title, description, durationMs }),
  info: (title: string, description?: string, durationMs?: number) =>
    useUI().pushToast({ kind: "info", title, description, durationMs }),
  warn: (title: string, description?: string, durationMs?: number) =>
    useUI().pushToast({ kind: "warn", title, description, durationMs }),
  error: (title: string, description?: string, durationMs?: number) =>
    useUI().pushToast({ kind: "error", title, description, durationMs }),
};

/** Results told together (they came while another page was open, or one read showed them all): one toast with a line for
 *  each different one, since a second toast would replace the first. */
export function toastResults(results: { done: boolean; title: string; description?: string }[]) {
  if (!results.length) return;
  const [title, ...more] = results.length === 1 ? [results[0].title, results[0].description]
    : new Set(results.map((result) => [result.title, result.description].filter(Boolean).join(" · ")));
  toast[results.every(({ done }) => done) ? "success" : "error"](title!, more.join("\n"));
}

export const confirm = (opts: ConfirmOptions): Promise<boolean> => useUI().confirm(opts);

export const netError = {
  show: (s: Omit<NetErrorState, "visible">) => useUI().showNetError(s),
  hide: () => useUI().hideNetError(),
};
