<!-- The trial's own place when its state read is refused (R4, review T04/T09): one result line (the GEO rule, else 请联系客服)
     instead of the trial area vanishing without a word. -->
<template>
  <view class="trial-denied" role="status">
    <svg class="trial-denied__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
    <text class="trial-denied__text">{{ text }}</text>
  </view>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useT } from '@/i18n/use-t';
import { useTrialLifecycleCopy } from '@/i18n/trial-lifecycle';
import { geoPolicyUserMessage } from '@/api/geo-policy-error';
const props = defineProps<{ cause: unknown }>();
const t = useT();
const lifecycle = useTrialLifecycleCopy();
const text = computed(() => geoPolicyUserMessage(props.cause, t.value.geoPolicy) || lifecycle.value.stateDenied);
</script>
<style scoped>
/* 10.2 弹层提示行 on the page floor: 16px warning icon, ink text in the description role; no card, no button. */
.trial-denied { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.trial-denied__icon { flex: none; margin-top: calc((var(--ui-type-description-lh) - 16px) / 2); color: var(--v5-warning-ink); }
.trial-denied__text { min-width: 0; overflow-wrap: break-word; }
</style>
