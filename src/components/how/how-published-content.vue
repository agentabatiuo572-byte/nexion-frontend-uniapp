<template>
  <view>
    <SubPageHeader :back="back" />
    <!-- A page may give the first read its own placeholder in the shape it will show (03 §3.4); the others keep the line. -->
    <view v-if="loading && !content && !failureShown && $slots.loading" role="status"><slot name="loading" /></view>
    <view v-else-if="loading && !content && !failureShown" class="mx-4" style="padding: 28px 0; color: var(--v5-ink-3);" role="status"><text>{{ t.howPublished.loading }}</text></view>
    <view v-if="content" class="pb-8">
      <view v-if="languageFallback" class="mx-4" style="margin: 16px; padding: 14px; border-radius: 12px; background: var(--v5-surface-2);" role="status" aria-live="polite">
        <text class="block" :style="bodyStyle">{{ t.howPublished.languageFallback }}</text>
      </view>
      <!-- A page may render the accepted publication itself (scoped slot); loading, fallback and
           failure stay here so every guide keeps the same acceptance and refresh boundary. -->
      <slot v-if="$slots.default" :blocks="content.blocks" />
      <template v-else>
      <HowHero :label="heroLabel(content.contentKey)" :title="content.blocks[0]?.title ?? heroLabel(content.contentKey)" :sub="content.blocks[0]?.body ?? ''" accent="purple" />
      <view v-if="content.blocks[0]?.items?.length" class="mx-4" style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px">
        <view v-for="(item, itemIndex) in content.blocks[0].items" :key="itemIndex" style="display: flex; gap: 8px">
          <text style="color: var(--v5-brand);">•</text><text :style="bodyStyle">{{ item }}</text>
        </view>
      </view>
      <template v-for="(block, index) in content.blocks.slice(1)" :key="block.id">
        <HowSection v-if="block.kind !== 'callout'" :title="block.title" :accent="neutral ? 'neutral' : index % 2 ? 'purple' : 'lemon'">
          <text class="block" :style="bodyStyle">{{ block.body }}</text>
          <view v-if="block.items?.length" style="display: flex; flex-direction: column; gap: 8px; margin-top: 10px">
            <view v-for="item in block.items" :key="item" style="display: flex; gap: 8px">
              <text style="color: var(--v5-brand);">•</text><text :style="bodyStyle">{{ item }}</text>
            </view>
          </view>
        </HowSection>
        <HowCalloutBox v-else class="mx-4" :title="block.title" :body="block.body" :tone="neutral ? 'neutral' : 'purple'" />
      </template>
      </template>
    </view>
    <EmptyState v-if="failureShown && !content" kind="recoverable-error" page :title="t.howPublished.unavailableTitle" :cta-label="t.ui.reload" @cta="load" />
  </view>
</template>

<script setup lang="ts">
import EmptyState from "@/components/empty-state.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { onShow } from "@/composables/use-tab-page-lifecycle";
import { computed, onUnmounted, ref, watch } from "vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import HowHero from "@/components/how/how-hero.vue";
import HowSection from "@/components/how/how-section.vue";
import HowCalloutBox from "@/components/how/how-callout-box.vue";
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { useApp } from "@/store/app";
import { apiRuntimeConfig, howContentApi, remoteApiEnabled } from "@/api/runtime";
import type { HowContentDocument, HowContentKey } from "@/api/how-content-api";
import { useLocaleStore } from "@/store/locale";
import { useT } from "@/i18n/use-t";
import { PublishedContentRequestFence } from "./p3-14-published-request-fence";
import { serverLanguage } from "@/i18n";

const props = defineProps<{ contentKey: HowContentKey; back: string; neutral?: boolean }>();
const emit = defineEmits<{ unavailable: [] }>();
const locale = useLocaleStore();
const app = useApp();
const languageFallback = computed(() => !!content.value
  && content.value.locale.trim().split(/[-_]/)[0].toLowerCase()
    !== locale.code.split(/[-_]/)[0].toLowerCase());
const t = useT();
const content = ref<HowContentDocument | null>(null);
const loading = ref(true);
const error = ref(false);
// View only: once a read has failed the result stays on screen while a re-read runs, so each
// automatic retry does not swap it for the loading line and back.
const failureShown = ref(false);
const bodyStyle = { fontSize: "var(--ui-type-long-form)", color: "var(--v5-ink-2)", lineHeight: "var(--ui-type-long-form-lh)" };
const requestFence = new PublishedContentRequestFence();

function heroLabel(contentKey: HowContentKey): string {
  switch (contentKey) {
    case "wallet-exchange-how": return t.value.exchangeHowItWorks.heroLabel;
    case "genesis-how": return t.value.genesisHowItWorks.heroLabel;
    case "team-binary-how": return t.value.binaryHowItWorks.heroLabel;
    case "team-commissions-how": return t.value.commissionsHowItWorks.heroLabel;
    case "team-unilevel-how": return t.value.unilevelHowItWorks.heroLabel;
  }
}

async function load() {
  const requestKey = `${props.contentKey}:${locale.code}`;
  const generation = requestFence.begin(requestKey);
  if (generation === null) return;

  loading.value = true;
  error.value = false;
  try {
    const next = await howContentApi.published(props.contentKey, serverLanguage(locale.code));
    if (!requestFence.isCurrent(generation)) return;
    // An unresolved rule is unavailable; an internal reference is never its public value.
    if (next.blocks.some(block => [block.title, block.body, ...(block.items ?? [])].some(text => text.includes("{value}")))) {
      throw new Error("HOW_CONTENT_RULE_VALUE_UNRESOLVED");
    }
    if (props.contentKey === "team-unilevel-how" && (!next.blocks.some(block => block.id === "direct-referral-scope")
      || (next.schemaVersion === 2 && (next.templateId !== "unilevel-v2" || !next.blocks.some(block => block.id === "seven-layer-scope"))))) throw new Error("TEAM_PUBLICATION_REQUIRED");
    content.value = next;
    failureShown.value = false;
  } catch (failure) {
    if (!requestFence.isCurrent(generation)) return;
    if (!isTransientReadFailure(failure)) content.value = null;
    error.value = true;
    failureShown.value = true;
    emit("unavailable");
  } finally {
    if (!requestFence.isCurrent(generation)) return;
    loading.value = false;
    requestFence.settle(generation);
  }
}
watch(
  () => [props.contentKey, locale.code, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const,
  () => {
    requestFence.invalidate();
    content.value = null;
    error.value = false;
    failureShown.value = false;
    if (remoteApiEnabled) {
      void load();
      return;
    }
    requestFence.invalidate();
    content.value = null;
    error.value = false;
    loading.value = false;
  },
  { immediate: true, flush: "sync" },
);
onShow(() => { if (remoteApiEnabled && !loading.value) void load(); });
useAutoRecovery({ failed: () => remoteApiEnabled && error.value && !loading.value, retry: load });
onUnmounted(() => requestFence.invalidate());
</script>
