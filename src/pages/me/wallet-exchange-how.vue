<!--
  Exchange · How it works — explainer (ported from
  Nexion-prototype/app/(main)/me/wallet/exchange/how-it-works/page.tsx). The published
  document renders through ExchangeGuide (approved fund board ExchangeHow); loading,
  fallback and failure stay in HowPublishedContent. Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <HowPublishedContent v-if="remoteApiEnabled && exchangeAvailable === true" content-key="wallet-exchange-how" back="/pages/me/wallet-exchange">
      <!-- Both first reads (capabilities here, the publication inside) show the same guide-shaped placeholder (03 §3.4). -->
      <template #loading><ExchangeGuideLoading /></template>
      <template #default="{ blocks }">
        <ExchangeGuide v-bind="publishedGuide(blocks)" :back-label="w.ctaBack" :directory-label="t.howPublished.contents" @back="goBack" />
      </template>
    </HowPublishedContent>
    <view v-else-if="remoteApiEnabled" style="padding-bottom: 32px">
      <SubPageHeader back="/pages/me/wallet-exchange" />
      <!-- A failed capability read leaves the guide with nothing to show: the shared whole-page result, as on every other guide. -->
      <EmptyState v-if="capsFailed && exchangeAvailable === null" kind="recoverable-error" page :title="t.howPublished.unavailableTitle" :cta-label="t.ui.reload" :cta-busy="exchangeLoading" @cta="loadExchangeCaps" />
      <!-- One live region from loading to the result, so a confirmed pause is read out. A pause is a whole-page unavailable
           result (03 §3.4 无权限／不可用) whose way on is a return: neutral glass L at full width (03 §3.1), 48px, keyboard
           and focus from the shared NxButton. The header back stays. -->
      <view v-else class="exchange-how-state" role="status" aria-live="polite">
        <EmptyState v-if="exchangeAvailable === false" kind="locked-or-no-permission" page :title="w.pausedTitle" :desc="w.pausedBody" :cta-label="w.ctaBack" cta-size="large" @cta="goBack" />
        <ExchangeGuideLoading v-else />
      </view>
    </view>
    <view v-if="!remoteApiEnabled" style="padding-bottom: 32px">
      <SubPageHeader back="/pages/me/wallet-exchange" />
      <ExchangeGuide v-bind="localGuide" :back-label="w.ctaBack" :directory-label="t.howPublished.contents" @back="goBack" />
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { onShow } from "@dcloudio/uni-app";
import { navBack } from "@/lib/route";
import { computed, onUnmounted, ref, watch } from "vue";
import AppChassis from "@/components/app-chassis.vue";
import EmptyState from "@/components/empty-state.vue";
import HowPublishedContent from "@/components/how/how-published-content.vue";
import { apiRuntimeConfig, exchangeApi, remoteApiEnabled } from "@/api/runtime";
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { useApp } from "@/store/app";
import type { HowContentBlock } from "@/api/how-content-api";
import SubPageHeader from "@/components/sub-page-header.vue";
import ExchangeGuide from "@/components/me/exchange-guide.vue";
import ExchangeGuideLoading from "@/components/me/exchange-guide-loading.vue";
import { useT } from "@/i18n/use-t";

const t = useT();
const app = useApp();
const w = computed(() => t.value.exchangeHowItWorks);
const exchangeAvailable = ref<boolean | null>(null);
const exchangeLoading = ref(remoteApiEnabled);
// View only: once the read has failed, the result stays on screen while a re-read runs.
const capsFailed = ref(false);
let capsRequest = 0;

async function loadExchangeCaps() {
  if (!remoteApiEnabled) return;
  const request = ++capsRequest;
  exchangeLoading.value = true;
  try {
    const caps = await exchangeApi.fetchCaps();
    if (request === capsRequest) { exchangeAvailable.value = caps.swapEnabled; capsFailed.value = false; }
  } catch (cause) {
    if (request !== capsRequest) return;
    if (!isTransientReadFailure(cause)) exchangeAvailable.value = null;
    capsFailed.value = true;
  } finally {
    if (request === capsRequest) exchangeLoading.value = false;
  }
}
watch(() => [app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
  exchangeAvailable.value = null;
  capsFailed.value = false;
  void loadExchangeCaps();
}, { flush: "sync" });
useAutoRecovery({ failed: () => remoteApiEnabled && capsFailed.value && !exchangeLoading.value, retry: loadExchangeCaps });
onShow(() => { void loadExchangeCaps(); });
onUnmounted(() => { capsRequest += 1; });

function goBack() {
  navBack("/pages/me/wallet-exchange");
}

// A plain-text section reads as one numbered point: its first sentence leads, the rest explains.
function splitLead(text: string): { title: string; body?: string } {
  const m = /^(.+?(?:[。！？]|[.!?](?=\s)))\s*(\S[\s\S]*)$/.exec(text.trim());
  return m ? { title: m[1], body: m[2] } : { title: text.trim() };
}

// Published document → guide: the first block is the overview, callouts stay callouts, list
// items become numbered rows (the block body leads them in), plain text becomes one row.
function publishedGuide(blocks: HowContentBlock[]) {
  const [intro, ...rest] = blocks;
  return {
    intro: { title: intro?.title ?? w.value.heroLabel, lines: intro ? [intro.body, ...(intro.items ?? [])].filter(Boolean) : [] },
    parts: rest.map(block => block.kind === "callout"
      ? { kind: "callout" as const, id: block.id, title: block.title, body: block.body }
      : block.items?.length
        ? { kind: "section" as const, id: block.id, title: block.title, lead: block.body || undefined, rows: block.items.map(title => ({ title })) }
        : { kind: "section" as const, id: block.id, title: block.title, rows: block.body ? [splitLead(block.body)] : [] }),
  };
}

const localGuide = computed(() => ({
  intro: { title: w.value.heroLabel, lines: [w.value.heroTitle, w.value.heroSub] },
  parts: [
    { kind: "section" as const, id: "steps", title: w.value.s2Title, rows: [
      { title: w.value.s2Step1Title, body: w.value.s2Step1Body },
      { title: w.value.s2Step2Title, body: w.value.s2Step2Body },
      { title: w.value.s2Step3Title, body: w.value.s2Step3Body },
    ] },
    { kind: "section" as const, id: "daily-limit", title: w.value.s3Title, rows: [splitLead(w.value.s3Intro)] },
    { kind: "callout" as const, id: "note", title: w.value.s3HintTitle, body: w.value.s3HintBody },
  ],
}));
</script>
