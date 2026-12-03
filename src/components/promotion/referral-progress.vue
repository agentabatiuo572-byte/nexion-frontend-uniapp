<template>
  <text v-if="loading && listRead && !activities.length" class="referral-refresh-status" role="status" aria-live="polite">{{ t.promotion.loading }}</text>
  <view v-if="(loading && !listRead) || activities.length || earnedRecords.length || error || hasMore" class="promotion referral-progress" data-testid="referral-progress">
    <text v-if="loading && !listRead && !activities.length" class="promotion-copy" role="status">{{ t.promotion.loading }}</text>
    <view v-for="activity in activities" :key="activity.activityId" class="referral-activity referral-activity--footer nx-tint" :data-activity-id="activity.activityId">
      <view class="referral-meta">
        <NxTag v-if="deadlineText(activity)" class="referral-deadline" tone="warning" :label="deadlineText(activity)" />
        <view class="nx-card-link referral-rule-pill" role="button" tabindex="0" @click="termsActivity=activity" @keydown.enter.prevent="termsActivity=activity" @keydown.space.prevent="termsActivity=activity"><text>{{ t.promotion.rulesLink }}</text><svg class="nx-card-link__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></view>
      </view>
      <view class="referral-hero">
        <view class="referral-copy">
          <text class="referral-title">{{ localized(activity.title,locale.code) || copy.firstPurchase }}</text>
          <view class="referral-count" aria-live="polite"><text class="referral-number">{{ visibility.mask(qualifyingCount(activity.activityId)) }}</text><text class="referral-caption">{{ copy.orderUnit }}{{ locale.code === 'zh' ? '' : ' · ' }}{{ copy.firstPurchaseCount }}</text></view>
        </view>
        <view class="referral-art" aria-hidden="true"><CatalogMachineImage class="referral-gift" v-bind="referralImageProps(activity)" /><image class="referral-bow" src="/static/img/team-20261025/gift-bow.png" mode="aspectFit" /></view>
      </view>
      <view class="nx-card-footer referral-actions"><text class="nx-card-footer__note" :style="{ flexBasis: noteBasis(copy.giftRule) }">{{ copy.giftRule }}</text><view class="nx-card-action referral-progress-link" role="button" :tabindex="progressBusy[activity.activityId] || !auth.isAuthenticated ? -1 : 0" :aria-disabled="progressBusy[activity.activityId] || !auth.isAuthenticated" :aria-expanded="expandedActivity===activity.activityId" @click="showProgress(activity.activityId)" @keydown.enter.prevent="!$event.repeat && showProgress(activity.activityId)" @keydown.space.prevent="!$event.repeat && showProgress(activity.activityId)"><text>{{ copy.viewProgress }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6" /></svg></view></view>
      <!-- Progress opens as a sheet; expandedActivity stays the single source of which one is open. -->
      <NxSheet :open="expandedActivity===activity.activityId" :title="localized(activity.title,locale.code) || copy.firstPurchase" @close="expandedActivity=null">
        <view class="referral-details">
          <view class="referral-summary nx-tint">
            <view class="referral-art referral-summary__art" aria-hidden="true"><CatalogMachineImage class="referral-gift" v-bind="referralImageProps(activity)" /><image class="referral-bow" src="/static/img/team-20261025/gift-bow.png" mode="aspectFit" /></view>
            <NxTag v-if="deadlineText(activity)" class="referral-deadline" tone="warning" :label="deadlineText(activity)" />
            <view class="referral-count"><text class="referral-number">{{ visibility.mask(qualifyingCount(activity.activityId)) }}</text><text class="referral-caption">{{ copy.orderUnit }}{{ locale.code === 'zh' ? '' : ' · ' }}{{ copy.firstPurchaseCount }}</text></view>
            <text class="referral-summary__rule">{{ copy.giftRule }}</text>
          </view>
          <text class="referral-activity-title">{{ copy.myGifts }}</text>
          <RewardRows v-if="progress[activity.activityId]?.ownRewards.length" :rewards="progress[activity.activityId].ownRewards" :value-mask="visibility.hidden ? visibility.mask('') : undefined" />
          <view v-else class="referral-empty" role="status">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C6 8 5 5 7 3c2-2 5 2 5 5M12 8c6 0 7-3 5-5-2-2-5 2-5 5" /></svg>
            <text>{{ !progress[activity.activityId] ? progressBusy[activity.activityId] ? t.promotion.loading : '—' : copy.noRewardRecords }}</text>
          </view>
          <view class="referral-rule-link" role="button" tabindex="0" @click="termsActivity=activity" @keydown.enter.prevent="termsActivity=activity" @keydown.space.prevent="termsActivity=activity"><text>{{ t.promotion.rulesLink }}</text><NxIcon name="chevron-right" /></view>
          <NxButton class="referral-share" variant="primary" :label="copy.inviteFriends" :disabled="!shareReady" :aria-describedby="inviteWaitText ? 'referral-share-wait' : undefined" @click="share" />
          <!-- Why 邀请好友 is grey, one line under it (03 §3.1): the invite code read refused, retrying, or still on its way. -->
          <text v-if="inviteWaitText" id="referral-share-wait" class="referral-share-wait" role="status">{{ inviteWaitText }}</text>
          <!-- A refused invite code read also gives its next step under the reason (R4). -->
          <NxButton v-if="inviteWaitText && !shareReady && referralRewards.codeReadDenied" class="referral-share-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="openSupport" />
        </view>
      </NxSheet>
    </view>
    <!-- Lite: phone-only offers stay hidden; previously earned rewards remain readable. -->
    <view v-for="activity in earnedRecords" :key="'records:'+activity.activityId" class="referral-activity referral-records" :data-activity-id="activity.activityId">
      <text class="referral-activity-title">{{ copy.myGifts }}</text>
      <RewardRows v-if="progress[activity.activityId]" :rewards="progress[activity.activityId].ownRewards" :value-mask="visibility.hidden ? visibility.mask('') : undefined" />
      <text v-else class="promotion-copy" role="status">{{ progressBusy[activity.activityId] ? t.promotion.loading : '—' }}</text>
    </view>
    <view v-if="error && !activities.length && !earnedRecords.length" class="referral-activity nx-tint"><text class="referral-title">{{ copy.firstPurchase }}</text><text class="referral-number">—</text></view>
    <NxButton v-if="hasMore" class="referral-cta referral-more" size="medium" :busy="loading" :label="t.promotion.more" icon="arrow-right" @click="loadActivities(false)"><text>{{ t.promotion.more }}</text></NxButton>
    <PromotionTerms audience="inviter" :open="!!termsActivity" :title="localized(termsActivity?.title,locale.code)" :terms="termsActivity ? promotionTermsText(termsActivity,t.promotion,locale.code) : ''" :rules="termsActivity ? promotionTermsRules(termsActivity,t.promotion,id=>landingProductName(termsActivity!,id,locale.code),locale.code) : []" :disclosures="promotionDisclosures(termsActivity)" @close="termsActivity=null" />
  </view>
</template>
<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import { navTo } from "@/lib/route";
import { toast } from "@/store/ui";
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from "@/lib/remote-read-failure";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { runPassiveTabRead, invalidatePassiveTabRead, passiveTabReadScope } from "@/lib/passive-tab-read";
import{computed,ref,watch,onBeforeUnmount}from'vue';import{promotionApi,remoteApiEnabled,sessionVault}from'@/api/runtime';import type{PublicPromotion,ReferralProgress}from'@/api/promotion-contracts';import{useApp}from'@/store/app';import{useAuth}from'@/store/auth';import{useT}from'@/i18n/use-t';import{useLocaleStore}from'@/store/locale';import{localized}from'@/lib/promotion-display';import RewardRows from'./reward-rows.vue';
import { onHide,onShow } from '@/composables/use-tab-page-lifecycle';
import { useDataVisibility } from '@/store/data-visibility';
import { teamRedesignCopy } from '@/i18n/team-redesign';
import { uiLocale } from '@/i18n';
import { useReferralReward } from '@/store/referral-reward';
import { formatDayMonth } from '@/lib/display-date';
import NxButton from '@/components/ui/nx-button.vue';
import NxTag from '@/components/ui/nx-tag.vue';
import PromotionTerms from './promotion-terms.vue';
import NxSheet from '@/components/ui/nx-sheet.vue';
import { isPromotionActive,promotionDisclosures } from '@/lib/promotion-entry';
import { landingProductName,promotionTermsRules,promotionTermsText } from '@/lib/promotion-landing';
import { litePromotion } from '@/lib/promotion-landing';
import CatalogMachineImage from '@/components/catalog-machine-image.vue';
import { promotionMachineSlots } from '@/components/catalog-machine-image';
import { getProduct } from '@/mock/products';
import { productCatalogState,refreshProductCatalog,revalidateProductCatalog } from '@/store/product-catalog';
const props = defineProps<{ shareReady: boolean }>();
function share() { if (props.shareReady) emit('share'); }
const emit=defineEmits<{(e:'share'):void}>(),t=useT(),app=useApp(),auth=useAuth(),locale=useLocaleStore();const activities=ref<PublicPromotion[]>([]),progress=ref<Record<string,ReferralProgress>>({}),loading=ref(false),error=ref(false),hasMore=ref(false),listRead=ref(false);let cursor:string|null=null,generation=0,alive=true,visible=true;
const visibility=useDataVisibility();
const copy=computed(()=>teamRedesignCopy(locale.code)),expandedActivity=ref<string|null>(null);
const termsActivity=ref<PublicPromotion|null>(null);
const recordActivities=ref<PublicPromotion[]>([]);
// A failed first read has no records to show yet, so its section carries the error and a retry instead.
const earnedRecords=computed(()=>recordActivities.value.filter(p=>progress.value[p.activityId]?.ownRewards.length||(!progress.value[p.activityId]&&progressErrors.value[p.activityId])));
const referralRewards=useReferralReward();
const inviteWaitText=computed(()=>props.shareReady ? '' : referralRewards.codeReadDenied ? t.value.rewards.readDenied
  : referralRewards.transientFailure ? t.value.share.codeRetrying : referralRewards.loading ? t.value.share.noCodeYet : t.value.share.linkUnavailable);
function openSupport() { expandedActivity.value = null; navTo('/pages/me/support'); }
const inviteSheetOpen = computed(() => !!expandedActivity.value || !!termsActivity.value);
defineExpose({ inviteSheetOpen });
// A short end-date chip from the activity's own window.
const deadlineCopy={zh:'{date} 截止',en:'Ends {date}',vi:'Hết hạn {date}',id:'Berakhir {date}',ms:'Tamat {date}',fil:'Hanggang {date}',ru:'До {date}',kk:'Аяқталуы: {date}',uz:'Tugaydi: {date}'};
function deadlineText(activity:PublicPromotion){const end=new Date(activity.endsAt);if(Number.isNaN(end.getTime()))return'';return deadlineCopy[uiLocale(locale.code)].replace('{date}',formatDayMonth(end.getMonth()+1,end.getDate(),locale.code));}
const progressBusy=ref<Record<string,boolean>>({}),progressErrors=ref<Record<string,boolean>>({});
const activityDenial = ref<unknown>(), progressDenials = ref<Record<string, unknown>>({});
const imageRefresh=ref<Record<string,number>>({});
let activityRetryAt = 0;
let progressRetryAt: Record<string, number> = {};
let progressTimer:ReturnType<typeof setInterval>|undefined;
function stopProgressUpdates(){if(progressTimer!==undefined)clearInterval(progressTimer);progressTimer=undefined;}
function startProgressUpdates(){
  stopProgressUpdates();
  if(!visible||!auth.isAuthenticated||!remoteApiEnabled)return;
  progressTimer=setInterval(()=>{
    if(!visible||loading.value||(typeof document!=='undefined'&&document.hidden))return;
    for(const activity of [...activities.value,...recordActivities.value]){if(!progressDenials.value[activity.activityId])void loadProgress(activity.activityId);}
  },30_000);
}
function referralImageProps(activity:PublicPromotion){
  const slot=promotionMachineSlots(activity).find(item=>item.role==='purchase');
  void productCatalogState.revision;
  const readable=productCatalogState.status==='ready'||(productCatalogState.status==='loading'&&productCatalogState.serverCanonical);
  return {sku:slot?.sku,imageUrl:auth.isAuthenticated&&readable&&slot?getProduct(slot.sku)?.imageUrl:undefined,
    scopeKey:activity.activityId+':purchase',refreshKey:JSON.stringify([activity.version,imageRefresh.value[activity.activityId]])};
}
function qualifyingCount(id:string){return progress.value[id]?.qualifyingOrders??'—';}
function showProgress(id:string){if(!visible||progressBusy.value[id]||!auth.isAuthenticated)return;expandedActivity.value=expandedActivity.value===id?null:id;if(expandedActivity.value)void loadProgress(id,true);}
function currentRead(){const request=generation,account=app.accountKey,epoch=app.accountBindingEpoch,authenticated=auth.isAuthenticated,language=locale.code,readScope=passiveTabReadScope(false);return()=>alive&&visible&&request===generation&&account===app.accountKey&&epoch===app.accountBindingEpoch&&authenticated===auth.isAuthenticated&&language===locale.code&&readScope===passiveTabReadScope(false);}
function clearRead(preserveExpanded=true){
  generation++;activities.value=[];recordActivities.value=[];progress.value={};progressBusy.value={};progressErrors.value={};activityDenial.value=undefined;progressDenials.value={};imageRefresh.value={};termsActivity.value=null;
  if(!preserveExpanded)expandedActivity.value=null;
  cursor=null;hasMore.value=false;error.value=false;loading.value=false;listRead.value=false;activityRetryAt=0;progressRetryAt={};
}
async function loadActivities(reset=false,passive=false,allowDenied=false){
  if(!visible||!remoteApiEnabled||loading.value)return;
  if(reset&&activityDenial.value&&!allowDenied)return;
  if (Date.now() < activityRetryAt) { if (!reset) toast.error(t.value.promotion.error); return; }
  if(reset){generation++;progressBusy.value={};termsActivity.value=null;}
  const current=currentRead();loading.value=true;
  const catalogRead=reset&&auth.isAuthenticated&&sessionVault.read()
    ?passive?revalidateProductCatalog():refreshProductCatalog(productCatalogState.status!=='loading'):Promise.resolve();
  try{
    const query={cursor:reset?null:cursor,limit:20},authenticated=auth.isAuthenticated;
    const read=()=>promotionApi.list(query,authenticated);
    const list=passive?runPassiveTabRead('promotion-list',read,{...query,authenticated}):(invalidatePassiveTabRead('promotion-list'),read());
    const [page]=await Promise.all([list,catalogRead]);if(!current())return;
    listRead.value=true;error.value=false;activityDenial.value=undefined;activityRetryAt=0;
    const returnedIds=new Set(page.items.map(p=>p.activityId));
    const previous=reset?[]:activities.value.filter(p=>!returnedIds.has(p.activityId));
    const previousRecords=reset?[]:recordActivities.value.filter(p=>!returnedIds.has(p.activityId));
    const referrals=page.items.filter(p=>p.template==='DIRECT_REFERRAL'&&isPromotionActive(p));
    const unique=(list:PublicPromotion[])=>[...new Map(list.map(activity=>[activity.activityId,activity])).values()];
    activities.value=unique([...previous,...referrals.flatMap(p=>litePromotion(p)??[])]);
    recordActivities.value=unique([...previousRecords,...referrals.filter(p=>!litePromotion(p))]);
    cursor=page.nextCursor;hasMore.value=page.hasMore;
    if(expandedActivity.value&&!activities.value.some(p=>p.activityId===expandedActivity.value)&&!hasMore.value)expandedActivity.value=null;
    const ids=new Set([...activities.value,...recordActivities.value].map(p=>p.activityId));
    progress.value=Object.fromEntries(Object.entries(progress.value).filter(([id])=>ids.has(id)));
    progressErrors.value=Object.fromEntries(Object.entries(progressErrors.value).filter(([id])=>ids.has(id)));
    progressDenials.value=Object.fromEntries(Object.entries(progressDenials.value).filter(([id])=>ids.has(id)));
    if(auth.isAuthenticated)await Promise.all([...activities.value,...recordActivities.value].map(p=>loadProgress(p.activityId,false,passive,allowDenied)));
  } catch (cause) {
    if (current()) {
      activityRetryAt = readRateLimitDeadline(cause);
      if (reset) {
        if (isReadAuthorizationDenial(cause)) activityDenial.value = cause;
        if (activityDenial.value || !isTransientReadFailure(cause)) { activities.value = []; recordActivities.value = []; progress.value = {}; }
        error.value = true;
      } else toast.error(isReadAuthorizationDenial(cause) ? (geoPolicyUserMessage(cause, t.value.geoPolicyShort) || t.value.rewards.readDeniedShort) : t.value.promotion.error);
    }
  } finally { if (current()) loading.value = false; }
}
async function loadProgress(id:string,refreshImage=false,passive=false,allowDenied=false){
  if(!visible||!auth.isAuthenticated||!sessionVault.read()||progressBusy.value[id]||(progressDenials.value[id]&&!allowDenied)||Date.now()<(progressRetryAt[id]??0))return;
  const current=currentRead();progressBusy.value={...progressBusy.value,[id]:true};
  if(refreshImage||progressErrors.value[id])imageRefresh.value={...imageRefresh.value,[id]:(imageRefresh.value[id]??0)+1};
  try{const read=()=>promotionApi.referral(id);const result=await(passive?runPassiveTabRead('promotion-referral',read,{id}):(invalidatePassiveTabRead('promotion-referral'),read()));if(current()){progress.value={...progress.value,[id]:result};progressErrors.value={...progressErrors.value,[id]:false};const rest={...progressDenials.value};delete rest[id];progressDenials.value=rest;delete progressRetryAt[id];}}
  catch(cause){if(current()){progressRetryAt[id]=readRateLimitDeadline(cause);if(isReadAuthorizationDenial(cause))progressDenials.value={...progressDenials.value,[id]:cause};if(progressDenials.value[id]||!isTransientReadFailure(cause)){const rest={...progress.value};delete rest[id];progress.value=rest;}progressErrors.value={...progressErrors.value,[id]:true};}}
  finally{if(current())progressBusy.value={...progressBusy.value,[id]:false};}
}
const readIdentity=()=>[app.accountKey,app.accountBindingEpoch,auth.isAuthenticated,locale.code];
watch(readIdentity,()=>{clearRead(false);startProgressUpdates();},{immediate:true,flush:'sync'});
// Clear private data immediately, then read after account hydration finishes the shared scope.
watch(readIdentity,()=>{if(visible)void loadActivities(true,true);},{immediate:true});
onShow(()=>{visible=true;startProgressUpdates();void loadActivities(true,true);});
onHide(()=>{visible=false;stopProgressUpdates();generation++;progressBusy.value={};loading.value=false;termsActivity.value=null;});
onBeforeUnmount(()=>{alive=false;visible=false;stopProgressUpdates();generation++;});
useAutoRecovery({
  failed: () => remoteApiEnabled && error.value && !loading.value && !activityDenial.value,
  denied: () => remoteApiEnabled && !loading.value && !!activityDenial.value,
  retry: () => loadActivities(true),
  retryOnPullOrReconnect: () => loadActivities(true, false, true),
  retryNotBefore: () => activityRetryAt,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && auth.isAuthenticated && !loading.value && Object.keys(progressErrors.value).some(id => progressErrors.value[id] && !progressDenials.value[id] && !progressBusy.value[id]),
  denied: () => remoteApiEnabled && auth.isAuthenticated && !loading.value && Object.keys(progressDenials.value).some(id => !!progressDenials.value[id] && !progressBusy.value[id]),
  retry: () => Promise.all(Object.keys(progressErrors.value).filter(id => progressErrors.value[id] && !progressDenials.value[id] && !progressBusy.value[id]).map(id => loadProgress(id, true))),
  retryOnPullOrReconnect: () => Promise.all(Object.keys(progressErrors.value).filter(id => progressErrors.value[id] && !progressBusy.value[id]).map(id => loadProgress(id, true, false, true))),
  retryNotBefore: () => Math.min(...Object.keys(progressErrors.value).filter(id => progressErrors.value[id] && !progressDenials.value[id]).map(id => progressRetryAt[id] ?? 0)),
  repeatMs: 30_000, repeatWhile: () => inviteSheetOpen.value,
});
// Footer rule (shared-layout-classes.md): the note stays beside the action while it fits in two lines.
// Its flex-basis is about half its own one-line width (CJK about 1em, other scripts about 0.55em per character),
// so the row wraps, putting the action at the bottom-right, only when the note would need a third line.
function noteBasis(text: string): string {
  let em = 0;
  for (const ch of text) em += /[\u3000-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.55;
  return `${(em / 2).toFixed(1)}em`;
}
</script>
<style src="./promotion.css"></style>
<style scoped>
.referral-share-support { display: flex; width: fit-content; margin: 0 auto; }
.referral-share-wait { display: block; margin-top: 8px; text-align: center; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.referral-progress { min-width: 0; }
.referral-refresh-status { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
/* Both cards keep their original brand-2 hue as a tinted solid with its shared rim (01 §1.1.2). */
.referral-activity { --nx-tint: var(--v5-brand-2); position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 14px; padding: var(--v5-space-5); border-radius: 28px; }
/* Earned records are data, not a running campaign: a plain card, so only the campaign carries the tint (04 §4.3). */
.referral-records { background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
.referral-activity + .referral-activity { margin-top: var(--ui-space-inset); }
.referral-hero { position: relative; display: flex; align-items: center; min-height: 84px; margin-top: -4px; }
.referral-meta { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: var(--v5-space-2); min-height: 24px; }
/* Remaining days: the shared tag the activity cards use (04.2, 03 §3.8). */
.referral-deadline { flex: none; }
.referral-rule-pill { margin-left: auto; }
.referral-copy { position: relative; z-index: 1; flex: 1; min-width: 0; }
.referral-title { display: block; max-width: 60%; font: 600 17px/24px var(--font-v5); overflow-wrap: break-word; }
.referral-count { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin-top: var(--v5-space-1); }
.referral-number { color: var(--v5-brand-2-ink); font: 500 40px/44px var(--font-metric); font-variant-numeric: tabular-nums; overflow-wrap: break-word; }
.referral-unit { font: 500 14px/1.4 var(--font-v5); }
.referral-caption { color: var(--v5-ink-2); font: 400 13px/18px var(--font-v5); }
.referral-art { position: absolute; top: -40px; right: -16px; width: 150px; height: 150px; pointer-events: none; }
.referral-gift { position: absolute; inset: 0; width: 100%; height: 100%; }
/* A fixed bow over the configured machine (P-67): the machine follows the activity, the bow marks it as a gift. */
.referral-bow { position: absolute; left: 56%; top: 36%; width: 40%; height: 34%; pointer-events: none; }
/* Note and action stay side by side while the note fits in two lines; otherwise the note takes the full width and the action drops to the bottom-right. */
/* The divider sits 20px from the content above and the text below, the card's own inset (14px gap + 6px). */
.referral-actions { position: relative; z-index: 1; flex-wrap: wrap; row-gap: 8px; margin-top: 6px; padding-top: var(--v5-space-5); }
.referral-actions > .nx-card-footer__note { flex: 1 1 auto; overflow-wrap: break-word; }
.referral-actions > .referral-progress-link { margin-left: auto; white-space: nowrap; }
.referral-details { display: flex; flex-direction: column; gap: var(--v5-space-2); }
.referral-summary { --nx-tint: var(--v5-brand-2); position: relative; overflow: hidden; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-height: 132px; box-sizing: border-box; padding: var(--v5-space-4); border-radius: 20px; }
.referral-share { margin-top: var(--v5-space-2); box-shadow: 0 8px 24px color-mix(in srgb, var(--v5-brand) 30%, transparent); }
.referral-summary__art { top: -6px; right: -10px; width: 132px; height: 132px; }
.referral-summary > .referral-count { position: relative; margin-top: auto; }
.referral-summary__rule { position: relative; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.referral-details > .referral-rule-link { min-height: 48px; margin-top: 4px; border-top: 1px solid var(--v5-border); color: var(--v5-ink-2); font: 400 14px/20px var(--font-v5); }
.referral-activity-title { display: block; margin-top: var(--v5-space-2); font: 600 14px/20px var(--font-v5); }
.referral-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 0 12px; color: var(--v5-ink-3); font-size: var(--ui-type-list-subtitle); }
.referral-details > .referral-cta { margin-top: var(--ui-space-inline); }
.referral-retry { width: auto; }
.referral-recovery { margin-top: var(--ui-space-inline); }
.referral-more { margin-top: var(--ui-space-inset); }
.referral-rule-link { display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;margin-top:8px;color:var(--v5-ink-3);font:400 12px/1.5 var(--font-v5); }
.referral-rule-link:focus-visible { outline:2px solid var(--v5-brand);outline-offset:2px; }
@media(max-width:350px) { .referral-art { flex-basis: 110px; height: 110px; } }
</style>
