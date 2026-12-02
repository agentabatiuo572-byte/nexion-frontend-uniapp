<template>
  <AppChassis active="me">
    <SubPageHeader back="/pages/me/me" :title="t.bankWithdrawal.chooseMethod" />
    <!-- P-45: each method is a card (medal, title, hint); the payout address / bank account is not shown here. -->
    <!-- The config read failed and nothing is confirmed: one page-centre result with the only 重新加载 (03 §3.4 整页没有可显示内容,
         §3.5.2), as the bank pages, in place of the method cards. A temporary failure greys the button until the shared cooldown ends
         and says why; a refusal says so with no cooldown note. It stays through a retry until a read confirms the config. With an
         unresolved USDT withdrawal stored here (pending) the cards stay as they are, so its original command can still be resumed. -->
    <EmptyState v-if="pageResult" kind="recoverable-error" page role="status" title-id="withdraw-methods-result"
      :title="configDenied ? t.rewards.readDeniedShort : t.empty.errorTitle" :cta-label="t.ui.reload" :cta-disabled="cooling"
      :cta-note="cooling && !configDenied ? t.ui.refreshFailed : undefined" :cta-busy="checking" @cta="load">
      <NxButton v-if="configDenied" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
    </EmptyState>
    <view v-else class="withdraw-methods">
      <text class="intro">{{ t.bankWithdrawal.chooseMethodHint }}</text>
      <view class="method" role="button" tabindex="0" data-testid="withdraw-method-usdt" :aria-disabled="!canOpenUsdt" @click="openUsdt" @keydown.enter.prevent="openUsdt" @keydown.space.prevent="openUsdt">
        <view class="method-top">
          <view class="method-icon method-icon--usdt" aria-hidden="true"><view class="method-coin"><UsdtCoin /></view></view>
          <view class="method-copy"><text class="method-title">USDT</text><text class="method-note">{{ pending ? t.bankWithdrawal.resumeUsdt : t.bankWithdrawal.usdtMethodHint }}</text></view>
          <svg class="method-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </view>
      </view>
      <view class="method" role="button" tabindex="0" data-testid="withdraw-method-bank" :aria-disabled="!canOpenBank" @click="openBank" @keydown.enter.prevent="openBank" @keydown.space.prevent="openBank">
        <view class="method-top">
          <view class="method-icon method-icon--object" aria-hidden="true"><NxObjectIcon kind="bank-card" /></view>
          <view class="method-copy"><text class="method-title">{{ t.bankWithdrawal.bankMethod }}</text><text class="method-note">{{ bankNote }}</text></view>
          <svg v-if="canOpenBank" class="method-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </view>
      </view>
      <!-- Use a view: uni-app wraps text in a span that escapes the existing clip pattern. -->
      <view class="method-sr-only" role="status" aria-live="polite" aria-atomic="true">{{ bankNote }}</view>
      <view v-if="!checking && !recoveryKnown && !pageResult" class="reload" role="button" tabindex="0" @click="load" @keydown.enter.prevent="load" @keydown.space.prevent="load"><text>{{ t.bankWithdrawal.reload }}</text></view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import { isReadAuthorizationDenial } from "@/lib/remote-read-failure";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, ref, watch } from "vue";
import { onShow, onHide, onUnload } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { readWithdrawAttempt } from "@/lib/withdraw-attempt";
import { navTo, rememberReturnFocus, restoreReturnFocus } from "@/lib/route";
import { apiClient, apiRuntimeConfig } from "@/api/runtime";
import { createBankWithdrawalApi } from "@/api/bank-withdrawal-api";

const t = useT(), app = useApp();
const pending = ref(readWithdrawAttempt(app.accountKey));
const checking = ref(false), recoveryKnown = ref(false), bankIntent = ref(false);
const bankEnabled = ref(false);
const readFailed = ref(false);
const configDenied = ref(false);
const bankApi = createBankWithdrawalApi(apiClient);
let revision = 0, visible = false;
const canOpenUsdt = computed(() => !!pending.value || (!checking.value && recoveryKnown.value && !bankIntent.value));
const bankUnavailable = computed(() => recoveryKnown.value && !bankIntent.value && !bankEnabled.value);
const bankNote = computed(() => checking.value ? t.value.bankWithdrawal.loading
  : configDenied.value ? t.value.rewards.readDenied : !recoveryKnown.value ? t.value.bankWithdrawal.recoveryUnavailable
  : bankIntent.value ? t.value.bankWithdrawal.resumeBank
  : bankUnavailable.value ? t.value.bankWithdrawal.unavailable : t.value.bankWithdrawal.bankMethodHint);
const canOpenBank = computed(() => (!pending.value || bankIntent.value || !recoveryKnown.value) && !checking.value && !bankUnavailable.value);
async function load() {
  if (!visible || !foregroundReadAllowed() || checking.value) return;
  if (Date.now() < bankApi.configRetryNotBefore()) {
    readFailed.value = true;
    return;
  }
  const currentRevision = ++revision, account = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const current = () => visible && currentRevision === revision && account === app.accountKey && epoch === app.accountBindingEpoch
    && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
  if (!configDenied.value) readFailed.value = false;
  pending.value = readWithdrawAttempt(account); checking.value = true; recoveryKnown.value = false; bankIntent.value = false; bankEnabled.value = false;
  try {
    const config = await bankApi.config(); if (!current()) return;
    readFailed.value = configDenied.value = false;
    recoveryKnown.value = config.unresolvedIntent !== undefined; bankIntent.value = !!config.unresolvedIntent; bankEnabled.value = config.enabled;
  } catch (cause) {
    if (current()) {
      if (isReadAuthorizationDenial(cause)) configDenied.value = true;
      readFailed.value = true;
    }
  }
  finally { if (current()) checking.value = false; }
}
useAutoRecovery({ failed: () => readFailed.value && !configDenied.value && !checking.value, retry: load, retryNotBefore: bankApi.configRetryNotBefore, repeatMs: 30_000 });
// Display only. A temporary failure clears readFailed when its retry starts, so the result is held until a read confirms the
// config (or the account changes) instead of flashing the cards on every retry; the clock re-checks the cooldown each second.
const failedResult = ref(false);
const pageResult = computed(() => failedResult.value && !pending.value);
watch([readFailed, recoveryKnown], ([failed, known]) => { if (known) failedResult.value = false; else if (failed) failedResult.value = true; });
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | undefined;
watch(failedResult, (shown) => {
  clearInterval(clock);
  clock = shown ? setInterval(() => { now.value = Date.now(); }, 1000) : undefined;
});
const cooling = computed(() => { void now.value; void checking.value; return Date.now() < bankApi.configRetryNotBefore(); });
function reset() { failedResult.value = false; revision++; configDenied.value = readFailed.value = checking.value = false; recoveryKnown.value = false; bankIntent.value = false; pending.value = readWithdrawAttempt(app.accountKey); if (visible) void load(); }
watch(() => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, reset);
// Back from the network list (all networks closed, or back): focus returns to USDT, else to a method still open (DS-A13).
onShow(() => { restoreReturnFocus(".withdraw-methods .method:not([aria-disabled='true'])"); visible = true; void load(); });
onHide(() => { visible = false; revision++; checking.value = false; });
watch(foregroundReadAllowed, (allowed, previous) => { if (visible && allowed && !previous && readFailed.value) void load(); });
onUnload(() => { visible = false; revision++; clearInterval(clock); });
// An unresolved USDT attempt resumes on the withdraw page itself (it restores the frozen network); otherwise choose a network first.
function openUsdt() {
  if (!canOpenUsdt.value) return;
  rememberReturnFocus();
  navTo(pending.value ? "/pages/me/wallet-withdraw" : "/pages/me/wallet-withdraw-network");
}
function openBank() {
  pending.value = readWithdrawAttempt(app.accountKey);
  if (canOpenBank.value) navTo("/pages/me/wallet-withdraw-bank");
}
</script>

<style scoped>
.withdraw-methods { padding: 0 16px 32px; color: var(--v5-ink); }
.method-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.intro { display: block; margin: -1px 4px 12px; color: var(--v5-ink-3); font: 400 13px/20px var(--font-v5); }
.method { position: relative; display: block; margin-bottom: 12px; padding: 16px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); cursor: pointer; }
.method-top { display: flex; align-items: center; gap: 14px; }
.method-icon { display: grid; place-items: center; flex: none; width: 48px; height: 48px; border-radius: var(--v5-radius-m); }
/* Tokens and the bank card are objects: they sit straight on the card, no tinted tile behind them. */
/* The shared USDT coin (usdt-coin.vue) inside the method tile. */
.method-coin { width: 40px; height: 40px; }
.method-icon--object { padding: 2px; }
.method-copy { flex: 1; min-width: 0; }
.method-title { display: block; font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.method-note { display: block; color: var(--v5-ink-3); font: 400 13px/20px var(--font-v5); }
.method-chev { flex: none; color: var(--v5-ink-4); }
.reload { display: inline-flex; align-items: center; min-height: 44px; margin-left: 4px; color: var(--v5-brand); font: 500 13px/18px var(--font-v5); cursor: pointer; }
.method[aria-disabled="true"] { opacity: .5; cursor: default; }
.method[aria-disabled="true"]:active { transform: none; }
.method:focus-visible, .reload:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
</style>
