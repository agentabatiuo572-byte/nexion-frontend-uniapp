<template>
  <view class="invite-card nx-tint">
    <view class="invite-card__art" aria-hidden="true"><TeamArt kind="invite" :size="140" /></view>
    <view class="invite-card__header">
      <text class="invite-card__title">{{ copy.inviteHeadline }}</text>
      <view class="invite-card__header-actions">
      <view class="invite-card__history nx-card-link" role="button" tabindex="0" @click="detailMode='records'; detailOpen=true" @keydown.enter.prevent="detailMode='records'; detailOpen=true" @keydown.space.prevent="detailMode='records'; detailOpen=true"><text>{{ copy.rewardRecords }}</text><NxIcon class="nx-card-link__chevron" name="chevron-right" :size="16" /></view>
      <view class="invite-card__rules nx-card-link" role="button" tabindex="0" @click="detailMode='rules'; detailOpen=true" @keydown.enter.prevent="detailMode='rules'; detailOpen=true" @keydown.space.prevent="detailMode='rules'; detailOpen=true"><text>{{ copy.rules }}</text><NxIcon class="nx-card-link__chevron" name="chevron-right" :size="16" /></view>
      </view>
    </view>
    <view class="nx-invite-body">
      <view class="invite-card__reward" role="status" :aria-busy="rewards.loading">
        <view class="invite-card__reward-line"><text class="invite-card__amount">{{ rewardPresentationText }}</text><text class="invite-card__unit">UVT</text></view>
        <view class="invite-card__descriptions">
          <text class="invite-card__description" :class="{ 'is-active': rewardCaption === 'qualified' }" :aria-hidden="rewardCaption !== 'qualified'">{{ copy.qualifiedFriendReward }}</text>
          <view class="invite-card__description" :class="{ 'is-active': rewardCaption === 'disabled' }" :aria-hidden="rewardCaption !== 'disabled'"><text>{{ t.team.referralRewardsDisabled }}</text><text>{{ t.team.sharingStillAvailable }}</text></view>
          <text class="invite-card__description" :class="{ 'is-active': rewardCaption === 'unavailable' }" :aria-hidden="rewardCaption !== 'unavailable'">{{ t.share.linkUnavailable }}</text>
          <!-- The reward kept from the last read while a refresh fails (R2/R3): one warning line in the caption's place, no button. -->
          <view v-if="rewards.error && rewards.transientFailure && displayedReward !== null" class="invite-card__description invite-card__retained is-active"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
        </view>
        <!-- No invite code because its read failed or was refused: why 分享海报 and 复制链接 are grey (03 §3.1), its own line. -->
        <!-- A share link's poster still waiting (team page, S14) uses the same line when the card itself has nothing to say. -->
        <!-- A refused code read is a result in place with its next step (R4): the line, then 联系客服 › as the card's text link. -->
        <view v-if="codeDenied" class="invite-card__code-result" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text id="invite-card-code-wait" class="invite-card__code-wait">{{ t.rewards.readDenied }}</text><view class="invite-card__support nx-card-link" role="link" tabindex="0" @click="openSupport" @keydown.enter.prevent="openSupport"><text>{{ t.help.contactSupport }}</text><NxIcon class="nx-card-link__chevron" name="chevron-right" :size="16" /></view></view>
        <text v-else-if="waitLine" id="invite-card-code-wait" class="invite-card__code-wait" role="status">{{ waitLine }}</text>
      </view>
      <view class="invite-card__code">
        <text class="invite-card__code-label">{{ t.team.inviteShareCode }}</text>
        <text class="invite-card__code-value">{{ referralCode || '—' }}</text>
        <view class="invite-card__copy nx-team-copy-code" role="button" :tabindex="referralCode ? 0 : -1" :aria-disabled="!referralCode" :aria-label="t.team.inviteShareCode" @click="copyCode" @keydown.enter.prevent="copyCode" @keydown.space.prevent="copyCode"><svg v-if="!copiedCode" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg><text v-else>{{ t.team.copied }}</text></view>
      </view>
      <!-- Two in-place actions on the tinted card (03 §3.1, P-67): text actions in the card's footer row, brand ink with their
           icons, no fill, rim or private skin; 44px targets, 50% when grey, each described by the reason above. -->
      <view class="invite-card__actions nx-invite-actions nx-card-footer">
        <view class="invite-card__action nx-card-action nx-team-share-poster" role="button" :tabindex="referralCode ? 0 : -1" :aria-disabled="!referralCode" :aria-describedby="waitLine ? 'invite-card-code-wait' : undefined" :aria-label="t.share.posterTitle" @click="openPoster" @keydown.enter.prevent="openPoster" @keydown.space.prevent="openPoster"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m4 17 5-6 4 4 3-3 5 6"/></svg><text>{{ t.share.posterTitle }}</text></view>
        <view class="invite-card__action nx-card-action nx-team-copy-link" role="button" :tabindex="referralCode ? 0 : -1" :aria-disabled="!referralCode" :aria-describedby="waitLine ? 'invite-card-code-wait' : undefined" :aria-label="t.share.copyLink" @click="copyLink" @keydown.enter.prevent="copyLink" @keydown.space.prevent="copyLink"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/></svg><text>{{ copiedLink ? t.team.copied : t.share.copyLink }}</text></view>
      </view>
    </view>
  </view>
  <SharePosterSheet :open="posterOpen" @close="posterOpen=false" />
  <InviteDetailSheet :open="detailOpen" :mode="detailMode" @close="detailOpen=false" />
</template>
<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import { navTo } from "@/lib/route";
import { readTabSnapshot } from "@/lib/tab-first-screen-snapshot";
import { formatAmount } from '@/lib/amount-display';
import { ref, computed, onUnmounted, watch } from 'vue';
import { onShow, onHide } from '@/composables/use-tab-page-lifecycle';
import SharePosterSheet from './share-poster-sheet.vue';
import InviteDetailSheet from './invite-detail-sheet.vue';
import TeamArt from './team-art.vue';
import { useApp } from '@/store/app';
import { useReferralReward } from '@/store/referral-reward';
import { useConfig } from '@/store/config';
import { useLocaleStore } from '@/store/locale';
import { useT } from '@/i18n/use-t';
import { teamRedesignCopy } from '@/i18n/team-redesign';
import { toast } from '@/store/ui';
import { buildShareLink, copyText, notifyUnavailableShareLink } from '@/lib/share';
import { apiRuntimeConfig, remoteApiEnabled } from '@/api/runtime';
import { protectedReadReady } from "@/lib/protected-read-ready";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { productCatalogState, productCatalogDisplayProof, isProductCatalogDisplayCurrent } from '@/store/product-catalog';
import { subscribeRuntimeRevision } from '@/api/order-api';
const t=useT(), app=useApp(), rewards=useReferralReward(), locale=useLocaleStore();
const copy=computed(()=>teamRedesignCopy(locale.code));
const rewardPresentation=ref<number|null>(null);
const rewardRead=ref<'enabled'|'disabled'|null>(null);
const displayEnvironmentInvalidated=ref(false);
watch(()=>[apiRuntimeConfig.environment,apiRuntimeConfig.baseUrl],()=>{displayEnvironmentInvalidated.value=true;},{flush:'sync'});
const displayCatalogValid=computed(()=>!displayEnvironmentInvalidated.value && productCatalogDisplayProof.value!==null && isProductCatalogDisplayCurrent()
  && (productCatalogState.status==='error'||productCatalogState.status==='loading'||(productCatalogState.serverCanonical && productCatalogState.sourceEnvironment==='PRODUCTION' && productCatalogState.runId==='')));
watch(()=>[app.accountKey,app.accountBindingEpoch,apiRuntimeConfig.environment,apiRuntimeConfig.baseUrl,locale.code],()=>{rewardPresentation.value=null;rewardRead.value=null;},{flush:'sync'});
watch(()=>locale.code,()=>rewards.invalidateReadOwner(),{flush:'sync'});
watch(displayCatalogValid,valid=>{if(!valid){rewardPresentation.value=null;rewardRead.value=null;}},{flush:'sync'});
watch([displayCatalogValid,()=>rewards.snapshot,()=>rewards.snapshot?.inviterRewardNex,()=>rewards.snapshot?.rewardEnabled,()=>rewards.loading,()=>rewards.error,()=>rewards.transientFailure],()=>{
  if(rewards.snapshot?.rewardEnabled===false){rewardPresentation.value=null;rewardRead.value='disabled';}
  if(rewards.error){if(!rewards.transientFailure)rewardPresentation.value=null;return;}
  const snapshot=rewards.snapshot;
  if(!displayCatalogValid.value||rewards.loading||!snapshot)return;
  rewardRead.value=snapshot.sourceEnvironment==='PRODUCTION' && snapshot.source==='ledger' && (snapshot.runId===null || snapshot.runId==='')
    && Number.isFinite(snapshot.inviterRewardNex) && snapshot.inviterRewardNex>=0 ? snapshot.rewardEnabled ? 'enabled' : 'disabled' : null;
  rewardPresentation.value=rewardRead.value==='enabled' ? snapshot.inviterRewardNex : null;
},{immediate:true,flush:'sync'});
const displayedReward=computed(()=>rewardRead.value==='disabled' ? null : rewardPresentation.value ?? (readTabSnapshot("referral")?.enabled ? readTabSnapshot("referral")!.amount : null));
const rewardPresentationText=computed(()=>displayedReward.value===null||(rewards.error&&!rewards.transientFailure)?'—':formatAmount(displayedReward.value).replace(/\.00$/,''));
const detailOpen=ref(false), detailMode=ref<'rules'|'records'>('rules');
const rewardReady=computed(()=>!!rewards.snapshot && !rewards.error && !rewards.loading);
const rewardEnabled=computed(()=>rewards.snapshot?.rewardEnabled===true);
const nexReward=computed(()=>rewards.snapshot?.inviterRewardNex ?? 0);
const rewardAmount=computed(()=>formatAmount(nexReward.value).replace(/\.00$/, ''));
const referralCode=computed(()=>remoteApiEnabled ? rewards.referralCode : app.user.referralCode);
const rewardCaption=computed(()=>rewards.error ? 'unknown' : !rewards.loading && rewards.snapshot && !referralCode.value ? 'unavailable'
  : rewardRead.value==='disabled' || (rewardRead.value===null && readTabSnapshot('referral')?.enabled===false) ? 'disabled' : 'qualified');
const copiedCode = ref(false);
const copiedLink = ref(false);
const posterOpen = ref(false);

// FEAT-SHARE1:码为空四入口仍拒绝操作，不产出空码链接。
function guardCode(): boolean {
  if (referralCode.value) return true;
  toast.info(t.value.share.noCodeYet);
  return false;
}
function guardLink(): string {
  const link = buildShareLink(referralCode.value);
  if (!link) notifyUnavailableShareLink();
  return link;
}

async function copyCode() {
  if (!guardCode()) return;
  const ok = await copyText(referralCode.value);
  if (!ok) {
    // 异常3:剪贴板失败禁误报成功态。
    toast.info(t.value.share.copyFailed);
    return;
  }
  copiedCode.value = true;
  // BUG 171:按钮的 :aria-label 是静态名称,只把按钮文字换成「已复制!」读屏不播报
  // (名称来自 aria-label,文字变化被盖住)。可感知反馈走 toast —— 宿主 .nx-toast-host
  // 是 role=status + aria-live=polite,与 share-poster-sheet 的复制反馈同源。
  toast.success(t.value.team.inviteCodeCopied);
  // 🔴 复制邀请码**不是分享**(zentao #199)。
  //   此前这里上报 channel="code" 的分享事件,服务端据此消费 invite_friend 任务;
  //   任务校验一旦失败,用户会在「邀请码已复制」之后又看到「分享已发出,但服务端暂时
  //   无法验证任务,未发放奖励」—— 他并没有分享任何东西。复制与分享的埋点必须隔离:
  //   只有真正把内容发到某个渠道(见 lib/share.ts 的 activateChannel)才算分享。
  setTimeout(() => (copiedCode.value = false), 1500);
}
async function copyLink() {
  if (!guardCode()) return;
  const link = guardLink();
  if (!link) return;
  const ok = await copyText(link);
  if (!ok) {
    toast.info(t.value.share.copyFailed);
    return;
  }
  copiedLink.value = true;
  toast.success(t.value.team.inviteLinkCopied);
  // 同上:复制链接只是把文本放进剪贴板,不构成分享事件。
  setTimeout(() => (copiedLink.value = false), 1500);
}
const shareReady = computed(() => !!buildShareLink(referralCode.value));
const props = defineProps<{ shareWaitText?: string }>();
const codeWaitText = computed(() => referralCode.value || !rewards.error ? "" : rewards.codeReadDenied ? t.value.rewards.readDenied
  : rewards.transientFailure ? t.value.share.codeRetrying : "");
const waitLine = computed(() => codeWaitText.value || props.shareWaitText || "");
// A refused reward read: the amount shows —, so the card says why and gives the next step, with or without a code.
const codeDenied = computed(() => rewards.error && rewards.codeReadDenied);
function openSupport() { navTo('/pages/me/support'); }
function openPoster() {
  if (!guardCode() || !guardLink()) return;
  posterOpen.value = true;
}
// Other invitation entries (rank, quota, leaderboard, referral campaign) open the poster.
const inviteSheetOpen = computed(() => detailOpen.value || posterOpen.value);
defineExpose({ openPoster, inviteSheetOpen, shareReady });


let visible = false;
const cardVisible = ref(false);
function ensureReward() {
  if (protectedReadReady(app.accountKey)) void rewards.ensure();
}
useBoundAccountRead({
  visible: cardVisible,
  scopeKey: () => locale.code,
  perVisit: true,
  read: () => rewards.ensure(),
});
// The share link needs the public share config; nothing else on the page loads it.
onShow(()=>{visible = true; cardVisible.value = true; void useConfig().ensureLoaded();});
onHide(()=>{visible = false; cardVisible.value = false;});
const stopRuntimeRefresh=subscribeRuntimeRevision(scope=>{
  if(!isProductCatalogDisplayCurrent(scope)){rewardPresentation.value=null;rewardRead.value=null;}
  if(remoteApiEnabled && visible)ensureReward();
});
onUnmounted(stopRuntimeRefresh);
</script>
<style scoped>
.invite-card__code-result { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; margin-top: 4px; color: var(--v5-warning-ink); }
.invite-card__code-result > .nx-retained__icon { flex: none; }
.invite-card__code-result > .invite-card__code-wait { flex: 1 1 120px; margin-top: 0; color: var(--v5-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.invite-card__support { flex: none; min-height: 44px; }
.invite-card__code-wait { display: block; margin-top: 4px; color: var(--v5-ink-3); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; }
.invite-card__descriptions > .invite-card__retained.is-active { display: flex; align-items: flex-start; gap: 8px; margin-top: 0; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.invite-card__descriptions > .invite-card__retained.is-active > .nx-retained__icon { flex: none; margin-top: 2px; }
/* The team page's focal card: tinted brand (it used to come from a corner glow), with the soft edge in both themes. */
.invite-card { --nx-tint: var(--v5-brand); --nx-tint-edge-light: var(--ui-tint-edge-soft); --nx-tint-edge-dark: var(--ui-tint-edge-soft); position: relative; overflow: hidden; display: flex; flex-direction: column; gap: var(--v5-space-4); padding: var(--v5-space-5); border-radius: 28px; }
.invite-card__art { position: absolute; top: 6px; right: -8px; width: 150px; pointer-events: none; }
.invite-card__art :deep(.team-art) { width: 100%; height: auto; aspect-ratio: 4 / 3; }
/* The two secondary entries sit above the title as card text links (03 §3.1 P-67 .nx-card-link: 13/18, 500, ink-3 with a
   chevron, no pill); the shared class gives the 44px hit area. */
.invite-card__header { position: relative; display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 12px; margin-top: -8px; }
.invite-card__title { min-width: 0; max-width: 62%; font: 600 17px/24px var(--font-v5); overflow-wrap: break-word; }
.invite-card__header-actions { display: flex; align-items: center; gap: var(--v5-space-4); min-height: 44px; }
.invite-card__history,.invite-card__rules { white-space: nowrap; }
.nx-invite-body { display: flex; flex-direction: column; gap: var(--v5-space-4); margin-top: -12px; }
.invite-card__reward { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: var(--v5-space-1); max-width: 62%; }
.invite-card__reward-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; max-width: 100%; }
.invite-card__amount { font: 600 40px/44px var(--font-amount); letter-spacing: -.03em; font-variant-numeric: tabular-nums; color: var(--v5-brand); }
.invite-card__unit { font: 600 16px/20px var(--font-metric); color: var(--v5-brand); }
.invite-card__descriptions { display: grid; align-self: stretch; min-height: 18px; }
.invite-card__description { grid-area: 1 / 1; display: none; visibility: hidden; font: 400 12px/1.5 var(--font-v5); color: var(--v5-ink-3); overflow-wrap: break-word; }
.invite-card__description:first-child { display: block; }
.invite-card__description.is-active { display: block; visibility: visible; }
.invite-card__description > text { display: block; }
.invite-card__code { display: flex; align-items: center; gap: var(--ui-space-inline); min-height: 48px; padding: 0 var(--v5-space-1) 0 var(--v5-space-4); border-radius: 16px; background: rgba(255,255,255,.04); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--nx-tint) 18%, rgba(255,255,255,.04)); }
/* The code box takes the card's hue instead of surface-2: a light veil over the tint and a hue hairline. */
:global([data-theme="light"] .invite-card__code) { background: rgba(255,255,255,.62); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--nx-tint) 16%, transparent); }
.invite-card__code-label { flex: none; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.invite-card__code-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 600 17px/22px var(--font-metric); letter-spacing: 2px; }
.invite-card__copy { flex: none; display: flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; color: var(--v5-brand); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); cursor: pointer; }
/* The footer's actions sit right with the shared gap; only the first takes the auto margin, so both stay together. The labels
   stay on one line; when both do not fit (uz) the row wraps and the second goes under the first, still right-aligned. */
.invite-card__actions { justify-content: flex-end; }
.invite-card__actions > .invite-card__action { min-height: 44px; }
.invite-card__actions > .invite-card__action + .invite-card__action { margin-left: 0; }
.invite-card__actions > .invite-card__action > text { white-space: nowrap; }
.invite-card__copy[aria-disabled='true'] { cursor: default; opacity: .5; }
.invite-card [tabindex='0']:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
.invite-card__action:active,.invite-card__copy:active { opacity: .75; }
</style>
