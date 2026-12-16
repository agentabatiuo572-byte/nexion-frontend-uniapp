import type { CanonicalTradeinQuote, CanonicalTradeinResult } from "@/api/device-e3-api";
import type { CanonicalOrder, CanonicalOrderList, OrderApi } from "@/api/order-api";
import { readAccountRow, writeAccountRow, releaseAccountCommandKey, type AccountCommandRow } from "@/store/account-scoped-storage";

const KEY = "nexgrid-checkout-server-order-recovery-v1";
const COMMANDS_KEY = "nexgrid-remote-checkout-commands-v1";
type Pointer = { productNo: string; orderNo: string; intent: string; commandKey: string;
  tradeinQuote?: CanonicalTradeinQuote; tradeinResult?: CanonicalTradeinResult; tradeinCommandSubmitted?: boolean; tradeinInputChanged?: boolean;
  tradeinOriginal?: { intentNo: string; commandKey?: string; payableUsdt?: number } };
export type CheckoutTradeinRecovery = Pointer & { tradeinQuote: CanonicalTradeinQuote };
/** The local quote is not evidence of the amount on a payment created elsewhere. */
export function checkoutTradeinDue(original: CheckoutTradeinRecovery): number | null {
  return original.tradeinOriginal ? original.tradeinOriginal.payableUsdt ?? null : original.tradeinQuote.payableUsdt;
}
export function hasKnownCheckoutTradeinStatus(quote: CanonicalTradeinQuote): boolean {
  return quote.targetDeviceStatus === "ACTIVE" || quote.targetDeviceStatus === "INACTIVE";
}
type Row = { orders: Record<string, Pointer> };
const terminal = new Set(["activated", "inventory", "cancelled", "expired", "refunded", "chargeback"]);
// Nothing was paid or the money came back: there is no order left to recover.
const released = new Set(["cancelled", "expired", "refunded", "chargeback"]);

/** A current local pointer can select the original B60 query, never prove the order exists. */
export function readCheckoutOrderPointer(accountKey: string, productNo: string): Pointer | null {
  const pointer = readAccountRow<Row>(KEY, accountKey, true)?.orders?.[productNo];
  if (!pointer || pointer.productNo !== productNo || pointer.tradeinQuote
      || typeof pointer.orderNo !== "string" || !pointer.orderNo.trim()
      || typeof pointer.commandKey !== "string" || !pointer.commandKey.trim()) return null;
  return pointer;
}

export function rememberCheckoutOrder(accountKey: string, pointer: Pointer): void {
  const row = readAccountRow<Row>(KEY, accountKey, true);
  if (row?.orders?.[pointer.productNo]?.tradeinQuote
      && row.orders[pointer.productNo].commandKey !== pointer.commandKey) throw new Error("CHECKOUT_RECOVERY_PENDING");
  if (!writeAccountRow(KEY, accountKey, { orders: { ...row?.orders, [pointer.productNo]: pointer } }))
    throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
  const saved = readAccountRow<Row>(KEY, accountKey)?.orders?.[pointer.productNo];
  if (!saved || saved.orderNo !== pointer.orderNo || saved.commandKey !== pointer.commandKey
      || saved.tradeinCommandSubmitted !== pointer.tradeinCommandSubmitted || saved.tradeinInputChanged !== pointer.tradeinInputChanged
      || saved.tradeinOriginal?.intentNo !== pointer.tradeinOriginal?.intentNo
      || saved.tradeinOriginal?.commandKey !== pointer.tradeinOriginal?.commandKey
      || saved.tradeinOriginal?.payableUsdt !== pointer.tradeinOriginal?.payableUsdt) {
    throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
  }
}

export function forgetCheckoutOrder(accountKey: string, productNo: string, orderNo: string): void {
  const row = readAccountRow<Row>(KEY, accountKey);
  if (row?.orders?.[productNo]?.orderNo !== orderNo) return;
  // A failed cleanup only retains the safe read-only recovery route.
  removeCheckoutPointer(accountKey, row, productNo);
}

function removeCheckoutPointer(accountKey: string, row: Row, productNo: string): boolean {
  const orders = { ...row.orders };
  delete orders[productNo];
  return writeAccountRow(KEY, accountKey, { orders });
}

/** Pending RETIRE requests survive refresh with their original source version and key. */
export function readCheckoutTradein(accountKey: string, productNo: string): CheckoutTradeinRecovery | null {
  // #ifdef H5
  // uni.getStorageSync returns an empty string on browser storage errors.
  // Check access before treating an empty trade-in lookup as no original record.
  if (typeof window !== "undefined") {
    try { window.localStorage.getItem(KEY); }
    catch { throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE"); }
  }
  // #endif
  const row = readAccountRow<Row>(KEY, accountKey, true);
  if (!row) return null;
  const pointer = row.orders?.[productNo];
  if (!pointer?.tradeinQuote) return null;
  const quote = pointer.tradeinQuote;
  const original = pointer.tradeinOriginal;
  if (original !== undefined && (!original || typeof original.intentNo !== 'string' || !original.intentNo.trim()
      || original.commandKey !== undefined && (typeof original.commandKey !== 'string' || !original.commandKey.trim())
      || original.payableUsdt !== undefined && (!Number.isFinite(original.payableUsdt) || original.payableUsdt < 0)))
    throw new Error('CHECKOUT_RECOVERY_SCOPE_CHANGED');
  if (pointer.productNo !== productNo || quote.targetProductNo !== productNo
      || (pointer.tradeinCommandSubmitted !== undefined && typeof pointer.tradeinCommandSubmitted !== 'boolean')
      || typeof pointer.commandKey !== "string" || !pointer.commandKey.trim()
      || typeof pointer.intent !== "string" || !pointer.intent.trim() || !Number.isSafeInteger(quote.sourceRowVersion)
      || quote.sourceRowVersion < 0) {
    // The payment API can recover any in-flight order from the next purchase attempt.
    if (!removeCheckoutPointer(accountKey, row, productNo)) throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
    return null;
  }
  return pointer as CheckoutTradeinRecovery;
}

/** Ends the trade-in whose payment ran under this key, if this account holds one. */
export function releaseCheckoutTradein(accountKey: string, paymentKey: string): void {
  const orders = readAccountRow<Row>(KEY, accountKey, true)?.orders ?? {};
  const pointer = Object.values(orders).find(row => row.tradeinQuote && row.commandKey.replace("h7-order:", "e3-tradein:") === paymentKey);
  if (pointer) finishCheckoutTradein(accountKey, pointer as CheckoutTradeinRecovery);
}

export function finishCheckoutTradein(accountKey: string, pointer: CheckoutTradeinRecovery): void {
  const current = readCheckoutTradein(accountKey, pointer.productNo);
  if (current?.commandKey !== pointer.commandKey) throw new Error("CHECKOUT_RECOVERY_SCOPE_CHANGED");
  const command = readAccountRow<{ commands: Record<string, string> }>(COMMANDS_KEY, accountKey, true)?.commands?.[pointer.intent];
  if (command && (command !== pointer.commandKey || !releaseAccountCommandKey(COMMANDS_KEY, accountKey, pointer.intent, pointer.commandKey))) {
    throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
  }
  forgetCheckoutOrder(accountKey, pointer.productNo, pointer.orderNo);
  if (readCheckoutTradein(accountKey, pointer.productNo)) throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
}

type OrderRecoveryResult = "absent" | "handled" | "navigation-failed";

/** Order detail drops the checkout pointer of an order that ended unpaid or refunded. */
export function releaseCheckoutOrder(accountKey: string, orderNo: string, status: string): void {
  if (!released.has(status)) return;
  const pointer = Object.values(readAccountRow<Row>(KEY, accountKey)?.orders ?? {})
    .find(row => row.orderNo === orderNo && !row.tradeinQuote);
  if (pointer) retireCheckoutOrder(accountKey, pointer.productNo, pointer);
}

function retireCheckoutOrder(accountKey: string, productNo: string, pointer: Pointer): boolean {
  const row = readAccountRow<Row>(KEY, accountKey);
  const current = row?.orders?.[productNo];
  if (!row || current?.orderNo !== pointer.orderNo || current.commandKey !== pointer.commandKey
      || current.intent !== pointer.intent) return false;
  const command = readAccountRow<AccountCommandRow>(COMMANDS_KEY, accountKey)?.commands?.[pointer.intent];
  if (command && command === pointer.commandKey
      && !releaseAccountCommandKey(COMMANDS_KEY, accountKey, pointer.intent, pointer.commandKey)) return false;
  return removeCheckoutPointer(accountKey, row, productNo);
}

/** Recovery only navigates to the original server order; it never creates or pays. */
export async function recoverCheckoutOrder(accountKey: string, productNo: string, deps: {
  list: OrderApi["list"]; isCurrent(): boolean; isCurrentAccount(): boolean; navigate(url: string): Promise<boolean>;
}): Promise<OrderRecoveryResult> {
  const pointer = readAccountRow<Row>(KEY, accountKey)?.orders?.[productNo];
  if (pointer?.tradeinQuote) {
    if (deps.isCurrent()) await deps.navigate(`/pages/store/checkout?product=${encodeURIComponent(productNo)}`);
    return "handled";
  }
  if (!pointer || pointer.productNo !== productNo || typeof pointer.orderNo !== "string" || !pointer.orderNo.trim()) return "absent";
  if (!deps.isCurrent()) return "handled";
  let found: CanonicalOrder | undefined;
  let reachedLastPage = false;
  try {
    let cursor: string | null = null;
    const visited = new Set<string>();
    do {
      const page: CanonicalOrderList = await deps.list(cursor, 100);
      if (!deps.isCurrent()) return "handled";
      found = page.orders.find((order) => order.orderNo === pointer.orderNo);
      if (found) break;
      cursor = page.nextCursor ?? null;
      if (!cursor) {
        reachedLastPage = true;
        break;
      }
      if (visited.has(cursor)) break;
      visited.add(cursor);
    } while (cursor);
  } catch { /* The canonical order page offers a read-only retry during outages. */ }
  if (!deps.isCurrent()) return "handled";
  if (reachedLastPage && deps.isCurrentAccount() && retireCheckoutOrder(accountKey, productNo, pointer)) return "absent";
  const status = found?.productNo === productNo && found.quantity === 1 ? found.canonicalStatus : null;
  return routeRecoveredCheckoutOrder(accountKey, pointer, status, deps);
}

/** List recovery and create-command readback use the same terminal-order rules. */
export async function routeRecoveredCheckoutOrder(accountKey: string, pointer: Pointer, status: string | null, deps: {
  isCurrentAccount(): boolean; navigate(url: string): Promise<boolean>;
}): Promise<OrderRecoveryResult> {
  const { productNo } = pointer;
  // An unpaid or refunded original stays behind; a paid one is still shown once
  // below, so a buyer who left mid-payment does not buy a second device.
  if (deps.isCurrentAccount() && status && released.has(status)
      && retireCheckoutOrder(accountKey, productNo, pointer)) return "absent";
  const navigated = await deps.navigate(`/pages/store/order-detail?id=${encodeURIComponent(pointer.orderNo)}`);
  if (!navigated) return "navigation-failed";
  // Successful navigation may already have unloaded checkout. Retire only the
  // same account generation and receipt, never a newer recovery pointer.
  if (deps.isCurrentAccount() && status && terminal.has(status)) {
    retireCheckoutOrder(accountKey, productNo, pointer);
  }
  return "handled";
}
