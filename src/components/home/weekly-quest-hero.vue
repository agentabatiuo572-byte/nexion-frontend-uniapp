<!-- Weekly Tier 1 is rendered and claimed only from the authenticated server projection. -->
<template>
  <view v-if="visible" class="weekly-hero">
    <view class="nx-glass-card relative overflow-hidden" :style="cardStyle">
      <!-- top edge accent line — warning amber sweep -->

      <!-- soft top-right radial wash -->


      <view class="relative">
        <!-- mono 11/500 label — warning accent -->
        <view class="inline-flex items-center weekly-label" :style="labelStyle">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></svg>
          <text>{{ w.heroLabel }}</text>
          <NxTag v-if="quest" :label="categoryText" />

        </view>

        <!-- Card title h-md 18 / 600 ink -->
        <text class="block weekly-title" :style="titleStyle">{{ titleText }}</text>
        <!-- Body 12.5 ink-3 -->
        <text class="block" :style="bodyStyle">{{ bodyText }}</text>

        <view class="mt-3 flex items-center weekly-actions">
          <view class="flex items-baseline weekly-reward" style="gap: var(--v5-space-1)">
            <!-- Amount and UVT in one inline run joined by a no-break space (03 §3.6.1), so they never split; the multiplier tag may wrap. -->
            <text><text class="tabular-nums" :style="rewardStyle">+{{ rewardDisplay }}</text><text :style="nexUnitStyle">{{ '\u00A0' }}UVT</text></text>
            <NxTag v-if="mult > 1" class="weekly-promo" tone="brand" :label="promoChipText" />
          </view>
        </view>
        <view class="weekly-period"><text>{{ t.missions.weekHeading }}</text><text><template v-for="(part, i) in periodText.split(/(\d+)/)" :key="i"><text :class="{'weekly-period-number': /^\d+$/.test(part)}">{{ part }}</text></template></text></view>
        <!-- In-card actions are text actions in the card footer (03 §3.1 P-67); a paused target keeps 去完成 disabled with the
             reason beside it at full contrast (03 §3.1 禁用原因就近). A claim whose outcome is still unknown keeps its status
             line in the same note slot; a definite failure is a toast from onClaim (03 §3.5.1, §3.5.2). -->
        <view class="nx-card-footer weekly-footer">
          <text v-if="!completed && questTargetClosed" class="nx-card-footer__note">{{ w.targetClosed }}</text>
          <text v-else-if="claimOutcomeUnknown" class="nx-card-footer__note" role="status" :style="{ flexBasis: footerNoteBasis(w.claimOutcomeUnknown) }">{{ w.claimOutcomeUnknown }}</text>
          <view
            v-if="!completed"
            class="nx-card-action weekly-action"
            role="button"
            :tabindex="ctaDisabled ? -1 : 0"
            :aria-disabled="ctaDisabled"
            :aria-busy="ctaBusy"
            :aria-label="ctaText"
            :style="{ opacity: wq.loading && !questTargetClosed && !periodExpired ? 1 : undefined }"
            @click="onCta"
            @keydown.enter.prevent="!$event.repeat && onCta()"
            @keydown.space.prevent="!$event.repeat && onCta()"
          >
            <text>{{ ctaText }}</text>
            <view v-if="ctaBusy" class="weekly-action__spinner" aria-hidden="true" />
            <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6" /></svg>
          </view>
          <view
            v-else
            class="nx-card-action weekly-action"
            :class="{ 'weekly-action--busy': claimBusy }"
            role="button"
            :tabindex="wq.claimReadPending ? -1 : 0"
            :aria-disabled="wq.claimReadPending"
            :aria-busy="claimBusy"
            :aria-label="claimText"
            @click="onClaim"
            @keydown.enter.prevent="!$event.repeat && onClaim()"
            @keydown.space.prevent="!$event.repeat && onClaim()"
          >
            <text>{{ claimText }}</text>
            <view v-if="claimBusy" class="weekly-action__spinner weekly-action__spinner--over" aria-hidden="true" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { isLiteQuest } from "@/lib/lite-scope";
import { footerNoteBasis } from "@/lib/footer-note-basis";
import { formatAmount } from "@/lib/amount-display";
import { computed, inject, onMounted, watch, type CSSProperties } from "vue";
import type { CanonicalQuest } from "@/api/quest-api";
import { WEEKLY_QUEST_PAGE_READ_SETTLED } from "@/lib/weekly-quest-page-read";
import { useWeeklyQuest } from "@/store/weekly-quest";
import { useConfig } from "@/store/config";
import { useGenesisSaleGate } from "@/composables/use-genesis-sale-gate";
import { unclaimableGenesisQuests, genesisQuestContractViolation } from "@/lib/quest-genesis-tripwire";
import { genesisBlockIsKnownUnavailable } from "@/store/genesis-config";
import { isWeeklyQuestTargetClosed, unclaimableBusinessQuests, questBusinessContractViolation } from "@/lib/quest-business-availability";
import { questActionRouteUnavailable, useQuestTargetAvailability } from "@/composables/use-quest-target-availability";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { fmt } from "@/i18n/format";
import { isStakingVisibilityRoute, navTo } from "@/lib/route";
import { useNow } from "@/composables/use-now";
import { isCurrentQuest } from "@/lib/actionable-quest";
import { toast } from "@/store/ui";
import { weeklyQuestDisplayName } from "@/lib/quest-presentation";
import NxTag from "@/components/ui/nx-tag.vue";

const t = useT();
const stakingDisplay = useConfig();
const locale = useLocaleStore();
const w = computed(() => t.value.weeklyQuest);
const wq = useWeeklyQuest();
const pageReadSettled = inject(WEEKLY_QUEST_PAGE_READ_SETTLED, null);
const nowTick = useNow();

// 🔴 观测闸,**不是过滤器**——为什么客户端不过滤,见 lib/quest-genesis-tripwire.ts 顶部。
//   判定走唯一消费入口 useGenesisSaleGate,本文件不自判(GEN10 ④「单一派生」)。
//   代价交底:接这个 composable = 本页多持一个共享秒级时钟 + 15s 配置轮询(它自带,
//   引用计数全局共享)。绕开它自己读 config 才是真问题,GEN10 ④b 会红,也该红。
//   挂在 hero 而不是 list:hero 看得到整份 snapshot,一处接线覆盖 Tier1 + Tier2。
const { block: genesisBlock } = useGenesisSaleGate();
watch(
  [() => wq.snapshot, genesisBlock],
  ([snap, block]) => {
    const offenders = unclaimableGenesisQuests(snap?.quests ?? [], block);
    if (offenders.length > 0) console.error(genesisQuestContractViolation(offenders, block));
  },
  { immediate: true },
);

// 质押 / 兑换不可用时派了对应任务 —— 同一套纪律:只报警,不过滤(#127 / #155)。
// 独立于上面那条 watch:那条的接线由 selfcheck-quest-genesis-tripwire 的数据流判据看着,
// 把新判据塞进同一个回调会把它的变异锚点挪走(判据失锚 = 门空转),两件事本就互不相干。
const targetAvailability = useQuestTargetAvailability();
watch(
  [() => wq.snapshot, genesisBlock, targetAvailability],
  ([snap, block, availability]) => {
    const resolved = { ...availability, genesisBlocked: genesisBlockIsKnownUnavailable(block) };
    const offenders = unclaimableBusinessQuests(snap?.quests ?? [], resolved);
    if (offenders.length > 0) console.error(questBusinessContractViolation(offenders, resolved));
  },
  { immediate: true },
);

onMounted(() => {
  if (!pageReadSettled) void wq.refresh();
});

const quest = computed<CanonicalQuest | null>(() => wq.tier1Quests.find((q) =>
  isLiteQuest(q) && (stakingDisplay.isEnabled("stakingVisible") || !isStakingVisibilityRoute(q.actionRoute))
  && isCurrentQuest(q, nowTick.value * 1000)) ?? null);
const mult = computed(() => wq.multiplier);
const rewardDisplay = computed(() => formatAmount(quest.value ? wq.pendingRewardOf(quest.value) : 0));
const completed = computed(() => !!quest.value && ["COMPLETED", "CLAIMABLE"].includes(quest.value.status));
const visible = computed(() => !!quest.value && quest.value.status !== "CLAIMED");
const periodExpired = computed(() => Date.parse(quest.value?.eligibleUntil ?? "") <= nowTick.value * 1000);

const titleText = computed(() => quest.value ? weeklyQuestDisplayName(quest.value, locale.code, t.value) : "");
const categoryText = computed(() => quest.value ? ({
  wallet: t.value.home.dayOneCatWallet,
  explore: t.value.home.dayOneCatExplore,
  recommend: t.value.home.dayOneCatRecommend,
  identity: t.value.home.dayOneCatIdentity,
  social: t.value.home.dayOneCatSocial,
})[quest.value.category] : "");
const bodyText = computed(() => quest.value?.status === "PENDING" ? w.value.progressVerified : w.value.rewardReady);
const ctaText = computed(() => w.value.goComplete);
const ctaBusy = computed(() => wq.loading && !wq.snapshot);
const ctaDisabled = computed(() => questTargetClosed.value || periodExpired.value || wq.loading);
const claimBusy = computed(() => !!quest.value && wq.claiming === quest.value.questCode);
const promoChipText = computed(() => fmt(w.value.promoChip, { mult: mult.value.toFixed(1) }));
const claimText = computed(() => fmt(w.value.claim, { n: rewardDisplay.value }));
// The claim whose outcome the page is still reading back (BUG-831): its status line stays until the server answers, and
// every claim waits at 50% meanwhile (03 §3.5.2 提交结果未知, 03 §3.1 临时互斥).
const claimOutcomeUnknown = computed(() => !!quest.value && wq.claimReadPending && wq.claimErrorQuestCode === quest.value.questCode);
const periodText = computed(() => {
  const remainingMs = Date.parse(quest.value?.eligibleUntil ?? "") - nowTick.value * 1000;
  if (!Number.isFinite(remainingMs)) return '';
  if (remainingMs <= 0) return w.value.periodEnded;
  if (remainingMs > 86_400_000) return fmt(w.value.periodDays, { n: Math.ceil(remainingMs / 86_400_000) });
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return fmt(w.value.periodEndsIn, { time: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}` });
});

/**
 * 这条 Tier-1 任务指向的业务现在整体不可用吗(BUG 127 / 155)。
 *
 * 🔴 与上面的报警器**同一份读数**(useQuestTargetAvailability + 创世闸):
 *   任务卡继续给「去完成」,就是把用户送进一个他立刻撞上的墙 —— 实测形态是
 *   四个质押方案全部「暂停售卖」、兑换页明说「已暂停兑换」,卡片还在倒计时给按钮。
 *   `genesisBlockIsKnownUnavailable` 排除 `configUnavailable`(那是「还不知道」,
 *   不是「已经关了」),所以冷启动窗口不会把 CTA 误停一层。
 */
const questTargetClosed = computed(() => {
  const q = quest.value;
  if (!q) return false;
  return questActionRouteUnavailable(q.actionRoute) || isWeeklyQuestTargetClosed(q, {
    // 「还不知道」不等于「已经关了」:configUnavailable 属前者,不能停 CTA。
    genesisBlocked: genesisBlockIsKnownUnavailable(genesisBlock.value),
    stakingClosed: targetAvailability.value.stakingClosed,
    exchangeClosed: targetAvailability.value.exchangeClosed,
  }, false);
});

function onCta() {
  const q = quest.value;
  if (!q || wq.loading || periodExpired.value || questTargetClosed.value) return;
  navTo(q.actionRoute);
}

async function onClaim() {
  const q = quest.value;
  if (!completed.value || !q || periodExpired.value) return;
  const claimed = await wq.claim(q);
  if (!claimed && wq.claimNotice) toast.info(t.value.questClaim[wq.claimNotice]);
  // A definite failure has nothing to decide: one toast per attempt (03 §3.5.1). An unknown outcome stays as the
  // footer status line until the server confirms it (03 §3.5.2).
  else if (!claimed && wq.error && wq.claimErrorQuestCode === q.questCode
    && wq.error !== "WEEKLY_QUEST_CLAIM_OUTCOME_UNKNOWN") toast.error(w.value.claimFailed);
}

// ── styles ──
const cardStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  position: "relative",
  padding: "18px",
  borderRadius: "var(--nx-glass-radius)",
  background: "var(--nx-glass-fill)",
};
const accentLineStyle: CSSProperties = {
  position: "absolute",
  left: "0",
  right: "0",
  top: "0",
  height: "2px",
  background: "linear-gradient(90deg, transparent, var(--v5-brand), transparent)",
  opacity: 0.7,
  pointerEvents: "none",
};
// Size, weight and spacing come from the scoped .weekly-label rules.
const labelStyle: CSSProperties = { color: "var(--v5-brand)" };
const periodStyle: CSSProperties = {
  marginLeft: "4px",
  color: "var(--v5-ink-4)",
  letterSpacing: "normal",
  fontVariantNumeric: "tabular-nums",
};
// Overview-title role (10 §10.1, 390 20/28 600); letter spacing in the scoped .weekly-title rule.
const titleStyle: CSSProperties = {
  marginTop: "10px",
  fontFamily: "var(--font-v5)",
  fontWeight: "var(--ui-type-hero-title-weight)",
  fontSize: "var(--ui-type-hero-title)",
  color: "var(--v5-ink)",
  lineHeight: "var(--ui-type-hero-title-lh)",
};
// Description role (10 §10.1, 390 13/20 400).
const bodyStyle: CSSProperties = {
  marginTop: "4px",
  fontWeight: "var(--ui-type-description-weight)",
  fontSize: "var(--ui-type-description)",
  color: "var(--v5-ink-3)",
  lineHeight: "var(--ui-type-description-lh)",
};
// The card's main amount has no 10 §10.1 role at 32px (card figure is for figures under 30px; the wallet cap is 36/44 at
// 390), so it keeps the approved 32/38 in Montserrat 500 (01 §1.2) with the 24px+ figure spacing.
const rewardStyle: CSSProperties = {
  fontFamily: "var(--font-amount)",
  fontWeight: 500,
  fontSize: "32px",
  letterSpacing: "-0.02em",
  color: "var(--v5-nex-ink)",
  lineHeight: "38px",
};
// Unit beside the amount: support-figure size (10 §10.1 12/16) at the unit weight 500 (01 §1.2).
const nexUnitStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-meta)",
  lineHeight: "var(--ui-type-meta-lh)",
  fontWeight: 500,
  color: "var(--v5-nex-ink)",
  marginLeft: "2px",
};


</script>

<style scoped>
.weekly-label,.weekly-actions,.weekly-reward { flex-wrap: wrap; }
.weekly-actions > view { max-width:100%; box-sizing:border-box; }
@media(max-width:350px) { .weekly-actions { align-items:flex-start; }.weekly-reward { flex-basis:100%; } }
.weekly-hero > view { padding: 18px 16px !important; background: var(--v5-surface) !important; border-radius: var(--ui-radius-surface); box-shadow: none !important; }
.weekly-label { font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5) !important; }.weekly-reward { font-family: var(--font-amount); }

/* Approved growth board geometry and material. */
 .weekly-label { gap:8px !important; letter-spacing:normal !important; }.weekly-period { display:flex; justify-content:space-between; margin-top:44px; font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color:var(--v5-ink-3); }
.weekly-hero > view { box-shadow:var(--v5-glass-shadow) !important; }

.weekly-actions {align-items:flex-end;margin-top:14px;}.weekly-hero > view {padding-bottom:16px !important;}

.weekly-actions { margin-top:10px; }
.weekly-reward { transform:none; }
.weekly-period-number { font:var(--ui-type-inline-figure-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric); color:var(--v5-ink); }
/* 01 §1.2: 17–23px titles -0.01em; Chinese takes no negative spacing. */
.weekly-title { letter-spacing:-0.01em; }
.weekly-title:lang(zh) { letter-spacing:0; }
.weekly-promo { margin-left:8px; }
.weekly-footer { margin-top:16px; }
.weekly-action > text { white-space:nowrap; }
/* Busy (03 §3.1): a spinner in the arrow's slot, or over the label it hides, so the width holds; busy is not disabled. */
.weekly-action[aria-busy="true"] { opacity:1; }
.weekly-action--busy > text { opacity:0; }
.weekly-action__spinner { flex:none; width:16px; height:16px; box-sizing:border-box; border-radius:50%; border:2px solid currentColor; border-right-color:transparent; animation:spin 800ms linear infinite; }
.weekly-action__spinner--over { position:absolute; left:50%; top:50%; margin:-8px 0 0 -8px; }
@media (prefers-reduced-motion: reduce) { .weekly-action__spinner { animation:none; } }

</style>
