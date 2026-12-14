<!-- Home "My devices" (P-62 design B): slot ring, a collapsed dock of device avatars, and an expandable reel without job progress. -->
<template>
  <view ref="loopRef" class="hf-section" :class="{ 'nx-loops-paused': !loops.running.value }" data-home-section="fleet">
    <view class="hf-head">
      <view class="hf-title"><text class="hf-title__text" role="heading" aria-level="2">{{ t.home.myDevicesTitle }}</text><SlotRing /></view>
      <NxButton class="hf-manage" :label="t.home.fleetManage" variant="link" size="medium" @click="goManage"><text>{{ t.home.fleetManage }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></NxButton>
    </view>


    <DeviceSlotReplacementStatus class="hf-replacement" />
    <view v-if="!fleet.fleetVisible.value" class="hf-dock" role="status" :aria-busy="app.remoteFleetStatus === 'loading'">
      <view class="hf-avatars" aria-hidden="true"><view v-for="n in app.slotCap" :key="n" class="hf-av hf-av--loading" /></view>
      <text class="hf-dock__sub">{{ app.remoteFleetStatus === 'error' ? '—' : copy.fleetLoading }}</text>
    </view>
    <view v-else-if="!fleet.occupied.value.length && !fleet.slots.value.some((slot) => slot.kind === 'pending')" class="hf-dock hf-dock--action" role="button" tabindex="0" :aria-label="`${t.earn.addDevice}, ${freeSlotsText}`" @click="addDevice">
      <view class="hf-avatars" aria-hidden="true"><view v-for="(slot, i) in fleet.slots.value" :key="i" class="hf-av" :class="slot.kind === 'reserved' ? 'hf-av--reserved' : 'hf-av--empty'" :style="{ '--i': i }"><view v-if="slot.kind === 'reserved'" class="hf-spin" /><svg v-else width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg></view></view>
      <view class="hf-summary"><text class="hf-summary__title">{{ t.earn.addDevice }}</text><text class="hf-dock__sub">{{ freeSlotsText }}</text></view>
      <view class="hf-chev hf-chev--brand nx-frosted-button" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></view>
    </view>
    <template v-else>
      <view class="hf-dock hf-dock--action" role="button" tabindex="0" :aria-expanded="expanded ? 'true' : 'false'" :aria-label="dockLabel" @click="expanded = !expanded">
        <view class="hf-avatars" aria-hidden="true">
          <view v-for="(slot, i) in fleet.slots.value" :key="slotKey(slot, i)" class="hf-av" :class="avatarClass(slot)" :style="{ '--i': i, zIndex: fleet.slots.value.length - i }">
            <DeviceArt v-if="slot.kind === 'device'" class="hf-av__art" :device="slot.device" />
            <DeviceArt v-else-if="slot.kind === 'trial'" class="hf-av__art" :src="trialArt" />
            <view v-else-if="slot.kind === 'reserved'" class="hf-spin" />
            <svg v-else-if="slot.kind === 'empty'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            <view v-if="slot.kind === 'device' || slot.kind === 'trial'" class="hf-av__led" :class="{ 'nx-online-dot': slotOnline(slot) }" />
          </view>
        </view>
        <view class="hf-summary"><text class="hf-summary__title">{{ onlineText }}</text><text class="hf-dock__sub">{{ jobsText }}</text></view>
        <view class="hf-chev nx-frosted-button" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'" /></svg></view>
      </view>
      <view v-if="expanded" class="hf-reel">
        <LoopScope v-for="(slot, i) in fleet.occupied.value" :key="slotKey(slot, i)" class="hf-reel__item" :style="{ '--i': i }">
          <FleetReelCard v-if="slot.kind === 'device' && !isGiftTrialDevice(slot.device)" :device="slot.device" :online="slotOnline(slot)" :runtime-confirmed="fleet.fleetReady.value" :tasks-confirmed="tasksReady" />
          <view
            v-else-if="isSlotGiftTrial(slot)"
            class="hf-card hf-card--gift"
            :class="{ 'hf-card--online': slotOnline(slot), 'hf-card--off': !slotOnline(slot) && !isSlotStopPending(slot) }"
            :data-device-id="slot.device.id"
            role="button"
            tabindex="0"
            :aria-label="giftReelLabel(slot)"
            @click="goDevice(slot.device.id)"
            @keydown.enter.prevent="goDevice(slot.device.id)"
            @keydown.space.prevent="goDevice(slot.device.id)"
          >
            <view class="hf-card__status">
              <view class="hf-card__dot" :class="{ 'nx-online-dot': slotOnline(slot) }" aria-hidden="true" />
              <text class="hf-card__status-text">{{ giftReelStatusText(slot) }}</text>
            </view>
            <NxSourceTag class="hf-card__badge hf-card__badge--gift" form="icon" :icon-size="13" :aria-label="t.giftTrial.sourceLabel" />
            <view class="hf-card__art"><view class="hf-card__floor" /><DeviceArt class="hf-card__image" :device="slot.device" /></view>
            <text class="hf-card__name">{{ deviceName(t, slot.device) }}</text>
            <view class="hf-card__kv"><text class="hf-card__key">{{ t.home.todayShort }}</text><text class="hf-card__mono hf-card__mono--ok">{{ giftReelTodayText(slot.device) }}</text></view>
            <view class="hf-card__kv"><text class="hf-card__key">{{ t.home.jobLabel }}</text><text class="hf-card__job" :class="{ 'hf-card__job--dim': giftReelJobText(slot) === '—' }">{{ giftReelJobText(slot) }}</text></view>
          </view>
          <view v-else class="hf-card hf-card--trial" :class="{ 'hf-card--online': slot.kind === 'trial' && slot.online }" role="button" tabindex="0" :aria-label="trialLabel" @click="goTrial">
            <view class="hf-card__status"><view class="hf-card__dot" :class="{ 'nx-online-dot': fleet.trialOnline.value }" /><text>{{ trialStatusText }}</text></view>
            <NxTag class="hf-card__badge" tone="brand">{{ trialCopy.imageBadge }}</NxTag>
            <view class="hf-card__art"><view class="hf-card__floor" /><DeviceArt class="hf-card__image" :src="trialArt" /></view>
            <text class="hf-card__name">{{ fleet.trial.deviceName.value || '—' }}</text>
            <view class="hf-card__kv"><text class="hf-card__key">{{ t.home.trialLeftShort }}</text><text class="hf-card__mono">{{ trialRemaining }}</text></view>
            <view class="hf-card__kv"><text class="hf-card__key">{{ t.home.trialCreditShort }}</text><text class="hf-card__mono">{{ trialCreditValue === null ? "—" : visibility.mask(trialCreditValue) }}<text v-if="trialCreditValue !== null" class="hf-card__unit">&nbsp;USDT</text></text></view>
          </view>
        </LoopScope>
        <view v-if="fleet.countReady.value && fleet.freeSlots.value > 0" class="hf-reel__item" :style="{ '--i': fleet.occupied.value.length }">
          <view class="hf-card hf-card--add" role="button" tabindex="0" :aria-label="`${t.earn.addDevice}, ${freeSlotsText}`" @click="addDevice">
            <view class="hf-card__plus nx-frosted-button" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg></view>
            <text class="hf-card__add-title">{{ t.earn.addDevice }}</text>
            <text class="hf-dock__sub">{{ freeSlotsText }}</text>
          </view>
        </view>
      </view>
      <view v-if="expanded" class="hf-more">
        <view class="hf-more__link" role="link" tabindex="0" @click="goEarn"><text>{{ t.home.viewJobsOnEarn }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import DeviceSlotReplacementStatus from "@/components/me/device-slot-replacement-status.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, ref } from "vue";
import { onShow } from "@/composables/use-tab-page-lifecycle";
import { useDataVisibility } from "@/store/data-visibility";
import { navTo } from "@/lib/route";
import { useT } from "@/i18n/use-t";
import { fmt, fmtMoney } from "@/i18n/format";
import { useApp } from "@/store/app";
import { remoteApiEnabled } from "@/api/runtime";
import { useAuditUiCopy } from "@/i18n/audit-ui";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import { useTrialFleetCopy } from "@/i18n/trial-fleet";
import { formatTrialCountdown } from "@/i18n/trial-lifecycle";
import { formatAmount } from "@/lib/amount-display";
import { getProductMedia } from "@/lib/product-media";
import { deviceName } from "@/lib/device-copy";
import { isGiftTrialDevice } from "@/lib/device-slot-policy";
import { deviceOnlineState } from "@/lib/hashpower";
import { useSlotActionSheet } from "@/store/slot-action-sheet";
import { useFleetSlots, type FleetSlot } from "@/composables/use-fleet-slots";
import { useLoopsInView } from "@/composables/use-loops-in-view";
import { deviceTaskRecovering, deviceTaskRunning } from "@/lib/task-progress";
import type { Device } from "@/store/types";
import NxButton from "@/components/ui/nx-button.vue";
import NxSourceTag from "@/components/ui/nx-source-tag.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import SlotRing from "@/components/slot-ring.vue";
import DeviceArt from "@/components/device-art.vue";
import LoopScope from "@/components/loop-scope.vue";
import FleetReelCard from "./fleet-reel-card.vue";

const visibility = useDataVisibility();
const t = useT();
const copy = useAuditUiCopy();
const computeCopy = useComputeV2Copy();
const trialCopy = useTrialFleetCopy();
const app = useApp();
useAutoRecovery({ failed: () => remoteApiEnabled && !useSlotActionSheet().open && (app.remoteFleetStatus === "error" || (app.remoteAssignmentStatus === "error" && !app.remoteAssignmentDenied)), retry: () => app.refreshRemoteFleet(undefined, { coalesce: true }), retryNotBefore: () => app.remoteFleetStatus === "error" ? app.fleetRetryNotBefore() : app.assignmentRetryNotBefore() });
const fleet = useFleetSlots();
// Online dots and the provisioning spinner loop only while this section is on screen and Home is shown.
const loops = useLoopsInView(".hf-section");
const loopRef = loops.elRef;

// Every visit to Home starts collapsed; the open state is not remembered.
const expanded = ref(false);
onShow(() => { expanded.value = false; });

const isGiftTrialStopPending = (device: Device) => isGiftTrialDevice(device)
  && (Boolean(device.giftTrialStopPending) || app.giftTrialStopState(device.id) === "pending");
const isSlotGiftTrial = (slot: FleetSlot): slot is Extract<FleetSlot, { kind: "device" }> =>
  slot.kind === "device" && isGiftTrialDevice(slot.device);
const isSlotStopPending = (slot: FleetSlot) =>
  slot.kind === "device" && isGiftTrialStopPending(slot.device);
const slotOnline = (slot: FleetSlot) =>
  slot.kind === "trial" ? slot.online : slot.kind === "device" ? (slot.online && !isGiftTrialStopPending(slot.device)) : false;

const tasksReady = computed(() => !remoteApiEnabled || app.remoteAssignmentStatus === "ready"
  || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot));
const freeSlotsText = computed(() => fmt(t.value.myDevices.emptySlots, { n: fleet.freeSlots.value }));
const onlineText = computed(() => !fleet.fleetReady.value ? "—"
  : fmt(t.value.myDevices.activatedLabel, { n: fleet.occupied.value.filter(slotOnline).length }));
// Job state is only stated once the task snapshot is confirmed; paused, queued, interrupted, recovering or stop-pending jobs are not running.
const jobsText = computed(() => tasksReady.value && fleet.fleetReady.value
  ? fmt(copy.value.jobs, { n: fleet.devices.value.filter((device) => !isGiftTrialStopPending(device) && deviceTaskRunning(device)).length }) : "—");
const dockLabel = computed(() => `${expanded.value ? t.value.home.collapseMyDevices : t.value.home.expandMyDevices}: ${onlineText.value}, ${jobsText.value}`);

function giftReelStatusText(slot: Extract<FleetSlot, { kind: "device" }>): string {
  if (isSlotStopPending(slot)) return t.value.earn.runtimeUnknown;
  if (deviceTaskRecovering(slot.device)) return computeCopy.value.statuses.RECOVERING;
  if (deviceOnlineState(slot.device, Date.now(), fleet.fleetReady.value) === "unknown") return t.value.earn.runtimeUnknown;
  return slotOnline(slot) ? t.value.earn.online : t.value.home.deviceOffline;
}
function giftReelTodayText(device: Device): string {
  if (!fleet.fleetReady.value || device.todayEarnings == null || !Number.isFinite(device.todayEarnings)) return visibility.mask("—");
  return visibility.mask((device.todayEarnings > 0 ? "+" : "") + fmtMoney(device.todayEarnings));
}
function giftReelJobText(slot: Extract<FleetSlot, { kind: "device" }>): string {
  const device = slot.device;
  if (isGiftTrialStopPending(device)) return "—";
  if (deviceTaskRecovering(device)) return computeCopy.value.statuses.RECOVERING;
  if (!slotOnline(slot) || !tasksReady.value || device.assignmentKnown === false) return "—";
  const task = device.currentTask;
  if (!task) return t.value.home.jobIdle;
  if (deviceTaskRunning(device)) return t.value.home.jobRunning;
  if (device.interruptedAt != null) return t.value.earn.reconnecting;
  if (task.status === "PAUSED") return t.value.earn.phoneTaskPaused;
  return task.status ? computeCopy.value.statuses[task.status] : t.value.home.jobRunning;
}
function giftReelLabel(slot: Extract<FleetSlot, { kind: "device" }>): string {
  const status = isSlotStopPending(slot) ? t.value.giftTrial.stopConfirming : giftReelStatusText(slot);
  return `${t.value.earn.deviceDetailTitle}: ${deviceName(t.value, slot.device)} · ${t.value.giftTrial.sourceLabel} · ${status} · ${t.value.home.todayShort} ${giftReelTodayText(slot.device)} · ${t.value.home.jobLabel} ${giftReelJobText(slot)}`;
}

const trialArt = computed(() => getProductMedia(fleet.trial.productId.value)?.src ?? null);
const trialStatusText = computed(() => !fleet.trial.presentationReady.value ? trialCopy.value.statusUnknown
  : fleet.trialOnline.value ? t.value.earn.online : trialCopy.value.grace);
const trialRemaining = computed(() => fleet.trial.remainingMs.value === null ? "—" : formatTrialCountdown(fleet.trial.remainingMs.value));
// The trial credit with its unit USDT (01 §1.2, 03 §3.6.1); hidden statistics mask the figure, unknown is a bare 「—」.
const trialCreditValue = computed(() => fleet.trial.offsetUSD.value === null ? null : formatAmount(fleet.trial.offsetUSD.value));
const trialCredit = computed(() => trialCreditValue.value === null ? "—" : `${visibility.mask(trialCreditValue.value)}\u00A0USDT`);
const trialLabel = computed(() => `${trialCopy.value.details}: ${fleet.trial.deviceName.value || "—"} · ${trialStatusText.value} · ${t.value.home.trialLeftShort} ${trialRemaining.value} · ${t.value.home.trialCreditShort} ${trialCredit.value}`);

function slotKey(slot: FleetSlot, index: number) {
  return slot.kind === "device" ? `device:${slot.device.id}` : slot.kind === "trial" ? "trial:current" : `${slot.kind}:${index}`;
}
function avatarClass(slot: FleetSlot) {
  if (slot.kind === "pending") return "hf-av--pending";
  if (slot.kind === "reserved") return "hf-av--reserved";
  if (slot.kind === "empty") return "hf-av--empty";
  if (isSlotStopPending(slot)) return "";
  return slotOnline(slot) ? "" : "hf-av--off";
}
function goManage() { navTo("/pages/me/devices"); }
function goDevice(id: string) { navTo(`/pages/earn/device-detail?id=${encodeURIComponent(id)}&from=home`); }
function goTrial() { navTo("/pages/me/trial"); }
function goEarn() { navTo("/pages/earn/earn"); }
function addDevice() { useSlotActionSheet().openForSlot(); }
</script>

<style scoped>
.hf-section { min-width: 0; color: var(--v5-ink); }
.hf-replacement { margin: 4px 0 8px; }
.hf-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding: 0 2px; }
.hf-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
.hf-title__text { font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); color: var(--v5-ink); white-space: nowrap; }
.hf-manage :deep(.nx-button__surface) { padding: 0; gap: 2px; }
.hf-manage :deep(.nx-button__content) { gap: 2px; }

.hf-dock { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 72px; margin-top: 4px; padding: 14px 12px 14px 14px; box-sizing: border-box; border-radius: 22px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); }
[data-theme="light"] .hf-dock { box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow); }
.hf-dock--action { cursor: pointer; -webkit-tap-highlight-color: transparent; }
.hf-dock--action:active { opacity: .85; }
.hf-dock--action:focus-visible, .hf-more__link:focus-visible, .hf-card:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.hf-dock__sub { display: block; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }

.hf-avatars { display: flex; align-items: center; flex: none; }
.hf-av { position: relative; flex: none; width: 38px; height: 38px; margin-left: -10px; border-radius: 50%; box-sizing: border-box; background: radial-gradient(80% 70% at 50% 72%, color-mix(in srgb, var(--v5-ink) 10%, transparent), transparent), var(--v5-surface-2); box-shadow: 0 0 0 2.5px var(--v5-surface), inset 0 1px 3px color-mix(in srgb, var(--v5-bg) 45%, transparent); animation: hf-pop 360ms cubic-bezier(.2, 1.4, .4, 1) both; animation-delay: calc(var(--i, 0) * 45ms); }
[data-theme="light"] .hf-av { box-shadow: 0 0 0 2.5px var(--v5-surface), inset 0 1px 3px color-mix(in srgb, var(--v5-ink) 10%, transparent); }
.hf-av:first-child { margin-left: 0; }
/* The catalog art leaves about 40% empty around the machine: the square image is drawn larger than the avatar so the
   machine fills the disc, centred on its body. */
.hf-av .hf-av__art { position: absolute; left: 50%; top: 50%; width: 42px; height: 42px; transform: translate(-50%, -56%); }
.hf-av--off .hf-av__art { filter: grayscale(.75); opacity: .55; }
.hf-av__led { position: absolute; right: -1px; bottom: 0; width: 9px; height: 9px; border-radius: 50%; background: var(--v5-ink-4); box-shadow: 0 0 0 2px var(--v5-surface); }
.hf-av__led.nx-online-dot { background: var(--v5-success); }
.hf-av--empty, .hf-av--reserved { display: grid; place-items: center; background: var(--v5-surface); color: var(--v5-ink-4); }
.hf-av--empty::before, .hf-av--reserved::before { content: ""; position: absolute; inset: 0; border-radius: 50%; border: 1.5px dashed var(--v5-border-strong); }
.hf-av--reserved { background: color-mix(in srgb, var(--v5-brand) 6%, var(--v5-surface)); }
.hf-av--reserved::before { border-color: color-mix(in srgb, var(--v5-brand) 60%, transparent); }
.hf-av--loading { background: var(--v5-surface-2); box-shadow: 0 0 0 2.5px var(--v5-surface); animation: none; }
/* Occupied but not yet classified: a neutral disc, never an empty slot. */
.hf-av--pending { background: var(--v5-surface-2); }
.nx-loops-paused .hf-spin { animation-play-state: paused; }
.hf-spin { width: 12px; height: 12px; box-sizing: border-box; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--v5-brand) 25%, transparent); border-top-color: var(--v5-brand); animation: hf-spin 1s linear infinite; }

.hf-summary { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.hf-summary__title { font: 500 15px/20px var(--font-v5); color: var(--v5-ink); }
.hf-chev { position: relative; flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: var(--v5-ink); }
.hf-chev--brand { --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent); --ui-button-ink: var(--v5-brand); --ui-button-solid: color-mix(in srgb, var(--v5-brand) 12%, var(--v5-surface)); color: var(--v5-brand); }

.hf-reel { display: flex; gap: 10px; margin: 12px -16px 0; padding: 0 16px 2px; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding: 0 16px; scrollbar-width: none; }
.hf-reel::-webkit-scrollbar { display: none; }
/* Light cards cast a shadow; extra bottom room keeps it unclipped without moving the link below. */
[data-theme="light"] .hf-reel { padding-bottom: 10px; margin-bottom: -8px; }
.hf-reel__item { flex: none; scroll-snap-align: start; }
/* The slide-in runs on the card, not on the snap item: moving the snap item makes the mandatory snap re-align
   to its shifted box, so the reel overshoots the left edge and springs back when the animation ends. */
.hf-reel__item > * { animation: hf-slide 420ms cubic-bezier(.2, .8, .2, 1) both; animation-delay: calc(var(--i, 0) * 60ms); }
.hf-card { position: relative; display: flex; flex-direction: column; width: 164px; min-height: 220px; height: 100%; box-sizing: border-box; padding: 12px; border-radius: 22px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); overflow: hidden; cursor: pointer; }
[data-theme="light"] .hf-card { box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow); }
.hf-card:active { opacity: .85; }
.hf-card--online::before { content: ""; position: absolute; left: 0; right: 0; top: 22px; height: 128px; background: radial-gradient(55% 50% at 50% 55%, color-mix(in srgb, var(--v5-success) 13%, transparent), transparent 72%); pointer-events: none; }
.hf-card__status { position: relative; display: flex; align-items: center; gap: 6px; height: 16px; min-width: 0; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); white-space: nowrap; }
.hf-card--gift .hf-card__status { padding-right: 24px; }
.hf-card__status-text { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hf-card__dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--v5-ink-4); }
.hf-card__dot.nx-online-dot { background: var(--v5-success); }
/* The trial tag is NxTag (03 §3.8) on an opaque surface, so it stays readable where it meets the art. */
.hf-section .hf-card__badge { position: absolute; z-index: 1; top: 8px; right: 8px; background: linear-gradient(var(--v5-brand-soft), var(--v5-brand-soft)), var(--v5-surface); }
.hf-section .hf-card__badge--gift { background: linear-gradient(var(--v5-warning-soft), var(--v5-warning-soft)), var(--v5-surface); }
.hf-card--off .hf-card__image { filter: grayscale(.75); opacity: .55; }
.hf-card__art { position: relative; flex: none; width: 132px; height: 98px; margin: 6px auto 0; }
/* The machine is the card's main visual: the square catalog image spans the card's content width (140px, the Rack's
   87%-wide body still fits), centred a little below the middle so the pedestal meets its floor shadow. */
.hf-card__art .hf-card__image { position: absolute; left: 50%; top: 50%; width: 140px; height: 140px; transform: translate(-50%, -52%); }
.hf-card__floor { position: absolute; left: 24%; right: 24%; bottom: 8px; height: 9px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-bg) 65%, transparent), transparent); }
[data-theme="light"] .hf-card__floor { background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-ink) 20%, transparent), transparent); }
.hf-card__name { position: relative; display: block; margin-top: 8px; font: 500 15px/20px var(--font-v5); color: var(--v5-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hf-card__kv { position: relative; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 2px; }
.hf-card__key { font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); white-space: nowrap; }
.hf-card__mono { font: 500 17px/22px var(--font-metric); color: var(--v5-ink); letter-spacing: -.01em; white-space: nowrap; font-variant-numeric: tabular-nums; }
.hf-card__mono--ok { color: var(--v5-success-ink); }
.hf-card__job { font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-card-title-lh) var(--font-v5); color: var(--v5-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hf-card__job--dim { color: var(--v5-ink-3); }
.hf-card__unit { font: 500 12px/16px var(--font-v5); letter-spacing: 0; color: var(--v5-ink-3); }
.hf-card--add { align-items: center; justify-content: center; gap: 10px; background: transparent; box-shadow: none; border: 1.5px dashed var(--v5-border-strong); text-align: center; }
[data-theme="light"] .hf-card--add { box-shadow: none; }
.hf-card__plus { position: relative; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-ink-3); }
.hf-card__add-title { display: block; margin-bottom: -8px; font: 500 15px/20px var(--font-v5); color: var(--v5-ink); }
.hf-more { display: flex; justify-content: flex-end; margin-top: 4px; }
.hf-more__link { display: inline-flex; align-items: center; gap: 2px; min-height: 44px; padding: 0 2px; font: 500 13px/18px var(--font-v5); color: var(--v5-ink-3); cursor: pointer; }

@keyframes hf-pop { from { opacity: 0; transform: scale(.6); } }
@keyframes hf-slide { from { opacity: 0; transform: translateX(24px); } }
@keyframes hf-spin { to { transform: rotate(360deg); } }
/* Narrow phones keep the summary readable: at most four smaller avatars (the ring still shows every slot). */
@media (max-width: 374px) {
  .hf-av { width: 32px; height: 32px; margin-left: -12px; }
  .hf-av:nth-child(n + 5) { display: none; }
  .hf-av .hf-av__art { width: 36px; height: 36px; }
}
@media (prefers-reduced-motion: reduce) {
  .hf-av, .hf-reel__item > *, .hf-spin { animation: none; }
}
</style>
