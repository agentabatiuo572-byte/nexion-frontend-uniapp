import { getCurrentScope, onScopeDispose, ref } from "vue";
import { apiRuntimeConfig, trustDocumentApi } from "@/api/runtime";
import type { TrustDocuments } from "@/api/trust-document-api";
import { subscribeRuntimeRevision } from "@/api/order-api";

// Shared by the trust centre and the white paper page; one read per runtime generation.
const documents = ref<TrustDocuments | null>(null);
const status = ref<"idle" | "loading" | "ready" | "error">("idle");
let inflight: Promise<boolean> | null = null;
let authorityGeneration = 0;
let activeConsumers = 0;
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
    if (activeConsumers > 0) void refreshTrustDocuments();
    return;
  }
  if (status.value !== "idle") void refreshTrustDocuments();
});

export function refreshTrustDocuments(): Promise<boolean> {
  if (inflight) return inflight;
  if (status.value !== "error") status.value = "loading";
  const generation = authorityGeneration;
  const operation = trustDocumentApi.current().then((next) => {
    if (generation !== authorityGeneration) return false;
    documents.value = next;
    status.value = "ready";
    return true;
  }).catch(() => {
    if (generation !== authorityGeneration) return false;
    status.value = "error";
    return false;
  });
  inflight = operation;
  void operation.finally(() => {
    if (inflight === operation) inflight = null;
  });
  return operation;
}

export function useTrustDocuments() {
  if (getCurrentScope()) {
    activeConsumers += 1;
    onScopeDispose(() => {
      activeConsumers = Math.max(0, activeConsumers - 1);
    });
  }
  return { documents, status, refresh: refreshTrustDocuments };
}
