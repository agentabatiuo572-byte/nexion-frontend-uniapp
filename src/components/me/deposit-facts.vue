<!-- The three policy facts of a USDT network (最低充值 · 手续费 · 确认数), read from that network's policy. On the address
     ticket they are a three-column data block (10.1 统计数值); in the confirm dialog's object block they are compact (行内数值
     13/18 under a line). A positive fee the two-place cut shows as 0 reads 「不足 0.01 USDT」; unknown is 「—」. -->
<template>
  <view class="dep-facts" :class="{ 'dep-facts--compact': compact }">
    <view class="dep-facts__cell"><text class="dep-facts__k">{{ t.topupChrome.minDeposit }}</text><text class="dep-facts__v"><template v-if="minDeposit != null">{{ formatTruncatedAmount(minDeposit) }}<text class="dep-facts__u">{{ '\u00A0USDT' }}</text></template><template v-else>—</template></text></view>
    <view class="dep-facts__cell"><text class="dep-facts__k">{{ t.topupChrome.fee }}</text><text v-if="isSubCentFee(fee)" class="dep-facts__v dep-facts__v--words">{{ t.topupChrome.feeUnderCent }}</text><text v-else class="dep-facts__v"><template v-if="fee != null">{{ feeAmountText(fee) }}<text class="dep-facts__u">{{ '\u00A0USDT' }}</text></template><template v-else>—</template></text></view>
    <view class="dep-facts__cell"><text class="dep-facts__k">{{ t.topupChrome.confirmationsLabel }}</text><text class="dep-facts__v">{{ confirmations ?? '—' }}</text></view>
  </view>
</template>
<script setup lang="ts">
import { useT } from "@/i18n/use-t";
import { formatTruncatedAmount } from "@/lib/amount-display";
import { feeAmountText, isSubCentFee } from "@/lib/usdt-deposit-display";
defineProps<{ minDeposit: string | number | null; fee: string | number | null; confirmations: number | null; compact?: boolean }>();
const t = useT();
</script>
<style scoped>
.dep-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); text-align: center; }
/* A long label wraps whole words onto a second line (03 §3.6.1); the figures stay on one line, level along the bottom. */
.dep-facts__cell { display: flex; flex-direction: column; justify-content: space-between; }
.dep-facts__cell + .dep-facts__cell { border-left: 1px solid var(--v5-border); }
.dep-facts__k { display: block; padding-top: 3px; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); overflow-wrap: break-word; }
/* Three-column data block (10.1 统计数值): the figure in the metric face, its unit in the 辅助数值 role and secondary ink. */
.dep-facts__v { display: block; margin-top: 2px; color: var(--v5-ink); font: var(--ui-type-metric-value-weight) var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-metric); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dep-facts__u { color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
/* A worded value is a phrase, not a figure: the 行内数值 size in the interface face, wrapping inside its column. */
.dep-facts__v--words { padding: 3px 4px 0; font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-v5); white-space: normal; overflow-wrap: break-word; }
.dep-facts--compact { grid-template-columns: repeat(3, minmax(min-content, 1fr)); margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--v5-border); }
.dep-facts--compact .dep-facts__cell { padding: 0 4px; }
/* Below 375 the side inset gives way first, so a one-word label as long as ru 「Подтверждения」 still fits the block. */
@media (max-width: 374px) { .dep-facts--compact .dep-facts__cell { padding: 0 2px; } }
.dep-facts--compact .dep-facts__v { font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); }
.dep-facts--compact .dep-facts__v--words { font-family: var(--font-v5); }
</style>
