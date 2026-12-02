<template>
  <AppChassis active="team">
    <view class="rank-how-page">
      <SubPageHeader back="/pages/team/rank" :title="guide.pageTitle" plain design />
      <view class="rank-how-content">
        <view v-if="state.loading && !state.policy && !state.error" class="how-state" role="status" aria-live="polite" aria-busy="true"><text>{{ statusText }}</text></view>
        <EmptyState v-else-if="state.error || incomplete" kind="recoverable-error" page :title="statusText" :cta-label="t.ui.reload" :cta-busy="state.loading" @cta="reload" />
        <template v-else>
          <TeamRuleHero kind="growth" :title="guide.headline" :sub="guide.intro" :sections="directory" :nav-label="ruleCopy.contents" data-rank-how="published" />

          <TeamRuleSection anchor="ladder" :title="guide.ladder">
            <scroll-view v-if="content.ladder.length" scroll-x class="how-ladder-scroll">
              <view class="how-ladder">
                <view v-for="rank in content.ladder" :key="rank.v" class="how-rank">
                  <VBadgeIcon :v="rank.v" :size="56" />
                  <text class="how-rank__level">V{{ rank.v }}</text>
                  <text v-if="rankName(rank, locale.code)" class="how-rank__name">{{ rankName(rank, locale.code) }}</text>
                </view>
              </view>
            </scroll-view>
            <text v-else-if="state.capabilities" class="how-caption">{{ content.copy.emptyLadder }}</text>
          </TeamRuleSection>

          <template v-for="group in ruleGroups" :key="group.id">
            <TeamRuleSection v-if="group.id === 'faq'" :anchor="group.id" :title="group.title" :lead="group.hint" list>
              <TeamRuleSection v-for="(item, index) in group.sections" :key="item.id" :q="item.title" :a="item.body" :initial-open="index === 0" :data-rule-section="item.id" />
            </TeamRuleSection>
            <TeamRuleSection v-else :anchor="group.id" :title="group.title" :lead="group.hint" list>
              <TeamRuleSection v-if="group.id === 'overview' && state.policy?.hero" item :body="state.policy.hero" />
              <TeamRuleSection v-for="item in group.sections" :key="item.id" :item="stepNumber(item) === undefined" :n="stepNumber(item)" :title="item.title" :body="item.body" :data-rule-section="item.id" />
            </TeamRuleSection>
          </template>

          <text class="how-authority">{{ guide.authority }}</text>
          <view class="how-rank-link" role="link" tabindex="0" @click="navTo('/pages/team/rank')" @keydown.enter.prevent="navTo('/pages/team/rank')"><text>{{ guide.rankLink }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view>
        </template>
        <view class="how-footer">
          <NxButton :label="w.ctaBack" variant="secondary" @click="goBack" />
        </view>
      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, onUnmounted, ref, watch } from "vue";
import { onShow, onHide } from "@dcloudio/uni-app";
import EmptyState from "@/components/empty-state.vue";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import TeamRuleHero from '@/components/team/team-rule-hero.vue';
import TeamRuleSection from '@/components/team/team-rule-section.vue';
import { teamRuleGuideCopy } from '@/components/team/team-rule-guide-copy';
import NxButton from '@/components/ui/nx-button.vue';
import VBadgeIcon from "@/components/team/v-badge-icon.vue";
import { useT } from "@/i18n/use-t";
import { useApp } from '@/store/app';
import { useAuth } from '@/store/auth';
import { captureAccountScope, isCurrentAccountScope } from '@/lib/account-scope';
import { useLocaleStore } from "@/store/locale";
import { navBack, navTo } from "@/lib/route";
import { apiClient, apiRuntimeConfig, expectedApiEnvironment, vRankApi } from "@/api/runtime";
import { createRankHowPolicyApi } from "@/api/rank-how-policy-api";
import { buildRankHowContent, createRankHowResource, type RankHowResourceState } from "@/lib/rank-how-content";
import { rankName } from "@/lib/v-rank-copy";
import { rankGuideCopy } from '@/i18n/rank-guide-copy';

const t = useT();
const w = computed(() => t.value.rankHowItWorks);
const locale = useLocaleStore();
const guide = computed(() => rankGuideCopy(locale.code));
const ruleCopy = computed(() => teamRuleGuideCopy(locale.code));
const app = useApp();
const auth = useAuth();
const readEnvironment = [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
let environmentInvalidated = false;
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, () => { environmentInvalidated = true; }, { flush: 'sync' });
const environmentCurrent = () => !environmentInvalidated && readEnvironment[0] === apiRuntimeConfig.environment && readEnvironment[1] === apiRuntimeConfig.baseUrl;
const initialState: RankHowResourceState = { loading: true, error: false, policy: null, ranks: [], capabilities: null, ladderFailed: false };
const state = ref<RankHowResourceState>({ ...initialState });
const policyApi = createRankHowPolicyApi(apiClient, expectedApiEnvironment);
let resourceOwner = captureAccountScope();
function makeResource() {
  const owner = captureAccountScope(), language = locale.code;
  resourceOwner = owner;
  return createRankHowResource({ published: policyApi.published, ladder: vRankApi.ladder, apply: value => {
    if (!isCurrentAccountScope(owner) || language !== locale.code || !environmentCurrent()) return;
    if (value.loading && (state.value.policy || state.value.error)) {
      state.value = { ...state.value, loading: true };
      return;
    }
    // 正文读失败时保留已读到的正文和等级表，继续按失败恢复。
    if (value.error && state.value.policy) {
      state.value = { ...state.value, loading: false, error: false, ladderFailed: true };
      return;
    }
    state.value = value.ladderFailed
      ? { ...value, ranks: state.value.ranks, capabilities: state.value.capabilities }
      : value;
  } });
}
let resource = makeResource();
const content = computed(() => buildRankHowContent(state.value.policy, state.value.ranks, state.value.capabilities, locale.code, t.value.rank.cond));
const incomplete = computed(() => content.value.sections.length === 0);
const statusText = computed(() => state.value.loading && !state.value.error ? content.value.copy.loading : content.value.copy.unavailable);
function reload() {
  if (!isCurrentAccountScope(resourceOwner)) {
    resource.dispose();
    state.value = { ...initialState };
    resource = makeResource();
  }
  return environmentCurrent() && auth.isAuthenticated ? resource.load(locale.code) : Promise.resolve();
}
function goBack() { navBack("/pages/team/rank"); }
onShow(reload);
onHide(() => { resource.dispose(); resource = makeResource(); });
const resourceInputs = () => [app.accountKey, app.accountBindingEpoch, auth.isAuthenticated, locale.code, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const;
watch(resourceInputs, () => {
  resource.dispose(); state.value = { ...initialState }; resource = makeResource();
}, { flush: 'sync' });
// Clear old content synchronously, then read after completeSignIn has rebound
// both app state and account-scoped stores. reload recaptures that final owner.
watch(resourceInputs, reload);
onUnmounted(() => resource.dispose());

const ruleGroups = computed(() => {
  const groups = [
    { id: 'overview', title: guide.value.overview, hint: guide.value.overviewHint,
      ids: ['overview', 'overview-detail', 'ladder'] },
    { id: 'promotion', title: guide.value.conditions, hint: guide.value.conditionsHint,
      ids: ['promotion', 'requirement-self', 'requirement-direct', 'requirement-team', 'requirement-legs', 'stepwise'] },
    { id: 'steps', title: guide.value.steps, hint: guide.value.stepsHint,
      ids: ['example', 'example-start', 'example-self', 'example-team', 'example-legs', 'example-trigger'] },
    { id: 'rewards', title: guide.value.rewards, hint: guide.value.rewardsHint,
      ids: ['rewards', 'unlock-network', 'unlock-peer', 'unlock-leadership', 'unlock-cultivation', 'protection',
        'example-results', 'result-network', 'result-peer', 'result-leadership', 'result-cultivation'] },
    { id: 'faq', title: guide.value.faq, hint: guide.value.faqHint, ids: ['faq-members', 'faq-rank', 'faq-rewards'] },
  ];
  const sections = new Map(content.value.sections.map(section => [section.id, section]));
  const known = new Set(groups.flatMap(group => group.ids));
  return [
    ...groups.map(({ ids, ...group }) => ({ ...group, sections: ids.flatMap(id => sections.get(id) ?? []) })),
    { id: 'more', title: guide.value.more, hint: guide.value.moreHint, sections: content.value.sections.filter(section => !known.has(section.id)) },
  ].filter(group => group.sections.length);
});
// Expanded sections with an in-page directory replace the collapsed groups (design system 04.7).
const exampleSteps = new Map([['example-self', 1], ['example-team', 2], ['example-legs', 3]]);
const stepNumber = (item: { id: string }) => exampleSteps.get(item.id);
const directory = computed(() => [{ id: "ladder", title: guide.value.ladder }, ...ruleGroups.value.map(group => ({ id: group.id, title: group.title }))]);
useAutoRecovery({ failed: () => !state.value.loading && (state.value.error || state.value.ladderFailed), retry: reload });
</script>

<style src="@/components/team/team-rule-type.css"></style>
<style scoped>
.rank-how-page { color: var(--v5-ink); padding-bottom: 28px; }
.how-state { margin: 0 20px; padding: 32px 0; display: flex; flex-direction: column; gap: 16px; color: var(--v5-ink-2); font: var(--ui-type-guide-body-weight) var(--ui-type-guide-body)/var(--ui-type-guide-body-lh) var(--font-v5); }
.how-caption { display: block; color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
.how-ladder-scroll { width: 100%; }
.how-ladder-scroll :deep(.uni-scroll-view) { scrollbar-width: thin; scrollbar-color: var(--v5-border) transparent; }
.how-ladder { display: flex; align-items: flex-start; gap: 16px; padding-bottom: 4px; white-space: normal; }
.how-rank { flex: 0 0 76px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.how-rank__level { display: block; margin-top: 8px; color: var(--v5-ink); font: var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5); }
.how-rank__name { display: block; margin-top: 2px; color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
.how-authority { display: block; margin: 16px 20px 0; color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
.how-rank-link { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 56px; margin: 16px 16px 0; padding: 0 16px; box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); color: var(--v5-ink); font: 400 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); cursor: pointer; }
.how-rank-link > text { min-width: 0; overflow-wrap: break-word; }
.how-rank-link > svg, .how-rank-link > .nx-native-svg { flex: none; color: var(--v5-ink-4); }
.how-footer { margin: 24px 16px 0; }
.how-footer :deep(.nx-button) { width: 100%; box-sizing: border-box; }
.how-rank-link:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
</style>
