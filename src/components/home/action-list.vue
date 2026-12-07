<template>
  <NxSection v-if="initialPending || rows.length" :title="copy.tasks" :meta="initialPending ? undefined : String(rows.length)" :action="!initialPending && rows.length > 3 ? (expanded ? detailCopy.collapse : copy.all) : undefined" @action="expanded = !expanded" data-home-section="actions">
    <NxListGroup>
      <view v-if="initialPending" class="home-actions-skeleton" role="status" aria-busy="true" :aria-label="t.coreReview.loadingActions"><view v-for="n in 3" :key="n"><view /><view /></view></view>
      <template v-else><HomeActionRowView v-for="row in shown" :key="row.key" :row="row" @open="navTo(row.href)" /></template>
    </NxListGroup>
  </NxSection>
</template>
<script setup lang="ts">
import { runPassiveTabRead, invalidatePassiveTabRead, passiveTabReadScope } from "@/lib/passive-tab-read";
import { useDataVisibility } from "@/store/data-visibility";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onShow, onHide } from '@/composables/use-tab-page-lifecycle';
import { useAutoRecovery } from '@/composables/use-auto-recovery';
import { useApp } from '@/store/app';
import { useSession } from '@/store/session';
import { useQuest } from '@/store/quest';
import { useOrders } from '@/store/orders';
import { useVoucher } from '@/store/voucher';
import { useConfig } from '@/store/config';
import { accountApi, apiClient, remoteApiEnabled } from '@/api/runtime';
import { isTransientReadFailure } from '@/lib/remote-read-failure';
import { captureRuntimeRevision, isCurrentRuntimeRevision, subscribeRuntimeRevision } from '@/api/order-api';
import { protectedReadReady } from '@/lib/protected-read-ready';
import { foregroundReadAllowed } from '@/lib/foreground-read';
import { hasNativePhoneRuntime } from '@/lib/native-phone-runtime';
import { navTo } from '@/lib/route';
import { fmt } from '@/i18n/format';
import { useT } from '@/i18n/use-t';
import { useAuditUiCopy } from '@/i18n/audit-ui';
import { homeActionsCopy } from '@/i18n/home-actions';
import { useLocaleStore } from '@/store/locale';
import { useNow } from '@/composables/use-now';
import { formatAmount } from '@/lib/amount-display';
import { homeTaskSummary } from './home-task-summary';
import NxSection from '@/components/ui/nx-section.vue';
import NxListGroup from '@/components/ui/nx-list-group.vue';
import HomeActionRowView, { type HomeActionRow } from './home-action-row.vue';
import { uiLocale } from "@/i18n";
const visibility = useDataVisibility();
const app = useApp(), session = useSession(), quest = useQuest(), orders = useOrders(), voucher = useVoucher(), config = useConfig(), copy = useAuditUiCopy();
const expanded = ref(false), securityNeedsAction = ref(false);
const t = useT(), initialPending = ref(remoteApiEnabled);
const locale = useLocaleStore(), now = useNow();
const detailCopy = computed(() => homeActionsCopy[uiLocale(locale.code)]);
const visible = ref(true);
let generation = 0;
let securityGeneration = 0;
const securityReadRetryable = ref(false);
const securityRetryNotBefore = () => apiClient.readCooldownUntil?.('/api/app/security') ?? 0;
// A web sign-in or the user stopped the phone bound to this installation; offer it back only while a slot is free.
const phoneStopped = computed(() => {
  const phones = app.visibleDevices.filter(device => device.kind === 'phone');
  return app.remoteFleetHasSnapshot && phones.some(device => device.id === app.nativeBoundPhoneId)
    && phones.every(device => device.activatedAt === null && !device.activationUnconfirmed)
    && app.remoteSlotsUsed !== null && app.remoteSlotsUsed < app.slotCap;
});
const rows = computed<HomeActionRow[]>(() => {
  const list: HomeActionRow[] = [];
  if (remoteApiEnabled && hasNativePhoneRuntime() && app.accountKey !== 'default' && !app.deviceControlRestricted) {
    if (app.remotePhoneBindingInvalid || !session.isCurrentDeviceCalibrated(app.accountKey)) list.push({ key:'phone', title:copy.value.bind, subtitle:detailCopy.value.bindHint, action:copy.value.bindAction, href:'/pages/onboarding/connect?mode=recalibrate' });
    else if (phoneStopped.value) list.push({ key:'phone', title:detailCopy.value.reactivate, subtitle:detailCopy.value.reactivateHint, action:detailCopy.value.reactivateAction, href:'/pages/onboarding/connect?mode=recalibrate' });
  }
  const task = quest.remoteStatus === 'ready' ? homeTaskSummary({ quests: quest.remoteQuests, dayOneRequiredTaskCount: quest.dayOneRequiredTaskCount, dayOneSnapshotStatus: quest.dayOneSnapshotStatus, dayOneRewardNex: quest.dayOneRewardNex }, now.value * 1000, config.isEnabled('stakingVisible')) : null;
  if (config.isEnabled('homeNewcomerTasksEnabled') && task) list.push({ key:'quest', title:copy.value.newcomer, href:'/pages/missions/missions', progress:{ done:task.done, total:task.total }, progressLabel:task.total ? fmt(copy.value.questProgress,{done:task.done!,total:task.total}) : detailCopy.value.viewTasks, subtitle:detailCopy.value.viewTasks, reward:task.reward ? formatAmount(task.reward).replace(/\.00$/, '') : undefined, rewardLabel:task.claimable ? detailCopy.value.claimReward : detailCopy.value.completeReward, remaining:task.remainingHours !== null ? fmt(detailCopy.value.hours,{n:task.remainingHours}) : task.remainingMinutes !== null ? fmt(detailCopy.value.minutes,{n:task.remainingMinutes}) : undefined });
  const unpaid = orders.remoteListAsOf !== null && !orders.remoteListDenied ? orders.visibleOrders.filter(order => order.status === 'placed' || order.status === 'payment_failed') : [];
  if (unpaid.length) list.push({ key:'orders', title:copy.value.unpaid, subtitle:fmt(copy.value.orders,{n:visibility.mask(unpaid.length)}), tone:'attention', href:'/pages/store/orders?from=me&status=pending' });
  if (securityNeedsAction.value) list.push({ key:'security', title:copy.value.security, subtitle:copy.value.securityHint, href:'/pages/me/security' });
  const priority = ['phone', 'orders', 'quest', 'security'];
  return list.sort((a, b) => priority.indexOf(a.key) - priority.indexOf(b.key));
});
const shown = computed(() => expanded.value ? rows.value : rows.value.slice(0,3));
const canReadOrders = () => remoteApiEnabled && visible.value && protectedReadReady(orders.currentAccountKey()) && foregroundReadAllowed();
async function refreshOrderActions(recoverDenied = false) {
  if (!canReadOrders()) return false;
  const runtime = captureRuntimeRevision();
  const batch = await orders.refreshRemote({ recoverDenied });
  return visible.value && isCurrentRuntimeRevision(runtime) && !!batch?.isCurrent();
}
function refreshOrderActionsPassively() {
  if (!canReadOrders() || orders.remoteListFailed || orders.remoteListDenied) return;
  return runPassiveTabRead('orders', () => orders.refreshRemote());
}
const orderRecovery = useAutoRecovery({
  active: () => remoteApiEnabled && visible.value,
  failed: () => orders.remoteListFailed,
  retry: refreshOrderActions,
  retryNotBefore: orders.listRetryNotBefore,
  pullManagedByPage: true,
  eventRead: true,
});

async function refreshSecurity(fresh = false) {
  if (!canReadOrders() || Date.now() < securityRetryNotBefore()) return;
  const request = ++securityGeneration;
  const scope = passiveTabReadScope(false);
  const current = () => visible.value && request === securityGeneration && scope === passiveTabReadScope(false);
  try {
    const security = await runPassiveTabRead('security-overview', () => accountApi.securityOverview(), undefined, undefined, fresh ? 0 : undefined);
    if (!current()) return;
    securityNeedsAction.value = !security.twoFactorEnabled;
    securityReadRetryable.value = false;
  } catch (cause) {
    if (!current()) return;
    securityReadRetryable.value = isTransientReadFailure(cause);
    if (!securityReadRetryable.value) securityNeedsAction.value = false;
  }
}
useAutoRecovery({
  active: () => remoteApiEnabled && visible.value,
  failed: () => securityReadRetryable.value,
  retry: () => refreshSecurity(true),
  retryNotBefore: securityRetryNotBefore,
});

useAutoRecovery({
  active: () => remoteApiEnabled && visible.value,
  failed: () => quest.remoteReadFailed && !quest.readDenial,
  denied: () => !!quest.readDenial,
  retry: () => quest.refreshRemote(), retryOnPullOrReconnect: quest.recoverDeniedRead,
  retryNotBefore: quest.retryNotBefore,
});
async function refresh(pull = false): Promise<boolean | undefined> {
  const request = ++generation, scope = passiveTabReadScope(false);
  if (!visible.value) return;
  if (!remoteApiEnabled) { initialPending.value = false; return; }
  if (!protectedReadReady(orders.currentAccountKey())) return;
  const current = () => visible.value && request === generation && scope === passiveTabReadScope(false);
  const [orderResult] = await Promise.allSettled([
    pull ? orders.remoteListFailed ? orderRecovery.retry() : refreshOrderActions(true) : refreshOrderActionsPassively(),
    quest.remoteReadFailed ? undefined : quest.ensureRemote(), voucher.revalidateRemote(),
    securityReadRetryable.value ? undefined : refreshSecurity(pull),
  ]);
  if (!current()) return;
  initialPending.value = false;
  if (pull) return orderResult.status === 'fulfilled' && orderResult.value === true
    && !orders.remoteListDenied && !orders.remoteListError;
}
onMounted(() => void refresh());
onShow(() => { if (quest.readDenial) void quest.recoverDeniedRead(); visible.value = true; void refresh(); });
onHide(() => { visible.value = false; generation++; });
const unsubscribeOrdersRevision = subscribeRuntimeRevision(() => {
  if (!canReadOrders()) return;
  invalidatePassiveTabRead('orders');
  const binding = orders.currentAccountBindingRevision();
  void nextTick(() => {
    if (binding === orders.currentAccountBindingRevision()) void refreshOrderActionsPassively()?.catch(() => {});
  });
});
watch(foregroundReadAllowed, (allowed) => {
  if (!allowed || !canReadOrders()) return;
  if (!securityReadRetryable.value) void refreshSecurity(true);
  if (orders.remoteListDenied) void refreshOrderActions(true).catch(() => {});
  else if (!orders.remoteListAsOf) void refreshOrderActionsPassively()?.catch(() => {});
});
onUnmounted(() => { visible.value = false; generation++; unsubscribeOrdersRevision(); });
defineExpose({ refresh });
watch(() => [app.accountKey,app.accountBindingEpoch], () => {
  initialPending.value = remoteApiEnabled;
  securityNeedsAction.value = false;
  securityReadRetryable.value = false;
  expanded.value = false;
  void refresh();
});
</script>
<style scoped>
.home-actions-skeleton > view { display:flex;align-items:center;gap:12px;min-height:64px;padding:12px 16px;box-sizing:border-box; }
.home-actions-skeleton > view + view { border-top:1px solid var(--v5-border); }
.home-actions-skeleton > view > view { height:36px;width:36px;border-radius:12px;background:var(--v5-surface-2); }
.home-actions-skeleton > view > view + view { height:16px;width:65%;border-radius:8px; }
</style>
