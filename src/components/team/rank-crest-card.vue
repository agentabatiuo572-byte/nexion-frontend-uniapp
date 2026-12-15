<template>
  <!-- 等级身份卡（设计稿 uvel-v1-redesign 展柜卡 specimen-card，逐像素还原）：顶栏、徽章舞台、底栏。
       底栏标题用「当前等级 Vn」，不放设计稿的徽章名（头衔不对外显示，见 lib/v-rank-copy）。 -->
  <view class="rank-crest-card" :class="{ 'is-v0': rank === 0, 'is-v8': rank === 8 }" :style="vars" role="group" :aria-label="`${caption} V${rank}`">
    <view class="rank-crest-card__top" aria-hidden="true">
      <text class="rank-crest-card__tier">TIER 0{{ rank }} · V{{ rank }}</text>
      <text>{{ rank === 0 ? "BASE · 0" : `ROMAN ${meta.roman}` }}</text>
    </view>
    <RankCrestStage class="rank-crest-card__stage" :rank="rank" :theme="theme" />
    <view class="rank-crest-card__foot" aria-hidden="true">
      <view class="rank-crest-card__row">
        <text class="rank-crest-card__title">{{ caption }} V{{ rank }}</text>
        <text v-if="note" class="rank-crest-card__note">{{ note }}</text>
      </view>
      <text class="rank-crest-card__spec">{{ meta.specLine }}</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import RankCrestStage from "@/components/team/rank-crest-stage.vue";
import { CREST_TIER_META } from "@/lib/rank-crest/crest-meta";
import type { RankTheme } from "@/lib/rank-tier-style";

const props = defineProps<{ rank: number; theme: RankTheme; caption: string; note?: string }>();
const meta = computed(() => CREST_TIER_META[props.rank]);
const vars = computed(() => ({ "--s-rgb": meta.value.accentRgb, "--s-col": meta.value.accent, "--s-col-l": meta.value.accentLight }));
</script>

<style scoped>
/* 字体栈、取值照抄设计稿 .specimen-card／.specimen-top／.spec-stage／.specimen-foot；浅色对应设计稿的瓷铂展柜（.wall-light）。
   浅色卡外阴影改用应用的玻璃阴影：设计稿的 0.35 黑影是为深色展墙配的。 */
.rank-crest-card { position: relative; border-radius: 28px; overflow: hidden; display: flex; flex-direction: column; box-sizing: border-box;
  background: radial-gradient(200px 150px at 50% 42%, rgba(var(--s-rgb), 0.15), transparent 74%), linear-gradient(180deg, #121614 0%, #0B0E0C 70%, #080A09 100%);
  border: 1px solid rgba(255, 255, 255, 0.085); box-shadow: 0 22px 48px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.14); }
.rank-crest-card.is-v0 { background: linear-gradient(180deg, #121514 0%, #0C0E0D 100%); border-color: rgba(255, 255, 255, 0.065); }
.rank-crest-card.is-v8 { border-color: rgba(255, 214, 102, 0.36);
  background: radial-gradient(220px 170px at 50% 42%, rgba(255, 214, 102, 0.2), rgba(184, 255, 44, 0.06) 52%, transparent 78%), linear-gradient(180deg, #171510 0%, #0E0D0A 68%, #080807 100%); }
:global([data-theme="light"] .rank-crest-card) { background: radial-gradient(200px 150px at 50% 42%, rgba(var(--s-rgb), 0.16), transparent 74%), linear-gradient(180deg, #FFFFFF 0%, #F1F4EF 72%, #E8ECE5 100%);
  border-color: rgba(16, 26, 20, 0.1); box-shadow: var(--v5-glass-shadow), inset 0 1px 0 #FFFFFF; }
:global([data-theme="light"] .rank-crest-card.is-v0) { background: linear-gradient(180deg, #F6F7F5 0%, #ECEEEB 100%); }
.rank-crest-card__top { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; padding: 13px 15px 0;
  font-family: ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Monaco, monospace; font-size: 9.5px; letter-spacing: 0.14em; color: rgba(242, 246, 243, 0.45); }
:global([data-theme="light"] .rank-crest-card__top) { color: rgba(16, 24, 19, 0.48); }
.rank-crest-card__tier { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; color: var(--s-col); }
:global([data-theme="light"] .rank-crest-card__tier) { color: var(--s-col-l); }
.rank-crest-card__stage { width: 100%; height: 214px; }
.rank-crest-card__foot { display: flex; flex-direction: column; gap: 4px; padding: 12px 15px 14px; border-top: 1px solid rgba(255, 255, 255, 0.065); background: rgba(0, 0, 0, 0.22); }
:global([data-theme="light"] .rank-crest-card__foot) { border-top-color: rgba(16, 24, 19, 0.08); background: rgba(255, 255, 255, 0.52); }
.rank-crest-card__row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.rank-crest-card__title { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", sans-serif; font-size: 14.5px; font-weight: 680; letter-spacing: -0.015em; color: #F5F8F5; }
:global([data-theme="light"] .rank-crest-card__title) { color: #0B120E; }
.rank-crest-card__note { font-family: ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Monaco, monospace; font-size: 9px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--s-col); opacity: 0.88; }
:global([data-theme="light"] .rank-crest-card__note) { color: var(--s-col-l); }
.rank-crest-card__spec { font-family: ui-monospace, "SF Mono", "SFMono-Regular", Menlo, Monaco, monospace; font-size: 9.2px; letter-spacing: 0.03em; color: rgba(235, 240, 236, 0.48); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
:global([data-theme="light"] .rank-crest-card__spec) { color: rgba(16, 24, 19, 0.56); }
</style>
