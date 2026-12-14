<!--
  Device inventory (设备仓库) — ported from
  Nexion-prototype/app/(main)/me/devices/page.tsx.

  Full per-device list with activate/deactivate. Two sections:
    - Active: devices currently contributing to earnings (slot-capped)
    - Inventory: purchased but not yet activated (no slot impact)
  Slot cap (MAX_DEVICES) applies to ACTIVE devices only; a running free trial
  reserves a shadow slot too (composed here — stores don't import each other).
  A device with a running task routes through DeviceDeactivateSheet (wait/force).

  Wrapped in <AppChassis active="me">; SubPageHeader (back chevron) scrolls
  with content (no chassis-level back row in uni — see sub-page-header.vue).

  FEAT-DEV02: each paid eligible device row carries an upgrade trade-in strip
  (「可抵 $X」chip → quote tooltip · 「升级置换」CTA → retire flow via the
  chassis-mounted TradeinSheets). Free devices (paidPriceUsdt=0) show no trace;
  a device with no qualified upgrade target shows no trade-in entry.
-->
<template>
  <AppChassis active="me" @click="quoteInfoDeviceId = null">
    <view class="device-page" style="color: var(--v5-ink)">
      <SubPageHeader back="/pages/me/me" :title="t.myDevices.inventoryTitle" />

      <EmptyState
        v-if="inventoryError"
        class="mx-4"
        kind="recoverable-error" page
        :title="t.empty.errorTitle"
        :cta-label="t.ui.reload"
        emphasis
        @cta="retryInventory"
      />

      <!-- Slot chassis: a liquid-glass panel whose bays show which device holds each compute slot. -->
      <LoopScope v-if="!inventoryError" class="device-stage mx-4">
        <view class="device-stage__aura" aria-hidden="true"><view /><view /></view>
        <view class="device-hero nx-tint" role="group" :aria-label="inventoryLoading ? t.earn.deviceLoading : slotMeterLabel" :aria-busy="inventoryLoading">
          <view class="device-hero__top">
            <view>
              <text class="device-hero__title">{{ t.myDevices.inventorySlotsLabel }}</text>
              <view class="device-hero__count"><text class="device-hero__used">{{ slotsUsed === null ? '—' : slotsUsed }}</text><text class="device-hero__max">/ {{ app.slotCap }}</text></view>
            </view>
            <view class="device-hero__tags">
              <view v-if="inventoryLoading" class="device-hero__loading" role="status"><view class="device-hero__spin" aria-hidden="true" /><text>{{ t.earn.deviceLoading }}</text></view>
              <template v-else>
                <NxTag v-if="onlineCount > 0"><view class="device-hero__dot" aria-hidden="true" /><text>{{ fmt(t.myDevices.activatedLabel, { n: onlineCount }) }}</text></NxTag>
                <NxTag v-if="slotsUsed !== null && slotsFull" tone="warning" :label="t.myDevices.inventoryRowSlotsFull" />
                <NxTag v-else-if="slotsUsed !== null" :label="fmt(t.myDevices.emptySlots, { n: app.slotCap - slotsUsed })" />
                <NxTag v-else :label="slotUnavailableText" />
              </template>
            </view>
          </view>
          <view class="device-bays">
            <view v-for="(bay, i) in bays" :key="bay.key" class="device-bays__cell" :style="{ '--i': i }">
              <DeviceBay v-if="bay.kind === 'device' || bay.kind === 'trial'" :device="bay.device" :image="bay.image" :name="bay.name"
                :online="bay.online" :badge="bay.kind === 'trial' ? trialCopy.imageBadge : undefined"
                :gift-badge-label="bay.giftTrial ? t.giftTrial.sourceLabel : undefined" :stop-pending="bay.stopPending"
                :label="bay.label" @open="openBay(bay.target)" />
              <view v-else-if="bay.kind === 'reserved'" class="device-bay-slot device-bay-slot--reserved" role="img" :aria-label="t.orders.statusProvisioning">
                <view class="device-hero__spin device-hero__spin--lg" aria-hidden="true" /><text>{{ t.orders.statusProvisioning }}</text>
              </view>
              <view v-else-if="bay.kind === 'hidden'" class="device-bay-slot device-bay-slot--reserved" aria-hidden="true" />
              <view v-else-if="bay.kind === 'empty'" class="device-bay-slot device-bay-slot--empty" role="button" tabindex="0" :aria-label="t.myDevices.inventoryCtaGoStore" @click="goStore">
                <view class="device-bay-slot__plus" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg></view>
              </view>
              <view v-else class="device-bay-slot device-bay-slot--loading" aria-hidden="true" />
            </view>
          </view>
        </view>
      </LoopScope>

      <view v-if="inventoryReady" class="mx-4">
        <!-- 空库存:《06》no-owned-asset 插画 + 引导(只在库存读完后出现,加载中不冒充空态)。
             「去商店」主按钮常驻底部固定栏,这里不再给第二个同义 CTA。 -->
        <!-- A refused trial state read (R4, review T04): the result where the trial row would be, above the list. -->
        <TrialStateDenied v-if="trialStateReadDenial" style="margin-top: 12px" :cause="trialStateReadDenial" />
        <EmptyState v-if="inventoryEmpty" kind="no-owned-asset" compact :title="t.empty.devicesTitle" :desc="t.empty.devicesDesc" />
        <!-- Trial and activated devices share one list; the count describes rows, not capacity. -->
        <view v-if="activeDevices.length > 0 || trialListed" class="device-inventory-section" data-inventory-section="devices">
          <view class="device-inventory-section__head">
            <text class="device-inventory-section__title">{{ t.myDevices.inventorySectionAll }}</text>
            <text class="device-inventory-section__count">{{ activeDevices.length + (trialListed ? 1 : 0) }}</text>
          </view>
          <view class="device-inventory-list">
            <TrialDeviceRow v-if="trialListed" id="device-card-trial" key="trial:current" variant="inventory" show-cancel :cancel-busy="cancelTrialBusy" :cancel-locked="trialCancelLocked" @cancel="handleCancelTrial" />
            <DeviceInventoryRow
              v-for="d in activeDevices"
              :key="d.id"
              :device="d"
              :active="true"
              :runtime-confirmed="!remoteApiEnabled || app.remoteFleetStatus === 'ready' || app.remoteFleetStatus === 'loading'"
              :tasks-confirmed="tasksConfirmed"
              :show-action="canControlDevice(d) && (!isGiftTrialDevice(d) || isGiftTrialStopPending(d) || app.giftTrialStopState(d.id) === 'submitting' || app.canStopGiftTrial(d))"
              :undo-label="oldRowUndo(d) ? replacementCopy.cancel : undefined"
              :undo-disabled="replacementBusy || replacementHeld(d, 'cancel-replacement')"
              @undo="cancelSlotReplacement(d)"
              :activate-label="t.myDevices.inventoryRowActivate"
              :deactivate-label="t.myDevices.inventoryRowDeactivate"
              :slots-full-label="t.myDevices.inventoryRowSlotsFull"
              :pending-chip-label="t.myDevices.inventoryPendingDeactivateChip"
              :action-disabled="isGiftTrialDevice(d) ? !app.canStopGiftTrial(d) : (remoteApiEnabled && !!d.pendingDeactivate)"
              v-bind="d.replacement || isGiftTrialDevice(d) ? {} : tradeinStrip(d)"
              :quote-info-open="quoteInfoDeviceId === d.id"
              @quote-info="quoteInfoDeviceId = $event ? d.id : null"
              @toggle="handleDeactivate(d)"
              @tradein="handleTradein(d)"
            >
              <!-- Board S6: the waiting pair as a warning strip; name and instance number never split. -->
              <template v-if="!isGiftTrialDevice(d) && (d.replacement || replacementConfirming(d))" #replacement-status>
                <view v-if="replacementConfirming(d)" class="device-replacement-note" role="status"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><view class="device-replacement-note__text"><text>{{ replacementCopy.confirming }}</text></view></view>
                <view v-else-if="d.replacement" class="device-replacement-note" role="status"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><view class="device-replacement-note__text"><template v-for="(part, i) in replacementNoteParts(d.replacement, 'old')" :key="i"><view v-if="part.key" class="device-replacement-name"><text class="device-replacement-name__text">{{ part.text }}</text><NxCodeValue v-if="part.code" class="device-replacement-code" :value="part.code" :label="part.text" :copyable="false" /></view><text v-else>{{ part.text }}</text></template></view></view>
              </template>
            </DeviceInventoryRow>
          </view>
        </view>

        <!-- Inventory (purchased but not activated) -->
        <view v-if="inactiveDevices.length > 0" class="device-inventory-section" data-inventory-section="pending">
          <view class="device-inventory-section__head">
            <text class="device-inventory-section__title">{{ t.myDevices.inventorySectionInventory }}</text>
            <text class="device-inventory-section__count">{{ inactiveDevices.length }}</text>
          </view>
          <view class="device-inventory-list">
            <DeviceInventoryRow
              v-for="d in inactiveDevices"
              :key="d.id"
              :class="{ 'device-replacement-row': d.replacement || canStartSlotReplacement(d) }"
              :device="d"
              :active="false"
              :show-action="canControlDevice(d) && (!d.replacement || !!replacementCounterpart(d))"
              :disabled="slotsFull || !activationReady"
              :disabled-label="slotsUsed === null || !activationReady ? slotUnavailableText : undefined"
              :activate-label="t.myDevices.inventoryRowActivate"
              :deactivate-label="t.myDevices.inventoryRowDeactivate"
              :slots-full-label="t.myDevices.inventoryRowSlotsFull"
              :pending-chip-label="t.myDevices.inventoryPendingDeactivateChip"
              v-bind="d.replacement ? {} : tradeinStrip(d)"
              :quote-info-open="quoteInfoDeviceId === d.id"
              @quote-info="quoteInfoDeviceId = $event ? d.id : null"
              @toggle="handleActivate(d)"
              @tradein="handleTradein(d)"
            >
              <template v-if="d.replacement || replacementConfirming(d)" #replacement-status>
                <view v-if="replacementConfirming(d)" class="device-replacement-note" role="status"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><view class="device-replacement-note__text"><text>{{ replacementCopy.confirming }}</text></view></view>
                <view v-else-if="d.replacement" class="device-replacement-note" role="status"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg><view class="device-replacement-note__text"><template v-for="(part, i) in replacementNoteParts(d.replacement, 'new')" :key="i"><view v-if="part.key" class="device-replacement-name"><text class="device-replacement-name__text">{{ part.text }}</text><NxCodeValue v-if="part.code" class="device-replacement-code" :value="part.code" :label="part.text" :copyable="false" /></view><text v-else>{{ part.text }}</text></template></view></view>
              </template>
              <!-- Undoing is a reverse action (03 §3.1): plain ink-3 text, no container. With no candidate the entry stays,
                   greyed, and the reason with its way out sits on the line below (board S9). A waiting device whose other end
                   is not in the fleet list at all gets no action: neither undo nor a plain activate the server would refuse. -->
              <template v-if="d.replacement || canStartSlotReplacement(d)" #inventory-action>
                <view v-if="d.replacement" class="device-replacement-undo nx-reverse-action" role="button" :tabindex="replacementBusy || replacementHeld(d, 'cancel-replacement') ? -1 : 0" :aria-disabled="replacementBusy || replacementHeld(d, 'cancel-replacement')"
                  @click="cancelSlotReplacement(d)" @keydown.enter.prevent="cancelSlotReplacement(d)" @keydown.space.prevent="cancelSlotReplacement(d)"><text>{{ replacementCopy.cancel }}</text></view>
                <NxButton v-else size="small" variant="brand" :label="replacementCopy.replace"
                  :disabled="replacementBusy || replacementHeld(d, 'replace') || !replacementCandidates.length" :aria-describedby="replacementCandidates.length ? undefined : `device-replacement-reason-${d.id}`" @click="openSlotReplacement(d)" />
              </template>
              <template v-if="!d.replacement && canStartSlotReplacement(d) && !replacementCandidates.length" #inventory-action-note>
                <text :id="`device-replacement-reason-${d.id}`" class="device-replacement-reason"><template v-for="(part, i) in slotCopyParts(noCandidateReasonText)" :key="i"><svg v-if="part.key" class="device-replacement-reason__more" role="img" :aria-label="t.myDevices.inventoryMoreActions" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg><text v-else>{{ part.text }}</text></template></text>
              </template>
            </DeviceInventoryRow>
          </view>
          <view v-if="showSlotsFullWarning" class="device-inventory-warn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" /></svg>
            <text>{{ slotsFullWarningText }}</text>
          </view>
        </view>

        <!-- Remote active lifecycle without activation time: support-visible, never activatable. -->
        <view v-if="unconfirmedDevices.length > 0" class="device-inventory-section" data-inventory-section="unconfirmed">
          <view class="device-inventory-section__head">
            <text class="device-inventory-section__title">{{ t.myDevices.inventorySectionActivationUnconfirmed }}</text>
            <text class="device-inventory-section__count">{{ unconfirmedDevices.length }}</text>
          </view>
          <view class="device-inventory-list">
            <DeviceInventoryRow
              v-for="d in unconfirmedDevices"
              :key="d.id"
              :device="d"
              :active="false"
              :show-action="canControlDevice(d)"
              disabled
              :disabled-label="t.myDevices.inventoryActivationUnconfirmed"
              :activate-label="t.myDevices.inventoryRowActivate"
              :deactivate-label="t.myDevices.inventoryRowDeactivate"
              :slots-full-label="t.myDevices.inventoryRowSlotsFull"
              :pending-chip-label="t.myDevices.inventoryPendingDeactivateChip"
              v-bind="tradeinStrip(d)"
              :quote-info-open="quoteInfoDeviceId === d.id"
              @quote-info="quoteInfoDeviceId = $event ? d.id : null"
            />
          </view>
        </view>

      </view>
      <view class="device-page__bar-space" aria-hidden="true" />
    </view>

    <DeviceDeactivateSheet
      :device="sheetDevice"
      @wait="onSheetWait"
      @force="onSheetForce"
      @dismiss="sheetDevice = null"
    />
    <NxDeviceStopDialog
      :open="giftTrialDialogDevice !== null"
      :title="t.giftTrial.stopConfirmTitle"
      :device-name="giftTrialDialogName"
      :device="giftTrialDialogDevice ?? undefined"
      :instance-no="giftTrialDialogInstanceNo"
      :device-meta="t.giftTrial.sourceLabel"
      :fate-label="t.giftTrial.stopEndsNow"
      :consequences="giftTrialStopConsequences"
      :confirm-label="t.giftTrial.stopConfirm"
      :cancel-label="t.ui.cancel"
      :busy="giftTrialSubmitting"
      :busy-label="t.giftTrial.stopping"
      @confirm="confirmGiftTrialStop"
      @cancel="cancelGiftTrialStop"
    />
    <!-- Board S2/S4/S5: choosing the device to swap out, then the confirm step in the same sheet (03 §3.5.1 选择).
         With one candidate the sheet opens on the confirm step. While the request runs every exit stays shut. -->
    <NxSheet :open="replacementDevice !== null" :title="replacementStep ? replacementCopy.confirmTitle : replacementCopy.choose" @close="closeReplacementSheet">
      <view v-if="replacementDevice && !replacementStep" class="device-replacement-sheet">
        <view class="device-replacement-lead">
          <DeviceArt class="device-replacement-lead__art" :device="replacementDevice" />
          <view class="device-replacement-lead__text"><template v-for="(part, i) in slotCopyParts(replacementCopy.lead, { new: deviceSide(replacementDevice) })" :key="i"><view v-if="part.key" class="device-replacement-name"><text class="device-replacement-name__text">{{ part.text }}</text><NxCodeValue v-if="part.code" class="device-replacement-code" :value="part.code" :label="part.text" :copyable="false" /></view><text v-else>{{ part.text }}</text></template></view>
        </view>
        <view v-if="hasUnknownReplacementTiming" class="device-replacement-job-note" role="status">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>
          <text>{{ replacementCopy.jobUnknownNote }}</text>
        </view>
        <view class="device-replacement-list">
          <view v-for="device in replacementCandidates" :key="device.id" class="device-replacement-target" role="button" tabindex="0"
            :aria-label="candidateLabel(device)" @click="confirmSlotReplacement(device)" @keydown.enter.prevent="confirmSlotReplacement(device)" @keydown.space.prevent="confirmSlotReplacement(device)">
            <DeviceArt class="device-replacement-target__art" :device="device" />
            <view class="device-replacement-target__meta" aria-hidden="true">
              <text class="device-replacement-target__name">{{ deviceName(t, device) }}</text>
              <view class="device-replacement-target__line"><NxCodeValue v-if="device.instanceNo" class="device-replacement-code" :value="device.instanceNo" :label="deviceName(t, device)" :copyable="false" /><text class="device-replacement-target__today">{{ device.instanceNo ? '· ' : '' }}{{ fmt(replacementCopy.todayInline, { amount: visibility.mask(fmtMoney(device.todayEarnings)) }) }}</text></view>
              <text v-if="replacementTiming(device)" class="device-replacement-target__time">{{ replacementTiming(device) === 'busy' ? replacementCopy.rowBusy : replacementCopy.rowIdle }}</text>
            </view>
            <view class="device-replacement-target__chev" aria-hidden="true"><NxIcon name="chevron-right" :size="16" /></view>
          </view>
        </view>
        <NxButton class="device-replacement-quiet" variant="text" :label="t.ui.cancel" @click="closeReplacementSheet" />
      </view>
      <view v-else-if="replacementDevice && replacementStep" class="device-replacement-sheet">
        <view class="device-replacement-arrive">
          <view class="device-replacement-arrive__stage"><view class="device-replacement-arrive__floor" /><DeviceArt class="device-replacement-arrive__art" :device="replacementDevice" /></view>
          <text class="device-replacement-arrive__name">{{ deviceName(t, replacementDevice) }}</text>
          <NxCodeValue v-if="replacementDevice.instanceNo" class="device-replacement-code" :value="replacementDevice.instanceNo" :label="deviceName(t, replacementDevice)" :copyable="false" />
        </view>
        <view class="device-replacement-yield">
          <DeviceArt class="device-replacement-yield__art" :device="replacementStep.oldDevice" />
          <view class="device-replacement-yield__meta">
            <text class="device-replacement-yield__name">{{ fmt(replacementCopy.confirmStop, { old: deviceName(t, replacementStep.oldDevice) }) }}</text>
            <NxCodeValue v-if="replacementStep.oldDevice.instanceNo" class="device-replacement-code" :value="replacementStep.oldDevice.instanceNo" :label="deviceName(t, replacementStep.oldDevice)" :copyable="false" />
          </view>
          <view class="device-replacement-online"><view class="device-replacement-online__dot" aria-hidden="true" /><text>{{ t.earn.online }}</text></view>
        </view>
        <view class="device-replacement-effects">
          <view v-for="line in replacementEffects" :key="line.icon" class="device-replacement-effect">
            <svg v-if="line.icon === 'now'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 3 5 13h6l-1 8 8-10h-6l1-8Z" /></svg>
            <svg v-else-if="line.icon === 'job'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            <svg v-else-if="line.icon === 'info'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></svg>
            <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 13h5l1.5 3h5L16 13h5" /><path d="M5.5 5h13L21 13v6H3v-6Z" /></svg>
            <text class="device-replacement-effect__text">{{ line.text }}</text>
          </view>
        </view>
        <NxButton variant="primary" :label="replacementCopy.confirmCta" :busy="replacementSubmitting" @click="settleReplacementDecision(true)" />
        <NxButton class="device-replacement-quiet" variant="text" :label="t.ui.cancel" :disabled="replacementSubmitting" @click="closeReplacementSheet" />
      </view>
    </NxSheet>
    <!-- Board S7: undoing is a decision about two devices, so a centred confirm whose title says the result and whose block
         says where each device goes (03 §3.5). Back / Esc take 继续等待; both exits stay shut while the request runs. -->
    <NxNoticeDialog :open="replacementDecision?.cancel === true" icon="clock" tone="neutral" focus-title
      :title="replacementCopy.cancelTitle" :primary="replacementCopy.cancel" :secondary="replacementCopy.keepWaiting" :busy="replacementSubmitting"
      @primary="settleReplacementDecision(true)" @secondary="settleReplacementDecision(false)">
      <view v-if="replacementDecision?.cancel" class="device-replacement-fate">
        <view v-for="side in undoSides" :key="side.device.id" class="device-replacement-fate__row">
          <DeviceArt class="device-replacement-fate__art" :device="side.device" />
          <view class="device-replacement-fate__meta">
            <text class="device-replacement-fate__name">{{ deviceName(t, side.device) }}</text>
            <view class="device-replacement-fate__sub"><NxCodeValue v-if="side.device.instanceNo" class="device-replacement-code" :value="side.device.instanceNo" :label="deviceName(t, side.device)" :copyable="false" /><text class="device-replacement-fate__text">{{ side.device.instanceNo ? '· ' : '' }}{{ side.fate }}</text></view>
          </view>
        </view>
      </view>
    </NxNoticeDialog>
    <!-- Buying more devices is the page's main action, in the thumb zone (DS-30). -->
    <template #pageFixed>
      <view class="device-page__bar nx-glass-bar"><NxButton class="device-page__bar-btn" variant="primary" :label="t.myDevices.inventoryCtaGoStore" @click="goStore"><view class="device-page__bar-label"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg><text>{{ t.myDevices.inventoryCtaGoStore }}</text></view></NxButton></view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { navReset, takeNavigationQuery } from "@/lib/route";
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import { computed, nextTick, ref, shallowRef, watch, onUnmounted } from "vue";
import { useMeEntryRead } from "@/composables/use-me-entry-read";
import { isShownInventoryDevice } from "@/lib/me-entry-facts";
import { useMeEntrySeen } from "@/store/me-entry-seen";
import AppChassis from "@/components/app-chassis.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import DeviceInventoryRow from "@/components/me/device-inventory-row.vue";
import DeviceBay from "@/components/me/device-bay.vue";
import LoopScope from "@/components/loop-scope.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxSheet from "@/components/ui/nx-sheet.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxDeviceStopDialog from "@/components/ui/nx-device-stop-dialog.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import DeviceArt from "@/components/device-art.vue";
import EmptyState from "@/components/empty-state.vue";
import DeviceDeactivateSheet from "@/components/me/device-deactivate-sheet.vue";
import TrialDeviceRow from "@/components/trial-device-row.vue";
import TrialStateDenied from "@/components/trial/trial-state-denied.vue";
import { useTrialPresentation, useTrialStatePermissionRecovery } from "@/composables/use-trial-presentation";
import { useTrialPurchaseConfirmation } from "@/composables/use-trial-credit-option";
import { trialExternalPaymentActive } from "@/store/purchase-payment";
import { useDeviceDeactivation } from "@/composables/use-device-deactivation";
import { useFleetSlots } from "@/composables/use-fleet-slots";
import { useTradeinStrip } from "@/composables/use-tradein-strip";
import { useTrialFleetCopy } from "@/i18n/trial-fleet";
import { slotCopyParts, useDeviceSlotReplacementCopy } from "@/i18n/device-slot-replacement";
import { useT } from "@/i18n/use-t";
import { deviceName } from "@/lib/device-copy";
import { fmt, fmtMoney } from "@/i18n/format";
import { useDataVisibility } from "@/store/data-visibility";
import { useApp } from "@/store/app";
import { canControlDevice } from "@/lib/device-control-platform";
import { getProductMedia } from "@/lib/product-media";
import { deviceOnlineState } from "@/lib/hashpower";
import { useFreeTrial } from "@/store/free-trial";
import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { hasVisiblePullRefresh } from "@/lib/active-page-refresh";
import { useTrialCheckout } from "@/store/trial-checkout";
import type { Device } from "@/store/types";
import { confirm as uiConfirm, toast, useUI } from "@/store/ui";
import { apiRuntimeConfig, deviceE3Api, remoteApiEnabled } from "@/api/runtime";
import type { CanonicalTradeinConfig, DeviceReplacementRequest, DeviceReplacementResult, PendingDeviceReplacement } from "@/api/device-e3-api";
import { isApiRefusal } from "@/api/errors";
import { acquireDeviceCommandKey, finishDeviceCommand } from "@/lib/device-command-key";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { productCatalogState } from "@/store/product-catalog";
import { refreshRemoteFleetAfterCatalog } from "@/lib/e3-fleet-bootstrap";
import { invalidatePassiveTabRead, runPassiveTabRead } from "@/lib/passive-tab-read";
import { isActivatableInventoryDevice, isActiveSlotDevice, isGiftTrialDevice, requiresActivationConfirmation } from "@/lib/device-slot-policy";
import { isLiteShownDevice } from "@/lib/lite-scope";

const t = useT();
const app = useApp();
const replacementCopy = useDeviceSlotReplacementCopy();
const visibility = useDataVisibility();
const replacementDevice = ref<Device | null>(null);
const replacementBusy = ref(false);
type ReplacementReadback = {
  accountKey: string;
  scope: ReturnType<typeof captureAccountScope>;
  operation: "cancel-replacement" | "replace";
  pairKey: string;
  payload: DeviceReplacementRequest;
};
const replacementReadback = shallowRef<ReplacementReadback | null>(null);
const replacementOutcomePending = computed(() => replacementReadback.value !== null);
// BUG-745 item 1: while a replace or undo has no known outcome, both rows of that pair say so (03 §3.5.2), and only the
// same command stays available; other replace and undo entries dim (03 §3.1 临时互斥).
function replacementConfirming(device: Device) {
  const payload = replacementReadback.value?.payload;
  return !!payload && (String(payload.oldDeviceId) === device.id || String(payload.newDeviceId) === device.id);
}
// When the new device has no Lite row, the old row uses the version in the pending relationship.
function oldRowUndo(device: Device) {
  if (!canControlDevice(device)) return false;
  const successor = replacementSuccessor(device);
  return !!successor && !inactiveDevices.value.some(item => item.id === successor.id);
}
function replacementHeld(device: Device, operation: ReplacementReadback["operation"]) {
  const command = replacementReadback.value;
  if (!command) return false;
  return command.operation !== operation || (operation === "replace" ? String(command.payload.newDeviceId) !== device.id : !replacementConfirming(device));
}
// The decision runSlotReplacement waits for: the sheet's confirm step (replace) or the undo dialog (cancel).
type ReplacementDecision =
  | { cancel: false; oldDevice: Device; newDevice: Device }
  | { cancel: true; oldDevice: Device; newDevice?: Device; newDeviceId: number; newVersion: number };
const replacementDecision = ref<ReplacementDecision | null>(null);
const replacementSubmitting = ref(false);
let resolveReplacementDecision: ((accepted: boolean) => void) | null = null;
let replacementPageEpoch = 0;
let replacementToastId: string | undefined;
function askReplacementDecision(decision: ReplacementDecision) {
  resolveReplacementDecision?.(false);
  replacementDecision.value = decision;
  return new Promise<boolean>((resolve) => { resolveReplacementDecision = resolve; });
}
function settleReplacementDecision(accepted: boolean) {
  if (replacementSubmitting.value) return;
  const resolve = resolveReplacementDecision;
  resolveReplacementDecision = null;
  if (!accepted) replacementDecision.value = null;
  resolve?.(accepted);
}
function closeReplacementSheet() {
  if (replacementSubmitting.value) return;
  settleReplacementDecision(false);
  replacementDevice.value = null;
}
function closeReplacementToast() {
  if (replacementToastId) useUI().dismissToast(replacementToastId);
  replacementToastId = undefined;
}
function closeReplacementDialogs() {
  replacementPageEpoch += 1;
  closeReplacementToast();
  replacementDevice.value = null;
  const resolve = resolveReplacementDecision;
  resolveReplacementDecision = null;
  replacementDecision.value = null;
  resolve?.(false);
}
watch([() => app.accountKey, () => app.accountBindingEpoch], () => {
  replacementReadback.value = null;
  closeReplacementDialogs();
}, { flush: "sync" });
const trial = useFreeTrial();
const trialClaimSheet = useTrialClaimSheet();
const trialCheckout = useTrialCheckout();
const inventoryPageVisible = ref(false);
const inventoryRead = useMeEntryRead(() => inventoryPageVisible.value);
const entrySeen = useMeEntrySeen();

async function readShownInventory(load: () => Promise<boolean>) {
  const read = inventoryRead.capture("inventory");
  if (!await load()) return;
  reconcileReplacement();
  await nextTick();
  if (!read.current() || !app.remoteFleetHasSnapshot) return;
  const ids = app.visibleDevices.filter(isShownInventoryDevice).map(device => device.id);
  entrySeen.record("inventory", ids, read.scope, true);
}

watch([inventoryRead.visible, inventoryRead.ready, () => app.accountBindingEpoch], ([visible, ready]) => {
  if (remoteApiEnabled && visible && ready) void readShownInventory(() => app.ensureRemoteFleet());
});
onShow(() => {
  inventoryPageVisible.value = true;
  app.setDeviceInventoryVisible(true);
  if (!trial.lastReadFailed) void trial.refreshVisible(false, true);
});
onHide(() => {
  inventoryPageVisible.value = false;
  quoteInfoDeviceId.value = null;
  app.setDeviceInventoryVisible(false);
  closeReplacementDialogs();
});
const trialPurchaseConfirmation = useTrialPurchaseConfirmation();
const trialConfirming = computed(() => !!trial.pendingCancel || trialPurchaseConfirmation.value);
const trialPresentation = useTrialPresentation(undefined, { retainWhileConfirming: () => trialConfirming.value });
const trialStateReadDenial = useTrialStatePermissionRecovery(() => inventoryPageVisible.value);
defineExpose({ trialStateReadDenial, replacementOutcomePending, replacementSuccessor });
const trialCopy = useTrialFleetCopy();
const cancelTrialBusy = ref(false);
const trialCancelConflict = shallowRef<ReturnType<typeof useFreeTrial>["displayState"]>(null);
const trialCancelLocked = computed(() => {
  const state = trial.displayState;
  if (trialPurchaseConfirmation.value) return true;
  if (!state?.claimNo) return false;
  const original = trial.originalPurchase;
  const current = trialCheckout.outcome;
  return trialExternalPaymentActive(state.claimNo) || original?.kind === "EXTERNAL" || original?.status === "PROCESSING"
    || ((current.status === "processing" || current.status === "submitting" || current.status === "resumable" && current.accepted)
      && current.submission.claimNo === state.claimNo)
    || state === trialCancelConflict.value;
});
watch(() => trial.displayState, state => {
  if (trial.stateReadDenied || state && state !== trialCancelConflict.value) trialCancelConflict.value = null;
});
const quoteInfoDeviceId = ref<string | null>(null);
watch([() => app.accountKey, () => app.accountBindingEpoch], () => {
  quoteInfoDeviceId.value = null;
  trialCancelConflict.value = null;
}, { flush: "sync" });

// A failed trial read cannot remove the account's previously confirmed devices.
// Slot counts and mutations have their own stricter readiness below.
const inventoryReady = computed(() => !remoteApiEnabled || app.remoteFleetHasSnapshot);
const inventoryError = computed(() => !inventoryReady.value && (app.remoteFleetStatus === "error"
  || trial.authorityStatus === "error"
  || (apiRuntimeConfig.environment === "dev" && productCatalogState.status === "error")));
const inventoryLoading = computed(() => !inventoryReady.value && !inventoryError.value);
function refreshInventory(retryTransientAssignments = false) {
  return readShownInventory(() => refreshRemoteFleetAfterCatalog(app.accountKey, retryTransientAssignments));
}
async function retryInventory() {
  await Promise.all([refreshInventory(), trial.poll(Date.now())]);
}
useAutoRecovery({
  failed: () => remoteApiEnabled && app.remoteFleetStatus !== "loading"
    && productCatalogState.status !== "loading" && (app.remoteFleetStatus === "error"
      || (replacementOutcomePending.value && app.remoteWalletAccess.status !== "denied")
      || (app.remoteAssignmentStatus === "error" && !app.remoteAssignmentDenied)
      || (app.remoteFleetHasSnapshot && !app.remoteAssignmentHasSnapshot && app.remoteAssignmentStatus === "idle")
      || (apiRuntimeConfig.environment === "dev" && productCatalogState.status === "error")),
  retry: refreshInventory,
  retryNotBefore: () => replacementOutcomePending.value || app.remoteFleetStatus === "error"
    ? app.fleetRetryNotBefore() : app.assignmentRetryNotBefore(),
  retryOnPullOrReconnect: () => refreshInventory(true),
  repeatMs: 30_000,
  repeatWhile: () => replacementOutcomePending.value && app.remoteWalletAccess.status !== "denied",
  quiet: () => replacementOutcomePending.value && app.remoteFleetHasSnapshot && app.remoteFleetStatus !== "error",
});
useAutoRecovery({
  active: () => !trialClaimSheet.open && !trialConfirming.value,
  failed: () => remoteApiEnabled && trial.lastReadFailed && !trial.stateReadDenied && !trial.authorityResultUnknown,
  retry: () => trial.refreshRemote(),
  retryNotBefore: trial.stateRetryNotBefore,
  repeatMs: 30_000,
  repeatWhile: () => !hasVisiblePullRefresh(),
});

const fleet = useFleetSlots();
const activeDevices = computed(() => app.visibleDevices.filter((d) => d.kind !== "phone" && isActiveSlotDevice(d)));
const inactiveDevices = computed(() => app.visibleDevices.filter(isActivatableInventoryDevice));
const unconfirmedDevices = computed(() => app.visibleDevices.filter((d) => d.kind !== "phone" && requiresActivationConfirmation(d)));
// The separately cached trial is listed unless this account's confirmed fleet says no trial holds a slot.
// Older fleets without trialSlotCount keep the trial read as the only source.
const trialListed = computed(() => trialPresentation.active.value
  && (trialConfirming.value || !(remoteApiEnabled && app.remoteFleetHasSnapshot && app.remoteSlotUsage?.trialSlotCount === 0)));
const inventoryEmpty = computed(() => activeDevices.value.length === 0
  && inactiveDevices.value.length === 0
  && unconfirmedDevices.value.length === 0 && !trialListed.value);

// Trial reserves a slot too (shadow device, not in devices[]).
const trialReserved = trialPresentation.reservedSlots;
// Without this account's confirmed fleet snapshot the occupancy is unknown, not zero.
const slotsUsed = computed(() => remoteApiEnabled && (!app.remoteFleetHasSnapshot || app.remoteFleetStatus !== "ready"
  && app.remoteFleetStatus !== "loading") ? null : app.remoteSlotsUsed
    ?? (trialReserved.value === null ? null : app.activeSlotCount + trialReserved.value));
const slotsFull = computed(() => slotsUsed.value === null || slotsUsed.value >= app.slotCap);
const activationReady = computed(() => !remoteApiEnabled
  || (app.remoteFleetStatus === "ready" && trialPresentation.actionsReady.value));
const showSlotsFullWarning = computed(() => slotsUsed.value !== null && slotsFull.value && activationReady.value
  && inactiveDevices.value.some(device => canControlDevice(device) && !device.replacement && !canStartSlotReplacement(device)));
const slotUnavailableText = computed(() => app.remoteFleetStatus === "error" || trial.authorityStatus === "error"
  ? trialCopy.value.slotsUnknown : trialCopy.value.slotsChecking);

const slotMeterLabel = computed(() =>
  slotsUsed.value === null ? slotUnavailableText.value
    : fmt(t.value.myDevices.inventorySlotMeter, { active: slotsUsed.value, max: app.slotCap }),
);

// Hero bays: the trial and activated devices hold slots first, then server-reserved
// (provisioning) slots, then free ones. Unknown capacity shows placeholders only.
type Bay = { key: string; kind: "device" | "trial" | "reserved" | "hidden" | "empty" | "loading"; device?: Device; image?: string;
  name: string; online: boolean; giftTrial?: boolean; stopPending?: boolean; label: string; target: string };
const isGiftTrialStopPending = (d: Device) => isGiftTrialDevice(d)
  && (Boolean(d.giftTrialStopPending) || app.giftTrialStopState(d.id) === "pending");
const deviceOnline = (d: Device) => !isGiftTrialStopPending(d)
  && deviceOnlineState(d, Date.now(), !remoteApiEnabled || app.remoteFleetStatus === "ready" || app.remoteFleetStatus === "loading") === "online";
const replacementCandidates = fleet.replacementCandidates;
const canDeactivateActive = fleet.canDeactivateActive;
const onlyGiftTrialsControllable = fleet.onlyGiftTrialsControllable;
const noCandidateReasonText = computed(() =>
  canDeactivateActive.value ? replacementCopy.value.noCandidateReason
    : onlyGiftTrialsControllable.value ? replacementCopy.value.noCandidateGiftTrial
      : replacementCopy.value.noCandidateLine,
);
const slotsFullWarningText = computed(() => {
  if (canDeactivateActive.value) return t.value.myDevices.inventorySlotsFullWarning;
  if (onlyGiftTrialsControllable.value) return replacementCopy.value.noCandidateGiftTrial;
  return trialListed.value && activeDevices.value.length === 0
    ? replacementCopy.value.noCandidateLine
    : t.value.myDevices.inventorySlotsFullWarning;
});
const slotsFullToast = computed(() => onlyGiftTrialsControllable.value
  ? replacementCopy.value.noCandidateGiftTrial : fmt(t.value.myDevices.inventoryToastSlotsFull, { max: app.slotCap }));
const tasksConfirmed = computed(() => !remoteApiEnabled || app.remoteAssignmentStatus === "ready"
  || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot));
function replacementTiming(device: Device): "idle" | "busy" | null {
  if (device.slotReplacementTiming === "IMMEDIATE") return "idle";
  if (device.slotReplacementTiming === "PENDING") return "busy";
  if (device.slotReplacementTiming === "UNKNOWN") return null;
  // Older fleet responses omit the forecast.
  if (!tasksConfirmed.value || device.recoveryPending) return null;
  const task = device.currentTask;
  if (!task) return "idle";
  return task.status == null || task.status === "CLAIMED" || task.status === "RUNNING" ? "busy" : null;
}
const hasUnknownReplacementTiming = computed(() => replacementCandidates.value.some(device => replacementTiming(device) === null));
const replacementStep = computed(() => replacementDecision.value?.cancel === false ? replacementDecision.value : null);
const replacementEffects = computed(() => {
  const step = replacementStep.value;
  if (!step) return [];
  const copy = replacementCopy.value;
  const currentOldDevice = replacementCandidates.value.find(device => device.id === step.oldDevice.id);
  const timing = currentOldDevice ? replacementTiming(currentOldDevice) : null;
  if (timing === "idle") return [{ icon: "now", text: copy.confirmNow }];
  if (timing === "busy") return [{ icon: "job", text: copy.confirmAfterJob }, { icon: "return", text: copy.confirmReturnUndo }];
  return [{ icon: "info", text: copy.confirm }, { icon: "return", text: copy.confirmReturn }];
});
const undoSides = computed(() => {
  const decision = replacementDecision.value;
  if (!decision?.cancel) return [];
  // A device outside Lite's view (a phone) gets no block: its name and art stay hidden (Lite PRD §5.0).
  return [{ device: decision.oldDevice, fate: replacementCopy.value.cancelKeepsOld }, { device: decision.newDevice, fate: replacementCopy.value.cancelKeepsNew }]
    .filter((side): side is { device: Device; fate: string } => !!side.device && isLiteShownDevice(side.device.id, app.visibleDevices));
});
function deviceSide(device: Device) {
  return { name: deviceName(t.value, device), code: device.instanceNo };
}
// Waiting rows keep the server's names for the pair and add each device's instance number, so same-named devices differ.
function pairSides(pair: PendingDeviceReplacement) {
  const code = (id: number) => app.visibleDevices.find((device) => device.id === String(id))?.instanceNo;
  return { old: { name: pair.oldDeviceName, code: code(pair.oldDeviceId) }, new: { name: pair.newDeviceName, code: code(pair.newDeviceId) } };
}
// Board S6. When the other end is outside Lite's view the strip says 「另一台设备」 and never names it.
function replacementNoteParts(pair: PendingDeviceReplacement, side: "old" | "new") {
  const copy = replacementCopy.value;
  const otherShown = isLiteShownDevice(side === "old" ? pair.newDeviceId : pair.oldDeviceId, app.visibleDevices);
  if (otherShown) return slotCopyParts(side === "old" ? copy.oldWaiting : copy.newWaiting, pairSides(pair));
  return slotCopyParts(side === "old" ? copy.oldWaitingOther : copy.newWaitingOther);
}
// The undo command needs the old device's id and version. A hidden old end (a phone) is still in the full fleet list.
function replacementCounterpart(newDevice: Device) {
  const pair = newDevice.replacement;
  return pair ? app.devices.find(device => device.id === String(pair.oldDeviceId)) : undefined;
}
function candidateLabel(device: Device) {
  const timing = replacementTiming(device);
  return [deviceName(t.value, device), device.instanceNo, fmt(replacementCopy.value.todayInline, { amount: visibility.mask(fmtMoney(device.todayEarnings)) }),
    timing === "busy" ? replacementCopy.value.rowBusy : timing === "idle" ? replacementCopy.value.rowIdle : ""].filter(Boolean).join(", ");
}

function canStartSlotReplacement(device: Device) {
  return remoteApiEnabled && slotsUsed.value !== null && slotsFull.value && activationReady.value && isActivatableInventoryDevice(device)
    && canControlDevice(device) && !device.replacement;
}
// With a known count the tag counts the drawn bays, so it matches the grid.
const onlineCount = computed(() => slotsUsed.value === null
  ? activeDevices.value.filter(deviceOnline).length + (trialListed.value && trial.status === "active" ? 1 : 0)
  : bays.value.filter((bay) => bay.online).length);
const bays = computed<Bay[]>(() => {
  const blank = (kind: Bay["kind"], i: number): Bay => ({ key: `${kind}:${i}`, kind, name: "", online: false, label: "", target: "" });
  if (slotsUsed.value === null) return Array.from({ length: app.slotCap }, (_, i) => blank("loading", i));
  let list: Bay[] = [];
  if (trialListed.value) {
    const name = trialPresentation.deviceName.value || "—";
    const online = trial.status === "active";
    list.push({ key: "trial", kind: "trial", image: getProductMedia(trialPresentation.productId.value)?.src, name, online,
      label: `${name} · ${trialCopy.value.imageBadge}${online ? " · " + t.value.earn.online : ""}`, target: "trial" });
  }
  for (const d of activeDevices.value) {
    const name = deviceName(t.value, d), giftTrial = isGiftTrialDevice(d), stopPending = isGiftTrialStopPending(d), online = deviceOnline(d);
    const label = giftTrial
      ? [name, t.value.giftTrial.sourceLabel, stopPending ? t.value.giftTrial.stopConfirming : online ? t.value.earn.online : ""].filter(Boolean).join(" · ")
      : (online ? `${name} · ${t.value.earn.online}` : name);
    list.push({ key: d.id, kind: "device", device: d, name, online, giftTrial, stopPending, label, target: d.id });
  }
  // The fleet's count decides exactly how many bays are free, in both directions (as in use-fleet-slots).
  // Its order reservations are kept first; more drawn items than the rest means a stale snapshot,
  // and the separately read trial goes first.
  const used = Math.min(slotsUsed.value, app.slotCap);
  const reserved = Math.min(app.remoteSlotUsage?.reservedSlotCount ?? 0, used);
  if (list.length > used - reserved) list = list.filter((bay) => bay.kind !== "trial").slice(0, used - reserved);
  for (let i = 0; i < reserved; i++) list.push(blank("reserved", i));
  // Hidden phones and slots not yet classified (e.g. the trial read is pending) stay occupied, never clickable.
  while (list.length < used) list.push(blank("hidden", list.length));
  while (list.length < app.slotCap) list.push(blank("empty", list.length));
  return list;
});
function openBay(target: string) {
  if (typeof document === "undefined") return;
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(`device-card-${target}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
}

// Deactivate sheet (running-task branch) — page-driven (no chassis store).
const { sheetDevice, handleDeactivate, onSheetWait, onSheetForce, runRemoteDeviceCommand,
  giftTrialTarget, giftTrialSubmitting, cancelGiftTrialStop, confirmGiftTrialStop } = useDeviceDeactivation();
const giftTrialDialogDevice = computed<Device | null>(() =>
  giftTrialTarget.value && !("deviceId" in giftTrialTarget.value) ? giftTrialTarget.value : null);
const giftTrialDialogName = computed(() =>
  giftTrialDialogDevice.value ? deviceName(t.value, giftTrialDialogDevice.value) : "");
const giftTrialDialogInstanceNo = computed(() => giftTrialDialogDevice.value?.instanceNo ?? "");
const giftTrialStopConsequences = computed(() => [t.value.giftTrial.stopJobUnpaid, t.value.giftTrial.stopNoRestart]);
let deactivateRequest = 0;
onUnload(() => {
  inventoryPageVisible.value = false;
  app.setDeviceInventoryVisible(false);
  closeReplacementDialogs();
  deactivateRequest += 1;
});
onLoad(async options => {
  const query = new URLSearchParams(takeNavigationQuery('/pages/me/devices'));
  const id = options?.deactivate || query.get('deactivate') || '';
  const replacementId = options?.replaceDeviceId || query.get('replaceDeviceId');
  const cancelId = options?.cancelReplacementId || query.get('cancelReplacementId');
  if (!id && !replacementId && !cancelId) return;
  const request = ++deactivateRequest;
  const scope = captureAccountScope();
  const pageEpoch = replacementPageEpoch;
  if (remoteApiEnabled && !await refreshRemoteFleetAfterCatalog(app.accountKey)) return;
  if (request !== deactivateRequest || !isCurrentAccountScope(scope)) return;
  if (replacementId || cancelId) {
    if (pageEpoch !== replacementPageEpoch) return;
    const device = inactiveDevices.value.find(item => item.id === (cancelId || replacementId));
    if (!device) return;
    if (cancelId) await cancelSlotReplacement(device);
    else openSlotReplacement(device);
    return;
  }
  const device = activeDevices.value.find(item => item.id === id);
  if (device) await handleDeactivate(device);
});

const { tradeinStrip: readTradeinStrip, handleTradein, tradeinQuote } = useTradeinStrip(() => inventoryPageVisible.value);
const ladderConfig = ref<Pick<CanonicalTradeinConfig, "creditRatesPct" | "outputRatioCutsPct"> | null>(null);
const ladderConfigFailed = ref(false);
let ladderConfigGeneration = 0;
const openedTradeinInfo = () => remoteApiEnabled && inventoryPageVisible.value && !app.deviceControlRestricted ? quoteInfoDeviceId.value : null;

async function loadLadderConfig(retry = false) {
  if (!openedTradeinInfo()) return;
  const generation = ladderConfigGeneration;
  const scope = captureAccountScope();
  const current = () => generation === ladderConfigGeneration && isCurrentAccountScope(scope);
  ladderConfigFailed.value = false;
  if (retry) invalidatePassiveTabRead("tradein-config");
  try {
    const { creditRatesPct, outputRatioCutsPct } = await runPassiveTabRead("tradein-config", () => deviceE3Api.tradeinConfig());
    if (current()) ladderConfig.value = { creditRatesPct, outputRatioCutsPct };
  } catch {
    if (current()) ladderConfigFailed.value = true;
  }
}

watch([openedTradeinInfo, () => apiRuntimeConfig.environment, () => apiRuntimeConfig.baseUrl], () => {
  ladderConfigGeneration += 1;
  ladderConfig.value = null;
  ladderConfigFailed.value = false;
  void loadLadderConfig();
}, { flush: "sync" });
onUnmounted(() => { ladderConfigGeneration += 1; });

useAutoRecovery({
  active: () => openedTradeinInfo() !== null,
  failed: () => {
    return openedTradeinInfo() !== null && ladderConfigFailed.value;
  },
  retry: () => loadLadderConfig(true),
  repeatMs: 30_000,
});

function tradeinStrip(device: Device) {
  const strip = readTradeinStrip(device);
  if (openedTradeinInfo() !== device.id) return strip;
  return {
    ...strip,
    tradeinLadderConfig: ladderConfig.value ?? undefined,
    tradeinLadderQuote: tradeinQuote(device.id) ?? undefined,
  };
}

function openSlotReplacement(device: Device) {
  if (!canControlDevice(device) || replacementBusy.value || !isActivatableInventoryDevice(device) || device.replacement) return;
  const unresolved = replacementReadback.value;
  if (unresolved && (unresolved.operation !== "replace" || String(unresolved.payload.newDeviceId) !== device.id)) return;
  if (!replacementCandidates.value.length) {
    toast.info(onlyGiftTrialsControllable.value ? replacementCopy.value.noCandidateGiftTrial : replacementCopy.value.noCandidate);
    return;
  }
  replacementDevice.value = device;
  // One candidate: nothing to choose, so the sheet opens on its confirm step.
  if (replacementCandidates.value.length === 1) void confirmSlotReplacement(replacementCandidates.value[0]);
}

async function confirmSlotReplacement(oldDevice: Device) {
  const newDevice = replacementDevice.value;
  if (!newDevice) return;
  await runSlotReplacement({ cancel: false, oldDevice, newDevice });
}

function replacementSuccessor(oldDevice: Device) {
  const pair = oldDevice.replacement;
  if (pair?.oldDeviceId !== Number(oldDevice.id) || oldDevice.rowVersion == null) return;
  const device = app.devices.find(item => item.id === String(pair.newDeviceId));
  const rowVersion = device?.rowVersion ?? pair.newExpectedVersion;
  if (rowVersion != null) return { id: String(pair.newDeviceId), rowVersion, device };
}

async function cancelSlotReplacement(device: Device) {
  if (!canControlDevice(device)) return;
  const pair = device.replacement;
  if (!pair) return;
  if (pair.oldDeviceId === Number(device.id)) {
    const successor = replacementSuccessor(device);
    if (successor) await runSlotReplacement({ cancel: true, oldDevice: device, newDevice: successor.device,
      newDeviceId: pair.newDeviceId, newVersion: successor.rowVersion });
    return;
  }
  const oldDevice = replacementCounterpart(device);
  if (oldDevice && device.rowVersion != null) await runSlotReplacement({ cancel: true, oldDevice, newDevice: device,
    newDeviceId: pair.newDeviceId, newVersion: device.rowVersion });
}

function isSlotReplacementRefusal(error: unknown): boolean {
  return isApiRefusal(error, 403, "DEVICE_FORBIDDEN", "CANONICAL_PRODUCTION_USER_REQUIRED", "USER_SUBJECT_REQUIRED")
    || isApiRefusal(error, 404, "DEVICE_NOT_FOUND", "USER_NOT_FOUND")
    || isApiRefusal(error, 409, "DEVICE_VERSION_CONFLICT", "DEVICE_REPLACEMENT_STATE_CHANGED",
      "DEVICE_REPLACEMENT_PENDING", "DEVICE_STATE_CONFLICT", "DEVICE_FORBIDDEN", "USER_EVENT_ATTRIBUTION_UNAVAILABLE",
      "COMPUTE_V2_LEGACY_REQUEST_UNRESOLVED", "COMPUTE_V2_OWNER_CHANGED", "SIMULATED_TASKS_UNAVAILABLE",
      "IDEMPOTENCY_PREVIOUS_REQUEST_FAILED")
    || isApiRefusal(error, 422, "DEVICE_ID_REQUIRED", "DEVICE_VERSION_REQUIRED",
      "IDEMPOTENCY_KEY_REQUIRED", "IDEMPOTENCY_KEY_INVALID");
}

function finishReplacement(command: ReplacementReadback) {
  try {
    finishDeviceCommand(command.accountKey, command.operation, command.pairKey, command.payload.oldExpectedVersion);
  } catch {
    // A local storage failure cannot change a confirmed server result.
  }
}
function showReplacementResult(status: DeviceReplacementResult["status"]) {
  if (!inventoryPageVisible.value) return;
  closeReplacementToast();
  if (status === "PENDING") replacementToastId = toast.info(replacementCopy.value.pending);
  if (status === "COMPLETED") replacementToastId = toast.success(replacementCopy.value.completed);
  if (status === "CANCELLED") replacementToastId = toast.success(replacementCopy.value.cancelled);
}
function reconcileReplacement() {
  const command = replacementReadback.value;
  if (!command || !isCurrentAccountScope(command.scope) || app.remoteFleetStatus !== "ready") return;
  const { oldDeviceId, newDeviceId, oldExpectedVersion } = command.payload;
  const latestNew = app.devices.find(device => device.id === String(newDeviceId));
  const latestOld = app.devices.find(device => device.id === String(oldDeviceId));
  const pair = latestNew?.replacement ?? latestOld?.replacement;
  let status: DeviceReplacementResult["status"] | undefined;
  if (command.operation === "replace") {
    if (pair?.oldDeviceId === oldDeviceId && pair.newDeviceId === newDeviceId) status = "PENDING";
    else if (latestNew && latestOld && latestNew.activatedAt !== null && latestOld.activatedAt === null
      && !latestOld.activationUnconfirmed) status = "COMPLETED";
  } else if (latestOld && (!latestNew || (latestNew.activatedAt === null && !latestNew.replacement))
      && latestOld.activatedAt !== null && !latestOld.pendingDeactivate && !latestOld.replacement
      && latestOld.rowVersion != null && latestOld.rowVersion > oldExpectedVersion) {
    status = "CANCELLED";
  }
  if (!status) return;
  replacementReadback.value = null;
  finishReplacement(command);
  showReplacementResult(status);
}

async function runSlotReplacement(decision: ReplacementDecision) {
  if (app.deviceControlRestricted || replacementBusy.value) return;
  const { oldDevice, cancel } = decision;
  const unresolved = replacementReadback.value;
  const operation = cancel ? "cancel-replacement" : "replace";
  const oldVersion = oldDevice.rowVersion;
  const newDeviceId = decision.cancel ? decision.newDeviceId : Number(decision.newDevice.id);
  const newVersion = decision.cancel ? decision.newVersion : decision.newDevice.rowVersion;
  const pairKey = [oldDevice.id, newDeviceId, newVersion].join(":");
  // An explicit retry may reuse the original command while the readback is still inconclusive.
  if (unresolved && (unresolved.operation !== operation || unresolved.pairKey !== pairKey
      || unresolved.payload.oldExpectedVersion !== oldVersion)) return;
  const scope = captureAccountScope();
  const accountKey = app.accountKey;
  const pageEpoch = replacementPageEpoch;
  const currentPage = () => pageEpoch === replacementPageEpoch && isCurrentAccountScope(scope);
  replacementBusy.value = true;
  let refresh = false;
  try {
    const accepted = await askReplacementDecision(decision);
    if (!accepted || !currentPage() || unresolved !== replacementReadback.value) return;
    replacementSubmitting.value = true;
    if (oldVersion == null || newVersion == null) {
      toast.warn(replacementCopy.value.retry);
      return;
    }
    const payload = { oldDeviceId: Number(oldDevice.id), newDeviceId,
      oldExpectedVersion: oldVersion, newExpectedVersion: newVersion };
    const command: ReplacementReadback = { accountKey, scope, operation, pairKey, payload };
    let key: string;
    try {
      key = acquireDeviceCommandKey(accountKey, operation, pairKey, oldVersion);
    } catch {
      toast.warn(replacementCopy.value.retry);
      return;
    }
    refresh = true;
    try {
      const result = await (cancel
        ? deviceE3Api.cancelDeviceReplacement(payload, key)
        : deviceE3Api.replaceDevice(payload, key));
      finishReplacement(command);
      if (replacementReadback.value === unresolved) {
        replacementReadback.value = null;
        if (currentPage()) showReplacementResult(result.status);
      }
    } catch (error) {
      if (isSlotReplacementRefusal(error)) {
        finishReplacement(command);
        if (replacementReadback.value === unresolved) {
          replacementReadback.value = null;
          if (currentPage()) toast.warn(replacementCopy.value.retry);
        }
      } else if (isCurrentAccountScope(scope) && replacementReadback.value === unresolved) {
        replacementReadback.value = command;
      }
    }
  } finally {
    replacementSubmitting.value = false;
    replacementBusy.value = false;
    if (currentPage()) {
      replacementDecision.value = null;
      if (!cancel) replacementDevice.value = null;
    }
    if (refresh && isCurrentAccountScope(scope) && await app.refreshRemoteFleet()) reconcileReplacement();
  }
}

async function handleActivate(d: Device) {
  if (!canControlDevice(d)) return;
  if (requiresActivationConfirmation(d)) {
    toast.warn(t.value.myDevices.inventoryActivationUnconfirmed);
    return;
  }
  if (d.kind === "phone") return;
  if (slotsUsed.value === null || !activationReady.value) {
    toast.warn(slotUnavailableText.value);
    return;
  }
  if (slotsFull.value) {
    toast.warn(slotsFullToast.value);
    return;
  }
  if (remoteApiEnabled) {
    await runRemoteDeviceCommand(d, "activate");
    return;
  }
  // Mock-only projection keeps the prototype slot simulation.
  const ok = app.activateDevice(d.id, trialReserved.value ?? 0);
  if (ok) {
    toast.success(fmt(t.value.myDevices.inventoryToastActivated, { deviceName: deviceName(t.value, d) }));
  } else {
    toast.warn(slotsFullToast.value);
  }
}

async function handleCancelTrial() {
  if (cancelTrialBusy.value || trial.pendingCancel || trialCancelLocked.value || !trialPresentation.actionsReady.value || trial.status !== "active") return;
  const accountKey = app.accountKey;
  const bindingEpoch = app.accountBindingEpoch;
  cancelTrialBusy.value = true;
  try {
    const ok = await uiConfirm({
      title: t.value.trial.cancelConfirmTitle,
      message: t.value.trial.cancelConfirmMsg,
      confirmLabel: t.value.trial.cancelConfirmOk,
      cancelLabel: t.value.trial.cancelConfirmKeep,
    });
    if (!ok || accountKey !== app.accountKey || bindingEpoch !== app.accountBindingEpoch
      || trialCancelLocked.value || !trialPresentation.actionsReady.value || trial.status !== "active") return;
    const claimNo = trial.authorityClaimNo;
    const result = await trial.cancel();
    if (accountKey !== app.accountKey || bindingEpoch !== app.accountBindingEpoch) return;
    if (result.ok && !remoteApiEnabled) {
      toast.info(t.value.trial.toastCancelled);
    }
    else if (result.reason === "payment-in-progress") {
      const state = trial.displayState;
      if (state && state.claimNo === claimNo && !trial.originalPurchase) trialCancelConflict.value = state;
    } else if (result.reason === "storage-unavailable") toast.warn(t.value.errors.txNotSavedTitle);
    else if (!result.ok && result.reason !== "confirming" && result.reason !== "not-executed") toast.warn(t.value.trial.cancelError);
  } finally {
    cancelTrialBusy.value = false;
  }
}

function goStore() {
  navReset({ url: "/pages/store/store", fail: () => {} });
}

</script>

<style scoped>
/* Waiting strips on the pair's rows (board S6): warning tint with a clock, the description role; a name and its instance number never split. */
.device-replacement-note { display: flex; align-items: flex-start; gap: 6px; margin-top: 12px; padding: 8px; border-radius: 8px; background: color-mix(in srgb, var(--v5-warning) 12%, transparent); color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.device-replacement-note > svg { flex: none; margin-top: calc((var(--ui-type-description-lh) - 14px) / 2); }
.device-replacement-note__text { min-width: 0; overflow-wrap: break-word; }
/* A device in a sentence is one unit: the name stays whole and its instance number gives way in the middle (03 §3.6.1).
   When the unit does not fit after the text before it, it moves whole to the next line. */
.device-replacement-name { display: inline-flex; max-width: 100%; align-items: baseline; gap: 0 .3em; }
.device-replacement-name__text { flex: none; white-space: nowrap; }
/* Instance numbers are codes (NxCodeValue): JetBrains Mono on one line, the middle gives way when room runs out (03 §3.6.1),
   in the auxiliary-figure size. */
.device-replacement-code { max-width: 100%; color: var(--v5-ink-3); font: var(--ui-type-inline-figure-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric); letter-spacing: 0; }
.device-replacement-note .device-replacement-code { color: inherit; line-height: inherit; }
.device-replacement-undo { display: inline-flex; align-items: center; min-height: 44px; padding: 0 2px; white-space: nowrap; cursor: pointer; }
.device-replacement-undo[aria-disabled="true"] { opacity: .5; cursor: default; }
.device-replacement-undo:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.device-replacement-reason { display: block; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); overflow-wrap: break-word; text-wrap: balance; }
.device-replacement-reason__more { display: inline-block; margin: 0 1px; vertical-align: -3px; }
.device-replacement-row :deep(.device-inventory-row__foot),
.device-replacement-row :deep(.device-inventory-row__actions) { flex-wrap: wrap; }
.device-replacement-row :deep(.device-inventory-row__actions) { max-width: 100%; justify-content: flex-end; }
/* Replacement sheet (boards S2, S4, S5): blocks 16 apart, the quiet exit last. */
.device-replacement-sheet { display: flex; flex-direction: column; gap: 16px; }
.device-replacement-lead { display: flex; align-items: center; gap: 8px; }
.device-replacement-lead__art { flex: none; width: 36px; height: 36px; margin: -4px 0; }
.device-replacement-lead__text { min-width: 0; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.device-replacement-lead__text .device-replacement-code { line-height: inherit; }
/* A job read that failed is a status line (10.2): warning icon, body ink. */
.device-replacement-job-note { display: flex; align-items: flex-start; gap: 8px; margin-top: -4px; color: var(--v5-ink-2); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.device-replacement-job-note > svg { flex: none; margin-top: calc((var(--ui-type-description-lh) - 16px) / 2); color: var(--v5-warning-ink); }
.device-replacement-list { overflow: hidden; padding: 4px 0; border-radius: var(--v5-radius-m); background: var(--v5-surface-2); }
.device-replacement-target { display: flex; align-items: center; gap: 12px; padding: var(--ui-space-row-y) 12px var(--ui-space-row-y) 8px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.device-replacement-target + .device-replacement-target { border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.device-replacement-target:active { background: color-mix(in srgb, var(--v5-ink) 4%, transparent); }
.device-replacement-target:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.device-replacement-target__art { flex: none; width: 64px; height: 64px; margin: -4px 0; }
.device-replacement-target__meta { flex: 1 1 auto; min-width: 0; }
.device-replacement-target__name { display: block; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
/* The code gives way before the day's figure (03 §3.6.1): one line, the code shrinks to its prefix … tail. */
.device-replacement-target__line { display: flex; align-items: baseline; column-gap: 6px; margin-top: 2px; }
.device-replacement-target__line .device-replacement-code { line-height: var(--ui-type-list-subtitle-lh); }
.device-replacement-target__today, .device-replacement-target__time { color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); font-variant-numeric: tabular-nums; }
.device-replacement-target__today { flex: none; white-space: nowrap; }
.device-replacement-target__time { display: block; margin-top: 2px; overflow-wrap: break-word; }
.device-replacement-target__chev { display: flex; flex: none; margin-left: -4px; color: var(--v5-ink-4); }
.device-replacement-quiet { margin-block: 12px; }
/* Confirm step (board S4/S5, the B-6a composition): the arriving machine on its stage, then the row it swaps out. */
.device-replacement-arrive { display: flex; flex-direction: column; align-items: center; text-align: center; }
.device-replacement-arrive__stage { position: relative; display: grid; place-items: center; width: 180px; height: 120px; }
.device-replacement-arrive__floor { position: absolute; left: 50%; bottom: 14px; width: 140px; height: 20px; transform: translateX(-50%); border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-ink) 16%, transparent), transparent); pointer-events: none; }
.device-replacement-arrive__art { position: relative; width: 128px; height: 128px; }
.device-replacement-arrive__name { display: block; margin-bottom: 4px; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.device-replacement-yield { display: flex; align-items: center; gap: 12px; padding: 8px 16px 8px 8px; border-radius: var(--v5-radius-m); background: var(--v5-surface-2); }
.device-replacement-yield__art { flex: none; width: 52px; height: 52px; margin: -2px 0; }
.device-replacement-yield__meta { display: flex; flex: 1 1 auto; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; }
.device-replacement-yield__name { overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.device-replacement-online { display: inline-flex; flex: none; align-items: center; gap: 6px; white-space: nowrap; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.device-replacement-online__dot { width: 6px; height: 6px; border-radius: 50%; background: var(--v5-success-ink); }
/* What happens next: a neutral icon and main-ink text (it reassures, so no warning colour). */
.device-replacement-effects { display: flex; flex-direction: column; gap: 8px; }
.device-replacement-effect { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-ink-3); }
.device-replacement-effect > svg { flex: none; margin-top: calc((var(--ui-type-description-lh) - 16px) / 2); }
.device-replacement-effect__text { min-width: 0; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
/* Undo dialog (board S7): where each device goes, one surface-2 block. */
.device-replacement-fate { align-self: stretch; margin-top: 16px; padding: 4px 0; border-radius: var(--v5-radius-m); background: var(--v5-surface-2); text-align: left; }
.device-replacement-fate__row { display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 6px; }
.device-replacement-fate__row + .device-replacement-fate__row { border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.device-replacement-fate__art { flex: none; width: 48px; height: 48px; margin: -4px 0; }
.device-replacement-fate__meta { flex: 1 1 auto; min-width: 0; }
.device-replacement-fate__name { display: block; overflow-wrap: break-word; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.device-replacement-fate__sub { display: flex; align-items: baseline; column-gap: 6px; margin-top: 2px; color: var(--v5-ink-3); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.device-replacement-fate__sub .device-replacement-code { line-height: var(--ui-type-list-subtitle-lh); }
/* Beside a code the fate keeps its full width and wraps only once the code is down to prefix … tail. */
.device-replacement-code + .device-replacement-fate__text { flex: 0 0 auto; max-width: calc(100% - 11ch - 6px); overflow-wrap: break-word; }
@media (max-width: 374px) {
  .device-replacement-target { gap: 10px; }
  .device-replacement-target__art { width: 52px; height: 52px; }
}
.device-stage { position: relative; margin-top: 15px; }
.device-stage__aura { position: absolute; inset: -8px -6px; pointer-events: none; }
.device-stage__aura > view { position: absolute; width: 190px; height: 150px; border-radius: 50%; filter: blur(42px); }
.device-stage__aura > view:first-child { left: -10px; top: -6px; background: color-mix(in srgb, var(--v5-tech-cyan) 22%, transparent); }
.device-stage__aura > view:last-child { right: -10px; bottom: 20px; background: color-mix(in srgb, var(--v5-aura-sky) 28%, transparent); }
[data-theme="light"] .device-stage__aura > view:first-child { background: color-mix(in srgb, var(--v5-tech-cyan) 16%, transparent); }
[data-theme="light"] .device-stage__aura > view:last-child { background: color-mix(in srgb, var(--v5-aura-sky) 18%, transparent); }
/* Page focus block: the stage's cyan as one uniform tint (.nx-tint) over the outer aura; bays sit in it as recessed wells. */
.device-hero { --nx-tint: var(--v5-tech-cyan); --device-bay-well: inset 0 2px 8px rgba(0,0,0,.45); position: relative; padding: 20px; border-radius: var(--v5-radius-xl); }
[data-theme="light"] .device-hero { --device-bay-well: inset 0 1px 4px rgba(20,16,8,.10); }
.device-hero__top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.device-hero__title { display: block; font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.device-hero__count { display: flex; align-items: baseline; gap: 6px; margin-top: 6px; font-family: var(--font-metric); font-variant-numeric: tabular-nums; }
.device-hero__used { font-size: 44px; font-weight: 500; line-height: 48px; letter-spacing: -.02em; }
.device-hero__max { color: var(--v5-ink-3); font-size: 20px; font-weight: 500; line-height: 24px; }
.device-hero__tags { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; padding-top: 2px; }
/* The slot counts are status tags: the shared NxTag (03 §3.8), neutral or warning. */
.device-hero__dot { display: inline-block; width: 7px; height: 7px; margin-right: 6px; vertical-align: 1px; border-radius: 50%; background: var(--v5-success); flex: none; }
.device-hero__loading { display: inline-flex; align-items: center; gap: 8px; color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
.device-hero__spin { width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 2px solid color-mix(in srgb, var(--v5-brand) 25%, transparent); border-top-color: var(--v5-brand); animation: spin 1s linear infinite; }
.device-hero__spin--lg { width: 22px; height: 22px; }
/* Bays and slots in one row share its height when a long device name takes a second line. */
.device-bays__cell { display: grid; min-width: 0; }
.device-bays { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 18px; }
.device-bay-slot { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 112px; box-sizing: border-box; border-radius: var(--v5-radius-m); }
.device-bay-slot--empty { border: 1.5px dashed var(--v5-border-strong); cursor: pointer; }
/* The dashed slot is the control; its plus carries no glass surface inside the tinted hero (P-67). */
.device-bay-slot__plus { display: grid; place-items: center; width: 36px; height: 36px; color: var(--v5-ink-3); }
.device-bay-slot--reserved { border: 1.5px dashed color-mix(in srgb, var(--v5-brand) 60%, transparent); background: color-mix(in srgb, var(--v5-brand) 5%, transparent); color: var(--v5-ink-2); font: 500 12px/16px var(--font-v5); }
.device-bay-slot--loading { background: linear-gradient(100deg, color-mix(in srgb, var(--v5-ink) 4%, transparent) 30%, color-mix(in srgb, var(--v5-ink) 10%, transparent) 50%, color-mix(in srgb, var(--v5-ink) 4%, transparent) 70%); background-size: 300% 100%; animation: device-shimmer 1.6s linear infinite; }
.device-inventory-section { margin-top: var(--ui-space-section-gap, 32px); min-width: 0; }
.device-inventory-section__head { display: flex; align-items: baseline; justify-content: space-between; padding: 0 4px; margin-bottom: 12px; }
.device-inventory-section__title { font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.device-inventory-section__count { color: var(--v5-ink-3); font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); font-variant-numeric: tabular-nums; }
.device-inventory-list { display: flex; flex-direction: column; gap: 12px; }
.device-inventory-warn { display: flex; align-items: center; gap: 6px; margin: 10px 4px 0; color: var(--v5-warning-ink); font: 400 12px/18px var(--font-v5); }
.device-inventory-connections:empty { display: none; }
.device-phone-card { display: grid; grid-template-columns: minmax(0, 1fr) 84px; align-items: center; gap: 12px; padding: 16px; border-radius: var(--ui-radius-surface); border: 1.5px dashed var(--v5-border-strong); background: color-mix(in srgb, var(--v5-ink) 3%, transparent); }
.device-phone-card__title { display: block; font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.device-phone-card__body { display: block; margin-top: 4px; color: var(--v5-ink-3); font: 400 13px/20px var(--font-v5); }
.device-phone-card__cta { display: inline-flex; margin-top: 12px; }
.device-phone-card__art { position: relative; width: 84px; height: 72px; }
.device-phone-card__img { position: absolute; left: 3px; top: 2px; width: 78px; height: 64px; }
.device-page__bar-space { height: calc(110px + env(safe-area-inset-bottom)); }
.device-page__bar { position: absolute; z-index: 36; display: flex; }
.device-page__bar-btn { display: flex; flex: 1; }
.device-page__bar-label { display: flex; align-items: center; gap: 6px; }
@keyframes device-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
@media (prefers-reduced-motion: reduce) { .device-hero__spin, .device-bay-slot--loading { animation: none; } }
</style>
