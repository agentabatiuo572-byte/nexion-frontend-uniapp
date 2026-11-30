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
    <view class="trd-card">
      <DepositRecordRow v-for="record in rows" :key="record.depositId" :record="record" />
      <view v-if="loading && rows.length === 0" class="trd-sk" role="status" :aria-label="t.bankWithdrawal.loading">
        <view class="trd-sk__b" style="width: 40px; height: 40px; border-radius: 12px" /><view class="trd-sk__main"><view class="trd-sk__b" style="width: 96px; height: 14px" /><view class="trd-sk__b" style="width: 168px; height: 12px; margin-top: 8px" /></view><view class="trd-sk__b" style="width: 56px; height: 16px" />
      </view>
      <!-- A failed history read is unknown, not empty: 「—」 that recovers on its own (03 §3.4, §3.5.2). -->
      <text v-else-if="unknown" class="trd-unknown">—</text>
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
import DepositRecordRow from "@/components/me/deposit-record-row.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { cregisDepositApi, fundsServerEnabled, sessionVault } from "@/api/runtime";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { isTransientReadFailure } from "@/lib/remote-read-failure";
import { chainDepositRecords, type DepositListRecord } from "@/lib/deposit-records";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import { useApp } from "@/store/app";
import { refreshWalletAfterCredit } from "@/lib/usdt-address-access";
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
    if (creditedSeen && credited.some((id) => !creditedSeen!.has(id))) void refreshWalletAfterCredit();
    creditedSeen = new Set(credited);
    nextPollAt = Date.now() + 30_000 + Math.floor(Math.random() * 15_001);
  } catch (cause) {
    if (!current()) return;
    if (!isTransientReadFailure(cause)) {
      chainLoaded.value = false;
      chainRecords.value = [];
    }
    chainFailed.value = true;
  } finally {
    if (current()) chainReading.value = false;
  }
}
// ── Bank history (the deposits store's own read of this account's bank top-ups) ──
async function refreshBank(): Promise<void> {
  if (fundsServerEnabled && sessionReady.value && dep.currentAccountKey() === app.accountKey
      && dep.remoteReceiptInitialStatus !== "loading") await dep.refreshRemoteVietQrDeposits();
}
useAutoRecovery({
  failed: () => fundsServerEnabled && sessionReady.value && !chainReading.value && chainFailed.value,
  retry: refreshChain,
  repeatMs: 30_000,
});
useAutoRecovery({
  failed: () => fundsServerEnabled && sessionReady.value && dep.remoteReceiptInitialStatus === "error",
  retry: refreshBank,
});
watch([sessionReady, () => app.accountKey, () => app.accountBindingEpoch], ([ready]) => {
  if (!fundsServerEnabled) return;
  generation++;
  chainReading.value = false;
  creditedSeen = null;
  chainRecords.value = [];
  chainLoaded.value = false;
  chainFailed.value = false;
  if (ready) { void refreshChain(); void refreshBank(); }
}, { immediate: true, flush: "sync" });
onMounted(() => {
  if (fundsServerEnabled) pollTimer = setInterval(() => {
    if (!pageVisible || (typeof document !== "undefined" && document.hidden)) return;
    if (!chainFailed.value && Date.now() >= nextPollAt) void refreshChain();
  }, 1_000);
});
onShow(() => {
  pageVisible = true;
  if (fundsServerEnabled) { void refreshChain(); void refreshBank(); }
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
const bankStatus = computed(() => {
  if (!fundsServerEnabled) return "ready";
  return sessionReady.value && dep.currentAccountKey() === app.accountKey ? dep.remoteReceiptInitialStatus : "idle";
});
const rows = computed<DepositListRecord[]>(() => {
  if (!fundsServerEnabled) return dep.records.filter((row) => isVisibleUsdtNetwork(row.channel)).sort((a, b) => b.createdAt - a.createdAt);
  if (!sessionReady.value) return [];
  const bank = dep.currentAccountKey() === app.accountKey ? dep.records.filter((row) => row.channel === "bank-vietqr") : [];
  return [...chainRecords.value, ...bank].sort((a, b) => b.createdAt - a.createdAt);
});
const loading = computed(() => bankStatus.value === "idle" || bankStatus.value === "loading"
  || (fundsServerEnabled && !chainLoaded.value && !chainFailed.value));
// No row to show, nothing still loading, and a history read failed: the list is unknown, not empty.
const unknown = computed(() => rows.value.length === 0 && !loading.value
  && (bankStatus.value === "error" || (fundsServerEnabled && !chainLoaded.value && chainFailed.value)));
const empty = computed(() => rows.value.length === 0 && !loading.value && !unknown.value);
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
.trd-unknown { display: block; padding: 22px 0; text-align: center; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.trd-empty { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
/* 10.1 空态说明: 13/18, 400, 辅助色 at every width. */
.trd-empty__t { flex: 1; min-width: 0; color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
@media (max-width: 374px) { .trd-sk, .trd-empty { min-height: 56px; } }
</style>
