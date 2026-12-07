import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { apiClient, apiRuntimeConfig, remoteApiEnabled, riskDisclosureApi, sessionVault } from "@/api/runtime";
import type { RiskDisclosureCurrent } from "@/api/risk-disclosure-api";
import { ApiError } from "@/api/errors";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";

/** The server disclosure/version is the only compliance fact; never persist an acknowledgement locally. */
export const useRiskDisclosure = defineStore("riskDisclosure", () => {
  const current = ref<RiskDisclosureCurrent | null>(null);
  const accepted = ref(false);
  const acceptedAt = ref<number | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const readCurrent = ref(false);
  const readRetryable = ref(false);
  const readDenial = ref<GeoPolicyErrorKind | "unknown" | null>(null);
  const readRetryNotBefore = (publicCountry?: string | null) => apiClient.readCooldownUntil?.(sessionVault.read()
    ? "/api/legal/risk-disclosure/current"
    : `/api/legal/risk-disclosure/public/current?country=${encodeURIComponent(publicCountry ?? "")}`) ?? 0;
  let documentQuery = "";
  const publicationUnavailable = ref(false);
  /** Region routing is not provisioned (or is ambiguous) — retrying the same request cannot help. */
  const jurisdictionUnmapped = ref(false);
  let requestGeneration = 0;

  function apply(snapshot: RiskDisclosureCurrent | null) {
    publicationUnavailable.value = false;
    jurisdictionUnmapped.value = false;
    current.value = snapshot;
    readCurrent.value = !!snapshot;
    accepted.value = snapshot?.acknowledged ?? false;
    acceptedAt.value = snapshot?.acknowledgedAt ? Date.parse(snapshot.acknowledgedAt) || null : null;
  }
  function beginRequest() {
    return { request: remoteAccountScope.snapshot(), generation: ++requestGeneration };
  }
  function requestIsCurrent(request: ReturnType<typeof remoteAccountScope.snapshot>, generation: number, publicDocument = false) {
    return requestGeneration === generation && (publicDocument ? !sessionVault.read() : remoteAccountScope.isCurrent(request));
  }
  function invalidateRequests() { requestGeneration += 1; }
  function rejectRead(cause: unknown) {
    if (isReadAuthorizationDenial(cause)) readDenial.value = geoPolicyErrorKind(cause) ?? "unknown";
    readRetryable.value = !readDenial.value && isTransientReadFailure(cause);
    if (!readRetryable.value) apply(null);
    publicationUnavailable.value = cause instanceof ApiError && cause.kind === "http"
      && cause.status === 404 && cause.code === 404 && cause.message === "RISK_DISCLOSURE_PUBLISHED_VERSION_NOT_FOUND";
    jurisdictionUnmapped.value = cause instanceof ApiError && cause.kind === "http"
      && (cause.message === "RISK_DISCLOSURE_JURISDICTION_NOT_CONFIGURED" || cause.message === "RISK_DISCLOSURE_JURISDICTION_AMBIGUOUS");
    error.value = cause instanceof Error ? cause.message : "RISK_DISCLOSURE_UNAVAILABLE";
  }
  function confirmRead(snapshot: RiskDisclosureCurrent) {
    apply(snapshot);
    readDenial.value = null;
    readRetryable.value = false;
    error.value = null;
  }
  async function refresh(publicCountry?: string | null, recoverDenied = false) {
    const authenticated = !!sessionVault.read();
    if (loading.value || (authenticated && !protectedReadReady())) return false;
    const query = authenticated ? "account" : (publicCountry ?? "");
    if (query !== documentQuery) {
      documentQuery = query;
      apply(null);
      readDenial.value = null;
      readRetryable.value = false;
      error.value = null;
    }
    if ((readDenial.value && !recoverDenied) || Date.now() < readRetryNotBefore(publicCountry)) return false;
    const { request, generation } = beginRequest();
    if (!remoteApiEnabled) {
      if (requestIsCurrent(request, generation)) {
        error.value = "RISK_DISCLOSURE_REMOTE_REQUIRED";
        loading.value = false;
      }
      return false;
    }
    if (!authenticated && !publicCountry) {
      if (requestIsCurrent(request, generation)) error.value = "RISK_DISCLOSURE_COUNTRY_REQUIRED";
      return false;
    }
    loading.value = true;
    readCurrent.value = false;
    try {
      const snapshot = await (authenticated
        ? riskDisclosureApi.current()
        : riskDisclosureApi.publicCurrent(publicCountry!));
      if (!requestIsCurrent(request, generation, !authenticated)) return false;
      confirmRead(snapshot);
      return true;
    } catch (cause) {
      if (requestIsCurrent(request, generation, !authenticated)) rejectRead(cause);
      return false;
    } finally {
      if (requestIsCurrent(request, generation, !authenticated)) loading.value = false;
    }
  }
  async function accept() {
    if (!protectedReadReady() || !sessionVault.read() || !readCurrent.value || loading.value || readDenial.value
      || !current.value?.acknowledgmentToken || accepted.value) return false;
    const { request, generation } = beginRequest();
    const disclosure = current.value;
    loading.value = true;
    readCurrent.value = false;
    error.value = null;
    let commandError: unknown;
    try {
      try { await riskDisclosureApi.acknowledge(disclosure); } catch (cause) { commandError = cause; }
      if (!requestIsCurrent(request, generation)) return false;
      // The command response cannot supersede a newer authoritative snapshot.
      const snapshot = await riskDisclosureApi.current();
      if (!requestIsCurrent(request, generation)) return false;
      confirmRead(snapshot);
      const matched = accepted.value && snapshot.jurisdiction === disclosure.jurisdiction && snapshot.version === disclosure.version;
      if (!matched && commandError) error.value = commandError instanceof Error
        ? commandError.message : "RISK_DISCLOSURE_ACKNOWLEDGEMENT_FAILED";
      return matched;
    } catch (cause) {
      if (requestIsCurrent(request, generation)) rejectRead(cause);
      return false;
    } finally {
      if (requestIsCurrent(request, generation)) loading.value = false;
    }
  }
  async function checkGate(actionKey: string, operationId?: string): Promise<void> {
    if (!remoteApiEnabled) {
      throw new ApiError({ kind: "configuration", message: "RISK_DISCLOSURE_REMOTE_REQUIRED" });
    }
    const request = remoteAccountScope.snapshot();
    try {
      await riskDisclosureApi.checkGate(actionKey, operationId);
    } catch (cause) {
      if (!remoteAccountScope.isCurrent(request)) {
        throw new ApiError({ kind: "protocol", message: "RISK_DISCLOSURE_ACCOUNT_CONTEXT_STALE" });
      }
      throw cause;
    }
    if (!remoteAccountScope.isCurrent(request)) {
      throw new ApiError({ kind: "protocol", message: "RISK_DISCLOSURE_ACCOUNT_CONTEXT_STALE" });
    }
  }
  function clearRead() {
    invalidateRequests();
    apply(null);
    loading.value = false;
    readDenial.value = null;
    readRetryable.value = false;
    error.value = null;
    documentQuery = "";
  }
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], clearRead, { flush: "sync" });
  function bindAccount() {
    // Keep an already-applicable public document across anonymous rebinds.
    if (!sessionVault.read() && documentQuery !== "" && documentQuery !== "account") return;
    clearRead();
  }
  function reset() { clearRead(); }
  return { current, accepted, acceptedAt, loading, error, readCurrent, readRetryable, readDenial, readRetryNotBefore, publicationUnavailable, jurisdictionUnmapped, refresh, accept, checkGate, reset, bindAccount };
});
