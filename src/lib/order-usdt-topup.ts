import type { OrderTopupNetwork, OrderUsdtTopupRead } from '@/api/purchase-payment-api';
import { isApiRefusal } from '@/api/errors';
import { getT } from '@/i18n/use-t';
import { confirm } from '@/store/ui';
import { useLocaleStore } from '@/store/locale';
import { purchasePaymentCopy } from '@/lib/purchase-payment-copy';

export function orderTopupPayable(read: OrderUsdtTopupRead, now = Date.now()): boolean {
  return read.payable && read.deadlineAt !== null && now < Date.parse(read.deadlineAt);
}

export const hasUsdt = (amount: string): boolean => /[1-9]/.test(amount);

export function orderTopupPaymentChanged(error: unknown): boolean {
  return isApiRefusal(error, 409, 'ORDER_WALLET_INSUFFICIENT', 'ORDER_EXTERNAL_PAYMENT_IN_PROGRESS',
    'HDPAY_COMMERCE_PAYMENT_REVIEW_REQUIRED', 'ORDER_NOT_PAYABLE', 'ORDER_PAYMENT_EXPIRED');
}

export function orderTopupHref(orderNo: string, network: OrderTopupNetwork, name: string): string {
  return `/pages/me/wallet-topup?${new URLSearchParams({ orderNo, network, name })}`;
}

/** The sufficient-balance confirm (03 §3.5, review F02): the order's object once and the amount on its own line. The
 *  object is display only and comes from the caller's order. */
export function confirmOrderTopupPayment(amount: string, owner: string, object: { name: string; image?: string | null }): Promise<boolean> {
  const { store } = getT();
  return confirm({ title: store.coConfirmPurchase,
    payment: { name: object.name, image: object.image ?? null, label: purchasePaymentCopy(useLocaleStore().code).payable, amount, currency: 'USDT', precision: 'full' },
    confirmLabel: store.coConfirmPayment, cancelLabel: store.coCancel, owner });
}

/** Convert decimal strings to a common integer scale for display calculations. */
export function usdtUnits(...amounts: string[]): bigint[] {
  const parts = amounts.map(amount => amount.split('.'));
  const scale = Math.max(...parts.map(([, fraction]) => fraction?.length ?? 0));
  return parts.map(([whole, fraction = '']) => BigInt(whole + fraction.padEnd(scale, '0')));
}
