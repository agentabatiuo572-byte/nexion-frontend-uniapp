<!--
  TradeinWindowBanner — FEAT-DEV02 升级置换横幅(/store 顶部)。
  按「用户最优可置换设备」动态派生:可抵额 = 阶梯引擎真值,目标 = 该设备
  最低升级价 SKU。无合格设备即隐藏,无 phase 窗口概念。
  Tapping routes to /me/devices (the trade-in entry).
-->
<template>
  <view class="mb-3">
    <view class="nx-glass-card block relative overflow-hidden active:opacity-90" :style="rootStyle" role="button" tabindex="0" :aria-label="w.cta" @click.stop="go" @keydown.enter.stop.prevent="go" @keydown.space.stop.prevent="go">

      <view class="relative flex items-center gap-1.5" :style="labelStyle">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="m16 12-4-4-4 4" /><path d="M12 16V8" /></svg>
        <text>{{ w.label }}</text>
      </view>

      <text class="block relative mt-2" style="font-size: 20px; font-weight: 600; color: var(--v5-ink); line-height: 1.2">{{ title }}</text>
      <text class="block relative mt-1.5" style="font-size: 12px; color: var(--v5-ink-3); line-height: 1.4">{{ body }}</text>

      <view v-if="outcome !== 'unavailable'" class="relative mt-3 flex items-center justify-end">
        <view class="inline-flex items-center gap-1.5" :style="ctaStyle">
          <text>{{ w.cta }}</text>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { formatAmount } from "@/lib/amount-display";
import { computed, ref, watch, type CSSProperties } from "vue";
import { useT } from "@/i18n/use-t";
import { deviceName } from "@/lib/device-copy";
import { fmt } from "@/i18n/format";
import { useApp } from "@/store/app";
import { PRODUCTS } from "@/mock/products";
import { computeTradeInCredit, getTradeinSourcePrice, TRADEIN_LADDER_RULES, DEFAULT_TRADEIN_CONFIG } from "@/mock/tradein-config";
import { getMonthsSince, isTradeInTargetAvailable } from "@/store/product-phase";
import { useProductPhase } from "@/composables/use-product-phase";
import { isProductAvailable } from "@/store/product-availability";
import { navTo } from "@/lib/route";
import { deviceE3Api, remoteApiEnabled } from "@/api/runtime";
import { isRobotOperationForbidden } from "@/api/errors";
import { usePageVisible } from "@/composables/use-loops-in-view";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { hasVisiblePullRefresh } from "@/lib/active-page-refresh";
import { isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { productCatalogState } from "@/store/product-catalog";

const t = useT();
const app = useApp();
const w = computed(() => t.value.store.tradeinUpgrade);
// 上架节奏门(FEAT-DEV02b):横幅报价目标同样只取已上架/抢先购窗口内的 SKU。
const phase = useProductPhase();
const monthsSinceJoin = computed(() => getMonthsSince(app.user.joinedAt));
type BannerQuote = { name: string; credit: number; target: string; net: number };
const remoteBest = ref<BannerQuote | null>(null);

const visible = usePageVisible();
const outcome = ref<"idle" | "ready" | "retryable" | "unavailable">("idle");
const retryAt = ref(0);
const targets = computed(() => {
  void productCatalogState.revision;
  return productCatalogState.status === "ready"
    ? PRODUCTS.filter(item => item.productType === "DEVICE" && isProductAvailable(item, phase.value))
    : [];
});
const scope = computed(() => remoteApiEnabled && visible.value && foregroundReadAllowed()
  && protectedReadReady(app.accountKey) && !app.deviceControlRestricted && !app.deviceControlPreflightDenied
  && targets.value.length ? JSON.stringify([app.accountKey, app.accountBindingEpoch, productCatalogState.revision, targets.value.map(p => p.id)]) : "");
let generation = 0;
let pending: Promise<void> | null = null;
function refreshRemoteBest(): Promise<void> {
  if (!scope.value || Date.now() < retryAt.value) return Promise.resolve();
  if (pending) return pending;
  const ticket = ++generation;
  const current = () => ticket === generation && !!scope.value;
  const read = scan(current).finally(() => { if (pending === read) pending = null; });
  pending = read;
  return read;
}

async function scan(current: () => boolean) {
  const accountKey = app.accountKey;
  const accountEpoch = app.accountBindingEpoch;
  try {
    const candidates: BannerQuote[] = [];
    for (const product of targets.value) {
      if (!current()) return;
      const eligibility = await deviceE3Api.eligibility(product.id);
      if (!current()) return;
      const source = eligibility.sources.find((item) => item.eligible);
      if (!eligibility.eligible || !source) continue;
      const quote = await deviceE3Api.quote(source.sourceDeviceId, product.id);
      if (!current()) return;
      candidates.push({
        name: source.sourceProductName ?? "—",
        credit: quote.discountUsdt,
        target: quote.targetProductName,
        net: quote.payableUsdt,
      });
    }
    if (current()) {
      outcome.value = "ready";
      remoteBest.value = candidates.reduce<BannerQuote | null>(
        (best, candidate) => !best || candidate.credit > best.credit ? candidate : best,
        null,
      );
    }
  } catch (error) {
    if (!current()) return;
    if (isRobotOperationForbidden(error)) {
      app.markDeviceControlPreflightDenied(accountKey, accountEpoch);
    }
    outcome.value = isTransientReadFailure(error) ? "retryable" : "unavailable";
    retryAt.value = readRateLimitDeadline(error);
    if (outcome.value !== "retryable") remoteBest.value = null;
  }
}

watch(() => [app.accountKey, app.accountBindingEpoch], () => {
  remoteBest.value = null;
  outcome.value = "idle";
  retryAt.value = 0;
}, { flush: "sync" });
watch(scope, key => {
  generation++;
  pending = null;
  if (key && outcome.value !== "retryable") void refreshRemoteBest();
}, { immediate: true });
useAutoRecovery({
  active: () => !!scope.value,
  failed: () => outcome.value === "retryable",
  pullManagedByPage: true,
  retry: refreshRemoteBest,
  retryNotBefore: () => retryAt.value,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
});
defineExpose({ refresh: refreshRemoteBest });

// 最优可置换设备:抵扣额最高者;目标取其最低升级价 SKU(最易达成的下一档)。
const mockBest = computed<BannerQuote | null>(() => {
  if (!DEFAULT_TRADEIN_CONFIG.enabled) return null;
  let out: { name: string; credit: number; target: string; net: number } | null = null;
  for (const d of app.visibleDevices) {
    const sourcePrice = getTradeinSourcePrice(d);
    if (sourcePrice <= 0) continue;
    const targets = PRODUCTS.filter(
      (p) =>
        p.productType === "DEVICE" && (!TRADEIN_LADDER_RULES.requireHigherPrice || p.price > sourcePrice) &&
        (isProductAvailable(p, phase.value)
          || (p.available === undefined
            && isTradeInTargetAvailable(p.unlocksAtPhase, phase.value, monthsSinceJoin.value))),
    );
    if (targets.length === 0) continue;
    const target = targets.reduce((a, b) => (a.price < b.price ? a : b));
    const credit = computeTradeInCredit(
      sourcePrice,
      Math.max(0, d.cumulativeEarningsUsdt ?? 0),
      target.price,
    );
    if (credit <= 0) continue;
    if (!out || credit > out.credit) {
      out = {
        name: deviceName(t.value, d),
        credit,
        target: target.name,
        net: Math.max(0, +(target.price - credit).toFixed(2)),
      };
    }
  }
  return out;
});
const best = computed(() => remoteApiEnabled ? remoteBest.value : mockBest.value);

const title = computed(() =>
  outcome.value === "unavailable" ? t.value.rewards.readDenied : best.value
    ? fmt(w.value.title, { name: best.value.name, credit: formatAmount(best.value.credit) })
    : w.value.emptyTitle,
);
const body = computed(() =>
  outcome.value === "unavailable" ? "" : best.value
    ? fmt(w.value.body, { target: best.value.target, net: formatAmount(best.value.net) })
    : w.value.emptyBody,
);

const rootStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  borderRadius: "var(--nx-glass-radius)",
  padding: "16px",
  background:
    "var(--nx-glass-fill)",
};

const labelStyle: CSSProperties = {
  fontSize: "12px",
  letterSpacing: "0.16em",
  textTransform: "uppercase",
  fontWeight: 500,
  color: "var(--v5-brand-2-ink)",
};

// Text action in the card's accent (user 2026-10-30: no button fill); keeps the 44px target.
const ctaStyle: CSSProperties = {
  minHeight: "44px",
  color: "var(--v5-brand-2-ink)",
  fontSize: "13px",
  fontWeight: 600,
};

function go() {
  if (outcome.value !== "unavailable") navTo("/me/devices");
}


</script>
