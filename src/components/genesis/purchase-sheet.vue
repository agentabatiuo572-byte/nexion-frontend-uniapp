<!--
  GenesisPurchaseSheet — Genesis Node reserve/confirm sheet.

  Source: Nexion-prototype/app/components/genesis-sheet-host.tsx (chassis-level
  zustand host). uni has no chassis-level sheet host for sub-pages, so the sheet
  is embedded in genesis.vue and toggled via `v-model:open`. framer-motion
  slide-up → CSS <transition> (backdrop fade + panel slide).

  Purchase is submitted to the canonical Genesis backend transaction. The
  client never pre-debits the wallet or writes a synthetic receipt.
-->
<template>
  <view v-if="open" class="nx-genesis-purchase-root" role="dialog" aria-modal="true" :aria-label="t.genesis.confirmTitle">
    <!-- Backdrop -->
    <transition name="nx-sheet-fade">
      <view v-if="open" class="nx-sheet-backdrop nx-sheet-fade-in" @click="emitClose" />
    </transition>
    <!-- Panel -->
    <transition name="nx-sheet-slide">
      <view v-if="open" class="nx-glass-sheet nx-sheet-panel nx-sheet-slide-up" :style="panelStyle" @click.stop>
        <!-- Title row -->
        <view class="flex items-start justify-between" style="margin-bottom: 16px">
          <view>
            <text class="block" :style="titleStyle">{{ t.genesis.confirmTitle }}</text>
            <text class="block" :style="subtitleStyle">{{ subtitleText }}</text>
          </view>
          <view class="inline-flex items-center justify-center active:opacity-60" :style="closeBtnStyle" role="button" tabindex="0" :aria-label="t.ui.close" @click="emitClose"  @keydown.enter.prevent="emitClose" @keydown.space.prevent="emitClose">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </view>
        </view>

        <!-- Quantity stepper -->
        <view :style="stepperWrapStyle">
          <text class="block" :style="stepperLabelStyle">{{ t.genesis.quantity }}</text>
          <view class="flex items-center" style="margin-top: 8px; gap: 16px">
            <view class="flex items-center justify-center active:opacity-70" :style="minusBtnStyle" @click="dec">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" /></svg>
            </view>
            <view class="flex-1 text-center">
              <text class="tabular-nums" :style="qtyStyle">{{ qty }}</text>
            </view>
            <view class="flex items-center justify-center active:opacity-70" :style="plusBtnStyle" @click="inc">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
            </view>
          </view>
        </view>

        <!-- Summary -->
        <view :style="summaryStyle">
          <view class="flex items-center justify-between">
            <text :style="rowLabelStyle">{{ t.genesis.subtotal }}</text>
            <text class="tabular-nums" :style="rowValStyle">{{ subtotalText }}</text>
          </view>
          <view class="flex items-center justify-between">
            <text :style="rowLabelMutedStyle">{{ t.genesis.networkFee }}</text>
            <text class="tabular-nums" :style="rowValStyle">{{ t.genesis.networkFeeFree }}</text>
          </view>
          <view class="flex items-center justify-between">
            <text :style="rowLabelStyle">{{ t.genesis.getRow }}</text>
            <text :style="rowValSuccessStyle">{{ t.genesis.getRowValue }}</text>
          </view>
          <view :style="dividerStyle" />
          <view class="flex items-center justify-between">
            <text :style="rowLabelStyle">{{ t.genesis.totalDue }}</text>
            <text class="tabular-nums" :style="rowValBoldStyle">{{ subtotalText }}</text>
          </view>
        </view>

        <!-- Submit — 成交在途时置灰不可点(《05》§6.1 disabled 派生:文字/图标降 ink-4 +
             填充降 surface 系,不新造灰色);按下反馈也随之撤掉,不给「还能再点一次」的暗示 -->
        <!-- 🔴 开着的时候运营切了关闭 → **就地转锁定态**(规格 ⑤ 异常4),
             而不是「让他点、扣了钱再冲正、再弹个提示」。按钮同时置灰,连点写不出账单。 -->
        <view v-if="sheetBlocked" class="w-full" :style="blockedNoticeStyle">
          <text class="block" :style="blockedTitleStyle">{{ sheetBlockText }}</text>
          <text class="block" :style="blockedSubStyle">{{ t.genesis.marketClosed.holdingsSafe }}</text>
        </view>
        <view
          v-else
          class="w-full inline-flex items-center justify-center"
          :class="{ 'active:opacity-85': !submitDisabled }"
          role="button" tabindex="0"
          :aria-disabled="submitDisabled ? 'true' : 'false'"
          :aria-describedby="submitWaitText ? 'genesis-purchase-wait' : undefined"
          :style="submitStyle"
          @click="handlePurchase"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          <text>{{ t.genesis.confirmCta }}</text>
        </view>
        <!-- Why the confirm is grey while the eligibility read is out (03 §3.1: one line under the button, the button described by it). -->
        <text v-if="!sheetBlocked && submitWaitText" id="genesis-purchase-wait" class="genesis-purchase-wait" role="status">{{ submitWaitText }}</text>
      </view>
    </transition>
  </view>
  <view v-if="showSuccess" class="nx-genesis-success fixed inset-0 grid place-items-center" style="z-index: 920; box-sizing: border-box; padding: max(20px, var(--nx-overlay-top)) 20px var(--nx-overlay-bottom); background: var(--v5-bg-color-mask)" role="dialog" aria-modal="true" :aria-label="successTitle">
    <view class="nx-glass-sheet nx-genesis-success-card" style="width: 100%; max-width: 360px; box-sizing: border-box; max-height: calc(100vh - max(20px, var(--nx-overlay-top)) - var(--nx-overlay-bottom)); overflow-y: auto; overscroll-behavior: contain; padding: 28px 22px; border-radius: var(--nx-glass-radius); background: var(--nx-glass-fill); text-align: center; box-shadow: var(--nx-glass-edge)">
      <view class="block" style="font-size: 26px; line-height: 0; color: var(--v5-genesis-gold-on-dark)" aria-hidden="true"><NxIcon name="sparkle" /></view>
      <text class="block" style="margin-top: 10px; font-size: 20px; font-weight: 600; color: var(--v5-ink)">{{ successTitle }}</text>
      <text class="block" style="margin-top: 8px; font-size: 12px; line-height: 1.5; color: var(--v5-ink-3)">{{ t.genesis.purchaseSubtitle }}</text>
      <view class="active:opacity-85" role="button" tabindex="0" style="margin-top: 22px; padding: 12px; border-radius: 999px; background: var(--v5-brand); color: var(--v5-on-brand); font-weight: 600" @click="viewHolder"  @keydown.enter.prevent="viewHolder" @keydown.space.prevent="viewHolder"><text>{{ t.genesis.purchaseViewHolder }}</text></view>
      <view class="active:opacity-70" role="button" tabindex="0" style="margin-top: 10px; padding: 10px; color: var(--v5-ink-3)" @click="closeSuccess"  @keydown.enter.prevent="closeSuccess" @keydown.space.prevent="closeSuccess"><text>{{ t.ui.close }}</text></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import { formatGroupedAmount as formatAmount } from "@/lib/amount-display";
import { ref, computed, watch, nextTick, type CSSProperties } from "vue";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { useGenesis, GENESIS_ELIGIBILITY_POLICY } from "@/store/genesis";
import { useGenesisEligibility } from "@/composables/use-genesis-eligibility";
import { useGenesisSaleGate } from "@/composables/use-genesis-sale-gate";
import { toast } from "@/store/ui";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
// ↓ mock 模式的资金落地面(远端模式一行都不走,见 handlePurchase 里的 `!remoteApiEnabled` 分支)
import { remoteApiEnabled } from "@/api/runtime";
import { useApp } from "@/store/app";
import { postMoneyBill } from "@/lib/money-receipt";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useGenesisConfig } from "@/store/genesis-config";
import { navTo } from "@/lib/route";
import { captureRuntimeRevision, isCurrentRuntimeRevision } from "@/api/order-api";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ "update:open": [boolean] }>();

const t = useT();
const genesis = useGenesis();
const { gate } = useGenesisEligibility();
// 🔴 半屏必须**自己**接闸(独立验收 P1-7)。此前它完全不知道市场状态:
//   用户已打开半屏、运营此刻切关闭 → 走完扣款才被 store 拒 → 冲正 → 一句 toast,
//   而半屏不关、按钮仍可点,连点 N 次就写 2N 条账单(扣款 + 冲正各一条)。
//   规格 ⑤ 要的是「**就地转为锁定态 + 说明**」,不是弹个提示了事。
const { block, blockText } = useGenesisSaleGate();

const qty = ref(1);
const showSuccess = ref(false);
const successfulQuantity = ref(0);
const successTitle = computed(() => fmt(t.value.genesis.purchaseSuccess, { n: successfulQuantity.value, s: successfulQuantity.value > 1 ? "s" : "" }));
function closeSuccess() { showSuccess.value = false; }
function viewHolder() { closeSuccess(); navTo("/pages/genesis/holder"); }
function showConfirmedSuccess(quantity: number) {
  successfulQuantity.value = quantity;
  showSuccess.value = true;
}
// Keep one focus lifecycle across the sheet → success-dialog handoff. The
// original trigger regains focus only after the success dialog closes.
const dialogOpen = computed(() => props.open || showSuccess.value);
useDialogA11y(dialogOpen, () => typeof document === "undefined" ? null
  : document.querySelector<HTMLElement>(showSuccess.value ? ".nx-genesis-success" : ".nx-genesis-purchase-root"),
  () => { if (showSuccess.value) closeSuccess(); else emitClose(); });
watch(showSuccess, async (open) => {
  if (!open || typeof document === "undefined") return;
  await nextTick();
  document.querySelector<HTMLElement>('.nx-genesis-success [tabindex="0"]')?.focus();
});
// Hold the sheet's price and quantity through asynchronous submission.
const purchasing = ref(false);
const displayedPrice = ref<number | null>(null);
const displayedPendingKey = ref<string>();
let displayAccount = genesis.captureRemoteReadBinding();
let displayRuntime = captureRuntimeRevision();
const submitDisabled = computed(() => purchasing.value
  || remoteApiEnabled && displayedPendingKey.value === undefined
    && (!gate.value.eligible || qty.value > gate.value.capRemaining));
const eligibilityWaitReason = computed(() => !remoteApiEnabled || gate.value.eligible ? ''
  : geoPolicyUserMessage(genesis.remoteEligibilityDenial, t.value.geoPolicy)
    || (genesis.remoteEligibilityDenial ? t.value.rewards.readDenied : gate.value.reasons[0] ?? 'GENESIS_ELIGIBILITY_UNAVAILABLE'));
defineExpose({ eligibilityWaitReason });
// The reason in words: a region rule or a refusal as the store words it; an eligibility read that failed and retries by
// itself; else the eligibility result's own reason (the eligibility sheet's wording). Never a code (06 §6.1).
const eligibilityWaitText = computed(() => {
  const reason = eligibilityWaitReason.value;
  if (!reason || genesis.remoteEligibilityDenial) return reason;
  if (genesis.remoteEligibilityError) return t.value.genesisEligibility.loadRetrying;
  const copy = t.value.genesisEligibility;
  const byCode: Record<string, string> = {
    SALE_POLICY_UNAVAILABLE: copy.loadRetrying,
    GENESIS_ELIGIBILITY_UNAVAILABLE: copy.loadRetrying,
    ACCOUNT_AGE_REQUIRED: copy.reasonAccountAge,
    COUNTRY_REQUIRED: copy.reasonCountry,
    GEO_BLOCKED: copy.reasonGeoBlocked,
    PRESALE_NOT_OPEN: copy.reasonPresaleClosed,
    USER_CAP_REACHED: copy.reasonCapReached,
    MARKET_DISABLED: copy.reasonMarketDisabled,
  };
  return byCode[reason] ?? copy.reasonUnavailable;
});
// An eligible account asking for more than it may still hold: the cap is the reason (a purchase in flight needs none, 03 §3.1).
const submitWaitText = computed(() => displayedPendingKey.value && !purchasing.value
  ? t.value.genesis.purchaseUnavailable
  : eligibilityWaitText.value
  || (remoteApiEnabled && !purchasing.value && qty.value > gate.value.capRemaining ? t.value.genesisEligibility.toastCapReached : ""));

/** 半屏是否已被阻断(市场关闭 / 熔断 / 配置未知)。**售罄与预售不在此列** ——
 *  半屏只在可购买时才被打开,那两态由调用方拦在门外;这里管的是「开着的时候翻脸」。 */
const sheetBlocked = computed(() => {
  const b = block.value;
  return b === "marketClosed" || b === "halted" || b === "configUnavailable";
});
// 走 blockText 唯一出口(P1-3 收口)。兜底只防 TS null:sheetBlocked 为真时
// block 必是三档阻断之一,blockText 恒非 null。上一版 `default:` 在可购买态也会
// 算出「暂未开放」,靠 sheetBlocked 碰巧挡住 —— 已删。
const sheetBlockText = computed(() => blockText.value ?? t.value.genesis.marketClosed.default);

const app = useApp();
const price = computed(() => remoteApiEnabled ? displayedPrice.value : genesis.unitPriceUSDT);
const remaining = computed(() => genesis.totalSlots - genesis.soldSlots);

const subtitleText = computed(() => price.value === null ? ""
  : fmt(t.value.genesis.confirmSubtitle, { price: formatAmount(price.value, 6) }));
const subtotalText = computed(() => price.value === null ? "—" : `$${formatAmount(qty.value * price.value, 6)}`);

function showPendingPurchase(): boolean {
  const pending = genesis.pendingPurchase;
  displayedPendingKey.value = pending?.key;
  if (!pending) return false;
  qty.value = pending.quantity;
  displayedPrice.value = pending.expectedPriceUsdt;
  return true;
}

watch(() => props.open, (open) => {
  if (!open) return;
  displayAccount = genesis.captureRemoteReadBinding();
  displayRuntime = captureRuntimeRevision();
  qty.value = 1;
  if (!remoteApiEnabled || !showPendingPurchase()) displayedPrice.value = genesis.unitPriceUSDT;
}, { immediate: true });

function confirmationCurrent(): boolean {
  const account = genesis.captureRemoteReadBinding();
  return displayAccount.accountKey === account.accountKey && displayAccount.epoch === account.epoch
    && isCurrentRuntimeRevision(displayRuntime);
}

async function refreshConfirmationPrice() {
  const account = displayAccount;
  displayedPrice.value = null;
  const refreshed = await genesis.refreshPurchasePrice();
  if (props.open && displayAccount === account && confirmationCurrent()) {
    displayedPrice.value = refreshed;
    await nextTick();
  }
}

function dec() {
  if (purchasing.value || displayedPendingKey.value) return;
  qty.value = Math.max(1, qty.value - 1);
}
function inc() {
  if (purchasing.value || displayedPendingKey.value) return;
  // 步进上限 = min(余量, 单人限购余量),防拨超到确认才报错。
  const maxQty = Math.max(1, Math.min(remaining.value, gate.value.capRemaining));
  qty.value = Math.min(maxQty, qty.value + 1);
}
function emitClose() {
  emit("update:open", false);
}

async function handlePurchase() {
  if (!props.open || submitDisabled.value) return;
  if (sheetBlocked.value) {
    toast.error(sheetBlockText.value, t.value.genesis.marketClosed.holdingsSafe);
    return;
  }
  if (!displayedPendingKey.value && !gate.value.eligible) {
    toast.error(t.value.genesisEligibility.toastIneligible, t.value.genesisEligibility.toastIneligibleSub);
    return;
  }
  if (!displayedPendingKey.value && qty.value > gate.value.capRemaining) {
    toast.error(
      t.value.genesisEligibility.toastCapReached,
      fmt(t.value.genesisEligibility.toastCapReachedSub, { n: remoteApiEnabled ? genesis.remoteEligibility?.maxPerUser ?? 0 : GENESIS_ELIGIBILITY_POLICY.maxPerUser }),
    );
    return;
  }
  if (remoteApiEnabled && !confirmationCurrent()) {
    emitClose();
    return;
  }
  const quantity = qty.value;
  const expectedPrice = price.value;
  const pendingKey = displayedPendingKey.value;
  const account = displayAccount;
  purchasing.value = true;
  let committed = false;
  try {
    // 🔴🔴 mock 模式(无服务端)必须**在本页扣款记账**,和迁移前一样 ——
    //   8-10 转服务端权威时把「扣款 ⊗ 记账 + 铸造失败冲正」整段从本页删掉了(服务端会做),
    //   可 mock 侧没有服务端:实测创世节点**白送**(铸了席位、余额分文未动、账单零行)。
    //   这一段是原实现原样恢复,只多套一层 `!remoteApiEnabled`;远端模式一行都不走。
    //   顺序不可调:扣款⊗记账(一次提交)→ 铸席位 → 失败冲正。理由见 money-receipt.ts。
    if (!remoteApiEnabled) {
      await useGenesisConfig().refresh();
      if (sheetBlocked.value || !gate.value.eligible) {
        toast.error(sheetBlocked.value ? sheetBlockText.value : t.value.genesisEligibility.toastIneligible);
        return;
      }
      if (expectedPrice === null || expectedPrice !== genesis.unitPriceUSDT) {
        toast.error(t.value.genesis.purchasePriceReview);
        return;
      }
      const cost = quantity * expectedPrice;
      const billRef = `GENESIS-PRIM-${Date.now().toString(36).toUpperCase()}`;
      const before = app.captureMoney();
      const paid = postMoneyBill({
        type: "purchase",
        symbol: "USDT",
        amount: -cost,
        status: "posted",
        memo: `Genesis primary · ${quantity} slot${quantity > 1 ? "s" : ""} @ ${expectedPrice}`,
        ref: billRef,
      });
      const geo = geoPolicyUserMessage(paid, t.value.geoPolicy);
      if (geo) { toast.error(geo, t.value.geoPolicy.fundsSafeNote); return; }
      if (paid === "insufficient") {
        toast.error(t.value.genesis.purchaseError, fmt(t.value.genesis.purchaseErrorSubtitle, {
          cost: formatAmount(cost), balance: formatAmount(app.user.usdtBalance),
        }));
        return;
      }
      if (paid !== "ok") return;   // 落盘失败:收口点已还原资金并提示,账上无残留
      const r = await genesis.purchase(quantity, expectedPrice);
      if (!r.ok) {
        // 铸造失败 → 走**同一个**收口点冲正:restoreTo 精确还原可提额度(裸 credit 只加总余额,
        // 一次「扣款→失败→退款」就把可提额永久压低),并补一条反向分录(退款也必须有账)。
        // persist-verdict-ok: 冲正腿:收口点内部对退不回去已走 reportStuckFunds 响亮终态、退得回去弹 txNotSaved,调用方无需再动作
        postMoneyBill({
          type: "purchase",
          symbol: "USDT",
          amount: cost,
          status: "posted",
          memo: `Genesis primary reversed · ${quantity} slot${quantity > 1 ? "s" : ""} refunded`,
          memoKey: "genesisReversed",
          memoParams: { n: quantity },
          ref: `${billRef}-REV`,   // 冲正分录的键必须与原分录分开,否则 addOnce 会误判重
        }, { restoreTo: before });
        if (r.reason === "price-changed") toast.error(t.value.genesis.purchasePriceReview);
        else if (r.reason === "market-closed") toast.error(sheetBlockText.value, t.value.genesis.marketClosed.holdingsSafe);
        else if (r.reason === "cap") {
          toast.error(t.value.genesisEligibility.toastCapReached,
            fmt(t.value.genesisEligibility.toastCapReachedSub, { n: remoteApiEnabled ? genesis.remoteEligibility?.maxPerUser ?? 0 : GENESIS_ELIGIBILITY_POLICY.maxPerUser }));
        } else toast.error(fmt(t.value.genesis.onlyNLeft, { n: remaining.value }), t.value.genesis.reduceQty);
        return;
      }
      committed = true;
      emit("update:open", false);
      showConfirmedSuccess(quantity);
      return;
    }
    if (expectedPrice === null && !pendingKey) {
      await refreshConfirmationPrice();
      if (props.open && account === displayAccount && confirmationCurrent()) toast.error(t.value.genesis.purchasePriceReview);
      return;
    }
    // The Genesis store and App wallet store have independent epoch counters.
    // Capture the wallet store's fence before the mutation so its own receipt
    // validator can project the canonical balance immediately.
    const walletReceiptScope = app.captureRemoteAccountRequest();
    const result = await genesis.purchase(quantity, expectedPrice, pendingKey);
    if (!result.ok) {
      if (!props.open || account !== displayAccount || !confirmationCurrent()) return;
      if (result.reason === "price-changed" || result.reason === "price-invalid") {
        displayedPendingKey.value = undefined;
        await refreshConfirmationPrice();
        if (props.open && account === displayAccount && confirmationCurrent()) toast.error(t.value.genesis.purchasePriceReview);
        return;
      }
      const hasPending = showPendingPurchase();
      if (result.reason === "review-pending" && !hasPending) await refreshConfirmationPrice();
      // 🔴 「够不着服务端」必须和「服务端说不卖」分开讲:混在一起的话,一次网络抖动
      //   会被讲成「活动已关闭」,用户以为错过了活动就走了,而不是重试一下。
      //   store 侧用全仓统一的 isSettledRejection 判这件事,页面只负责选文案。
      const copy = result.reason === "insufficient-funds"
        ? [t.value.genesis.purchaseInsufficient, fmt(t.value.genesis.purchaseInsufficientSub, {
          cost: expectedPrice === null ? "—" : formatAmount(quantity * expectedPrice, 6),
          balance: formatAmount(app.user.usdtBalance),
        })]
        : result.reason === "run-conflict"
          ? [t.value.genesis.purchaseRunConflict, t.value.genesis.purchaseRunConflictSub]
          : result.reason === "unavailable" || result.reason === "review-pending"
            ? [t.value.genesis.purchaseUnavailable, t.value.genesis.purchaseUnavailableSub]
            : result.reason === "not-eligible"
              ? [t.value.genesisEligibility.toastIneligible, t.value.genesisEligibility.toastIneligibleSub]
              : result.reason === "market-closed"
                ? [sheetBlockText.value, t.value.genesis.marketClosed.holdingsSafe]
                : result.reason === "cap"
                  ? [t.value.genesisEligibility.toastCapReached,
                    fmt(t.value.genesisEligibility.toastCapReachedSub, { n: genesis.remoteEligibility?.maxPerUser ?? 0 })]
                  : [t.value.genesis.tier.soldOut, t.value.genesis.reduceQty];
      toast.error(copy[0], copy[1]);
      return;
    }
    // The Java receipt and App wallet page now share nx_user_wallet as their
    // authority. Project the confirmed balance immediately; wallet bills will
    // read the matching nx_wallet_ledger OUT row on entry.
    if (result.walletBalanceUsdt !== undefined && result.walletReceiptSourceEnvironment !== undefined) {
      app.adoptDevelopmentGenesisWallet(
        result.walletBalanceUsdt,
        walletReceiptScope,
        result.walletReceiptSourceEnvironment,
      );
    }
    committed = true;
    emit("update:open", false);
    showConfirmedSuccess(quantity);
  } finally {
    if (committed) await nextTick();
    purchasing.value = false;
  }
}

const panelStyle: CSSProperties = { borderRadius: "var(--nx-glass-radius) var(--nx-glass-radius) 0 0", boxShadow: "var(--nx-glass-edge)",
  background: "var(--nx-glass-fill)",
  borderTop: "none",
  padding: "18px 16px var(--nx-overlay-bottom)",
};
const titleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "20px",
  fontWeight: 600,
  letterSpacing: "-0.018em",
  color: "var(--v5-ink)",
  lineHeight: 1.2,
};
const subtitleStyle: CSSProperties = {
  marginTop: "4px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  color: "var(--v5-ink-3)",
};
const closeBtnStyle: CSSProperties = { width: "40px", height: "40px", borderRadius: "999px", color: "var(--v5-ink-3)" };
const stepperWrapStyle: CSSProperties = { background: "var(--v5-surface-2)", borderRadius: "16px", padding: "16px" };
const stepperLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  color: "var(--v5-ink-3)",
  fontWeight: 500,
};
const minusBtnStyle = computed<CSSProperties>(() => ({
  width: "44px",
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-surface)",
  border: "1px solid var(--v5-border)",
  color: qty.value <= 1 ? "var(--v5-ink-4)" : "var(--v5-ink)",
}));
const plusBtnStyle: CSSProperties = {
  width: "44px",
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-brand)",
  boxShadow: "var(--v5-spotlight-brand)",
  color: "var(--v5-on-brand)",
};
const qtyStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "56px",
  letterSpacing: "-0.034em",
  color: "var(--v5-ink)",
  lineHeight: 1,
};
const summaryStyle: CSSProperties = {
  marginTop: "12px",
  background: "var(--v5-surface-2)",
  borderRadius: "14px",
  padding: "16px",
  fontSize: "var(--ui-type-list-subtitle)",
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};
const rowLabelStyle: CSSProperties = { color: "var(--v5-ink-3)" };
const rowLabelMutedStyle: CSSProperties = { color: "var(--v5-ink-4)" };
const rowValStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 500,
  fontSize: "var(--ui-type-list-subtitle)",
  letterSpacing: "-0.005em",
  color: "var(--v5-ink)",
};
const rowValSuccessStyle: CSSProperties = { ...rowValStyle, color: "var(--v5-success)" };
const rowValBoldStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontWeight: 600,
  fontSize: "20px",
  letterSpacing: "-0.014em",
  color: "var(--v5-ink)",
};
const dividerStyle: CSSProperties = { height: "1px", background: "var(--v5-border)", margin: "8px 0" };
// disabled 派生(《05》§6.1):文字/图标降 --v5-ink-4 + 填充降 surface 系 + 撤 glow。
// icon 是 stroke="currentColor"、文案继承 color → 一处改两者同步降。
// 半屏内的锁定块(替代提交按钮)。soft tint + **零 border**(带 bg 的容器不加边框);
// 用 warning 语义而非 error —— 这是运营节奏,不是故障。
const blockedNoticeStyle: CSSProperties = {
  marginTop: "16px",
  padding: "14px 16px",
  borderRadius: "14px",
  background: "color-mix(in srgb, var(--v5-warning) 10%, transparent)",
};
const blockedTitleStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  fontWeight: 500,
  color: "var(--v5-warning-ink)",
  textWrap: "pretty",
};
const blockedSubStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "12px",
  color: "var(--v5-ink-3)",
  marginTop: "3px",
  lineHeight: 1.5,
  textWrap: "pretty",
};
const submitStyle = computed<CSSProperties>(() => ({
  marginTop: "16px",
  height: "48px",
  padding: "0 20px",
  borderRadius: "999px",
  gap: "8px",
  // Primary L in a sheet (03 §3.1): 48 high, 20 side padding; disabled is the same face at 50%, not a new grey.
  background: "var(--v5-brand)",
  boxShadow: submitDisabled.value ? "none" : "var(--v5-spotlight-brand)",
  color: "var(--v5-on-brand)",
  opacity: submitDisabled.value ? 0.5 : 1,
  fontFamily: "var(--font-v5)",
  fontWeight: 500,
  fontSize: "var(--ui-type-button)",
  letterSpacing: "-0.005em",
}));

// 遮罩只拦指针不拦键盘:不接这一层,弹层打开后 Tab 会直接走到背景(那里有花钱的按钮),
// 且没有 Esc、关掉后焦点也回不到触发它的控件。


</script>

<style scoped>
.genesis-purchase-wait { display: block; margin-top: 8px; text-align: center; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.nx-sheet-backdrop {
  position: fixed;
  inset: 0;
  z-index: 790;
  background: var(--v5-bg-color-mask);
  backdrop-filter: blur(8px);
}
.nx-sheet-panel {
  box-sizing: border-box;
  max-height: calc(100vh - var(--nx-overlay-top));
  overflow-y: auto;
  overscroll-behavior: contain;
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 800;
  border-top-left-radius: 16px;
  border-top-right-radius: 16px;
}
.nx-sheet-fade-enter-active,
.nx-sheet-fade-leave-active {
  transition: opacity 0.24s cubic-bezier(0.32, 0.72, 0, 1);
}
.nx-sheet-fade-enter-from,
.nx-sheet-fade-leave-to {
  opacity: 0;
}
.nx-sheet-slide-enter-active {
  transition: transform 0.32s cubic-bezier(0.16, 1, 0.3, 1);
}
.nx-sheet-slide-leave-active {
  transition: transform 0.24s cubic-bezier(0.32, 0.72, 0, 1);
}
.nx-sheet-slide-enter-from,
.nx-sheet-slide-leave-to {
  transform: translateY(100%);
}
</style>
