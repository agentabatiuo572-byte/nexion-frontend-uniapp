import { defineStore } from "pinia";
import { computed, ref, shallowReactive, watch } from "vue";
import type { TrialPurchaseOption } from "@/api/trial-api";
import { apiClient, apiRuntimeConfig, remoteApiEnabled, trialApi } from "@/api/runtime";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { useApp } from "./app";
import { useFreeTrial } from "./free-trial";
import { sameTrialCheckoutProduct } from "./trial-config";
import { paymentAccessForReadFailure, paymentAccessReady, type PaymentAccess } from "@/lib/remote-read-failure";

const OPTIONS_PATH = "/api/trial/purchase-options";

const PRESELECTIONS_KEY = "nexgrid-trial-purchase-preselection-accounts-v1";
interface ClaimPreselection { productNo: string | null; hasOtherDevices: boolean }
interface Preselections { byClaim: Record<string, string | ClaimPreselection> }

interface ClaimOptions {
  access: PaymentAccess;
  status: "idle" | "unsupported" | "not-convertible" | "loading" | "ready" | "failed";
  options: TrialPurchaseOption[];
  serverNow: number | null;
  selectedProductNo: string | null;
  invalidatedProductNo: string | null;
}

const EMPTY: ClaimOptions = {
  access: { status: "pending" }, status: "idle", options: [], serverNow: null, selectedProductNo: null, invalidatedProductNo: null,
};

export const useTrialPurchaseOptions = defineStore("trial-purchase-options", () => {
  const app = useApp();
  const claimNo = ref<string | null>(null);
  const scopeKey = computed(() => claimNo.value === null ? null : keyFor(app.accountKey, claimNo.value));
  const claims = shallowReactive(new Map<string, ClaimOptions>());
  const preselected = shallowReactive(new Map<string, string>());
  const requests = new Map<string, Promise<ClaimOptions>>();
  const current = computed(() => scopeKey.value === null ? EMPTY : claims.get(scopeKey.value) ?? EMPTY);
  const selectedOption = computed(() =>
    current.value.options.find(option => option.productNo === current.value.selectedProductNo) ?? null);

  function keyFor(accountKey: string, claim: string) {
    return JSON.stringify([accountKey, claim]);
  }

  watch(() => [app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    claimNo.value = null;
    requests.clear();
    claims.clear();
    preselected.clear();
  }, { flush: "sync" });

  function readPreselection(accountKey: string, claim: string): ClaimPreselection {
    const saved = readAccountRow<Preselections>(PRESELECTIONS_KEY, accountKey)?.byClaim?.[claim];
    if (typeof saved === "string") return { productNo: saved, hasOtherDevices: false };
    return { productNo: typeof saved?.productNo === "string" ? saved.productNo : null, hasOtherDevices: saved?.hasOtherDevices === true };
  }

  function remember(accountKey: string, claim: string, productNo: string | null, hasOtherDevices?: boolean) {
    const saved = readAccountRow<Preselections>(PRESELECTIONS_KEY, accountKey);
    const byClaim = { ...saved?.byClaim };
    const next = { productNo, hasOtherDevices: hasOtherDevices ?? readPreselection(accountKey, claim).hasOtherDevices };
    if (!next.productNo && !next.hasOtherDevices) delete byClaim[claim];
    else byClaim[claim] = next;
    writeAccountRow<Preselections>(PRESELECTIONS_KEY, accountKey, { byClaim });
  }

  const remembered = computed(() => {
    const claim = claimNo.value, key = scopeKey.value;
    if (!claim || !key) return { productNo: null, hasOtherDevices: false };
    const view = current.value;
    const saved = readPreselection(app.accountKey, claim);
    return { ...saved, productNo: preselected.get(key) ?? view.selectedProductNo ?? saved.productNo };
  });

  /** Only the active authoritative claim needs a scope. An explicit entry target takes precedence. */
  function bindClaim(claim: string | null, entryProductNo?: string) {
    claimNo.value = claim;
    const key = scopeKey.value;
    if (key === null || !entryProductNo) return;
    preselected.set(key, entryProductNo);
    claims.set(key, { ...current.value, selectedProductNo: null, invalidatedProductNo: null });
  }

  function select(productNo: string): boolean {
    const key = scopeKey.value;
    const view = current.value;
    if (key === null || claimNo.value === null || view.access.status !== "ready" || !view.options.some(option => option.productNo === productNo && option.canBuy)) return false;
    preselected.delete(key);
    claims.set(key, { ...view, selectedProductNo: productNo, invalidatedProductNo: null });
    remember(app.accountKey, claimNo.value, productNo);
    return true;
  }

  function invalidateSelection(productNo: string) {
    const key = scopeKey.value;
    if (key === null || claimNo.value === null) return;
    preselected.delete(key);
    claims.set(key, { ...current.value, selectedProductNo: null, invalidatedProductNo: productNo });
    remember(app.accountKey, claimNo.value, null);
  }

  const retryNotBefore = () => apiClient.readCooldownUntil?.(OPTIONS_PATH) ?? 0;
  const forClaim = (claim: string) => claims.get(keyFor(app.accountKey, claim)) ?? EMPTY;

  /** One read per claim, also for a recharge page that does not own the picker. */
  function readForClaim(claim: string, recoverDenied = false): Promise<ClaimOptions> {
    const accountKey = app.accountKey;
    const key = keyFor(accountKey, claim);
    const previous = forClaim(claim);
    if (previous.access.status === "denied" && !recoverDenied || Date.now() < retryNotBefore())
      return Promise.resolve(previous);
    const inFlight = requests.get(key);
    if (inFlight) return inFlight;
    const accountEpoch = app.accountBindingEpoch;
    const { environment, baseUrl } = apiRuntimeConfig;
    const sameAccount = () => accountEpoch === app.accountBindingEpoch && accountKey === app.accountKey
      && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
    const apply = (view: ClaimOptions) => {
      claims.set(key, view);
      return view;
    };

    const request = Promise.resolve().then(async () => {
      try {
        if (!sameAccount()) return EMPTY;
        const result = remoteApiEnabled ? await trialApi.purchaseOptions() : { status: "unsupported" } as const;
        if (!sameAccount()) return EMPTY;
        if (result.status === "unsupported") {
          return apply({ ...EMPTY, access: paymentAccessReady, status: "unsupported" });
        }
        if (result.status === "not-convertible") {
          const view = apply({ ...EMPTY, access: paymentAccessReady, status: "not-convertible" });
          await useFreeTrial().refreshRemote(true);
          return view;
        }
        if (result.claimNo !== claim) throw new Error("TRIAL_PURCHASE_OPTIONS_CLAIM_MISMATCH");
        const view = claims.get(key) ?? EMPTY;
        const entryProduct = preselected.get(key);
        preselected.delete(key);
        const saved = readPreselection(accountKey, claim).productNo;
        const requested = entryProduct ?? view.selectedProductNo ?? saved;
        const options = result.options.map(option => {
          if (!trialOptionReadFailed(option)) return option;
          const quote = view.options.find(previous => previous.productNo === option.productNo)?.quote;
          return quote ? { ...option, quote } : option;
        }).sort((a, b) =>
          Number(b.isTrialProduct) - Number(a.isTrialProduct) || (a.priceUSD ?? Infinity) - (b.priceUSD ?? Infinity));
        let invalidatedProductNo = view.invalidatedProductNo;
        let selectedProductNo: string | null = null;
        if (requested) {
          const option = options.find(item => entryProduct ? sameTrialCheckoutProduct(item.productNo, entryProduct) : item.productNo === requested);
          if (option && (option.canBuy || trialOptionReadFailed(option))) {
            selectedProductNo = option.productNo;
          } else {
            invalidatedProductNo = requested;
          }
        } else if (!invalidatedProductNo) {
          selectedProductNo = options.find(option => option.canBuy)?.productNo ?? null;
        }
        remember(accountKey, claim, requested ? selectedProductNo : saved, options.some(option => !option.isTrialProduct));
        return apply({ access: paymentAccessReady, status: "ready", options, serverNow: result.serverNow, selectedProductNo, invalidatedProductNo });
      } catch (cause) {
        if (!sameAccount()) return EMPTY;
        const failure = paymentAccessForReadFailure(cause, retryNotBefore());
        const access = previous.access.status === "denied" && failure.status !== "denied" ? previous.access : failure;
        return apply({ ...(access.status === "denied" ? EMPTY : previous), access, status: "failed" });
      }
    }).finally(() => {
      if (requests.get(key) === request) requests.delete(key);
    });
    requests.set(key, request);
    if (previous.access.status !== "denied") apply({ ...previous, access: { status: "pending" }, status: "loading" });
    return request;
  }

  async function refresh(recoverDenied = false) {
    if (claimNo.value !== null) await readForClaim(claimNo.value, recoverDenied);
  }

  return { claimNo, current, selectedOption, remembered, bindClaim, select, invalidateSelection, refresh, forClaim, readForClaim, retryNotBefore };
});

export function trialOptionReadFailed(option?: TrialPurchaseOption): boolean {
  return option?.reasonCode === "TRIAL_PRODUCT_QUOTE_UNAVAILABLE";
}
