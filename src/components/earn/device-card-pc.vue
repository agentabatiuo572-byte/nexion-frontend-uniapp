<!--
  DeviceCardPC — ported from Nexion-prototype/app/components/device-card-pc.tsx.
  A single device card on /earn. Sections (conditional on kind + state):
    header (icon · name · gpu · status pill · lifecycle chip) →
    phone states (reconnecting / paused-no-charger / paused-no-network /
      waiting / current task with progress bar) →
    phone background-mode toggles (battery + network demo pills) →
    phone locked-tasks loss-ad →
    dual-currency earnings (today USDT + NEX, est this hour).
  Long-press (480ms) opens a quick menu (Stats / Trade-in). framer-motion
  progress bar → CSS width transition; sub-blocks inlined (each small).

  TickerNumber (source) → plain reactive values (interval re-render ramps them;
  uni has no tween component). Long-press uses touchstart/touchend (uni has no
  pointer events). Movement, touchcancel and unmount cancel the pending hold.
-->
<template>
  <DeviceUnclassifiedCard v-if="liteDeviceVisible && device.kind === 'unknown'" :device="device" />
  <view v-else-if="liteDeviceVisible" ref="loopRef" class="nx-device-card select-none" :class="{ 'earn-stage': stage, 'earn-stage--online': stage && statusOnline && !giftStopPending && !stageOffline && !visibility.hidden, 'nx-loops-paused': stage && !loops.running.value }" :style="rowStyle" :role="stage ? 'tabpanel' : undefined" :aria-label="stage ? displayName : undefined" :data-device-id="device.id" :data-online="statusOnline && !giftStopPending ? 'true' : 'false'" @touchstart="onPressStart" @touchmove="onPressEnd" @touchend="onPressEnd" @touchcancel="onPressEnd">
    <!-- Long-press quick menu (full-viewport bottom sheet).
         🔴 z 790 = 业务半屏带(秩序表单源见 captcha-slider.vue)。原值 200 低于里程碑
         庆祝(780),菜单开着时庆祝盖在上面并吞掉「以旧换新 / 统计」的点击。 -->
    <view
      v-if="menuOpen"
      class="nx-device-quick-menu nx-sheet-fade-in flex items-end"
      style="position: fixed; inset: 0; z-index: 790; background: var(--v5-bg-color-mask)"
      role="dialog"
      aria-modal="true"
      :aria-label="displayName"
      :data-tradein-quote-status="tradeinRow.tradeinQuoteRead?.access.status"
      @click="closeMenu"
    >
      <!-- Mobile action sheet: handle, device header, grouped actions, separate cancel. -->
      <view class="nx-glass-sheet nx-action-sheet nx-sheet-slide-up" @click.stop>
        <view class="nx-action-sheet__handle" aria-hidden="true" />
        <view class="nx-action-sheet__head">
          <text class="nx-action-sheet__title">{{ displayName }}</text>
          <view v-if="isGiftTrial" class="nx-action-sheet__meta nx-action-sheet__meta--gift">
            <template v-if="statusOnline">
              <view class="nx-action-sheet__dot" aria-hidden="true" />
              <text class="nx-action-sheet__online">{{ t.earn.online }}</text>
              <text class="nx-action-sheet__sep" aria-hidden="true">·</text>
            </template>
            <template v-if="device.instanceNo">
              <NxCodeValue class="nx-action-sheet__code" :value="device.instanceNo" :label="displayName" :copyable="false" />
              <text class="nx-action-sheet__sep" aria-hidden="true">·</text>
            </template>
            <text class="nx-action-sheet__source">{{ t.giftTrial.sourceLabel }}</text>
          </view>
          <view v-else class="nx-action-sheet__meta"><view v-if="statusOnline" class="nx-action-sheet__dot" aria-hidden="true" /><text>{{ statusLabel }}<text v-if="displayGpu"> · {{ displayGpu }}</text><text v-if="displayLocation"> · {{ displayLocation }}</text></text></view>
        </view>
        <view class="nx-action-sheet__group" role="group" :aria-label="displayName">
          <view
            v-if="isGiftTrial && giftHasStopEntry"
            class="nx-device-quick-gift-stop nx-action-sheet__row"
            role="button"
            :tabindex="giftStopRowDisabled ? -1 : 0"
            :aria-disabled="giftStopRowDisabled ? 'true' : undefined"
            :aria-describedby="giftStopRowDisabled ? 'nx-device-gift-stop-why' : undefined"
            @click="goGiftStopMenu"
            @keydown.enter.stop.prevent="goGiftStopMenu"
            @keydown.space.stop.prevent="goGiftStopMenu"
          >
            <view class="nx-action-sheet__icon nx-action-sheet__icon--neutral" aria-hidden="true"><NxIcon name="power" :size="18" /></view>
            <view class="nx-action-sheet__copy">
              <text class="nx-action-sheet__label">{{ t.giftTrial.stop }}</text>
              <text id="nx-device-gift-stop-why" class="nx-action-sheet__desc">{{ giftStopRowDesc }}</text>
            </view>
          </view>
          <view v-if="!isGiftTrial && canControlDevice(device) && device.activatedAt !== null" class="nx-device-quick-deactivate nx-action-sheet__row" role="button" :tabindex="device.pendingDeactivate ? -1 : 0" :aria-disabled="!!device.pendingDeactivate" @click="goDeactivateMenu" @keydown.enter.stop.prevent="goDeactivateMenu" @keydown.space.stop.prevent="goDeactivateMenu">
            <view class="nx-action-sheet__icon nx-action-sheet__icon--neutral" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10" /><path d="M6.3 5.3a9 9 0 1 0 11.4 0" /></svg></view>
            <text class="nx-action-sheet__label">{{ device.pendingDeactivate ? t.myDevices.inventoryPendingDeactivateChip : t.myDevices.inventoryRowDeactivate }}</text>
          </view>
          <view v-if="phoneFactsReady && !detailPage" class="nx-device-quick-stats nx-action-sheet__row" role="button" tabindex="0" @click="goStatsMenu" @keydown.enter.stop.prevent="goStatsMenu" @keydown.space.stop.prevent="goStatsMenu">
            <view class="nx-action-sheet__icon nx-action-sheet__icon--info" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v16a2 2 0 0 0 2 2h16" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></svg></view>
            <text class="nx-action-sheet__label">{{ t.earn.quickMenu.stats }}</text>
            <svg class="nx-action-sheet__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <!-- 升级置换 says which kind of no (S10): a quote read that is limited or failing retries by itself; a refusal names it; a
               device with no trade-in target has no row. The reason is the row's description. -->
          <view v-if="!isGiftTrial && canControlDevice(device) && (tradeinRow.tradeinCtaLabel || tradeinMenuReason)" class="nx-device-quick-tradein nx-action-sheet__row" role="button" :tabindex="tradeinRow.tradeinCtaLabel ? 0 : -1" :aria-disabled="!tradeinRow.tradeinCtaLabel" :aria-describedby="tradeinMenuReason ? 'nx-device-tradein-why' : undefined" @click="goTradeinMenu" @keydown.enter.stop.prevent="goTradeinMenu" @keydown.space.stop.prevent="goTradeinMenu">
            <view class="nx-action-sheet__icon nx-action-sheet__icon--brand" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-4 4" /><path d="M3 7h18" /><path d="M7 21l-4-4 4-4" /><path d="M21 17H3" /></svg></view>
            <view class="nx-action-sheet__copy"><text class="nx-action-sheet__label">{{ t.earn.quickMenu.tradein }}</text><text v-if="tradeinMenuReason" id="nx-device-tradein-why" class="nx-action-sheet__desc">{{ tradeinMenuReason }}</text></view>
            <svg v-if="tradeinRow.tradeinCtaLabel" class="nx-action-sheet__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
        </view>
        <view class="nx-action-sheet__cancel" role="button" tabindex="0" @click="closeMenu" @keydown.enter.prevent="closeMenu" @keydown.space.prevent="closeMenu"><LiquidGlass :radius="24" tone="control" /><text>{{ t.earn.quickMenu.cancel }}</text></view>
      </view>
    </view>
    <!-- 有任务时的取消激活三选一(等完成 / 强制 / 返回),就地弹出;拦截触摸,长按不穿透到卡片。 -->
    <view v-if="deactivation.sheetDevice.value" @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop>
      <DeviceDeactivateSheet :device="deactivation.sheetDevice.value" @wait="deactivation.onSheetWait" @force="deactivation.onSheetForce" @dismiss="deactivation.sheetDevice.value = null" />
    </view>
    <!-- 礼品码试用停用确认框(与详情/仓库共用 NxDeviceStopDialog);拦截触摸防止穿透触发卡片长按。 -->
    <view v-if="isGiftTrial && deactivation.giftTrialTarget.value" @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop>
      <NxDeviceStopDialog
        :open="!!deactivation.giftTrialTarget.value"
        :title="t.giftTrial.stopConfirmTitle"
        :device-name="giftStopDialogName"
        :device-image="giftStopDialogImage"
        :instance-no="giftStopDialogInstanceNo"
        :device-meta="t.giftTrial.sourceLabel"
        :fate-label="t.giftTrial.stopEndsNow"
        :consequences="giftStopConsequences"
        :confirm-label="t.giftTrial.stopConfirm"
        :cancel-label="t.ui.cancel"
        :busy="deactivation.giftTrialSubmitting.value"
        :busy-label="t.giftTrial.stopping"
        @confirm="deactivation.confirmGiftTrialStop"
        @cancel="deactivation.cancelGiftTrialStop"
      />
    </view>

    <view v-if="stage" class="earn-stage__top">
      <view class="earn-stage__id">
        <text class="earn-stage__name" role="heading" aria-level="3">{{ displayName }}</text>
        <template v-if="isGiftTrial">
          <view class="earn-stage__line">
            <view v-if="statusOnline" class="earn-stage__status earn-stage__status--inline"><view class="earn-stage__dot nx-online-dot" aria-hidden="true" /><text class="earn-stage__online-text">{{ t.earn.online }}</text></view>
            <NxSourceTag :label="t.giftTrial.sourceLabel" />
          </view>
          <view class="earn-stage__exp">
            <text v-if="giftEndsText" class="earn-stage__exp-seg">{{ giftEndsText }}</text>
            <text v-if="giftRemainingText" class="earn-stage__exp-seg">{{ giftEndsText ? `· ${giftRemainingText}` : giftRemainingText }}</text>
            <text v-if="!giftEndsText && !giftRemainingText" class="earn-stage__exp-seg">—</text>
          </view>
        </template>
        <view v-else class="earn-stage__status"><view class="earn-stage__dot" :class="{ 'nx-online-dot': statusOnline }" /><text>{{ statusLabel || t.home.deviceOffline }}</text></view>
      </view>
      <view
        v-if="hasQuickMenuActions && (phoneFactsReady || degradable || isGiftTrial)"
        class="earn-stage__more nx-frosted-button"
        :class="{ 'earn-stage__more--disabled': giftMoreDisabled }"
        role="button"
        :tabindex="giftMoreDisabled ? -1 : 0"
        aria-haspopup="dialog"
        :aria-expanded="menuOpen ? 'true' : 'false'"
        :aria-disabled="giftMoreDisabled ? 'true' : undefined"
        :aria-describedby="giftMoreDisabled && giftStopPending ? 'earn-stage-gift-pending' : undefined"
        :aria-label="`${t.home.fleetManage} · ${displayName}`"
        @click.stop="openMenu"
        @keydown.enter.stop.prevent="openMenu"
        @keydown.space.stop.prevent="openMenu"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </view>
    </view>
    <view v-if="stage && isGiftTrial && giftStopPending" class="earn-stage__pending">
      <NxHintRow id="earn-stage-gift-pending" tone="pending" surface="inset" :text="t.giftTrial.stopConfirming" live />
    </view>
    <view v-if="detailPage" class="device-management-heading">
      <view><text class="block device-section-title">{{ t.coreReview.management }}</text><text class="block" :class="{ 'device-status-online': statusOnline }" style="font-size:12px;margin-top:4px" :style="{ color: statusColor }">{{ statusLabel }}</text></view>
      <NxButton v-if="hasQuickMenuActions && (phoneFactsReady || degradable)" size="small" :label="t.home.fleetManage" @click="openMenu" />
    </view>
    <view v-else-if="showManage && hasQuickMenuActions && (phoneFactsReady || degradable)" class="flex justify-end" style="padding:8px 16px"><NxButton size="small" :label="t.home.fleetManage" @click="openMenu" /></view>
    <!-- Collapsed row header (always visible; tap toggles detail) -->
    <view
      v-if="!detailPage && !stage"
      class="nx-device-card__header active:opacity-70 transition-opacity"
      role="button"
      tabindex="0"
      :aria-expanded="expanded"
      aria-haspopup="dialog"
      @click="onRowTap"

      @keydown.enter.prevent="onRowTap" @keydown.space.prevent="onRowTap" @keydown.shift.f10.stop.prevent="openMenu"
      @contextmenu.stop.prevent="openMenu"
    >
      <view class="nx-device-card__main">
        <view class="earn-device-art" aria-hidden="true">
          <DeviceSlot :device="device" :online="false" />
        </view>
        <view class="earn-device-meta">
          <text class="earn-device-name">{{ displayName }}</text>
          <view class="earn-device-status">
            <text class="nx-device-status-label" :class="{ 'device-status-online': statusOnline }" :style="{ color: statusColor }">{{ statusLabel }}</text>
          </view>
        </view>
      </view>
      <view class="nx-device-card__numbers">
        <view class="earn-device-amount">
          <!-- Compact rows use neutral realized earnings; detailed pending/warning states retain their semantics. -->
          <text class="earn-device-amount-label">{{ t.earn.todayEarnings }}</text>
          <text class="earn-device-value tabular-nums">{{ visibility.mask(phoneFactsReady ? formatUsd(device.todayEarnings) : '—') }}</text>
        </view>
        <view class="grid place-items-center shrink-0 active:opacity-60" :style="chevronBtnStyle">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-3)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :style="{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.25s ease' }"><path d="m6 9 6 6 6-6" /></svg>
        </view>
      </view>
    </view>

    <view v-if="!stage && !expanded && task" class="nx-device-current-task" style="padding: 0 20px 16px">
      <text class="block nx-device-section-label">{{ t.earn.currentTask }}</text>
      <text class="block truncate" style="margin-top: 6px; font-size: 13px; color: var(--v5-ink-2)">{{ visibility.mask(task.type) }}</text>
      <TaskV2Status :task="task" :paused="phoneTaskExpired" />
      <view class="flex items-center gap-3" style="margin-top: 10px">
        <view class="flex-1 nx-progress" role="progressbar" :aria-label="t.earn.currentTask" :aria-valuenow="visibility.hidden || progressPct == null ? undefined : progressPct" aria-valuemin="0" aria-valuemax="100">
          <view v-if="!visibility.hidden && progressPct != null" v-viz-inview class="nx-device-task-progress nx-progress__fill nx-viz-grow" :style="progressBarStyle" />
        </view>
        <text class="font-mono-tabular" style="font-size: 12px; color: var(--v5-ink-2)">{{ progressLabel }}</text>
      </view>
      <text v-if="task.status === 'PAUSED' || reconnecting" class="block" style="margin-top: 6px; font-size: 12px; color: var(--v5-warning-ink)">{{ reconnecting ? t.earn.reconnecting : t.earn.phoneTaskPaused }}</text>
      <text v-else-if="awaitingExecutionResultConfirmation" class="block" style="margin-top: 6px; font-size: 12px; color: var(--v5-ink-3)">{{ task?.executionMode === 'SIMULATED' ? computeCopy.confirming : t.earn.taskAwaitingExecutionResultConfirmation }}</text>
    </view>

    <view v-if="!stage && !expanded && phoneFactsReady && !task" class="nx-device-current-task-empty" style="padding:0 20px 16px;font-size:12px;color:var(--v5-ink-3)"><text>{{ taskHistoryReady ? t.earn.noCurrentTask : t.earn.runtimeUnknown }}</text></view>

    <!-- Detail body (expanded; accordion) -->
    <view v-if="expanded || stage" class="nx-device-card__details" :class="{ 'earn-stage__body': stage }">
      <view v-if="!phoneFactsReady" class="mx-5 mb-4 rounded-xl" style="padding: 12px; background: var(--v5-brand-soft)" role="status">
        <text class="block" style="font-size: 13px; font-weight: 600; color: var(--v5-ink)">{{ phoneActivationGuidance.title }}</text>
        <text class="block" style="margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--v5-ink-2)">{{ phoneActivationGuidance.body }}</text>
        <view v-if="nativePhoneAvailable && canControlDevice(device)" class="inline-flex items-center active:opacity-70" style="min-height: 44px; margin-top: 4px; color: var(--v5-brand); font-size: 12px; font-weight: 600" role="button" tabindex="0" @click.stop="goPhoneBinding"  @keydown.enter.stop.prevent="goPhoneBinding" @keydown.space.stop.prevent="goPhoneBinding"><text class="nx-after-arrow">{{ t.myDevices.phoneActivationCta }}</text></view>
      </view>
      <PhoneComputeStatus v-if="remoteApiEnabled && device.kind === 'phone'" :device-id="device.id" />
      <template v-if="stage">
        <view v-if="stageOffline" class="earn-stage__offline-art" aria-hidden="true"><DeviceArt class="earn-stage__offline-image" :device="device" /><view class="earn-stage__floor" /></view>
        <JobGauge v-else :progress="gaugeProgress" :idle="gaugeIdle" :live="gaugeProgress != null && jobRunning" :label="task ? visibility.mask(task.type) : t.earn.currentTask"><DeviceArt :device="device" /></JobGauge>
        <view v-if="stageJob === 'task' && task" class="earn-stage__job">
          <view class="earn-stage__job-name"><view v-if="!visibility.hidden" class="earn-stage__eq" :class="{ 'earn-stage__eq--running': jobRunning, 'earn-stage__eq--off': isGiftTrial && (giftStopPending || !jobRunning) }" aria-hidden="true"><view /><view /><view /></view><text class="earn-stage__job-title">{{ visibility.mask(task.type) }}</text></view>
          <text class="earn-stage__pct">{{ visibility.hidden ? '••••' : progressPct == null ? '—' : progressPct }}<text v-if="!visibility.hidden && progressPct != null" class="earn-stage__pct-unit">%</text></text>
          <text v-if="task.status === 'PAUSED'" class="earn-stage__note earn-stage__note--warn">{{ t.earn.phoneTaskPaused }}</text>
          <text v-else-if="awaitingExecutionResultConfirmation" class="earn-stage__note">{{ task?.executionMode === 'SIMULATED' ? computeCopy.confirming : t.earn.taskAwaitingExecutionResultConfirmation }}</text>
          <TaskV2Status :task="task" :paused="phoneTaskExpired" />
        </view>
        <view v-else-if="stageJob === 'idle'" class="earn-stage__job"><view class="earn-stage__idle"><view v-if="taskHistoryReady" class="earn-stage__wait" aria-hidden="true" /><text>{{ taskHistoryReady ? t.earn.noCurrentTask : t.earn.runtimeUnknown }}</text></view></view>
        <view v-else-if="stageJob === 'status'" class="earn-stage__job"><view class="earn-stage__idle"><text>{{ statusLabel }}</text></view></view>
      </template>
      <!-- device identity: gpu · location + lifecycle chip -->
      <view v-if="!stage" class="flex items-center justify-between gap-2" style="padding: 0 20px 12px">
        <text class="min-w-0 truncate" style="font-size: 12px; color: var(--v5-ink-3)">{{ displayGpu }}<text v-if="displayLocation"><text style="color: var(--v5-ink-4); margin: 0 6px">·</text>{{ displayLocation }}</text></text>
        <view v-if="phoneFactsReady && degradable && inSubsidy" class="nx-device-explainer inline-flex items-center gap-1 shrink-0 active:opacity-70" :style="subsidyChipStyle" role="button" tabindex="0" @click.stop="openExplainer"  @keydown.enter.stop.prevent="openExplainer" @keydown.space.stop.prevent="openExplainer">
          <text>{{ subsidyText }}</text>
        </view>
        <!-- Capacity is only flagged once it falls below 70%; the tag opens the capacity explainer. -->
        <view v-else-if="phoneFactsReady && degradable && lifecycle && lifecycle.efficiency < 0.7" class="nx-device-explainer nx-capacity-tag shrink-0 active:opacity-70" role="button" tabindex="0" :aria-label="`${t.earn.capacityChipLabel} ${visibility.mask((lifecycle.efficiency * 100).toFixed(0))}% · ${monthsLabel} · ${t.earn.capExplainS1Title}`" @click.stop="openExplainer"  @keydown.enter.stop.prevent="openExplainer" @keydown.space.stop.prevent="openExplainer">
          <NxTag tone="warning">{{ t.earn.capacityChipLabel }} {{ visibility.mask((lifecycle.efficiency * 100).toFixed(0)) }}% · {{ monthsLabel }}<svg class="nx-capacity-tag__chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></NxTag>
        </view>
      </view>

      <view v-if="phoneFactsReady && !task && taskLockRemainingMinutes > 0" class="flex items-center justify-between"
        style="margin: 0 20px 12px; padding: 9px 11px; border-radius: 9px; background: color-mix(in srgb, var(--v5-warning) 10%, transparent)"
        :data-task-lock-until="device.taskLockUntil">
        <text style="font-size: 12px; color: var(--v5-warning-ink)">{{ t.earn.taskLockTitle }}</text>
        <text class="tabular-nums" style="font-size: 12px; color: var(--v5-ink-2)">{{ fmt(t.earn.taskLockRemaining, { n: taskLockRemainingMinutes }) }}</text>
      </view>

      <!-- FEAT-DEV01: task-capacity readout(补贴期内隐藏百分比只显 badge;tap → W-CAP1 说明弹层) -->
      <view v-if="!stage && phoneFactsReady && degradable && !inSubsidy && lifecycle" class="nx-device-explainer flex items-center justify-between gap-2 active:opacity-70" style="padding: 0 20px 12px" role="button" tabindex="0" @click.stop="openExplainer"  @keydown.enter.stop.prevent="openExplainer" @keydown.space.stop.prevent="openExplainer">
        <text class="min-w-0 truncate" :style="capacityRowStyle">{{ capacityRowText }}</text>
        <svg class="shrink-0" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
      </view>

      <!-- Capacity floor keeps its existing store entry. -->
      <view v-if="!isGiftTrial && phoneFactsReady && capacityFloored" style="padding: 0 20px 12px">
        <view class="w-full grid place-items-center active:scale-[0.98]" :style="flooredCtaStyle" role="button" tabindex="0" @click.stop="goUnlockHw"  @keydown.enter.stop.prevent="goUnlockHw" @keydown.space.stop.prevent="goUnlockHw">
          <text :style="flooredCtaLabelStyle">{{ t.earn.capExplainCta }}</text>
        </view>
      </view>

    <!-- Server phones expose calibrated capacity; local factors are not measured live TOPS. -->
    <view v-if="phoneFactsReady && device.kind === 'phone' && device.capacitySource === 'server'" style="padding: 0 20px 12px">
      <view class="flex items-center justify-between gap-2">
        <text class="nx-device-section-label">{{ t.earn.hashCapability }}</text>
        <view class="flex items-center gap-1.5">
          <text class="tabular-nums" style="font-family: var(--font-v5); font-size: 15px; font-weight: 600; color: var(--v5-ink-2)">{{ visibility.mask(baselineTops == null ? '-' : `${baselineTops} ${t.onboarding.phoneComputeUnit}`) }}</text>
          <text v-if="capTier != null" style="font-size: 12px; color: var(--v5-ink-3)">{{ visibility.mask(fmt(t.earn.hashTier, { n: capTier })) }}</text>
        </view>
      </view>
      <text v-if="baselineTops == null" class="block" style="font-size: 12px; color: var(--v5-ink-3)">{{ t.earn.hashCapabilityUnknown }}</text>
    </view>

    <!-- Mock phone: live hashpower (effective vs calibrated capability ceiling) -->
    <view v-if="phoneRunning && live" style="padding: 0 20px 12px">
      <view class="flex items-center justify-between" style="margin-bottom: 8px">
        <text class="nx-device-section-label">{{ t.earn.hashLabel }}</text>
        <view class="flex items-center gap-1" :style="capChipStyle">
          <text style="color: var(--v5-ink-3)">{{ t.earn.hashCapability }}</text>
          <text class="tabular-nums" style="font-family: var(--font-v5); color: var(--v5-ink-2); font-weight: 600">{{ visibility.mask(baselineTops?.toFixed(1) ?? '—') }} {{ t.onboarding.phoneComputeUnit }}</text>
          <text style="color: var(--v5-ink-4)">·</text>
          <text style="color: var(--v5-brand)">{{ visibility.mask(capTier == null ? '—' : fmt(t.earn.hashTier, { n: capTier })) }}</text>
        </view>
      </view>
      <view class="flex items-end justify-between">
        <view class="flex items-baseline" style="gap: 4px">
          <text class="tabular-nums" style="font-family: var(--font-metric); font-size: 34px; line-height: 1; font-weight: 500; color: var(--v5-brand); letter-spacing: -0.014em">{{ visibility.mask(live.effectiveTops.toFixed(1)) }}</text>
          <text style="font-size: 12px; font-weight: 500; color: var(--v5-ink-3)">{{ t.onboarding.phoneComputeUnit }}</text>
        </view>
        <svg v-if="!visibility.hidden" width="110" height="28" viewBox="0 0 110 28" preserveAspectRatio="none" fill="none">
          <polyline :points="sparkPoints" fill="none" stroke="var(--v5-brand)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </view>
      <view class="flex items-center justify-between" style="margin-top: 6px">
        <view class="flex items-center gap-1.5">
          <view style="width: 6px; height: 6px; border-radius: 50%; background: var(--v5-brand); box-shadow: 0 0 6px var(--v5-brand)" />
          <text style="font-size: 12px; color: var(--v5-ink-2)">{{ factorLabel }}</text>
        </view>
        <text class="tabular-nums" style="font-family: var(--font-v5); font-size: 12px; color: var(--v5-ink-3)">{{ visibility.mask(fmt(t.earn.hashOutput, { n: live.effectivePct })) }}</text>
      </view>
      <!-- R7: no fresh device heartbeat → hosted baseline; the viewing shell is irrelevant. -->
      <view v-if="!deviceOnline" class="flex items-center" style="gap: 6px; margin-top: 8px; padding: 7px 10px; border-radius: 8px; background: color-mix(in srgb, var(--v5-tech-cyan) 10%, transparent)">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--v5-tech-cyan-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
        <text style="font-size: 12px; line-height: 1.35; color: var(--v5-ink-2); text-wrap: pretty">{{ t.earn.hashCarrierH5Network }} · {{ t.earn.hashCarrierUpgradeHook }}</text>
      </view>
    </view>

    <view v-else-if="phoneRunning" style="padding: 0 20px 12px">
      <text class="nx-device-section-label">{{ t.earn.hashLabel }}</text>
      <text class="block" style="color: var(--v5-ink-3)">{{ t.earn.hashCapability }} · — {{ t.onboarding.phoneComputeUnit }}</text>
      <text class="block" style="font-size: 12px; color: var(--v5-ink-3)">{{ t.earn.hashCapabilityUnknown }}</text>
    </view>

    <view v-if="detailPage" id="device-statistics" class="device-statistics" tabindex="-1" :aria-label="t.coreReview.statistics">
      <text class="block device-section-title">{{ t.coreReview.statistics }}</text>
      <view class="device-statistics__values">
        <view><text class="block device-statistics__label">{{ t.earn.todayEarnings }}</text><text class="block device-statistics__amount">{{ visibility.mask(phoneFactsReady ? formatUsd(device.todayEarnings) : '—') }}</text><text class="block device-statistics__label">{{ visibility.mask(phoneFactsReady ? `${formatAmount(device.todayEarningsNEX)} UVT` : '—') }}</text></view>
        <view><text class="block device-statistics__label">{{ t.coreReview.cumulativeEarnings }}</text><text class="block device-statistics__amount">{{ visibility.mask(phoneFactsReady ? formatUsd(device.cumulativeEarningsUsdt) : '—') }}</text></view>
      </view>
      <view v-if="remoteApiEnabled && phoneFactsReady" class="device-statistics__status"><text>{{ statisticsCopy.currentStatus }}</text><text class="device-statistics__label" :class="{ 'device-status-online': statusOnline }">{{ statusLabel }}</text></view>
      <text class="block device-statistics__scope">{{ statisticsCopy.scope }}</text>
    </view>
    <text v-if="detailPage" class="block device-section-title" style="padding:16px 20px 12px">{{ t.coreReview.jobs }}</text>
    <!-- Phone: reconnecting -->
    <view v-if="reconnecting && device.kind === 'phone'" style="padding: 0 20px 16px">
      <text class="block mb-2 nx-device-section-label">{{ t.earn.currentTask }}</text>
      <view class="rounded-xl p-3" :style="warnBoxStyle">
        <view class="flex items-start gap-2.5">
          <view class="rounded-lg grid place-items-center shrink-0" :style="warnIconStyle">
            <svg class="nx-spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
          </view>
          <view class="flex-1 min-w-0">
            <text class="block" style="font-size: 13px; font-weight: 600; color: var(--v5-ink); line-height: 1.2">{{ t.earn.reconnecting }}</text>
            <text class="block" style="font-size: 12px; color: var(--v5-ink-3); margin-top: 4px; line-height: 1.35">{{ reconnectHoldText }}</text>
          </view>
        </view>
        <text v-if="device.currentTask" class="block truncate" style="margin-top: 8px; padding-left: 42px; font-size: 12px; color: var(--v5-ink-4)">{{ visibility.mask(device.currentTask.type) }}</text>
      </view>
    </view>

    <!-- Phone: paused (no task) -->
    <view v-else-if="phoneFactsReady && !task && device.kind === 'phone' && device.pausedReason" style="padding: 0 20px 16px">
      <text class="block mb-2 nx-device-section-label">{{ t.earn.currentTask }}</text>
      <view class="rounded-xl p-3 flex items-start gap-2.5" :style="warnBoxStyle">
        <view class="rounded-lg grid place-items-center shrink-0" :style="warnIconStyle">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="pausedIconPath" /></svg>
        </view>
        <view class="flex-1 min-w-0">
          <text class="block" style="font-size: 13px; font-weight: 600; color: var(--v5-ink); line-height: 1.2">{{ pausedTitle }}</text>
          <text class="block" style="font-size: 12px; color: var(--v5-ink-3); margin-top: 4px; line-height: 1.35">{{ pausedHint }}</text>
        </view>
      </view>
    </view>

    <!-- Phone: waiting placeholder -->
    <view v-else-if="!remoteApiEnabled && phoneFactsReady && !task && device.kind === 'phone' && !device.pausedReason" style="padding: 0 20px 16px">
      <text class="block mb-2 nx-device-section-label">{{ t.earn.currentTask }}</text>
      <view class="flex items-center gap-2" style="font-size: var(--ui-type-list-subtitle); color: color-mix(in srgb, var(--v5-ink) 85%, transparent)">
        <svg v-if="taskHistoryReady" class="nx-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
        <text>{{ taskHistoryReady ? t.earn.phoneWaitingTask : t.earn.runtimeUnknown }}</text>
      </view>
      <text v-if="taskHistoryReady" class="block" style="font-size: 12px; color: var(--v5-ink-4); margin-top: 4px">{{ t.earn.phoneWaitingHint }}</text>
    </view>

    <view v-if="!stage && phoneFactsReady && !task && device.kind !== 'phone'" class="nx-device-current-task-empty" style="padding:0 20px 16px;font-size:12px;color:var(--v5-ink-3)"><text>{{ recovering ? computeCopy.statuses.RECOVERING : taskHistoryReady ? t.earn.noCurrentTask : t.earn.runtimeUnknown }}</text></view>

    <!-- Current task (non-reconnecting) -->
    <view v-if="!stage && task && !reconnecting" style="padding: 0 20px 16px">
      <text class="block mb-2 nx-device-section-label">{{ t.earn.currentTask }}</text>
      <text class="block" style="font-size: var(--ui-type-list-subtitle); font-weight: 500; color: color-mix(in srgb, var(--v5-ink) 95%, transparent); line-height: 1.2">{{ visibility.mask(task.type) }}</text>
      <text v-if="task.status === 'PAUSED'" class="block" style="margin-top: 10px; font-size: 12px; color: var(--v5-warning-ink)">{{ t.earn.phoneTaskPaused }}</text>
      <text v-if="task.status === 'PAUSED'" class="block" style="margin-top: 4px; font-size: 12px; color: var(--v5-ink-3)">{{ t.earn.phoneTaskPausedHint }}</text>
      <view class="mt-3 flex items-center gap-3">
        <view class="flex-1 nx-progress" role="progressbar" :aria-label="t.earn.currentTask" :aria-valuenow="visibility.hidden || progressPct == null ? undefined : progressPct" aria-valuemin="0" aria-valuemax="100">
          <view v-if="!visibility.hidden && progressPct != null" v-viz-inview class="nx-device-task-progress nx-progress__fill nx-viz-grow" :style="progressBarStyle" />
        </view>
        <text class="tabular-nums text-right" style="font-family: var(--font-v5); font-size: 12px; color: color-mix(in srgb, var(--v5-ink) 80%, transparent); width: 48px">{{ progressLabel }}</text>
      </view>
      <TaskV2Status :task="task" :paused="phoneTaskExpired" />
      <view v-if="task.status !== 'PAUSED' && task.protocolVersion !== 2 && task.protocolVersion !== 3" class="mt-1.5 flex items-center justify-between" style="font-size: 12px; color: var(--v5-ink-3)">
        <text v-if="awaitingExecutionResultConfirmation">{{ task?.executionMode === 'SIMULATED' ? computeCopy.confirming : t.earn.taskAwaitingExecutionResultConfirmation }}</text>
        <text v-else>~{{ elapsedRemaining }} {{ t.earn.remaining }}</text>
        <text style="color: var(--v5-success-ink)">{{ t.earn.reward }} {{ visibility.mask(formatTaskReward(task, true)) }}</text>
      </view>
    </view>

    <!-- Every device has its own canonical task stream. Keep the active task above;
         this list only mirrors settled task previews returned for this device. -->
    <view v-if="!stage && phoneFactsReady" class="nx-device-today-completed" data-device-today-completed="true" style="padding: 0 20px 16px">
      <view class="flex flex-wrap items-center justify-between" :style="{ marginBottom: taskHistoryReady && !deviceTodayCompleted.length ? '0' : '8px' }">
        <text class="nx-device-section-label">{{ t.earn.todayRecentCompleted }}<template v-if="taskHistoryReady"> ({{ visibility.mask(deviceTodayCompleted.length) }})</template></text>
        <view
          class="active:opacity-60"
          style="min-height: 44px; margin-left: auto; padding-left: 16px; display: flex; align-items: center"
          role="button"
          tabindex="0"
          @click.stop="goTaskHistory"

          @keydown.enter.stop.prevent="goTaskHistory" @keydown.space.stop.prevent="goTaskHistory"
        >
          <text style="font-size: 12px; font-weight: 500; color: var(--v5-brand); white-space: nowrap">{{ t.taskHistory.viewAllAccountReceipts }}</text>
        </view>
      </view>
      <text v-if="taskHistoryUnknown" class="block" style="min-height:44px;color:var(--v5-ink-3)">—</text>
      <text v-else-if="!taskHistoryReady" class="block" role="status" aria-live="polite" style="font-size: 12px; color: var(--v5-ink-3)">{{ t.taskHistory.loading }}</text>
      <view v-else-if="deviceTodayCompleted.length">
        <NxAmountRow v-if="todayRewardUnit" header compact :amount="todayRewardUnit" time="" />
        <NxAmountRow v-for="task in deviceTodayCompleted" :key="task.receiptNo ?? task.id" compact data-phone-today-task="true" :name="task.type" :amount="visibility.mask(formatTaskReward(task, true, !todayRewardUnit))" :unit="todayRewardUnit ?? undefined" :tone="visibility.hidden ? 'muted' : 'success'" :time="localClockTime(task.completedAt)" />
      </view>
    </view>

    <!-- Phone: background mode toggles -->
    <view v-if="device.kind === 'phone' && !remoteApiEnabled" style="padding: 0 20px 12px">
      <view class="flex items-center gap-1.5 mb-2">
        <text style="font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--v5-ink-3)">{{ t.earn.phoneSettingsTitle }}</text>
        <view class="nx-device-help grid place-items-center rounded-full active:opacity-60" style="width: 20px; height: 20px" role="button" tabindex="0" :aria-label="t.earn.phoneRequirementsHelpAria" :aria-expanded="showHelp" @click="showHelp = !showHelp"  @keydown.enter.stop.prevent="showHelp = !showHelp" @keydown.space.stop.prevent="showHelp = !showHelp">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
        </view>
      </view>
      <view v-if="showHelp" class="mb-2.5 rounded-lg px-3 py-2" style="background: var(--v5-surface-2)"><text style="font-size: 12px; color: var(--v5-ink-2); line-height: 1.35">{{ t.earn.phoneRequirementsHint }}</text></view>
      <view class="flex items-center gap-1.5 mb-2.5">
        <view class="nx-device-charger-toggle flex items-center gap-1 active:opacity-80" :style="togglePillStyle(isCharging)" role="switch" tabindex="0" :aria-checked="isCharging" :aria-label="isCharging ? t.earn.phoneCharging : t.earn.phoneOnBattery" @click="toggleCharger"  @keydown.enter.stop.prevent="toggleCharger" @keydown.space.stop.prevent="toggleCharger">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" :stroke="isCharging ? 'var(--v5-brand)' : 'var(--v5-ink-3)'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path v-if="isCharging" d="m11 7-3 5h4l-3 5" /><rect x="1" y="6" width="16" height="12" rx="2" /><path d="M22 11v2" /></svg>
          <text class="font-mono-tabular tabular-nums" :style="{ color: isCharging ? 'var(--v5-brand)' : 'var(--v5-ink-3)' }">{{ device.batteryLevel ?? 0 }}%</text>
        </view>
        <view class="nx-device-network-toggle flex items-center gap-1 active:opacity-80" :style="togglePillStyle(isOnline)" role="switch" tabindex="0" :aria-checked="isOnline" :aria-label="isOnline ? t.earn.phoneNetOnline : t.earn.phoneNetOffline" @click="toggleNetwork"  @keydown.enter.stop.prevent="toggleNetwork" @keydown.space.stop.prevent="toggleNetwork">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" :stroke="isOnline ? 'var(--v5-brand)' : 'var(--v5-ink-3)'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path v-if="isOnline" d="M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 20 0M12 20h.01" /><path v-else d="M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M1.42 1.42l21.16 21.16" /></svg>
          <text :style="{ color: isOnline ? 'var(--v5-brand)' : 'var(--v5-ink-3)' }">{{ isOnline ? t.earn.phoneNetOnline : t.earn.phoneNetOffline }}</text>
        </view>
      </view>
    </view>

    <!-- Earnings — today only (est-this-hour removed per accordion redesign) -->
    <view v-if="!stage && phoneFactsReady && !detailPage" style="padding: 16px 20px 20px; border-top: 1px solid color-mix(in srgb, var(--v5-border) 70%, transparent)">
      <text class="block nx-device-section-label">{{ t.earn.todayEarnings }}</text>
      <view class="flex items-baseline gap-2.5" style="margin-top: 4px">
        <!-- 《09》§3 正收益=success:本组是「今日已实现收益」(USDT 主数 + NEX 增量),
             与卡内 −$锁定日产 / 未解锁潜在收益(仍 warning=Pending)语义不同,不可混用。 -->
        <text class="tabular-nums" style="font-family: var(--font-amount); font-size: 34px; line-height: 1; font-weight: 500; color: var(--v5-success-ink); letter-spacing: -0.014em">{{ visibility.mask(formatUsd(device.todayEarnings)) }}</text>
        <view class="font-mono-tabular flex items-center gap-1 tabular-nums" style="font-size: 12px; color: var(--v5-success-ink); font-weight: 500">
          <text style="font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: color-mix(in srgb, var(--v5-success) 75%, transparent)">+</text>
          <text>{{ visibility.mask(formatAmount(device.todayEarningsNEX)) }} UVT</text>
        </view>
      </view>
    </view>
    <template v-if="stage">
      <view class="earn-stage__stats">
        <view class="earn-stage__stat"><text class="earn-stage__label">{{ t.earn.todayEarnings }}</text><text class="earn-stage__value" :class="{ 'earn-stage__value--ok': !visibility.hidden }">{{ visibility.mask(phoneFactsReady ? formatUsd(device.todayEarnings, 'overview', true) : '—') }}</text></view>
        <view class="earn-stage__stat"><text class="earn-stage__label">{{ t.earn.todayUvt }}</text><text class="earn-stage__value" :class="{ 'earn-stage__value--nex': !visibility.hidden }">{{ visibility.mask(phoneFactsReady ? (isGiftTrial ? giftStageTodayUvt : `+${formatAmount(device.todayEarningsNEX)}`) : '—') }}</text></view>
        <view class="earn-stage__stat" :role="capacityTappable ? 'button' : undefined" :tabindex="capacityTappable ? 0 : undefined" :aria-label="capacityTappable ? `${t.earn.jobCapacity} ${visibility.mask(stageCapacityText)} · ${t.earn.capExplainS1Title}` : undefined" @click.stop="capacityTappable && openExplainer()" @keydown.enter.stop.prevent="capacityTappable && openExplainer()" @keydown.space.stop.prevent="capacityTappable && openExplainer()"><text class="earn-stage__label">{{ t.earn.jobCapacity }}</text><text class="earn-stage__value" :class="{ 'earn-stage__value--text': inSubsidy && phoneFactsReady }">{{ visibility.mask(stageCapacityText) }}</text></view>
      </view>
      <view v-if="phoneFactsReady" class="earn-stage__recent" data-device-today-completed="true">
        <view class="earn-stage__recent-head"><text class="earn-stage__recent-title">{{ t.earn.todayRecentCompleted }}<template v-if="isGiftTrial && taskHistoryReady">&nbsp;({{ visibility.mask(deviceTodayCompleted.length) }})</template></text><view class="earn-stage__link earn-stage__link--fixed" role="link" tabindex="0" @click.stop="goTaskHistory" @keydown.enter.stop.prevent="goTaskHistory" @keydown.space.stop.prevent="goTaskHistory"><text>{{ t.taskHistory.viewAllAccountReceipts }}</text><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view></view>
        <text v-if="taskHistoryUnknown" class="block" style="min-height:44px;color:var(--v5-ink-3)">—</text>
        <text v-else-if="!taskHistoryReady" class="earn-stage__recent-note" role="status" aria-live="polite">{{ t.taskHistory.loading }}</text>
        <view v-else-if="deviceTodayCompleted.length" class="earn-stage__rows">
          <NxAmountRow v-if="todayRewardUnit" header compact :name="isGiftTrial ? t.home.jobLabel : undefined" :amount="todayRewardUnit" />
          <NxAmountRow v-for="done in deviceTodayCompleted" :key="done.receiptNo ?? done.id" compact data-phone-today-task="true" :name="done.type" :amount="visibility.mask(formatTaskReward(done, true, !todayRewardUnit))" :unit="todayRewardUnit ?? undefined" :tone="visibility.hidden ? 'muted' : 'success'" />
        </view>
        <text v-else class="earn-stage__recent-note">{{ t.home.ledgerEmpty }}</text>
      </view>
      <view class="earn-stage__foot"><view class="earn-stage__link" role="link" tabindex="0" @click.stop="goDeviceDetail" @keydown.enter.stop.prevent="goDeviceDetail"><text>{{ t.earn.deviceDetailTitle }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view></view>
    </template>
    </view>
  </view>
</template>

<script setup lang="ts">
import DeviceUnclassifiedCard from "@/components/device-unclassified-card.vue";
import NxAmountRow from "@/components/ui/nx-amount-row.vue";
import { useDataVisibility } from "@/store/data-visibility";
import { formatAmount } from "@/lib/amount-display";
import { formatTaskReward, taskRewardUnit } from "@/lib/task-reward-display";
import { formatUsd } from "@/lib/usd-display";
import { useDeviceStatisticsCapabilityCopy } from "@/i18n/device-statistics-capability";
import { canControlDevice } from "@/lib/device-control-platform";
import NxButton from "@/components/ui/nx-button.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxDeviceStopDialog from "@/components/ui/nx-device-stop-dialog.vue";
import NxHintRow from "@/components/ui/nx-hint-row.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxSourceTag from "@/components/ui/nx-source-tag.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import DeviceDeactivateSheet from "@/components/me/device-deactivate-sheet.vue";
import { computed, nextTick, ref, watch, onUnmounted, type CSSProperties } from "vue";
import { isGiftTrialDevice } from "@/lib/device-slot-policy";
import {
  formatGiftTrialDateTime,
  formatGiftTrialRemaining,
  formatGiftTrialTodayUvt,
  resolveGiftTrialImage,
} from "./gift-trial-display";
import { onHide, useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { advanceMonotonicHighWater, deadlineRemainingDays, deadlineRemainingMs, projectServerNow, readMonotonicNowMs } from "@/lib/server-deadline-clock";
import { useApp } from "@/store/app";
import { useSession } from "@/store/session";
import { hasNativePhoneRuntime } from "@/lib/native-phone-runtime";
import { resolvePhoneActivationGuidance } from "@/lib/phone-activation-guidance";
import { useConfig } from "@/store/config";
import type { Device, DeviceKind } from "@/store/types";
import { awaitsExecutionResultConfirmation } from "@/lib/task-result-confirmation";
import { deviceTaskRecovering, deviceTaskRunning, taskProgressPercent } from "@/lib/task-progress";
import { useLoopsInView } from "@/composables/use-loops-in-view";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import TaskV2Status from "@/components/earn/task-v2-status.vue";
import PhoneComputeStatus from "@/components/earn/phone-compute-status.vue";
import { deviceName, deviceGpuLabel, deviceLocation } from "@/lib/device-copy";
import { getLifecycleSummary, hasServerLifecycleProjection, isDegradable, SUBSIDY_DAYS, CAPACITY_FLOOR } from "@/store/device-lifecycle";
import { useCapacityExplainer } from "@/composables/use-capacity-explainer";
import { useDeviceDeactivation } from "@/composables/use-device-deactivation";
import { useTradeinStrip } from "@/composables/use-tradein-strip";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { navTo } from "@/lib/route";
import { interruptInfo, INTERRUPT_MAX_RETRIES } from "@/store/interrupt";
import { canShowLivePhoneHashpower, computeLiveHashpower, isDeviceOnline, deviceOnlineState } from "@/lib/hashpower";
import { fallbackCapability } from "@/lib/device-capability";
import { useT } from "@/i18n/use-t";
import { useTrialPurchaseCopy } from "@/i18n/trial-purchase";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { dateLocale, fmt } from "@/i18n/format";
import { remoteApiEnabled } from "@/api/runtime";
import { localClockTime, todayCompletedTasks } from "@/lib/today-completed-tasks";

const visibility = useDataVisibility();
const props = defineProps<{ device: Device; expanded?: boolean; divider?: boolean; showManage?: boolean; detailPage?: boolean; stage?: boolean }>();
const emit = defineEmits<{ toggle: []; statistics: [] }>();
const app = useApp();
const session = useSession();
const nativePhoneAvailable = hasNativePhoneRuntime();
const t = useT();
// Lite hides phones in device-level views; a computed flag keeps the App's phone branches type-checkable.
const liteDeviceVisible = computed(() => props.device.kind !== "phone");
const statisticsCopy = useDeviceStatisticsCapabilityCopy();
const phoneActivationGuidance = computed(() => resolvePhoneActivationGuidance(nativePhoneAvailable, t.value.myDevices));

// Device identity is resolved from `kind` too — the stored name/gpu/location
// are English and persist per account. See lib/device-copy.ts.
const displayName = computed(() => deviceName(t.value, props.device));
const phoneLocalReady = computed(() => !remoteApiEnabled || props.device.kind !== "phone"
  || (nativePhoneAvailable && session.isCurrentDeviceCalibrated(app.accountKey) && !app.remotePhoneBindingInvalid));
// Account device facts remain readable when this installation is not its execution agent.
const phoneFactsReady = computed(() => phoneLocalReady.value || (props.device.capacitySource === "server"
  && props.device.activatedAt != null && !props.device.activationUnconfirmed));
const displayGpu = computed(() => phoneFactsReady.value
  ? deviceGpuLabel(t.value, props.device) : "-");
const displayLocation = computed(() => deviceLocation(t.value, props.device));
function goPhoneBinding() { if (nativePhoneAvailable && canControlDevice(props.device)) navTo("/pages/onboarding/connect?mode=recalibrate"); }

const isGiftTrial = computed(() => isGiftTrialDevice(props.device));
const giftStopState = computed(() => (isGiftTrial.value ? app.giftTrialStopState(props.device.id) : "idle"));
const giftStopPending = computed(() => isGiftTrial.value && (props.device.giftTrialStopPending === true || giftStopState.value === "pending"));
const giftStopSubmitting = computed(() => isGiftTrial.value && giftStopState.value === "submitting");
const giftStageTodayUvt = computed(() => formatGiftTrialTodayUvt(props.device.todayEarningsNEX));
const giftEndsText = computed(() => {
  if (!isGiftTrial.value || props.device.trialEndsAt == null) return "";
  return fmt(t.value.giftTrial.endsAt, { time: formatGiftTrialDateTime(props.device.trialEndsAt, dateLocale(), now.value) });
});
const giftRemainingText = computed(() => {
  if (!isGiftTrial.value) return "";
  const remaining = app.giftTrialRemaining(props.device, monotonicNow.value);
  return remaining ? formatGiftTrialRemaining(remaining, t.value.giftTrial) : "";
});

// 1s re-render so progress + countdown tick.
const now = ref(Date.now());
const monotonicNow = ref(readMonotonicNowMs());
useVisibleInterval(() => {
  now.value = Date.now();
  monotonicNow.value = advanceMonotonicHighWater(monotonicNow.value, readMonotonicNowMs());
}, 1000);
onHide(() => { onPressEnd(); closeMenu(); });
onUnmounted(() => {
  onPressEnd();
});

const KIND_ICON_PATHS: Partial<Record<DeviceKind, string>> = {
  phone: "M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM12 18h.01",
  "pc-gpu": "M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l1 3H9l1-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 21h8",
  "stellarbox-s1": "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
  "stellarbox-pro": "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
  "stellarbox-pro-v2": "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z",
  "stellarrack-p1": "M5 4h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z",
  "stellarrack-p2": "M5 4h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h14a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z",
  "cloud-share": "M17.5 19a4.5 4.5 0 1 0 0-9h-1.8A7 7 0 1 0 4 15.3",
};
const kindIconPath = computed(() => KIND_ICON_PATHS[props.device.kind] ?? KIND_ICON_PATHS.phone);

const task = computed(() => phoneFactsReady.value ? props.device.currentTask : null);
const computeCopy = useComputeV2Copy();
const recovering = computed(() => deviceTaskRecovering(props.device));
// Task progress advances from the server snapshot plus a monotonic receive clock.
// Browser wall-clock changes therefore cannot fast-forward or rewind task earnings.
const liveTaskNow = computed(() => {
  const serverNow = props.device.taskServerNow;
  const receivedAt = props.device.taskServerNowReceivedAt;
  if (serverNow == null || receivedAt == null) return now.value;
  return projectServerNow(serverNow, receivedAt, monotonicNow.value);
});
const deviceTodayCompleted = computed(() => todayCompletedTasks(
  props.device.recentTasks,
  liveTaskNow.value,
));
// One shared unit goes to the list's header row once; a list that mixes units keeps it on every row.
const todayRewardUnit = computed(() => {
  const units = new Set(deviceTodayCompleted.value.map(taskRewardUnit));
  return units.size === 1 ? [...units][0] : null;
});
const assignmentSnapshotReady = computed(() => app.remoteAssignmentStatus === "ready"
  || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot));
const taskHistoryUnknown = computed(() => remoteApiEnabled && (app.remoteAssignmentStatus === "error"
  || (assignmentSnapshotReady.value && isGiftTrial.value && props.device.assignmentKnown !== true)));
const taskHistoryReady = computed(() => !remoteApiEnabled || (assignmentSnapshotReady.value && !taskHistoryUnknown.value));
const taskLockRemainingMinutes = computed(() => {
  const lockUntil = props.device.taskLockUntil ?? 0;
  return lockUntil > liveTaskNow.value ? Math.max(1, Math.ceil((lockUntil - liveTaskNow.value) / 60000)) : 0;
});
const reconnecting = computed(() => phoneFactsReady.value && props.device.kind === "phone" && props.device.interruptedAt != null);
const phoneTaskExpired = computed(() => props.device.kind === "phone" && props.device.phoneValidUntil != null
  && liveTaskNow.value >= props.device.phoneValidUntil);
const giftPausedTaskNow = ref<number | null>(null);
watch(giftStopPending, (pending) => {
  giftPausedTaskNow.value = pending ? liveTaskNow.value : null;
}, { immediate: true });
const effectiveTaskNow = computed(() => (giftStopPending.value && giftPausedTaskNow.value != null ? giftPausedTaskNow.value : liveTaskNow.value));
const progressPct = computed(() => taskProgressPercent(task.value, effectiveTaskNow.value, props.device.interruptedAt,
  props.device.kind === "phone" ? props.device.phoneValidUntil : null));
const progressLabel = computed(() => visibility.mask(progressPct.value == null ? "-" : `${progressPct.value}%`));
const awaitingExecutionResultConfirmation = computed(() => {
  const tk = task.value;
  return tk !== null && awaitsExecutionResultConfirmation(tk, effectiveTaskNow.value);
});

const onlineState = computed(() => deviceOnlineState(props.device, now.value,
  !remoteApiEnabled || app.remoteFleetStatus !== "error"));
const statusLabel = computed(() => recovering.value ? computeCopy.value.statuses.RECOVERING : onlineState.value === "unknown" ? t.value.earn.runtimeUnknown
  : onlineState.value === "online" ? t.value.earn.online : "");
const statusOnline = computed(() => !recovering.value && !giftStopPending.value && onlineState.value === "online");
const statusColor = computed(() => statusOnline.value ? "var(--v5-brand)" : "var(--v5-ink-3)");
// Earn stage (P-62): which job row the stage shows. Phones without a task keep their own blocks below.
const stageOffline = computed(() => !recovering.value && onlineState.value === "offline");
const stageJob = computed<"task" | "idle" | "status" | "none">(() => {
  if (stageOffline.value) return "none";
  if (giftStopPending.value) {
    if (task.value && !reconnecting.value) return "task";
    if (phoneFactsReady.value && !task.value) return "idle";
    return "none";
  }
  if (recovering.value || onlineState.value === "unknown") return "status";
  if (task.value && !reconnecting.value) return "task";
  if (phoneFactsReady.value && !task.value && props.device.kind !== "phone") return "idle";
  return "none";
});
// Loops and the equalizer only move while the job really runs (not paused, queued, interrupted, recovering or awaiting its result).
const jobRunning = computed(() => stageJob.value === "task" && !giftStopPending.value && deviceTaskRunning(props.device)
  && !phoneTaskExpired.value && !awaitingExecutionResultConfirmation.value);
const loops = useLoopsInView(".nx-device-card");
const loopRef = loops.elRef;
// Hidden statistics keep only the track; no ratio is revealed.
const gaugeProgress = computed(() => stageJob.value === "task" && (statusOnline.value || giftStopPending.value) && !visibility.hidden ? progressPct.value : null);
const gaugeIdle = computed(() => (statusOnline.value || giftStopPending.value) && phoneFactsReady.value && !task.value && taskHistoryReady.value && !props.device.pausedReason);

const elapsedRemaining = computed(() => {
  const tk = task.value;
  if (!tk || tk.startedAt === null) return fmt(t.value.coreReview.minutesSeconds, { minutes: 0, seconds: 0 });
  const elapsed = Math.floor((liveTaskNow.value - tk.startedAt) / 1000 - (tk.pausedSeconds ?? 0));
  const remaining = Math.max(0, tk.totalSec - elapsed);
  const min = Math.floor(remaining / 60);
  const sec = remaining % 60;
  return fmt(t.value.coreReview.minutesSeconds, { minutes: min, seconds: sec });
});

// Reconnecting hold copy
const reconnectHoldText = computed(() => {
  const at = props.device.interruptedAt;
  if (at == null) return "";
  const info = interruptInfo(at, now.value);
  return fmt(t.value.earn.reconnectHold, { n: info.retries, max: INTERRUPT_MAX_RETRIES, s: info.remainingSec });
});

// Paused block
const pausedIconPath = computed(() =>
  props.device.pausedReason === "no-network"
    ? "M2 8.82a15 15 0 0 1 4.17-2.65M10.66 5c4.01-.36 8.14.9 11.34 3.76M16.85 11.25a10 10 0 0 1 2.22 1.68M5 13a10 10 0 0 1 5.24-2.76M8.5 16.5a5 5 0 0 1 7 0M12 20h.01M1.42 1.42l21.16 21.16"
    : "M22 11v2M19 6V4a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2M12 18h.01M9 22h6",
);
const pausedTitle = computed(() =>
  props.device.pausedReason === "no-network" ? t.value.earn.phonePausedNoNetwork : t.value.earn.phonePausedNoCharger,
);
const pausedHint = computed(() =>
  props.device.pausedReason === "no-network" ? t.value.earn.phonePausedNoNetworkHint : t.value.earn.phonePausedNoChargerHint,
);

// Background-mode toggles
const showHelp = ref(false);
const isCharging = computed(() => props.device.isCharging !== false);
const isOnline = computed(() => props.device.isWifiConnected !== false);
function toggleCharger() {
  app.setPhoneRuntime(props.device.id, { isCharging: !isCharging.value });
}
function toggleNetwork() {
  app.setPhoneRuntime(props.device.id, { isWifiConnected: !isOnline.value });
}
function goTaskHistory() {
  navTo("/pages/me/receipts");
}

// ── Mock phone live hashpower (effective = capability × local demo factors) ──
// Server phones show their calibrated capacity above without a fabricated live value.
const phoneRunning = computed(
  () => phoneLocalReady.value && canShowLivePhoneHashpower(props.device),
);
// Local demo phones carry a seeded capability. Remote phones only use a
// server-calibrated value; an older fleet response may not provide one.
const FALLBACK_CAP = fallbackCapability();
const baselineTops = computed(() => props.device.capabilityTops ?? (remoteApiEnabled ? null : FALLBACK_CAP.tops));
const cfg = useConfig();
const capTier = computed(() => props.device.capabilityTier ?? (remoteApiEnabled ? null : FALLBACK_CAP.tier));
const deviceOnline = computed(() => phoneLocalReady.value && isDeviceOnline(props.device, now.value));
const live = computed(() => {
  const baseline = baselineTops.value;
  return baseline == null ? null : computeLiveHashpower({
    baselineTops: baseline,
    online: deviceOnline.value,
    isCharging: isCharging.value,
    isOnline: isOnline.value,
    thermalState: props.device.thermalState,
    continuityMs: props.device.miningSince ? Math.max(0, now.value - props.device.miningSince) : 0,
    nowSeed: now.value,
    onlineBonus: cfg.config.onlineBonus,
  });
});
const factorLabel = computed(() => {
  if (!live.value) return "";
  if (!deviceOnline.value) return t.value.earn.hashCarrierH5Mode;
  switch (live.value.dominant) {
    case "continuity":
      return t.value.earn.hashFactorContinuity;
    case "thermal":
      return t.value.earn.hashFactorThermal;
    case "battery":
      return t.value.earn.hashFactorBattery;
    case "offline":
      return t.value.earn.hashFactorOffline;
    default:
      return t.value.earn.hashFactorPeak;
  }
});

// Rolling sparkline buffer — one sample per 1s `now` tick (≈28s window).
const SPARK_LEN = 28;
const sparkBuf = ref<number[]>([]);
watch(
  now,
  () => {
    if (!phoneRunning.value || !live.value) return;
    const next = [...sparkBuf.value, live.value.effectiveTops];
    sparkBuf.value = next.length > SPARK_LEN ? next.slice(-SPARK_LEN) : next;
  },
  { immediate: true },
);
const sparkPoints = computed(() => {
  const buf = sparkBuf.value;
  if (buf.length < 2 || baselineTops.value == null) return "";
  const W = 110;
  const H = 28;
  const base = baselineTops.value;
  const n = buf.length;
  return buf
    .map((v, i) => {
      const x = (i / (n - 1)) * W;
      const ratio = Math.max(0, Math.min(1, v / base));
      const y = H - (0.12 + ratio * 0.82) * H;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
});

// Lifecycle chip
const degradable = computed(() => isDegradable(props.device.kind));
const lifecycle = computed(() => {
  if (!degradable.value) return null;
  if (props.device.capacitySource === "server" && !hasServerLifecycleProjection(props.device)) return null;
  const s = getLifecycleSummary(props.device, now.value);
  return s.isDegradable ? s : null;
});
const monthsLabel = computed(() => {
  const s = lifecycle.value;
  if (!s) return "";
  return s.monthsOwned < 1 ? fmt(t.value.earn.lifecycleAgeDays,{n:Math.floor(s.monthsOwned * 30)}) : fmt(t.value.earn.lifecycleAgeMonths,{n:s.monthsOwned.toFixed(1)});
});

// ── FEAT-DEV01: 任务产能口径(补贴 badge / 产能行 / W-CAP1 入口)──
const explainer = useCapacityExplainer();
function openExplainer() {
  explainer.open();
}
const DAY_MS = 86400000;
// Remote anchors elapsed time to the signed server snapshot and a monotonic
// receive instant. The high-water clock cannot move backward, so changing the
// browser wall clock cannot reopen an already expired subsidy window.
const liveServerNow = computed(() => {
  const serverNow = props.device.serverNow;
  const receivedAt = props.device.capacitySnapshotReceivedAt;
  if (serverNow == null || receivedAt == null) return now.value;
  return projectServerNow(serverNow, receivedAt, monotonicNow.value);
});
const subsidyRemainMs = computed(() =>
  !lifecycle.value
    ? 0
    : props.device.capacitySource === "server"
      ? props.device.capacitySubsidized === true
        && (props.device.capacitySubsidyRemainingDays ?? 0) > 0
        && props.device.capacitySubsidyEndsAt != null
        ? deadlineRemainingMs(props.device.capacitySubsidyEndsAt, liveServerNow.value)
        : 0
      : Math.min(SUBSIDY_DAYS * DAY_MS, Math.max(0, props.device.purchasedAt + SUBSIDY_DAYS * DAY_MS - now.value)),
);
const inSubsidy = computed(() => degradable.value && subsidyRemainMs.value > 0);
const subsidyText = computed(() => {
  if (props.device.capacitySource === "server" && lifecycle.value) {
    const remainingDays = deadlineRemainingDays(subsidyRemainMs.value);
    return remainingDays <= 1
      ? t.value.earn.subsidyBadgeLastDay
      : fmt(t.value.earn.subsidyBadge, { n: remainingDays });
  }
  if (subsidyRemainMs.value <= DAY_MS) return t.value.earn.subsidyBadgeLastDay;
  return fmt(t.value.earn.subsidyBadge, { n: Math.ceil(subsidyRemainMs.value / DAY_MS) });
});
const subsidyChipStyle: CSSProperties = {
  padding: "3px 9px",
  borderRadius: "999px",
  fontSize: "12px",
  fontWeight: 600,
  fontFamily: "var(--font-v5)",
  background: "var(--v5-brand-soft)",
  color: "var(--v5-brand-deep)",
};
const capacityPct = computed(() => (lifecycle.value ? Math.round(lifecycle.value.efficiency * 100) : 100));
// The stage's capacity cell keeps the subsidy rule: a new device shows its subsidy period instead of a percentage.
const stageCapacityText = computed(() => !phoneFactsReady.value ? "—" : inSubsidy.value ? subsidyText.value
  : !degradable.value || lifecycle.value ? `${capacityPct.value}%` : "—");
const capacityTappable = computed(() => phoneFactsReady.value && degradable.value);
const capacityFloored = computed(() => !!lifecycle.value && lifecycle.value.efficiency <= CAPACITY_FLOOR + 1e-9);
const capacityRowText = computed(() =>
  capacityFloored.value
    ? fmt(t.value.earn.capacityRowFloored, { pct: visibility.mask(capacityPct.value) })
    : `${t.value.earn.jobCapacity} ${visibility.mask(capacityPct.value)}%`,
);
const capacityRowStyle = computed<CSSProperties>(() => ({
  fontSize: "12px",
  color: capacityFloored.value ? "var(--v5-brand-2)" : "var(--v5-ink-3)",
  fontWeight: capacityFloored.value ? 600 : 400,
}));
function goUnlockHw() {
  navTo("/pages/store/store");
}
// 触底态主 CTA:brand-2 实底提权(规格 异常1「升级 CTA 权重提升(主按钮态)」)。
const flooredCtaStyle: CSSProperties = {
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-brand-2)",
};
const flooredCtaLabelStyle: CSSProperties = {
  fontSize: "13px",
  fontWeight: 600,
  color: "var(--v5-on-brand-2)",
};

// Long-press quick menu
const menuOpen = ref(false);
const deactivation = useDeviceDeactivation();
const tradein = useTradeinStrip(() => menuOpen.value && !isGiftTrial.value && canControlDevice(props.device));
const tradeinRow = computed(() => tradein.tradeinStrip(props.device));
const trialPurchaseCopy = useTrialPurchaseCopy();
const giftCanStop = computed(() => isGiftTrial.value && !giftStopPending.value && !giftStopSubmitting.value
  && app.canStopGiftTrial(props.device));
const giftHasStopEntry = computed(() => giftStopPending.value || giftStopSubmitting.value || giftCanStop.value);
const giftStopRowDisabled = computed(() => isGiftTrial.value && (giftStopPending.value || giftStopSubmitting.value || !giftCanStop.value));
const giftStopRowDesc = computed(() => (giftStopPending.value || giftStopSubmitting.value
  ? t.value.giftTrial.stopConfirmingLast
  : t.value.giftTrial.stopNote));
const giftHasStatsEntry = computed(() => phoneFactsReady.value && !props.detailPage);
const giftOnlyStopItem = computed(() => isGiftTrial.value && giftHasStopEntry.value && !giftHasStatsEntry.value);
const giftMoreDisabled = computed(() => giftOnlyStopItem.value && giftStopRowDisabled.value);
const giftStopDialogName = computed(() => {
  const target = deactivation.giftTrialTarget.value;
  if (!target) return displayName.value;
  return "deviceId" in target ? (target.productName || displayName.value) : deviceName(t.value, target);
});
const giftStopDialogInstanceNo = computed(() => deactivation.giftTrialTarget.value?.instanceNo ?? props.device.instanceNo ?? "");
const giftStopDialogImage = computed(() => {
  const target = deactivation.giftTrialTarget.value;
  if (!target) return resolveGiftTrialImage(props.device);
  return "deviceId" in target
    ? resolveGiftTrialImage(null, target.productNo)
    : resolveGiftTrialImage(target, target.productNo);
});
const giftStopConsequences = computed(() => [t.value.giftTrial.stopJobUnpaid, t.value.giftTrial.stopNoRestart]);
// Display only: the quote read's own status picks the words (limited / failing vs refused); a device with no trade-in
// target ('unavailable') has no reason, so its row stays hidden.
const tradeinMenuReason = computed(() => {
  const row = tradeinRow.value;
  if (row.tradeinCtaLabel) return "";
  const status = row.tradeinQuoteRead?.access.status;
  if (status === "limited" || status === "transient") return trialPurchaseCopy.value.coQuoteFailed;
  if (status === "denied") return row.tradeinDisabledText
    || geoPolicyUserMessage(row.tradeinQuoteRead?.access.status === "denied" ? row.tradeinQuoteRead.access.cause : undefined, t.value.geoPolicy) || t.value.rewards.readDenied;
  return row.tradeinDisabledText ?? "";
});
const hasQuickMenuActions = computed(() => {
  if (isGiftTrial.value) return giftHasStopEntry.value || giftHasStatsEntry.value;
  return (canControlDevice(props.device) && props.device.activatedAt !== null)
    || (phoneFactsReady.value && !props.detailPage)
    || (canControlDevice(props.device) && Boolean(tradeinRow.value.tradeinCtaLabel || tradeinMenuReason.value));
});
// One layer stack for the quick menu (03 §3.5, 02 §2.7): focus in and back, Tab kept inside, Esc, browser back and the
// Android back key close it, and the page does not scroll under it.
useDialogA11y(menuOpen, () => cardRoot()?.querySelector<HTMLElement>(".nx-device-quick-menu"), closeMenu, true);
const pressFiredMenu = ref(false);
let longPress: ReturnType<typeof setTimeout> | null = null;
function cardRoot(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined;
  return Array.from(document.querySelectorAll<HTMLElement>(".nx-device-card"))
    .find((element) => element.dataset.deviceId === props.device.id);
}
function openMenu() {
  if (!hasQuickMenuActions.value || giftMoreDisabled.value) return;
  menuOpen.value = true;
}
function closeMenu() {
  menuOpen.value = false;
}
watch(giftMoreDisabled, (disabled) => {
  if (disabled) closeMenu();
});
function onPressStart() {
  if (longPress) clearTimeout(longPress);
  pressFiredMenu.value = false;
  longPress = setTimeout(() => {
    longPress = null;
    openMenu();
    pressFiredMenu.value = true;
  }, 480);
}
function onPressEnd() {
  if (longPress) {
    clearTimeout(longPress);
    longPress = null;
  }
}
// Tap the row header → toggle detail (accordion). Skip if a long-press just
// fired the quick menu (touchend → click would otherwise also toggle).
function onRowTap() {
  if (pressFiredMenu.value) {
    pressFiredMenu.value = false;
    return;
  }
  emit("toggle");
}
function goStatsMenu() {
  closeMenu();
  if (props.detailPage) emit('statistics');
  else navTo(`/pages/earn/device-detail?id=${encodeURIComponent(props.device.id)}&section=statistics`);
}
async function goGiftStopMenu() {
  if (giftStopRowDisabled.value) return;
  // The menu closes first and hands focus back to ⋯, so the stop dialog that opens next returns focus there (03 §3.5).
  closeMenu();
  await nextTick();
  await nextTick();
  if (giftStopRowDisabled.value) return;
  void deactivation.handleDeactivate(props.device);
}
function goDeactivateMenu() {
  if (!canControlDevice(props.device) || props.device.pendingDeactivate || props.device.activatedAt === null) return;
  closeMenu();
  void deactivation.handleDeactivate(props.device);
}
function goTradeinMenu() {
  if (!canControlDevice(props.device) || !tradeinRow.value.tradeinCtaLabel) return;
  tradein.handleTradein(props.device, closeMenu);
}
function goDevices() {
  navTo("/pages/me/devices");
}
function goDeviceDetail() {
  navTo(`/pages/earn/device-detail?id=${encodeURIComponent(props.device.id)}`);
}

// ── styles ──
const rowStyle = computed<CSSProperties>(() => ({
  position: "relative",
  borderTop: props.divider ? "1px solid color-mix(in srgb, var(--v5-border) 60%, transparent)" : "none",
}));
const chevronBtnStyle: CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "999px",
  background: "var(--v5-surface-2)",
};
const capChipStyle: CSSProperties = {
  padding: "3px 8px",
  borderRadius: "9999px",
  fontSize: "12px",
  background: "var(--v5-surface-2)",
};
const warnBoxStyle: CSSProperties = {
  background: "color-mix(in oklab, var(--v5-warning) 8%, transparent)",
  border: "1px solid color-mix(in oklab, var(--v5-warning) 24%, transparent)",
};
const warnIconStyle: CSSProperties = {
  width: "32px",
  height: "32px",
  background: "color-mix(in oklab, var(--v5-warning) 18%, transparent)",
  color: "var(--v5-warning-ink)",
};
const progressBarStyle = computed<CSSProperties>(() => ({
  width: `${progressPct.value ?? 0}%`,
  transition: "width 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
}));
function togglePillStyle(on: boolean): CSSProperties {
  return {
    height: "28px",
    padding: "0 8px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 500,
    background: on ? "color-mix(in oklab, var(--v5-brand) 14%, transparent)" : "var(--v5-surface-2)",
  };
}

import DeviceSlot from "@/components/home/device-slot.vue";
import DeviceArt from "@/components/device-art.vue";
import JobGauge from "@/components/earn/job-gauge.vue";
</script>

<style scoped>
/* Section labels: single-line field labels in the auxiliary-figure role (10.1 辅助数值 12/16, 400, auxiliary ink).
   Latin all-caps at +0.04em; Chinese takes no tracking (01 §1.2). */
.nx-device-section-label { font-size: var(--ui-type-meta); line-height: var(--ui-type-meta-lh); font-weight: var(--ui-type-meta-weight); letter-spacing: 0.04em; text-transform: uppercase; color: var(--v5-ink-3); }
.nx-device-section-label:lang(zh) { letter-spacing: 0; }
.nx-action-sheet { width: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 12px; padding: 8px 16px var(--nx-overlay-bottom); border-radius: var(--nx-glass-radius) var(--nx-glass-radius) 0 0; max-height: calc(100vh - var(--nx-overlay-top)); overflow-y: auto; overscroll-behavior: contain; font-family: var(--font-v5); }
.nx-action-sheet__handle { width: 36px; height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 18%, transparent); align-self: center; }
.nx-action-sheet__head { display: flex; flex-direction: column; gap: 2px; padding: 4px 4px 0; }
.nx-action-sheet__title { color: var(--v5-ink); font-size: var(--ui-type-section); line-height: var(--ui-type-section-lh); font-weight: var(--ui-type-section-weight); overflow-wrap: break-word; }
.nx-action-sheet__meta { display: flex; align-items: center; gap: 6px; color: var(--v5-ink-3); font-size: var(--ui-type-description); line-height: var(--ui-type-description-lh); }
.nx-action-sheet__meta--gift { flex-wrap: nowrap; row-gap: calc(var(--v5-space-1) / 2); min-width: 0; font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
.nx-action-sheet__online { flex: none; white-space: nowrap; }
.nx-action-sheet__code { max-width: 100%; color: var(--v5-ink-2); font: var(--ui-type-list-subtitle-weight) var(--ui-type-inline-figure)/var(--ui-type-list-subtitle-lh) var(--font-metric); letter-spacing: 0; }
.nx-action-sheet__sep { flex: none; white-space: nowrap; color: var(--v5-ink-3); }
.nx-action-sheet__source { flex: none; white-space: nowrap; min-width: 0; overflow-wrap: break-word; }
.nx-action-sheet__dot { width: 7px; height: 7px; flex: none; border-radius: 999px; background: var(--v5-success); }
.nx-action-sheet__group { border-radius: 20px; background: var(--v5-surface-2); overflow: hidden; }
.nx-action-sheet__row { min-height: 56px; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--v5-border); cursor: pointer; }
.nx-action-sheet__row:last-child { border-bottom: 0; }
.nx-action-sheet__row:active { opacity: .75; }
.nx-action-sheet__row[aria-disabled="true"] { opacity: .5; pointer-events: none; }
/* Disabled gift-trial stop row keeps full contrast on its reason line (trial-device.html `earn-unknown-menu`). */
.nx-device-quick-gift-stop[aria-disabled="true"] { opacity: 1; cursor: default; }
.nx-device-quick-gift-stop[aria-disabled="true"] .nx-action-sheet__icon,
.nx-device-quick-gift-stop[aria-disabled="true"] .nx-action-sheet__label { opacity: .5; }
.nx-action-sheet__icon { width: 32px; height: 32px; flex: none; display: grid; place-items: center; border-radius: 10px; }
/* 取消激活 is a reverse action in a 更多 menu: neutral icon and text (03 §3.1). */
.nx-action-sheet__icon--neutral { background: color-mix(in srgb, var(--v5-ink) 8%, transparent); color: var(--v5-ink-3); }
.nx-action-sheet__icon--brand { background: var(--v5-brand-soft); color: var(--v5-brand); }
.nx-action-sheet__icon--info { background: color-mix(in srgb, var(--v5-tech-cyan) 16%, transparent); color: var(--v5-tech-cyan-ink); }
.nx-action-sheet__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.nx-action-sheet__desc { color: var(--v5-ink-3); font-size: var(--ui-type-note); line-height: var(--ui-type-note-lh); }
.nx-action-sheet__label { flex: 1; min-width: 0; color: var(--v5-ink); font-size: var(--ui-type-subheading); line-height: var(--ui-type-subheading-lh); font-weight: var(--ui-type-subheading-weight); }
.nx-action-sheet__chevron { flex: none; color: var(--v5-ink-4); }
.nx-action-sheet__cancel { position: relative; isolation: isolate; min-height: 48px; display: grid; place-items: center; border-radius: 24px; color: var(--v5-ink); font-size: var(--ui-type-button); line-height: var(--ui-type-button-lh); font-weight: var(--ui-type-button-weight); cursor: pointer; }
.nx-action-sheet__cancel > text { position: relative; z-index: 1; }
.nx-action-sheet [role="button"]:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -2px; }
.nx-capacity-tag { min-height: 44px; display: inline-flex; align-items: center; }
.nx-capacity-tag__chevron { margin-left: 4px; }
.nx-device-card__header { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; min-height: 88px; padding: 14px; }
.nx-device-card__main { display: flex; align-items: center; gap: 10px; min-width: 0; }
.earn-device-art { flex: none; width: 52px; height: 56px; overflow: hidden; }
.earn-device-art :deep(.nx-device-slot) { width: 52px; height: 56px; }
.earn-device-art :deep(.hf-computer) { width: 52px; height: 56px; }
.earn-device-art :deep(.hf-computer svg) { width: 38px; height: 38px; }
.earn-device-meta { flex: 1; min-width: 0; }
.earn-device-name { display: block; font: 600 clamp(13px,3.85vw,15px)/1.4 var(--font-v5); color: var(--v5-ink); overflow-wrap: break-word; }
.earn-device-status { margin-top: 4px; line-height: 1.45; overflow-wrap: break-word; }
.nx-device-status-label { font-size:var(--ui-type-meta); }
.device-status-online::before { content:""; display:inline-block; width:7px; height:7px; margin-right:6px; border-radius:50%; background:var(--v5-success); vertical-align:1px; }
.nx-device-card__numbers { display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 152px; }
.earn-device-amount { text-align: right; min-width: 0; }
.earn-device-amount-label { display: block; font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); }
.earn-device-value { display: block; margin-top: 4px; font: 600 clamp(13px,3.85vw,15px)/1.3 var(--font-v5); color: var(--v5-ink); overflow-wrap: break-word; }
.nx-device-card__details { animation: earn-detail-in .2s ease-out; }
.device-management-heading { display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px; }
.device-section-title { font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/22px var(--font-v5);color:var(--v5-ink); }
.device-statistics { padding:20px;border-block:1px solid var(--v5-border);scroll-margin-top:76px; }
.device-statistics:focus-visible { outline:2px solid var(--v5-brand);outline-offset:-2px; }
.device-statistics__values { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-block:16px; }
.device-statistics__amount { font:500 24px/32px var(--font-metric);font-variant-numeric:tabular-nums;overflow-wrap:break-word; }
.device-statistics__label { color:var(--v5-ink-3);font:400 12px/18px var(--font-v5); }
.device-statistics__status { display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;padding-top:12px;font:500 13px/18px var(--font-v5); }
.device-statistics__scope { margin-top:12px;color:var(--v5-ink-3);font:400 12px/18px var(--font-v5);overflow-wrap:break-word; }
@keyframes earn-detail-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .nx-device-card__details { animation: none; } }
.nx-device-card__spec { flex: 1 1 160px; min-width: min(100%, 160px); line-height: 1.35; }
.nx-device-explainer { min-height:44px; min-width:44px; box-sizing:border-box; }
.nx-device-card__hash-label { flex: 1 1 150px; min-width: min(100%, 150px); }
.nx-device-card__cap-chip { flex: none; white-space: nowrap; }
.nx-device-card__hash-heading { row-gap: 6px; }
@media (max-width: 350px) {
  .nx-device-card__header { padding: 12px; gap: 6px; }
  .nx-device-card__main { gap: 6px; }
  .nx-device-card__numbers { gap: 4px; max-width: 112px; }
  .earn-device-art, .earn-device-art :deep(.nx-device-slot) { width: 44px; }
}
.nx-spin {
  animation: spin 1s linear infinite;
}
/* Earn device stage (P-62). Shared device blocks keep their 20px inline padding, so the stage pads only its own rows. */
.earn-stage { position: relative; overflow: hidden; padding: 16px 0 6px; border-radius: 24px; background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); animation: earn-stage-in 280ms ease-out backwards; }
[data-theme="light"] .earn-stage { box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow); }
.earn-stage--online::before { content: ""; position: absolute; left: 50%; top: 70px; width: 260px; height: 190px; margin-left: -130px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-success) 13%, transparent), transparent); pointer-events: none; }
.earn-stage__body { position: relative; animation: none; }
.earn-stage__top { position: relative; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 0 18px; }
.earn-stage__id { min-width: 0; }
.earn-stage__name { display: block; font: 600 20px/28px var(--font-v5); color: var(--v5-ink); overflow-wrap: break-word; }
.earn-stage__line { display: flex; align-items: center; gap: var(--v5-space-2); flex-wrap: wrap; margin-top: var(--v5-space-1); }
.earn-stage__status { display: flex; align-items: center; gap: 6px; margin-top: 2px; font: 400 13px/18px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__status--inline { margin-top: 0; white-space: nowrap; }
.earn-stage__online-text { white-space: nowrap; }
.earn-stage__exp { display: flex; flex-wrap: wrap; column-gap: 6px; margin-top: calc(var(--v5-space-1) + var(--v5-space-1) / 2); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color: var(--v5-ink-3); font-variant-numeric: tabular-nums; }
.earn-stage__exp-seg { white-space: nowrap; }
.earn-stage__pending { margin: var(--v5-space-3) 18px 0; }
.earn-stage__dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--v5-ink-4); }
.earn-stage__dot.nx-online-dot { background: var(--v5-success); }
.earn-stage__more { position: relative; flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--v5-ink); cursor: pointer; }
.earn-stage__more--disabled { opacity: .5; cursor: default; }
.earn-stage__more::after { content: ""; position: absolute; inset: -4px; }
.earn-stage__more:focus-visible, .earn-stage__link:focus-visible, .earn-stage__stat[role="button"]:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.earn-stage__offline-art { position: relative; width: 150px; height: 108px; margin: 18px auto 0; }
.earn-stage__offline-image { position: absolute; inset: 0; width: 100%; height: 100%; filter: grayscale(.75); opacity: .55; }
.earn-stage__floor { position: absolute; left: 20%; right: 20%; bottom: -4px; height: 10px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-bg) 65%, transparent), transparent); }
[data-theme="light"] .earn-stage__floor { background: radial-gradient(closest-side, color-mix(in srgb, var(--v5-ink) 20%, transparent), transparent); }
.earn-stage__job { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; margin: 10px 18px 0; text-align: center; }
.earn-stage__job-name { display: flex; align-items: center; justify-content: center; gap: 6px; max-width: 100%; font: 400 13px/18px var(--font-v5); color: var(--v5-ink-2); }
/* The stage opens nothing for the job, so a long task name wraps in full under the gauge. */
.earn-stage__job-title { min-width: 0; white-space: normal; overflow-wrap: break-word; }
.earn-stage__eq { display: inline-flex; align-items: flex-end; gap: 1.5px; width: 10px; height: 10px; flex: none; }
.earn-stage__eq > view { width: 2.2px; height: 10px; border-radius: 1px; background: var(--v5-brand); transform-origin: bottom; transform: scaleY(.55); }
.earn-stage__eq--running > view { animation: earn-stage-eq .9s ease-in-out infinite; }
:is(.nx-loops-paused, .nx-chassis[data-scrolling="true"]) .earn-stage__eq--running > view { animation-play-state: paused; }
.earn-stage__eq--running > view:nth-child(2) { animation-delay: -.3s; }
.earn-stage__eq--running > view:nth-child(3) { animation-delay: -.6s; }
.earn-stage__eq--off > view { background: var(--v5-ink-4); animation: none; }
.earn-stage__pct { font: 500 30px/34px var(--font-metric); color: var(--v5-ink); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.earn-stage__pct-unit { font: 500 16px/20px var(--font-metric); color: var(--v5-ink-3); letter-spacing: 0; }
.earn-stage__note { display: block; font: 400 12px/18px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__note--warn { color: var(--v5-warning-ink); }
.earn-stage__idle { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 34px; font: 400 13px/18px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__wait { width: 14px; height: 14px; flex: none; box-sizing: border-box; border-radius: 50%; border: 1.5px dashed var(--v5-ink-3); }
.earn-stage__stats { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 16px 18px 0; padding: 12px 0; border-top: 1px solid var(--v5-border); border-bottom: 1px solid var(--v5-border); }
.earn-stage__stat { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; padding: 0 4px; text-align: center; }
.earn-stage__stat + .earn-stage__stat { border-left: 1px solid var(--v5-border); }
/* The capacity cell keeps a 44px touch target without adding row height. */
.earn-stage__stat[role="button"] { position: relative; cursor: pointer; }
.earn-stage__stat[role="button"]::after { content: ""; position: absolute; inset: -2px 0; }
.earn-stage__label { font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__value { font: 500 17px/22px var(--font-metric); color: var(--v5-ink); white-space: nowrap; font-variant-numeric: tabular-nums; }
.earn-stage__value--ok { color: var(--v5-success-ink); }
.earn-stage__value--nex { color: var(--v5-nex-ink); }
.earn-stage__value--text { font: 500 12px/16px var(--font-v5); white-space: normal; overflow-wrap: break-word; }
.earn-stage__recent { position: relative; margin: 6px 18px 0; }
.earn-stage__recent-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--v5-space-2); min-height: 44px; font: 400 12px/16px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__link { display: inline-flex; align-items: center; gap: 2px; min-height: 44px; font: 500 13px/18px var(--font-v5); color: var(--v5-ink-3); cursor: pointer; text-align: right; }
.earn-stage__recent-title { min-width: 0; }
.earn-stage__link--fixed { flex: none; margin-left: auto; white-space: nowrap; }
.earn-stage__link--fixed uni-text, .earn-stage__link--fixed text { white-space: nowrap; }
.earn-stage__recent-note { display: block; font: 400 12px/18px var(--font-v5); color: var(--v5-ink-3); }
.earn-stage__rows { position: relative; }
.earn-stage__rows :deep(.nx-amount-row--header .nx-amount-row__name) { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.earn-stage__foot { position: relative; display: flex; justify-content: flex-end; margin: 4px 18px 0; }
@keyframes earn-stage-in { from { opacity: 0; transform: translateY(6px); } }
@keyframes earn-stage-eq { 0%, 100% { transform: scaleY(.35); } 50% { transform: scaleY(1); } }
@media (prefers-reduced-motion: reduce) { .earn-stage, .earn-stage__eq--running > view { animation: none; } }
</style>
