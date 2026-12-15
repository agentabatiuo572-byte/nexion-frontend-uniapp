<template>
  <!-- 等级徽章舞台（设计稿展柜卡 spec-stage）：画布在视图层 renderjs 里建，见 lib/rank-crest/crest-view。
       轨道和微尘只在可见、页面显示、前台、未减少动态、未省电、未降级时出帧（useRankFxGuard）。 -->
  <view :id="hostId" ref="elRef" class="rank-crest-stage" aria-hidden="true" :crest="config" :change:crest="crestStage.update" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRankFxGuard } from "@/composables/use-rank-fx-guard";
import type { CrestStageConfig } from "@/lib/rank-crest/crest-view";
import type { RankTheme } from "@/lib/rank-tier-style";

const props = withDefaults(defineProps<{ rank: number; theme: RankTheme; scale?: number; cyRatio?: number }>(), { scale: 0.86, cyRatio: 0.52 });
const hostId = `rank-crest-${nextStageId()}`;
const { elRef, looping } = useRankFxGuard(".rank-crest-stage");
const config = computed<CrestStageConfig>(() => ({ hostId, rank: props.rank, light: props.theme === "light", looping: looping.value, scale: props.scale, cyRatio: props.cyRatio }));
</script>

<script lang="ts">
let stageSeq = 0;
function nextStageId() { return ++stageSeq; }
</script>

<script module="crestStage" lang="renderjs">
import { crestStageView } from "@/lib/rank-crest/crest-view";
// @ts-expect-error vue-tsc 1.x treats uni's renderjs custom block as a second normal script.
export default crestStageView;
</script>

<style scoped>
.rank-crest-stage { position: relative; pointer-events: none; }
</style>
