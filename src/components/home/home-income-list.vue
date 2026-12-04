<!-- The latest income bills (same ledger as the bills page, direction IN) for the home earnings tab. -->
<template>
  <view v-if="rows.length" class="nx-feed-list">
    <view v-for="bill in rows" :key="bill.id" class="nx-feed-row" data-home-income-row="true" role="link" tabindex="0" @click="goIncome(bill)" @keydown.enter.stop.prevent="goIncome(bill)">
      <view class="nx-feed-icon" :style="{ background: walletBillTypeTint(bill.type) }" aria-hidden="true">
        <BillTypeIcon :type="bill.type" :color="WALLET_BILL_TYPE_COLOR[bill.type]" />
      </view>
      <view class="nx-feed-copy">
        <view class="nx-feed-title-row">
          <text class="nx-feed-title">{{ giftHeld(bill) ? billMemo(bill) : typeLabel(bill.type) }}</text>
          <NxTag v-if="bill.status === 'pending' && !giftHeld(bill)" tone="warning" :label="t.bills.statusPending" />
        </view>
        <!-- A held welcome gift is named by its memo, so the line below keeps only the time (as on the bills page). -->
        <text class="nx-feed-sub">{{ giftHeld(bill) ? "" : `${billMemo(bill)} · ` }}{{ walletBillShortTime(bill.ts, dateLocale(), mockServerNow(), t.bills.dayYesterday) }}</text>
      </view>
      <view class="nx-feed-figure">
        <view class="nx-feed-amount font-mono-tabular">
          <text>{{ visibility.mask(`+${formatWalletBillDecimal(bill.amountExact, bill.amount, bill.symbol, dateLocale())}`) }}</text>
          <text class="nx-feed-unit">{{ platformDisplayText(bill.symbol) }}</text>
        </view>
        <!-- 03 §3.8: a list row's status sits under its amount as 12/16 status text, the same line the bills page shows. -->
        <text v-if="giftHeld(bill)" class="home-income__hold">{{ t.bills.statusGiftHeld }}</text>
      </view>
    </view>
  </view>
  <view v-else class="nx-feed-state">
    <text>{{ stateText }}</text>

  </view>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, ref, watch } from "vue";
import { useT } from "@/i18n/use-t";
import { dateLocale } from "@/i18n/format";
import { useBills, type Bill, type BillType } from "@/store/bills";
import { useApp } from "@/store/app";
import { useDataVisibility } from "@/store/data-visibility";
import { fundsServerEnabled } from "@/api/runtime";
import { navTo } from "@/lib/route";
import { platformDisplayText } from "@/lib/brand-copy";
import { runPassiveTabRead } from "@/lib/passive-tab-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { WALLET_BILL_TYPE_COLOR, formatWalletBillDecimal, resolveWalletBillMemo, walletBillTypeTint } from "@/lib/wallet-bill-display";
import { walletBillShortTime } from "@/lib/wallet-bill-date";
import { mockServerNow } from "@/store/server-time";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";
import BillTypeIcon from "@/components/me/bill-type-icon.vue";
import NxTag from "@/components/ui/nx-tag.vue";

const props = defineProps<{ active: boolean }>();
const ROWS = 5;
const t = useT();
const visibility = useDataVisibility();
const billsStore = useBills(), app = useApp();
const pager = billsStore.getLedger({ direction: "IN" });
const pageVisible = ref(false);
useAutoRecovery({
  failed: () => fundsServerEnabled && pageVisible.value && props.active && pager.status === "error" && !pager.readDenied,
  retry: refresh,
  retryNotBefore: pager.retryNotBefore,
});
const rows = computed(() => (fundsServerEnabled ? pager.rows.filter(bill => !bill.hiddenNetwork) : billsStore.bills.filter(bill => bill.amount > 0)).slice(0, ROWS));
// A refused read says so (03 §3.4); other non-ready states keep the existing wording.
const stateText = computed(() => fundsServerEnabled && pager.readDenied ? t.value.rewards.readDenied
  : fundsServerEnabled && !pager.hasSnapshot ? t.value.home.networkStatUpdating : t.value.home.incomeEmpty);
const giftHeld = (bill: Bill) => bill.registrationGiftHoldState === "FROZEN";
const billMemo = (bill: Bill) => resolveWalletBillMemo(bill, t.value.bills.memo as Record<string, string>);
function typeLabel(type: BillType): string {
  return t.value.bills[`type${type.charAt(0).toUpperCase()}${type.slice(1)}` as keyof typeof t.value.bills] as string;
}
function refresh(): Promise<void> {
  if (!fundsServerEnabled || !pageVisible.value || !props.active || !protectedReadReady(app.accountKey)) return Promise.resolve();
  return runPassiveTabRead("bills-income", () => pager.refresh(), undefined, () => pager.status === "ready");
}
// The bills page shows one asset at a time, so open it on the tapped row's asset.
function goIncome(bill: Bill) {
  navTo(`/pages/me/wallet-bills?filter=in&asset=${bill.symbol}`);
}
// Read the bills only while the earnings tab is open, not on every home visit.
onShow(() => { pageVisible.value = true; });
onHide(() => { pageVisible.value = false; });
watch([pageVisible, () => props.active, () => app.accountBindingEpoch], () => {
  void refresh().catch(() => { /* the pager owns read failure and recovery */ });
});
</script>

<style scoped>
.home-income__hold { max-width:128px;font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);color:var(--v5-warning-ink);text-align:right;overflow-wrap:break-word;text-wrap:balance; }
</style>
