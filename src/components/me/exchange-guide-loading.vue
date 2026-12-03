<!--
  Exchange · How it works — first-read placeholder (03 §3.4 初始加载: a loading indicator that keeps the loaded
  structure's size). Outer metrics follow ExchangeGuide's overview card, first section heading and numbered card
  (exchange-guide.vue .xg-ov / .xg-sec / .xg-card), so the guide lands where the bars were. Still bars, as on the
  commission ledger placeholder; no entrance animation. The loading line stays for screen readers; the caller owns
  the live region.
-->
<template>
  <view class="xgl">
    <text class="nx-sr-only">{{ t.howPublished.loading }}</text>
    <view class="xgl-ov" aria-hidden="true">
      <view class="xgl-ov__copy">
        <view class="xgl-bar xgl-bar--title" />
        <view class="xgl-bar xgl-bar--line" />
        <view class="xgl-bar xgl-bar--line xgl-bar--short" />
      </view>
      <view class="xgl-coins"><view class="xgl-coin xgl-coin--u" /><view class="xgl-coin xgl-coin--t" /></view>
      <view class="xgl-toc"><view v-for="n in 3" :key="n" class="xgl-chip" /></view>
    </view>
    <view class="xgl-sec" aria-hidden="true"><view class="xgl-bar xgl-bar--sec" /></view>
    <view class="xgl-card" aria-hidden="true">
      <view v-for="n in 3" :key="n" class="xgl-item">
        <view class="xgl-num" />
        <view class="xgl-item__copy">
          <view class="xgl-bar xgl-bar--item" />
          <view class="xgl-bar xgl-bar--body" />
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { useT } from "@/i18n/use-t";

const t = useT();
</script>

<style scoped>
.xgl-bar { height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }

/* Each bar sits on the line it stands for: title 28, two description lines of 20 with 4 between. */
.xgl-ov { display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 12px; align-items: center; margin: 15px 16px 0; padding: 20px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.xgl-ov__copy { min-width: 0; }
.xgl-bar--title { width: 70%; height: 14px; margin: 7px 0; }
.xgl-bar--line { margin: 9px 0 5px; }
.xgl-bar--short { width: 60%; }
.xgl-coins { position: relative; width: 96px; height: 80px; }
.xgl-coin { position: absolute; width: 52px; height: 52px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.xgl-coin--u { left: 2px; top: 4px; }
.xgl-coin--t { right: 2px; bottom: 2px; }
.xgl-toc { grid-column: 1 / -1; display: flex; gap: 8px; margin-top: 14px; }
.xgl-chip { width: 76px; height: 32px; border-radius: var(--v5-radius-full); background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.xgl-chip:nth-child(2) { width: 92px; }
.xgl-chip:nth-child(3) { width: 64px; }

/* Section heading line 24; numbered rows: 24px circle, title line 22, body line 20 with 4 between. */
.xgl-sec { margin: 32px 20px 12px; padding: 7px 0; }
.xgl-bar--sec { width: 120px; }
.xgl-card { margin: 0 16px; padding: 4px 16px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.xgl-item { display: flex; align-items: flex-start; gap: 12px; padding: 12px 0; }
.xgl-item + .xgl-item { border-top: 1px solid var(--v5-border); }
.xgl-num { flex: none; width: 24px; height: 24px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.xgl-item__copy { flex: 1; min-width: 0; }
.xgl-bar--item { width: 45%; margin: 6px 0; }
.xgl-bar--body { width: 85%; margin: 9px 0 5px; }
</style>
