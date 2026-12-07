<!--
  Platform risk disclosure (ported from Nexion-prototype/app/(main)/me/risk-disclosure/page.tsx).
  Opened from the sign-up terms, checkout policy links and the trust centre. The accept button gates
  on (a) scroll-to-bottom (uni-app scrolltolower plus a P-019-safe sentinel)
  and (b) an explicit checkbox tick.
  Acceptance persists via the risk-disclosure
  store. Reads `?return=` for where to land. Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <template #pageFixed="{ top }">
    <scroll-view :key="nativeScrollSurface.key" class="risk-scroll-surface" :class="{ 'risk-scroll-surface--scrolled': scrollTop > 12 }" scroll-y :show-scrollbar="false" :scroll-top="scrollTop" :onScroll="nativeScrollSurface.events.scroll" :onScrolltolower="nativeScrollSurface.events.scrolltolower">
    <view class="nx-reminder-yield" :style="{ paddingTop: top + 'px', paddingBottom: riskBarVisible ? (riskTrayNote ? 'calc(112px + var(--nx-tray-bottom) + 16px)' : 'calc(48px + var(--nx-tray-bottom) + 16px)') : '40px' }">
      <SubPageHeader :back="returnTo" />

      <!-- Hero -->
      <view class="nx-glass-card mx-4" :style="heroStyle">
        <view class="flex items-center" style="gap: 8px; margin-bottom: 6px">
          <view class="grid place-items-center" :style="heroIconBoxStyle">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          </view>
          <text :style="heroLabelStyle">{{ w.heroLabel }}</text>
        </view>
        <text class="block" :style="heroTitleStyle">{{ w.heroTitle }}</text>
        <text class="block" :style="heroSubStyle">{{ w.heroSubtitle }}</text>
        <text v-if="disclosure" class="block" :style="heroContextStyle">{{ disclosureContext }}</text>
        <text v-if="languageFallback" class="block" :style="languageFallbackStyle">{{ w.languageFallback }}</text>
        <view v-if="accepted" class="flex items-center" :style="acceptedChipStyle">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
          <text>{{ w.alreadyAccepted }}</text>
        </view>
        <!-- The read result, neutral (01 §1.1.1: status colours only with a status): a 辅助说明 line, its reload, and after a
             refusal 联系客服 as the next step (03 §3.4 无权限). -->
        <view v-else-if="loadError" :style="failStyle">
          <text class="block" :style="failTextStyle">{{ risk.readDenial ? (risk.readDenial === 'unknown' ? t.rewards.readDeniedShort : t.geoPolicyShort[risk.readDenial]) : loadError }}</text>
          <NxButton v-if="risk.readDenial" class="risk-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
          <!-- The read blocks confirming, so its reload stays in place (03 §3.5.2 保留就地入口) as the shared text button (03 §3.1, 10.2
               13/18 500): busy while it reads; inside the 429 window dimmed with the reason under it (PLAN R5). -->
          <NxButton v-if="canRetryLoad" class="risk-reload" variant="text" size="small" :label="t.ui.reload" :busy="risk.loading" :disabled="riskReloadCooling" :aria-describedby="riskReloadCooling && !risk.loading ? 'risk-reload-note' : undefined" @click="reload()" />
          <text v-if="canRetryLoad && riskReloadCooling && !risk.loading" id="risk-reload-note" class="risk-reload-note">{{ t.ui.refreshFailed }}</text>
        </view>
      </view>

      <!-- Sections -->
      <view class="mx-4" :style="sectionsStyle">
        <view
          v-for="b in blocks"
          :key="b.n"
          class="active:opacity-70 transition-opacity"
          :style="blockStyle(selectedBlock === b.n)"
          role="button"
          tabindex="0"
          :aria-label="b.title"
          @click="selectedBlock = b.n"
        >
          <view class="flex items-baseline" style="gap: 8px; margin-bottom: 4px">
            <text :style="blockNumStyle">{{ String(b.n).padStart(2, "0") }}</text>
            <text :style="blockTitleStyle">{{ b.title }}</text>
          </view>
          <text v-if="selectedBlock === b.n" class="block" :style="selectedBlockStyle">{{ sectionSelectedLabel(b.n) }}</text>
          <text class="block" :style="blockBodyStyle">{{ b.body }}</text>
        </view>
      </view>

      <!--
        H5/iOS chassis can miss scrolltolower at nested-scroll boundaries. Keep
        the uni event above as the native path and observe this real bottom marker
        as a second, equivalent signal. The template ref resolves through $el.
      -->
      <view ref="sentinelRef" class="mx-4" style="height: 1px; margin-top: 12px" />

      <!-- Acknowledge -->
      <view v-if="disclosure?.acknowledgmentToken || accepted" class="mx-4" :style="ackCardStyle">
        <!-- 反馈走 scale:同 P-058,inline style 里已有 opacity(未读完时 0.55),写 opacity 反馈会被压掉 -->
        <view
          class="risk-ack-toggle flex items-start active:scale-[0.98] transition-transform"
          :style="{ gap: '10px', minHeight: '44px', alignItems: 'center', opacity: scrolledToBottom && !accepted ? 1 : 0.5 }"
          role="checkbox"
          tabindex="0"
          :aria-checked="checked || accepted"
          :aria-disabled="!scrolledToBottom || accepted"
          :aria-label="w.checkboxLabel"
          @click="toggleCheck"

          @keydown.enter.prevent="toggleCheck" @keydown.space.prevent="toggleCheck"
        >
          <view class="grid place-items-center shrink-0" :style="checkboxStyle">
            <svg v-if="checked || accepted" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--v5-on-brand)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </view>
          <text id="risk-check-label" :style="checkLabelStyle" style="flex: 1">{{ w.checkboxLabel }}</text>
        </view>

        <text class="block text-center" :style="disclaimerStyle">{{ w.disclaimer }}</text>
      </view>
    </view>
    </scroll-view>
    <!-- 确认 is the page's main action, in the bottom bar (04 §4.0). Disabled until it can be used, with what it waits for above
         it in the bar (03 §3.1 底部操作栏): a failure, else reading to the end. The tick box sits right above the bar at the end
         of the text and names itself; the reading countdown is in the label. Once accepted the hero says 已确认 and there is
         nothing left to do, so the bar goes. -->
    <view v-if="riskBarVisible" class="risk-bar nx-glass-bar">
      <text v-if="riskTrayNote" :id="riskTrayNote.id" class="nx-tray-note" :role="riskTrayNote.id === 'risk-accept-note' ? 'alert' : 'status'">{{ riskTrayNote.text }}</text>
      <NxButton class="risk-accept" variant="primary" size="large" :label="readingSecondsRemaining > 0 ? fmt(w.minimumReadingWait, { n: readingSecondsRemaining }) : w.acceptCta" :disabled="!canAccept" :aria-describedby="acceptReasonId" @click="onAccept" />
    </view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { computed, nextTick, ref, onMounted, onUnmounted, watch, type CSSProperties } from "vue";
import { useNow } from "@/composables/use-now";
import NxButton from "@/components/ui/nx-button.vue";
import { navBack, navTo } from "@/lib/route";
import { onLoad, onHide, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { fmt } from "@/i18n/format";
import { platformDisplayText } from "@/lib/brand-copy";
import { formatLegalEffectiveDate } from "@/lib/legal-effective-date";
import { resolveRiskDisclosureDisplayLanguage, riskDisclosureChapterCopy } from "@/lib/risk-disclosure-language";
import { canAcknowledgeRiskDisclosure, canCompleteRiskDisclosureReadingFromScrollEvent, EMPTY_RISK_DISCLOSURE_READING_STATE, riskDisclosureDocumentIdentity, updateRiskDisclosureReadingState } from "@/lib/risk-disclosure-reading-gate";
import { toast } from "@/store/ui";
import { useRiskDisclosure } from "@/store/risk-disclosure";
import { safeReturnTo } from "@/routing/safe-return-to";

const SCROLL_THRESHOLD_PX = 24;

const t = useT();
const locale = useLocaleStore();
const w = computed(() => t.value.riskDisclosure);
const risk = useRiskDisclosure();
const displayLanguage = computed(() => risk.current
  ? resolveRiskDisclosureDisplayLanguage(locale.code, risk.current.languageScope)
  : null);
const disclosure = computed(() => displayLanguage.value ? risk.current : null);
const accepted = computed(() => !!disclosure.value && risk.accepted);
// BUG #60: an unprovisioned/ambiguous region mapping is a configuration fact, not a
// transient failure. Telling the user to retry (and offering the retry CTA) hides the
// real, diagnosable cause behind a network-style message.
const loadError = computed(() => {
  if (disclosure.value) return "";
  if (risk.readDenial === "unknown") return t.value.rewards.readDenied;
  if (risk.readDenial === "unavailable") return t.value.bankBinding.regionUnavailable;
  if (risk.readDenial) return t.value.geoPolicy[risk.readDenial];
  if (risk.current || risk.publicationUnavailable) return w.value.publicationUnavailable;
  if (!risk.error) return "";
  return risk.jurisdictionUnmapped ? w.value.jurisdictionUnmapped : w.value.loadErrorRegion;
});
const canRetryLoad = computed(() => !risk.jurisdictionUnmapped);
const languageFallback = computed(() => !!displayLanguage.value && displayLanguage.value !== locale.code);
const disclosureContext = computed(() => disclosure.value ? fmt(w.value.publishedContext, {
  jurisdiction: disclosure.value.jurisdiction === "CN" ? w.value.mainlandChina : disclosure.value.jurisdictionName,
  version: disclosure.value.version,
  effectiveDate: formatLegalEffectiveDate(disclosure.value.effectiveDate, locale.code),
}) : "");
const documentIdentity = computed(() => riskDisclosureDocumentIdentity(disclosure.value));

const returnTo = ref("/pages/me/me");
const publicCountry = ref<string | null>(null);
const riskRetryNotBefore = () => risk.readRetryNotBefore(publicCountry.value);
defineExpose({ riskRetryNotBefore });
const riskClock = useNow();
const riskReloadCooling = computed(() => { void riskClock.value; return Date.now() < riskRetryNotBefore(); });

onLoad((options) => {
  returnTo.value = safeReturnTo(options?.return, "/pages/me/me");
  publicCountry.value = typeof options?.country === "string" && /^[A-Z]{2}$/.test(options.country)
    ? options.country : null;
});

const scrolledToBottom = ref(false);
const checked = ref(false);
const selectedBlock = ref<number | null>(null);
const readingIdentity = ref<string | null>(null);
const scrollEventIdentity = ref<string | null>(null);
const scrollTop = ref(0);
const sentinelRef = ref<HTMLElement | null>(null);
let observer: IntersectionObserver | null = null;
let observerGeneration = 0;
let disposed = false;
let pageActive = true;
const pageVisible = ref(true);
let pageGeneration = 0;
let nativeGeneration = 0;
const nativeScrollSurface = ref(createNativeScrollSurface(null));
const readingSecondsRemaining = ref(0);
let readingTimer: ReturnType<typeof setInterval> | null = null;

function stopReadingClock() {
  if (readingTimer !== null) clearInterval(readingTimer);
  readingTimer = null;
}
function resetReadingClock() {
  stopReadingClock();
  // Count from receipt of this exact token; the server remains the authority.
  // A hidden or replaced document must not leave a running page timer behind.
  readingSecondsRemaining.value = disclosure.value?.acknowledgmentToken && !accepted.value
    ? disclosure.value.minimumReadingSeconds : 0;
  if (!pageActive || disposed || readingSecondsRemaining.value <= 0) return;
  const readyAt = Date.now() + readingSecondsRemaining.value * 1000;
  readingTimer = setInterval(() => {
    readingSecondsRemaining.value = Math.max(0, Math.ceil((readyAt - Date.now()) / 1000));
    if (readingSecondsRemaining.value === 0) stopReadingClock();
  }, 250);
}

function createNativeScrollSurface(identity: string | null) {
  const generation = ++nativeGeneration;
  const isCurrent = () => !disposed && pageActive && generation === nativeGeneration
    && identity === scrollEventIdentity.value
    && canCompleteRiskDisclosureReadingFromScrollEvent(identity, documentIdentity.value, readingIdentity.value);
  return { key: generation, identity, events: {
    scroll: (event: { detail?: { scrollTop?: number } }) => {
      if (!isCurrent()) return;
      const position = Number(event.detail?.scrollTop);
      if (Number.isFinite(position) && position >= 0) scrollTop.value = position;
    },
    scrolltolower: () => { if (isCurrent()) scrolledToBottom.value = true; },
  } };
}

function resetScrollSurface(identity: string | null) {
  stopBottomObserver();
  scrollEventIdentity.value = null;
  scrollTop.value = 0;
  // Remount the native view: its queued callbacks must retain their original
  // document and generation, rather than use Vue's updated event invoker.
  nativeScrollSurface.value = createNativeScrollSurface(identity);
  return nativeScrollSurface.value.key;
}

async function armReading(identity: string | null, generation: number) {
  await nextTick();
  if (disposed || !pageActive || generation !== nativeGeneration || !identity
      || documentIdentity.value !== identity || readingIdentity.value !== identity) return;
  scrollEventIdentity.value = identity;
  startBottomObserver(identity);
}

function stopBottomObserver() {
  observerGeneration += 1;
  observer?.disconnect();
  observer = null;
}

function setReadingState(state = EMPTY_RISK_DISCLOSURE_READING_STATE) {
  scrolledToBottom.value = state.scrolledToBottom;
  checked.value = state.checked;
  selectedBlock.value = state.selectedBlock;
}

function startBottomObserver(identity = documentIdentity.value) {
  if (disposed || !pageActive) return;
  stopBottomObserver();
  // A failed current-disclosure request leaves the chapter list empty. Do not
  // let that short page satisfy the reading gate before a later retry succeeds.
  if (!disclosure.value || !identity || readingIdentity.value !== identity) return;
  // App webviews without DOM IntersectionObserver still use scrolltolower.
  // We intentionally do not auto-pass the gate when IO is unavailable.
  if (typeof IntersectionObserver === "undefined") return;
  const raw = sentinelRef.value as unknown;
  const el: Element | null = raw instanceof Element
    ? raw
    : (raw as { $el?: unknown } | null)?.$el instanceof Element
      ? (raw as { $el: Element }).$el
      : null;
  if (!el) return;

  const generation = observerGeneration;
  observer = new IntersectionObserver(
    (entries) => {
      if (!disposed && pageActive && generation === observerGeneration
          && documentIdentity.value === identity
          && readingIdentity.value === identity
          && entries.some((entry) => entry.isIntersecting)) {
        scrolledToBottom.value = true;
      }
    },
    { rootMargin: `0px 0px -${SCROLL_THRESHOLD_PX}px 0px` },
  );
  observer.observe(el);
}

watch(documentIdentity, (nextIdentity, previousIdentity) => {
  if (nextIdentity === previousIdentity) return;
  stopBottomObserver();
  scrollEventIdentity.value = null;
  const generation = nextIdentity && pageActive && !disposed ? resetScrollSurface(nextIdentity) : ++nativeGeneration;
  setReadingState(updateRiskDisclosureReadingState(previousIdentity, nextIdentity, {
    scrolledToBottom: scrolledToBottom.value,
    checked: checked.value,
    selectedBlock: selectedBlock.value,
  }));
  readingIdentity.value = nextIdentity;
  resetReadingClock();
  if (pageActive) void armReading(nextIdentity, generation);
}, { flush: "sync" });

useBoundAccountRead({
  visible: pageVisible,
  scopeKey: () => publicCountry.value ?? "",
  perVisit: true,
  read: () => reload(),
});
onMounted(() => {
  if (!remoteApiEnabled || !sessionVault.read()) void reload();
});
onHide(() => {
  pageActive = false;
  pageVisible.value = false;
  pageGeneration += 1;
  nativeGeneration += 1;
  stopReadingClock();
  stopBottomObserver();
  scrollEventIdentity.value = null;
  setReadingState();
});
onShow(async () => {
  if (disposed || pageActive) return;
  pageActive = true;
  pageVisible.value = true;
  if (!remoteApiEnabled || !sessionVault.read()) await reload();
});
watch(foregroundReadAllowed, allowed => {
  if (allowed && pageActive && risk.readDenial) void reload();
});
useAutoRecovery({
  failed: () => risk.readRetryable && !risk.loading,
  retry: () => risk.refresh(publicCountry.value),
  retryNotBefore: riskRetryNotBefore,
  repeatMs: 30_000,
});
onUnmounted(() => {
  disposed = true;
  pageActive = false;
  pageVisible.value = false;
  pageGeneration += 1;
  nativeGeneration += 1;
  stopReadingClock();
  stopBottomObserver();
  scrollEventIdentity.value = null;
});

const blocks = computed(() => {
  const language = displayLanguage.value;
  if (!language || !disclosure.value) return [];
  return disclosure.value.chapters.map((chapter) => {
    const { title, body } = riskDisclosureChapterCopy(chapter, language);
    return { n: Number(chapter.no), title: platformDisplayText(title), body: platformDisplayText(body) };
  });
});

function sectionSelectedLabel(n: number): string {
  return fmt(w.value.sectionSelected, { n: String(n).padStart(2, "0") });
}

const canAccept = computed(() => risk.readCurrent && readingSecondsRemaining.value === 0 && canAcknowledgeRiskDisclosure({
  disclosure: disclosure.value,
  documentIdentity: documentIdentity.value,
  readingIdentity: readingIdentity.value,
  reading: {
    scrolledToBottom: scrolledToBottom.value,
    checked: checked.value,
    selectedBlock: selectedBlock.value,
  },
  accepted: accepted.value,
  loading: risk.loading,
}));

function toggleCheck() {
  if (!disposed && pageActive && scrolledToBottom.value && !accepted.value) checked.value = !checked.value;
}
async function onAccept() {
  if (disposed || !pageActive || !disclosure.value || risk.loading || accepted.value) return;
  if (!scrolledToBottom.value) {
    toast.info(w.value.scrollHint);
    return;
  }
  if (!checked.value) {
    toast.info(w.value.checkboxRequired);
    return;
  }
  if (!canAccept.value) return;
  const generation = pageGeneration;
  if (!await risk.accept()) return;
  await nextTick();
  if (disposed || !pageActive || generation !== pageGeneration) return;
  toast.success(w.value.acceptToast);
  // 🔴 用 navigateBack 回到**原来那个页面实例**。navigateTo 是压一个新页:
  // 用户在提现页输的金额随新实例重置为空、原实例被压在栈底,提交意图 100% 丢失,
  // 而且页面栈变成 withdraw → disclosure → withdraw,再按返回会退回披露页(死循环观感)。
  // 冷启动直达本页时栈里只有一页,裸 navigateBack 是空操作(P-054)—— 走 helper,它会按栈深选 pop 还是 reLaunch。
  navBack(returnTo.value);
}
async function reload() {
  if (disposed || !pageActive) return;
  const generation = ++pageGeneration;
  await risk.refresh(publicCountry.value, true);
  if (disposed || !pageActive || generation !== pageGeneration) return;
  const identity = documentIdentity.value;
  readingIdentity.value = identity;
  const surface = nativeScrollSurface.value;
  // The identity watcher may already have mounted the new native view. Avoid
  // replacing it again while uni-app's mounted nextTick is still pending.
  const nativeKey = surface.identity === identity && surface.key === nativeGeneration
    ? surface.key : identity ? resetScrollSurface(identity) : nativeGeneration;
  await armReading(identity, nativeKey);
  if (!disposed && pageActive && generation === pageGeneration) resetReadingClock();
}

// Spotlight hero (whitelist ≤1):零 border(《03》§3,C2 第二轮起中性边也删)——
// 边界靠 surface 与页面地板的微差色;the brand-2 mood lives in the icon + label.
// Header provides the 24px top breathing, so no top margin here.
const heroStyle: CSSProperties = { boxShadow: "var(--nx-glass-edge)",
  borderRadius: "var(--nx-glass-radius)",
  padding: "16px",
  background: "var(--nx-glass-fill)",
};
const heroIconBoxStyle: CSSProperties = {
  width: "36px",
  height: "36px",
  borderRadius: "999px",
  background: "color-mix(in srgb, var(--v5-brand-2) 22%, transparent)",
};
const heroLabelStyle: CSSProperties = { fontFamily: "var(--font-jet-mono), ui-monospace, monospace", fontSize: "12px", letterSpacing: "0.16em", color: "var(--v5-brand-2)" };
const heroTitleStyle: CSSProperties = { fontFamily: "var(--font-v5)", fontSize: "20px", fontWeight: 600, color: "var(--v5-ink)", lineHeight: 1.25 };
const heroSubStyle: CSSProperties = { marginTop: "6px", fontSize: "12px", color: "var(--v5-ink-3)", lineHeight: 1.625 };
const heroContextStyle: CSSProperties = { marginTop: "8px", fontSize: "12px", color: "var(--v5-ink-2)", lineHeight: 1.5 };
const languageFallbackStyle: CSSProperties = { marginTop: "8px", fontSize: "12px", color: "var(--v5-warning)", lineHeight: 1.5 };
const acceptedChipStyle: CSSProperties = {
  marginTop: "10px",
  alignSelf: "flex-start",
  padding: "4px 10px",
  borderRadius: "6px",
  background: "color-mix(in srgb, var(--v5-brand) 14%, transparent)",
  color: "var(--v5-brand)",
  fontSize: "12px",
  display: "inline-flex",
};
// De-carded: disclosure sections read on the page floor (legal page → clear,
// legible paragraphs). Card shell dropped; blocks separated by whitespace.
const sectionsStyle: CSSProperties = {
  marginTop: "20px",
  display: "flex",
  flexDirection: "column",
  gap: "18px",
};
const blockNumStyle: CSSProperties = { fontFamily: "var(--font-jet-mono), ui-monospace, monospace", fontSize: "12px", color: "var(--v5-brand-2)" };
// Unit title + paragraph body per the de-card typography ladder (body = ink-2,
// never ink-3, at a legible 13.5/1.65 for a legal disclosure).
const blockTitleStyle: CSSProperties = { fontSize: "var(--ui-type-section)", fontWeight: 600, color: "var(--v5-ink)", lineHeight: 1.4 };
const blockBodyStyle: CSSProperties = { fontSize: "var(--ui-type-long-form)", color: "var(--v5-ink-2)", lineHeight: "var(--ui-type-long-form-lh)" };
// Selected section keeps a soft brand-2 read-tracking tint (no border — inner
// blocks use soft fill, not a stroke); horizontal bleed reaches the gutter.
function blockStyle(selected: boolean): CSSProperties {
  return {
    borderRadius: "12px",
    padding: "8px 12px",
    margin: "0 -12px",
    background: selected ? "color-mix(in srgb, var(--v5-brand-2) 8%, transparent)" : "transparent",
  };
}
const selectedBlockStyle: CSSProperties = {
  marginBottom: "6px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  color: "var(--v5-brand-2)",
};
// Read results are neutral 辅助说明 text (10.1; 01 §1.1.1), as on the terms page.
const failStyle: CSSProperties = { marginTop: "12px" };
const failTextStyle: CSSProperties = { fontSize: "var(--ui-type-description)", lineHeight: "var(--ui-type-description-lh)", fontWeight: 400, color: "var(--v5-ink-3)" };
const riskBarVisible = computed(() => !!disclosure.value?.acknowledgmentToken && !accepted.value);
const riskTrayNote = computed(() => risk.error && disclosure.value
  ? { id: "risk-accept-note", text: risk.readRetryable ? w.value.loadErrorRegion : w.value.acknowledgmentError }
  : !scrolledToBottom.value ? { id: "risk-scroll-hint", text: w.value.scrollHint } : null);
// What the disabled 确认 is waiting for, for screen readers: the failure or the scroll hint in the bar, else the tick box above it.
const acceptReasonId = computed(() => risk.error && disclosure.value ? "risk-accept-note"
  : canAccept.value ? undefined : !scrolledToBottom.value && disclosure.value?.acknowledgmentToken ? "risk-scroll-hint" : !checked.value ? "risk-check-label" : undefined);
// Acknowledgment gate — de-carded onto the page floor; a hairline opens the
// action group (checkbox control + brand CTA pill are whitelisted as-is).
const ackCardStyle: CSSProperties = {
  marginTop: "16px",
  paddingTop: "16px",
  borderTop: "1px solid var(--v5-border)",
};
// 03 §3.3 勾选框: 22px, 7px corners; unticked a 1.5px auxiliary-ink inner stroke, ticked a brand fill.
const checkboxStyle = computed<CSSProperties>(() => ({
  width: "22px",
  height: "22px",
  boxSizing: "border-box",
  borderRadius: "7px",
  background: checked.value || accepted.value ? "var(--v5-brand)" : "transparent",
  boxShadow: checked.value || accepted.value ? "none" : "inset 0 0 0 1.5px var(--v5-ink-3)",
}));
const checkLabelStyle: CSSProperties = { fontSize: "var(--ui-type-long-form)", color: "var(--v5-ink-2)", lineHeight: "var(--ui-type-long-form-lh)" };
// A consequence the user reads, so auxiliary ink in the note role, not the disabled ink-4 (01 §1.1.1; 10.1 注释).
const disclaimerStyle: CSSProperties = { marginTop: "8px", fontSize: "var(--ui-type-note)", lineHeight: "var(--ui-type-note-lh)", color: "var(--v5-ink-3)" };


</script>

<style scoped>
.risk-reload.risk-reload { display: flex; width: fit-content; margin: 8px 0 0 auto; }
/* Bottom bar (04 §4.0): the page sets only position and layout; form and skin come from the shared .nx-glass-bar rules. */
.risk-bar { position: absolute; z-index: 36; display: flex; flex-wrap: wrap; }
.risk-bar > * { flex: 1; }
.risk-bar > .nx-tray-note { flex: 1 1 100%; }
.risk-support { margin-top: 8px; }
.risk-reload-note { display: block; margin-top: 4px; text-align: right; font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); color: var(--v5-ink-3); }
.risk-scroll-surface { position:absolute;inset:0;width:100%;height:100%; }
.risk-scroll-surface,
.risk-scroll-surface :deep(.uni-scroll-view) { scrollbar-width: none; -ms-overflow-style: none; }
.risk-scroll-surface::-webkit-scrollbar,
.risk-scroll-surface :deep(.uni-scroll-view::-webkit-scrollbar) { display: none; width: 0; height: 0; }
.risk-scroll-surface--scrolled :deep(.spv-titlewrap) { opacity: 0; visibility: hidden; transform: translateY(-18px); }
@media (prefers-reduced-motion: reduce) {
  .risk-scroll-surface--scrolled :deep(.spv-titlewrap) { transform: none; }
  .risk-ack-toggle { transition: none; }
  .risk-ack-toggle:active { transform: none; }
}
</style>
