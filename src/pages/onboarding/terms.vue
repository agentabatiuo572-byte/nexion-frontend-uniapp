<!--
  Terms of Service — onboarding legal page reached from intro's "Terms" link.
  Chassis-less top-level page (like intro / login / register): fixed full-screen
  scrollable dark surface, own sticky back header (no tab chrome). Content is a
  7-section numbered agreement, fully i18n-driven (terms namespace, en/zh
  mirror), believable real-platform tone (no meta / reverse-education copy).
  Opened via navigateTo from intro, Me, or the post-login terms gate; back is
  stack-aware and preserves a validated internal return destination.
-->
<template>
  <StandalonePageShell class="tos-root" :reserve-bottom="false">
    <SubPageHeader :back="returnTo" :back-action="goBack" :title="t.terms.navTitle" plain design
      class="tos-header" :class="{ 'tos-header--blocked': exitBlocked }" role="group" :aria-disabled="exitBlocked" />

    <view class="tos-wrap" :class="{ 'tos-wrap--bar': !loadError && loaded }">
      <!-- Hero. Before the remote terms arrive there is none: the box below says loading or the failure once (01 §1.1.1). -->
      <view v-if="serverTerms" class="tos-hero">
        <text class="tos-eyebrow">{{ `${effectiveDate} · ${serverTerms.version}` }}</text>
        <text class="tos-title">{{ platformDisplayText(serverTerms.title) }}</text>
        <text class="tos-sub">{{ platformDisplayText(serverTerms.summary) }}</text>
      </view>
      <view v-else-if="!remoteApiEnabled" class="tos-hero">
        <text class="tos-eyebrow">{{ t.terms.effectiveLabel }}</text>
        <text class="tos-title">{{ t.terms.heroTitle }}</text>
        <text class="tos-sub">{{ t.terms.heroSubtitle }}</text>
      </view>

      <!-- A locale-specific server version may require acknowledgement. Keep the
           legal gate closed, while letting the user return to a shipped language
           they can read; the next server response alone decides whether exit opens. -->
      <view v-if="exitBlocked" class="tos-language" role="group" :aria-label="t.language.pageTitle">
        <text id="tos-language-hint" class="tos-language__hint">{{ t.terms.languageRecovery }}</text>
        <!-- 条款语言是互斥单选(选一个,其余取消)。原先 role="button" + aria-pressed 被浏览器
             当 toggle button,读屏按复选框朗读(zentao #94)。改 radiogroup/radio + aria-checked。 -->
        <view class="tos-language__choices" role="radiogroup" :aria-label="t.terms.languageLabel">
          <view
            v-for="(language, li) in platformConfig.offeredLocales"
            :key="language.code"
            class="tos-language__choice active:opacity-70"
            :class="{ 'tos-language__choice--active': language.code === locale.code }"
            role="radio"
            :tabindex="language.code === locale.code ? 0 : -1"
            :aria-checked="language.code === locale.code ? 'true' : 'false'"
            @click="switchTermsLanguage(language.code)"
            @keydown.enter.prevent="switchTermsLanguage(language.code)"
            @keydown.space.prevent="switchTermsLanguage(language.code)"
            @keydown.left.prevent="moveTermsLanguage(li, -1)"
            @keydown.right.prevent="moveTermsLanguage(li, 1)"
          >
            <text>{{ language.nativeName }}</text>
          </view>
        </view>
      </view>

      <!-- Numbered sections -->
      <!-- No terms on screen (03 §3.4 整页): one centred result. A refusal's next step is 联系客服 (03 §3.4 无权限); a failed read
           gets the page's one 重新加载, busy while it reads and dimmed with the reason under it in the 429 window (03 §3.1, §3.5.2). -->
      <view v-if="loadError && (termsDenied || loadErrorKey === 'loadFailed')" role="alert">
        <EmptyState kind="recoverable-error" page :title="termsDenied ? (termsDenied === 'unknown' ? t.rewards.readDeniedShort : t.geoPolicyShort[termsDenied]) : loadError" :cta-label="t.ui.reload" :cta-busy="loadingTerms" :cta-disabled="termsCoolingDown" :cta-note="termsCoolingDown && !termsDenied ? t.ui.refreshFailed : undefined" @cta="retryTerms()">
          <!-- A refusal keeps its 重新加载 (it reads again) and adds its next step (03 §3.4 无权限). -->
          <NxButton v-if="termsDenied" class="tos-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </EmptyState>
      </view>
      <view v-else-if="loadError" class="tos-fail" role="alert">
        <text class="tos-fail__message">{{ loadError }}</text>
        <!-- Inside the 429 window 重试 is dimmed and the reason sits under it (03 §3.1 禁用, PLAN R5). -->
        <NxButton class="tos-fail__retry" variant="text" size="small" :label="t.ui.retry" :busy="loadingTerms" :disabled="termsCoolingDown" :aria-describedby="termsCoolingDown && !loadingTerms ? 'tos-retry-note' : undefined" @click="retryTerms()" />
        <text v-if="termsCoolingDown && !loadingTerms" id="tos-retry-note" class="tos-fail__note">{{ t.ui.refreshFailed }}</text>
      </view>
      <view v-else-if="loaded" class="tos-sections">
        <view v-for="b in blocks" :key="b.n" class="tos-block">
          <view class="tos-block__head">
            <text class="tos-block__num">{{ pad(b.n) }}</text>
            <text class="tos-block__title">{{ platformDisplayText(b.title) }}</text>
          </view>
          <text class="tos-block__body">{{ platformDisplayText(b.body) }}</text>
        </view>
      </view>
      <view v-else class="tos-fail"><text>{{ t.terms.loading }}</text></view>

      <!-- Risk disclosure cross-link -->
      <view class="tos-risk active:opacity-80" role="link" tabindex="0" @click="goRisk" @keydown.enter.prevent="goRisk($event)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
        <text class="tos-risk__t">{{ t.terms.riskLink }}</text>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand-2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
      </view>

    </view>
    <!-- Acknowledge & return is the page's main action, in the bottom bar (04 §4.0): the shared primary L as the lone floating
         button. While a language version blocks leaving, it is disabled and its description points at the language panel
         that says why (03 §3.1 禁用). -->
    <view v-if="!loadError && loaded" class="tos-bar nx-glass-bar">
      <NxButton class="tos-cta" variant="primary" size="large" data-system-chrome-primary :label="t.terms.gotIt" :disabled="exitBlocked" :aria-describedby="exitBlocked ? 'tos-language-hint' : undefined" @click="confirmTerms" />
    </view>
    <ToastHost />
  </StandalonePageShell>
</template>

<script setup lang="ts">
import { toast } from "@/store/ui";
import ToastHost from "@/components/toast-host.vue";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { onBackPress, onLoad, onShow, onHide } from "@dcloudio/uni-app";
import StandalonePageShell from "@/components/device/standalone-page-shell.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import { dateLocale } from "@/i18n/format";
import { formatLegalEffectiveDate } from "@/lib/legal-effective-date";
import { platformDisplayText } from "@/lib/brand-copy";
import { useT } from "@/i18n/use-t";
import { navBack, navTo } from "@/lib/route";
import { apiClient, apiRuntimeConfig, legalTermsApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { useLocaleStore } from "@/store/locale";
import { serverLanguage, type LocaleCode } from "@/i18n";
import { useConfig } from "@/store/config";
import { useApp } from "@/store/app";
import type { LegalTermsCurrent } from "@/api/legal-terms-api";
import {
  buildLegalTermsRoute,
  sameLegalTermsSession,
  sameLegalTermsRun,
  canonicalLegalTermsReturnTo,
  shouldBlockLegalTermsExit,
  type LegalTermsSessionFence,
} from "@/lib/legal-terms-gate";
import { pendingProfileLocaleHydration, isProfileLocaleHydrationError } from "@/lib/locale-profile-hydration";
import { retryCurrentProfileLocale } from "@/lib/locale-profile-sync-runtime";
import { captureRuntimeRevision } from "@/api/order-api";
import { createLegalTermsRequestFence } from "@/lib/legal-terms-request-fence";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useNow } from "@/composables/use-now";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import { remoteAccountScope } from "@/lib/remote-account-epoch";

const t = useT();
const locale = useLocaleStore();
const platformConfig = useConfig();
const app = useApp();
const serverTerms = ref<LegalTermsCurrent | null>(null);
const termsCurrent = ref(false);
const termsRetryable = ref(false);
const termsDenied = ref<GeoPolicyErrorKind | "unknown" | null>(null);
const termsRetryNotBefore = () => apiClient.readCooldownUntil?.(`/api/legal/terms/current?locale=${encodeURIComponent(serverLanguage(locale.code))}&jurisdiction=GLOBAL`) ?? 0;
const now = useNow();
const termsCoolingDown = computed(() => { void now.value; return Date.now() < termsRetryNotBefore(); });
const effectiveDate = computed(() => formatLegalEffectiveDate(serverTerms.value?.effectiveAt, dateLocale()));
type TermsErrorKey = "loadFailed" | "sessionChanged" | "runChanged" | "loginRequired" | "ackFailed" | "languageSyncFailed";
const loadErrorKey = ref<TermsErrorKey | null>(null);
const loadError = computed(() => {
  if (termsDenied.value === "unknown") return t.value.rewards.readDenied;
  if (termsDenied.value === "unavailable") return t.value.bankBinding.regionUnavailable;
  if (termsDenied.value) return t.value.geoPolicy[termsDenied.value];
  return !serverTerms.value && loadErrorKey.value ? t.value.terms[loadErrorKey.value] : null;
});
const confirming = ref(false);
const loadingTerms = ref(false);
const loaded = ref(!remoteApiEnabled);
const returnTo = ref("/pages/onboarding/intro");
const explicitReturn = ref(false);
const exitBlocked = computed(() => shouldBlockLegalTermsExit(remoteApiEnabled, !!currentSessionFence(), termsCurrent.value ? serverTerms.value : null));
const termsRequests = createLegalTermsRequestFence();
let termsPageVisible = true;
let confirmationGeneration = 0;

const blocks = computed(() => {
  if (serverTerms.value) return [...serverTerms.value.sections].sort((a, b) => a.sortOrder - b.sortOrder).map((section, index) => ({ n: index + 1, title: section.title, body: section.body }));
  if (remoteApiEnabled) return [];
  const w = t.value.terms;
  return [
    { n: 1, title: w.s1Title, body: w.s1Body },
    { n: 2, title: w.s2Title, body: w.s2Body },
    { n: 3, title: w.s3Title, body: w.s3Body },
    { n: 4, title: w.s4Title, body: w.s4Body },
    { n: 5, title: w.s5Title, body: w.s5Body },
    { n: 6, title: w.s6Title, body: w.s6Body },
    { n: 7, title: w.s7Title, body: w.s7Body },
  ];
});

onLoad((options) => {
  explicitReturn.value = typeof options?.return === "string" && options.return.length > 0;
  returnTo.value = canonicalLegalTermsReturnTo(options?.return, "/pages/onboarding/intro");
});
function showTermsPage() {
  termsPageVisible = true;
  void loadTerms();
}
function hideTermsPage() {
  termsPageVisible = false;
  confirmationGeneration += 1;
  confirming.value = false;
  termsRequests.invalidate();
  termsCurrent.value = false;
  loadingTerms.value = false;
}
onMounted(showTermsPage);
onShow(showTermsPage);
onHide(hideTermsPage);
onUnmounted(hideTermsPage);
function clearTerms() {
  termsRequests.invalidate();
  serverTerms.value = null;
  termsCurrent.value = false;
  termsDenied.value = null;
  termsRetryable.value = false;
  loadErrorKey.value = null;
  loaded.value = !remoteApiEnabled;
  loadingTerms.value = false;
}
const stopTermsSessionWatch = sessionVault.subscribe?.((_previous, _next, continuation) => {
  if (continuation) return;
  clearTerms();
  void loadTerms();
});
onUnmounted(() => stopTermsSessionWatch?.());
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => { clearTerms(); void loadTerms(); }, { flush: "sync" });
watch(() => app.accountBindingEpoch, () => { clearTerms(); void loadTerms(); });
watch(foregroundReadAllowed, allowed => {
  if (allowed && termsPageVisible && !termsRetryable.value) void loadTerms();
});
watch(() => locale.code, () => {
  // Clear synchronously: an acknowledgement for the previous language must not
  // briefly unlock the back button while this locale's server read is in flight.
  clearTerms();
  void loadTerms();
}, { flush: "sync" });
onBackPress(() => {
  if (blockRequiredExit()) return true;
  return false;
});

function currentSessionFence(): LegalTermsSessionFence | null {
  const session = sessionVault.read();
  if (!session?.accessToken) return null;
  return { accessToken: session.accessToken, userId: session.user.userId, sessionRevision: sessionVault.revision() };
}

async function loadTerms(retryRotation = true) {
  if (!remoteApiEnabled || !termsPageVisible || Date.now() < termsRetryNotBefore()) return;
  // A duplicate retry for the same language must share the in-flight read. A
  // language switch intentionally starts a fresh request so the new gate can
  // replace the previous locale without waiting for it to settle. Terms are
  // published in zh/en/vi; other interface languages read the English document.
  if (loadingTerms.value && termsRequests.isLatestLocale(serverLanguage(locale.code))) return;
  confirmationGeneration += 1;
  confirming.value = false;
  const request = termsRequests.start(serverLanguage(locale.code));
  const owner = remoteAccountScope.snapshot();
  const current = () => termsPageVisible && remoteAccountScope.isCurrent(owner)
    && termsRequests.isCurrent(request, serverLanguage(locale.code));
  loadingTerms.value = true;
  termsCurrent.value = false;
  const requestFence = currentSessionFence();
  try {
    const authenticated = !!requestFence;
    // Let the synchronous language-selection watcher register its profile write
    // before choosing a document that the server will later require for business.
    await Promise.resolve();
    if (requestFence) {
      const hydration = pendingProfileLocaleHydration({ accountId: `user:${requestFence.userId}`, revision: requestFence.sessionRevision ?? 0 });
      if (hydration) await hydration;
      if (!current()) return;
      if (!sameLegalTermsSession(requestFence, currentSessionFence())) throw new Error("LEGAL_TERMS_SESSION_CHANGED");
    }
    const snapshot = await legalTermsApi.current(request.locale, "GLOBAL", authenticated);
    if (!current()) return;
    if (!termsRequests.isCurrent(request, serverLanguage(locale.code), snapshot.requestedLocale)) {
      // A current response that claims a different requested locale is not an
      // acknowledgement for this screen. Keep the gate closed and retryable.
      serverTerms.value = null;
      loadErrorKey.value = "loadFailed";
      return;
    }
    if (requestFence && !sameLegalTermsSession(requestFence, currentSessionFence())) {
      if (retryRotation && isCurrentRefreshContinuation(requestFence)) {
        loadingTerms.value = false;
        await loadTerms(false);
        return;
      }
      serverTerms.value = null;
      loadErrorKey.value = "sessionChanged";
      return;
    }
    if (!sameLegalTermsRun(snapshot, captureRuntimeRevision().runId)) {
      serverTerms.value = null;
      loadErrorKey.value = "runChanged";
      return;
    }
    serverTerms.value = snapshot;
    termsCurrent.value = true;
    termsRetryable.value = false;
    termsDenied.value = null;
    loadErrorKey.value = null;
  } catch (error) {
    if (!current()) return;
    if (requestFence && !sameLegalTermsSession(requestFence, currentSessionFence())) {
      if (retryRotation && isCurrentRefreshContinuation(requestFence)) {
        loadingTerms.value = false;
        await loadTerms(false);
        return;
      }
      serverTerms.value = null;
      loadErrorKey.value = "sessionChanged";
      return;
    }
    if (isReadAuthorizationDenial(error)) termsDenied.value = geoPolicyErrorKind(error) ?? "unknown";
    termsRetryable.value = !termsDenied.value && isTransientReadFailure(error);
    if (!termsRetryable.value) serverTerms.value = null;
    loadErrorKey.value = isProfileLocaleHydrationError(error) ? "languageSyncFailed" : "loadFailed";
  } finally {
    if (termsRequests.isCurrent(request, serverLanguage(locale.code))) {
      loaded.value = true;
      loadingTerms.value = false;
    }
  }
}

useAutoRecovery({
  failed: () => termsRetryable.value && !loadingTerms.value,
  retry: () => loadTerms(),
  retryNotBefore: termsRetryNotBefore,
  repeatMs: 30_000,
});

function isCurrentRefreshContinuation(expected: LegalTermsSessionFence | null): boolean {
  const current = currentSessionFence();
  return !!expected && !!current && expected.userId === current.userId
    && sessionVault.isRefreshContinuation(expected.sessionRevision ?? -1);
}
function switchTermsLanguage(next: LocaleCode) {
  locale.setLocale(next);
}
/** 单选组的左右方向键:移一格并选上,焦点跟到新选中项(zentao #94,与 earn.vue moveRange 同形)。 */
function moveTermsLanguage(index: number, delta: number): void {
  const offered = platformConfig.offeredLocales;
  const next = offered[(index + delta + offered.length) % offered.length];
  if (!next) return;
  switchTermsLanguage(next.code);
  void nextTick(() => {
    if (typeof document === "undefined") return;
    document.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
  });
}

function repeatedKeyboardActivation(event?: Event): boolean {
  return Boolean((event as KeyboardEvent | undefined)?.repeat);
}

function retryTerms(event?: Event) {
  if (repeatedKeyboardActivation(event) || loadingTerms.value || Date.now() < termsRetryNotBefore()) return;
  if (loadErrorKey.value === "languageSyncFailed") retryCurrentProfileLocale();
  void loadTerms();
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

let lastRequiredExitNotice = Number.NEGATIVE_INFINITY;
function blockRequiredExit(): boolean {
  if (!shouldBlockLegalTermsExit(remoteApiEnabled, !!currentSessionFence(), termsCurrent.value ? serverTerms.value : null)) return false;
  const now = Date.now();
  if (now - lastRequiredExitNotice >= 3_000) {
    lastRequiredExitNotice = now;
    toast.info(t.value.terms.confirmRequired);
  }
  return true;
}

function goBack(event?: Event) {
  if (repeatedKeyboardActivation(event)) return;
  if (blockRequiredExit()) return;
  // The post-login gate reaches this page through reLaunch. H5 can still expose
  // a stale stack depth during the acknowledgement transition, making a generic
  // navigateBack pop to an empty hash. An explicit, validated return target is
  // authoritative and must be re-launched deterministically.
  if (explicitReturn.value) { navTo(returnTo.value); return; }
  navBack(returnTo.value);
}
function goRisk(event?: Event) {
  if (repeatedKeyboardActivation(event)) return;
  navTo(`/pages/me/risk-disclosure?return=${encodeURIComponent(buildLegalTermsRoute(returnTo.value))}&country=VN`);
}
function confirmTerms(event?: Event) {
  goBack(event);
}
</script>

<style scoped>
.tos-root {
  position: fixed;
  inset: 0;
  background: var(--v5-bg);
  overflow-y: auto;
}

/* This page is its own padded scrollport; the shell already reserves the status bar. */
.tos-header { top: 0 !important; }
.tos-header--blocked :deep(.spv-back) { opacity: 0.35; }

/* Body */
.tos-wrap {
  padding: 0 20px var(--nx-overlay-safe-bottom);
}
.tos-hero {
  margin-bottom: 18px;
}
.tos-language {
  margin: -4px 0 18px;
  padding: 12px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--v5-brand) 8%, var(--v5-surface));
  border: 1px solid var(--v5-border);
}
.tos-language__hint { display: block; font-size: 12px; line-height: 1.5; color: var(--v5-ink-2); }
.tos-language__choices { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.tos-language__choice { min-height: 36px; padding: 0 12px; display: grid; place-items: center; border-radius: 9999px; color: var(--v5-ink-2); background: var(--v5-surface-2); font-size: 12px; }
.tos-language__choice--active { color: var(--v5-on-brand); background: var(--v5-brand); }
.tos-eyebrow {
  display: block;
  font-family: var(--font-jet-mono), ui-monospace, monospace;
  font-size: 12px;
  letter-spacing: 0.16em;
  color: var(--v5-brand);
}
.tos-title {
  display: block;
  margin-top: 8px;
  font-family: var(--font-v5);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--v5-ink);
}
.tos-sub {
  display: block;
  margin-top: 10px;
  font-size: var(--ui-type-list-subtitle);
  line-height: 1.65;
  color: var(--v5-ink-3);
}

/* Numbered sections */
.tos-sections {
  padding: 2px 0;
  display: flex;
  flex-direction: column;
}
/* A read result, not an error banner: neutral text on the content's own inset (03 §3.4; 01 §1.1.1 status colours only with a status). */
.tos-fail {
  margin-top: 18px;
  padding: 16px;
  border-radius: 14px;
  color: var(--v5-ink-3);
  background: var(--v5-surface-2);
}
.tos-fail__retry.tos-fail__retry { display: flex; width: fit-content; margin: 8px 0 0 auto; }
.tos-fail__note {
  display: block;
  margin-top: 4px;
  text-align: right;
  font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);
  color: var(--v5-ink-3);
}
.tos-fail__message {
  display: block;
  line-height: 1.55;
}
.tos-block {
  padding: 14px 0;
}
.tos-block:not(:last-child) {
  border-bottom: 1px solid var(--v5-border);
}
.tos-block__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 5px;
}
.tos-block__num {
  font-family: var(--font-jet-mono), ui-monospace, monospace;
  font-size: 12px;
  color: var(--v5-brand);
}
.tos-block__title {
  font-size: var(--ui-type-section);
  font-weight: 600;
  color: var(--v5-ink);
  letter-spacing: -0.01em;
}
.tos-block__body {
  display: block;
  font-size: var(--ui-type-long-form);
  color: var(--v5-ink-2);
  line-height: var(--ui-type-long-form-lh);
}

/* Risk cross-link */
.tos-risk {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--v5-brand-2) 10%, transparent);
}
.tos-risk__t {
  flex: 1;
  font-size: 13px;
  font-weight: 600;
  color: var(--v5-brand-2);
}

/* Footer + CTA */
.tos-footer {
  display: block;
  margin-top: 18px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--v5-ink-4);
  text-align: center;
}
/* Bottom bar (04 §4.0): the page sets only position; form and skin come from the shared .nx-glass-bar rules. The text
   scrolls under it with room for the floating button (48 + its bottom offset + 16). */
.tos-bar { position: fixed; z-index: 40; display: flex; }
.tos-bar > .tos-cta { flex: 1; }
.tos-wrap.tos-wrap--bar { padding-bottom: calc(48px + var(--nx-tray-bottom) + 16px + var(--nx-overlay-safe-bottom)); }
.tos-support { margin-top: 8px; }
</style>
