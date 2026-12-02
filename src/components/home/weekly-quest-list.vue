<!-- Weekly Tier 2 is server-authoritative; pending rows use PC-configured routes. -->
<template>
  <view v-if="!mounted && !wq.snapshot" class="nx-glass-card weekly-list-card mx-4 mt-3 px-4 py-3" :style="cardStyle" role="status" aria-busy="true">
    <text :style="pendingLabelStyle">{{ w.loading }}</text>
    <view v-for="row in 3" :key="row" style="height: 46px; padding-top: 14px">
      <view :style="{ width: row === 2 ? '56%' : '72%', height: '12px', borderRadius: '4px', background: 'var(--v5-surface-2)' }" />
    </view>
  </view>

  <view v-else-if="mounted && !wq.snapshot" class="nx-glass-card weekly-list-card mx-4 mt-3 px-4 py-3" :style="cardStyle">
    <text :style="pendingLabelStyle">{{ w.tier2Label }}</text>
    <!-- A refused task read is a result in place with its next step (R4): the line, then 联系客服 ›. -->
    <view v-if="wq.readDenial" class="weekly-denied" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text class="weekly-denied__text">{{ geoPolicyUserMessage(wq.readDenial, t.geoPolicy) || t.rewards.readDenied }}</text><NxButton class="weekly-denied__support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" /></view>
    <text v-else class="block">—</text>
  </view>
  <view v-else-if="mounted" class="nx-glass-card weekly-list-card mx-4 mt-3 overflow-hidden" :style="cardStyle">
    <!-- Header -->
    <view class="weekly-list-heading px-4 py-3 flex items-center justify-between" :style="headerStyle">
      <text :style="tier2LabelStyle">{{ w.tier2Label }}</text>
      <view style="text-align: right">
        <text class="block" :style="countStyle">{{ progressParts[0] }}<text class="weekly-completed-count">{{ visibility.mask(completedCount) }}</text>{{ progressParts[1] }}</text>
        <text v-if="periodText && !wq.tier1Quests.some(q=>q.eligibleUntil===tier2Quests[0]?.eligibleUntil)" class="block tabular-nums" :style="periodStyle">{{ periodText }}</text>
      </view>
    </view>



    <!-- Quest rows -->
    <view>
      <view v-for="(q, i) in tier2Quests" :key="`${q.questCode}:${q.instanceKey}`" :style="{ '--ui-weekly-row-border': i === tier2Quests.length - 1 ? 'none' : '1px solid var(--v5-border)' }">
        <!-- claimed: struck-through done -->
        <view v-if="isClaimed(q)" class="weekly-quest-row flex items-center px-4 py-3" :style="claimedRowStyle">
          <view class="grid place-items-center shrink-0" :style="checkBoxStyle">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v5-on-brand)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </view>
          <view class="flex-1">
            <text class="block" :style="claimedLabelStyle">{{ titleOf(q) }}</text>

          </view>
          <view style="text-align:right"><text v-if="claimedRewardText(q)" :style="claimedRewardStyle">{{ claimedRewardText(q) }}</text><text class="block" :style="claimedStatusStyle">{{ t.questClaim.alreadyClaimed }}</text></view>
        </view>

        <!-- completed: claimable button -->
        <!-- 03 §3.6 卡片里文字＋按钮: title and status stay beside the claim action while each fits in two lines; past that the
               text takes the row's full width and the action drops to the bottom-right (CSS, not per language). -->
          <view v-else-if="isCompleted(q)" class="weekly-quest-row weekly-claimable flex flex-wrap items-center px-4 py-3" :style="completedRowStyle">
          <view class="grid place-items-center shrink-0" :style="sparkBoxStyle">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--v5-on-brand)" aria-hidden="true"><path d="m12 2 3.1 6.9L22 12l-6.9 3.1L12 22l-3.1-6.9L2 12l6.9-3.1z"/></svg>
          </view>
          <view class="weekly-claimable__text" :style="{ flexBasis: rowTextBasis(titleOf(q), claimOutcomeUnknown(q) ? w.claimOutcomeUnknown : t.growthUi.weekReady) }">
            <text class="block" :style="pendingLabelStyle">{{ titleOf(q) }}</text>
            <!-- An unknown claim outcome takes the description slot until the server confirms it (03 §3.5.2 状态文字保留);
                 a definite failure is a toast from onClaimRow (03 §3.5.1). -->
            <text v-if="claimOutcomeUnknown(q)" class="block" role="status" :style="categoryLabelStyle">{{ w.claimOutcomeUnknown }}</text>
            <text v-else class="block" :style="categoryLabelStyle">{{ t.growthUi.weekReady }}</text>
          </view>
          <!-- In-card claim is a text action, not a glass button (03 §3.1 P-67). -->
          <view class="nx-card-action weekly-claim-action" :class="{ 'weekly-claim-action--busy': wq.claiming === q.questCode }" role="button" :tabindex="wq.claimReadPending ? -1 : 0" :aria-disabled="wq.claimReadPending" :aria-busy="wq.claiming === q.questCode" :aria-label="claimTextFor(q)" @click="onClaimRow(q)" @keydown.enter.prevent="!$event.repeat && onClaimRow(q)" @keydown.space.prevent="!$event.repeat && onClaimRow(q)">
            <text>{{ claimTextFor(q) }}</text>
            <view v-if="wq.claiming === q.questCode" class="weekly-claim-action__spinner" aria-hidden="true" />
          </view>
        </view>

        <!-- pending: navigate to target route -->
        <!-- An inactive row is not dimmed as a whole: the number circle drops to 50%, the title takes the secondary ink and
             the arrow goes, so a closed target's reason stays at full contrast in the description slot (03 §3.5 单选行). -->
        <view v-else class="weekly-quest-row weekly-pending flex items-center px-4 py-3" :class="rowInactive(q) ? '' : 'active:opacity-80'" :role="rowInactive(q) ? undefined : 'button'" :tabindex="rowInactive(q) ? -1 : 0" :aria-disabled="rowInactive(q)" :style="pendingRowStyle" @click="onRowCta(q)">
          <view class="grid place-items-center shrink-0" :class="{ 'weekly-number--inactive': rowInactive(q) }" :style="numberBoxStyle">
            <text>{{ i + 1 }}</text>
          </view>
          <view class="flex-1">
            <text class="block" :style="rowInactive(q) ? inactiveLabelStyle : pendingLabelStyle">{{ titleOf(q) }}</text>
            <!-- 目标业务停摆时不给可赚取数字:它与「不可完成」同屏是自相矛盾的。原因占说明位，优先于类别。 -->
            <text v-if="targetClosed(q)" class="block weekly-closed-reason">{{ t.questClaim.definitionInactive }}</text>
            <text v-else class="block" :style="categoryLabelStyle">{{ categoryOf(q) }}</text>
          </view>
          <view v-if="!targetClosed(q)" class="flex items-baseline" style="gap: var(--v5-space-1)">
            <text :style="pendingRewardStyle">+{{ formatAmount(wq.pendingRewardOf(q)) }}{{ "\u00A0" }}UVT</text>
          </view>
          <svg v-if="!rowInactive(q)" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-left: -2px; flex-shrink: 0"><path d="m9 6 6 6-6 6" /></svg>
        </view>
      </view>
      <view v-if="tier2Quests.length === 0" class="px-4 py-3" :style="pendingLabelStyle">
        {{ w.empty }}
      </view>
    </view>

  </view>
</template>

<script setup lang="ts">
import { isLiteQuest } from "@/lib/lite-scope";
import { remoteApiEnabled } from "@/api/runtime";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import NxButton from "@/components/ui/nx-button.vue";
import { useApp } from "@/store/app";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useDataVisibility } from "@/store/data-visibility";
import { formatAmount } from "@/lib/amount-display";
import { footerNoteBasis } from "@/lib/footer-note-basis";
import { computed, inject, onMounted, ref, type CSSProperties } from "vue";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";
import type { CanonicalQuest } from "@/api/quest-api";
import { WEEKLY_QUEST_PAGE_READ_SETTLED } from "@/lib/weekly-quest-page-read";
import { useWeeklyQuest } from "@/store/weekly-quest";
import { useConfig } from "@/store/config";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { fmt } from "@/i18n/format";
import { isStakingVisibilityRoute, navTo } from "@/lib/route";
import { useNow } from "@/composables/use-now";
import { toast } from "@/store/ui";
import { bindPageVisibilityRefresh, createPageVisibilityRefresh } from "@/lib/page-visibility-refresh";
import { useGenesisSaleGate } from "@/composables/use-genesis-sale-gate";
import { genesisBlockIsKnownUnavailable } from "@/store/genesis-config";
import { isWeeklyQuestTargetClosed } from "@/lib/quest-business-availability";
import { questActionRouteUnavailable, useQuestTargetAvailability } from "@/composables/use-quest-target-availability";
import { weeklyQuestDisplayName } from "@/lib/quest-presentation";

const visibility = useDataVisibility();
const t = useT();
const stakingDisplay = useConfig();
const locale = useLocaleStore();
const w = computed(() => t.value.weeklyQuest);
const wq = useWeeklyQuest();
const pageReadSettled = inject(WEEKLY_QUEST_PAGE_READ_SETTLED, null);
const weeklyReadFailed = ref(false);
async function refreshWeekly(allowDenied = false) {
  const epoch = useApp().accountBindingEpoch;
  weeklyReadFailed.value = false;
  const ready = await wq.refresh(false, allowDenied);
  if (epoch !== useApp().accountBindingEpoch) return;
  weeklyReadFailed.value = !ready && !!wq.error && !wq.claimErrorQuestCode;
  ownReadSettled.value = true;
}
const ownReadSettled = ref(false);
const mounted = computed(() => pageReadSettled?.value ?? ownReadSettled.value);
const nowTick = useNow();

if (!pageReadSettled) {
  useAutoRecovery({
    failed: () => remoteApiEnabled && (weeklyReadFailed.value || wq.readFailed) && !wq.readDenial && !wq.loading && !wq.claimErrorQuestCode,
    denied: () => !!wq.readDenial,
    retry: () => refreshWeekly(), retryOnPullOrReconnect: () => refreshWeekly(true), retryNotBefore: wq.retryNotBefore,
  });
  const weeklyQuestVisibility = createPageVisibilityRefresh(() => {
    void refreshWeekly(!!wq.readDenial);
  });
  bindPageVisibilityRefresh(weeklyQuestVisibility, {
    mounted: (callback) => onMounted(callback),
    shown: (callback) => onShow(callback),
    hidden: (callback) => onHide(callback),
  });
}

const tier2Quests = computed<CanonicalQuest[]>(() => mounted.value
  ? wq.tier2Quests.filter((q) => isLiteQuest(q) && (stakingDisplay.isEnabled("stakingVisible") || !isStakingVisibilityRoute(q.actionRoute))) : []);

const completedCount = computed(() => tier2Quests.value.filter((q) =>
  ["COMPLETED", "CLAIMABLE", "CLAIMED"].includes(q.status)).length);
const progressText = computed(() => fmt(t.value.quest.progress, {
  done: visibility.mask(completedCount.value),
  total: visibility.mask(tier2Quests.value.length),
}));
const progressParts = computed(() => fmt(t.value.quest.progress, {done:'|', total:visibility.mask(tier2Quests.value.length)}).split('|'));
const periodText = computed(() => {
  const remainingMs = Date.parse(tier2Quests.value[0]?.eligibleUntil ?? "") - nowTick.value * 1000;
  if (!Number.isFinite(remainingMs)) return '';
  if (remainingMs <= 0) return w.value.periodEnded;
  if (remainingMs > 86_400_000) return fmt(w.value.periodDays, { n: Math.ceil(remainingMs / 86_400_000) });
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return fmt(w.value.periodEndsIn, { time: `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}` });
});

function isClaimed(q: CanonicalQuest): boolean {
  return q.status === "CLAIMED";
}
function isCompleted(q: CanonicalQuest): boolean {
  return !isExpired(q) && ["COMPLETED", "CLAIMABLE"].includes(q.status);
}
function isExpired(q: CanonicalQuest): boolean {
  return Date.parse(q.eligibleUntil) <= nowTick.value * 1000;
}
function claimedRewardText(q: CanonicalQuest): string {
  const confirmed = wq.confirmedRewardOf(q);
  // Without a confirmed credit (claim receipt or the read's creditedRewardNex) the row only says it was claimed.
  return confirmed === undefined ? "" : `+${formatAmount(confirmed)}\u00A0UVT`;
}
function titleOf(q: CanonicalQuest): string {
  return weeklyQuestDisplayName(q, locale.code, t.value);
}
function categoryOf(q: CanonicalQuest): string {
  return ({
    wallet: t.value.home.dayOneCatWallet,
    explore: t.value.home.dayOneCatExplore,
    recommend: t.value.home.dayOneCatRecommend,
    identity: t.value.home.dayOneCatIdentity,
    social: t.value.home.dayOneCatSocial,
  })[q.category];
}
// The row whose claim the page is still reading back (BUG-831); every claim waits at 50% meanwhile (03 §3.1 临时互斥).
function claimOutcomeUnknown(q: CanonicalQuest): boolean {
  return wq.claimReadPending && wq.claimErrorQuestCode === q.questCode;
}
function claimTextFor(q: CanonicalQuest): string {
  return fmt(w.value.claim, { n: formatAmount(wq.pendingRewardOf(q)) });
}

/**
 * 这条任务的**目标业务现在整体不可用**吗(BUG 127 / 155)。
 *
 * 🔴 与 hero 用**同一份读数**:`useQuestTargetAvailability` + 创世闸(唯一派生)。
 *   列表在这里独立判一次会与 hero 漂移 —— 同页两处对同一条任务给出两种结论,
 *   正是本缺陷的形态。
 * 🔴 `configUnavailable`(不知道)不算停:Cold start 配置还没到就撤掉 CTA,
 *   用户看到的是任务莫名消失。
 */
const { block: genesisBlock, secondaryBlock: genesisSecondaryBlock } = useGenesisSaleGate();
const targetAvailability = useQuestTargetAvailability();

function targetClosed(q: CanonicalQuest): boolean {
  return questActionRouteUnavailable(q.actionRoute) || isWeeklyQuestTargetClosed(
    q,
    { ...targetAvailability.value, genesisBlocked: genesisBlockIsKnownUnavailable(genesisBlock.value) },
    genesisSecondaryBlock.value !== null,
  );
}

/** 过期与「目标业务停摆」都是不可点:一处判据,渲染点只用它。 */
function rowInactive(q: CanonicalQuest): boolean {
  return isExpired(q) || targetClosed(q);
}

function onRowCta(q: CanonicalQuest) {
  if (rowInactive(q)) return;
  navTo(q.actionRoute);
}


async function onClaimRow(q: CanonicalQuest) {
  const claimed = await wq.claim(q);
  if (!claimed && wq.claimNotice) toast.info(t.value.questClaim[wq.claimNotice]);
  // One toast per failed attempt; an unknown outcome stays as the row's status line instead.
  else if (!claimed && wq.error && wq.claimErrorQuestCode === q.questCode
    && wq.error !== "WEEKLY_QUEST_CLAIM_OUTCOME_UNKNOWN") toast.error(w.value.claimFailed);
}

// ── styles ──
// A list is a solid content card (01 §1.1.2 纯色): surface fill, the light shadow from the scoped .weekly-list-card rule,
// and the same 20px radius as the weekly hero above it; rows keep their hairline dividers and tinted claim states.
const cardStyle: CSSProperties = {
  background: "var(--v5-surface)",
  borderRadius: "var(--nx-glass-radius)",
};
const headerStyle: CSSProperties = {};
// The card's header label takes the label role (10 §10.1 12/16 500); the count beside it is a right-side summary (12/16 400).
const tier2LabelStyle: CSSProperties = {
  font: "var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5)",
  color: "var(--v5-ink-3)",
  letterSpacing: "normal",
};
const countStyle: CSSProperties = {
  font: "var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5)",
  color: "var(--v5-ink-3)",
  letterSpacing: "normal",
};
// No row-wide opacity: the status and amount keep their own contrast (01 §1.1.1 rule 6); the struck title marks the row done.
const claimedRowStyle: CSSProperties = { gap: "12px" };
const checkBoxStyle: CSSProperties = { width: "22px", height: "22px", borderRadius: "var(--v5-radius-full)", background: "var(--v5-success)" };
// A done row's title: the list-title role like the other rows (10 §10.1), secondary ink because the disabled ink carries
// no information (01 §1.1.1); the strikethrough marks it done.
const claimedLabelStyle: CSSProperties = {
  font: "var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5)",
  color: "var(--v5-ink-3)",
  textDecoration: "line-through",
};
const claimedRewardStyle: CSSProperties = {
  fontFamily: "var(--font-metric)",
  fontSize: "var(--ui-type-meta)",
  lineHeight: "var(--ui-type-meta-lh)",
  fontWeight: "var(--ui-type-meta-weight)",
  color: "var(--v5-nex-ink)",
};
// The text column's font size is the title's, so the 12px status line is scaled to it.
const rowTextBasis = (title: string, status: string) => `max(${footerNoteBasis(title)}, ${footerNoteBasis(status, 12 / 14)})`;
const completedRowStyle: CSSProperties = { gap: "12px", minHeight: "60px", background: "color-mix(in srgb, var(--v5-warning) 10%, transparent)" };
const sparkBoxStyle: CSSProperties = { width: "24px", height: "24px", borderRadius: "var(--v5-radius-full)", background: "var(--v5-warning)" };
const pendingRowStyle: CSSProperties = { gap: "12px", minHeight: "60px" };
const numberBoxStyle: CSSProperties = {
  width: "24px",
  height: "24px",
  borderRadius: "var(--v5-radius-full)",
  background: "transparent",
  border: "1.5px solid var(--v5-ink-4)",
  color: "var(--v5-ink-3)",
  fontFamily: "var(--font-metric)",
  fontWeight: 500,
  fontSize: "var(--ui-type-meta)",
};
// Row titles: list-title role, content-row weight (10 §10.1, 390 15/20 500).
const pendingLabelStyle: CSSProperties = {
  font: "var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5)",
  color: "var(--v5-ink)",
};
const inactiveLabelStyle: CSSProperties = { ...pendingLabelStyle, color: "var(--v5-ink-3)" };
// The period line is the only reason an expired row gives, so it reads in the secondary ink (01 §1.1.1), not the disabled one.
const periodStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-metric)",
  fontSize: "var(--ui-type-meta)",
  lineHeight: "var(--ui-type-meta-lh)",
  fontWeight: "var(--ui-type-meta-weight)",
  color: "var(--v5-ink-3)",
};
// A row's description line (category, ready to claim): list-subtitle role (10 §10.1, 390 13/18).
const categoryLabelStyle: CSSProperties = {
  marginTop: "2px",
  font: "var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5)",
  color: "var(--v5-ink-3)",
};
// The status under a row's amount keeps the 12/16 status size, coloured by the reward status map (03 §3.8): a claimed weekly
// reward is credited, so it reads in the success ink whether or not the row shows the credited amount.
const claimedStatusStyle: CSSProperties = {
  marginTop: "2px",
  font: "var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5)",
  color: "var(--v5-success-ink)",
};
// The reward beside a row is an inline figure (10 §10.1, 390 13/18 500).
const pendingRewardStyle: CSSProperties = {
  fontFamily: "var(--font-metric)",
  fontWeight: "var(--ui-type-inline-figure-weight)",
  transform: "translateX(-2px)",
  fontSize: "var(--ui-type-inline-figure)",
  lineHeight: "var(--ui-type-inline-figure-lh)",
  color: "var(--v5-nex-ink)",
};
const bonusRowStyle: CSSProperties = {
  borderTop: "1px solid var(--v5-success-soft)",
  background: "var(--v5-success-soft)",
};
const bonusDoneStyle: CSSProperties = {
  gap: "8px",
  borderTop: "1px solid var(--v5-success-soft)",
  background: "var(--v5-success-soft)",
};


</script>

<style scoped>
.weekly-denied { display: flex; align-items: center; gap: 8px; min-height: 44px; margin-top: 4px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.weekly-denied > .nx-retained__icon { flex: none; }
.weekly-denied__text { flex: 1; min-width: 0; color: var(--v5-ink); }
.weekly-denied__support { flex: none; }
.weekly-claimable { position: relative; overflow: hidden; }.weekly-claimable::before { content:''; position: absolute; inset:0; background: linear-gradient(105deg,transparent 30%,color-mix(in srgb,var(--v5-brand) 16%,transparent),transparent 70%); transform: translateX(-100%); animation: weekly-sheen 800ms ease-out 200ms both; pointer-events:none; }
@keyframes weekly-sheen { to { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) { .weekly-claimable::before { animation:none; display:none; } }

/* Approved growth board geometry and material. */
 .weekly-completed-count { font:var(--ui-type-inline-figure-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric); color:var(--v5-ink); }
.weekly-claimable::before { background:linear-gradient(105deg,transparent 30%,color-mix(in srgb,var(--v5-warning) 16%,transparent),transparent 70%); }
.weekly-claimable, .weekly-claimable ~ view { min-height:60px; }

 .weekly-claimable, .weekly-pending { min-height:60px; padding-top:8px !important; padding-bottom:8px !important; box-sizing:border-box; }
.weekly-quest-row { box-sizing:border-box; min-height:60px; padding-top:7.5px!important; padding-bottom:7.5px!important; border-bottom:var(--ui-weekly-row-border); }
.weekly-list-heading {padding:14px 16px 6px !important;}
.weekly-number--inactive { opacity: .5; }
.weekly-claim-action > text { white-space: nowrap; }
.weekly-claimable { row-gap: 8px; }
.weekly-claimable__text { flex-grow: 1; flex-shrink: 1; min-width: 0; font-size: var(--ui-type-list-title); }
.weekly-claimable .weekly-claim-action { margin-left: auto; }
/* Busy (03 §3.1): the spinner sits over the hidden label so the width holds; busy is not disabled. */
.weekly-claim-action--busy > text { opacity: 0; }
.weekly-claim-action__spinner { position: absolute; left: 50%; top: 50%; width: 16px; height: 16px; margin: -8px 0 0 -8px; box-sizing: border-box; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 800ms linear infinite; }
@media (prefers-reduced-motion: reduce) { .weekly-claim-action__spinner { animation: none; } }
.weekly-closed-reason { margin-top: 2px; overflow-wrap: break-word; font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color: var(--v5-ink-3); }
[data-theme="light"] .weekly-list-card { box-shadow: var(--v5-glass-shadow); }
</style>
