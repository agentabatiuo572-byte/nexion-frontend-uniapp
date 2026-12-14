import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import { giftCodeApi, remoteApiEnabled } from "@/api/runtime";
import type { GiftClaimResponse, GiftCodeClaimResult, GiftCodeRecordItem } from "@/api/gift-code-api";
import type { GiftCodeRejection, GiftCodeSheetState } from "@/components/gift-code/types";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { requireCryptoUuid } from "@/lib/secure-command-id";

const ATTEMPT_TTL = 24 * 60 * 60 * 1000;

export const useGiftCode = defineStore("giftCode", () => {
  const state = ref<GiftCodeSheetState>("form");
  const input = ref("");
  const rejection = shallowRef<GiftCodeRejection | null>(null);
  const result = shallowRef<GiftCodeClaimResult | null>(null);
  // Only the currently bound account can own an attempt. Never persist the key or the code.
  let attempt: { code: string; key: string; expiresAt: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function checkDeadlines() {
    clearTimeout(timer);
    const now = Date.now();
    if (state.value === "unconfirmed" && attempt) {
      if (attempt.expiresAt > now) {
        timer = setTimeout(checkDeadlines, attempt.expiresAt - now);
        return;
      }
      attempt = null;
      state.value = "form";
      input.value = "";
    }
    const until = rejection.value?.lockedUntil;
    if (typeof until !== "number") return;
    if (until > now) timer = setTimeout(checkDeadlines, until - now);
    else rejection.value = null;
  }

  function close() {
    if (state.value === "unconfirmed" || state.value === "submitting") return;
    state.value = "form";
    result.value = null;
    input.value = "";
    const until = rejection.value?.lockedUntil;
    rejection.value = until ? { kind: "locked", lockedUntil: until } : null;
  }

  async function send(retry: boolean): Promise<boolean> {
    checkDeadlines();
    if (state.value !== (retry ? "unconfirmed" : "form") || !input.value
        || rejection.value?.lockedUntil || rejection.value?.kind === "account_ineligible"
        || !protectedReadReady()) return false;
    if (!remoteApiEnabled) {
      // No issuing authority in offline mock mode.
      rejection.value = { kind: "paused" };
      return false;
    }
    if (!retry) attempt = { code: input.value, key: requireCryptoUuid(), expiresAt: Date.now() + ATTEMPT_TTL };
    const current = attempt;
    if (!current) return false;
    state.value = "submitting";
    rejection.value = null;
    clearTimeout(timer);
    let response: GiftClaimResponse;
    try {
      response = await giftCodeApi.claim(current.code, current.key);
    } catch {
      if (attempt === current) {
        state.value = "unconfirmed";
        checkDeadlines();
      }
      return false;
    }
    if (attempt !== current) return false;
    attempt = null;
    if (response.ok) {
      result.value = response.result;
      input.value = "";
      state.value = "result";
      return true;
    }
    state.value = "form";
    const { lockedUntil, kind } = response;
    if (lockedUntil !== null && lockedUntil > Date.now()) {
      rejection.value = { kind: kind === "locked_past" ? "locked" : "lock10", lockedUntil };
      checkDeadlines();
    } else if (kind === "slot-full") {
      state.value = "slot-full";
    } else {
      rejection.value = { kind };
    }
    return false;
  }

  const records = shallowRef<GiftCodeRecordItem[]>([]);
  const recordsStatus = ref<"loading" | "ready" | "error">("loading");
  const nextCursor = ref<string | null>(null);
  const hasMore = computed(() => nextCursor.value !== null);
  const loadingMore = ref(false);
  const reloading = ref(false);
  let firstPage: Promise<void> | null = null;
  let generation = 0;

  function applyRecords(items: GiftCodeRecordItem[], cursor: string | null, append: boolean) {
    const unique = new Map((append ? records.value : []).map(item => [item.claimId, item]));
    for (const item of items) unique.set(item.claimId, item);
    records.value = [...unique.values()];
    nextCursor.value = cursor;
  }

  function refreshRecords(force = false): Promise<void> {
    if (!remoteApiEnabled) {
      recordsStatus.value = "ready";
      return Promise.resolve();
    }
    if (!protectedReadReady()) return Promise.resolve();
    if (firstPage && !force) return firstPage;
    const request = ++generation;
    loadingMore.value = false;
    reloading.value = true;
    firstPage = giftCodeApi.claims().then(page => {
      if (request !== generation) return;
      applyRecords(page.items, page.nextCursor, false);
      recordsStatus.value = "ready";
    }).catch(() => {
      if (request === generation) recordsStatus.value = "error";
    }).finally(() => {
      if (request !== generation) return;
      firstPage = null;
      reloading.value = false;
    });
    return firstPage;
  }

  async function loadMore() {
    if (firstPage || loadingMore.value || nextCursor.value === null || !protectedReadReady()) return;
    const request = generation;
    loadingMore.value = true;
    try {
      const page = await giftCodeApi.claims(nextCursor.value);
      if (request === generation) applyRecords(page.items, page.nextCursor, true);
    } catch (error) {
      if (request === generation) throw error;
    } finally {
      if (request === generation) loadingMore.value = false;
    }
  }

  function bindAccount() {
    clearTimeout(timer);
    attempt = null;
    state.value = "form";
    rejection.value = null;
    close();
    generation++;
    firstPage = null;
    reloading.value = false;
    records.value = [];
    recordsStatus.value = "loading";
    nextCursor.value = null;
    loadingMore.value = false;
  }

  return {
    state, input, rejection, result, checkDeadlines, close, send, bindAccount,
    records, recordsStatus, hasMore, loadingMore, reloading, refreshRecords, loadMore,
  };
});
