<!--
  MarketBoardCard — canonical Java workload prices rendered with the same
  five-column visual hierarchy as the high-fidelity App. Missing market facts
  stay explicit instead of being replaced with local mock movement or volume.
-->
<template>
  <view class="home-market" data-home-section="compute-market" :aria-busy="!homeMarketRows.length && marketBoardState === 'loading' ? 'true' : undefined">
    <view class="flex items-center justify-between" style="margin: 8px 2px 10px">
      <text style="font-family: var(--font-v5); font-weight: var(--ui-type-card-title-weight); font-size: var(--ui-type-card-title); color: var(--v5-ink); letter-spacing: -0.012em">{{ t.home.marketBoardTitle }} <text class="home-market__title-note">{{ t.home.marketBoardPrices }}</text></text>
      <!-- Opens the next level (the market page): a text link, ink-3 with a chevron (03 §3.1, §3.9). -->
      <text
        class="market-board-open inline-flex items-center active:opacity-70 nx-after-chevron"
        style="min-height: 44px; padding-left: 12px; font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); color: var(--v5-ink-3)"
        role="link"
        tabindex="0"
        data-home-action="compute-market-open"
        @click="marketNavigation.openMarket"
        @keydown.enter.stop.prevent="marketNavigation.openMarketFromKeyboard"
      >{{ t.home.marketBoardOpen }}</text>
    </view>

    <view v-if="homeMarketRows.length" class="home-market-table home-market-table--data" :class="{ 'home-market-table--price-s': priceStep === 1, 'home-market-table--price-xs': priceStep === 2 }" lang="en">
      <view class="home-market-grid home-market-head grid">
        <text>{{ en.home.mbColTag }}</text>
        <text>{{ en.home.mbColModel }}</text>
        <text class="home-market-spark text-right">{{ en.home.mbCol1h }}</text>
        <text class="text-right">{{ en.home.mbColPrice }}</text>
        <text class="text-right">{{ en.home.mbCol24h }}</text>
      </view>

      <view
        v-for="row in homeMarketRows"
        :key="row.code"
        data-home-market-row="true"
        class="home-market-grid home-market-row grid items-center"
        role="link"
        tabindex="0"
        @click="goEarn"
        @keydown.enter.stop.prevent="goEarn"
      >
        <view class="home-market-row__tag"><NxTag tone="brand" :label="displayRow(row).tag" /></view>
        <text class="home-market-row__name">{{ displayRow(row).name }}</text>
        <view class="home-market-spark min-w-0 text-right">
          <HomeSparkline v-if="displayRow(row).sparkline" :data="displayRow(row).sparkline!" :color="deltaColor(row)" :height="18" :fill="false" />
          <text v-else class="home-market-row__meta">{{ marketBoardUnavailable }}</text>
        </view>
        <view class="home-market-row__value text-right">
          <text class="home-market-row__price">{{ displayRow(row).priceText }}</text>
          <text class="home-market-row__meta block">{{ displayRow(row).unitText }}</text>
        </view>
        <text class="home-market-row__delta" :style="{ color: deltaColor(row) }">{{ displayRow(row).deltaText }}</text>
      </view>
    </view>
    <!-- Empty market (a read that succeeded with no workloads): one short line (03 §3.4). -->
    <view v-else-if="marketBoardState === 'empty'" class="home-market-empty">
      <text>{{ t.empty.listTitle }}</text>
    </view>
    <!-- First read in progress or failed: the table keeps its size with still placeholders and no status text; a failed
         read recovers on its own (03 §3.4, §3.5.2; the home earnings card owns the retry). -->
    <view v-else class="home-market-table" aria-hidden="true" data-home-market-placeholder="true">
      <view class="home-market-grid home-market-head grid"><view class="home-market-bar" style="width: 24px" /></view>
      <view v-for="n in MARKET_PLACEHOLDER_ROWS" :key="n" class="home-market-grid home-market-row home-market-row--placeholder grid items-center">
        <view class="home-market-bar home-market-bar--tag" />
        <view class="home-market-bar" style="width: 72%" />
        <view class="home-market-spark" />
        <view class="home-market-bar" style="width: 48px; justify-self: end" />
        <view class="home-market-bar" style="width: 36px; justify-self: end" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { navTo } from "@/lib/route";
import { computed } from "vue";
import { useT } from "@/i18n/use-t";
import { en } from "@/i18n/messages/en";
import type { AppHomeWorkload } from "@/api/app-home-api";
import { useApp } from "@/store/app";
import HomeSparkline from "./home-sparkline.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import { presentHomeMarketWorkload } from "./home-market-board";
import { createMarketBoardNavigation } from "./market-board-navigation";

const t = useT();
const app = useApp();
const marketBoardUnavailable = "—";
const homeMarketRows = computed(() => app.homeTruth?.marketBoard.workloads ?? []);
// The six workload codes are the most the board can list, so the placeholder holds the full table's height.
const MARKET_PLACEHOLDER_ROWS = 6;
// Empty only when a read has succeeded with no workloads; that snapshot stays while a refresh runs or fails, so the
// board does not fall back to placeholders. Before any read succeeds, loading and a failed read keep the placeholder.
const marketBoardState = computed(() => app.homeTruth ? "empty" : app.homeTruthStatus === "error" ? "failed" : "loading");
const marketNavigation = createMarketBoardNavigation(navTo);
// A long price steps the whole price column down (inline figure, then aux figure) so the name keeps its width (01.2, 10.1);
// past that it ends in an ellipsis, and the row opens Earn, whose price tiles show it whole.
const priceStep = computed(() => {
  const longest = Math.max(0, ...homeMarketRows.value.map((row) => displayRow(row).priceText.length));
  return longest > 9 ? 2 : longest > 8 ? 1 : 0;
});

function displayRow(row: AppHomeWorkload) {
  return presentHomeMarketWorkload(row, en);
}
function deltaColor(row: AppHomeWorkload) {
  const tone = displayRow(row).deltaTone;
  return tone === "positive"
    ? "var(--v5-success-ink)"
    : tone === "negative" ? "var(--v5-danger)" : "var(--v5-ink-3)";
}
function goEarn() {
  void navTo("/pages/earn/earn");
}


</script>

<style scoped>
/* Columns: edge · NxTag (03 §3.8) · name · 1h line · price · 24h change · edge. The table is one grid and each row a
   subgrid, so the price and change columns take their longest value in any row and the name takes what is left, wrapping
   when it must (03 §3.6.1). A subgrid's own side padding would eat into its first and last tracks, so the 12px side inset
   is a 6px edge track plus the 6px column gap. Old WebViews without subgrid lay the loaded board out as a CSS table with
   the same columns instead: cell padding stands in for the gaps and edge tracks, the head and every row share the widths
   of the longest price and change, and the name cell (width 100%, max-width 0, the table form of minmax(0, 1fr)) takes
   what is left. Beside that cell a column only keeps its content width, so the 1h line gets its 40px from its content.
   The still placeholder keeps fixed columns there.
   The name keeps room for the longest built-in workload name (LLM Inference) on one line, so rows stay 56px; a price that
   does not fit gives way instead: the column steps down a size, then cuts the end with an ellipsis (the row opens Earn). */
.home-market { --home-market-name-min: calc(var(--ui-type-list-title) * 7); --home-market-columns: 6px 44px minmax(var(--home-market-name-min), 1fr) 40px minmax(0, max-content) max-content 6px; }
.home-market-table, .home-market-grid { column-gap: 6px; }
.home-market-table { display: grid; grid-template-columns: var(--home-market-columns); }
.home-market-grid { grid-column: 1 / -1; grid-template-columns: subgrid; }
.home-market-grid > :first-child { grid-column: 2; }
@supports not (grid-template-columns: subgrid) {
  .home-market { --home-market-columns: 6px 44px minmax(0, 1fr) 40px 68px 50px 6px; }
  .home-market-table { display: block; }
  .home-market-grid { grid-template-columns: var(--home-market-columns); }
  .home-market-table--data { display: table; width: 100%; border-spacing: 0; }
  .home-market-table--data > .home-market-grid { display: table-row; }
  .home-market-table--data > .home-market-grid > * { display: table-cell; vertical-align: middle; padding: var(--ui-space-row-y) 3px; }
  .home-market-table--data > .home-market-grid > :first-child { padding-left: 12px; }
  .home-market-table--data > .home-market-grid > :last-child { padding-right: 12px; }
  .home-market-table--data > .home-market-head > * { padding-top: 9px; padding-bottom: 9px; border-bottom: 1px solid var(--v5-border); }
  .home-market-table--data > .home-market-row + .home-market-row > * { border-top: 1px solid var(--v5-border); }
  .home-market-table--data .home-market-row__tag { line-height: 0; }
  .home-market-table--data .home-market-row__name { width: 100%; max-width: 0; min-width: calc(7em + 6px); }
  .home-market-table--data .home-market-row__price { max-width: calc(var(--ui-type-list-title) * 5); }
  .home-market-table--data .home-market-spark > * { display: inline-block; width: 40px; }
}
.home-market__title-note { font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); letter-spacing: 0; }
/* A solid content card (01 §1.1.2): surface, light theme adds the soft shadow. */
.home-market-table { overflow: hidden; border-radius: var(--v5-radius-m); background: var(--v5-surface); }
[data-theme="light"] .home-market-table { box-shadow: var(--v5-glass-shadow); }
.home-market-head { align-items: center; min-height: 34px; box-sizing: border-box; padding: 9px 0; background: var(--v5-surface-2); border-bottom: 1px solid var(--v5-border); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); }
.home-market-row { padding: var(--ui-space-row-y) 0; min-width: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: opacity .16s ease; }
.home-market-row + .home-market-row { border-top: 1px solid var(--v5-border); }
/* Rows give press feedback by opacity, never by scaling (03 §3.1, 07 §7.1.1). */
.home-market-row:active { opacity: .6; transition-duration: .08s; }
.home-market-row:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.home-market-row__tag { display: flex; justify-self: start; }
.home-market-row__name { min-width: 0; font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); color: var(--v5-ink); overflow-wrap: break-word; }
/* Market list price: list-title size and line height, JetBrains Mono 500 (10.1, 01 §1.2); unit in the aux figure role. */
.home-market-row__value { min-width: 0; }
.home-market-row__price { display: block; overflow: hidden; font: 500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-metric); color: var(--v5-ink); white-space: nowrap; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.home-market-table--price-s .home-market-row__price { font-size: var(--ui-type-inline-figure); }
.home-market-table--price-xs .home-market-row__price { font-size: var(--ui-type-meta); }
.home-market-row__meta { font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); white-space: nowrap; }
.home-market-row__delta { text-align: right; font: 500 var(--ui-type-inline-figure, var(--ui-type-list-subtitle))/var(--ui-type-inline-figure-lh, var(--ui-type-list-subtitle-lh)) var(--font-metric); white-space: nowrap; font-variant-numeric: tabular-nums; }
.home-market-empty { display: flex; align-items: center; min-height: 60px; box-sizing: border-box; padding: var(--v5-space-3) var(--ui-space-inset); border-radius: var(--v5-radius-m); background: var(--v5-surface); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3); }
[data-theme="light"] .home-market-empty { box-shadow: var(--v5-glass-shadow); }
/* Still placeholders (no shimmer): the same row height as a loaded row. */
.home-market-row--placeholder, .home-market-row--placeholder:active { min-height: 56px; box-sizing: border-box; cursor: default; opacity: 1; }
.home-market-bar { height: 10px; border-radius: var(--v5-radius-full); background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.home-market-bar--tag { width: 40px; height: 24px; }
@media (max-width: 360px) {
  .home-market { --home-market-columns: 6px 44px minmax(var(--home-market-name-min), 1fr) minmax(0, max-content) max-content 6px; }
  .home-market-spark { display: none; }
  @supports not (grid-template-columns: subgrid) {
    .home-market { --home-market-columns: 6px 44px minmax(0, 1fr) 68px 50px 6px; }
    .home-market-table--data .home-market-spark { display: none; }
  }
}
.market-board-open:focus,
.market-board-open:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 3px;
  border-radius: 6px;
}
</style>
