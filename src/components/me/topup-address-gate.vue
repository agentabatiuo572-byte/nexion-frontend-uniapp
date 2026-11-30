<!--
  TopupAddressGate — the confirm before a USDT network's deposit address is fetched for the first time (04 §4.4 取地址前的确认框;
  the 03 §3.5 centred-confirm exception). Title 「确认充值网络」; an object block with the network tile, 「USDT · 网络」, its chain
  and, under a line, the network's three policy facts; three one-line hints (wrong network: warning; below the minimum:
  warning; the address stays valid: neutral); the consent checkbox; the solid 「获取充值地址」 and the text 「取消」.
  Everything is driven by props: checked (v-model:checked) enables the primary, busy spins it and locks the checkbox and
  取消 (mask and back stay shut), unknown adds the status line 「暂时无法确认地址」 and renames the primary 「重新获取」; facts not read put
  「网络信息暂时无法加载，正在自动重试」 in that line instead (the caller re-reads by itself).
  submit fires only with the box ticked and the facts read (checked again at the entry); the caller sends the request.
-->
<template>
  <NxNoticeDialog class="topup-gate" :open="open" :title="t.topupFlow.gateTitle" :primary="unknown ? t.topupFlow.getAgain : t.topupFlow.getAddr"
    :secondary="t.ui.cancel" icon="none" focus-title :busy="busy" :disabled="!checked || factsReady === false" :primary-describedby="factsMissing ? factsStatusId : consentId"
    @primary="submit" @secondary="emit('cancel')">
    <view class="topup-gate__body">
      <view class="topup-gate__obj">
        <view class="topup-gate__objhead">
          <UsdtNetworkTile :network="network" />
          <view class="topup-gate__objname"><text class="topup-gate__net">USDT · {{ network }}</text><text class="topup-gate__chain">{{ chainName(t, network) }}</text></view>
        </view>
        <DepositFacts compact :min-deposit="minDeposit" :fee="fee" :confirmations="confirmations" />
      </view>
      <view class="topup-gate__hints">
        <view class="topup-gate__hint topup-gate__hint--warn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg><text>{{ t.topupFlow.gateWrongNet }}</text></view>
        <view class="topup-gate__hint topup-gate__hint--warn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg><text>{{ t.topupFlow.gateBelowMin }}</text></view>
        <view class="topup-gate__hint topup-gate__hint--neutral"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></svg><text>{{ t.topupFlow.gateKeep }}</text></view>
      </view>
      <NxCheckbox :id="consentId" class="topup-gate__consent" :model-value="checked" :label="t.topupFlow.consent" :locked="busy" @update:model-value="emit('update:checked', $event)" />
      <!-- The facts could not be read: the reason and the automatic recovery sit in the status line, and the disabled
           primary's description points at it (03 §3.1, §3.4, §3.5.2). -->
      <view v-if="factsMissing" :id="factsStatusId" class="topup-gate__hint topup-gate__hint--warn topup-gate__status" role="status"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg><text>{{ t.topupFlow.gateFactsFailed }}</text></view>
      <view v-else-if="unknown && !busy" class="topup-gate__hint topup-gate__hint--warn topup-gate__status" role="status"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4M12 17h.01" /></svg><text>{{ t.topupFlow.gateUnknown }}</text></view>
    </view>
  </NxNoticeDialog>
</template>
<script setup lang="ts">
import { computed, getCurrentInstance } from "vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxCheckbox from "@/components/ui/nx-checkbox.vue";
import UsdtNetworkTile from "@/components/me/usdt-network-tile.vue";
import DepositFacts from "@/components/me/deposit-facts.vue";
import { useT } from "@/i18n/use-t";
import { chainName, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";

const props = defineProps<{ open: boolean; network: UsdtDepositNetwork; minDeposit: string | number | null; fee: string | number | null;
  confirmations: number | null; checked: boolean; busy?: boolean; unknown?: boolean;
  /** false while the network's current facts are unread or being re-read: the primary stays disabled (review R02). */
  factsReady?: boolean }>();
const emit = defineEmits<{ (event: "update:checked", value: boolean): void; (event: "submit"): void; (event: "cancel"): void }>();
const t = useT();
const consentId = `topup-gate-consent-${getCurrentInstance()?.uid}`;
const factsStatusId = `topup-gate-facts-${getCurrentInstance()?.uid}`;
// The network's current facts are not read (a failed policy read, or reads that disagree and are read again).
const factsMissing = computed(() => props.factsReady === false && !props.busy);
function submit() {
  if (props.checked && !props.busy && props.factsReady !== false) emit("submit");
}
</script>
<style scoped>
/* The gate's content reads left-aligned under the centred title and fills the dialog width (03 §3.5 例外). */
.topup-gate__body { align-self: stretch; display: flex; flex-direction: column; text-align: left; }
.topup-gate__obj { margin-top: 16px; padding: 12px 12px 10px; border-radius: 12px; background: var(--v5-surface-2); }
.topup-gate__objhead { display: flex; align-items: center; gap: 12px; }
.topup-gate__objname { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.topup-gate__net { color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); white-space: nowrap; }
.topup-gate__chain { margin-top: 2px; color: var(--v5-ink-3); font: 400 var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
/* 10.2 弹层提示行: 16px icon, 辅助说明 size, ink text; warning icon for consequences, neutral icon for the plain one. */
.topup-gate__hints { display: flex; flex-direction: column; gap: 8px; margin-top: 16px; }
.topup-gate__hint { display: flex; align-items: flex-start; gap: 8px; color: var(--v5-ink); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.topup-gate__hint > svg, .topup-gate__hint > .nx-native-svg { flex: none; margin-top: 2px; }
.topup-gate__hint > text { min-width: 0; overflow-wrap: break-word; }
.topup-gate__hint--warn > svg, .topup-gate__hint--warn > .nx-native-svg { color: var(--v5-warning); }
.topup-gate__hint--neutral > svg, .topup-gate__hint--neutral > .nx-native-svg { color: var(--v5-ink-3); }
.topup-gate__consent { margin-top: 12px; }
.topup-gate__status { margin-top: 16px; }
/* Actions sit 16px under the consent (board 05–07b), tighter than the shared 24px. */
.topup-gate :deep(.nx-notice__actions) { margin-top: 16px; }
</style>
