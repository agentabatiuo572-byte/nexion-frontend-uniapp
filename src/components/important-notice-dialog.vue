<!-- 占位，界面任务替换 -->
<template>
  <NxNoticeDialog :open="open" icon="none" :title="notice?.title ?? ''"
    :body="[notice?.reward, notice?.body, notice?.note].filter(Boolean).join('\n')"
    :primary="notice?.buttonLabel ?? ''" :primary-icon="notice?.action.type === 'IM' ? undefined : 'arrow-right'"
    :secondary="copy.later" :busy="busy" mask-secondary focus-title secondary-while-busy
    @primary="act" @secondary="dismiss" />
</template>
<script setup lang="ts">
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import { useImportantNoticeDialog } from "@/composables/use-important-notice-dialog";

const props = defineProps<{ active: boolean }>();
const { open, notice, copy, busy, act, dismiss } = useImportantNoticeDialog(() => props.active);
</script>
