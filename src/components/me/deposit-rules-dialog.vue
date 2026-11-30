<!--
  DepositRulesDialog — 充值说明, read only (03 §3.5.1 必读说明弹窗): centred, no icon, the title, six numbered items and one
  primary 「确认」; only the items scroll. It never opens by itself: the address page's 「充值说明」 entry opens it. The end of
  the items carries 「联系客服 ›」. Confirming, Esc/back and going to support record nothing (the caller only closes it), and
  focus returns to the entry (the shared dialog's focus handling). Figures come from the selected network's policy.
-->
<template>
  <NxNoticeDialog :open="open && !!policy" :title="t.topupChrome.rules.title" :primary="t.ui.confirm" icon="none" scroll-body dismissible focus-title
    @primary="emit('confirm')" @dismiss="emit('close')">
    <NxRulesList :items="items" />
    <view class="dep-rules__foot"><NxButton variant="link" icon="chevron-right" :label="t.help.contactSupport" @click="emit('support')" /></view>
  </NxNoticeDialog>
</template>
<script setup lang="ts">
import { computed } from "vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxRulesList from "@/components/ui/nx-rules-list.vue";
import NxButton from "@/components/ui/nx-button.vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { formatGroupedAmount } from "@/lib/amount-display";
import { feeAmountText, isFreeFee, isSubCentFee } from "@/lib/usdt-deposit-display";
import type { CregisNetworkPolicy } from "@/api/cregis-deposit-api";
import type { RuleItem } from "@/store/ui";

const props = defineProps<{ open: boolean; policy: CregisNetworkPolicy | null; networks: string[] }>();
// confirm is 「确认」, close is Esc / back; neither records anything here (a caller may treat them alike).
const emit = defineEmits<{ (event: "confirm"): void; (event: "close"): void; (event: "support"): void }>();
const t = useT();
const items = computed<RuleItem[]>(() => {
  const policy = props.policy;
  if (!policy) return [];
  const r = t.value.topupChrome.rules;
  const usdt = (value: string) => `${value}\u00A0USDT`;
  // Two sentences in one item: CJK full stops join directly, other scripts take a space.
  const join = (a: string, b: string) => /[。！？]$/.test(a) ? a + b : `${a} ${b}`;
  // The amount note joins the fee item (board 10): free → 「…金额可带小数，到账后全额计入余额。」, charged → 「…金额可带小数。」.
  const fee = isFreeFee(policy.feeUsdtExact)
    ? { title: r.feeTitle, body: join(r.feeFreeBody, t.value.topupChrome.amountAtSenderNoteFree) }
    : isSubCentFee(policy.feeUsdtExact)
      ? { title: r.feeTitle, body: join(r.feeUnderCentBody, t.value.topupFlow.amountDecimals), figures: { fee: usdt("0.01") } }
      : { title: r.feeTitle, body: join(r.feeBody, t.value.topupFlow.amountDecimals), figures: { fee: usdt(feeAmountText(policy.feeUsdtExact)) } };
  return [
    { title: r.minTitle, body: r.minBody, figures: { min: usdt(formatGroupedAmount(policy.minDepositUsdtExact, "full")) } },
    { title: r.networkTitle, body: fmt(r.networkBody, { networks: props.networks.join(r.networkJoin) }) },
    { title: r.addressTitle, body: r.addressBody },
    { title: r.etaTitle, body: r.etaBody, values: { eta: r.eta } },
    { title: r.issueTitle, body: r.issueBody },
    fee,
  ];
});
</script>
<style scoped>
.dep-rules__foot { display: flex; justify-content: center; margin-top: 12px; padding-bottom: 4px; }
</style>
