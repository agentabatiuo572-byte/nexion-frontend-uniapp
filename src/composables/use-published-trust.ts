import { computed, ref, watch } from "vue";
import { trustSectionApi } from "@/api/runtime";
import type { PublishedTrustSection, TrustLocale } from "@/api/trust-section-api";
import { usePageVisible } from "@/composables/use-loops-in-view";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { isReadRefusal } from "@/lib/remote-read-failure";
import { subscribeRuntimeRevision } from "@/api/order-api";

const sections = ref<PublishedTrustSection[]>([]);
const hasSnapshot = ref(false);
const status = ref<"idle" | "loading" | "ready" | "error" | "unavailable">("idle");
const refreshing = computed(() => hasSnapshot.value && status.value === "loading");
const refreshError = computed(() => hasSnapshot.value && status.value === "error");
let inflight: Promise<boolean> | null = null;
let authorityGeneration = 0;
const invalidated = ref(false);

subscribeRuntimeRevision((_scope, reason) => {
  authorityGeneration += 1;
  inflight = null;
  if (reason === "catalog") {
    invalidated.value = status.value !== "idle";
    return;
  }
  invalidated.value = false;
  sections.value = [];
  hasSnapshot.value = false;
  status.value = "idle";
});

export function refreshPublishedTrust(force = false): Promise<boolean> {
  if (!foregroundReadAllowed()) return Promise.resolve(false);
  if (!force && !invalidated.value && status.value === "ready") return Promise.resolve(true);
  if (inflight) return inflight;
  invalidated.value = false;
  if (status.value !== "error" || hasSnapshot.value) status.value = "loading";
  const generation = authorityGeneration;
  inflight = trustSectionApi.current().then((next) => {
    if (generation !== authorityGeneration) return false;
    sections.value = next;
    hasSnapshot.value = true;
    status.value = "ready";
    return true;
  }).catch(cause => {
    if (generation !== authorityGeneration) return false;
    // Keep the last validated snapshot on failure within this runtime
    // generation. Successful reads replace it, including absent sections.
    if (isReadRefusal(cause)) {
      sections.value = [];
      hasSnapshot.value = false;
      status.value = "unavailable";
    } else status.value = "error";
    return false;
  });
  const operation = inflight;
  void operation.finally(() => {
    if (inflight === operation) inflight = null;
  });
  return operation;
}

export function recordPublishedTrustViews(sectionKeys: string[], locale: TrustLocale): void {
  void Promise.allSettled(sectionKeys.map((sectionKey) => trustSectionApi.recordView(sectionKey, locale)));
}

export function usePublishedTrust() {
  const visible = usePageVisible();
  watch([() => visible.value && foregroundReadAllowed(), invalidated], ([shown, stale]) => {
    if (shown && (stale || status.value === "unavailable")) void refreshPublishedTrust(true);
  });
  return { sections, status, hasSnapshot, refreshing, refreshError, refresh: refreshPublishedTrust };
}
