<!--
  DepositRecordRow — one deposit in 最近充值 (top-up home) and 到账进度 (USDT address page). Moved from deposit-usdt-pane with
  every branch kept: bank rows always open the bills page; an on-chain row opens the transaction page only once credited;
  rows that open nothing carry a copy button on the id instead. Status follows 03 §3.8: pending (确认中, 未入账) warning,
  credited success, reversed (已撤销) error, returned neutral. A confirming row says only 「确认中」: the server reports 0 confirmations until credit, so no n/total and
  no track. A row below the minimum says 「未入账」 and adds a line under it: the reason and 「联系客服 ›」.
  The caller puts rows in a .dep-rows card (rows are separated by a 1px line).
-->
<template>
  <view class="dep-row" :class="{ 'dep-row--foot': isDust }" :role="clickable ? 'button' : undefined" :tabindex="clickable ? 0 : undefined" v-on="rowOn">
    <NxIconTile :tone="record.status === 'credited' ? 'teal' : 'muted'" size="m">
      <!-- Still confirming: the grey tile keeps a clock, not the done arrow, so it does not read as failed (design-rules). -->
      <NxIcon v-if="isInFlight" name="clock" :size="20" />
      <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
    </NxIconTile>
    <view class="dep-row__main">
      <text class="dep-row__title">{{ title }}</text>
      <view class="dep-row__sub"><text class="dep-row__net">{{ CHANNEL_SHORT[record.channel] }} · </text><NxCodeValue class="dep-row__id" :value="record.depositId" :label="t.bills.detailRef" :copyable="!clickable" /></view>
      <view v-if="note"><text class="dep-row__note">{{ note }}</text></view>
    </view>
    <view class="dep-row__side">
      <text class="dep-row__amt" :class="{ 'dep-row__amt--credited': record.status === 'credited' }" :aria-label="amountLabel">{{ record.status === "credited" ? "+" : "" }}{{ amount }}</text>
      <text v-if="state" class="dep-row__state" :class="`dep-row__state--${stateTone}`">{{ state }}</text>
    </view>
    <view v-if="isDust" class="dep-row__foot">
      <text class="dep-row__why">{{ t.topupFlow.belowMinShort }}</text>
      <NxButton class="dep-row__support" variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="goSupport" />
    </view>
  </view>
</template>
<script setup lang="ts">
import { computed } from "vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { navTo } from "@/lib/route";
import { mockServerNow } from "@/store/server-time";
import { isChainChannel } from "@/store/deposits-core";
import type { DepositChannel } from "@/store/types";
import type { DepositListRecord } from "@/lib/deposit-records";

const props = defineProps<{ record: DepositListRecord }>();
const t = useT();
const CHANNEL_SHORT: Record<DepositChannel, string> = {
  "usdt-trc20": "TRC20", "usdt-bep20": "BEP20", "usdt-erc20": "ERC20", "bank-vietqr": "VietQR", "card-intl": "Card",
};
/** A confirming deposit older than 30 minutes gets the 「网络拥堵」 note ([FEAT-PAY01] ② 异常3). */
const CONFIRM_DELAY_NOTE_MS = 30 * 60 * 1000;

const title = computed(() => {
  const tc = t.value.topupChrome;
  // A full-key record, so a new channel cannot fall into the USDT title silently.
  const titles: Record<DepositChannel, string> = {
    "usdt-trc20": tc.usdtDeposit, "usdt-bep20": tc.usdtDeposit, "usdt-erc20": tc.usdtDeposit,
    "bank-vietqr": t.value.bankPane.bankDeposit, "card-intl": tc.cardDeposit,
  };
  return titles[props.record.channel];
});
const isRiskHold = computed(() => props.record.status === "reorg_investigating" || props.record.status === "provider_conflict_hold");
// Only a real DUST_HOLD is below the minimum; a REVIEW_HOLD shares the uncredited state but keeps its own review note and
// support wording (review R04).
const isDust = computed(() => props.record.status === "dust_hold" && !props.record.reviewHold);
const isInFlight = computed(() => props.record.status === "detected" || props.record.status === "confirming");
const amount = computed(() => {
  const r = props.record;
  const value = r.status === "reorg_reversed" || isRiskHold.value || r.creditedUsdt > 0 ? r.creditedUsdt : r.grossAmountUsdt;
  return formatTruncatedAmount("grossExact" in r ? (value === r.creditedUsdt ? r.creditedExact : r.grossExact) : value);
});
// The list writes the unit once in its header; a screen reader still hears it on every row (03 §3.6.1; review R11).
const amountLabel = computed(() => `${props.record.status === "credited" ? "+" : ""}${amount.value}\u00A0USDT`);
const state = computed(() => {
  const tc = t.value.topupChrome;
  const s = props.record.status;
  if (s === "reorg_investigating") return tc.reorgInvestigating;
  if (s === "provider_conflict_hold") return tc.providerConflictHold;
  if (s === "reorg_reversed") return t.value.commissions.reversedTag;
  if (s === "credited") return tc.depositCredited;
  if (s === "returned") return tc.depositReturned;
  if (isInFlight.value) return t.value.topupFlow.confirming;
  if (props.record.status === "dust_hold") return t.value.topupFlow.notCredited;
  return "";
});
const stateTone = computed(() => {
  const s = props.record.status;
  if (s === "credited") return "success";
  if (s === "reorg_reversed") return "danger";
  if (s === "returned") return "muted";
  return "warning";
});
const note = computed(() => {
  const tc = t.value.topupChrome;
  const r = props.record;
  if (isRiskHold.value) return fmt(tc.riskHoldNote, { amount: amount.value });
  if (r.reviewHold) return tc.reviewHoldNote;
  if (r.status === "confirming" && mockServerNow() - r.createdAt > CONFIRM_DELAY_NOTE_MS) return tc.confirmDelayed;
  return "";
});
/** Bank rows always open the bills page; an on-chain row only once credited (same test as open()). */
const clickable = computed(() => !isChainChannel(props.record.channel)
  || (props.record.status === "credited" && (!("grossExact" in props.record) || props.record.grossExact !== null)));
/** A row that opens nothing registers no click listener (as wallet-bills.billRowOn: the tap-feedback gate treats it as dead). */
const rowOn = computed(() => clickable.value ? { click: open } : {});
function open() {
  const r = props.record;
  // Bank rails have no chain hash: the bills page is their record (same as the bank pane's 查看账单).
  if (!isChainChannel(r.channel)) {
    void navTo("/pages/me/wallet-bills");
    return;
  }
  // An uncredited chain record never opens the tx page: that page always says confirmed.
  if (r.status !== "credited") return;
  const p = new URLSearchParams({
    hash: r.txHash ?? r.depositId,
    amount: r.grossExact ?? String(r.grossAmountUsdt),
    net: CHANNEL_SHORT[r.channel],
    confs: String(r.confirmations ?? 0),
    age: String(Math.max(1, Math.round((mockServerNow() - r.createdAt) / 60_000))),
  });
  if (r.address) p.set("to", r.address);
  void navTo(`/pages/tx/hash?${p.toString()}`);
}
function goSupport() {
  void navTo("/pages/support/messages");
}
</script>
<style scoped>
.dep-row { display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 12px 16px; box-sizing: border-box; }
.dep-row[role="button"] { cursor: pointer; }
.dep-row[role="button"]:active { opacity: .9; }
.dep-row + .dep-row { border-top: 1px solid var(--v5-border); }
.dep-row__main { flex: 1; min-width: 0; }
.dep-row__title { display: block; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
/* Network, then the deposit id as a long code (one line, middle ellipsis, read in full by screen readers). */
.dep-row__sub { display: flex; flex-wrap: wrap; align-items: baseline; min-width: 0; padding-top: 3px; color: var(--v5-ink-3); font: 400 12px/16px var(--font-metric); }
.dep-row__net { flex: none; white-space: pre; }
.dep-row__id { color: var(--v5-ink-3); font-size: 12px; line-height: 16px; }
/* The id stays whole and moves under the network when the column is narrow; only an id wider than the column ellipsizes. */
.dep-row__sub > .dep-row__id { flex: 0 0 auto; max-width: 100%; }
/* Copy shows only on rows that open nothing, so it never sits inside a tappable row; 44px touch target. */
.dep-row__id :deep(.copy-code-button) { position: relative; }
.dep-row__id :deep(.copy-code-button)::after { content: ""; position: absolute; inset: -8px; }
.dep-row__note { display: block; margin-top: 4px; color: var(--v5-warning-ink); font: 400 12px/1.4 var(--font-v5); }
.dep-row__side { flex: none; max-width: 50%; text-align: right; }
.dep-row__amt { display: block; color: var(--v5-ink); font: 500 16px/20px var(--font-amount); letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.dep-row__amt--credited { color: var(--v5-success-ink); }
.dep-row__state { display: block; margin-top: 2px; font: 400 12px/16px var(--font-v5); white-space: nowrap; }
.dep-row__state--success { color: var(--v5-success-ink); }
.dep-row__state--warning { color: var(--v5-warning-ink); }
.dep-row__state--danger { color: var(--v5-danger); }
/* Neutral status is read, so it takes the helper ink, not the disabled ink-4 (01 §1.1.1). */
.dep-row__state--muted { color: var(--v5-ink-3); }
/* Below the minimum: the reason and the support link on their own line under the row, aligned with the title. */
.dep-row--foot { flex-wrap: wrap; row-gap: 0; }
.dep-row__foot { flex: none; width: calc(100% - 52px); display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 4px 0 -4px 52px; }
.dep-row__why { min-width: 0; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.dep-row__support { flex: none; }
</style>
