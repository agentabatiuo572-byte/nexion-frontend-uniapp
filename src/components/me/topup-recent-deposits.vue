<!--
  TopupRecentDeposits — 「最近充值」 on the top-up home (04 §4.4 USDT 充值, boards 01, 02): this account's on-chain deposits
  (GET /api/deposits) and bank top-ups (the deposits store) in one list, newest first, in the shared DepositRecordRow
  (row taps as before: bank rows open the bills page, a credited on-chain row opens its transaction page, other rows
  copy their id). The unit is written once beside the section title (03 §3.6.1). Moved from deposit-usdt-pane with its
  reads, polling and recovery unchanged: still placeholder rows while the first read runs, 「—」 when a read failed and
  nothing is known (03 §3.4), 「还没有充值记录」 when both histories are read and empty. No address or policy is read here.
-->
<template>
  <view class="trd">
    <view class="trd-sec"><text class="trd-sec__t">{{ t.topupChrome.recentDeposits }}</text><text v-if="rows.length" class="trd-sec__u">{{ t.topupFlow.unitHead }}</text></view>
    <!-- Bank rows kept from the last confirmed read while a re-read fails: one line under the title naming them, so fresh
         on-chain rows are not read as stale; no button (03 §3.4, R2). -->
    <view v-if="bankRetained && rows.some(row => row.channel === 'bank-vietqr')" class="trd-note" role="status">
      <svg class="trd-note__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
      <text>{{ t.topupChrome.bankRetained }}</text>
    </view>
    <view class="trd-card">
      <!-- Bank history withdrawn by a denied read (R4): the result in place, first, with the support exit in the row (04 §4.4,
           as the below-minimum row); on-chain rows follow as usual, and it never reads as "no bank top-ups". -->
      <view v-if="bankDenialMessage" class="trd-denied" role="status">
        <svg class="trd-note__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg>
        <text class="trd-denied__t">{{ bankDenialMessage }}</text>
        <NxButton class="trd-denied__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="openBankSupport" />
      </view>
      <DepositRecordRow v-for="record in rows" :key="record.depositId" :record="record" />
      <view v-if="loading && rows.length === 0" class="trd-sk" role="status" :aria-label="t.bankWithdrawal.loading">
        <view class="trd-sk__b" style="width: 40px; height: 40px; border-radius: 12px" /><view class="trd-sk__main"><view class="trd-sk__b" style="width: 96px; height: 14px" /><view class="trd-sk__b" style="width: 168px; height: 12px; margin-top: 8px" /></view><view class="trd-sk__b" style="width: 56px; height: 16px" />
      </view>
      <!-- A failed history read is unknown, not empty: 「—」 that recovers on its own (03 §3.4, §3.5.2). -->
      <!-- With the bank part answered by the denial row, 「—」 stays only for an unknown on-chain list. -->
      <text v-else-if="bankDenialMessage ? rows.length === 0 && chainFailed && !chainLoaded : unknown" class="trd-unknown">—</text>
      <view v-else-if="empty" class="trd-empty" role="status">
        <NxIconTile tone="muted" size="m"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M19 12l-7 7-7-7" /></svg></NxIconTile>
        <text class="trd-empty__t">{{ t.topupChrome.noDepositsYet }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxButton from "@/components/ui/nx-button.vue";
import DepositRecordRow from "@/components/me/deposit-record-row.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { geoPolicyErrorKind, geoPolicyUserMessage } from "@/api/geo-policy-error";
import { navTo } from "@/lib/route";
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { chainDepositRecords, type DepositListRecord } from "@/lib/deposit-records";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import { useApp } from "@/store/app";
import { readWalletAfterObservedCredit } from "@/lib/usdt-address-access";
import { useAuth } from "@/store/auth";
import { useDeposits } from "@/store/deposits";
import { useT } from "@/i18n/use-t";

const t = useT();
const dep = useDeposits();
const app = useApp();
const auth = useAuth();
const sessionReady = computed(() => {
  void app.accountBindingEpoch;
  return binarySessionReady({
    remote: fundsServerEnabled, authenticated: auth.isAuthenticated, accountId: auth.accountId,
    appAccountKey: app.accountKey, sessionUserId: sessionVault.read()?.user.userId ?? null,
  });
});

// ── On-chain history (GET /api/deposits) ──
const chainRecords = ref<DepositListRecord[]>([]);
const chainLoaded = ref(false);
const chainFailed = ref(false);
const chainReading = ref(false);
let generation = 0;
let nextPollAt = 0;
let pageVisible = true;
let pollTimer: ReturnType<typeof setInterval> | undefined;
// Credited on-chain deposits seen by this list (null until the first read): a newly credited one refreshes the wallet, so
// the purchase banner and 「返回继续支付」 turn covered (patch ND3).
let creditedSeen: Set<string> | null = null;
async function refreshChain(): Promise<void> {
  if (!fundsServerEnabled || !sessionReady.value || !pageVisible || chainReading.value) return;
  if (Date.now() < cregisDepositApi.listRetryNotBefore()) {
    chainFailed.value = true;
    return;
  }
  const run = generation;
  const current = () => run === generation && sessionReady.value && pageVisible;
  chainReading.value = true;
  try {
    const rows = chainDepositRecords(await cregisDepositApi.list());
    if (!current()) return;
    chainLoaded.value = true;
    chainFailed.value = false;
    chainRecords.value = rows;
    const credited = rows.filter((row) => row.status === "credited").map((row) => row.depositId);
    const seen = creditedSeen;
    if (seen && credited.some((id) => !seen.has(id))) readWalletAfterObservedCredit();
    creditedSeen = new Set(credited);

  } catch (cause) {
    if (!current()) return;
    if (!isTransientReadFailure(cause)) {
      chainLoaded.value = false;
      chainRecords.value = [];
    }
    chainFailed.value = true;
  } finally {
    if (current()) {
      chainReading.value = false;
      nextPollAt = Date.now() + 30_000 + Math.floor(Math.random() * 15_001);
    }
  }
}
useAutoRecovery({
  failed: () => fundsServerEnabled && sessionReady.value && !chainReading.value && chainFailed.value,
  retry: refreshChain,
  retryNotBefore: cregisDepositApi.listRetryNotBefore,
  repeatMs: 30_000,
});
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch], ([ready]) => {
  if (!fundsServerEnabled) return;
  generation++;
  chainReading.value = false;
  creditedSeen = null;
  chainRecords.value = [];
  chainLoaded.value = false;
  chainFailed.value = false;
  if (ready) void refreshChain();
}, { immediate: true, flush: "sync" });
onMounted(() => {
  if (fundsServerEnabled) pollTimer = setInterval(() => {
    if (!pageVisible || (typeof document !== "undefined" && document.hidden)) return;
    if (!chainFailed.value && Date.now() >= nextPollAt) void refreshChain();
  }, 1_000);
});
onShow(() => {
  pageVisible = true;
  if (fundsServerEnabled) void refreshChain();
});
onHide(() => {
  pageVisible = false;
  generation++;
  chainReading.value = false;
});
onUnmounted(() => {
  pageVisible = false;
  generation++;
  if (pollTimer) clearInterval(pollTimer);
});

// ── One list: on-chain rows and this account's bank rows, newest first ──
// The denial row sits beside on-chain rows, so its own result names the bank channel; a region that cannot be confirmed is a
// result only (no retry here). Other region results keep their geoPolicy copy (R4 order).
const bankDenialMessage = computed(() => {
  const cause = sessionReady.value ? dep.paymentDenial?.cause : undefined;
  if (cause === undefined) return "";
  return geoPolicyErrorKind(cause) === "unavailable" ? t.value.topupChrome.regionUnavailable
    : geoPolicyUserMessage(cause, t.value.geoPolicy) ?? t.value.topupChrome.bankDenied;
});
const bankRetained = computed(() => dep.paymentListConfirmedAt !== null && !!dep.paymentListFailure);
function openBankSupport() { void navTo("/pages/support/messages"); }
defineExpose({ bankRetained, bankDenialMessage, openBankSupport });
const rows = computed<DepositListRecord[]>(() => {
  if (!fundsServerEnabled) return dep.records.filter((row) => isVisibleUsdtNetwork(row.channel)).sort((a, b) => b.createdAt - a.createdAt);
  if (!sessionReady.value) return [];
  const bank = dep.currentAccountKey() === app.accountKey ? dep.records.filter((row) => row.channel === "bank-vietqr") : [];
  return [...chainRecords.value, ...bank].sort((a, b) => b.createdAt - a.createdAt);
});
const bankUnknown = computed(() => fundsServerEnabled && dep.paymentListConfirmedAt === null);
const loading = computed(() => !bankDenialMessage.value
  && (bankUnknown.value && !dep.paymentListFailure || fundsServerEnabled && !chainLoaded.value && !chainFailed.value));
const unknown = computed(() => rows.value.length === 0 && !loading.value
  && (bankUnknown.value || fundsServerEnabled && !chainLoaded.value && chainFailed.value));
const empty = computed(() => rows.value.length === 0 && !loading.value && !unknown.value && !bankDenialMessage.value);
</script>

<style scoped>
.trd-sec { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: var(--ui-space-section-gap, 32px) 0 12px; }
.trd-sec__t { color: var(--v5-ink); font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); white-space: nowrap; }
.trd-sec__u { color: var(--v5-ink-3); font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space: nowrap; }
.trd-card { overflow: hidden; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
/* Still placeholder row of the row's own size (03 §3.4 初始加载; 03 §3.5 读取中用同尺寸的静止占位行). */
.trd-sk { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
.trd-card > :deep(.dep-row) + .trd-sk { border-top: 1px solid var(--v5-border); }
.trd-sk__main { flex: 1; min-width: 0; }
.trd-sk__b { border-radius: 8px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
/* Notice lines (design rules: incomplete-read notices in the warning colour with an icon): 辅助说明 role, warning ink. */
.trd-note { display: flex; align-items: flex-start; gap: 8px; margin: -8px 4px 12px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.trd-note__icon { flex: none; margin-top: 2px; }
/* The denial row sits in the card at a row's height; the support link keeps one line and moves under the text when it cannot fit. */
.trd-denied { display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; min-height: 64px; padding: 10px 8px 10px 16px; box-sizing: border-box; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.trd-denied .trd-note__icon { align-self: flex-start; margin-top: 12px; }
.trd-denied__t { flex: 1 1 160px; min-width: 0; padding: 10px 0; overflow-wrap: break-word; }
.trd-denied__support { flex: none; margin-left: auto; }
.trd-denied + :deep(.dep-row) { border-top: 1px solid var(--v5-border); }
.trd-unknown { display: block; padding: 22px 0; text-align: center; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.trd-empty { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
/* 10.1 空态说明: 13/18, 400, 辅助色 at every width. */
.trd-empty__t { flex: 1; min-width: 0; color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
@media (max-width: 374px) { .trd-sk, .trd-empty, .trd-denied { min-height: 56px; } }
</style>
