<!--
  NxDeviceStopDialog — centered destructive confirmation dialog for stopping/ending a device (trial or
  fleet), built on NxNoticeDialog + NxDeviceIdentityRow + NxHintRow.
  Opens focus on the title (focus-title, DS 03 §3.5), binds the danger primary button's aria-describedby
  to the consequence lines when present, and contains zero hardcoded copy.
-->
<template>
  <NxNoticeDialog
    :open="open"
    tone="danger"
    icon="alert"
    primary-tone="danger"
    focus-title
    mask-secondary
    :title="title"
    :body="body"
    :primary="confirmLabel"
    :secondary="cancelLabel?.trim() || t.ui.cancel"
    :busy="busy"
    :busy-label="busyLabel"
    :disabled="!canConfirm"
    :primary-describedby="hasConsequences ? consequencesId : undefined"
    @primary="canConfirm && emit('confirm')"
    @secondary="emit('cancel')"
  >
    <view class="nx-device-stop__body">
      <view class="nx-device-stop__fate">
        <NxDeviceIdentityRow
          compact
          art-size="md"
          meta-layout="stack"
          :name="deviceName"
          :device="device"
          :image="deviceImage"
          :instance-no="instanceNo"
          :meta="deviceMeta"
        >
          <template v-if="$slots.badge" #badge><slot name="badge" /></template>
        </NxDeviceIdentityRow>
        <view v-if="fateLabel || fateDetail || $slots.fate" class="nx-device-stop__fate-row">
          <view class="nx-device-stop__fate-lead" aria-hidden="true">
            <NxIcon :name="fateIcon" :size="18" />
          </view>
          <view class="nx-device-stop__fate-copy">
            <slot name="fate">
              <text v-if="fateLabel" class="nx-device-stop__fate-label">{{ fateLabel }}</text>
              <text v-if="fateDetail" class="nx-device-stop__fate-detail">{{ fateDetail }}</text>
            </slot>
          </view>
        </view>
      </view>
      <view v-if="hasConsequences" :id="consequencesId" class="nx-device-stop__consequences">
        <slot name="consequences">
          <NxHintRow
            v-for="(line, idx) in consequenceList"
            :key="idx"
            tone="warning"
            icon="alert-triangle"
            :text="line"
          />
        </slot>
      </view>
      <slot />
    </view>
  </NxNoticeDialog>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, useSlots } from "vue";
import { useT } from "@/i18n/use-t";
import NxDeviceIdentityRow from "./nx-device-identity-row.vue";
import NxHintRow from "./nx-hint-row.vue";
import NxIcon, { type NxIconName } from "./nx-icon.vue";
import NxNoticeDialog from "./nx-notice-dialog.vue";
import type { Device } from "@/store/types";

const props = withDefaults(defineProps<{
  open: boolean;
  title: string;
  body?: string;
  deviceName: string;
  device?: Device;
  deviceImage?: string | null;
  instanceNo: string;
  deviceMeta?: string | readonly string[];
  fateLabel: string;
  fateDetail?: string;
  fateIcon?: NxIconName;
  consequences?: string | readonly string[];
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
}>(), {
  fateIcon: "power",
  busy: false,
  disabled: false,
});

const emit = defineEmits<{ (event: "confirm"): void; (event: "cancel"): void }>();
const t = useT();
const canConfirm = computed(() => !props.busy && !props.disabled &&
  Boolean(props.cancelLabel?.trim() && props.instanceNo?.trim() && props.fateLabel?.trim()));
const slots = useSlots();
const consequencesId = `nx-device-stop-conseq-${getCurrentInstance()?.uid}`;
const consequenceList = computed(() => {
  if (!props.consequences) return [];
  return (typeof props.consequences === "string" ? [props.consequences] : props.consequences).filter(Boolean);
});
const hasConsequences = computed(() => Boolean(consequenceList.value.length || slots.consequences));
</script>

<style scoped>
.nx-device-stop__body {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: var(--v5-space-4);
  margin-top: var(--v5-space-4);
  text-align: left;
}
.nx-device-stop__fate {
  display: flex;
  flex-direction: column;
  padding: var(--v5-space-1) 0;
  border-radius: var(--v5-radius-m);
  background: var(--v5-surface-2);
}
.nx-device-stop__fate > .nx-device-id,
.nx-device-stop__fate-row {
  gap: calc(var(--v5-space-2) + var(--v5-space-1) / 2);
  padding: var(--v5-space-2) var(--v5-space-3) var(--v5-space-2) calc(var(--v5-space-1) + var(--v5-space-1) / 2);
}
.nx-device-stop__fate-row {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--v5-border);
}
.nx-device-stop__fate-lead {
  flex: none;
  width: 48px;
  height: 24px;
  display: grid;
  place-items: center;
  color: var(--v5-ink-3);
}
.nx-device-stop__fate-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: calc(var(--v5-space-1) / 2);
}
.nx-device-stop__fate-label {
  display: block;
  color: var(--v5-ink-2);
  font: var(--ui-type-text-link-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
}
.nx-device-stop__fate-detail {
  display: block;
  color: var(--v5-ink-3);
  font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);
}
.nx-device-stop__consequences {
  display: flex;
  flex-direction: column;
  gap: var(--v5-space-2);
  padding: 0 calc(var(--v5-space-1) / 2);
}
</style>
