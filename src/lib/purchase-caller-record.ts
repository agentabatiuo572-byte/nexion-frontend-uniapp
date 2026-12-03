import type { PurchaseKind } from '@/api/purchase-payment-api';
import { readAccountRow, releaseAccountCommandByKey, writeAccountRow } from '@/store/account-scoped-storage';
import { CAPACITY_RECOVERY_TABLE } from './capacity-command-recovery';
import { releaseCheckoutTradein } from './checkout-order-recovery';
import { CAPACITY_COMMAND_TABLE } from './keep-command-recovery';
import { PROMOTION_CHECKOUT_TABLE, withoutPromotionPayment, type PromotionCheckoutRecord } from './promotion-checkout-session';

export const TRIAL_CONVERT_COMMANDS_TABLE = 'nexgrid-trial-convert-accounts-v1';
export const PURCHASE_PAYMENT_RECORDS_TABLE = 'uvel-purchase-payment-accounts-v1';

/** Older App builds used the same caller key for both external and wallet conversion. */
export function hasExternalTrialPaymentRecord(accountKey: string, commandKey: string): boolean {
  const row = readAccountRow<{ records: Record<string, { kind?: string }> }>(PURCHASE_PAYMENT_RECORDS_TABLE, accountKey, true);
  return row?.records?.[commandKey]?.kind === 'TRIAL_CONVERT';
}

export function legacyTrialExternalClaimNo(accountKey: string, commandKey: string, productNo: string): string | undefined {
  const row = readAccountRow<{ commands: Record<string, string> }>(TRIAL_CONVERT_COMMANDS_TABLE, accountKey, true);
  for (const [intent, key] of Object.entries(row?.commands ?? {})) {
    if (key !== commandKey) continue;
    try {
      const fields: unknown = JSON.parse(intent);
      if (Array.isArray(fields) && typeof fields[0] === 'string' && fields[0] && fields[1] === productNo) return fields[0];
    } catch { /* An unreadable caller record does not prove ownership. */ }
  }
}

export function legacyTrialExternalMatches(accountKey: string, commandKey: string, claimNo: string, productNo: string): boolean {
  return legacyTrialExternalClaimNo(accountKey, commandKey, productNo) === claimNo;
}

/** Each purchase keeps its own recovery record under the payment's key. When the server no longer holds that payment the
 *  record goes too, from storage, so this works on any page and after a reload. Nothing here starts another payment. */
export function releasePurchaseCallerRecord(accountKey: string, kind: PurchaseKind, commandKey: string, throwOnStorageError = false): void {
  if (kind === 'ORDER_PAY') {
    const rows = readAccountRow<Record<string, PromotionCheckoutRecord>>(PROMOTION_CHECKOUT_TABLE, accountKey, true) ?? {};
    const released = Object.fromEntries(Object.entries(rows).map(([intent, record]) => [intent, withoutPromotionPayment(record, commandKey)]));
    if (Object.keys(rows).some(intent => rows[intent] !== released[intent]) && !writeAccountRow(PROMOTION_CHECKOUT_TABLE, accountKey, released)) {
      throw new Error('ACCOUNT_COMMAND_STORAGE_UNAVAILABLE');
    }
  } else if (kind === 'TRIAL_CONVERT') {
    releaseAccountCommandByKey(TRIAL_CONVERT_COMMANDS_TABLE, accountKey, commandKey, throwOnStorageError);
  } else if (kind === 'TRADE_IN') {
    releaseCheckoutTradein(accountKey, commandKey);
  } else {
    const pending = readAccountRow<{ pending?: { key?: string } | null }>(CAPACITY_RECOVERY_TABLE, accountKey, true)?.pending;
    if (pending?.key === commandKey && !writeAccountRow(CAPACITY_RECOVERY_TABLE, accountKey, { pending: null })) {
      throw new Error('ACCOUNT_COMMAND_STORAGE_UNAVAILABLE');
    }
    releaseAccountCommandByKey(CAPACITY_COMMAND_TABLE, accountKey, commandKey, throwOnStorageError);
  }
}
