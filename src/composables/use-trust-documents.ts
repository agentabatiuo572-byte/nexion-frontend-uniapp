import { ref, watch } from "vue";
import { apiRuntimeConfig, trustDocumentApi } from "@/api/runtime";
import type { TrustDocuments } from "@/api/trust-document-api";
import { usePageVisible } from "@/composables/use-loops-in-view";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { isReadRefusal } from "@/lib/remote-read-failure";
import { subscribeRuntimeRevision } from "@/api/order-api";

// Shared by the trust centre and the white paper page; one read per runtime generation.
const documents = ref<TrustDocuments | null>(null);
const status = ref<"idle" | "loading" | "ready" | "error" | "unavailable">("idle");
let inflight: Promise<boolean> | null = null;
let authorityGeneration = 0;
const invalidated = ref(false);
let lastOrigin = { environment: apiRuntimeConfig.environment, baseUrl: apiRuntimeConfig.baseUrl };

// A new runtime generation re-reads once something has asked for the documents;
// the last list stays on screen until the new one arrives. Public documents hold
// no account fields, so account binding on the same API origin keeps valid cache
// and in-flight reads intact.
subscribeRuntimeRevision((_scope, reason) => {
  const originChanged = lastOrigin.environment !== apiRuntimeConfig.environment
    || lastOrigin.baseUrl !== apiRuntimeConfig.baseUrl;
  if (reason === "authority" && !originChanged) return;
  lastOrigin = { environment: apiRuntimeConfig.environment, baseUrl: apiRuntimeConfig.baseUrl };
  authorityGeneration += 1;
  inflight = null;
  if (originChanged) {
    documents.value = null;
    status.value = "idle";
    invalidated.value = true;
    return;
  }
  invalidated.value = status.value !== "idle";
});

export function refreshTrustDocuments(): Promise<boolean> {
  if (!foregroundReadAllowed()) return Promise.resolve(false);
  if (inflight) return inflight;
  invalidated.value = false;
  if (status.value !== "error") status.value = "loading";
  const generation = authorityGeneration;
  const operation = trustDocumentApi.current().then((next) => {
    if (generation !== authorityGeneration) return false;
    documents.value = next;
    status.value = "ready";
    return true;
  }).catch(cause => {
    if (generation !== authorityGeneration) return false;
    if (isReadRefusal(cause)) {
      documents.value = null;
      status.value = "unavailable";
    } else status.value = "error";
    return false;
  });
  inflight = operation;
  void operation.finally(() => {
    if (inflight === operation) inflight = null;
  });
  return operation;
}

export function useTrustDocuments() {
  const visible = usePageVisible();
  watch([() => visible.value && foregroundReadAllowed(), invalidated], ([shown, stale]) => {
    if (shown && (stale || status.value === "unavailable")) void refreshTrustDocuments();
  });
  return { documents, status, refresh: refreshTrustDocuments };
}
