import { isTransientReadFailure } from "@/lib/remote-read-failure";

export type VietQrReceiptPageLoadStatus = "idle" | "loading" | "ready" | "error";
export type VietQrReceiptPageReadKind = "initial" | "more";

export interface VietQrReceiptPageLoadState {
  status: VietQrReceiptPageLoadStatus;
  error: string;
}

export interface VietQrReceiptPageReadRequest {
  kind: VietQrReceiptPageReadKind;
  offset: number;
  epoch: number;
  requestId: number;
}

export interface VietQrReceiptPageState<T extends { receiptNo: string }> {
  items: T[];
  nextOffset: number | null;
  hasLoadedMore: boolean;
  initial: VietQrReceiptPageLoadState;
  more: VietQrReceiptPageLoadState;
  epoch: number;
  activeInitialRequestId: number | null;
  activeMoreRequestId: number | null;
  nextRequestId: number;
}

export function createVietQrReceiptPageState<T extends { receiptNo: string }>(
  items: readonly T[] = [],
  nextOffset: number | null = null,
): VietQrReceiptPageState<T> {
  return {
    items: [...items],
    nextOffset,
    hasLoadedMore: false,
    initial: { status: items.length > 0 ? "ready" : "idle", error: "" },
    more: { status: "idle", error: "" },
    epoch: 0,
    activeInitialRequestId: null,
    activeMoreRequestId: null,
    nextRequestId: 0,
  };
}

export function beginVietQrReceiptPageRead<T extends { receiptNo: string }>(
  state: VietQrReceiptPageState<T>,
  kind: VietQrReceiptPageReadKind,
): VietQrReceiptPageReadRequest | null {
  // Both operations advance the same cursor. Serializing them prevents a
  // late initial refresh from replacing a newer page append (or vice versa).
  if (state.activeInitialRequestId !== null || state.activeMoreRequestId !== null) return null;
  if (kind === "more") {
    if (state.nextOffset === null) return null;
    state.more = { status: "loading", error: "" };
  } else if (state.initial.status === "idle") {
    state.initial = { status: "loading", error: "" };
  }

  const request: VietQrReceiptPageReadRequest = {
    kind,
    offset: kind === "more" ? state.nextOffset as number : 0,
    epoch: state.epoch,
    requestId: ++state.nextRequestId,
  };
  if (kind === "more") state.activeMoreRequestId = request.requestId;
  else state.activeInitialRequestId = request.requestId;
  return request;
}

export function succeedVietQrReceiptPageRead<T extends { receiptNo: string }>(
  state: VietQrReceiptPageState<T>,
  request: VietQrReceiptPageReadRequest,
  items: readonly T[],
  nextOffset: number | null,
  preserveLoadedPages = false,
): boolean {
  if (!isCurrentVietQrReceiptPageRead(state, request)) return false;
  if (request.kind === "initial") {
    const preserve = preserveLoadedPages && state.hasLoadedMore;
    state.items = preserve ? appendByReceiptNo(items, state.items) : [...items];
    if (!preserve) {
      state.nextOffset = nextOffset;
      state.hasLoadedMore = false;
      state.more = { status: "idle", error: "" };
    }
    state.initial = { status: "ready", error: "" };
    state.activeInitialRequestId = null;
  } else {
    state.items = appendByReceiptNo(state.items, items);
    state.nextOffset = nextOffset;
    state.hasLoadedMore = true;
    state.more = { status: "ready", error: "" };
    state.activeMoreRequestId = null;
  }
  return true;
}

export function failVietQrReceiptPageRead<T extends { receiptNo: string }>(
  state: VietQrReceiptPageState<T>,
  request: VietQrReceiptPageReadRequest,
  cause: unknown,
): boolean {
  if (!isCurrentVietQrReceiptPageRead(state, request)) return false;
  const error = (cause instanceof Error && cause.message) || "VIETQR_RECEIPT_REFRESH_FAILED";
  if (request.kind === "initial") {
    state.initial = { status: state.initial.status === "ready" && isTransientReadFailure(cause) ? "ready" : "error", error };
    state.activeInitialRequestId = null;
  } else {
    state.more = { status: "error", error };
    state.activeMoreRequestId = null;
  }
  return true;
}

/** Invalidates a hidden page or a rebinding account before an older response can commit. */
export function invalidateVietQrReceiptPageReads<T extends { receiptNo: string }>(
  state: VietQrReceiptPageState<T>,
): void {
  state.epoch += 1;
  state.activeInitialRequestId = null;
  state.activeMoreRequestId = null;
  if (state.initial.status === "loading") state.initial = { status: "idle", error: "" };
  if (state.more.status === "loading") state.more = { status: "idle", error: "" };
}

export function isCurrentVietQrReceiptPageRead<T extends { receiptNo: string }>(
  state: VietQrReceiptPageState<T>,
  request: VietQrReceiptPageReadRequest,
): boolean {
  if (request.epoch !== state.epoch) return false;
  return request.kind === "initial"
    ? state.activeInitialRequestId === request.requestId
    : state.activeMoreRequestId === request.requestId;
}

function appendByReceiptNo<T extends { receiptNo: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const seen = new Set(existing.map((item) => item.receiptNo));
  return [...existing, ...incoming.filter((item) => {
    if (seen.has(item.receiptNo)) return false;
    seen.add(item.receiptNo);
    return true;
  })];
}
