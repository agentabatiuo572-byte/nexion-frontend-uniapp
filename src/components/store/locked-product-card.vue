<!--
  LockedProductCard (inline variant) — "Coming soon" gen-2 phase-locked card
  (ported from store/page.tsx via locked-product-card.tsx inline branch).
  Anticipation surface: brand-2 aurora drift + 24px grid texture + Lock badge.
  Detailed specs, progress, queue proof and Notify CTA stay collapsed by default.
-->
<template>
  <view ref="cardRef" class="nx-glass-card locked-card relative overflow-hidden" :style="rootStyle">
    <!-- aurora drift bg (paused off screen or while the page is hidden) -->
    <view ref="auroraRef" aria-hidden class="locked-card__aurora" :class="{ 'is-paused': !auroraLoop.running.value }" />
    <!-- 24px grid overlay -->
    <view aria-hidden class="locked-card__grid" />

    <view class="relative" style="padding: 16px">
      <!-- Top row — Lock badge + identity + ETA chip -->
      <view class="flex items-start" style="gap: 12px">
        <view class="shrink-0 grid place-items-center relative" :style="lockBoxStyle">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
          <view aria-hidden class="locked-card__dot" :class="{ 'is-paused': !auroraLoop.running.value }" :style="lockDotStyle" />
        </view>
        <view class="flex-1 min-w-0 active:opacity-70" role="button" tabindex="0" :aria-expanded="detailsOpen" @click.stop="toggleDetails">
          <view class="flex items-center justify-between" style="gap: 8px">
            <text class="locked-card__eyebrow">{{ t.store.comingSoonHeading }}</text>
            <view class="flex items-center shrink-0" style="gap: 6px">
              <view class="grid place-items-center" :style="toggleStyle">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg>
              </view>
            </view>
          </view>
          <text class="block mt-1" :style="titleStyle">{{ (product.name) }}</text>
          <view v-if="detailsOpen">
            <text class="block mt-1 line-clamp-2" style="font-size: var(--ui-type-list-subtitle); color: var(--v5-ink-3); line-height: 1.35">{{ copy.tagline }}</text>
            <view class="mt-2 flex items-center font-mono-tabular truncate" style="gap: 6px; font-size: 12px; color: var(--v5-ink-3)">
              <text style="color: var(--v5-ink-2)">{{ gpuText }}</text>
              <template v-if="props.product.productType !== 'SHARE'">
                <text style="color: var(--v5-ink-4)">·</text>
                <text style="color: var(--v5-ink-2)">{{ vramText }}</text>
              </template>
            </view>
          </view>
        </view>
      </view>

      <!-- Card footer: the notify action is a text action (03 §3.1 P-67 .nx-card-action), kept on the solid card. A refusal keeps
           its label, turns it to the muted status form and puts the reason in one auxiliary line under it (03 §3.1 禁用). -->
      <view v-if="detailsOpen" class="nx-card-footer locked-card__footer">
        <view class="nx-card-action locked-card__notify" :class="{ 'nx-card-action--muted': !!notificationDenialLabel }" role="button" tabindex="0" :aria-pressed="serverSubscribed" :aria-disabled="notifyBusy || notificationStatus !== 'ready'" :aria-busy="notifyBusy || notificationStatus === 'loading'" :aria-label="t.store.lockedNotifyMe" :aria-describedby="notificationDenialLabel ? 'locked-notify-reason-' + product.id : undefined" @click.stop="handleNotify">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="serverSubscribed ? 'm5 12 4 4L19 6' : 'M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9'" /><path v-if="!serverSubscribed" d="M13.7 21a2 2 0 0 1-3.4 0" /></svg>
          <text>{{ notifyBusy ? t.store.coLoading : t.store.lockedNotifyMe }}</text>
        </view>
        <text v-if="notificationDenialLabel" :id="'locked-notify-reason-' + product.id" class="locked-card__reason">{{ notificationDenialLabel }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch, type CSSProperties } from "vue";
import type { Product } from "@/mock/products";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { fmt } from "@/i18n/format";
import { toast } from "@/store/ui";
import { apiClient, productNotificationApi, remoteApiEnabled } from "@/api/runtime";
import { useApp } from "@/store/app";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { subscribeRuntimeRevision } from "@/api/order-api";
import { useLoopsInView } from "@/composables/use-loops-in-view";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useScrollGrowProgress, PROGRESS_GROW_TRANSITION } from "@/composables/use-scroll-grow-progress";
import { productCopy, specText } from "@/lib/product-copy";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";

const props = defineProps<{ product: Product }>();
const app = useApp();
const t = useT();
const locale = useLocaleStore();
const copy = computed(() => productCopy(t.value, props.product, remoteApiEnabled, locale.code));
const gpuText = computed(() => specText(t.value, props.product.gpu, "—"));
const vramText = computed(() => specText(t.value, props.product.vram, "—", "vram"));

const PHASE_TO_PROGRESS: Record<string, { current: number; total: number; pct: number }> = {
  P3: { current: 1, total: 3, pct: 33 },
  P5: { current: 1, total: 5, pct: 20 },
};
const PHASE_TO_QUEUE: Record<string, number> = { P3: 1842, P5: 614 };

const detailsOpen = ref(false);
const notifyBusy = ref(false);
const serverSubscribed = ref(false);
const notificationStatus = ref<"idle" | "loading" | "ready" | "error">("idle");
const notificationDenied = ref<GeoPolicyErrorKind | "unknown" | null>(null);
const notificationRetryable = ref(false);
const notificationRetryNotBefore = () => apiClient.readCooldownUntil?.(`/api/store/notifications/${encodeURIComponent(props.product.id)}`) ?? 0;
const notificationDenialLabel = computed(() => {
  if (notificationDenied.value === "unknown") return t.value.rewards.readDenied;
  if (notificationDenied.value === "unavailable") return t.value.bankBinding.regionUnavailable;
  return notificationDenied.value ? t.value.geoPolicy[notificationDenied.value] : "";
});
let notificationEpoch = 0;
let notificationMounted = true;
let lastToggleAt = 0;
const progress = computed(() =>
  props.product.available === undefined && props.product.unlocksAtPhase
    ? PHASE_TO_PROGRESS[props.product.unlocksAtPhase] ?? null
    : null,
);
const queue = computed(() =>
  props.product.available === undefined && props.product.unlocksAtPhase
    ? PHASE_TO_QUEUE[props.product.unlocksAtPhase] ?? null
    : null,
);
const queueText = computed(() => (queue.value ?? 0).toLocaleString());

const { elRef: cardRef, inView: cardInView } = useScrollGrowProgress({ threshold: 0.01, fallbackInView: false, nativeSelector: ".nx-glass-card" });
const auroraLoop = useLoopsInView(".locked-card__aurora");
const auroraRef = auroraLoop.elRef;

function requestIsCurrent(scope: ReturnType<typeof captureAccountScope>, epoch: number, accountKey: string, productNo: string): boolean {
  return notificationMounted
    && epoch === notificationEpoch
    && isCurrentAccountScope(scope)
    && String(app.accountKey) === accountKey
    && props.product.id === productNo;
}

async function reloadNotificationState(recoverDenied = false): Promise<boolean> {
  if (!protectedReadReady(app.accountKey) || !foregroundReadAllowed() || (notificationDenied.value && !recoverDenied)
    || Date.now() < notificationRetryNotBefore() || notifyBusy.value || notificationStatus.value === "loading") return false;
  const epoch = ++notificationEpoch;
  const scope = captureAccountScope();
  const accountKey = scope.accountKey;
  const productNo = props.product.id;
  notificationStatus.value = "loading";
  try {
    const result = await productNotificationApi.status(productNo);
    if (!requestIsCurrent(scope, epoch, accountKey, productNo)) return false;
    if (result.serverCanonical && result.productNo === productNo) {
      serverSubscribed.value = result.subscribed;
      notificationStatus.value = "ready";
      notificationDenied.value = null;
      notificationRetryable.value = false;
      return true;
    } else {
      notificationStatus.value = "error";
    }
  } catch (cause) {
    if (requestIsCurrent(scope, epoch, accountKey, productNo)) {
      if (isReadAuthorizationDenial(cause)) notificationDenied.value = geoPolicyErrorKind(cause) ?? "unknown";
      notificationRetryable.value = !notificationDenied.value && isTransientReadFailure(cause);
      if (!notificationRetryable.value) serverSubscribed.value = false;
      notificationStatus.value = "error";
    }
  }
  return false;
}

useAutoRecovery({
  active: () => cardInView.value || detailsOpen.value,
  failed: () => notificationRetryable.value && notificationStatus.value !== "loading",
  retry: reloadNotificationState,
  retryNotBefore: notificationRetryNotBefore,
  repeatMs: 30_000,
  quiet: false,
});
let releaseNotificationRead = () => {};
onShow(() => {
  releaseNotificationRead();
  releaseNotificationRead = registerPageRecovery({
    failed: () => !!notificationDenied.value && (cardInView.value || detailsOpen.value),
    pending: () => false,
    quiet: () => false,
    retry: () => reloadNotificationState(true),
  });
  if (notificationDenied.value && (cardInView.value || detailsOpen.value)) void reloadNotificationState(true);
});
onHide(() => releaseNotificationRead());
watch(foregroundReadAllowed, allowed => {
  if (allowed && (cardInView.value || detailsOpen.value) && !notificationRetryable.value) void reloadNotificationState(true);
});

async function handleNotify() {
  if (notifyBusy.value || notificationStatus.value === "loading") return;
  if (notificationStatus.value !== "ready") {
    toast.error(t.value.store.lockedNotifyFailed);
    return;
  }
  const scope = captureAccountScope();
  const accountKey = scope.accountKey;
  const productNo = props.product.id;
  // A mutation also advances the local request epoch so an older GET (or a
  // previous mutation) cannot overwrite its confirmed state for this account.
  const epoch = ++notificationEpoch;
  const nextSubscribed = !serverSubscribed.value;
  notifyBusy.value = true;
  try {
    const result = nextSubscribed
      ? await productNotificationApi.subscribe(productNo)
      : await productNotificationApi.unsubscribe(productNo);
    if (!requestIsCurrent(scope, epoch, accountKey, productNo)) return;
    if (result.serverCanonical && result.productNo === productNo && result.subscribed === nextSubscribed) {
      serverSubscribed.value = nextSubscribed;
      if (nextSubscribed) toast.success(fmt(t.value.store.notifyToast, { name: (props.product.name) }));
    } else {
      toast.error(t.value.store.lockedNotifyFailed);
    }
  } catch {
    if (!requestIsCurrent(scope, epoch, accountKey, productNo)) return;
    // A failed request is not a subscription. Keep the CTA available for a
    // retry and avoid claiming success from stale UI state.
    toast.error(t.value.store.lockedNotifyFailed);
  } finally {
    if (requestIsCurrent(scope, epoch, accountKey, productNo)) notifyBusy.value = false;
  }
}

function resetNotificationState() {
  // Account rebinds must clear the prior account's status immediately; the
  // next GET is fenced by the new account scope/epoch before it may restore it.
  notificationEpoch += 1;
  serverSubscribed.value = false;
  notificationDenied.value = null;
  notificationRetryable.value = false;
  notifyBusy.value = false;
  notificationStatus.value = "idle";
}
watch([() => app.accountKey, () => app.accountBindingEpoch], resetNotificationState, { flush: "sync" });
watch(() => props.product.id, resetNotificationState, { flush: "sync" });
watch([cardInView, notificationStatus], ([visible, status]) => {
  if (visible && status === "idle") void reloadNotificationState();
}, { immediate: true });
const stopRuntime = subscribeRuntimeRevision((_scope, reason) => {
  if (reason === "authority") resetNotificationState();
});
onUnmounted(() => {
  releaseNotificationRead();
  stopRuntime();
  notificationMounted = false;
  notificationEpoch += 1;
});
function toggleDetails() {
  const now = Date.now();
  if (now - lastToggleAt < 120) return;
  lastToggleAt = now;
  detailsOpen.value = !detailsOpen.value;
  if (detailsOpen.value && !notificationRetryable.value) void reloadNotificationState();
}

// A solid content card (01 §1.1.2): surface fill, the default surface radius; light adds the light shadow (scoped CSS).
const rootStyle: CSSProperties = {
  background: "var(--v5-surface)",
  borderRadius: "var(--ui-radius-surface)",
};

const lockBoxStyle: CSSProperties = {
  width: "44px",
  height: "44px",
  borderRadius: "12px",
  background:
    "linear-gradient(135deg, color-mix(in srgb, var(--v5-brand-2) 10%, transparent), color-mix(in srgb, var(--v5-tech-cyan) 8%, transparent))",
};

const lockDotStyle: CSSProperties = {
  position: "absolute",
  bottom: "-2px",
  right: "-2px",
  width: "8px",
  height: "8px",
  borderRadius: "50%",
  background: "var(--v5-tech-cyan)",
  border: "2px solid var(--v5-surface)",
};

const stageChipStyle: CSSProperties = {
  padding: "2px 7px",
  borderRadius: "4px",
  background: "var(--v5-brand-2-soft)",
  color: "var(--v5-brand-2-ink)",
  fontSize: "12px",
  fontWeight: 600,
};
const toggleBaseStyle: CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "999px",
  color: "var(--v5-brand-2-ink)",
  transition: "transform 160ms ease",
};
const toggleStyle = computed<CSSProperties>(() => ({
  ...toggleBaseStyle,
  transform: detailsOpen.value ? "rotate(180deg)" : "rotate(0deg)",
}));

// The product name is the card's display title (10 §10.1 展示标题, 26/34 at 390), read from the role variables.
const titleStyle: CSSProperties = {
  font: "var(--ui-type-display-title-weight) var(--ui-type-display-title)/var(--ui-type-display-title-lh) var(--font-v5)",
  color: "var(--v5-ink)",
  letterSpacing: "-0.02em",
};

const barFillStyle = computed<CSSProperties>(() => ({
  height: "100%",
  width: `${cardInView.value ? (progress.value?.pct ?? 0) : 0}%`,
  background: "linear-gradient(90deg, var(--v5-brand-2) 0%, var(--v5-tech-cyan) 100%)",
  transition: cardInView.value ? PROGRESS_GROW_TRANSITION : "none",
  willChange: "width",
}));


</script>
<style scoped>
/* The coming-soon card is a neutral solid content card (01 §1.1.2): no board marks it as a focal block, so it carries no
   corner light and no grid; the decorative layers stay in the markup but do not render. In-card icon controls have no fill. */
[data-theme="light"] .locked-card { box-shadow: var(--v5-glass-shadow); }
.locked-card__aurora, .locked-card__grid { display: none; }
/* The lock dot is a static mark: only live state loops (07 §7.1, design-rules Motion). */
.locked-card__dot::after { content: ""; position: absolute; inset: -2px; border-radius: 50%; background: var(--v5-tech-cyan); border: 2px solid var(--v5-surface); }
/* Eyebrow: label role 12/16 at 500 in the coral ink, interface font (10 §10.1; Mono is for codes and live numbers, 01 §1.2). */
.locked-card__eyebrow { color: var(--v5-brand-2-ink); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); }
.locked-card__footer { margin-top: 12px; }
.locked-card__reason { flex: 1 1 100%; margin-top: -8px; text-align: right; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
</style>
