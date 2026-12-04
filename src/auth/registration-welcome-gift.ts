import { readonly, shallowRef, watch } from "vue";
import type { RegistrationReceipt } from "@/api/contracts";
import type { WelcomeGiftStatus } from "@/api/referral-reward-api";
import { referralRewardApi, sessionVault } from "@/api/runtime";
import { parseServerTimestamp } from "@/api/server-time";
import { appReadForeground } from "@/lib/foreground-read";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { toast, useUI } from "@/store/ui";

type GiftAmounts = { usdtAmount: number; nexAmount: number };

export type RegistrationWelcomeGift =
  | { kind: "credited" | "held"; amounts: GiftAmounts }
  | { kind: "expected"; amounts: GiftAmounts; hours: number }
  | { kind: "confirm"; amounts: GiftAmounts | null }
  | { kind: "none"; amounts: null };

export function welcomeGiftFromReceipt(receipt: RegistrationReceipt | null): RegistrationWelcomeGift {
  const amounts = receipt && receipt.giftStatus !== "UNAVAILABLE"
    && typeof receipt.giftUsdt === "number" && typeof receipt.giftNex === "number"
    ? { usdtAmount: receipt.giftUsdt, nexAmount: receipt.giftNex }
    : null;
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
  const remainingMs = expectedAt === null ? 0 : expectedAt - Date.now();
  return remainingMs > 0
    ? { kind: "expected", amounts, hours: Math.max(1, Math.ceil(remainingMs / 3_600_000)) }
    : { kind: "confirm", amounts };
}

export function readRegistrationWelcomeGift(
  accountId: string,
  onChange: (gift: RegistrationWelcomeGift) => void,
  retryDelayMs = 3_000,
): () => void {
  const account = remoteAccountScope.snapshot();
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isCurrent = () => {
    const session = sessionVault.read();
    return !stopped && appReadForeground.value && remoteAccountScope.isCurrent(account)
      && !!session && accountId === `user:${session.user.userId}`;
  };
  async function read(initial: boolean) {
    if (!isCurrent()) return;
    const gift = await referralRewardApi.welcomeGift(controller?.signal);
    if (!isCurrent() || !gift) return;
    const presentation = presentWelcomeGift(gift);
    onChange(presentation);
    if (initial && gift.status === "WAITING" && presentation.kind === "confirm") {
      timer = setTimeout(() => { void read(false); }, retryDelayMs);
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
  const stopRead = readRegistrationWelcomeGift(accountId, gift => {
    nativeNotice.value = { toastId, gift };
    ui.setToastDuration(toastId, duration(gift));
  }, 1_500);
  const stopWatch = watch([() => ui.activeToast?.id, appReadForeground], ([activeId, foreground]) => {
    if (activeId !== toastId || !foreground) clearNativeRegistrationGiftNotice();
  }, { flush: "sync" });
  stopNativeNotice = () => { stopWatch(); stopRead(); };
}
