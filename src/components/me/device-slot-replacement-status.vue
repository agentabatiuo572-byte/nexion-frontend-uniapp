<!-- Home "My devices" and Earn: one card for the pending replacements (boards S8a, S8b, S8c). One pair puts both machines and
     「撤销替换」 on the title line; several pairs get one line each with their own undo. The old device keeps its colour: it is
     still online and running until the job ends. An end outside Lite's view (a phone, or missing from the list) gets no avatar
     and no name: the line says 「另一台设备」 (Lite PRD §5.0). -->
<template>
  <view v-if="pending.length" class="slot-replacement-status" :class="{ 'slot-replacement-status--multi': pending.length > 1 }" role="status">
    <view class="slot-replacement-status__head">
      <view v-if="pending.length === 1" class="slot-replacement-status__avatars" :class="{ 'slot-replacement-status__avatars--one': !pending[0].oldDevice || !pending[0].newDevice }" aria-hidden="true">
        <view v-if="pending[0].oldDevice" class="slot-replacement-status__av"><DeviceArt class="slot-replacement-status__art" :device="pending[0].oldDevice" /></view>
        <view v-if="pending[0].newDevice" class="slot-replacement-status__av" :class="{ 'slot-replacement-status__av--new': pending[0].oldDevice }"><DeviceArt class="slot-replacement-status__art" :device="pending[0].newDevice" /></view>
      </view>
      <view class="slot-replacement-status__title">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        <text>{{ pending.length === 1 ? copy.waitingTitle : fmt(copy.waitingTitleN, { n: pending.length }) }}</text>
      </view>
      <view v-if="pending.length === 1 && pending[0].canUndo" class="slot-replacement-status__undo nx-reverse-action" role="button" tabindex="0"
        @click="goToReplacement(pending[0].pair.newDeviceId)" @keydown.enter.prevent="goToReplacement(pending[0].pair.newDeviceId)" @keydown.space.prevent="goToReplacement(pending[0].pair.newDeviceId)"><text>{{ copy.cancel }}</text></view>
    </view>
    <view v-for="item in pending" :key="item.pair.oldDeviceId" class="slot-replacement-status__pair">
      <view class="slot-replacement-status__line"><template v-for="(part, i) in slotCopyParts(item.line, item.sides)" :key="i"><view v-if="part.key" class="slot-replacement-status__name"><text class="slot-replacement-status__name-text">{{ part.text }}</text><NxCodeValue v-if="part.code" class="slot-replacement-status__code" :value="part.code" :label="part.text" :copyable="false" /></view><text v-else>{{ part.text }}</text></template></view>
      <view v-if="pending.length > 1 && item.canUndo" class="slot-replacement-status__undo nx-reverse-action" role="button" tabindex="0"
        @click="goToReplacement(item.pair.newDeviceId)" @keydown.enter.prevent="goToReplacement(item.pair.newDeviceId)" @keydown.space.prevent="goToReplacement(item.pair.newDeviceId)"><text>{{ copy.cancel }}</text></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import DeviceArt from "@/components/device-art.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import { fmt } from "@/i18n/format";
import { slotCopyParts, useDeviceSlotReplacementCopy } from "@/i18n/device-slot-replacement";
import { isLiteShownDevice } from "@/lib/lite-scope";
import { canControlDevice } from "@/lib/device-control-platform";
import { navTo } from "@/lib/route";
import { useApp } from "@/store/app";
import type { Device } from "@/store/types";

const app = useApp();
const copy = useDeviceSlotReplacementCopy();
// One item per pair, from whichever end Lite shows. The name and art of an end outside Lite's device view stay hidden.
// Undo is the deep link to the new device's row, so it needs that row and an old end the command can name (from the full
// fleet list); with only the old end shown the warehouse has no place to undo, so the card offers none.
const pending = computed(() => {
  const shown = (id: number) => isLiteShownDevice(id, app.visibleDevices) ? app.visibleDevices.find((item) => item.id === String(id)) : undefined;
  const pairs = new Map<number, NonNullable<Device["replacement"]>>();
  for (const device of app.visibleDevices) {
    if (device.replacement && isLiteShownDevice(device.id, app.visibleDevices)) pairs.set(device.replacement.oldDeviceId, device.replacement);
  }
  return [...pairs.values()].map((pair) => {
    const oldDevice = shown(pair.oldDeviceId);
    const newDevice = shown(pair.newDeviceId);
    const old = oldDevice && { name: pair.oldDeviceName, code: oldDevice.instanceNo };
    const next = newDevice && { name: pair.newDeviceName, code: newDevice.instanceNo };
    return { pair, oldDevice, newDevice,
      line: old && next ? copy.value.cardLine : old ? copy.value.cardLineOldOther : copy.value.cardLineNewOther,
      sides: { ...(old && { old }), ...(next && { new: next }) },
      canUndo: !!newDevice && canControlDevice(newDevice) && app.devices.some((item) => item.id === String(pair.oldDeviceId)) };
  });
});

function goToReplacement(id: number) {
  if (app.deviceControlRestricted) return;
  navTo(`/pages/me/devices?cancelReplacementId=${encodeURIComponent(id)}`);
}
</script>

<style scoped>
/* A plain content card like the fleet dock below it (01 §1.1.2 纯色). */
/* Its spacing comes from the host: home under the section title, earn under the device stage. */
.slot-replacement-status { padding: 6px 4px 12px 14px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); color: var(--v5-ink); }
[data-theme="light"] .slot-replacement-status { box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow); }
/* The undo never shrinks or wraps (03 §3.6.1): when the title row cannot hold it, it moves whole to the next line, right-aligned. */
.slot-replacement-status__head { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; min-height: 44px; }
.slot-replacement-status__avatars { position: relative; flex: none; width: 66px; height: 38px; }
.slot-replacement-status__av { position: absolute; top: 0; left: 0; width: 38px; height: 38px; overflow: hidden; border-radius: 50%; background: radial-gradient(80% 70% at 50% 72%, color-mix(in srgb, var(--v5-ink) 10%, transparent), transparent), var(--v5-surface-2); box-shadow: 0 0 0 2.5px var(--v5-surface); }
.slot-replacement-status__av--new { left: 28px; }
.slot-replacement-status__avatars--one { width: 38px; }
.slot-replacement-status__art { position: absolute; left: 50%; top: 50%; width: 42px; height: 42px; transform: translate(-50%, -56%); }
.slot-replacement-status__title { display: flex; flex: 1; align-items: center; gap: 6px; min-width: min-content; font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.slot-replacement-status__title > svg { flex: none; color: var(--v5-warning-ink); }
.slot-replacement-status__undo { display: inline-flex; flex: none; align-items: center; min-height: 44px; margin-left: auto; padding: 0 8px; white-space: nowrap; cursor: pointer; }
.slot-replacement-status__pair { display: flex; align-items: flex-start; gap: 8px; }
.slot-replacement-status__line { flex: 1; min-width: 0; margin: 6px 10px 0 0; color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); overflow-wrap: break-word; }
/* Several pairs: one line each, 1px rules between, the undo beside its own line. */
.slot-replacement-status--multi { padding-bottom: 6px; }
.slot-replacement-status--multi .slot-replacement-status__pair { margin-top: 8px; padding-top: 8px; border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.slot-replacement-status--multi .slot-replacement-status__line { margin: 3px 0 0; }
.slot-replacement-status--multi .slot-replacement-status__undo { margin-top: -10px; }
/* A device in the sentence is one unit: the name stays whole and its instance number gives way in the middle (03 §3.6.1).
   When the unit does not fit after the text before it, it moves whole to the next line. */
.slot-replacement-status__name { display: inline-flex; max-width: 100%; align-items: baseline; gap: 0 .3em; }
.slot-replacement-status__name-text { flex: none; white-space: nowrap; }
/* Instance numbers are codes (NxCodeValue): JetBrains Mono, one line, the middle gives way when room runs out. */
.slot-replacement-status__code { max-width: 100%; color: inherit; font: var(--ui-type-inline-figure-weight) var(--ui-type-meta)/var(--ui-type-list-subtitle-lh) var(--font-metric); }
.slot-replacement-status__undo:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
</style>
