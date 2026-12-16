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
    <!-- Both methods confirmed closed and nothing of the user's own is open (C03): one page-centre empty result (03 §3.4,
         10.1 缺省页标题), support at the bottom. -->
    <EmptyState v-else-if="noMethods" kind="empty-list" page role="status" title-id="withdraw-methods-none" :title="t.bankWithdrawal.noMethodTitle" />
    <view v-else class="withdraw-methods">
      <!-- Both closed with an open original (C04): the empty state, then one row per original into its own page; these are
           the user's open withdrawals, not new methods (03 §3.5 列表行). The bank row stands for the bank page's one recovery
           entry (quote, in flight or several), so it carries no amount. -->
      <template v-if="originalsOnly">
        <view class="none" role="status">
          <view class="none__ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="m5.7 5.7 12.6 12.6" /></svg></view>
          <text class="none__t">{{ t.bankWithdrawal.noMethodTitle }}</text>
        </view>
        <view class="orig">
          <NxListRow v-if="bankIntent" data-testid="withdraw-method-bank" :title="t.bankWithdrawal.pendingBankTitle" @click="openBank">
            <template #leading><NxObjectIcon kind="bank-card" /></template>
          </NxListRow>
          <NxListRow v-if="pending" data-testid="withdraw-method-usdt" :title="t.bankWithdrawal.pendingUsdtTitle" :subtitle="pendingAmount" :aria-label="`${t.bankWithdrawal.pendingUsdtTitle}, ${pendingAmount}`" @click="openUsdt">
            <template #leading><view class="orig__coin"><UsdtCoin /></view></template>
          </NxListRow>
        </view>
      </template>
      <template v-else>
      <view v-if="showUsdt" class="method" role="button" tabindex="0" data-testid="withdraw-method-usdt" :aria-disabled="!canOpenUsdt" @click="openUsdt" @keydown.enter.prevent="openUsdt" @keydown.space.prevent="openUsdt">
        <view class="method-top">
          <view class="method-icon method-icon--usdt" aria-hidden="true"><view class="method-coin"><UsdtCoin /></view></view>
          <view class="method-copy"><text class="method-title">USDT</text><text class="method-note">{{ usdtNote }}</text></view>
          <svg class="method-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </view>
      </view>
      <view v-if="showBank" class="method" role="button" tabindex="0" data-testid="withdraw-method-bank" :aria-disabled="!canOpenBank" @click="openBank" @keydown.enter.prevent="openBank" @keydown.space.prevent="openBank">
        <view class="method-top">
          <view class="method-icon method-icon--object" aria-hidden="true"><NxObjectIcon kind="bank-card" /></view>
          <view class="method-copy"><text class="method-title">{{ t.bankWithdrawal.bankMethod }}</text><text class="method-note">{{ bankNote }}</text></view>
          <svg v-if="canOpenBank" class="method-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        </view>
      </view>
      </template>
      <!-- Use a view: uni-app wraps text in a span that escapes the existing clip pattern. -->
      <view class="method-sr-only" role="status" aria-live="polite" aria-atomic="true">{{ bankNote }}</view>
    </view>
    <!-- No method left (C03, C04): support is the way forward for a new withdrawal, a single floating primary (04.0, 04.4). -->
    <template #pageFixed>
      <view v-if="noMethods || originalsOnly" class="methods-bar nx-glass-bar"><NxButton class="methods-bar__btn" variant="primary" :label="t.help.contactSupportAction" @click="navTo('/pages/me/support')" /></view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import UsdtCoin from "@/components/ui/usdt-coin.vue";
import { isReadAuthorizationDenial } from "@/lib/remote-read-failure";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, nextTick, ref, watch } from "vue";
import { onShow, onHide, onUnload } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxObjectIcon from "@/components/ui/nx-object-icon.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import NxListRow from "@/components/ui/nx-list-row.vue";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { useT } from "@/i18n/use-t";
import { useApp } from "@/store/app";
import { readWithdrawAttempt } from "@/lib/withdraw-attempt";
import { navTo, rememberReturnFocus, restoreReturnFocus } from "@/lib/route";
import { apiClient, apiRuntimeConfig, withdrawalApi } from "@/api/runtime";
import { createBankWithdrawalApi, type BankConfig } from "@/api/bank-withdrawal-api";
import { bankWithdrawalClosed, bankWithdrawalReadIncomplete } from "@/lib/bank-withdrawal-state";
import { usdtWithdrawalClosed, usdtWithdrawalReadIncomplete, type WithdrawalPolicy } from "@/api/withdrawal-api";

const t = useT(), app = useApp();
const pending = ref(readWithdrawAttempt(app.accountKey));
const checking = ref(false);
const bankConfig = ref<BankConfig | null>(null), policy = ref<WithdrawalPolicy | null>(null);
const recoveryKnown = computed(() => bankConfig.value?.unresolvedIntent !== undefined);
const bankIntent = computed(() => !!bankConfig.value?.unresolvedIntent);
const readFailed = ref(false), policyFailed = ref(false);
const configDenied = ref(false), policyDenied = ref(false);
const bankApi = createBankWithdrawalApi(apiClient);
let revision = 0, visible = false;
const bankClosed = computed(() => policy.value?.j1State === "DISABLED" || bankWithdrawalClosed(bankConfig.value));
const usdtClosed = computed(() => usdtWithdrawalClosed(policy.value));
const showUsdt = computed(() => !!pending.value || !usdtClosed.value);
const showBank = computed(() => bankIntent.value || !recoveryKnown.value || !bankClosed.value);
// CHAN-UI: Use allClosed for the approved no-methods result and keep the existing original-intent entries.
const allClosed = computed(() => bankClosed.value && usdtClosed.value);
defineExpose({ allClosed });
// Display only: J1 can close both while the bank config is unread, so the empty results wait for the config to say whether a
// bank original is open; until then the cards keep their reading state.
const noMethods = computed(() => allClosed.value && recoveryKnown.value && !bankIntent.value && !pending.value);
const originalsOnly = computed(() => allClosed.value && recoveryKnown.value && (bankIntent.value || !!pending.value));
const pendingAmount = computed(() => pending.value ? `${formatTruncatedAmount(pending.value.amount)}\u00A0USDT` : undefined);
const canOpenUsdt = computed(() => showUsdt.value
  && (!!pending.value || (!checking.value && recoveryKnown.value && !bankIntent.value)));
const usdtNote = computed(() => pending.value ? t.value.bankWithdrawal.resumeUsdt
  : checking.value ? t.value.bankWithdrawal.loading
  : policyDenied.value ? t.value.rewards.readDenied
  // Unread is not closed (C01): the card stays openable and the network page reads again, so no read-failure note (03 §3.5.2).
  : t.value.bankWithdrawal.usdtMethodHint);
const bankNote = computed(() => checking.value ? t.value.bankWithdrawal.loading
  : configDenied.value ? t.value.rewards.readDenied : !recoveryKnown.value ? t.value.walletV3.methodReadRetrying
  : bankIntent.value ? t.value.bankWithdrawal.resumeBank
  : bankWithdrawalReadIncomplete(bankConfig.value) || policyFailed.value || policy.value?.j1State === "UNKNOWN"
    ? t.value.walletV3.methodReadRetrying
  : bankConfig.value?.enabled === false ? t.value.bankWithdrawal.unavailable : t.value.bankWithdrawal.bankMethodHint);
const canOpenBank = computed(() => showBank.value && !checking.value
  && (!pending.value || bankIntent.value || !recoveryKnown.value));
async function load() {
  if (!visible || !foregroundReadAllowed() || checking.value) return;
  const currentRevision = ++revision, account = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const current = () => visible && currentRevision === revision && account === app.accountKey && epoch === app.accountBindingEpoch
    && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
  pending.value = readWithdrawAttempt(account);
  checking.value = true;
  const readBank = async () => {
    if (Date.now() < bankApi.configRetryNotBefore()) { readFailed.value = true; return; }
    try {
      const next = await bankApi.config();
      if (!current()) return;
      bankConfig.value = next;
      readFailed.value = configDenied.value = false;
    } catch (cause) {
      if (!current()) return;
      configDenied.value = isReadAuthorizationDenial(cause);
      bankConfig.value = null;
      readFailed.value = true;
    }
  };
  const readPolicy = async () => {
    if (Date.now() < (withdrawalApi.policyRetryNotBefore?.() ?? 0)) { policyFailed.value = true; return; }
    try {
      const next = await withdrawalApi.policy();
      if (!current()) return;
      policy.value = next;
      policyFailed.value = policyDenied.value = false;
    } catch (cause) {
      if (!current()) return;
      policyDenied.value = isReadAuthorizationDenial(cause);
      policy.value = null;
      policyFailed.value = true;
    }
  };
  try { await Promise.all([readBank(), readPolicy()]); }
  finally { if (current()) checking.value = false; }
}
const retryAt = () => Math.max(bankApi.configRetryNotBefore(), withdrawalApi.policyRetryNotBefore?.() ?? 0);
useAutoRecovery({
  failed: () => !checking.value && (!configDenied.value && (readFailed.value || bankWithdrawalReadIncomplete(bankConfig.value))
    || !policyDenied.value && (policyFailed.value || usdtWithdrawalReadIncomplete(policy.value))),
  retry: load, retryNotBefore: retryAt, repeatMs: 30_000,
});
// Display only. A temporary failure clears readFailed when its retry starts, so the result is held until a read confirms the
// config (or the account changes) instead of flashing the cards on every retry; the clock re-checks the cooldown each second.
const failedResult = ref(false);
// CHAN-UI: Partial reads keep the existing method cards and their automatic recovery.
// Use the approved per-method reading state here when its presentation is ready.
const pageResult = computed(() => failedResult.value && !pending.value && !policy.value);
watch([readFailed, recoveryKnown], ([failed, known]) => { if (known) failedResult.value = false; else if (failed) failedResult.value = true; });
// A read that recovers (on its own or from 重新加载) removes the result; when focus sat in it (its title or button), move it to
// the first method instead of letting it drop to the page (DS-A13). Checked before the update, while the result is still in the
// page; the cards stay locked until both reads end, so the move waits for checking and skips it if focus went elsewhere meanwhile.
let refocusMethods = false;
watch(pageResult, (shown, wasShown) => {
  if (shown || !wasShown || typeof document === "undefined") return;
  refocusMethods = !!document.getElementById("withdraw-methods-result")?.closest(".nx-empty")?.contains(document.activeElement);
});
watch([pageResult, checking], ([shown, busy]) => {
  if (!refocusMethods || shown || busy) return;
  refocusMethods = false;
  void nextTick(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(".withdraw-methods :is(.method, .nx-list-row):not([aria-disabled='true']), #withdraw-methods-none")?.focus();
  });
});
const now = ref(Date.now());
let clock: ReturnType<typeof setInterval> | undefined;
watch(failedResult, (shown) => {
  clearInterval(clock);
  clock = shown ? setInterval(() => { now.value = Date.now(); }, 1000) : undefined;
});
const cooling = computed(() => { void now.value; void checking.value; return Date.now() < retryAt(); });
function reset() {
  failedResult.value = false;
  revision++;
  configDenied.value = readFailed.value = policyDenied.value = policyFailed.value = checking.value = false;
  bankConfig.value = policy.value = null;
  pending.value = readWithdrawAttempt(app.accountKey);
  if (visible) void load();
}
watch(() => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, reset);
// Back from the network list (all networks closed, or back): focus returns to USDT, else to a method still open, else to the
// page's result title when no method is shown (03 §3.5, DS-A13).
onShow(async () => {
  visible = true;
  await load();
  if (visible) restoreReturnFocus(".withdraw-methods :is(.method, .nx-list-row):not([aria-disabled='true']), #withdraw-methods-result, #withdraw-methods-none");
});
onHide(() => { visible = false; revision++; checking.value = false; });
watch(foregroundReadAllowed, (allowed, previous) => { if (visible && allowed && !previous && (readFailed.value || policyFailed.value)) void load(); });
onUnload(() => { visible = false; revision++; clearInterval(clock); });
// An unresolved USDT attempt resumes on the withdraw page itself (it restores the frozen network); otherwise choose a network first.
function openUsdt() {
  if (!canOpenUsdt.value) return;
  rememberReturnFocus();
  navTo(pending.value ? "/pages/me/wallet-withdraw" : "/pages/me/wallet-withdraw-network");
}
function openBank() {
  pending.value = readWithdrawAttempt(app.accountKey);
  if (!canOpenBank.value) return;
  rememberReturnFocus();
  navTo("/pages/me/wallet-withdraw-bank");
}
</script>

<style scoped>
.withdraw-methods { padding: 0 16px 32px; color: var(--v5-ink); }
.method-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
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
/* In-card empty state (C04, approved 04d card state) and the originals' list card under it. */
.none { display: flex; flex-direction: column; align-items: center; padding: 28px 20px 24px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); text-align: center; }
.none__ic { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: var(--v5-ink-2); background: color-mix(in srgb, var(--v5-ink-3) 16%, transparent); }
.none__t { margin-top: 12px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); overflow-wrap: break-word; }
.orig { margin-top: var(--ui-space-card-gap, 12px); overflow: hidden; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.orig > .nx-list-row + .nx-list-row { border-top: 1px solid var(--v5-border); }
/* Both originals are content rows (the user's open withdrawals), so the bank row without an amount keeps the 500 title too
   (03 §3.5 列表行标题, board C04). */
.orig :deep(.nx-list-row__title) { font-weight: var(--ui-type-list-title-weight); }
.orig__coin { width: 36px; height: 36px; }
/* The leading slot is 32 on small screens (10.3): the coin fills it instead of spilling over. */
@media (max-width: 374px) { .orig__coin { width: 32px; height: 32px; } }
.methods-bar { position: absolute; z-index: 36; display: flex; }
.methods-bar__btn { display: flex; flex: 1 1 0; }
.method[aria-disabled="true"]:active { transform: none; }
.method:focus-visible, .reload:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
</style>
