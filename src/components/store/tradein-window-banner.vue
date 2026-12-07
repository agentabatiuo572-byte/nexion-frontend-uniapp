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

      <view v-if="!unavailable" class="relative mt-3 flex items-center justify-end">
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
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { productCatalogState } from "@/store/product-catalog";

const t = useT();
const app = useApp();
const w = computed(() => t.value.store.tradeinUpgrade);
// 上架节奏门(FEAT-DEV02b):横幅报价目标同样只取已上架/抢先购窗口内的 SKU。
const phase = useProductPhase();
const monthsSinceJoin = computed(() => getMonthsSince(app.user.joinedAt));
type BannerQuote = { name: string; credit: number; target: string; net: number };
const remoteBest = ref<BannerQuote | null>(null);

const unavailable = ref(false);
async function refreshRemoteBest(): Promise<void> {
  if (!remoteApiEnabled || app.deviceControlRestricted || app.deviceControlPreflightDenied || productCatalogState.status !== "ready") return;
  const accountKey = app.accountKey;
  const accountEpoch = app.accountBindingEpoch;
  remoteBest.value = null;
  try {
    const candidates: BannerQuote[] = [];
    for (const product of PRODUCTS.filter(item => item.productType === "DEVICE" && isProductAvailable(item, phase.value))) {
      if (app.deviceControlRestricted || app.deviceControlPreflightDenied) return;
      const eligibility = await deviceE3Api.eligibility(product.id);
      if (accountKey !== app.accountKey || accountEpoch !== app.accountBindingEpoch) return;
      const source = eligibility.sources.find((item) => item.eligible);
      if (!eligibility.eligible || !source) continue;
      const quote = await deviceE3Api.quote(source.sourceDeviceId, product.id);
      if (accountKey !== app.accountKey || accountEpoch !== app.accountBindingEpoch) return;
      candidates.push({
        name: source.sourceProductName ?? "—",
        credit: quote.discountUsdt,
        target: quote.targetProductName,
        net: quote.payableUsdt,
      });
    }
    if (accountKey === app.accountKey && accountEpoch === app.accountBindingEpoch) {
      unavailable.value = false;
      remoteBest.value = candidates.reduce<BannerQuote | null>(
        (best, candidate) => !best || candidate.credit > best.credit ? candidate : best,
        null,
      );
    }
  } catch (error) {
    if (isRobotOperationForbidden(error)) {
      app.markDeviceControlPreflightDenied(accountKey, accountEpoch);
    }
    if (accountKey === app.accountKey && accountEpoch === app.accountBindingEpoch) {
      remoteBest.value = null;
      unavailable.value = !isTransientReadFailure(error);
    }
  }
}

watch([() => app.accountKey, () => app.accountBindingEpoch, () => app.deviceControlRestricted, () => app.deviceControlPreflightDenied, () => productCatalogState.revision], () => {
  unavailable.value = app.deviceControlPreflightDenied;
  if (app.deviceControlRestricted || app.deviceControlPreflightDenied) {
    remoteBest.value = null;
    return;
  }
  void refreshRemoteBest();
}, { immediate: true });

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
  unavailable.value ? t.value.rewards.readDenied : best.value
    ? fmt(w.value.title, { name: best.value.name, credit: formatAmount(best.value.credit) })
    : w.value.emptyTitle,
);
const body = computed(() =>
  unavailable.value ? "" : best.value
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
  if (!unavailable.value) navTo("/me/devices");
}


</script>
