<template>
  <view class="pp-cashier">
    <DeviceStatusBar />
    <view class="pp-cashier__bar" :style="{ paddingTop: statusBar + 'px' }">
      <view class="pp-cashier__row">
        <view class="pp-circ nx-frosted-button" role="button" tabindex="0" :aria-label="copy.closeCashier" @click="emit('close')" @keydown.enter.prevent="emit('close')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
        </view>
        <view class="pp-cashier__mid">
          <text class="pp-cashier__t">{{ copy.cashierTitle }}</text>
          <view v-if="countdown !== null" class="pp-cashier__cd" :class="{ 'is-urgent': timeLeft !== null && timeLeft < 5 * 60_000 }">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
            <text>{{ countdown }}</text>
          </view>
        </view>
        <view class="pp-nav__gap" aria-hidden="true" />
      </view>
      <view class="pp-cashier__lock">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        <text>{{ copy.secure }}</text>
      </view>
    </view>
    <view class="pp-cashier__frame">
      <!-- #ifdef H5 -->
      <iframe :src="cashierUrl" :title="copy.bankPage" referrerpolicy="no-referrer" sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
      <!-- #endif -->
    </view>
    <!-- The shared bottom tray (04 §4.0): note above, the save action as a plain text button, the primary on its right.
         The bank page ends above the tray's reserved space, so its QR code is never covered (CASHIER_FOOT).
         The bank page does not close itself; returning keeps the automatic checks running.
         Saving exists only in the native App, once the bank page has loaded. -->
    <view class="pp-cashier__foot" aria-hidden="true" />
    <view class="pp-cashier__tray nx-glass-bar">
      <text class="pp-cashier__note nx-tray-note">{{ copy.autoReturn }}</text>
      <view class="pp-cashier__row2">
        <NxButton v-if="canSaveCashierImage" variant="secondary" :label="copy.cashierSaveQr" :busy="savingQr" @click="emit('save')" />
        <NxButton class="pp-cashier__done" :label="copy.paidReturn" variant="primary" @click="emit('paid')" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import DeviceStatusBar from '@/components/device/device-status-bar.vue';
import NxButton from '@/components/ui/nx-button.vue';
import { fillCopy, type purchasePaymentCopy } from '@/lib/purchase-payment-copy';

const props = defineProps<{
  copy: ReturnType<typeof purchasePaymentCopy>;
  statusBar: number;
  cashierUrl?: string;
  timeLeft: number | null;
  canSaveCashierImage: boolean;
  savingQr: boolean;
}>();
const emit = defineEmits<{ close: []; save: []; paid: [] }>();
const countdown = computed(() => {
  if (props.timeLeft === null) return null;
  const seconds = Math.ceil(props.timeLeft / 1000);
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return fillCopy(props.copy.cashierCloses, { t: clock });
});
</script>

<style scoped>
.pp-circ { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; color: var(--v5-ink-2); }
/* 36px glass circle, 44px hit area (03 §3.1). */
.pp-circ::after { content: ""; position: absolute; inset: -4px; border-radius: 50%; }
.pp-nav__gap { flex: none; width: 36px; height: 36px; }
.pp-cashier { position: fixed; inset: 0; z-index: 955; display: flex; flex-direction: column; background: var(--v5-bg); color: var(--v5-ink); }
.pp-cashier__bar { flex: none; background: var(--v5-surface); box-shadow: 0 1px 0 var(--v5-border); }
.pp-cashier__row { position: relative; z-index: 120; height: 56px; padding: 0 var(--v5-space-4); display: flex; align-items: center; gap: var(--v5-space-3); }
.pp-cashier__mid { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; text-align: center; }
.pp-cashier__t { font: 600 var(--ui-type-nav-title)/var(--ui-type-nav-title-lh) var(--font-v5); }
.pp-cashier__cd { display: inline-flex; align-items: center; gap: var(--v5-space-1); color: var(--v5-warning-ink); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.pp-cashier__cd.is-urgent { color: var(--v5-danger); }
.pp-cashier__lock { position: relative; z-index: 120; height: 26px; display: flex; align-items: center; justify-content: center; gap: var(--v5-space-1); color: var(--v5-ink-3); font: var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.pp-cashier__frame { flex: 1; min-height: 0; background: #fff; }
.pp-cashier__frame iframe { display: block; width: 100%; height: 100%; border: 0; }
/* Reserved space under the bank page (CASHIER_FOOT); the native bank webview ends where it starts. */
.pp-cashier__foot { flex: none; height: 146px; }
.pp-cashier__tray { position: fixed; z-index: 1; display: flex; flex-direction: column; }
/* The note keeps two lines in every language so the tray height never changes. */
.pp-cashier__note { box-sizing: content-box; height: 32px; display: flex; align-items: center; justify-content: center; overflow-wrap: break-word; }
.pp-cashier__row2 { display: flex; gap: 8px; }
.pp-cashier__done { flex: 1; }
</style>
