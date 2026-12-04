import { readonly, shallowRef, watch } from "vue";
import type { RegistrationReceipt } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import type { WelcomeGiftStatus } from "@/api/referral-reward-api";
import { referralRewardApi, sessionVault } from "@/api/runtime";
import { parseServerTimestamp } from "@/api/server-time";
import { appReadForeground, documentReadVisible } from "@/lib/foreground-read";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { READ_RECOVERY_DELAYS_MS } from "@/lib/remote-read-failure";
import { toast, useUI } from "@/store/ui";

type GiftAmounts = { usdtAmount: number; nexAmount: number };

export type RegistrationWelcomeGift =
  | { kind: "credited" | "held"; amounts: GiftAmounts }
  | { kind: "expected"; amounts: GiftAmounts; hours: number; expectedAt: number }
  | { kind: "confirm"; amounts: GiftAmounts | null }
  | { kind: "none"; amounts: null };

export function welcomeGiftFromReceipt(receipt: RegistrationReceipt | null): RegistrationWelcomeGift {
  const amounts = receipt && receipt.giftStatus !== "UNAVAILABLE"
    && typeof receipt.giftUsdt === "number" && typeof receipt.giftNex === "number"
    ? { usdtAmount: receipt.giftUsdt, nexAmount: receipt.giftNex }
    : null;
  if (amounts?.usdtAmount === 0 && amounts.nexAmount === 0) return { kind: "none", amounts: null };
  return amounts && receipt?.giftStatus === "POSTED"
    ? { kind: "credited", amounts }
    : { kind: "confirm", amounts };
}

function presentWelcomeGift(gift: WelcomeGiftStatus): RegistrationWelcomeGift {
  if (gift.status === "NONE") return { kind: "none", amounts: null };
  const amounts = { usdtAmount: gift.usdtAmount, nexAmount: gift.nexAmount };
  if (gift.status === "CREDITED") return { kind: "credited", amounts };
  if (gift.status === "HELD") return { kind: "held", amounts };
  const expectedAt = parseServerTimestamp(gift.expectedAt);
  const now = Date.now();
  if (expectedAt === null || expectedAt <= now) return { kind: "confirm", amounts };
  return { kind: "expected", amounts, expectedAt, hours: Math.ceil((expectedAt - now) / 3_600_000) };
}

export function scheduleWelcomeGiftExpiry(
  gift: RegistrationWelcomeGift,
  onChange: (gift: RegistrationWelcomeGift) => void,
): (() => void) | undefined {
  if (gift.kind !== "expected") return;
  const expire = () => onChange({ kind: "confirm", amounts: gift.amounts });
  const delay = gift.expectedAt - Date.now();
  if (delay <= 0) {
    expire();
    return;
  }
  const timer = setTimeout(expire, delay);
  return () => clearTimeout(timer);
}

export function readRegistrationWelcomeGift(
  accountId: string,
  onRead: (gift: RegistrationWelcomeGift | null) => void,
  waitingReadDelayMs = 3_000,
): () => void {
  const account = remoteAccountScope.snapshot();
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  const isCurrent = () => {
    const session = sessionVault.read();
    return !stopped && appReadForeground.value && documentReadVisible.value && remoteAccountScope.isCurrent(account)
      && !!session && accountId === `user:${session.user.userId}`;
  };
  async function read(initial: boolean) {
    if (!isCurrent()) return;
    let gift: WelcomeGiftStatus | null;
    try {
      gift = await referralRewardApi.welcomeGift(controller?.signal);
    } catch (error) {
      if (!isCurrent() || !initial) return;
      if (error instanceof ApiError && error.retryable) {
        // The success page has no pull-to-refresh: after the backoff keep reading every 30 seconds (03 §3.5.2).
        const delay = READ_RECOVERY_DELAYS_MS[retries++] ?? 30_000;
        timer = setTimeout(() => { void read(true); }, Math.max(delay, error.retryAfterMs ?? 0));
      } else {
        onRead(null);
      }
      return;
    }
    if (!isCurrent()) return;
    if (!gift) {
      if (initial) onRead(null);
      return;
    }
    const presentation = presentWelcomeGift(gift);
    onRead(presentation);
    if (initial && gift.status === "WAITING" && presentation.kind === "confirm") {
      timer = setTimeout(() => { void read(false); }, waitingReadDelayMs);
    }
  }
  void read(true);
  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}

const nativeNotice = shallowRef<{ toastId: string; gift: RegistrationWelcomeGift } | null>(null);
export const nativeRegistrationGiftNotice = readonly(nativeNotice);
let stopNativeNotice: (() => void) | undefined;

export function clearNativeRegistrationGiftNotice(): void {
  stopNativeNotice?.();
  stopNativeNotice = undefined;
  nativeNotice.value = null;
}

export function showNativeRegistrationSuccess(
  title: string,
  accountId: string,
  receipt: RegistrationReceipt | null,
): void {
  clearNativeRegistrationGiftNotice();
  const ui = useUI();
  const initialGift = welcomeGiftFromReceipt(receipt);
  const duration = (gift: RegistrationWelcomeGift) => gift.amounts === null ? 2_000 : 3_000;
  const toastId = toast.success(title, undefined, duration(initialGift));
  nativeNotice.value = { toastId, gift: initialGift };
  let stopExpiry: (() => void) | undefined;
  const stopRead = readRegistrationWelcomeGift(accountId, gift => {
    if (!gift) return;
    nativeNotice.value = { toastId, gift };
    ui.setToastDuration(toastId, duration(gift));
    stopExpiry?.();
    stopExpiry = scheduleWelcomeGiftExpiry(gift, expired => {
      nativeNotice.value = { toastId, gift: expired };
    });
  }, 1_500);
  const stopWatch = watch([() => ui.activeToast?.id, appReadForeground], ([activeId, foreground]) => {
    if (activeId !== toastId || !foreground) clearNativeRegistrationGiftNotice();
  }, { flush: "sync" });
  stopNativeNotice = () => { stopWatch(); stopRead(); stopExpiry?.(); };
}
