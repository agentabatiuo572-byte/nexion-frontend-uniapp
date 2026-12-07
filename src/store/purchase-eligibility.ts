import { computed, onScopeDispose, reactive, ref, shallowRef, watch, type Ref } from "vue";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { onShow } from "@/composables/use-tab-page-lifecycle";
import { isApiRefusal } from "@/api/errors";
import { purchaseEligibilityApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import type { PurchaseEligibilitySnapshot } from "@/api/purchase-eligibility-api";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { remoteAccountScope, type RemoteAccountEpoch, type RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { productCatalogPresentation } from "./product-catalog";
import { productHasStock } from "./product-availability";

export type PurchaseEligibilityStatus = "idle" | "loading" | "ready" | "unavailable" | "error";

export interface PurchaseEligibilityState {
  status: PurchaseEligibilityStatus;
  eligible: boolean;
  snapshot: PurchaseEligibilitySnapshot | null;
  error: string;
  denial?: unknown;
  retryAt: number;
}

interface PurchaseEligibilityApi {
  readCooldownUntil?(productNo: string): number;
  get(productNo: string): Promise<PurchaseEligibilitySnapshot>;
}

function normalizeProductNo(productNo: string): string {
  return productNo.trim();
}

function keyFor(accountKey: string, productNo: string): string {
  return `${accountKey}\u0000${productNo}`;
}

/**
 * Account-scoped remote eligibility cache. The cache is deliberately small and
 * in-memory: the server decision is refreshed by each account-bound UI surface,
 * while the request map prevents four product cards plus detail from issuing
 * the same request at once.
 */
export function createPurchaseEligibilityStore(
  api: PurchaseEligibilityApi,
  scope: RemoteAccountEpoch,
) {
  const binding = shallowRef(scope.snapshot());
  const entries = reactive(new Map<string, PurchaseEligibilityState>());
  const inFlight = new Map<string, Promise<boolean>>();

  function state(productNo: string): PurchaseEligibilityState {
    const normalized = normalizeProductNo(productNo);
    const key = keyFor(binding.value.accountKey, normalized);
    let entry = entries.get(key);
    if (!entry) {
      entry = reactive({
        status: "idle",
        eligible: false,
        snapshot: null,
        error: "",
        retryAt: 0,
      }) as PurchaseEligibilityState;
      entries.set(key, entry);
    }
    return entry;
  }

  function retryNotBefore(productNo: string): number {
    return Math.max(state(productNo).retryAt, api.readCooldownUntil?.(productNo) ?? 0);
  }

  function ensure(productNo: string, force = false, recoverDenied = false): Promise<boolean> {
    const normalized = normalizeProductNo(productNo);
    if (!normalized) return Promise.resolve(false);

    const requestScope: RemoteAccountRequest = binding.value;
    if (!scope.isCurrent(requestScope) || !protectedReadReady(requestScope.accountKey)) return Promise.resolve(false);
    const key = keyFor(requestScope.accountKey, normalized);
    const entry = state(normalized);
    if (!force && (entry.status === "ready" || entry.status === "unavailable")) {
      return Promise.resolve(entry.eligible);
    }
    const existing = inFlight.get(key);
    if (existing) return existing;
    if ((entry.denial && !recoverDenied) || Date.now() < retryNotBefore(normalized)) return Promise.resolve(false);

    if (!entry.denial) { entry.status = "loading"; entry.error = ""; }
    entry.eligible = false;
    const request = api.get(normalized)
      .then((snapshot) => {
        if (!scope.isCurrent(requestScope) || inFlight.get(key) !== request) {
          if (inFlight.get(key) === request) {
            inFlight.delete(key);
            if (entry.status === "loading") entry.status = "idle";
          }
          return false;
        }
        entry.denial = undefined;
        entry.retryAt = 0;
        entry.status = "ready";
        entry.snapshot = snapshot;
        entry.eligible = snapshot.eligible;
        entry.error = "";
        return snapshot.eligible;
      })
      .catch((error: unknown) => {
        if (!scope.isCurrent(requestScope) || inFlight.get(key) !== request) {
          if (inFlight.get(key) === request) {
            inFlight.delete(key);
            if (entry.status === "loading") entry.status = "idle";
          }
          return false;
        }
        entry.retryAt = api.readCooldownUntil?.(normalized) || readRateLimitDeadline(error);
        if (isReadAuthorizationDenial(error)) {
          entry.denial = error;
          entry.snapshot = null;
        }
        if (entry.denial) { entry.status = "error"; return false; }
        if (!isTransientReadFailure(error)) entry.snapshot = null;
        const outOfStock = isApiRefusal(error, 409, "PRODUCT_OUT_OF_STOCK");
        if (outOfStock || isApiRefusal(error, 404, "PRODUCT_NOT_AVAILABLE")) {
          entry.snapshot = null;
          entry.status = "unavailable";
          entry.error = outOfStock ? "PRODUCT_OUT_OF_STOCK" : "PRODUCT_NOT_AVAILABLE";
          return false;
        }
        entry.status = "error";
        entry.eligible = false;
        entry.error = error instanceof Error ? error.message : "PURCHASE_ELIGIBILITY_UNAVAILABLE";
        return false;
      })
      .finally(() => {
        if (inFlight.get(key) === request) inFlight.delete(key);
      });
    inFlight.set(key, request);
    return request;
  }

  function clear(): void {
    entries.clear();
    inFlight.clear();
    binding.value = scope.snapshot();
  }

  return { state, ensure, clear, retryNotBefore, bindingEpoch: () => binding.value.epoch };
}

export const purchaseEligibilityStore = createPurchaseEligibilityStore(
  purchaseEligibilityApi,
  remoteAccountScope,
);

/**
 * UI adapter used by cards, detail and quota. In mock mode it stays idle and never
 * triggers a request; callers continue to use their local demo gate there.
 * Detail reads immediately; catalog cards supply their actual visibility.
 */
export function useRemotePurchaseEligibility(
  productNo: Ref<string> | (() => string),
  active: Ref<boolean> | (() => boolean) = () => true,
) {
  return bindPurchaseEligibility(productNo, purchaseEligibilityStore, remoteApiEnabled, active);
}

export function bindPurchaseEligibility(
  productNo: Ref<string> | (() => string),
  store: ReturnType<typeof createPurchaseEligibilityStore>,
  enabled: boolean,
  active: Ref<boolean> | (() => boolean) = () => true,
) {
  const product = computed(() => typeof productNo === "function" ? productNo() : productNo.value);
  const eligibility = computed(() => {
    const entry = store.state(product.value);
    const status = entry.status;
    const outOfStock = status === "unavailable" && entry.error === "PRODUCT_OUT_OF_STOCK";
    // Keep the actionable snapshot fresh. The conditions page can retain the
    // presentation for this account and SKU while a fresh decision is pending.
    return {
      ...entry,
      status: status === "unavailable" && !outOfStock ? "error" as const : status,
      unavailable: status === "unavailable",
      outOfStock,
      snapshot: status === "ready" ? entry.snapshot : null,
      displaySnapshot: entry.snapshot,
    };
  });
  const readActive = computed(() => typeof active === "function" ? active() : active.value);
  const sessionRevision = ref(sessionVault.revision());
  const unsubscribeSession = sessionVault.subscribe?.(() => { sessionRevision.value = sessionVault.revision(); });
  onScopeDispose(() => unsubscribeSession?.());

  // `watch` is intentionally kept out of the store so a shared cache does not
  // acquire component lifecycle ownership. An account rebind clears the Map;
  // mounted pages must reload its new idle entry even if the SKU is unchanged.
  // Errors wait for an explicit retry, so persistent failures cannot poll.
  watch([product, () => eligibility.value.status, readActive, store.bindingEpoch, sessionRevision], ([value, status, visible]) => {
    if (enabled && visible && value && status === "idle") void store.ensure(value);
  }, { immediate: true });
  watch(productCatalogPresentation, snapshot => {
    if (enabled && readActive.value && eligibility.value.outOfStock
      && productHasStock(snapshot?.products.find(item => item.id === product.value))) void retry();
  });

  function retry(): Promise<boolean> {
    return enabled ? store.ensure(product.value, true) : Promise.resolve(false);
  }

  const retryDenied = () => enabled && readActive.value ? store.ensure(product.value, true, true) : Promise.resolve(false);
  onShow(() => { if (eligibility.value.denial) void retryDenied(); });
  return { eligibility, retry, retryDenied, retryNotBefore: () => store.retryNotBefore(product.value) };
}
