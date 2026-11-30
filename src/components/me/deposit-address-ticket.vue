<!--
  DepositAddressTicket — the USDT address ticket shared by 充值地址 and 为订单充值 (04 §4.4 地址页, boards 08, 11b): a solid
  card (01 §1.1.2) reading top to bottom the current network, the white QR plate (184, radius 18, both themes), 「扫码或复制下方
  地址」, a tear line, then the full address filling each line beside its in-place copy button (03 §3.6.1) and the network's
  three facts. state "loading" draws still placeholders of the same size; state "other" leaves the top half to the caller's
  #state block (preparing, paused, needs review, failed) and the bottom half only when bottom is set. #notice sits above
  the QR (credit paused).
-->
<template>
  <view class="dat" :role="state === 'loading' ? 'status' : undefined" :aria-label="state === 'loading' ? t.bankWithdrawal.loading : undefined">
    <view class="dat__top">
      <text class="dat-k">{{ t.topupFlow.currentNet }}</text>
      <view class="dat-net"><UsdtNetworkTile :network="network" size="xs" /><text class="dat-net__name">{{ network }}</text><text class="dat-net__chain">{{ chainName(t, network) }}</text></view>
      <template v-if="state === 'ready'">
        <slot name="notice" />
        <view class="dat-qr"><image class="dat-qr__img" :src="qrImage" mode="aspectFit" aria-hidden="true" /></view>
        <text class="dat-scan">{{ t.topupChrome.scanOrCopy }}</text>
      </template>
      <template v-else-if="state === 'loading'">
        <view class="dat-qr dat-qr--sk" aria-hidden="true" />
        <view class="dat-sk" style="width: 132px; height: 12px; margin: 14px auto 2px" aria-hidden="true" />
      </template>
      <slot v-else name="state" />
    </view>
    <template v-if="bottom">
      <view class="dat-tear" aria-hidden="true" />
      <view class="dat__bot">
        <template v-if="state === 'ready' || state === 'loading'">
          <text class="dat-k dat-k--addr" :role="addressHeading ? 'heading' : undefined" :aria-level="addressHeading ? 2 : undefined">{{ t.topupFlow.addrTitle }}</text>
          <view class="dat-addr">
            <NxCodeValue v-if="state === 'ready'" class="dat-addr__code" :value="address" :label="t.topupFlow.addrTitle" full
              :copy-name="t.topupChrome.copyAddress" :copied-name="t.topupChrome.addrCopied" />
            <view v-else class="dat-addr__sk" aria-hidden="true">
              <view class="dat-addr__sklines"><view class="dat-sk" style="width: 100%; height: 12px; margin: 3px 0" /><view class="dat-sk" style="width: 56%; height: 12px; margin: 9px 0 3px" /></view>
              <view class="dat-sk dat-addr__skbtn" />
            </view>
          </view>
        </template>
        <DepositFacts class="dat-facts" :class="{ 'dat-facts--first': state !== 'ready' && state !== 'loading' }" :min-deposit="minDeposit" :fee="fee" :confirmations="confirmations" />
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import qrcode from "qrcode-generator";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import UsdtNetworkTile from "@/components/me/usdt-network-tile.vue";
import DepositFacts from "@/components/me/deposit-facts.vue";
import { chainName, type UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
import { useT } from "@/i18n/use-t";

const props = withDefaults(defineProps<{
  network: UsdtDepositNetwork; address: string; state: "ready" | "loading" | "other";
  minDeposit: string | number | null; fee: string | number | null; confirmations: number | null; bottom?: boolean;
  /** The address label is the page's heading, where focus lands once the confirm's address shows (03 §3.5). The order
   *  page leaves it off: its focus stays on its own title. */
  addressHeading?: boolean;
}>(), { bottom: true });
const t = useT();
const qrImage = computed(() => {
  if (!props.address) return "";
  const code = qrcode(0, "M");
  code.addData(props.address);
  code.make();
  // Black on white with a four-module quiet zone inside the bitmap (04 §4.4 充值二维码).
  return code.createDataURL(4, 16);
});
</script>

<style scoped>
.dat { position: relative; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.dat__top { padding: 20px 20px 18px; text-align: center; }
.dat-k { display: block; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.dat-k--addr { margin-bottom: 6px; text-align: left; }
.dat-net { display: inline-flex; align-items: center; gap: 8px; margin-top: 4px; white-space: nowrap; }
.dat-net__name { color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.dat-net__chain { color: var(--v5-ink-3); font: 400 13px/18px var(--font-v5); }
/* 充值二维码 (04 §4.4): white plate in both themes, dark modules, 184px, radius 18, no centre mark. It fades in once
   without the shared pop's overshoot, so the plate never shows larger than 184px (fidelity round 1: ~198px mid-pop). */
.dat-qr { width: 184px; height: 184px; margin: 16px auto 0; padding: 10px; box-sizing: border-box; border-radius: 18px; background: #FFFFFF; box-shadow: 0 8px 24px rgba(0,0,0,.25); animation: dat-qr-in 420ms cubic-bezier(.16,1,.3,1) 260ms both; }
@keyframes dat-qr-in { from { opacity: 0; transform: translateY(6px) scale(.96); } to { opacity: 1; transform: none; } }
[data-theme="light"] .dat-qr { box-shadow: inset 0 0 0 1px var(--v5-border), 0 6px 16px rgba(20,16,8,.08); }
.dat-qr__img { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
.dat-qr--sk { background: color-mix(in srgb, var(--v5-ink) 6%, transparent); box-shadow: none; animation: none; }
[data-theme="light"] .dat-qr--sk { box-shadow: none; }
.dat-scan { display: block; margin-top: 12px; color: var(--v5-ink-3); font: 400 12px/16px var(--font-v5); }
.dat-tear { position: relative; height: 0; margin: 0 18px; border-top: 1.5px dashed var(--v5-border-strong); }
.dat-tear::before, .dat-tear::after { content: ""; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: 50%; background: var(--v5-bg); }
.dat-tear::before { left: -28px; } .dat-tear::after { right: -28px; }
.dat__bot { padding: 16px; }
/* The address well: the full address fills each line beside its copy button (03 §3.6.1). */
.dat-addr { padding: 10px 6px 10px 14px; border-radius: 14px; background: color-mix(in srgb, var(--v5-ink) 4%, transparent); box-shadow: inset 0 2px 8px rgba(0,0,0,.45), inset 0 0 0 1px var(--v5-border); }
[data-theme="light"] .dat-addr { box-shadow: inset 0 1px 4px rgba(20,16,8,.10), inset 0 0 0 1px var(--v5-border); }
.dat-addr__code { color: var(--v5-ink); font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); letter-spacing: .01em; }
.dat-sk { border-radius: 8px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.dat-addr__sk { display: flex; align-items: center; gap: 10px; }
.dat-addr__sklines { flex: 1; min-width: 0; }
.dat-addr__skbtn { flex: none; width: 83px; height: 32px; border-radius: 999px; }
.dat-facts { margin-top: 14px; }
.dat-facts--first { margin-top: 0; }
@media (prefers-reduced-motion: reduce) { .dat-qr { animation: none; } }
</style>
