<!--
  GiftCodeSheet — 礼品码兑换弹层空壳（复用 NxSheet 紧凑头）。
  本轮提供开关、props/events 约定与紧凑表头外壳，输入表单、未确认态与兑换结果由下一项填充。
-->
<template>
  <NxSheet
    :open="open"
    :title="t.giftCode.dialogTitle"
    variant="compact"
    @close="onClose"
  >
    <!-- 待接线：兑换表单、结果未确认与兑换成功内容由下一项填充 -->
    <slot />
  </NxSheet>
</template>

<script setup lang="ts">
import NxSheet, { type NxSheetCloseReason } from "@/components/ui/nx-sheet.vue";
import { useT } from "@/i18n/use-t";

defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (event: "close", reason?: NxSheetCloseReason): void;
}>();

const t = useT();

function onClose(reason: NxSheetCloseReason) {
  emit("close", reason);
}
</script>
