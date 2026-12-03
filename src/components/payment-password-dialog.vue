<template>
  <view v-if="ui.visible && active" class="payment-pin-mask" :class="{ 'payment-pin-mask--standalone': standalone }" :style="{ ...viewportStyle, '--pin-status-height': statusHeight + 'px' }" role="dialog" aria-modal="true" :aria-label="title">
    <view class="payment-pin-sheet" :class="{ 'nx-glass-sheet': !standalone }" @click.stop>
      <view class="payment-pin-header">
        <text class="payment-pin-title" role="heading" aria-level="2" aria-live="polite">{{ title }}</text>
        <NxButton v-if="!standalone" class="payment-pin-close" :label="t.paymentPin.close" size="medium" :disabled="ui.busy" @click="requestClose"><NxIcon name="close" :size="18" /></NxButton>
        <view v-else class="payment-pin-close nx-frosted-button" role="button" :tabindex="ui.busy ? -1 : 0" :aria-disabled="ui.busy" :aria-label="t.paymentPin.close" @click="requestClose">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        </view>
      </view>
      <view class="payment-pin-body" @touchmove.stop>
        <template v-if="ui.stage === 'setup' && !standalone">
          <text class="payment-pin-note payment-pin-note--important">{{ t.paymentPin.firstNotice }}</text>
          <text v-if="ui.context" class="payment-pin-note">{{ t.paymentPin.continueNotice }}</text>
        </template>
        <text v-if="ui.notice" class="payment-pin-note" role="status">{{ t.paymentPin[ui.notice] }}</text>
        <view v-if="ui.context" class="payment-pin-summary">
          <text class="payment-pin-summary__name">{{ ui.context.summary }}</text>
          <view class="payment-pin-summary__amount"><text class="payment-pin-summary__label">{{ ui.context.amountLabel ?? t.paymentPin.due }}</text><CheckoutAmount v-if="ui.context.currency === 'USD' || ui.context.currency === 'USDT'" class="payment-pin-summary__value" :value="ui.context.amount" :currency="ui.context.currency" :precision="ui.context.precision" :below-cent="ui.context.belowCent" /><text v-else class="payment-pin-summary__value payment-pin-summary__value--plain">{{ formatGroupedAmount(ui.context.amount) }}<text class="payment-pin-summary__unit">&nbsp;{{ ui.context.currency }}</text></text></view>
          <view v-if="ui.context.details?.length" class="payment-pin-link" role="button" tabindex="0" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? t.paymentPin.hideDetails : t.paymentPin.details }}</view>
          <view v-if="expanded" class="payment-pin-details">
            <!-- One unit for the list: shown once as the amount column head, read per row (03 §3.6.1); an unread amount shows — (03 §3.4). -->
            <text class="payment-pin-details__head" aria-hidden="true">{{ fmt(t.paymentPin.detailsAmount, { unit: ui.context.currency }) }}</text>
            <view v-for="(item, index) in ui.context.details" :key="index" class="payment-pin-details__row"><text class="payment-pin-details__name">{{ item.name }}<template v-if="item.quantity"> × {{ item.quantity }}</template></text><text class="payment-pin-details__amount"><template v-if="item.amount !== undefined">{{ formatGroupedAmount(item.amount, ui.context.precision) }}<text class="nx-sr-only">&nbsp;{{ ui.context.currency }}</text></template><template v-else>—</template></text></view>
          </view>
        </view>
        <text v-if="ui.stage === 'loading'" class="payment-pin-note" role="status">{{ t.paymentPin.loading }}</text>
        <template v-else-if="ui.stage === 'pending'">
          <text class="payment-pin-note" role="status">{{ t.paymentPin.pending }}</text>
          <view class="payment-pin-link" role="button" tabindex="0" @click="support">{{ t.paymentPin.support }}</view>
        </template>
        <template v-else-if="ui.stage === 'read-error'" />
        <template v-else-if="ui.stage === 'recovery'">
          <text class="payment-pin-note">{{ t.paymentPin.recoveryIntro }}</text>
          <template v-if="ui.challenge">
            <text class="payment-pin-phone">{{ ui.challenge.phoneMasked }}</text>
            <input v-model="code" class="payment-pin-code" type="text" inputmode="numeric" maxlength="6" :adjust-position="false" :disabled="actionBlocked" :placeholder="t.paymentPin.code" :aria-label="t.paymentPin.code" autocomplete="one-time-code" />
            <view class="payment-pin-link" role="button" :tabindex="actionBlocked || resendLeft ? -1 : 0" :aria-disabled="actionBlocked || resendLeft > 0" @click="pin.sendChallenge">{{ t.paymentPin.resend }}<template v-if="resendLeft"> ({{ resendLeft }})</template></view>
            <view class="payment-pin-primary" role="button" :tabindex="actionBlocked || !validCode ? -1 : 0" :aria-disabled="actionBlocked || !validCode" @click="pin.verify(code)">{{ t.paymentPin.verify }}</view>
          </template>
          <view v-else-if="ui.error !== 'recoveryUnavailable'" class="payment-pin-primary" role="button" tabindex="0" :aria-disabled="challengeBlocked" @click="pin.sendChallenge">{{ t.paymentPin.sendCode }}</view>
          <view class="payment-pin-link" role="button" tabindex="0" @click="ui.error === 'recoveryUnavailable' ? support() : pin.unavailableRecovery()">{{ ui.error === 'recoveryUnavailable' ? t.paymentPin.support : t.paymentPin.phoneUnavailable }}</view>
        </template>
        <template v-else>
          <view v-if="ui.stage !== 'pay'" class="payment-pin-step"><view v-if="standalone" class="payment-pin-step-bars" aria-hidden="true"><view class="on"/><view :class="{ on: confirming }"/></view><text>{{ confirming ? t.paymentPin.stepTwo : t.paymentPin.stepOne }}</text></view>
          <text class="payment-pin-note payment-pin-instruction">{{ confirming ? t.paymentPin.repeatDigits : t.paymentPin.sixDigits }}</text>
          <PaymentPasswordInput :key="`${ui.stage}:${ui.revision}`" v-model="password" :label="title" :adjust-position="false" :auto-focus="!actionBlocked && !(ui.stage === 'pay' && !!ui.state?.lockedUntil)" :disabled="actionBlocked || (ui.stage === 'pay' && !!ui.state?.lockedUntil)" @complete="complete" />
          <template v-if="ui.stage === 'pay'">
            <text class="payment-pin-note">{{ Number(ui.context?.amount) === 0 ? t.paymentPin.autoConfirm : t.paymentPin.autoSubmit }}</text>
            <text v-if="pin.locked()" class="payment-pin-error" role="alert">{{ lockMessage }}</text>
            <!-- The lock has run out: the layout stays while the server confirms it (03 §3.4); input opens only after that read. -->
            <text v-else-if="unlockReady" class="payment-pin-note" role="status">{{ t.paymentPin.loading }}</text>
            <view class="payment-pin-link" role="button" tabindex="0" @click="pin.startRecovery">{{ t.paymentPin.forgot }}</view>
          </template>
          <template v-else>
            <view class="payment-pin-notes"><view v-if="standalone && !confirming" class="payment-pin-note payment-pin-note--info"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/></svg><text>{{ t.paymentPin.firstNotice }}</text></view><view v-if="!confirming" class="payment-pin-note payment-pin-note--info"><svg v-if="standalone" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/></svg><text>{{ t.paymentPin.rule }}</text></view></view>
            <text v-if="!completePin" class="payment-pin-note payment-pin-incomplete">{{ t.paymentPin.incomplete }}</text>
            <NxButton variant="primary" class="payment-pin-primary payment-pin-next" :class="{ 'nx-tray-float': standalone }" :disabled="!canContinue" @click="submit">{{ ui.busy ? (ui.stage.startsWith('reset') ? t.paymentPin.resetting : t.paymentPin.setting) : confirming ? (ui.stage === 'reset-confirm' ? t.paymentPin.confirmReset : t.paymentPin.confirmSetup) : t.paymentPin.next }}</NxButton>
            <view v-if="confirming" class="payment-pin-link" role="button" tabindex="0" :aria-disabled="ui.busy" @click="!ui.busy && pin.restart()">{{ t.paymentPin.startAgain }}</view>
          </template>
        </template>
        <text v-if="errorMessage" class="payment-pin-error" role="alert">{{ errorMessage }}</text>
        <view v-if="ui.stage === 'read-error'" class="nx-card-recovery-action" role="button" tabindex="0" :aria-disabled="readBlocked" @click="!readBlocked && pin.load(true, true)">{{ t.paymentPin.retry }}</view>
        <view v-if="!standalone" class="payment-pin-link" role="button" :tabindex="ui.busy ? -1 : 0" :aria-disabled="ui.busy" @click="requestClose">{{ ui.context ? t.paymentPin.cancel : t.paymentPin.back }}</view>
      </view>
    </view>
  </view>
  <!-- #ifdef APP-PLUS -->
  <!-- uni injects the renderjs module into template scope. -->
  <!-- @vue-ignore -->
  <view style="display: none" aria-hidden="true" :pin-open="open" :change:pin-open="pinViewportView.track" />
  <!-- #endif -->
</template>
<script setup lang="ts">
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import NxButton from "@/components/ui/nx-button.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import { h5DevicePreviewStatusBarHeight } from "@/lib/device-preview";
import PaymentPasswordInput from "@/components/payment-password-input.vue";
import CheckoutAmount from '@/components/checkout/CheckoutAmount.vue';
import { formatGroupedAmount } from '@/lib/amount-display';
import { usePaymentPassword, simplePaymentPassword, validPaymentPassword } from "@/store/payment-password";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { usePaymentPinViewport } from '@/composables/use-payment-pin-viewport';
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { navTo } from "@/lib/route";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { foregroundReadAllowed } from "@/lib/foreground-read";
const pin = usePaymentPassword(); const ui = pin.ui; const t = useT();
const active = ref(true); const password = ref(""); const code = ref(""); const expanded = ref(false);
const standalone = computed(() => !ui.context && (ui.stage === "setup" || ui.stage === "confirm"));
const statusHeight = (() => { try { return uni.getSystemInfoSync().statusBarHeight || h5DevicePreviewStatusBarHeight(); } catch { return h5DevicePreviewStatusBarHeight(); } })();
const open = computed(() => ui.visible && active.value);
const actionBlocked = computed(() => ui.busy || !pin.canAct() || pin.statusUnavailable());
const readBlocked = computed(() => {
  void ui.now;
  return ui.busy || Date.now() < pin.statusRetryNotBefore();
});
const challengeBlocked = computed(() => readBlocked.value || !pin.canAct() || ui.statusAccess.status === "denied");
const unlockReady = computed(() => !!ui.state?.lockedUntil && !pin.locked());
useAutoRecovery({
  active: () => open.value,
  failed: () => !ui.busy && ui.statusAccess.status !== "denied"
    && (ui.stage === "read-error" || ui.stage === "recovery" && pin.statusUnavailable()
      || ui.stage === "pay" && (unlockReady.value || pin.statusUnavailable())),
  retry: () => pin.load(false), retryNotBefore: pin.statusRetryNotBefore, eventRead: true, repeatMs: 30_000,
});
useAutoRecovery({
  active: () => open.value,
  failed: () => pin.canAct() && !!ui.context?.readDetailAmounts && ui.context.details?.some(item => item.amount === undefined) === true,
  retry: pin.recoverDetailAmounts, retryNotBefore: () => ui.context?.detailAmountsRetryNotBefore?.() ?? 0,
  eventRead: true, pullManagedByPage: true, repeatMs: 30_000,
});
useAutoRecovery({
  failed: () => open.value && ui.stage === "pending" && !!ui.pendingOperation && !ui.busy
    && ui.receiptAccess.status !== "denied",
  retry: () => pin.query(() => active.value), retryNotBefore: pin.receiptRetryNotBefore, repeatMs: 15_000,
});
// App: the renderjs below reports the WebView's visual viewport while the layer is open (the logic layer has no window).
const appViewport = ref<{ height: number; offsetTop: number }>();
watch(open, visible => { if (!visible) appViewport.value = undefined; }, { flush: "sync" });
defineOptions({ methods: {
  // App-Plus callMethod resolves vm.proxy, which does not expose script-setup bindings.
  onPinViewport(this: { $: { exposed: { receivePinViewport(value: { height: number; offsetTop: number }): void } | null } }, value: { height: number; offsetTop: number }) { this.$.exposed?.receivePinViewport(value); },
} });
defineExpose({ receivePinViewport(value: { height: number; offsetTop: number }) { if (open.value) appViewport.value = value; } });
const viewportStyle = usePaymentPinViewport(open, appViewport);
const confirming = computed(() => ui.stage === "confirm" || ui.stage === "reset-confirm");
const completePin = computed(() => validPaymentPassword(password.value));
const canContinue = computed(() => !actionBlocked.value && completePin.value && (confirming.value || !simplePaymentPassword(password.value)));
const validCode = computed(() => /^[0-9]{6}$/.test(code.value));
const title = computed(() => {
  if (ui.stage === "setup") return t.value.paymentPin.setup;
  if (ui.stage === "confirm") return t.value.paymentPin.confirm;
  if (ui.stage === "pay") return t.value.paymentPin.enter;
  if (ui.stage === "recovery") return t.value.paymentPin.reset;
  if (ui.stage === "reset") return t.value.paymentPin.newTitle;
  if (ui.stage === "reset-confirm") return t.value.paymentPin.confirmNewTitle;
  return t.value.paymentPin.verification;
});
const resendLeft = computed(() => Math.max(0, Math.ceil((ui.resendAt - ui.now) / 1000)));
const lockMessage = computed(() => {
  const seconds = Math.max(0, Math.ceil((Date.parse(ui.state?.lockedUntil ?? "") - ui.now) / 1000));
  return fmt(t.value.paymentPin.locked, { time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` });
});
const errorMessage = computed(() => {
  const denied = ui.stage === "pending" ? ui.receiptAccess : ui.statusAccess;
  if (denied.status === "denied") return geoPolicyUserMessage(denied.cause, t.value.geoPolicy) || t.value.rewards.readDenied;
  if (ui.stage === "pay" && actionBlocked.value && !ui.busy && !ui.error) return t.value.paymentPin.readFailed;
  if (!ui.error || ui.error === "locked") return "";
  return ui.error === "incorrect" ? fmt(t.value.paymentPin.incorrect, { n: ui.state?.remainingAttempts ?? 0 }) : t.value.paymentPin[ui.error];
});
watch(() => [ui.stage, ui.revision, ui.visible], () => { password.value = ""; code.value = ""; }, { flush: "sync" });
watch(() => ui.visible, () => { expanded.value = false; });
function complete(value: string) { if (ui.stage === "pay" && !actionBlocked.value) { password.value = ""; uni.hideKeyboard(); pin.authorize(value); } }
function submit() { if (!canContinue.value) return; if (confirming.value) void pin.confirm(password.value); else pin.next(password.value); }
function requestClose() { if (!ui.busy) pin.cancel(); }
function support() { pin.cancel(); navTo("/me/support"); }
function hide() { if (active.value && ui.visible) pin.cancel(); active.value = false; password.value = ""; code.value = ""; }
function visibility() { if (typeof document !== "undefined" && document.hidden) { if (active.value && ui.visible) pin.cancel(); password.value = ""; code.value = ""; } }
function recoverDeniedRead() {
  if (!open.value || !foregroundReadAllowed()) return;
  if (ui.stage === "pending" && ui.receiptAccess.status === "denied") void pin.query(() => active.value, true);
  else if (ui.statusAccess.status === "denied") void pin.load(false, true);
}
watch(foregroundReadAllowed, allowed => { if (allowed) recoverDeniedRead(); });
onShow(() => { active.value = true; recoverDeniedRead(); }); onHide(hide);
useVisibleInterval(pin.tick, 1000, () => open.value);
onMounted(() => { if (typeof document !== "undefined") document.addEventListener("visibilitychange", visibility); });
onUnmounted(() => { if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visibility); });
useDialogA11y(open, ".payment-pin-mask", requestClose, true, 5);
</script>
<script module="pinViewportView" lang="renderjs">
import { paymentPinViewportView } from "@/lib/payment-pin-viewport-view";
// @ts-expect-error vue-tsc treats uni's renderjs custom block as a second normal script.
export default paymentPinViewportView;
</script>
<style scoped>
/* A phone-width sheet sits flush on the screen bottom on the shared floating material. The bottom inset lives inside the scrolling body,
   so content scrolls to the screen edge and the last action rests above the Home Indicator. */
.payment-pin-mask { position: fixed; z-index: 1700; inset: 0; display: flex; align-items: flex-end; justify-content: center; box-sizing: border-box; overflow: hidden; padding: var(--nx-overlay-top) 0 0; background: var(--v5-bg-color-mask); }
.payment-pin-sheet { display: flex; flex-direction: column; width: 100%; max-width: 440px; max-height: 100%; min-height: 0; overflow: hidden; padding: var(--v5-space-5) var(--v5-space-5) 0; background: var(--nx-glass-fill); color: var(--v5-ink); border-radius: var(--nx-glass-radius) var(--nx-glass-radius) 0 0; box-shadow: var(--nx-glass-edge); }
.payment-pin-header { flex: none; display: flex; align-items: center; gap: var(--v5-space-3); margin-bottom: var(--v5-space-4); }
/* Sheet title: overview title role (03 §3.9). */
.payment-pin-title { flex: 1; min-width: 0; font-size: var(--ui-type-hero-title); font-weight: var(--ui-type-hero-title-weight); line-height: var(--ui-type-hero-title-lh); overflow-wrap: break-word; }
/* Sheet close: the shared neutral-glass M control (NxButton, as in NxSheet), a 40px circle in a 44px target (03 §3.1). */
.payment-pin-close { flex: none; width: 44px; }
.payment-pin-close :deep(.nx-button__surface) { flex: none; width: 40px; min-height: 40px; padding: 0; }
.payment-pin-body { min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin-inline: calc(-1 * var(--v5-space-2)); padding-inline: var(--v5-space-2); padding-bottom: var(--nx-overlay-bottom); display: flex; flex-direction: column; gap: var(--v5-space-2); }
.payment-pin-body > * { flex-shrink: 0; }
.payment-pin-note { display: block; color: var(--v5-ink-2); font-size: var(--ui-type-list-subtitle); line-height: 1.65; }
.payment-pin-note--important { color: var(--v5-ink); }
.payment-pin-step { color: var(--v5-ink-3); font-size: var(--ui-type-meta); margin-top: var(--v5-space-2); }
.payment-pin-summary { padding: var(--v5-space-3) 0; margin-bottom: var(--v5-space-1); border-top: 1px solid var(--v5-border); border-bottom: 1px solid var(--v5-border); }
/* The name cannot be opened from here, so it wraps in full (03 §3.6.1). */
.payment-pin-summary__name { display: block; overflow-wrap: break-word; font-size: var(--ui-type-list-subtitle); }
.payment-pin-summary__amount { display:flex; flex-wrap:wrap; align-items:baseline; gap:var(--v5-space-2); margin-top:var(--v5-space-2); font-weight:500; font-size:var(--ui-type-card-title); }
/* Field name and value (01 §1.1.1): the label is secondary ink at regular weight, the amount stays main ink. */
.payment-pin-summary__label { color:var(--v5-ink-3); font-weight:400; }
/* The due amount is the sheet's one payment total: sheet primary amount (10 §10.2), Montserrat 500 with symbol,
   fraction and unit in secondary ink (CheckoutAmount); amount, precision and unit unchanged. */
.payment-pin-summary__value { font-size: var(--ui-type-wallet-amount); line-height: var(--ui-type-wallet-amount-lh); letter-spacing: -.02em; }
.payment-pin-summary__value--plain { font-family: var(--font-amount); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.payment-pin-summary__unit { color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); letter-spacing: 0; }
.payment-pin-details { font-size: var(--ui-type-list-subtitle); line-height: 1.6; overflow-wrap: break-word; }
.payment-pin-details__head { display: block; color: var(--v5-ink-3); text-align: right; }
.payment-pin-details__row { display: flex; align-items: baseline; justify-content: space-between; gap: var(--v5-space-3); }
.payment-pin-details__name { flex: 1; min-width: 0; }
.payment-pin-details__amount { flex: none; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
.payment-pin-primary { display: flex; align-items: center; justify-content: center; min-height: 48px; margin-top: var(--ui-space-row-y); padding: var(--v5-space-3) var(--v5-space-4); border-radius: var(--v5-radius-full); background: var(--v5-brand); color: var(--v5-on-brand); text-align: center; font-size: var(--ui-type-button); font-weight: var(--ui-type-button-weight); }
.payment-pin-primary.nx-button { padding:0; background:none; }
.payment-pin-primary:not(.nx-button)[aria-disabled="true"] { opacity: .45; }
/* Text buttons, cancel and back included (03 §3.1 关闭／取消 = 文字): brand ink, 13/18 at 500 (10 §10.1), 44px target. */
.payment-pin-link { display: flex; align-items: center; justify-content: center; min-height: 44px; color: var(--v5-brand); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); text-align: center; }
.payment-pin-body > .nx-card-recovery-action[aria-disabled="true"] { opacity: .5; }
.payment-pin-link[aria-disabled="true"] { opacity: .5; }
/* While the PIN is submitting the exits are held: say so to assistive tech and show it (03 §3.1 disabled 50%). */
.payment-pin-close[aria-disabled="true"] { opacity: .5; }
.payment-pin-phone { display: block; font-weight: 500; margin-top: var(--v5-space-2); }
.payment-pin-code { width: 100%; min-height: 48px; padding: var(--v5-space-3); border-radius: var(--v5-radius-s); color: var(--v5-ink); background: var(--v5-surface-2); border: 1px solid var(--v5-border); }
.payment-pin-error { display: block; color: var(--v5-danger); font-size: var(--ui-type-list-subtitle); line-height: 1.5; }
@media (min-width: 500px) {
  .payment-pin-mask { align-items: center; padding: var(--nx-overlay-top) var(--v5-space-3) var(--nx-overlay-bottom); }
  .payment-pin-sheet { padding: var(--v5-space-5); border-radius: var(--nx-glass-radius); }
  .payment-pin-body { padding-bottom: 0; }
}
</style>

<style scoped>
.payment-pin-mask--standalone { padding:var(--pin-status-height) 0 0; background:var(--v5-bg); align-items:stretch; }
.payment-pin-mask--standalone .payment-pin-sheet { max-width:none; padding:0; border-radius:0; background:var(--v5-bg); box-shadow:none; }
.payment-pin-mask--standalone .payment-pin-header { position:relative; height:63px; align-items:center; justify-content:center; margin:0; padding:0 64px; }
.payment-pin-mask--standalone .payment-pin-title { margin-top:-7px; flex:initial; font-size:15px; line-height:20px; text-align:center; }
.payment-pin-mask--standalone .payment-pin-close { position:absolute; left:12px; top:6px; width:44px; min-height:44px; margin:0; display:flex; align-items:center; justify-content:center; color:var(--v5-ink-2); border-radius:50%; background:color-mix(in srgb,var(--v5-ink) 6%,transparent); box-shadow:var(--ui-glass-edge-shadow); }
.payment-pin-mask--standalone .payment-pin-body { margin:0; padding:0 0 110px; gap:0; }
.payment-pin-mask--standalone .payment-pin-step { display:flex; align-items:center; gap:10px; margin:var(--v5-space-1) 20px 0; font-size:12px; line-height:16px; }
.payment-pin-step-bars { display:flex; width:64px; gap:var(--v5-space-1); }
.payment-pin-step-bars > view { flex:1; height:4px; border-radius:2px; background:var(--v5-surface-3); }
.payment-pin-step-bars > .on { background:var(--v5-brand); }
.payment-pin-mask--standalone .payment-pin-instruction { margin:var(--v5-space-5) 20px 0; color:var(--v5-ink); font-size:20px; line-height:28px; font-weight:600; }
.payment-pin-mask--standalone :deep(.payment-pin-input) { width:auto; margin:var(--v5-space-6) 16px 0; }
.payment-pin-mask--standalone .payment-pin-notes { margin:var(--v5-space-5) 20px 0; display:flex; flex-direction:column; gap:6px; }
.payment-pin-mask--standalone .payment-pin-note--info { display:flex; gap:var(--v5-space-2); font-size:12px; line-height:18px; color:var(--v5-ink-3); }
.payment-pin-mask--standalone .payment-pin-note--info > svg, .payment-pin-mask--standalone .payment-pin-note--info > .nx-native-svg { flex:none; margin-top:2px; }
.payment-pin-mask--standalone .payment-pin-incomplete { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; }
/* The page's "next" is a lone button: the floating button form of the bottom action bar (04 §4.0), placed like the nav
   pill; .nx-tray-float gives it the shared disabled glass and light shadow. */
.payment-pin-mask--standalone .payment-pin-next { position:absolute; left:12px; right:12px; bottom:var(--nx-tray-bottom); margin:0; padding:0; background:none; }
.payment-pin-mask--standalone .payment-pin-error { margin:var(--v5-space-4) 20px; }
</style>

<style scoped>
.payment-pin-mask--standalone .payment-pin-next { z-index:1; }
.payment-pin-mask--standalone .payment-pin-close { box-shadow:var(--ui-glass-edge-shadow); }
</style>
