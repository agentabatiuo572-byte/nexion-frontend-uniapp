<template>
  <view class="bank-binding" data-testid="bank-account-binding">
    <SubPageHeader back="/pages/me/me" :title="headerTitle" :back-action="headerBack" />
    <view class="binding-body">
      <!-- First config read (03 §3.4): still blocks where the bound account overview lands (card, rules title, rules), no shimmer. -->
      <view v-if="screen === 'loading'" class="first-read" role="status" aria-busy="true" data-testid="bank-binding-first-read">
        <text class="vh">{{ t.bankWithdrawal.loading }}</text>
        <view class="first-read__card" aria-hidden="true">
          <view class="first-read__top"><view class="first-read__dot" /><view class="first-read__bar first-read__bar--name" /><view class="first-read__bar first-read__bar--tag" /></view>
          <view class="first-read__bot"><view class="first-read__bar first-read__bar--label" /><view class="first-read__bar first-read__bar--no" /><view class="first-read__bar first-read__bar--eff" /></view>
        </view>
        <view class="first-read__bar first-read__bar--sec" aria-hidden="true" />
        <view class="first-read__rules" aria-hidden="true"><view v-for="n in 4" :key="n" class="first-read__rule"><view class="first-read__num" /><view class="first-read__bar first-read__bar--rule" /></view></view>
      </view>
      <!-- A result for the page: binding not offered, the read denied (03 §3.4, R4), or the change blocked by a withdrawal that
           has not finished; a blocked bottom-bar action points its screen-reader description here (03 §3.1). -->
      <!-- The user's own binding is not confirmed yet: the page's result head says so (03 §3.6.1 结果头, 03 §3.5.2 never as a
           failure); its line and the recheck line are 辅助说明, as the withdraw page's held block (10.1). -->
      <NxResultHead v-if="state.phase === 'uncertain'" class="binding-pending" tone="warning" icon="clock" :title="c.pendingTitle" :description="!state.hasReceipt ? c.unknown : state.configRead === 'denied' ? c.confirmHeld : c.confirming" title-testid="bank-binding-unknown">
        <text v-if="state.hasReceipt && state.configRead === 'denied'" class="status-line" data-testid="bank-binding-recheck">{{ c.recheckOnReturn }}</text>
        <!-- A Retry-After while the receipt waits and reads do resume on their own: its own line, the pending status above
             stays (D03). Without a receipt the reason sits above the grey 核对原绑定结果 in the tray instead (actionReason). -->
        <text v-else-if="pendingConfigCoolingDown && state.hasReceipt" class="status-line" role="status" data-testid="bank-binding-paused">{{ c.confirmPaused }}</text>
      </NxResultHead>
      <view v-if="screen !== 'load-failed' && bindingNotice" id="bank-binding-result" class="notice-line" role="status" tabindex="-1" data-testid="bank-binding-unavailable"><svg class="notice-line__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg><text>{{ state.configRead === 'denied' ? (state.denial ? t.geoPolicyShort[state.denial] : t.rewards.readDeniedShort) : bindingNotice }}</text></view>
      <!-- A refused read's next step (03 §3.4 无权限), as the withdraw page's held block: a text link under the result, outside the
           live region and described by it. -->
      <NxButton v-if="screen !== 'load-failed' && state.configRead === 'denied'" class="notice-link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" aria-describedby="bank-binding-result" data-testid="bank-binding-support" @click="navTo('/pages/me/support')" />
      <view v-if="screen !== 'overview' && withdrawalBlock" class="link-row" role="link" tabindex="0" @click="viewWithdrawalProgress" @keydown.enter.prevent="viewWithdrawalProgress"><text>{{ c.viewWithdrawal }}</text><NxIcon name="chevron-right" /></view>
      <!-- With a receipt the head's line says it is confirming automatically, except while a denied read holds reads frozen (R4′):
           then a neutral pending line, and when the one permitted check comes (foreground, reconnect, pull-down). -->

      <!-- Nothing to show: one result in the middle of the page and its only 重新加载, dimmed while a Retry-After runs with a short reason under it (03 §3.1, §3.4, §3.5.2). -->
      <!-- A denied read keeps its result through a Retry-After on the one permitted re-read: no cooldown line, the dimmed
           重新加载 is described by the result above it (PLAN R4′, 03 §3.1). -->
      <EmptyState v-if="screen === 'load-failed'" kind="recoverable-error" page title-id="bank-binding-result" :title="bindingNotice || c.loadError" :cta-label="t.ui.reload" :cta-disabled="configCoolingDown" :cta-note="configCoolingDown && state.configRead !== 'denied' ? t.ui.refreshFailed : undefined" :cta-busy="state.reading" @cta="reloadConfig" />

      <!-- Saved: first binding or a completed change. -->
      <view v-if="screen === 'saved'" class="binding-done">
        <view class="done-icon" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg></view>
        <text class="done-title" role="status" data-testid="bank-bind-saved">{{ savedAfterChange ? c.savedChangedTitle : t.bankWithdrawal.bound }}</text>
        <view v-if="boundBankName || state.config?.beneficiary" class="done-recipient">
          <text v-if="boundBankName" class="done-bank" :aria-label="`${bankCopy.bankLabel} ${boundBankName}`" data-testid="bank-saved-bank">{{ boundBankName }}</text>
          <text v-if="state.config?.beneficiary" class="done-account mono">{{ state.config.beneficiary.maskedAccount }}</text>
        </view>
        <view class="done-notes">
          <text class="hint" data-testid="bank-binding-status">{{ accountStatus }}</text>
          <text class="hint">{{ c.doneNote }}</text>
        </view>
        <view class="done-actions">
          <view class="submit ready" role="button" tabindex="0" @click="goWithdraw" @keydown.enter.prevent="goWithdraw" @keydown.space.prevent="goWithdraw"><text>{{ c.goWithdraw }}</text></view>
          <view class="glass-action" role="button" tabindex="0" data-testid="bank-bind-done" @click="done" @keydown.enter.prevent="done" @keydown.space.prevent="done"><LiquidGlass :radius="24" tone="control" /><text>{{ c.done }}</text></view>
        </view>
      </view>

      <!-- Bound account overview: change entry, or why it is locked. -->
      <template v-else-if="screen === 'overview' && state.config?.beneficiary">
        <!-- P-52: the bound account as a physical bank card; rules as a numbered list; the change action sits in the page bar. -->
        <view class="bcard" role="group" tabindex="-1" :aria-label="`${c.currentAccount} ${boundBankName ? `${boundBankName} ` : ''}${state.config.beneficiary.maskedAccount}`">
          <view class="bcard__top">
            <view class="bcard__bk" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M12 3 3 8h18z" /></svg></view>
            <text class="bcard__nm" :class="{ 'bcard__nm--bank': !!boundBankName }" data-testid="bank-overview-name">{{ boundBankName || t.bankWithdrawal.recipientSubtitle }}</text>
            <NxTag class="bcard__tag" :tone="accountNotice === 'ready' ? 'success' : 'warning'" :label="accountNotice === 'ready' ? c.statusReady : accountNotice === 'bankNeeded' ? bankCopy.bankNeeded : c.statusUnavailable" data-testid="bank-binding-tag" />
          </view>
          <view class="bcard__bot">
            <text class="bcard__lb">{{ c.accountLabel }}</text>
            <text class="bcard__no">{{ dots(state.config.beneficiary.maskedAccount) }}</text>
            <text class="bcard__eff">{{ t.bankWithdrawal.effective }} {{ displayDate(state.config.beneficiary.effectiveAt) }}</text>
          </view>
        </view>
        <view v-if="accountNotice !== 'ready'" class="notice-line" data-testid="bank-binding-status"><svg class="notice-line__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg><text>{{ accountStatus }}</text></view>
        <!-- The change is blocked by a withdrawal that has not finished: the result under the account it locks, with its exit (03 §3.4). -->
        <template v-if="withdrawalBlock">
          <view id="bank-binding-locked" class="notice-line" role="status" data-testid="bank-binding-locked"><svg class="notice-line__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg><text>{{ c.lockedReason }}</text></view>
          <view class="link-row" role="link" tabindex="0" @click="viewWithdrawalProgress" @keydown.enter.prevent="viewWithdrawalProgress"><text>{{ c.viewWithdrawal }}</text><NxIcon name="chevron-right" /></view>
        </template>
        <text class="sec-title">{{ copy.bankRules }}</text>
        <view class="rules-card" role="group" :aria-label="copy.bankRules">
          <view v-for="(rule, i) in rules" :key="rule" class="rule-item"><text class="rule-num">{{ i + 1 }}</text><text class="rule-text">{{ rule }}</text></view>
        </view>
      </template>

      <!-- Change step 2: review the new account and confirm with the SMS code. -->
      <template v-else-if="screen === 'verify'">
        <view class="steps" aria-hidden="true"><text class="step step--on">1 {{ c.stepNew }}</text><text class="step step--on">2 {{ c.stepVerify }}</text></view>
        <view class="section-head"><text class="section-title">{{ c.verifyTitle }}</text><text class="hint">{{ c.verifyHint }}</text></view>
        <view class="group" role="group" :aria-label="c.reviewTitle" data-testid="bank-binding-review">
          <view v-if="!changeReviewBankName && state.phase === 'details' && state.config?.beneficiary" class="review-row"><text>{{ c.oldAccount }}</text><text class="mono muted">{{ state.config.beneficiary.maskedAccount }}</text></view>
          <view v-if="changeReviewBankName" class="review-row"><text>{{ bankCopy.bankLabel }}</text><text class="strong" data-testid="bank-review-bank">{{ changeReviewBankName }}</text></view>
          <view class="review-row review-row--code"><text>{{ c.newAccount }}</text><NxCodeValue class="review-code" full data-testid="bank-review-account" :value="state.account.trim()" :label="c.newAccount" :copyable="false" /></view>
          <view class="review-row"><text>{{ c.holderLabel }}</text><text class="strong" data-testid="bank-review-holder">{{ state.holder.trim() }}</text></view>
          <view v-if="changeReviewBankName && state.phase === 'details' && state.config?.beneficiary" class="review-row review-row--old"><text>{{ c.oldAccount }}</text><text class="mono muted">{{ state.config.beneficiary.maskedAccount }}</text></view>
          <view v-if="state.phase === 'details'" class="group-link" role="button" tabindex="0" data-testid="bank-bind-edit" @click="changeStep = 1" @keydown.enter.prevent="changeStep = 1" @keydown.space.prevent="changeStep = 1"><text>{{ c.editDetails }}</text></view>
        </view>
        <view class="field-block">
        <view class="group">
          <view class="field-row field-row--otp">
            <text class="field-label">{{ t.bankWithdrawal.code }}</text>
            <input v-model="state.code" class="field mono" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" :disabled="fieldsDisabled" :placeholder="c.otpPlaceholder" placeholder-style="color: var(--v5-ink-4)" :aria-label="`${t.bankWithdrawal.code} · ${c.required}`" aria-required="true" data-testid="bank-otp" />
            <view class="otp-send nx-frosted-button" role="button" tabindex="0" data-testid="bank-send-otp" :aria-disabled="!canSendOtp" :aria-describedby="canSendOtp ? undefined : blockReasonId" @click="sendOtp" @keydown.enter.prevent="sendOtp" @keydown.space.prevent="sendOtp"><text>{{ resendSeconds > 0 ? c.otpResendIn.replace('{s}', String(resendSeconds)) : t.bankWithdrawal.sendCode }}</text></view>
          </view>
        </view>
        <text v-if="state.challengeNo" class="hint" role="status" data-testid="bank-otp-status">{{ state.otpExpiresAt > now ? c.otpSentValid.replace('{m}', String(otpMinutesLeft)) : c.otpExpired }}</text>
        <text v-else class="hint">{{ c.otpHint }}</text>
        </view>
        <text class="hint footnote">{{ c.changeEffectiveNote }}</text>
      </template>

      <!-- First binding, or change step 1: the new account. -->
      <template v-else-if="screen === 'first' || screen === 'details'">
        <!-- Change step 1 (P-52): step track, a live preview card of the new account, then the two fields in wells. -->
        <view v-if="screen === 'details'" class="steps2" :aria-label="`1 / 2 ${c.stepNew}`"><view class="steps2__on"><text class="steps2__i">1</text><text>{{ c.stepNew }}</text></view><view class="steps2__ln" aria-hidden="true" /><view class="steps2__off" aria-hidden="true" /></view>
        <view v-if="screen === 'details'" class="bcard bcard--preview" aria-hidden="true">
          <text v-if="userSelectedBank" class="bcard__bank">{{ selectedBank?.name || t.bankWithdrawal.recipientSubtitle }}</text>
          <text class="bcard__lb">{{ c.newAccount }}</text>
          <text class="bcard__no">{{ groupedAccount || "—" }}</text>
          <text class="bcard__ho">{{ state.holder.trim().toUpperCase() || "—" }}</text>
        </view>
        <text v-if="screen === 'details'" class="vh" data-testid="bank-account-routed-notice">{{ userSelectedBank ? bankCopy.reviewHint : c.accountRoutedNotice }}</text>
        <view v-else class="first-head">
          <view class="first-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10h18" /><path d="M5 10v8" /><path d="M9.5 10v8" /><path d="M14.5 10v8" /><path d="M19 10v8" /><path d="M3 21h18" /><path d="m12 3 9 5H3z" /></svg></view>
          <text class="first-title" role="heading" aria-level="2">{{ c.firstTitle }}</text>
          <text class="hint">{{ t.bankWithdrawal.recipientSubtitle }}</text>
        </view>
        <view class="field-block">
        <view class="group">
          <view v-if="userSelectedBank" class="field-row">
            <text class="field-label">{{ bankCopy.bankLabel }}</text>
            <view
              class="field field--select"
              :class="{ 'field--placeholder': !selectedBank, 'field--disabled': fieldsDisabled }"
              role="button"
              :tabindex="fieldsDisabled ? -1 : 0"
              aria-haspopup="dialog"
              :aria-expanded="pickerOpen"
              :aria-disabled="fieldsDisabled"
              :aria-label="`${bankCopy.bankLabel} · ${selectedBank ? selectedBank.name : bankCopy.bankPlaceholder} · ${c.required}`"
              data-testid="bank-select"
              @click="openPicker"
              @keydown.enter.prevent="openPicker"
              @keydown.space.prevent="openPicker"
            >
              <text class="field__value">{{ selectedBank ? selectedBank.name : bankCopy.bankPlaceholder }}</text>
              <NxIcon class="field__chev" name="chevron-right" :size="18" />
            </view>
          </view>
          <view class="field-row">
            <text class="field-label">{{ c.accountLabel }}</text>
            <input v-model="state.account" class="field mono" type="text" inputmode="numeric" maxlength="32" autocomplete="off" required aria-required="true" :disabled="fieldsDisabled" :aria-label="`${c.accountLabel} · ${c.required}`" data-testid="bank-account" />
            <text class="hint field-hint">{{ c.accountHint }}</text>
          </view>
          <!-- @vue-ignore -->
          <view :id="holderFieldId" ref="holderRow" class="field-row" :holder-field="nativeHolderFieldId" :change:holder-field="holderView.bind">
            <text class="field-label">{{ c.holderLabel }}</text>
            <input :value="state.holder" @input="onHolderInput" @blur="onHolderInput" class="field" type="text" maxlength="100" autocomplete="off" required aria-required="true" :disabled="fieldsDisabled" :placeholder="userSelectedBank ? bankCopy.holderPlaceholder : c.holderPlaceholder" placeholder-style="color: var(--v5-ink-4)" :aria-label="`${c.holderLabel} · ${c.required}`" data-testid="bank-holder" />
          </view>
        </view>
        <view class="hint-stack">
          <text v-if="screen === 'first'" class="hint">{{ c.firstNoSms }}</text>
        </view>
        </view>
        <view class="footnote-row"><text>{{ copy.bankFooter }}</text></view>
      </template>
    </view>

    <!-- First binding confirmation: the user must confirm account number and holder before saving. -->
    <view v-if="review" class="review-sheet-root">
      <view class="review-scrim nx-sheet-fade-in" @click="cancelReview" />
      <view class="nx-glass-sheet nx-sheet-slide-up review-sheet" role="dialog" aria-modal="true" :aria-label="c.reviewTitle" data-testid="bank-binding-review">
        <view class="sheet-handle" aria-hidden="true" />
        <view class="sheet-head"><text class="section-title" role="heading" aria-level="2">{{ c.reviewTitle }}</text><text class="hint">{{ userSelectedBank ? bankCopy.reviewHint : c.reviewHint }}</text></view>
        <view class="group group--inset">
          <view v-if="reviewBankName" class="review-row"><text>{{ bankCopy.bankLabel }}</text><text class="strong" data-testid="bank-review-bank">{{ reviewBankName }}</text></view>
          <view class="review-row review-row--code"><text>{{ c.accountLabel }}</text><NxCodeValue class="review-code" full data-testid="bank-review-account" :value="review.account" :label="c.accountLabel" :copyable="false" /></view>
          <view class="review-row"><text>{{ c.holderLabel }}</text><text class="strong" data-testid="bank-review-holder">{{ review.holder }}</text></view>
        </view>
        <text class="hint">{{ c.effectiveNote }}</text>
        <view class="sheet-actions">
          <!-- The same guard drives the look: disabled at 50% with its reason on one line under it, inside the sheet, so a
               screen reader reaches it while the page behind is inert (03 §3.1 禁用, §3.5). -->
          <view class="submit" :class="{ ready: canConfirmBinding }" role="button" tabindex="0" data-testid="bank-bind-confirm" :aria-disabled="!canConfirmBinding" :aria-describedby="reviewReason ? 'bank-review-reason' : undefined" @click="confirmBinding" @keydown.enter.prevent="confirmBinding" @keydown.space.prevent="confirmBinding"><text>{{ c.confirmSave }}</text></view>
          <text v-if="reviewReason" id="bank-review-reason" class="hint sheet-reason" role="status" data-testid="bank-review-reason">{{ reviewReason }}</text>
          <view class="glass-action" role="button" tabindex="0" data-testid="bank-bind-edit" @click="cancelReview" @keydown.enter.prevent="cancelReview" @keydown.space.prevent="cancelReview"><LiquidGlass :radius="24" tone="control" /><text>{{ c.editDetails }}</text></view>
        </view>
      </view>
    </view>

    <BankPickerSheet
      :open="pickerOpen"
      :model-value="state.bankCode"
      :popular="banks.popular"
      :all="banks.all"
      :search="searchBanks"
      @select="selectBank"
      @close="pickerOpen = false"
    />
  </view>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import { dateLocale } from "@/i18n/format";
import { computed, ref, watch, nextTick, onBeforeUnmount, getCurrentInstance } from "vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import BankPickerSheet from "@/components/me/bank-picker-sheet.vue";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { apiClient, apiRuntimeClientOrigin, apiRuntimeConfig } from "@/api/runtime";
import { bankDisplayName, createBankWithdrawalApi } from "@/api/bank-withdrawal-api";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { formatBankDateTime } from "@/lib/bank-date";
import { bankBindingAvailable, createBankBindingForm, validBankRecipient, type BankBindingAction } from "@/lib/bank-binding-form";
import { bankDirectory, searchBankDirectory } from "@/lib/bank-directory";
import { connectBankHolderInput, syncBankHolderInput } from "@/lib/bank-holder-input";
import { bankAccountNotice, userSelectedBankAvailable } from "@/lib/bank-withdrawal-state";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navBack, navReplace, navTo } from "@/lib/route";
import { requireAccountPhone } from "@/lib/require-account-phone";
import { useFinanceReviewCopy } from "@/lib/finance-review-copy";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import EmptyState from "@/components/empty-state.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import { toast } from "@/store/ui";
import { landFocusOnPage, useDialogA11y } from "@/composables/use-dialog-a11y";

const props = defineProps<{ active: boolean; returnTo: string }>();
const t = useT(), c = computed(() => t.value.bankBinding), app = useApp();
const bankCopy = computed(() => t.value.bankSelection);
const copy = useFinanceReviewCopy();
const identity = () => JSON.stringify([app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl]);
const configPageActive = computed(() => props.active && foregroundReadAllowed()
  && apiRuntimeConfig.environment === apiRuntimeClientOrigin.environment && apiRuntimeConfig.baseUrl === apiRuntimeClientOrigin.baseUrl);
const form = createBankBindingForm(createBankWithdrawalApi(apiClient), {
  identity,
  accountKey: () => app.accountKey,
  origin: JSON.stringify([apiRuntimeClientOrigin.environment, apiRuntimeClientOrigin.baseUrl]),
  canAccess: () => configPageActive.value,
});
const state = form.state, now = ref(Date.now());
const holderFieldId = `bank-holder-${getCurrentInstance()?.uid}`;
const holderRow = ref(null);
let nativeHolderFieldId = "";
// #ifdef APP-PLUS
nativeHolderFieldId = holderFieldId;
// #endif
// #ifdef H5
watch(holderRow, (row, _previous, onCleanup) => {
  const element = row && document.getElementById(holderFieldId);
  if (element) onCleanup(connectBankHolderInput(element));
}, { flush: "post" });
// #endif
function onHolderInput(event: Event) {
  const value = (event as unknown as { detail: { value: string } }).detail.value;
  // #ifdef H5
  const field = document.getElementById(holderFieldId)?.querySelector("input");
  if (!field || field.value !== value) return;
  // #endif
  form.setHolder(value);
}
function syncHolderBeforeReview() {
  // #ifdef H5
  const field = document.getElementById(holderFieldId)?.querySelector("input");
  if (field) form.setHolder(syncBankHolderInput(field));
  // #endif
}
const configCoolingDown = computed(() => {
  void now.value; void state.reading;
  return Date.now() < form.configRetryNotBefore();
});
const pendingConfigCoolingDown = computed(() => state.phase === "uncertain" && configCoolingDown.value);
function reloadConfig() {
  if (!configCoolingDown.value) void form.load(true);
}
const waitingForReceiptMatch = () => state.phase === "uncertain" && state.hasReceipt;
useAutoRecovery({
  active: () => configPageActive.value,
  failed: () => !state.busy && state.configRead !== "denied"
    && (state.configRead === "temporary" || state.configRead === "rateLimited" || waitingForReceiptMatch()),
  retry: () => form.load(),
  retryNotBefore: form.configRetryNotBefore,
  pullManagedByPage: true,
  quiet: true,
  repeatMs: 15_000,
  repeatWhile: waitingForReceiptMatch,
});
watch(() => state.phase, (phase, previous) => {
  if (configPageActive.value && phase === "saved" && previous === "uncertain") toast.success(t.value.bankWithdrawal.bound);
});
// The user's own submit or SMS send failed: a toast, and the form keeps its input for the next try from the bottom bar (03 §3.5.1).
const SUBMIT_ERRORS = ["bind", "bankInvalid", "otpSend", "otpInvalid", "otpRateLimited"];
watch(() => state.error, error => {
  if (configPageActive.value && SUBMIT_ERRORS.includes(error)) toast.error(errorMessage.value);
});
const userSelectedBank = computed(() => userSelectedBankAvailable(state.config));
const banks = computed(() => bankDirectory(userSelectedBank.value ? state.config?.banks ?? [] : []));
const searchBanks = (query: string) => searchBankDirectory(banks.value.all, query);
const selectedBank = computed(() => banks.value.all.find(bank => bank.code === state.bankCode) ?? null);
const boundBankName = computed(() => bankDisplayName(state.config?.beneficiary, state.config));
function recipientSnapshot() {
  return { account: state.account.trim(), holder: state.holder.trim(), owner: identity(),
    bankCode: userSelectedBank.value ? state.bankCode : "", bankName: selectedBank.value?.name ?? null };
}
type RecipientSnapshot = ReturnType<typeof recipientSnapshot>;
const review = ref<RecipientSnapshot | null>(null);
const changeReview = ref<RecipientSnapshot | null>(null);
const reviewBankName = computed(() => bankDisplayName(review.value, state.config));
const changeReviewBankName = computed(() => bankDisplayName(changeReview.value, state.config));
function matchesDraft(snapshot: RecipientSnapshot | null): boolean {
  const draft = recipientSnapshot();
  return !!snapshot && snapshot.owner === draft.owner && snapshot.account === draft.account
    && snapshot.holder === draft.holder && snapshot.bankCode === draft.bankCode;
}
// A bound account opens on its overview; changing it is an explicit two-step flow
// (new account, then review + SMS). First binding needs no SMS.
const changing = ref(false);
const changeStep = ref<1 | 2>(1);
const pickerOpen = ref(false);
function openPicker() {
  if (!userSelectedBank.value || fieldsDisabled.value || review.value || changeStep.value !== 1) return;
  if (typeof document !== "undefined") {
    const trigger = document.querySelector<HTMLElement>('[data-testid="bank-select"]');
    if (trigger && document.activeElement !== trigger) trigger.focus({ preventScroll: true });
  }
  pickerOpen.value = true;
}
function selectBank(code: string) {
  if (!review.value && changeStep.value === 1 && !fieldsDisabled.value) form.selectBank(code);
}
const savedAfterChange = ref(false);
const screen = computed(() => {
  if (waitingForReceiptMatch()) return "confirming";
  if (state.phase === "uncertain") return savedAfterChange.value ? "verify" : "first";
  if (state.config) {
    if (state.phase === "saved") return "saved";
    if (!state.config.beneficiary) return "first";
    return changing.value ? (changeStep.value === 1 ? "details" : "verify") : "overview";
  }
  if (state.configRead === "denied" && (state.account || state.holder)) {
    return changing.value ? (changeStep.value === 1 ? "details" : "verify") : "first";
  }
  return state.configRead === "idle" ? "loading" : "load-failed";
});
const withdrawalBlock = computed(() => {
  if (state.configRead !== "ready") return null;
  return state.withdrawalBlock ?? (state.config?.unresolvedIntent ? "bankIntent" : null);
});
// A result for the page (03 §3.4): a denied read (R4), a change blocked by a withdrawal (the overview shows it under the card),
// or binding not offered. An unconfirmed or cooling-down read is not one: it is the blocked action's reason (actionReason).
const bindingNotice = computed(() => {
  if (state.configRead === "denied") {
    // The shared geoPolicy.unavailable ends in a retry prompt for submit toasts; this page shows the result only (agy F04).
    if (state.denial === "unavailable") return c.value.regionUnavailable;
    return state.denial ? t.value.geoPolicy[state.denial] : t.value.rewards.readDenied;
  }
  if (withdrawalBlock.value && screen.value !== "overview") return c.value.lockedReason;
  if (state.config && !bankBindingAvailable(state.config)) {
    return state.config.bankRoutingVerified ? c.value.unsupported : c.value.routingUnverified;
  }
  return "";
});
// Why the blocked main action cannot run, shown above it in the tray (03 §3.1 bottom bar): a denied read or an open withdrawal
// (short, beside the page's own result line, R4), the configuration read not confirmed (R2/R3 exception), or whether a
// withdrawal is still open. Keyed on the state, not on a disabled button, so a re-read or a submit in flight adds no line.
const actionReason = computed(() => {
  // The original binding cannot be re-checked before the Retry-After ends: say so, not a generic unconfirmed read. Not while a
  // denied read holds reads frozen: the cutoff ending alone does not bring the check back then (R4′).
  if (pendingConfigCoolingDown.value && !state.hasReceipt && state.configRead !== "denied") return c.value.retryPaused;
  if (state.configRead === "denied") return c.value.deniedNote;
  if (state.configRead === "temporary" || state.configRead === "rateLimited" || state.configRead === "failed") return c.value.configUnconfirmed;
  if (withdrawalBlock.value) return c.value.lockedNote;
  if (state.configRead === "ready" && state.config && state.config.unresolvedIntent === undefined) return c.value.intentUnknown;
  return "";
});
// The page's own result line for a denied read or a withdrawal block, read after the tray reason (03 §3.1, R4).
const resultId = computed(() => screen.value === "overview" && withdrawalBlock.value ? "bank-binding-locked"
  : bindingNotice.value ? "bank-binding-result" : undefined);
// The SMS button sits on the page: its description is the page result, else the tray reason.
const blockReasonId = computed(() => resultId.value ?? (actionReason.value ? "bank-action-reason" : undefined));
const accountNotice = computed(() => state.config?.beneficiary ? bankAccountNotice(state.config.beneficiary, state.config) : "ready");
const accountStatus = computed(() => !state.config?.beneficiary ? ""
  : accountNotice.value === "bankNeeded" ? bankCopy.value.completeHint : t.value.bankWithdrawal.accountStatus[accountNotice.value]);
// Before a read lands (loading, or the whole-page failure) the header names the page without presuming bound or not.
const headerTitle = computed(() => screen.value === "details" || screen.value === "verify" || (screen.value === "saved" && savedAfterChange.value)
  ? c.value.changeTitle : screen.value === "overview" || screen.value === "loading" || screen.value === "load-failed" ? c.value.overviewTitle : t.value.cards.newTitle);
const rules = computed(() => [userSelectedBank.value ? bankCopy.value.bindingRule : c.value.rule1, c.value.rule2, c.value.rule3, c.value.rule4]);
const fieldsDisabled = computed(() => state.busy || state.phase !== "details" || !bankBindingAvailable(state.config));
const canSubmit = computed(() => {
  void now.value;
  return form.canRetry() || (form.canContinue() && (screen.value !== "verify" || matchesDraft(changeReview.value)));
});
const canSendOtp = computed(() => { void now.value; return matchesDraft(changeReview.value) && form.canSendOtp(); });
const draftValid = computed(() => validBankRecipient(state, state.config));
const canGoNext = computed(() => form.canStartBinding() && draftValid.value);
const canConfirmBinding = computed(() => state.config?.beneficiary === null && canSubmit.value);
// Why the open review sheet's confirm is disabled; none while only a re-read or a submit is in flight (03 §3.1).
// Pull-down is locked while the sheet is open, so the sheet's intent-unknown reason names no pull-down.
const reviewReason = computed(() => canConfirmBinding.value ? ""
  : actionReason.value === c.value.intentUnknown ? c.value.intentUnknownSheet : actionReason.value);
const resendSeconds = computed(() => Math.max(0, Math.ceil((state.resendAt - now.value) / 1000)));
const otpMinutesLeft = computed(() => Math.max(1, Math.ceil((state.otpExpiresAt - now.value) / 60000)));
function sendOtp() { if (canSendOtp.value && requireAccountPhone()) void form.sendOtp(); }
const errorMessage = computed(() => ({
  bind: userSelectedBank.value ? bankCopy.value.bindError : c.value.bindError, bankInvalid: bankCopy.value.bankInvalid,
  otpSend: c.value.otpSendError, otpInvalid: c.value.otpInvalid, otpRateLimited: c.value.otpRateLimited,
}[state.error] || c.value.bindError));
const displayDate = (value: string) => formatBankDateTime(value, dateLocale());
function focusTestId(id: string) {
  void nextTick(() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>(`[data-testid="${id}"]`)?.focus(); });
}
function startChange() {
  if (!state.config?.beneficiary || !form.canStartBinding()) return;
  changing.value = true; changeStep.value = 1;
}
function goVerify() {
  syncHolderBeforeReview();
  if (!canGoNext.value) return;
  changeReview.value = recipientSnapshot();
  changeStep.value = 2;
  focusTestId("bank-send-otp");
}
// Header back walks the change flow one step at a time; outside it, the page goes back.
const headerBack = computed(() => {
  if (state.phase === "uncertain") return () => navBack("/pages/me/me");
  if (state.phase !== "details" || !changing.value) return undefined;
  return () => { if (changeStep.value === 2) changeStep.value = 1; else changing.value = false; };
});
function submitBinding() {
  syncHolderBeforeReview();
  if (!canSubmit.value) return;
  if (state.phase === "uncertain") { void submit(); return; }
  review.value = recipientSnapshot();
  focusTestId("bank-bind-confirm");
}
// Step 2 shows the new account next to the SMS code, so submitting it is the routing confirmation.
function submitChange() {
  if (!canSubmit.value) return;
  savedAfterChange.value = true;
  void submit(state.phase !== "uncertain");
}
async function submit(accountRoutingConfirmed = false) {
  if (await form.submit(accountRoutingConfirmed)) await form.load();
}
// Grouped preview of the new account number on the change card ("0123 4567 8899").
const groupedAccount = computed(() => state.account.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 "));
function dots(masked: string): string { return masked.replace(/^[*•]+/, "•••• "); }
// Each screen's main action, rendered by the page in its fixed bottom bar (DS-30); same test ids as before.
// note: the blocked action's reason, shown above it in the tray (03 §3.1 bottom bar, 04 §4.0); describedBy: where its reason is.
const primaryAction = computed<BankBindingAction | null>(() => {
  const action = mainAction();
  if (!action || action.enabled) return action;
  // Change step 2 with nothing else in the way waits only on the SMS code: that next step is the grey 确认更换's reason
  // (03 §3.1). Not while a re-read or the submit runs (canStartBinding is false then).
  const otpPending = screen.value === "verify" && state.phase === "details" && form.canStartBinding() && !form.canContinue();
  const note = actionReason.value || (otpPending ? c.value.otpRequired : "");
  const describedBy = [note ? "bank-action-reason" : "", resultId.value ?? ""].filter(Boolean).join(" ") || undefined;
  return { ...action, note: note || undefined, describedBy };
});
function mainAction(): BankBindingAction | null {
  if (state.phase === "uncertain" && state.hasReceipt) return null;
  const loading = t.value.bankWithdrawal.loading;
  if (screen.value === "overview" && state.config?.beneficiary) {
    if (!bankBindingAvailable(state.config)) return null;
    // The action keeps its name, greyed, with its reason above it in the tray (03 §3.1, §3.4).
    return { testid: "bank-change", label: c.value.changeAccount, enabled: form.canStartBinding(), run: startChange };
  }
  // 填写完整信息 only while the details are incomplete; a complete form blocked by its read keeps the action's name.
  if (screen.value === "details") return { testid: "bank-change-next", label: draftValid.value ? c.value.next : t.value.cards.formSubmitDisabled, enabled: canGoNext.value, run: goVerify };
  if (screen.value === "verify") return { testid: "bank-bind-continue", label: state.busy ? loading : state.phase === "uncertain" ? c.value.retryOriginal : c.value.confirmChange, enabled: canSubmit.value, run: submitChange };
  // Binding is not offered: the page states it and there is nothing to submit (03 §3.4).
  if (screen.value === "first" && state.phase !== "uncertain" && state.config && !bankBindingAvailable(state.config)) return null;
  if (screen.value === "first") return { testid: "bank-bind-continue", label: state.busy ? loading : state.phase === "uncertain" ? c.value.retryOriginal : canSubmit.value || draftValid.value ? c.value.continue : t.value.cards.formSubmitDisabled, enabled: canSubmit.value, run: submitBinding };
  return null;
}
defineExpose({ primaryAction, pendingConfigCoolingDown });
function cancelReview() { review.value = null; focusTestId("bank-bind-continue"); }
useDialogA11y(computed(() => review.value !== null), ".review-sheet-root", cancelReview);
function confirmBinding() {
  const checked = review.value;
  if (!checked || !canConfirmBinding.value) return;
  review.value = null;
  if (!matchesDraft(checked) || !form.canContinue()) return;
  savedAfterChange.value = false;
  void submit(true);
}
watch(() => state.configRead, read => { if (read === "denied") review.value = null; });
// A denied read withdraws the shown account: the card, and its change action in the page's bottom bar (R4). Focus that sat
// on withdrawn content, or was already on <body> (a pull-down drag can take it there first), lands on the page's result
// (03 §3.5). Focus on a control still on the page stays, and a dialog hands its own focus back (useDialogA11y).
// Runs at the transition, while the form still holds the config it clears right after, so a cold denial (nothing
// withdrawn) leaves focus alone.
watch(() => state.configRead === "denied", denied => {
  if (!denied || !state.config || typeof document === "undefined" || document.activeElement?.closest("[aria-modal='true']")) return;
  void nextTick(() => {
    const active = document.activeElement;
    if (document.hidden || (active && active !== document.body)) return;
    const result = document.querySelector<HTMLElement>("#bank-binding-result");
    if (result) result.focus(); else landFocusOnPage();
  });
}, { flush: "sync" });
// A re-read that no longer allows a first binding (routing not verified, or an account is now bound) voids the open review:
// close it and put focus on the page's visible result, the result line or the bound account (03 §3.5).
watch(() => review.value !== null && state.configRead === "ready" && !!state.config
  && (state.config.beneficiary !== null || !bankBindingAvailable(state.config)), voided => {
  if (!voided) return;
  review.value = null;
  const target = state.config?.beneficiary ? ".bcard[role='group']" : "#bank-binding-result";
  // After the dialog's own focus return (scheduled on the next tick), so the result keeps focus.
  void nextTick(() => setTimeout(() => { if (typeof document !== "undefined") document.querySelector<HTMLElement>(target)?.focus(); }, 0));
});
watch(() => state.phase, phase => {
  if (phase === "saved") focusTestId("bank-bind-done");
});
function reset() {
  pickerOpen.value = false;
  review.value = null;
  changeReview.value = null;
  changing.value = false; changeStep.value = 1; savedAfterChange.value = false;
  form.reset();
}
watch([fieldsDisabled, screen], ([disabled, currentScreen]) => {
  if (disabled || (currentScreen !== "first" && currentScreen !== "details")) pickerOpen.value = false;
});
watch([identity, () => props.active], ([owner, active], [previous]) => {
  if (owner !== previous || !active) reset();
}, { flush: "sync" });
watch(configPageActive, active => { if (!active) form.stopReading(); }, { flush: "sync" });
watch([configPageActive, identity], ([active], _previous, onCleanup) => {
  if (!active) return;
  now.value = Date.now();
  const timer = setInterval(() => { now.value = Date.now(); }, 1000);
  const release = registerActivePageRefresh(async () => {
    if (await form.load(true) === false) throw new Error("BANK_CONFIG_REFRESH_FAILED");
  }, "pages/me/wallet-cards-new");
  onCleanup(() => { clearInterval(timer); release(); });
  void form.load(true);
}, { immediate: true });
onBeforeUnmount(reset);
function done() { void navReplace(props.returnTo === "/pages/me/wallet-cards" ? "/pages/me/me" : props.returnTo); }
function goWithdraw() {
  if (configPageActive.value) void navTo("/pages/me/wallet-withdraw-method");
}
function viewWithdrawalProgress() {
  if (withdrawalBlock.value === "inFlight") void navTo("/pages/me/wallet-withdraw-tracking");
  else if (withdrawalBlock.value === "bankIntent") void navTo("/pages/me/wallet-withdraw-bank");
}
</script>

<script module="holderView" lang="renderjs">
import { bankHolderInputView } from "@/lib/bank-holder-input";
// @ts-expect-error vue-tsc treats the uni renderjs block as a second normal script.
export default bankHolderInputView;
</script>

<style scoped>
.bank-binding { color: var(--v5-ink); }
.binding-body { display: flex; flex-direction: column; gap: 16px; padding: 0 16px 28px; }
/* Standalone notes share the 4px inset of section titles. */
.binding-body > .hint, .field-block > .hint, .hint-stack { padding: 0 4px; }
.hint-stack { display: flex; flex-direction: column; }
.hint { display: block; color: var(--v5-ink-3); font: 400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); overflow-wrap: break-word; }
.warn-text { color: var(--v5-warning-ink); }
/* Account numbers and codes are read character by character (01 §1.2). */
.mono { font-family: var(--font-jet-mono); font-variant-numeric: tabular-nums; letter-spacing: .03em; }
/* A blocking result line on the page floor: 16px warning icon, warning ink, description role (01 §1.1.1, 10.1). */
.notice-line { display: flex; align-items: flex-start; gap: 8px; padding: 0 4px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.notice-line__icon { flex: none; margin-top: 2px; }
.notice-link { display: flex; width: max-content; margin: 8px 0 0 28px; }
.binding-pending { margin-bottom: 20px; }
.status-line { display: block; margin-top: 4px; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); text-align: center; overflow-wrap: break-word; }
/* Current account */
.account-card { display: flex; flex-direction: column; gap: 12px; padding: var(--ui-space-inset-hero); border: 1px solid var(--v5-border); border-radius: var(--ui-radius-surface); background: var(--v5-surface); }
.account-head { display: flex; align-items: center; gap: 12px; }
.account-icon, .first-icon { display: grid; place-items: center; flex: none; color: var(--v5-brand); background: color-mix(in srgb, var(--v5-brand) 16%, transparent); }
.account-icon { width: 36px; height: 36px; border-radius: 12px; }
.account-title { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-title { font: var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5); }
.account-number { display: flex; flex-direction: column; gap: 4px; padding-top: 12px; border-top: 1px solid var(--v5-border); }
.account-masked { font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: .06em; }
.rules { display: flex; flex-direction: column; gap: 4px; margin-top: 16px; padding: 0 4px; }
.rules-title { font: 500 13px/18px var(--font-v5); color: var(--v5-ink); margin-bottom: 4px; }
.rule { padding-left: 14px; position: relative; }
.rule::before { content: "•"; position: absolute; left: 2px; }
/* Text link to the next layer (03 §3.9): text-link role, secondary ink, trailing chevron. */
.link-row { display: flex; align-items: center; justify-content: space-between; min-height: 44px; padding: 0 4px; color: var(--v5-ink-3); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
/* Steps and sections */
.steps { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.step { padding-top: 9px; border-top: 3px solid var(--v5-surface-3); color: var(--v5-ink-3); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); }
.step--on { border-top-color: var(--v5-brand); color: var(--v5-brand); }
.section-head { display: flex; flex-direction: column; gap: 4px; padding: 4px 4px 0; }
.section-head .hint, .first-head .hint, .sheet-head .hint { font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.section-title { font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.first-head { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px 16px 8px; text-align: center; }
.first-icon { width: 56px; height: 56px; border-radius: 18px; }
.first-title { font: var(--ui-type-hero-title-weight, 600) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5); }
/* Grouped fields and review rows */
.field-block { display: flex; flex-direction: column; gap: 8px; }
.group { border-radius: var(--ui-radius-surface); border: 1px solid var(--v5-border); background: var(--v5-surface); overflow: hidden; }
.group--inset { border: 0; background: var(--v5-surface-2); }
.field-row { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 16px; border-bottom: 1px solid var(--v5-border); }
.field-row:last-child { border-bottom: 0; }
/* At least 72px so zh labels align; longer en/vi labels keep one line. */
.field-label { flex: none; min-width: 72px; max-width: 45%; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.field { flex: 1; min-width: 0; box-sizing: border-box; height: 44px; min-height: 44px; padding: 0; background: transparent; border: 0; font-size: var(--ui-type-input); line-height: var(--ui-type-input-lh); color: var(--v5-ink); }
/* Brand glass S (03 §3.1): frosted material with a 14% brand fill. */
.otp-send { --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent); --ui-button-ink: var(--v5-brand); position: relative; flex: none; display: inline-flex; align-items: center; height: 32px; padding: 0 12px; box-sizing: border-box; border-radius: 999px; font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); white-space: nowrap; }
/* S is 32 visible; the hit area reaches 44 (03 §3.1). */
.otp-send::before { content: ""; position: absolute; inset: -6px 0; }
.otp-send[aria-disabled="true"] { opacity: .5; }
.review-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 16px; border-bottom: 1px solid var(--v5-border); color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.review-row:last-child { border-bottom: 0; }
/* The holder name gives way first and wraps; the label keeps its own width (up to 60% of the row) so it stays on one line beside a long name. */
.review-row:not(.review-row--code) > text:first-child { flex: none; max-width: 100%; }
.review-row > text:last-child { min-width: 0; }
/* The value column always fits its longest word (03 §3.6.1: a word breaks only when it is wider than the whole line):
   min-width:auto is the item's min-content, capped by max-width:100% so a single over-long word still wraps.
   When label + that word do not fit, the value drops to its own line, right-aligned, and the label stays on one line. */
.review-row:not(.review-row--code) { flex-wrap: wrap; row-gap: 4px; padding-block: 10px; }
.review-row:not(.review-row--code) > text:last-child { flex: 1 1 0; min-width: auto; max-width: 100%; text-align: right; }
/* The new account is checked digit by digit: its own full line under the label, wrapping evenly (03 §3.6.1). */
.review-row--code { flex-direction: column; align-items: stretch; justify-content: center; gap: 4px; padding-block: 12px; }
.review-row:has(+ .review-row--old) { border-bottom: 0; }
.review-row--old { border-top: 1px dashed var(--v5-border-strong); background: var(--v5-surface-2); }
.review-code { color: var(--v5-ink); font-size: var(--ui-type-body); line-height: var(--ui-type-body-lh); font-weight: 500; letter-spacing: .03em; }
.strong { color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); text-align: right; }
.muted { color: var(--v5-ink-3); }
.group-link { display: flex; align-items: center; justify-content: center; min-height: 44px; color: var(--v5-brand); font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); }
/* Actions */
/* Primary L (03 §3.1); disabled is the same button at 50%. */
.submit { display: flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 48px; padding: 8px 20px; border-radius: 999px; background: var(--v5-brand); color: var(--v5-on-brand); font: var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5); text-align: center; opacity: .5; }
.submit.ready { opacity: 1; cursor: pointer; }
.submit.ready:active { transform: scale(.98); }
/* Neutral glass L (03 §3.1). */
.glass-action { position: relative; isolation: isolate; display: grid; place-items: center; min-height: 48px; border-radius: 24px; color: var(--v5-ink); font: var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5); cursor: pointer; }
.glass-action[aria-disabled="true"], .glass-action.is-locked { opacity: .5; cursor: default; }
.glass-action > text { position: relative; z-index: 1; }
.footnote { padding: 0 4px; }
.footnote-row { display: flex; gap: 8px; padding: 0 4px; color: var(--v5-ink-3); font: 400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
.footnote-row svg { flex: none; margin-top: 2px; }
.field-hint { margin-top: -2px; padding: 0 4px; }
.field-block + .footnote-row { margin-top: -8px; }
/* Saved */
.binding-done { display: flex; flex-direction: column; align-items: center; gap: 12px; padding-top: 48px; text-align: center; }
.done-notes { display: flex; flex-direction: column; padding: 0 16px; }
.done-icon { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 999px; background: color-mix(in srgb, var(--v5-brand) 16%, transparent); color: var(--v5-brand); }
.done-title { font: 600 var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5); }
.done-recipient { display: flex; flex-direction: column; align-items: center; gap: var(--v5-space-1); }
.done-bank { color: var(--v5-ink); font: var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5); }
.done-account { font-size: var(--ui-type-card-figure); line-height: var(--ui-type-card-figure-lh); font-weight: var(--ui-type-card-figure-weight); letter-spacing: .06em; }
.done-actions { align-self: stretch; display: flex; flex-direction: column; gap: 8px; margin-top: 24px; }
/* First-binding review sheet */
.review-sheet-root { position: fixed; inset: 0; z-index: 790; display: flex; align-items: flex-end; }
.review-scrim { position: absolute; inset: 0; background: var(--v5-bg-color-mask); }
.review-sheet { position: relative; width: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; padding: 8px 16px var(--nx-overlay-bottom); border-radius: 28px 28px 0 0; }
.sheet-handle { width: 36px; height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 18%, transparent); align-self: center; }
.sheet-head { display: flex; flex-direction: column; gap: 4px; padding: 4px 4px 0; }
.sheet-actions { display: flex; flex-direction: column; gap: 8px; }
/* The disabled confirm's reason: one auxiliary line right under it (03 §3.1 禁用). */
.sheet-reason { margin-top: -4px; padding: 0 4px; text-align: center; }
[aria-disabled="true"] { cursor: default; }
/* P-52 bank account: physical bank card, numbered rules, change step track + live preview, fields as wells. */
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.binding-body { padding-top: 3px; }
.bcard { position: relative; display: flex; flex-direction: column; height: 208px; padding: 20px; box-sizing: border-box; overflow: hidden; border-radius: var(--ui-radius-surface); color: color-mix(in srgb, white 96%, transparent);
  --bcard-ok: #9EDC1D; --bcard-warn: #FFCB4D;
  background: radial-gradient(120% 90% at 0% 0%, rgba(255,255,255,.09), transparent 55%), linear-gradient(150deg, #2B2E35, #17191D 55%, #0F1013);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), inset 0 8px 12px -10px rgba(255,255,255,.35), inset 0 -12px 18px -14px rgba(0,0,0,.6), 0 16px 36px rgba(0,0,0,.40); }
/* The card stays dark in both themes; on a light page a lighter, cooler drop shadow keeps it from looking heavy. */
[data-theme="light"] .bcard { box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), inset 0 8px 12px -10px rgba(255,255,255,.35), inset 0 -12px 18px -14px rgba(0,0,0,.6), 0 2px 4px rgba(15,17,22,.10), 0 18px 32px -14px rgba(15,17,22,.40); }
.bcard::before { content: ""; position: absolute; right: -70px; top: -90px; width: 300px; height: 300px; border-radius: 50%; background: repeating-radial-gradient(circle, rgba(255,255,255,.07) 0 1px, transparent 1px 9px); -webkit-mask-image: radial-gradient(circle, #000 0 30%, transparent 71%); mask-image: radial-gradient(circle, #000 0 30%, transparent 71%); pointer-events: none; }
.bcard::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 35%, rgba(255,255,255,.16) 50%, transparent 65%); transform: translateX(-110%); animation: bcard-sweep 1200ms 480ms cubic-bezier(.4,0,.2,1) both; pointer-events: none; }
@keyframes bcard-sweep { to { transform: translateX(110%); } }
.bcard--preview { height: 160px; padding: 18px 20px; justify-content: flex-start; }
.bcard--preview .bcard__no { margin-top: auto; font-size: 24px; line-height: 30px; }
.bcard--preview .bcard__ho { font-family: var(--font-metric); }
.bcard--preview::before { right: -70px; top: -90px; width: 280px; height: 280px; }
.bcard--preview::after { inset: 0; transform: none; animation: none; border-radius: inherit; padding: 1.5px; background: conic-gradient(from 120deg, transparent 0 50%, color-mix(in srgb, var(--v5-brand) 80%, transparent) 72%, transparent 94%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }
.bcard__top { position: relative; display: flex; align-items: center; gap: 10px; }
.bcard__bk { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: rgba(255,255,255,.10); box-shadow: inset 0 1px 0 rgba(255,255,255,.12); }
.bcard__nm { flex: 1; min-width: 0; overflow-wrap: break-word; color: color-mix(in srgb, white 72%, transparent); font: 400 13px/18px var(--font-v5); }
.bcard__nm--bank { color: color-mix(in srgb, white 94%, transparent); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.bcard__bank { position: relative; display: block; margin-bottom: 4px; color: color-mix(in srgb, white 88%, transparent); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
/* The card's NxTag (03 §3.8) in the card-face colours, not the theme's (04.4): available green, otherwise amber; 14% fill,
   24% ring. Size, padding and type stay NxTag's. */
.bcard .bcard__tag { --bcard-tag: var(--bcard-ok); background: color-mix(in srgb, var(--bcard-tag) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bcard-tag) 24%, transparent); color: var(--bcard-tag); }
.bcard .bcard__tag.nx-tag--warning { --bcard-tag: var(--bcard-warn); }
.bcard__bot { position: relative; display: flex; flex-direction: column; margin-top: auto; }
.bcard__lb { position: relative; display: block; padding-top: 2px; color: color-mix(in srgb, white 55%, transparent); font: 400 12px/16px var(--font-v5); }
.bcard__no { position: relative; display: block; margin-top: 4px; font: 500 26px/32px var(--font-metric); letter-spacing: .08em; text-shadow: 0 1px 0 rgba(0,0,0,.45); }
.bcard__eff { display: block; margin-top: 6px; color: color-mix(in srgb, white 55%, transparent); font: 400 12px/16px var(--font-metric); }
.bcard__ho { position: relative; display: block; margin-top: 6px; color: color-mix(in srgb, white 72%, transparent); font: 500 13px/18px var(--font-v5); letter-spacing: .06em; }
.sec-title { display: block; margin: 16px 4px -4px; color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
.rules-card { padding: 4px 16px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.rule-item { display: flex; align-items: flex-start; gap: 12px; padding: 12px 0; }
.rule-item + .rule-item { border-top: 1px solid var(--v5-border); }
.rule-num { flex: none; display: grid; place-items: center; width: 24px; height: 24px; margin-top: -1px; border-radius: 50%; background: var(--v5-brand-soft); color: var(--v5-brand); font: 500 12px/1 var(--font-metric); }
.rule-text { color: var(--v5-ink-2); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.steps2 { display: flex; align-items: center; gap: 10px; margin: -4px 4px 0; }
.steps2__on { display: inline-flex; align-items: center; gap: 8px; color: var(--v5-brand); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); }
.steps2__i { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--v5-brand); color: var(--v5-on-brand); font: 500 var(--ui-type-meta)/1 var(--font-metric); }
.steps2__ln { flex: 1; height: 2px; border-radius: 2px; background: var(--v5-surface-3); }
.steps2__off { width: 10px; height: 10px; border-radius: 50%; background: var(--v5-ink-4); }
/* Change/first form: label above, input in a recessed well (the .field height contract stays 44px inside). */
.field-block .group { border: 0; background: transparent; overflow: visible; }
.field-block .field-row { flex-direction: column; align-items: stretch; gap: 8px; min-height: 0; padding: 0; margin-top: 16px; border-bottom: 0; }
.field-block .field-row:first-child { margin-top: 0; }
.field-block .field-label { min-width: 0; max-width: none; padding: 3px 4px 0; font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* SMS code: the field and 获取验证码 (brand glass S) share the row, the button at its end; when both cannot fit, the
   button takes the next line, right-aligned, and never wraps its words (03 §3.1 S, §3.6.1). */
.field-block .field-row--otp { flex-direction: row; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 8px; }
.field-block .field-row--otp > .field-label { flex: 1 1 100%; }
.field-block .field-row--otp > .field { flex: 1 1 160px; min-width: 0; }
.field-block .field-row--otp > .otp-send { margin-left: auto; }
.field-block .field-row > .field { display: flex; align-items: center; min-height: 52px; height: 52px; padding: 0 14px; border-radius: 14px; background: color-mix(in srgb, var(--v5-ink) 4%, transparent); box-shadow: inset 0 2px 8px rgba(0,0,0,.45), inset 0 0 0 1px var(--v5-border); font: 500 16px/24px var(--font-v5); }
[data-theme="light"] .field-block .field-row > .field { box-shadow: inset 0 1px 4px rgba(20,16,8,.10), inset 0 0 0 1px var(--v5-border); }
.field-block .field-row > .field.mono { font-family: var(--font-metric); letter-spacing: .04em; }
.field-block .field-row > .field--select { justify-content: space-between; gap: var(--v5-space-2); cursor: pointer; }
.field-block .field-row > .field--select:not(.field--disabled):active { opacity: .72; }
.field-block .field-row > .field--select:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.field-block .field-row > .field--placeholder { color: var(--v5-ink-4); font-weight: 400; }
.field-block .field-row > .field--disabled { opacity: .5; cursor: default; }
.field__value { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.field__chev { flex: none; color: var(--v5-ink-4); }
/* First config read (03 §3.4): still blocks at the bound overview's sizes (card 208, rules title, four rules), no shimmer. */
.first-read { display: flex; flex-direction: column; }
.first-read__card { display: flex; flex-direction: column; justify-content: space-between; height: 208px; padding: 20px; box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.first-read__top, .first-read__bot { display: flex; align-items: center; gap: 10px; }
.first-read__bot { flex-direction: column; align-items: flex-start; gap: 8px; }
.first-read__dot { flex: none; width: 36px; height: 36px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.first-read__bar { height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.first-read__bar--name { width: 40%; }
.first-read__bar--tag { width: 56px; height: 24px; margin-left: auto; border-radius: 999px; }
.first-read__bar--label { width: 24%; }
.first-read__bar--no { width: 62%; height: 28px; border-radius: 8px; }
.first-read__bar--eff { width: 44%; }
.first-read__bar--sec { width: 32%; height: 18px; margin: 34px 4px 0; border-radius: 8px; }
.first-read__rules { margin-top: 15px; padding: 4px 16px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.first-read__rule { display: flex; align-items: center; gap: 12px; height: 64px; }
.first-read__rule + .first-read__rule { border-top: 1px solid var(--v5-border); }
.first-read__num { flex: none; width: 24px; height: 24px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.first-read__bar--rule { flex: 1; max-width: 72%; }
@media (prefers-reduced-motion: reduce) { .bcard::after { animation: none; opacity: 0; } }
</style>
