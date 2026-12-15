<template>
  <AppChassis active="earn">
    <view
      class="nx-device-detail"
      :class="{ 'nx-device-detail--with-bar': showBuySameBar }"
      style="color: var(--v5-ink)"
    >
      <SubPageHeader :back="backHref" :title="deviceTitle" />

      <!-- Ended gift-code trial (USER_STOPPED / EXPIRED) -->
      <view v-if="isEndedGiftTrial && ownedGiftTrial" class="nx-device-detail__wrap">
        <GiftTrialDetailEnded
          :product-name="endedProductName"
          :product-no="endedProductNo"
          :image-url="endedImageUrl"
          :reason="ownedGiftTrial.reason"
          :ended-at="ownedGiftTrial.endedAt"
        />
      </view>

      <!-- Active or stop-pending gift-code trial (fleet row and/or owner read) -->
      <view v-else-if="isActiveGiftTrial" class="nx-device-detail__wrap">
        <GiftTrialDetailCards
          :device="fleetGiftDevice"
          :owned-trial="activeOwnedGiftTrial"
          :now="now"
          :monotonic-now="monotonicNow"
        />
      </view>

      <!-- Ordinary (non-gift-trial) active device detail: existing layout preserved -->
      <view v-else-if="isOrdinaryDevice && device && !waitingForFleet && !fleetFailed" class="nx-device-detail__surface nx-glass-card mx-4">
        <DeviceSlot class="device-detail-art" :device="device" :online="false" />
        <DeviceCardPC
          show-manage
          detail-page
          :device="device"
          :expanded="expanded"
          @toggle="expanded = !expanded"
          @statistics="focusStatistics"
        />
      </view>

      <!-- First load: gift-code trial skeleton when cached fleet identifies a gift trial; otherwise ordinary skeleton -->
      <view v-else-if="waitingForFleet && isCachedGiftTrial" class="nx-device-detail__wrap nx-device-detail__loading">
        <GiftTrialDetailLoading />
      </view>
      <view v-else-if="waitingForFleet" class="nx-device-detail__loading nx-device-detail__loading--ordinary mx-4" role="status" aria-live="polite">
        <view class="nx-device-detail__loading-bar" />
        <view class="nx-device-detail__loading-bar" />
        <text class="nx-device-detail__loading-text">{{ t.earn.deviceLoading }}</text>
      </view>

      <!-- Read failed: single auto-retry line + text reload button (trial-device.html `read-failed`) -->
      <EmptyState
        v-else-if="fleetFailed"
        class="nx-device-detail__error mx-4"
        kind="recoverable-error"
        page
        :title="t.empty.errorTitle"
        :desc="t.giftTrial.autoRetrying"
        :cta-label="t.ui.reload"
        emphasis
        @cta="retryFleet"
      />

      <!-- Not found (404 / absent from current account): EmptyState + full-width neutral glass L back button -->
      <EmptyState
        v-else-if="showNotFound"
        class="nx-device-detail__empty"
        kind="recoverable-error"
        page
        :title="t.earn.deviceNotFound"
        :desc="t.giftTrial.notOnAccount"
      >
        <!-- back 按钮独立保留:走查脚本 r7-device-detail-runtime.mjs 按 .nx-device-detail__back 定位它 -->
        <NxButton
          class="nx-device-detail__back"
          variant="secondary"
          size="large"
          :label="backLabel"
          @click="goBack"
        />
      </EmptyState>
    </view>

    <CapacityExplainerSheet />

    <!-- Buy-same-model floating bottom primary button: shown in active and ended states strictly when sameProductPurchasable is true -->
    <template #pageFixed>
      <view v-if="showBuySameBar" class="nx-device-detail__buy-bar nx-glass-bar">
        <NxButton
          class="nx-device-detail__buy-btn"
          variant="primary"
          size="large"
          icon="arrow-right"
          :label="t.giftTrial.buySameModel"
          @click="onBuySameModel"
        />
      </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import type { OwnedGiftTrial } from "@/api/device-e3-api";
import { remoteApiEnabled } from "@/api/runtime";
import AppChassis from "@/components/app-chassis.vue";
import CapacityExplainerSheet from "@/components/earn/capacity-explainer-sheet.vue";
import DeviceCardPC from "@/components/earn/device-card-pc.vue";
import GiftTrialDetailCards from "@/components/earn/gift-trial-detail-cards.vue";
import GiftTrialDetailEnded from "@/components/earn/gift-trial-detail-ended.vue";
import GiftTrialDetailLoading from "@/components/earn/gift-trial-detail-loading.vue";
import EmptyState from "@/components/empty-state.vue";
import DeviceSlot from "@/components/home/device-slot.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { useT } from "@/i18n/use-t";
import { deviceName, deviceGpuLabel } from "@/lib/device-copy";
import { deviceDetailBackHref } from "@/lib/device-detail-navigation";
import { isActiveSlotDevice, isGiftTrialDevice } from "@/lib/device-slot-policy";
import { navBack, navTo, takeNavigationQuery } from "@/lib/route";
import { advanceMonotonicHighWater, readMonotonicNowMs } from "@/lib/server-deadline-clock";
import { useApp } from "@/store/app";
import { useSlotActionSheet } from "@/store/slot-action-sheet";

const app = useApp();
const t = useT();
const id = ref("");
const rawRouteId = ref("");
const backHref = ref("/pages/earn/earn");
const loaded = ref(false);
const visible = ref(false);
const expanded = ref(true);
const requestedSection = ref("");
const fleetReadStatus = ref<"idle" | "loading" | "ready" | "error">("idle");
const ownerReadStatus = ref<"idle" | "loading" | "ready" | "not-found" | "error">("idle");
let fleetReadSequence = 0;

// 1s visible clock for active gift-code trial remaining countdown & task progress.
const now = ref(Date.now());
const monotonicNow = ref(readMonotonicNowMs());
useVisibleInterval(() => {
  if (!isActiveGiftTrial.value) return;
  now.value = Date.now();
  monotonicNow.value = advanceMonotonicHighWater(monotonicNow.value, readMonotonicNowMs());
}, 1000);

useAutoRecovery({
  failed: () => remoteApiEnabled && !useSlotActionSheet().open && fleetReadStatus.value !== "loading"
    && (fleetReadStatus.value === "error"
      || app.remoteFleetStatus === "error"
      || (app.remoteAssignmentStatus === "error" && !app.remoteAssignmentDenied)),
  retry: retryFleet,
  retryNotBefore: () => app.remoteFleetStatus === "error" ? app.fleetRetryNotBefore() : app.assignmentRetryNotBefore(),
});

useAutoRecovery({
  failed: () => ownerReadStatus.value === "error" && !device.value && app.giftTrialStopState(id.value) === "idle",
  retry: readOwner,
  repeatMs: 30_000,
});

onLoad((options) => {
  const routeOptions = (options || {}) as Record<string, string>;
  const fallback = new URLSearchParams(takeNavigationQuery("/pages/earn/device-detail"));
  requestedSection.value = routeOptions.section || fallback.get("section") || "";
  const fallbackId = fallback.get("id") || "";
  const rawId = routeOptions.id || fallbackId;
  rawRouteId.value = rawId;
  try {
    id.value = decodeURIComponent(rawId);
  } catch {
    id.value = rawId;
  }
  let fallbackMatches = !routeOptions.id;
  if (!fallbackMatches && fallbackId) {
    try { fallbackMatches = decodeURIComponent(fallbackId) === id.value; }
    catch { fallbackMatches = fallbackId === rawId; }
  }
  backHref.value = deviceDetailBackHref(routeOptions.from || (fallbackMatches ? fallback.get("from") : null));
  loaded.value = true;
  preserveDeviceDetailQueryInH5();
});
onShow(() => {
  visible.value = true;
  app.setTaskReadPageVisible("device-detail", true);
  preserveDeviceDetailQueryInH5();
  void retryFleet();
});
function hideDetail() {
  visible.value = false;
  app.setTaskReadPageVisible("device-detail", false);
}
onHide(hideDetail);
onUnload(hideDetail);
watch(() => app.accountBindingEpoch, () => {
  ownerReadStatus.value = "idle";
  sameDeviceMeta.value = null;
  if (loaded.value && visible.value) void retryFleet();
});

function focusStatistics() {
  expanded.value = true;
  void nextTick(() => {
    if (typeof document !== "undefined") {
      const target = document.getElementById("device-statistics");
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
      return;
    }
    // App logic and its WebView have separate DOM access.
    // #ifdef APP-PLUS
    const pages = getCurrentPages();
    const page = pages[pages.length - 1] as unknown as { $getAppWebview?: () => { evalJS: (script: string) => void } };
    page?.$getAppWebview?.().evalJS("var target=document.getElementById('device-statistics');if(target){target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}");
    // #endif
  });
}

function preserveDeviceDetailQueryInH5() {
  // Uni H5 can drop navigateTo's visible query. Persist the selected device
  // and entry source in this history entry so a hard refresh can restore both.
  if (typeof window === "undefined") return;
  try {
    const hash = window.location.hash;
    if (!/^#\/pages\/earn\/device-detail(?:\?|$)/.test(hash)) return;
    const question = hash.indexOf("?");
    const query = new URLSearchParams(question < 0 ? "" : hash.slice(question + 1));
    const source = backHref.value === "/pages/index/index" ? "home" : "earn";
    let changed = false;
    if (rawRouteId.value && query.get("id") !== rawRouteId.value) {
      query.set("id", rawRouteId.value);
      changed = true;
    }
    if (query.get("from") !== source && (source === "home" || query.has("from"))) {
      query.set("from", source);
      changed = true;
    }
    if (requestedSection.value === "statistics" && query.get("section") !== "statistics") {
      query.set("section", "statistics");
      changed = true;
    }
    if (!changed) return;
    const path = question < 0 ? hash : hash.slice(0, question);
    window.history.replaceState(window.history.state, "", `${window.location.href.slice(0, -hash.length)}${path}?${query}`);
  } catch { /* Native runtimes have no browser history. */ }
}

const device = computed(
  () => app.visibleDevices.find((item) => item.id === id.value && item.kind !== "phone" && isActiveSlotDevice(item)) ?? null,
);
const hasDeviceId = computed(() => id.value.trim().length > 0);
const ownedGiftTrial = computed(() => (hasDeviceId.value ? app.giftTrialDetail(id.value) ?? null : null));
const isEndedGiftTrial = computed(() => ownedGiftTrial.value?.state === "ENDED");
const fleetGiftDevice = computed(() => (device.value && isGiftTrialDevice(device.value) ? device.value : null));
const activeOwnedGiftTrial = computed<OwnedGiftTrial | null>(() => {
  const detail = ownedGiftTrial.value;
  return detail && detail.state === "ACTIVE" ? detail : null;
});
const isActiveGiftTrial = computed(() => !isEndedGiftTrial.value && (fleetGiftDevice.value !== null || activeOwnedGiftTrial.value !== null));
const isOrdinaryDevice = computed(() => !isEndedGiftTrial.value && device.value !== null && !isGiftTrialDevice(device.value));
const isCachedGiftTrial = computed(() => {
  if (!hasDeviceId.value) return false;
  if (ownedGiftTrial.value !== null || app.giftTrialStopState(id.value) !== "idle") return true;
  const cached = app.devices.find((item) => item.id === id.value);
  return Boolean(cached && isGiftTrialDevice(cached));
});

// When an active gift-code trial transitions to ended (e.g. stop confirmed and "⋯" is gone),
// land focus on the ended card heading after the closing dialog's restore tick (03 §3.5).
watch(
  [isEndedGiftTrial, isActiveGiftTrial],
  async ([ended], [prevEnded, prevActive]) => {
    if (!ended || prevEnded || !prevActive || typeof document === "undefined") return;
    await nextTick();
    await nextTick();
    const title = document.querySelector<HTMLElement>(".gift-ended__title");
    if (!title) return;
    if (!title.hasAttribute("tabindex")) {
      title.setAttribute("tabindex", "-1");
      title.style.outline = "none";
      title.addEventListener("blur", () => {
        title.removeAttribute("tabindex");
        title.style.removeProperty("outline");
      }, { once: true });
    }
    title.focus({ preventScroll: true });
  },
);

// Retain only this exact device's own product identity for the brief window when a bare stop receipt
// arrives before the follow-up owner read populates productName/productNo (never borrow another device's fields,
// and never retain sameProductPurchasable across ended).
const sameDeviceMeta = ref<{ id: string; epoch: number; name?: string; productNo?: string; imageUrl?: string } | null>(null);
watch(
  [id, () => app.accountBindingEpoch, fleetGiftDevice, ownedGiftTrial],
  ([currentId, epoch, fleetRow, detail]) => {
    if (!currentId || (sameDeviceMeta.value && (sameDeviceMeta.value.id !== currentId || sameDeviceMeta.value.epoch !== epoch))) {
      sameDeviceMeta.value = null;
    }
    if (!currentId) return;
    if (fleetRow) {
      sameDeviceMeta.value = {
        id: currentId,
        epoch,
        name: deviceName(t.value, fleetRow),
        productNo: fleetRow.productNo ?? fleetRow.productCode,
        imageUrl: fleetRow.imageUrl,
      };
    } else if (detail && ("productName" in detail || "productNo" in detail)) {
      sameDeviceMeta.value = {
        id: currentId,
        epoch,
        name: detail.productName ?? sameDeviceMeta.value?.name,
        productNo: detail.productNo ?? sameDeviceMeta.value?.productNo,
        imageUrl: sameDeviceMeta.value?.imageUrl,
      };
    }
  },
  { immediate: true },
);

function isOwnerSnapshot(detail: NonNullable<typeof ownedGiftTrial.value>): detail is OwnedGiftTrial {
  return "source" in detail;
}

const endedOwnedTrial = computed<OwnedGiftTrial | null>(() => {
  const detail = ownedGiftTrial.value;
  return detail && detail.state === "ENDED" && isOwnerSnapshot(detail) ? detail : null;
});
const endedProductName = computed(() => endedOwnedTrial.value?.productName ?? sameDeviceMeta.value?.name ?? null);
const endedProductNo = computed(() => endedOwnedTrial.value?.productNo ?? sameDeviceMeta.value?.productNo ?? null);
const endedImageUrl = computed(() => sameDeviceMeta.value?.imageUrl ?? null);

// Use availability and SKU from the same snapshot. A bare stop receipt grants neither.
const buyProductNo = computed(() => {
  const trial = isEndedGiftTrial.value ? endedOwnedTrial.value : fleetGiftDevice.value ?? activeOwnedGiftTrial.value;
  return trial?.sameProductPurchasable === true ? trial.productNo : undefined;
});
const showBuySameBar = computed(() => !!buyProductNo.value);

const waitingForFleet = computed(() => remoteApiEnabled && hasDeviceId.value
  && loaded.value
  && !isActiveGiftTrial.value
  && !isEndedGiftTrial.value
  && (fleetReadStatus.value === "idle" || fleetReadStatus.value === "loading"
    || ownerReadStatus.value === "loading"
    || (fleetReadStatus.value === "ready" && (app.remoteFleetStatus === "idle" || app.remoteFleetStatus === "loading"))));
const fleetFailed = computed(() => remoteApiEnabled && hasDeviceId.value
  && loaded.value
  && !isActiveGiftTrial.value
  && !isEndedGiftTrial.value
  && (fleetReadStatus.value === "error" || ownerReadStatus.value === "error" || app.remoteFleetStatus === "error"));
const showNotFound = computed(() => loaded.value
  && !device.value
  && !isActiveGiftTrial.value
  && !isEndedGiftTrial.value
  && !waitingForFleet.value
  && !fleetFailed.value
  && (!remoteApiEnabled || !hasDeviceId.value
    || ownerReadStatus.value === "not-found"));

const deviceTitle = computed(() => {
  if (isEndedGiftTrial.value) return endedProductName.value || t.value.earn.deviceDetailTitle;
  if (fleetGiftDevice.value) return deviceName(t.value, fleetGiftDevice.value);
  if (activeOwnedGiftTrial.value) return activeOwnedGiftTrial.value.productName || t.value.earn.deviceDetailTitle;
  return device.value ? deviceName(t.value, device.value) : t.value.earn.deviceDetailTitle;
});
const deviceSubtitle = computed(() =>
  device.value ? deviceGpuLabel(t.value, device.value) : "",
);
const backLabel = computed(() => backHref.value === "/pages/index/index" ? t.value.profile.back : t.value.earn.backToEarn);

function goBack() {
  navBack(backHref.value);
}

function onBuySameModel() {
  const productNo = buyProductNo.value;
  if (productNo) void navTo(`/pages/store/detail?id=${encodeURIComponent(productNo)}`);
}

async function readOwner() {
  if (!visible.value || device.value || app.giftTrialStopState(id.value) !== "idle") return;
  const epoch = app.accountBindingEpoch;
  ownerReadStatus.value = "loading";
  try {
    const trial = await app.readGiftTrial(id.value);
    if (epoch === app.accountBindingEpoch) ownerReadStatus.value = trial ? "ready" : "not-found";
  } catch {
    if (epoch === app.accountBindingEpoch) ownerReadStatus.value = "error";
  }
}

// A successful stop only returns the terminal facts. Fetch the current product offer separately.
watch(ownedGiftTrial, (detail, previous) => {
  if (detail?.state === "ENDED" && !isOwnerSnapshot(detail)) void readOwner();
  // An expiry read can also clear an owner-only snapshot on HTTP 404.
  if (previous && !detail && !device.value && fleetReadStatus.value === "ready") ownerReadStatus.value = "not-found";
});
watch(device, (row, previous) => {
  if (previous && !row && !isEndedGiftTrial.value && fleetReadStatus.value === "ready"
    && app.remoteFleetStatus === "ready") void readOwner();
});

watch(
  () => visible.value && requestedSection.value === "statistics"
    && (isActiveGiftTrial.value || (isOrdinaryDevice.value && !waitingForFleet.value && !fleetFailed.value)),
  ready => {
    if (!ready) return;
    requestedSection.value = "";
    focusStatistics();
  },
  { flush: "post" },
);

async function retryFleet() {
  if (!remoteApiEnabled || !hasDeviceId.value || !loaded.value) return;
  // The request captures the active account epoch. The store ignores every
  // late response after an account switch, and this page performs no writes.
  const request = app.captureRemoteAccountRequest();
  const sequence = ++fleetReadSequence;
  fleetReadStatus.value = "loading";
  let refreshed = false;
  try { refreshed = await app.refreshRemoteFleet(request); } catch { /* show the read-only retry */ }
  const current = app.captureRemoteAccountRequest();
  if (sequence !== fleetReadSequence || request.accountKey !== current.accountKey || request.epoch !== current.epoch) return;
  fleetReadStatus.value = refreshed && app.remoteFleetStatus === "ready" ? "ready" : "error";
  if (fleetReadStatus.value === "ready" && !device.value) await readOwner();
}
</script>

<style scoped>
.nx-device-detail {
  padding-bottom: var(--v5-space-8);
}
.nx-device-detail--with-bar {
  padding-bottom: calc(48px + var(--nx-tray-bottom) + var(--v5-space-4));
}
.nx-device-detail__wrap {
  padding: var(--v5-space-1) var(--v5-space-4) 0;
}
.nx-device-detail__loading--ordinary {
  margin-top: var(--v5-space-3);
  padding: var(--v5-space-6);
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface);
}
.nx-device-detail__loading-bar {
  height: 14px;
  margin-bottom: 10px;
  border-radius: 7px;
  background: var(--v5-surface-2);
}
.nx-device-detail__loading-text {
  display: block;
  margin-top: var(--v5-space-4);
  font-size: var(--ui-type-list-subtitle);
  color: var(--v5-ink-3);
}
.nx-device-detail__back {
  width: 100%;
  margin-top: var(--v5-space-6);
}
.nx-device-detail__buy-bar {
  position: absolute;
  z-index: 36;
  display: flex;
}
.nx-device-detail__buy-btn {
  display: flex;
  flex: 1;
}
.device-detail-art {
  height: 210px;
}
.device-detail-art :deep(.nx-home-art) {
  width: 210px;
}
.nx-device-detail__surface :deep(.earn-device-art) {
  display: none;
}
@media (max-width: 374px) {
  .nx-device-detail__wrap {
    padding-inline: var(--v5-space-3);
  }
}
</style>
