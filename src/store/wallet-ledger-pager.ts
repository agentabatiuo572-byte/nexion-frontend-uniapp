import { reactive } from "vue";
import type { WalletBillsSnapshot } from "@/api/wallet-bills-api";
import { isHttpReadRateLimit, isReadAuthorizationDenial } from "@/lib/remote-read-failure";
import type { Bill } from "./bills";

export type LedgerLoadStatus = "idle" | "loading" | "ready" | "error";
const PAGE_SIZE = 20;

export interface WalletLedgerPager {
  rows: Bill[];
  status: LedgerLoadStatus;
  error: string;
  readDenied: boolean;
  hasSnapshot: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  total: number | null;
  retryNotBefore(): number;
  refresh(options?: { force?: boolean }): Promise<void>;
  loadMore(): Promise<void>;
  reset(): void;
}

/** Only explicit refresh/loadMore calls fetch. No effect watches hasMore to drain the ledger. */
export function createWalletLedgerPager(
  fetch: (page: number, cursor: string, pageSize: number) => Promise<WalletBillsSnapshot>,
  map: (row: WalletBillsSnapshot["bills"][number]) => Bill | null,
  canRefresh: () => boolean,
): WalletLedgerPager {
  let generation = 0;
  let nextCursor: string | null = null;
  let nextPage = 1;
  let firstFlight: Promise<void> | null = null;
  let moreFlight: Promise<void> | null = null;
  let retryAt = 0;
  let moreRetryAt = 0;
  let seenCursors = new Set<string>(["start"]);
  let filteredResponse = false;
  const state: WalletLedgerPager = reactive({ rows: [] as Bill[], status: "idle" as LedgerLoadStatus, error: "",
    readDenied: false, hasSnapshot: false, loadingMore: false, hasMore: false, total: 0, retryNotBefore: () => retryAt, refresh, loadMore, reset });

  function reset() {
    generation++;
    retryAt = moreRetryAt = 0;
    firstFlight = moreFlight = null;
    nextCursor = null; nextPage = 1;
    seenCursors = new Set(["start"]);
    filteredResponse = false;
    Object.assign(state, { rows: [], status: "idle", error: "", readDenied: false, hasSnapshot: false, loadingMore: false, hasMore: false, total: 0 });
  }

  function withdrawDeniedLedger() {
    reset();
    state.readDenied = true;
    state.status = "error";
  }

  async function readPage(page: number, cursor: string, append: boolean, expected: number) {
    const rows = append ? [...state.rows] : [];
    const target = rows.length + PAGE_SIZE;
    const ids = new Set(rows.map(row => row.id));
    const cursors = append ? new Set(seenCursors) : new Set(["start"]);
    let skippedRows = false;
    while (true) {
      const snapshot = await fetch(page, cursor, target - rows.length);
      if (expected !== generation) throw new Error("WALLET_BILLS_REQUEST_SUPERSEDED");
      const next = snapshot.nextCursor;
      // A broken/non-advancing cursor must not create a request loop or truncate history.
      if ((snapshot.nextPage !== null && !next) || (next !== null && cursors.has(next))) {
        throw new Error("WALLET_BILLS_CURSOR_INVALID");
      }
      for (const item of snapshot.bills) {
        if (ids.has(item.id)) continue;
        const bill = map(item);
        if (bill) {
          rows.push(bill);
          ids.add(bill.id);
        } else {
          skippedRows = true;
        }
      }
      if (next !== null) cursors.add(next);
      page = snapshot.nextPage ?? snapshot.page + 1;
      // Fill only the current display page when an older projection includes hidden rows.
      if (skippedRows && next !== null && rows.length < target) {
        cursor = next;
        continue;
      }
      filteredResponse = skippedRows || (append && filteredResponse);
      state.rows = rows;
      // A raw count can include hidden rows on pages we have not read yet.
      state.total = next === null ? rows.length : filteredResponse ? null : snapshot.total;
      nextCursor = next;
      nextPage = page;
      seenCursors = cursors;
      state.hasMore = next !== null;
      state.readDenied = false;
      state.hasSnapshot = true;
      if (!append || state.status !== "error") state.status = "ready";
      return;
    }
  }

  function refresh(options: { force?: boolean } = {}): Promise<void> {
    if (!canRefresh() || Date.now() < retryAt) return Promise.resolve();
    if (firstFlight && !options.force) return firstFlight;
    const expected = ++generation;
    moreFlight = null; state.loadingMore = false;
    if (!state.readDenied) state.status = "loading";
    const request = readPage(1, "start", false, expected).then(() => {
      if (expected !== generation) throw new Error("WALLET_BILLS_REQUEST_SUPERSEDED");
      retryAt = moreRetryAt = 0;
      state.error = "";
    }).catch(cause => {
      if (expected === generation) {
        if (isReadAuthorizationDenial(cause)) withdrawDeniedLedger();
        if (isHttpReadRateLimit(cause)) retryAt = Date.now() + (cause.retryAfterMs ?? 30_000);
        state.status = "error";
        state.error = cause instanceof Error ? cause.message : "WALLET_BILLS_REFRESH_FAILED";
      }
      throw cause;
    }).finally(() => { if (expected === generation) firstFlight = null; });
    firstFlight = request;
    return request;
  }

  function loadMore(): Promise<void> {
    if (firstFlight) return firstFlight;
    if (moreFlight) return moreFlight;
    if (!canRefresh() || !nextCursor || !state.hasMore || !state.hasSnapshot || state.readDenied) return Promise.resolve();
    if (Date.now() < moreRetryAt) return Promise.reject(new Error("WALLET_BILLS_PAGE_COOLDOWN"));
    const expected = generation;
    const cursor = nextCursor;
    state.loadingMore = true; state.error = "";
    const request = readPage(nextPage, cursor, true, expected).then(() => {
      if (expected !== generation) throw new Error("WALLET_BILLS_REQUEST_SUPERSEDED");
      moreRetryAt = 0;
    }).catch(cause => {
      if (expected === generation) {
        if (isReadAuthorizationDenial(cause)) withdrawDeniedLedger();
        if (isHttpReadRateLimit(cause)) moreRetryAt = Date.now() + (cause.retryAfterMs ?? 30_000);
        state.error = cause instanceof Error ? cause.message : "WALLET_BILLS_LOAD_MORE_FAILED";
      }
      throw cause;
    }).finally(() => { if (expected === generation) { state.loadingMore = false; moreFlight = null; } });
    moreFlight = request;
    return request;
  }
  return state;
}
