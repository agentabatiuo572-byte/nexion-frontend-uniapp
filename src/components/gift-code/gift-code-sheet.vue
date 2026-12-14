<!--
  GiftCodeSheet — full gift-code redemption overlay matching claim.html & claim-copy.md.
  Driven by `state` + data props (`code`, `rejection`, `result`) so the wiring pass controls all API / idempotency /
  recovery logic and in-flight close guards cleanly:
    - form: compact NxSheet with 24-char grouped GiftCodeInput, inline field errors, NxHintRow status/lock/pause/account
      hints, and toast rejections (limit_reached, already_claimed_by_self, trial_unavailable).
    - submitting: locked input, disabled close button, busy spinner on primary CTA (in-flight close guard via `beforeClose`).
    - unconfirmed: locked input, closeable sheet, pending NxHintRow explaining idempotent retry, enabled "Retry" CTA.
    - result: result-variant NxSheet with single NxResultHead, reward group, and "Done" CTA in body.
    - slot-full: centered NxNoticeDialog with device icon, "Manage devices →" primary CTA, and "Cancel" secondary exit.
-->
<template>
  <NxSheet
    :open="sheetOpen"
    :title="sheetTitle"
    :variant="sheetVariant"
    :close-disabled="isCloseDisabled"
    :before-close="beforeClose"
    :initial-focus="sheetInitialFocus"
    @close="onSheetClose"
  >
    <GiftCodeResult
      v-if="state === 'result'"
      ref="resultRef"
      :result="result"
      @open-device="(device) => emit('open-device', device)"
      @done="emit('done')"
    />

    <view v-else class="gc-sheet__form">
      <GiftCodeInput
        :model-value="code"
        :label="t.giftCode.dialogTitle"
        :placeholder="t.giftCode.inputPlaceholder"
        :paste-label="t.giftCode.paste"
        :clear-label="t.giftCode.clearAria"
        :error="hasFieldErrorBorder"
        :error-text="inlineErrorText"
        :locked="isInputLocked"
        :focus="inputFocus && state === 'form'"
        @update:model-value="onCodeUpdate"
        @paste="emit('paste')"
        @clear="emit('clear')"
        @submit="onInputSubmit"
      />

      <NxHintRow
        v-if="hintRowConfig"
        id="gift-code-hint"
        class="gc-sheet__hint"
        :tone="hintRowConfig.tone"
        :icon="hintRowConfig.icon"
        :title="hintRowConfig.title"
        :text="hintRowConfig.text"
        :subtext="hintRowConfig.subtext"
        :action-label="hintRowConfig.actionLabel"
        action-icon="chevron-right"
        action-variant="link"
        live
        @action="emit('contact-support')"
      >
        <text v-if="hintRowConfig.timedLock" class="gc-sheet__hint-inline">{{ lockedParts.before }}<text class="gc-sheet__hint-time">{{ lockedTimeText }}</text>{{ lockedParts.after }}</text>
      </NxHintRow>

      <NxButton
        class="gc-sheet__cta"
        variant="primary"
        size="large"
        :label="primaryLabel"
        :busy="state === 'submitting'"
        :busy-label="t.giftCode.processing"
        :disabled="isPrimaryDisabled"
        :aria-describedby="isSubmitBlockedByHint ? 'gift-code-hint' : undefined"
        @click="onPrimaryClick"
      />
    </view>
  </NxSheet>

  <NxNoticeDialog
    :open="open && state === 'slot-full'"
    icon="device"
    tone="warning"
    :title="t.giftCode.slotFullTitle"
    :body="t.giftCode.slotFullBody"
    :primary="t.giftCode.slotFullManage"
    primary-icon="arrow-right"
    :secondary="t.ui.cancel"
    focus-title
    @primary="emit('manage-devices')"
    @secondary="emit('cancel-slot-full')"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxHintRow, { type NxHintRowTone } from "@/components/ui/nx-hint-row.vue";
import type { NxIconName } from "@/components/ui/nx-icon.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxSheet, { type NxSheetCloseReason } from "@/components/ui/nx-sheet.vue";
import { useT } from "@/i18n/use-t";
import { toast } from "@/store/ui";
import GiftCodeInput from "./gift-code-input.vue";
import GiftCodeResult from "./gift-code-result.vue";
import {
  formatGiftLockedTime,
  GIFT_CODE_INLINE_ERROR_KINDS,
  GIFT_CODE_TOAST_REJECTION_KINDS,
  normalizeGiftCode,
  splitTemplatePlaceholder,
  type GiftCodeClaimResult,
  type GiftCodeRejection,
  type GiftCodeRewardDevice,
  type GiftCodeSheetState,
} from "./types";

const props = withDefaults(defineProps<{
  open: boolean;
  /** Sheet state driving all flows: form / submitting / unconfirmed / result / slot-full. */
  state?: GiftCodeSheetState;
  /** Current gift-code string (normalized on edit). */
  code?: string;
  /** Active rejection shown in `form` state (inline error, hint row, or toast). */
  rejection?: GiftCodeRejection | null;
  /** Success payload shown in `result` state. */
  result?: GiftCodeClaimResult | null;
  /** Reserved for App-Plus native keyboard auto-focus wiring on `<input :focus="...">`. */
  inputFocus?: boolean;
  /** Optional close button disable override (submitting state also disables close automatically). */
  closeDisabled?: boolean;
  /** Optional close guard forwarded to NxSheet (wiring pass blocks closing while submitting). */
  beforeClose?: (reason: NxSheetCloseReason) => boolean | void;
  /** Automatically dispatch global `toast.warn` when a toast-only rejection is supplied while open. */
  autoToast?: boolean;
}>(), {
  state: "form",
  code: "",
  rejection: null,
  result: null,
  inputFocus: false,
  closeDisabled: false,
  autoToast: true,
});

const emit = defineEmits<{
  (event: "close", reason?: NxSheetCloseReason): void;
  (event: "update:code", value: string): void;
  (event: "paste"): void;
  (event: "clear"): void;
  (event: "submit", normalizedCode: string): void;
  (event: "retry"): void;
  (event: "done"): void;
  (event: "contact-support"): void;
  (event: "manage-devices"): void;
  (event: "cancel-slot-full"): void;
  (event: "open-device", device: GiftCodeRewardDevice): void;
}>();

const t = useT();
const resultRef = ref<InstanceType<typeof GiftCodeResult> | null>(null);

function focusResultTarget(): boolean {
  return resultRef.value?.focusReturnTarget() ?? false;
}

defineExpose({ focusResultTarget });

const sheetOpen = computed(() => props.open && props.state !== "slot-full");
const sheetVariant = computed<"compact" | "result">(() => (props.state === "result" ? "result" : "compact"));
const sheetTitle = computed(() =>
  props.state === "result" ? t.value.giftCode.resultTitle : t.value.giftCode.dialogTitle,
);
const isInputLocked = computed(() => props.state === "submitting" || props.state === "unconfirmed");
const isCloseDisabled = computed(() => props.closeDisabled || props.state === "submitting");
const sheetInitialFocus = computed<"first-input" | "default">(() =>
  props.state === "form" && !props.rejection ? "first-input" : "default",
);

const normalizedCode = computed(() => normalizeGiftCode(props.code));
const activeRejection = computed(() => (props.state === "form" ? props.rejection : null));

const inlineErrorText = computed(() => {
  const kind = activeRejection.value?.kind;
  if (!kind || !GIFT_CODE_INLINE_ERROR_KINDS.has(kind)) return "";
  switch (kind) {
    case "invalid_format": return t.value.giftCode.errInvalidFormat;
    case "not_found": return t.value.giftCode.errNotFound;
    case "already_claimed": return t.value.giftCode.errAlreadyRedeemed;
    case "expired": return t.value.giftCode.errExpired;
    case "voided": return t.value.giftCode.errVoided;
    case "not_active": return t.value.giftCode.errNotActive;
    default: return "";
  }
});

// Red border on the 6 code errors AND on 10th wrong attempt (`lock10`, claim.html rej-lock10).
const hasFieldErrorBorder = computed(() => {
  const kind = activeRejection.value?.kind;
  if (!kind) return false;
  return GIFT_CODE_INLINE_ERROR_KINDS.has(kind) || kind === "lock10";
});

const lockedTimeText = computed(() => formatGiftLockedTime(activeRejection.value?.lockedUntil));
const lockedParts = computed(() => splitTemplatePlaceholder(t.value.giftCode.errLocked, "{time}"));

interface HintRowConfig {
  tone: NxHintRowTone;
  icon?: NxIconName;
  title?: string;
  text?: string;
  subtext?: string;
  actionLabel?: string;
  timedLock?: boolean;
}

const hintRowConfig = computed<HintRowConfig | null>(() => {
  if (props.state === "unconfirmed") {
    return {
      tone: "pending",
      icon: "hint-warn",
      title: t.value.giftCode.unconfirmedStatus,
      subtext: t.value.giftCode.unconfirmedNote,
    };
  }
  const kind = activeRejection.value?.kind;
  if (!kind) return null;
  if (kind === "lock10" || kind === "locked") {
    return { tone: "locked", timedLock: true };
  }
  if (kind === "locked_past") {
    return { tone: "locked", text: t.value.giftCode.errLockedAtThatTime };
  }
  if (kind === "paused") {
    return { tone: "warning", text: t.value.giftCode.errPaused };
  }
  if (kind === "account_ineligible") {
    return {
      tone: "warning",
      text: t.value.giftCode.errAccountIneligible,
      actionLabel: t.value.help.contactSupport,
    };
  }
  return null;
});

const isSubmitBlockedByHint = computed(() => {
  const kind = activeRejection.value?.kind;
  return kind === "lock10" || kind === "locked" || kind === "account_ineligible";
});

const primaryLabel = computed(() =>
  props.state === "unconfirmed" ? t.value.ui.retry : t.value.giftCode.redeem,
);

const isPrimaryDisabled = computed(() => {
  if (props.state === "submitting" || props.state === "unconfirmed") return false;
  if (isSubmitBlockedByHint.value) return true;
  return normalizedCode.value.length === 0;
});

let lastToastedRejection: GiftCodeRejection | null = null;
let lastToastedSeq: number | undefined;
watch(
  [() => props.open, () => props.state, () => props.rejection],
  ([isOpen, curState, rej]) => {
    if (!props.autoToast || !isOpen || curState !== "form" || !rej) return;
    if (!GIFT_CODE_TOAST_REJECTION_KINDS.has(rej.kind)) return;
    if (rej === lastToastedRejection && rej.seq === lastToastedSeq) return;
    lastToastedRejection = rej;
    lastToastedSeq = rej.seq;
    if (rej.kind === "limit_reached") {
      toast.warn(t.value.giftCode.errLimitReached);
    } else if (rej.kind === "already_claimed_by_self") {
      toast.warn(t.value.giftCode.errRedeemedBySelf);
    } else if (rej.kind === "trial_unavailable") {
      toast.warn(t.value.giftCode.errTrialUnavailableTitle, t.value.giftCode.errTrialUnavailableBody);
    }
  },
  { immediate: true },
);

function onSheetClose(reason: NxSheetCloseReason) {
  emit("close", reason);
}

function onCodeUpdate(value: string) {
  emit("update:code", value);
}

function onInputSubmit() {
  if (props.state !== "form" || isPrimaryDisabled.value || normalizedCode.value.length === 0) return;
  emit("submit", normalizedCode.value);
}

function onPrimaryClick() {
  if (props.state === "submitting") return;
  if (props.state === "unconfirmed") {
    emit("retry");
    return;
  }
  if (isPrimaryDisabled.value || normalizedCode.value.length === 0) return;
  emit("submit", normalizedCode.value);
}
</script>

<style scoped>
.gc-sheet__form {
  display: flex;
  flex-direction: column;
}
.gc-sheet__hint {
  margin-top: var(--v5-space-4);
}
.gc-sheet__hint-inline {
  display: block;
  color: var(--v5-ink);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  overflow-wrap: break-word;
}
.gc-sheet__hint-time {
  font-weight: var(--ui-type-text-link-weight);
  font-variant-numeric: tabular-nums;
}
.gc-sheet__cta {
  width: 100%;
  margin-top: var(--v5-space-5);
  margin-bottom: var(--v5-space-3);
}
</style>
