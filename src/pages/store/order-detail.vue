<!--
  Order detail — ported from Nexion-prototype/app/(main)/store/orders/[id]/
  page.tsx. Dynamic [id] → ?id= query (onLoad). Single-order tracking:
    hero status (color-keyed by status) → activated→Earn jump → order summary →
    4-stage deployment timeline → cancel action (only while "placed").

  While on this page, advanceOrder(id) ticks every 3s so the provisioning bar
  moves visibly. Cancel uses confirm() from the ui store (danger). Wrapped in
  <AppChassis active="store">; back + "Order details" title live in the sticky
  chassis nav header via useSetPageHeader.

  Status-color opacity tints use color-mix(... transparent) since uni can't do
  the source's `${color}10` hex-suffix on a CSS variable.
-->
<template>
  <AppChassis active="store">
    <!-- Chassis-nav pages (useSetPageHeader) don't get sub-page-header.vue's global
         24px .spv gap, so the nav→content breathing is supplied here once. -->
    <view style="color: var(--v5-ink); padding-top: 24px">
      <!-- D16: this order's own wallet receipt confirms the debit while the order's data is refused. The debit is the result,
           with the receipt's exact amount (03 §3.6.1 结果头); the refused data and its next step are said apart (R4). The page's
           one 重新加载 sits under it with its cooldown reason (03 §3.1 禁用). -->
      <view v-if="deniedReceipt" class="order-denied-paid">
        <NxResultHead id="order-denied-result" tone="success" :title="deniedReceipt.paymentMethod === 'VOUCHER' ? pendingCopy.voucherSettledTitle : pendingCopy.paidDeniedTitle" :description="deniedDataMessage">
          <view class="order-denied-paid__amount"><text class="order-denied-paid__label">{{ pendingCopy.paidAmount }}</text><CheckoutAmount class="order-denied-paid__value" :value="deniedReceipt.amount" :currency="deniedReceipt.currency" precision="full" /></view>
        </NxResultHead>
        <view class="order-denied-paid__actions">
          <NxButton variant="text" size="small" :label="t.ui.reload" :busy="remoteOrderRefreshing" :disabled="detailReloadCooling" :aria-describedby="detailReloadCooling ? 'order-denied-result' : undefined" @click="reloadDetail" />
          <NxButton variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
        </view>
      </view>
      <EmptyState v-else-if="remoteOrderError && !resultOrder" kind="recoverable-error" page title-id="order-detail-result"
        :title="detailDenialMessage || t.orders.loadFailed" :cta-label="t.ui.reload"
        :cta-busy="remoteOrderRefreshing" :cta-disabled="detailReloadCooling" :cta-note="detailReloadCooling && !detailDenialMessage ? t.ui.refreshFailed : undefined"
        @cta="reloadDetail">
        <!-- A refusal keeps its 重新加载 (it reads again) and adds its next step, so its line is the short one (03 §3.4 无权限). -->
        <NxButton v-if="detailDenialMessage" class="order-detail-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
      </EmptyState>

      <view v-if="showRemoteOrderLoading" class="text-center" role="status" aria-live="polite" style="padding: 20px">
        <text class="block" style="font-size: var(--ui-type-list-subtitle); color: var(--v5-ink-3)">{{ t.orders.refreshing }}</text>
        <text class="block" :style="sectionLabelStyle" style="margin-top: 24px">{{ t.orders.orderSummary }}</text>
        <text class="block" :style="sectionLabelStyle" style="margin-top: 24px">{{ t.orders.timelineTitle }}</text>
      </view>

      <!-- Order not found only after the scoped remote read settles. -->
      <view v-else-if="showOrderNotFound" class="text-center" style="padding: 20px">
        <text class="block" style="font-size: var(--ui-type-list-subtitle); color: var(--v5-ink-3); margin-bottom: 12px">{{ t.orders.notFound }}</text>
        <view class="inline-flex items-center justify-center active:opacity-90" :style="notFoundBtnStyle" role="button" tabindex="0" :aria-label="t.orders.title" @click.stop="goOrders">
          <text class="nx-after-arrow">{{ t.orders.title }}</text>
        </view>
      </view>

      <!-- FEAT-TRIAL05 purchase result: shown once right after a trial purchase. -->
      <view v-else-if="resultOrder && resultShown" class="order-payment-result" data-testid="trial-purchase-result">
        <!-- The trial purchase's 「… 已在 … 开始运行」 takes the product line's place once the head reaches 设备已激活, and 共节省
             sits beside the paid amount (board A). Its exits are in the bottom bar below (#pageFixed). -->
        <CheckoutResult ref="paymentResult" :order-no="resultOrder.id" :state="paymentResultState" :delivery="resultOrder.deviceDelivery ?? paymentResultReceipt?.deviceDelivery" :inventory-fallback-device-id="resultOrder.status === 'inventory' ? resultOrder.deviceId : undefined" :payment-confirmed="!!paymentResultAmount" :product-name="commerceOrderTitle(resultOrder,locale.code)" :product-image="resultOrder.imageUrl ?? getOrderProductMedia(resultOrder.productId, resultOrder.lineItems)?.src" :amount="resultExactAmount ?? paymentResultAmount?.value" :currency="paymentResultAmount?.currency" :amount-precision="resultExactAmount ? 'full' : undefined" :amount-below-cent="!resultExactAmount && subCentTrialWalletPaid !== undefined" :error="paymentResultState === 'error' ? t.orders.walletPaymentConfirmedRefreshPending : ''" :complete-line="showTrialResult && paymentResultState === 'activated' ? resultRunningText : undefined" :saved="showTrialResult && orderSaved > 0 ? orderSaved : undefined" @devices="goDevices" @support="contactOrderSupport" @order="showTrialResult = false; showInventoryResult = false; paymentResultVisible = false">
        <!-- Credited trial rewards: the one tinted card of the screen, amber for rewards (01 §1.1.2). -->
        <view v-if="showTrialResult && resultOrder.trialReward && (resultOrder.trialReward.usdt > 0 || resultOrder.trialReward.nex > 0)" class="trial-result-credit nx-tint" role="group" :aria-label="purchaseCopy.resultCredited">
          <text class="trial-result-credit-label">{{ purchaseCopy.resultCredited }}</text>
          <view v-if="resultOrder.trialReward.usdt > 0" class="trial-result-row"><text>{{ purchaseCopy.resultUsdt }}</text><text class="trial-result-usdt">+{{ formatAmount(resultOrder.trialReward.usdt) }}<text class="trial-result-unit">{{ '\u00A0USDT' }}</text></text></view>
          <view v-if="resultOrder.trialReward.nex > 0" class="trial-result-row"><text>{{ purchaseCopy.resultUvt }}</text><text class="trial-result-uvt">+{{ formatAmount(resultOrder.trialReward.nex) }}<text class="trial-result-unit">{{ '\u00A0UVT' }}</text></text></view>
        </view>
        </CheckoutResult>
      </view>

      <template v-else-if="order">
        <!-- Status hero (DS-28): the progress track is the page's main visual;
             the card's next step sits at its foot. -->
        <LoopScope class="order-hero nx-tint" :style="{ '--order-tone': statusColor, '--nx-tint-edge-light': statusColor === 'var(--v5-brand)' ? 'var(--ui-tint-edge-soft)' : '100%' }" data-testid="order-hero">
          <view class="order-hero__top">
            <view class="order-hero__text">
              <NxTag :tone="statusTone" :label="statusLabel(order.status)" />
              <text class="order-hero__title">{{ commerceOrderTitle(order,locale.code) }}</text>
              <text v-if="order.status === 'provisioning'" class="order-hero__hint">{{ dynamicHint }}</text>
              <text v-if="order.status === 'activated'" class="order-hero__hint">{{ activatedHint }}</text>
              <view v-else-if="heroHint" class="order-hero__hint" :class="{ 'order-hero__hint--warning': order.status === 'placed' }">
                <svg v-if="order.status === 'placed'" class="order-hero__hint-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
                <text>{{ heroHint }}</text>
              </view>
            </view>
            <view class="order-hero__art" aria-hidden="true">
              <!-- A bundle shows its first two models standing together: the second behind on the right, the first in front. -->
              <view v-if="(order.lineItems?.length ?? 0) > 1" class="order-hero__group nx-home-art-float">
                <CatalogMachineImage v-for="(item, index) in order.lineItems!.slice(0, 2).reverse()" :key="item.sku" class="order-hero__image" :class="index === 0 ? 'order-hero__image--back' : 'order-hero__image--front'" :sku="item.sku" :image-url="getProductMedia(item.sku)?.src" :scope-key="order.id" />
              </view>
              <CatalogMachineImage v-else class="order-hero__image nx-home-art-float" :sku="order.lineItems?.[0]?.sku ?? order.productId" :image-url="heroImage" :scope-key="order.id" />

            </view>
          </view>

          <view v-if="trackSteps.length" class="order-track" :style="{ gridTemplateColumns: `repeat(${trackSteps.length}, minmax(0, 1fr))` }" role="list" :aria-label="t.orders.timelineTitle">
            <view v-for="(step, i) in trackSteps" :key="step.stage" class="order-track__step" role="listitem" :aria-hidden="step.state === 'todo' ? 'true' : undefined">
              <view v-if="i < trackSteps.length - 1" class="order-track__segment"><view v-if="step.segmentDone" class="order-track__fill nx-viz-grow" /></view>
              <view class="order-track__dot" :class="[`order-track__dot--${step.state}`, { 'order-track__dot--live': step.state === 'current' && (isProvisioning || order.status === 'paid') }]">
                <svg v-if="step.state === 'done'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                <svg v-else-if="step.state === 'failed' || step.state === 'stopped'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </view>
              <!-- Steps not reached yet show only their dot; the label appears once the order gets there. -->
              <text v-if="step.state !== 'todo'" class="order-track__label" :class="[`order-track__label--${step.state}`, { 'order-track__label--waiting': step.state === 'current' && order.status === 'placed' }]">{{ step.label }}</text>
            </view>
          </view>

          <text v-if="needsRecovery" class="order-hero__note" data-testid="order-recovery">{{ recoveryHint }}</text>
        </LoopScope>

        <!-- Pending remote orders can retry only the idempotent UVEL wallet debit. -->
        <view v-if="(orderAction || orderCommandUnavailable) && !externalPayment && !refusedPayment" class="order-block" role="status">
          <text class="block">{{ orderCommandDenial ? orderCommandDenialMessage : orderAction?.kind==='cancel' ? recoveryCopy.cancelPending : recoveryCopy.paymentPending }}</text>
          <!-- The same-key wallet recovery is the tray's 继续付款 (04 §4.0: the card keeps only the state). -->
          <view v-if="orderAction?.kind==='cancel'" class="flex flex-wrap gap-2 mt-3">
            <NxButton variant="secondary" size="small" :label="recoveryCopy.retryCancel" :disabled="orderCommandQuerying || cancellingOrder" @click="recoverOrderAction(true)" />
          </view>
        </view>

        <!-- The settlement and the calculation of the original amount due are separate. -->
        <view class="order-summary order-block">
          <text class="order-summary__title">{{ t.orders.orderSummary }}</text>
          <view class="order-summary__total">
            <text class="order-summary__total-label">{{ summaryPaid ? purchaseCopy.orderPaid : paymentCopy.payable }}</text>
            <CheckoutAmount class="order-summary__amount" :value="orderSummaryAmount?.value" :currency="orderSummaryAmount?.currency" :below-cent="subCentTrialWalletPaid !== undefined" />
          </view>
          <!-- The order read failed for now and the kept amounts are the last confirmed ones (R3 I09): one quiet line, no button. -->
          <view v-if="remoteOrderTransient" class="order-summary__retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
          <DetailRow :label="t.orders.quantity" :value="`${orderQuantity}`" />
          <view v-if="order.lineItems?.length" class="order-summary__lines">
            <view v-for="item in order.lineItems" :key="item.sku" class="order-summary__line">
              <view class="order-summary__line-thumb" aria-hidden="true"><CatalogMachineImage class="order-summary__line-image" :sku="item.sku" :image-url="getProductMedia(item.sku)?.src" :scope-key="order.id" /></view>
              <view class="flex-1 min-w-0">
                <text class="order-summary__line-name">{{ (item.name) }}</text>
                <text class="order-summary__line-meta">{{ item.quantity }} × {{ lineMoney(item.unitPriceUsdt) }}<text v-if="lineUnitHidden" class="nx-sr-only"> USDT</text></text>
              </view>
              <text class="order-summary__line-amount">{{ lineMoney(item.lineAmountUsdt) }}<text v-if="lineUnitHidden" class="nx-sr-only"> USDT</text></text>
            </view>
          </view>
          <DetailRow v-if="(order.itemCount ?? 1) === 1 && orderQuantity > 1" :label="t.orders.unitPrice" :value="summaryMoney(order.unitPrice)" />
          <DetailRow v-if="Number(order.subtotal) !== Number(order.total)" :label="t.orders.subtotal" :value="summaryMoney(order.subtotal, true)" />
          <!-- The label follows the source of the full discount shown in this row. -->
          <DetailRow v-if="order.discount > 0" :label="bundleDiscountOnly ? pendingCopy.bundleDiscount : t.orders.discount" :value="discountMoney(order.discount)" />
          <DetailRow v-if="(order.tradeInCredit ?? 0) > 0" :label="t.tradein.checkoutRowLabel" :value="discountMoney(order.tradeInCredit ?? 0)" />
          <!-- Trial conversion orders: each checkout discount on its own row (never folded into the voucher line). Every amount
               row here is a value in ink with the minus sign (01 §1.1.1 #1, #4; 06 §6.2); the card's one key figure is the total. -->
          <DetailRow v-if="(order.promoDiscountUSD ?? 0) > 0" :label="t.orders.trialDiscount" :value="discountMoney(order.promoDiscountUSD ?? 0)" />
          <DetailRow v-if="(order.trialOffsetUSD ?? 0) > 0" :label="t.orders.trialOffset" :value="discountMoney(order.trialOffsetUSD ?? 0)" />
          <DetailRow v-if="(order.earlyDiscountUSD ?? 0) > 0" :label="trialLifecycle.earlyDiscountLabel" :value="discountMoney(order.earlyDiscountUSD ?? 0)" />
          <DetailRow v-if="summaryPaid" :label="paymentCopy.payable" :value="subCentTrialWalletPaid ? '<0.01\u00a0USDT' : summaryMoney(order.total, true)" />
          <DetailRow v-if="trialRewardText && order.status !== 'refunded'" :label="purchaseCopy.orderTrialReward" :value="trialRewardText" />
          <template v-if="order.status === 'refunded'">
            <DetailRow v-if="order.refundAmountUsdt != null" :label="t.orders.refundAmount" :value="usdt(order.refundAmountUsdt)" />
            <DetailRow v-if="order.refundChannel" :label="t.orders.refundChannel" :value="refundChannelLabel" />
            <DetailRow v-if="order.refundBillNo" :label="t.orders.refundBillNo" :value="order.refundBillNo" mono copyable />
            <text v-if="order.trialReward?.reversedOnRefund && trialRewardText" class="order-summary__note">{{ purchaseCopy.orderRewardsReversed }}</text>
            <view v-if="!order.refundedAt && order.refundAmountUsdt == null && !order.refundBillNo" role="status" class="order-summary__note">
              <text>{{ t.orders.refundDetailsUnavailable }}</text>
            </view>
          </template>
          <view v-if="fullyVoucherSettled" role="status" aria-live="polite" class="order-summary__settled">
            <text class="block">{{ t.orders.voucherSettledNoWalletDebit }}</text>
          </view>
          <view class="order-summary__divider" />
          <DetailRow :label="t.orders.orderIdLabel" :value="order.id" mono copyable />
          <DetailRow v-if="showDataCenter" :label="t.orders.dataCenter" :value="dataCenterLabel" />
          <DetailRow :label="t.orders.placedAt" :value="dt(order.placedAt)" />
          <DetailRow v-if="order.status === 'placed' && order.expiresAt" :label="t.orders.expiresAt" :value="dt(order.expiresAt)" warning />
          <DetailRow v-if="order.paidAt" :label="t.orders.paidAt" :value="dt(order.paidAt)" />
          <DetailRow v-if="order.activatedAt" :label="t.orders.activatedAt" :value="dt(order.activatedAt)" />
          <DetailRow v-if="order.refundedAt" :label="t.orders.refundedAt" :value="dt(order.refundedAt)" />
        </view>

        <OrderRewards v-if="remoteApiEnabled && id" :order-no="id" />
        <view :class="stickyActionsVisible ? 'order-tray-space' : 'order-end-space'" :style="stickyActionsVisible && orderTrayHeight ? { height: 'calc(' + orderTrayHeight + 'px - 2px)' } : undefined" />
      </template>
    </view>
    <template #pageFixed>
      <!-- The order's next actions sit in the thumb zone at the bottom of the page (DS-30), whatever its state. -->
      <!-- The purchase result's exits (PRD purchase payment, line 49; 04 §4.0): none until its presentation completes,
           then 查看订单 as a tray text button beside the result's own exits (查看设备, or 设备仓库, or 联系客服 on a failure,
           whose 查看订单 the result itself offers). A delivery to inventory keeps only its own two exits. The bar keeps its
           place, hidden and untouchable, until the presentation completes, so the result reserves its final height. -->
      <view v-if="resultShown && paymentResult" class="order-sticky order-sticky--result checkout-result-tray nx-glass-bar" :class="{ 'is-waiting': !paymentResult.done }">
        <NxButton v-if="paymentResultState !== 'failed' && paymentResultState !== 'inventory'" variant="secondary" :label="purchaseCopy.resultOrder" @click="showTrialResult = false; showInventoryResult = false; paymentResultVisible = false" />
        <NxButton v-for="exit in paymentResult.exits" :key="exit.key" :variant="exit.primary ? 'primary' : 'secondary'" :label="exit.label" @click="exit.run()" />
      </view>
      <view v-if="order && stickyActionsVisible && !resultShown" ref="orderTray" class="order-sticky order-actions-tray nx-glass-bar">
        <template v-if="pendingOrderActionsVisible">
          <!-- A full-price order for the device now on trial (R13) cannot be paid: the reason above the tray, cancel stays, and the
               way on is the trial credit with this device preselected (04 普通结算与本人试用设备). -->
          <!-- The order's current status is not confirmed (R2/R3 例外): pay and cancel wait for it, one reason above them (03 §3.1).
               It comes first: a trial-eligibility reason only shows when the order itself is readable (review F04). -->
          <text v-if="orderReadFailed" id="order-read-wait-note" class="nx-tray-note w-full" role="status">{{ pendingCopy.continueAfterRefresh }}</text>
          <!-- The original payment's read was refused (F01, R4): why pay and cancel are grey, above them (03 §3.1 底部操作栏). -->
          <text v-else-if="originalPaymentDenialText" id="order-payment-denied-note" class="nx-tray-note w-full" role="status" tabindex="-1">{{ originalPaymentDenialText }}</text>
          <text v-else-if="trialOrderWaitNote" id="order-trial-wait-note" class="nx-tray-note w-full" role="status">{{ trialOrderWaitNote }}</text>
          <!-- The original wallet payment is not settled or its read was refused: why pay is grey, above it (03 §3.1 底部操作栏). -->
          <text v-else-if="walletCommandWaitReason" id="order-wallet-wait-note" class="nx-tray-note w-full" role="status">{{ walletCommandWaitReason }}</text>
          <!-- Cancel looks the way its guard decides (I03): dimmed whenever handleCancel would stop, so it never looks usable and does
               nothing; an external payment keeps it usable to say why (cancelBlocked). -->
          <NxButton v-if="!order.promotionQuoteId || ownTrialOrderProduct" class="order-hero__cancel nx-reverse-action" variant="secondary" :label="t.orders.cancelOrder" :busy="cancellingOrder"
            :disabled="!externalPayment && !cancellingOrder && !canCancelCurrentOrder()" :aria-describedby="externalPayment ? undefined : orderReadFailed ? 'order-read-wait-note' : originalPaymentDenialText ? 'order-payment-denied-note' : trialOrderPaymentDiscoveryFailed ? 'order-trial-wait-note' : undefined" @click="handleCancel" />
          <!-- One verb for paying an open order on every surface (结算页, 外付中, 钱包待付): 继续付款; the name also says the amount. -->
          <NxButton v-if="ownTrialOrderProduct" variant="primary" :label="t.store.buyWithTrialCredit" @click="navTo(trialConversionReviewHref(ownTrialOrderProduct))"><text>{{ t.store.buyWithTrialCredit }}</text><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg></NxButton>
          <NxButton v-else-if="remoteApiEnabled && (!paymentExpired || externalPayment)" class="order-hero__pay" data-testid="order-continue-payment" variant="primary"
            :label="t.orders.paymentInProgressContinue + ' · ' + paymentCopy.payable + ' ' + formatCheckoutReviewAmount(commerceOrderAmount(order).value, commerceOrderAmount(order).currency, { unit: true })"
            :busy-label="pendingPaymentChecking || trialOrderWaitReason === 'loading' ? pendingCopy.checking : undefined" :busy="pendingPaymentChecking || payingFromWallet || trialOrderWaitReason === 'loading'"
            :disabled="trialOrderWaitReason === 'failed' || !detailPaymentReadAuthorized || walletCommandBlocksPayment" :aria-describedby="orderReadFailed ? 'order-read-wait-note' : originalPaymentDenialText ? 'order-payment-denied-note' : trialOrderWaitNote ? 'order-trial-wait-note' : walletCommandWaitReason ? 'order-wallet-wait-note' : undefined"
            @click="requestPendingPayment(false, 'tray')"><text>{{ t.orders.paymentInProgressContinue }}</text></NxButton>
        </template>
        <template v-else-if="needsRecovery">
          <NxButton v-if="canBuyAgain" variant="secondary" :label="buyAgainLabel" @click="goStore" />
          <NxButton variant="primary" :label="t.orders.copyAndSupport" @click="contactOrderSupport" />
        </template>
        <template v-else-if="order.status === 'activated' || order.status === 'inventory'">
          <NxButton v-if="canBuyAgain" variant="secondary" :label="buyAgainLabel" @click="goStore" />
          <NxButton v-if="order.status === 'activated'" variant="primary" :label="t.uiChrome.viewOnEarn" @click="goEarn"><text>{{ t.uiChrome.viewOnEarn }}</text><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg></NxButton>
          <NxButton v-else variant="primary" :label="t.myDevices.inventoryTitle" @click="navTo('/pages/me/devices')"><text>{{ t.myDevices.inventoryTitle }}</text><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg></NxButton>
        </template>
        <NxButton v-else-if="canBuyAgain" variant="primary" :label="buyAgainLabel" @click="goStore" />
      </view>
      <!-- 继续付款 stops while the original payment's read is refused (requestPendingPayment returns on it): grey here too, with
           the refusal as its reason under the body (F01, 03 §3.1); 稍后再说 stays the exit. -->
      <NxNoticeDialog :open="cancelBlocked" icon="clock" :title="t.orders.cancelBlockedTitle" :body="t.orders.cancelBlockedBody"
        :primary="t.orders.paymentInProgressContinue" :secondary="t.orders.cancelBlockedOk" :disabled="!!originalPaymentReadDenial"
        :primary-describedby="originalPaymentDenialText ? 'order-cancel-blocked-denied' : undefined" @primary="cancelBlocked = false; requestPendingPayment()" @secondary="cancelBlocked = false">
        <view v-if="originalPaymentDenialText" id="order-cancel-blocked-denied" class="pending-notice-reason" role="status"><svg class="pending-notice-reason__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg><text>{{ originalPaymentDenialText }}</text></view>
      </NxNoticeDialog>
      <NxNoticeDialog class="pending-order-notice" :open="!!paymentNotice" :title="paymentNotice === 'query' ? pendingCopy.queryFailed : pendingCopy.cannotPay" :body="paymentNoticeReason === pendingCopy.queryFailed ? '' : paymentNoticeReason"
        :icon="paymentNotice === 'query' ? 'alert' : 'info'" :primary="paymentNotice === 'query' ? pendingCopy.retry : orderAction?.kind === 'cancel' ? recoveryCopy.retryCancel : orderAction || orderCommandUnavailable || liveOrder?.promotionQuoteId ? pendingCopy.viewDetails : liveOrder?.status === 'placed' ? pendingCopy.cancelOrder : pendingCopy.viewDetails"
        :secondary="t.store.coCancel" :busy="pendingPaymentChecking || cancellingOrder || orderCommandQuerying" @primary="runPaymentNoticeAction" @secondary="paymentNotice = ''">
        <text v-if="noticeCancelFailed" class="pending-notice-error" role="alert">{{ pendingCopy.cancelFailed }}</text>
      </NxNoticeDialog>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useVisibleInterval } from "@/composables/use-tab-page-lifecycle";
import { isVisibleUsdtNetwork } from "@/lib/usdt-network-options";
import { dateLocale } from "@/i18n/format";
import { commerceOrderAmount, commerceOrderHasPayment, commerceOrderIsPaid, commerceOrderTitle, commercePaidOrderAmount, commerceCopy } from "@/lib/commerce-review";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import { useLocaleStore } from "@/store/locale";
import { formatAmount as formatPlainAmount } from "@/lib/amount-display";
import { formatCheckoutReviewAmount } from "@/lib/checkout-review-amount";
import OrderRewards from '@/components/promotion/order-rewards.vue';
import { attributedBundleDiscount } from '@/api/bundle-quote';
import { ref, shallowRef, computed, watch, nextTick, onUnmounted, type CSSProperties } from "vue";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import { useTrayHeight } from "@/composables/use-tray-height";
import { discoverOrderPayment, orderPaymentDiscoveryRetryNotBefore, orderPaymentReadDenial, pendingOrderPayment, recoverOrderPaymentRead, refusedPurchasePayment, usePurchasePayment, onPurchaseRecordReleased, takeOrderMethodReturn, type PurchaseContextCheck } from "@/store/purchase-payment";
import CheckoutAmount from "@/components/checkout/CheckoutAmount.vue";
import DetailRow from "@/components/store/order-detail-row.vue";
import CheckoutPaymentSheet from "@/components/checkout/CheckoutPaymentSheet.vue";
import CheckoutResult from "@/components/checkout/CheckoutResult.vue";
import { checkoutFlowCopy } from "@/lib/checkout-flow-copy";
import { orderPaymentRejection, orderTrialConversionRequired, trialConversionReviewHref } from '@/lib/order-payment-rejection';
import { getOrderProductMedia, getProductMedia } from "@/lib/product-media";
import { revalidateProductCatalog } from "@/store/product-catalog";
import CatalogMachineImage from "@/components/catalog-machine-image.vue";
import LoopScope from "@/components/loop-scope.vue";
import { useT } from "@/i18n/use-t";
import { useTrialPurchaseCopy } from "@/i18n/trial-purchase";
import { fmt } from "@/i18n/format";
import { useTrialLifecycleCopy } from "@/i18n/trial-lifecycle";
import { formatTrialDateTime } from "@/lib/trial-date";
import { useOrders, type OrderStatus, type Order, timelineFor } from "@/store/orders";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { trialReservesSlotNow, useFreeTrial } from "@/store/free-trial";
import { confirm as uiConfirm, toast, useUI } from "@/store/ui";
import { useSetPageHeader } from "@/composables/use-page-header";
import { navReset, navTo, takeNavigationParameters } from "@/lib/route";
import { apiClient,orderApi,purchaseEligibilityApi, purchasePaymentApi, remoteApiEnabled, apiRuntimeConfig } from "@/api/runtime";
import { orderTopupNetwork, type OrderTopupNetwork } from "@/api/purchase-payment-api";
import { confirmOrderTopupPayment, hasUsdt, orderTopupHref, orderTopupPayable, orderTopupPaymentChanged } from "@/lib/order-usdt-topup";
import { openOrderAdvisorChat } from "@/lib/advisor-chat-route";
import { useConversations } from "@/store/conversations";
import { ApiError, asApiError, isApiRefusal } from "@/api/errors";
import { executeSelectedPurchase } from "@/lib/selected-purchase-payment";
import { paidOrderReceipt, type PaidOrderReceipt } from "@/api/order-api";
import { paymentCommandRetryNotBefore, readPaymentCommand } from '@/api/payment-command-api';
import { beginOrderAction,readOrderAction,markOrderActionPaid,clearOrderAction,type PendingOrderAction } from '@/lib/order-command-fence';
import { releaseCheckoutOrder } from '@/lib/checkout-order-recovery';
import { purchaseRecoveryCopy } from '@/lib/purchase-recovery-copy';
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { captureRuntimeRevision, isCurrentRuntimeRevision, subscribeRuntimeRevision } from "@/api/order-api";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { usePaymentPassword } from "@/store/payment-password";
import EmptyState from "@/components/empty-state.vue";

const t = useT();
const locale = useLocaleStore();
const orders = useOrders();
const conversations = useConversations();
const app = useApp();
const auth = useAuth();

const id = ref("");
const autoPayRequested = ref(false);
let confirmedAutoPayRead: (() => boolean) | null = null;
const topupNetwork = ref<OrderTopupNetwork | null>(null);
const topupConfirmOwner = `order-topup:${Date.now()}:${Math.random()}`;
let orderCreateReadback = false;
let pendingPaymentIntentAccount = '';
// FEAT-TRIAL05: `?result=trial` (set by checkout) opens the purchase result once; the order view is one tap away.
const trialResultRequested = ref(false);
const showInventoryResult = ref(false);
const paymentResult = ref<InstanceType<typeof CheckoutResult> | null>(null);
const paymentResultVisible = ref(false);
const orderOrigin = ref("");
const ordersBackHref = ref("/store/orders");
let detailMounted = true;
const detailVisible = ref(false);
let releaseActiveRefresh = () => {};
let detailEpoch = 0;
let pendingPaymentSequence = 0;

interface DetailRequestScope {
  pageEpoch: number;
  orderNo: string;
  accountScope: ReturnType<typeof captureAccountScope>;
  runtimeScope: ReturnType<typeof captureRuntimeRevision>;
  language: string;
}

function captureDetailScope(): DetailRequestScope {
  return { pageEpoch: detailEpoch, orderNo: id.value, accountScope: captureAccountScope(),
    runtimeScope: captureRuntimeRevision(), language: locale.code };
}

function isCurrentDetailVisit(scope: DetailRequestScope): boolean {
  return detailMounted
    && detailVisible.value
    && detailEpoch === scope.pageEpoch
    && id.value === scope.orderNo && locale.code === scope.language
    && isCurrentAccountScope(scope.accountScope);
}

function isCurrentDetailScope(scope: DetailRequestScope): boolean {
  return isCurrentDetailVisit(scope) && isCurrentRuntimeRevision(scope.runtimeScope);
}

onLoad((options) => {
  const o = (options || {}) as Record<string, string>;
  const query = takeNavigationParameters("/pages/store/order-detail", ["id"]);
  const queryIds = query.getAll("id");
  id.value = o.id || (queryIds.length === 1 ? queryIds[0] : "");
  const queryMatchesOrder = Boolean(id.value) && queryIds.length === 1 && queryIds[0] === id.value;
  const from = o.from ?? (queryMatchesOrder && query.getAll("from").length === 1 ? query.get("from") : "");
  const result = o.result ?? (queryMatchesOrder && query.getAll("result").length === 1 ? query.get("result") : "");
  trialResultRequested.value = result === "trial";
  showInventoryResult.value = result === "delivery";
  autoPayRequested.value = (o.pay ?? (queryMatchesOrder && query.getAll('pay').length === 1 ? query.get('pay') : '')) === '1';
  topupNetwork.value = autoPayRequested.value ? orderTopupNetwork(o.topupNetwork ?? (queryMatchesOrder ? query.get('topupNetwork') : null)) : null;
  orderCreateReadback = (o.readback ?? (queryMatchesOrder ? query.get('readback') : null)) === '1';
  orderOrigin.value = from === "me" || from === "store" ? from : "";
  ordersBackHref.value = orderOrigin.value ? `/store/orders?from=${orderOrigin.value}` : "/store/orders";
  preserveOrderOriginInH5();
  remoteOrderAttempted.value = false;
  remoteOrderError.value = Boolean(remoteOrderDenied.value);
});

function preserveOrderOriginInH5() {
  // A delayed lifecycle may meet another detail's hash; only update this order.
  if (typeof window !== "undefined") {
    try {
      const hash = window.location.hash;
      if (!/^#\/pages\/store\/order-detail(?:\?|$)/.test(hash)) return;
      const question = hash.indexOf("?");
      const query = new URLSearchParams(question < 0 ? "" : hash.slice(question + 1));
      if (!id.value || query.getAll("id").length !== 1 || query.get("id") !== id.value) return;
      if (!orderOrigin.value || (query.getAll("from").length === 1 && query.get("from") === orderOrigin.value)) return;
      query.set("from", orderOrigin.value);
      const path = question < 0 ? hash : hash.slice(0, question);
      window.history.replaceState(window.history.state, "", `${window.location.href.slice(0, -hash.length)}${path}?${query}`);
    } catch { /* Native runtimes have no browser history. */ }
  }
}

const remoteOrderError = ref(false);
const remoteOrderReadCause = shallowRef<unknown>();
const remoteOrderDenied = shallowRef<unknown>();
const originalPaymentReadDenial = computed(() => orderPaymentReadDenial(id.value));
const remoteOrderAsOf = ref<number | null>(null);
const remoteOrderMissing = ref(false);
const remoteOrderTransient = computed(() => !orders.remoteListDenied && isTransientReadFailure(remoteOrderReadCause.value));
const remoteOrderRefreshing = ref(false);
const remoteOrderAttempted = ref(false);
const trialOrderReadStarted = ref(false);
const trialConversionRefused = ref(false);
let remoteOrderRefreshSequence = 0;
let activeRemoteOrderScope: DetailRequestScope | null = null;
let remoteOrderRead: Promise<boolean> | null = null;
let paymentLookup: { scope: DetailRequestScope; result: ReturnType<typeof discoverOrderPayment>; settled: boolean } | null = null;
const noOriginalPayment = shallowRef<DetailRequestScope>();
const failedPaymentDiscovery = shallowRef<DetailRequestScope>();

// An explicit continue (fresh) joins a lookup still in flight for this scope, but asks again once an earlier one has
// settled: another device may have started a payment since its none or unavailable.
function lookupOrderPayment(scope: DetailRequestScope, order: Order, { fresh = false, recoverUnavailable = false } = {}) {
  if (paymentLookup && isCurrentDetailScope(paymentLookup.scope) && !(fresh && paymentLookup.settled)) return paymentLookup;
  const current = () => isCurrentDetailScope(scope) && liveOrder.value?.status === 'placed';
  const result = discoverOrderPayment(scope.accountScope.accountKey, scope.orderNo, order.productName, current);
  const lookup = { scope, result, settled: false };
  void result.then(outcome => {
    lookup.settled = true;
    if (paymentLookup !== lookup || !current()) return;
    noOriginalPayment.value = outcome === 'none' ? scope : undefined;
    if (outcome === 'none' || originalPaymentReadDenial.value
        || pendingOrderPayment(scope.accountScope.accountKey, scope.orderNo, true)) failedPaymentDiscovery.value = undefined;
    else if (recoverUnavailable) failedPaymentDiscovery.value = scope;
  }, () => { lookup.settled = true; });
  paymentLookup = lookup;
  return lookup;
}
const walletRefreshing = ref(false);
let walletRefreshSequence = 0;
async function refreshOrderWallet(): Promise<boolean> {
  if (!remoteApiEnabled) return true;
  const scope = captureDetailScope();
  const sequence = ++walletRefreshSequence;
  walletRefreshing.value = true;
  try {
    return await app.refreshRemoteFleet(scope.accountScope);
  } catch {
    return false;
  } finally {
    if (sequence === walletRefreshSequence) walletRefreshing.value = false;
  }
}
const canReadDetail = () => remoteApiEnabled && detailVisible.value && !!id.value.trim()
  && foregroundReadAllowed() && protectedReadReady(orders.currentAccountKey()) && !!remoteOrderBoundAccount.value;
const detailRetryNotBefore = () => orders.remoteListDenied ? orders.listRetryNotBefore() : orders.lookupRetryNotBefore(id.value);
function markDetailCooldown() {
  remoteOrderAttempted.value = true;
  if (!orders.remoteListDenied) remoteOrderReadCause.value = new ApiError({ kind: "http", status: 429, message: "ORDER_LIST_COOLDOWN" });
  remoteOrderError.value = true;
}
function startRequestedPayment() {
  const confirmedRead = confirmedAutoPayRead;
  if (!autoPayRequested.value || pendingPaymentChecking.value || !confirmedRead?.() || !detailPaymentReadAuthorized.value) return;
  confirmedAutoPayRead = null;
  void requestPendingPayment(confirmedRead);
}
async function refreshOrder(discoverPayment = true, recoverDenied = false, fresh = false): Promise<boolean> {
  if (!canReadDetail() || orders.remoteListDenied && !recoverDenied) return false;
  void revalidateProductCatalog();
  if (!fresh && remoteOrderRefreshing.value && activeRemoteOrderScope
    && isCurrentDetailScope(activeRemoteOrderScope)) return remoteOrderRead ?? false;
  if (Date.now() < detailRetryNotBefore()) {
    markDetailCooldown();
    return false;
  }
  const scope = captureDetailScope();
  const sequence = ++remoteOrderRefreshSequence;
  activeRemoteOrderScope = scope;
  remoteOrderRefreshing.value = true;
  const current = () => sequence === remoteOrderRefreshSequence && isCurrentDetailScope(scope);
  let confirmedRead = false;
  remoteOrderRead = Promise.resolve().then(async () => {
    if (!current()) return false;
    try {
      const lookup = await orders.lookupRemoteOrder(scope.orderNo, { recoverDenied, fresh });
      if (!current()) return false;
      if (!lookup?.isCurrent()) {
        if (Date.now() < detailRetryNotBefore()) markDetailCooldown();
        return false;
      }
      remoteOrderAttempted.value = true;
      const result = lookup.order && isVisibleUsdtNetwork(lookup.order.paymentMethod) ? lookup.order : null;
      orderPresentation.value = result;
      remoteOrderAsOf.value = Date.now();
      confirmedRead = result !== null;
      remoteOrderMissing.value = !result;
      remoteOrderReadCause.value = undefined;
      remoteOrderError.value = false;
      const wasDenied = Boolean(remoteOrderDenied.value);
      remoteOrderDenied.value = undefined;
      if (!trialOrderReadStarted.value && result?.status === 'placed' && plainTrialOrderProduct(result)) {
        trialOrderReadStarted.value = true;
        void freeTrial.refreshRemote();
      }
      if (!wasDenied && discoverPayment && result?.status === 'placed' && shouldDiscoverOrderPayment(result)
        && !refusedPayment.value && !pendingOrderPayment(scope.accountScope.accountKey, scope.orderNo, true)) {
        lookupOrderPayment(scope, result, { recoverUnavailable: true });
      }
      return true;
    } catch (cause) {
      if (!current()) return false;
      remoteOrderAttempted.value = true;
      if (!orders.remoteListDenied) remoteOrderReadCause.value = cause;
      remoteOrderError.value = true;
      return true;
    }
  }).finally(() => {
    if (sequence !== remoteOrderRefreshSequence) return;
    remoteOrderRefreshing.value = false;
    activeRemoteOrderScope = null;
    remoteOrderRead = null;
    // Initial, runtime revision and recovery reads can each confirm a cold payment request.
    if (discoverPayment && autoPayRequested.value && confirmedRead && current() && !remoteOrderError.value && !remoteOrderDenied.value) {
      confirmedAutoPayRead = current;
      startRequestedPayment();
    }
  });
  return remoteOrderRead;
}
async function readVisibleDetail(recoverDenied = false) {
  const wasDenied = Boolean(remoteOrderDenied.value);
  const scope = captureDetailScope();
  const read = await refreshOrder(true, recoverDenied);
  if (read && isCurrentDetailScope(scope) && !remoteOrderError.value) {
    if (recoverDenied && originalPaymentReadDenial.value && liveOrder.value?.status === 'placed') {
      const current = () => isCurrentDetailScope(scope) && liveOrder.value?.status === 'placed';
      await recoverOrderPaymentRead(scope.accountScope.accountKey, scope.orderNo, liveOrder.value.productName, current);
    }
    if (wasDenied && liveOrder.value?.status === 'placed' && shouldDiscoverOrderPayment(liveOrder.value) && !orderAction.value
      && !pendingOrderPayment(scope.accountScope.accountKey, scope.orderNo, true)) {
      lookupOrderPayment(scope, liveOrder.value, { recoverUnavailable: true });
    }
    await recoverOrderAction(false, true, recoverDenied);
    if (isCurrentDetailScope(scope)) startRequestedPayment();
  }
  return read;
}
async function pullDetail() {
  if (!canReadDetail()) return;
  const scope = captureDetailScope();
  const read = remoteOrderTransient.value ? await orderRecovery.retry() : await readVisibleDetail(true);
  if (isCurrentDetailScope(scope) && (!read || remoteOrderError.value || orderCommandUnavailable.value || originalPaymentReadDenial.value))
    throw new Error("ORDER_DETAIL_PULL_UNAVAILABLE");
}
function reloadDetail() {
  if (remoteOrderRefreshing.value || Date.now() < detailRetryNotBefore()) return;
  if (remoteOrderTransient.value) void orderRecovery.retry();
  else void readVisibleDetail(true);
}
onShow(() => {
  if (detailVisible.value) return;
  const returning = detailMounted;
  detailMounted = true;
  detailVisible.value = true;
  detailEpoch += 1;
  trialOrderReadStarted.value = false;
  if (takeOrderMethodReturn()) {
    autoPayRequested.value = true;
    topupNetwork.value = null;
  }
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(pullDetail);
  restoreOrderAction();
  preserveOrderOriginInH5();
  if (!remoteOrderTransient.value && !remoteOrderDenied.value) {
    void readVisibleDetail(!!orderCommandDenial.value || returning && !!originalPaymentReadDenial.value);
  }
  void refreshOrderWallet();
});
onHide(() => {
  releaseActiveRefresh();
  useUI().clearConfirmsBy(topupConfirmOwner);
  detailVisible.value = false;
  detailEpoch += 1;
  paymentSheetOpen.value = false;
  paymentNotice.value = '';
  pendingPaymentChecking.value = false;
  autoPayRequested.value = false;
  confirmedAutoPayRead = null;
  pendingPaymentIntentAccount = '';
});

const liveOrder = computed(() => remoteOrderDenied.value || orders.remoteListDenied ? undefined
  : orders.visibleOrders.find(o => o.id === id.value));
const orderPresentation = ref<Order | null>(null);
const orderEnvironmentInvalidated = ref(false);
watch(() => apiRuntimeConfig?.environment, () => { orderEnvironmentInvalidated.value = true; orderPresentation.value = null; }, { flush: 'sync' });
watch(() => [app.accountKey, app.accountBindingEpoch, auth.accountId, id.value, locale.code], () => {
  orderPresentation.value = null;
  remoteOrderAttempted.value = false;
  remoteOrderAsOf.value = null;
  remoteOrderMissing.value = false;
  remoteOrderReadCause.value = undefined;
  remoteOrderDenied.value = orders.remoteListDenial;
  remoteOrderError.value = Boolean(remoteOrderDenied.value);
}, { flush: 'sync' });
watch(() => [app.accountKey, app.accountBindingEpoch, auth.accountId, id.value, apiRuntimeConfig?.environment], () => {
  trialOrderReadStarted.value = false;
  trialConversionRefused.value = false;
  useUI().clearConfirmsBy(topupConfirmOwner);
  paymentResultOrder.value = null; paymentResultVisible.value = false;
  confirmedPaymentReceipt.value = null;
  paymentSheetOpen.value = false; paymentNotice.value = '';
  pendingPaymentChecking.value = false;
}, { flush: 'sync' });
watch(liveOrder, value => {
  if (value && !orderEnvironmentInvalidated.value) orderPresentation.value = value;
}, { immediate: true, flush: 'sync' });
// A cancelled, expired or refunded order leaves checkout nothing to bring the buyer back to.
watch(liveOrder, value => {
  if (value) releaseCheckoutOrder(orders.currentAccountKey(), value.id, value.status);
}, { immediate: true });
// Runtime invalidation still clears the shared store and every command uses liveOrder.
const order = computed(() => orderEnvironmentInvalidated.value ? undefined : liveOrder.value ?? orderPresentation.value ?? undefined);
const summaryPaid = computed(() => !!order.value && commerceOrderHasPayment(order.value));
const subCentTrialWalletPaid = computed(() => {
  const current = order.value;
  if (!current?.trialReward || !summaryPaid.value) return;
  // Paid trial wallet orders without a payment record are projected as PENDING.
  if (!['PENDING', 'WALLET', 'UVEL_WALLET', 'USDT_WALLET', 'UVEL_USDT_WALLET'].includes(current.paymentMethod.toUpperCase())) return;
  const amount = Number(current.total);
  if (amount > 0 && amount < 0.01) return { value: amount, currency: 'USDT' as const };
});
const orderSummaryAmount = computed(() => {
  const current = order.value;
  return current ? subCentTrialWalletPaid.value ?? commerceOrderAmount(current) : undefined;
});
const paymentCopy = computed(() => purchasePaymentCopy(locale.code));
const orderQuantity = computed(() => order.value?.lineItems?.reduce((total, item) => total + item.quantity, 0) ?? order.value?.quantity ?? 0);
const refundChannelLabel = computed(() => order.value?.refundChannel === "WALLET"
  ? t.value.promotion.wallet : t.value.orders.refundDetailsUnavailable);
const hasOrderId = computed(() => Boolean(id.value.trim()));
const remoteOrderBinding = computed(() => {
  const accountKey = auth.isAuthenticated ? auth.accountId : "";
  const boundAccountKey = orders.currentAccountKey();
  return {
    accountKey: remoteApiEnabled && accountKey !== "default" && boundAccountKey === accountKey
      ? accountKey
      : "",
    revision: orders.currentAccountBindingRevision(),
  };
});
const remoteOrderBoundAccount = computed(() => remoteOrderBinding.value.accountKey);
const showRemoteOrderLoading = computed(() => remoteApiEnabled
  && hasOrderId.value
  && !resultOrder.value
  && !remoteOrderError.value
  && (!remoteOrderBoundAccount.value || !remoteOrderAttempted.value || remoteOrderRefreshing.value));
const showOrderNotFound = computed(() => !resultOrder.value && (!remoteApiEnabled
  || !hasOrderId.value
  || (remoteOrderBoundAccount.value && remoteOrderAttempted.value
    && remoteOrderMissing.value && !remoteOrderRefreshing.value && !remoteOrderError.value)));
watch(remoteOrderBinding, (binding, previousBinding) => {
  if (!detailVisible.value || !binding.accountKey || binding.revision === previousBinding.revision || !id.value.trim()) return;
  if (orders.remoteListDenied) return;
  void readVisibleDetail();
});
const unsubscribeRuntimeRevision = subscribeRuntimeRevision((_scope, reason) => {
  if (reason === 'authority') {
    orderPresentation.value = null;
    remoteOrderAsOf.value = null;
    confirmedPaymentReceipt.value = null;
    paymentResultOrder.value = null;
    paymentResultVisible.value = false;
  }
  void nextTick(() => {
    if (canReadDetail() && !remoteOrderDenied.value && !remoteOrderTransient.value) void refreshOrder();
  });
});
watch(foregroundReadAllowed, allowed => {
  if (!allowed || !canReadDetail()) return;
  if (!remoteOrderTransient.value && (remoteOrderDenied.value || orderCommandDenial.value || originalPaymentReadDenial.value || !remoteOrderAttempted.value)) {
    void readVisibleDetail(true);
  }
});
const fullyVoucherSettled = computed(() => order.value != null
  && order.value.total === 0
  && order.value.paymentMethod?.toUpperCase() === "VOUCHER"
  && order.value.status !== "placed");

// While on this page, tick orders every 3s so the provisioning bar moves
// visibly. The global ORDER_TICK loop (App.vue, 6s) also advances orders; this
// faster local tick just gives the detail view a tighter feel.
let tickTimer: ReturnType<typeof setInterval> | undefined;
const detailNow = ref(Date.now());
const detailReloadCooling = computed(() => {
  void detailNow.value;
  return Date.now() < detailRetryNotBefore();
});
const reservedSlots = computed(() => (trialReservesSlotNow() ? 1 : 0));
useVisibleInterval(() => { detailNow.value = Date.now(); }, 3000);
function startTick() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(() => {
    if (id.value) orders.advanceOrder(id.value, reservedSlots.value);
    if (remoteApiEnabled && detailVisible.value && liveOrder.value?.status === 'placed'
        && liveOrder.value.expiresAt != null && liveOrder.value.expiresAt <= Date.now()
        && !remoteOrderError.value && !remoteOrderDenied.value && !payingFromWallet.value && !cancellingOrder.value) {
      paymentSheetOpen.value = false;
      void refreshOrder();
    }
  }, 3000);
}
startTick();

const stages = computed(() => order.value?.status === "inventory" ? ["placed", "paid", "inventory"] as OrderStatus[]
  : order.value ? timelineFor(order.value.productId) : []);
// Cancellable ONLY before payment settles ("placed"). Checkout settles to
// "paid", so in practice no order rests at "placed" — kept faithful to source.
const walletPaymentConfirmed = ref(false);
const paymentSheetOpen = ref(false);
const paymentSheetAmount = ref<number|string>(0);
const paymentSheetError = ref('');
const pendingPaymentChecking = ref(false);
const paymentNotice = ref<''|'query'|'blocked'>('');
// Cancelling while an external payment is underway is refused; say so instead of sending the cancel.
const cancelBlocked = ref(false);
const paymentNoticeReason = ref('');
const noticeCancelFailed = ref(false);
const paymentResultOrder = ref<Order|null>(null);
const confirmedPaymentReceipt = ref<PaidOrderReceipt|null>(null);
const paymentResultReceipt = computed(() => {
  const receipt = confirmedPaymentReceipt.value;
  return receipt?.orderNo === id.value ? receipt : null;
});
const resultOrder = computed(() => remoteOrderDenied.value || orders.remoteListDenied ? undefined : order.value ?? paymentResultOrder.value);
const originalPaymentDenialText = computed(() => {
  const denial = originalPaymentReadDenial.value;
  return denial ? geoPolicyUserMessage(denial.cause, t.value.geoPolicy) || t.value.rewards.readDenied : "";
});
const detailDenialMessage = computed(() => {
  const cause = remoteOrderDenied.value;
  return cause ? geoPolicyUserMessage(cause, t.value.geoPolicyShort) || t.value.rewards.readDeniedShort : "";
});
// Wallet and voucher receipts give the exact debit, including a valid zero for vouchers.
const deniedReceipt = computed(() => {
  const receipt = paymentResultReceipt.value;
  if (!remoteOrderDenied.value || !receipt) return null;
  return {
    paymentMethod: receipt.paymentMethod,
    amount: receipt.paymentMethod === 'WALLET' || receipt.paymentMethod === 'VOUCHER' ? receipt.amountUsdt : receipt.paidTotalUsdt,
    currency: receipt.paymentMethod === 'HDPAY_BANK' ? 'USD' as const : 'USDT' as const,
  };
});
// The description sits right above 联系客服 (order-denied-paid__actions), so it is the short sentence (no 请联系客服).
const deniedDataMessage = computed(() => geoPolicyUserMessage(remoteOrderDenied.value, t.value.geoPolicyShort) || t.value.orders.storeDenied);
const showTrialResult = computed({
  get: () => trialResultRequested.value && !!order.value && commerceOrderIsPaid(order.value),
  set: (requested: boolean) => { trialResultRequested.value = requested; },
});
const paymentResultAmount = computed<{ value: Order['total']; currency: 'USD' | 'USDT' } | undefined>(() => {
  const current = order.value;
  if (current && commerceOrderIsPaid(current)) return subCentTrialWalletPaid.value ?? commercePaidOrderAmount(current);
  const receipt = paymentResultReceipt.value;
  if (receipt) return {
    value: receipt.paidTotalUsdt ?? receipt.amountUsdt,
    currency: receipt.paymentMethod === 'HDPAY_BANK' ? 'USD' : 'USDT',
  };
});
// The order top-up path pays the exact amount due from the wallet, while paidTotalUsdt is two places by contract (B18):
// its result shows the amount the user confirmed and authorized, every digit (contract-b84 paidAmountUsdt). Display only.
const topupPaid = ref<{ orderNo: string; amount: string } | null>(null);
const resultExactAmount = computed(() => topupPaid.value && topupPaid.value.orderNo === resultOrder.value?.id ? topupPaid.value.amount : undefined);
// Same branch as the template's result view: the header drops back and retitles only while that view is on screen.
const resultShown = computed(() => !showRemoteOrderLoading.value && !showOrderNotFound.value && !!resultOrder.value
  && (showTrialResult.value || paymentResultVisible.value || (showInventoryResult.value && resultOrder.value.status === "inventory")));

// Sticky chassis nav header — back + "Order details" title. The order number
// stays in the summary card; a long id is not a page title. Getter form: falls
// back to "not found" before the order loads / for a bad id.
useSetPageHeader(() => ({
  title: resultShown.value ? checkoutFlowCopy(locale.code).resultTitle : order.value
    ? t.value.orders.detailTitle
    : (showRemoteOrderLoading.value || remoteOrderError.value ? t.value.orders.title : t.value.orders.notFound),
  backHref: ordersBackHref.value,
  // A failed first read keeps the order page's title and back.
  noBack: resultShown.value,
}));

const pendingCopy = computed(() => checkoutFlowCopy(locale.code));
const paymentResultState = computed<'activated'|'inventory'|'processing'|'error'|'failed'>(() => {
  const status = resultOrder.value?.status;
  if (status === 'provisioning_failed') return 'failed';
  if (status === 'activated' || status === 'inventory') return status;
  if (paymentResultReceipt.value) return paymentResultReceipt.value.canonicalStatus;
  return walletPaymentConfirmed.value || status === 'paid' || status === 'provisioning' ? 'processing' : 'error';
});
const payingFromWallet = ref(false);
const cancellingOrder = ref(false);
const orderAction = ref<PendingOrderAction|null>(null);
const orderCommandUnavailable = ref(false);
const orderCommandDenial = shallowRef<unknown>();
const orderCommandDenialMessage = computed(() => geoPolicyUserMessage(orderCommandDenial.value, t.value.geoPolicy) || t.value.rewards.readDenied);
const walletCommandBlocksPayment = computed(() => !externalPayment.value && (!!orderCommandDenial.value
  || orderCommandUnavailable.value || orderAction.value?.kind === 'pay' && !resumePaymentAllowed.value));
const walletCommandWaitReason = computed(() => !walletCommandBlocksPayment.value ? ''
  : orderCommandDenial.value ? orderCommandDenialMessage.value : recoveryCopy.value.paymentPending);
const orderCommandRetryAt = () => orderAction.value?.kind === 'pay'
  ? paymentCommandRetryNotBefore(apiClient, 'order-pay', orderAction.value.key) : 0;
const orderCommandQuerying = ref(false);
const orderCommandReading = ref(false);
const resumePaymentAllowed = ref(false);
const refusedPayment = computed(() => orderAction.value?.kind === 'pay'
  ? refusedPurchasePayment(app.accountKey, orderAction.value.key) : null);
const recoveryCopy = computed(()=>purchaseRecoveryCopy(locale.code));
let cancelAttemptSequence = 0;
watch(() => orders.remoteListDenial, denial => {
  if (!denial) {
    if (canReadDetail() && remoteOrderDenied.value && !remoteOrderRefreshing.value) void readVisibleDetail();
    return;
  }
  remoteOrderDenied.value = denial;
  remoteOrderReadCause.value = undefined;
  remoteOrderAsOf.value = null;
  remoteOrderMissing.value = false;
  orderPresentation.value = null;
  paymentLookup = null;
  noOriginalPayment.value = undefined;
  failedPaymentDiscovery.value = undefined;
  paymentResultOrder.value = null;
  paymentResultVisible.value = false;
  paymentSheetOpen.value = false;
  cancelBlocked.value = false;
  paymentNotice.value = '';
  noticeCancelFailed.value = false;
  resumePaymentAllowed.value = false;
  autoPayRequested.value = false;
  confirmedAutoPayRead = null;
  pendingPaymentIntentAccount = '';
  pendingPaymentChecking.value = false;
  useUI().clearConfirmsBy(topupConfirmOwner);
  const password = usePaymentPassword();
  if (password.ui.context?.owner === topupConfirmOwner) password.cancel();
  remoteOrderError.value = true;
}, { flush: 'sync', immediate: true });
const orderReadBlocksActions = computed(() => remoteApiEnabled && !detailPaymentReadAuthorized.value);
// The reason line only after a read failed; an in-flight first read only dims the buttons (03 §3.1 临时互斥).
const orderReadFailed = computed(() => orderReadBlocksActions.value && !remoteOrderDenied.value
  && (remoteOrderError.value || !!orders.remoteListError || orders.failedOrderReadbacks.has(id.value)));
const detailPaymentReadAuthorized = computed(() => !remoteApiEnabled || (
  remoteOrderAsOf.value !== null && !remoteOrderDenied.value && !remoteOrderError.value
  && !originalPaymentReadDenial.value && !orders.remoteListError && !orders.failedOrderReadbacks.has(id.value)));
function currentOrderPayable(allowTrialOrderCancel = false): boolean {
  return !orderEnvironmentInvalidated.value && detailPaymentReadAuthorized.value && liveOrder.value?.status === "placed"
    && (!liveOrder.value.promotionQuoteId || (allowTrialOrderCancel && !!ownTrialOrderProduct.value))
    && !remoteOrderRefreshing.value && !remoteOrderError.value
    && !walletPaymentConfirmed.value
    && !payingFromWallet.value;
}
function canCancelCurrentOrder():boolean {
  return currentOrderPayable(true) && !trialOrderPaymentUnresolved.value && !orderAction.value && !orderCommandUnavailable.value;
}
function restoreOrderAction():void {
  resumePaymentAllowed.value=false;
  try {
    const next = remoteApiEnabled ? readOrderAction(orders.currentAccountKey(), id.value) : null;
    if (next?.key !== orderAction.value?.key || next?.phase === 'paid') orderCommandDenial.value = undefined;
    orderAction.value = next;
    walletPaymentConfirmed.value=orderAction.value?.phase==='paid';
    if (next?.receipt) confirmedPaymentReceipt.value = next.receipt;
    orderCommandUnavailable.value=!!orderCommandDenial.value;
  } catch { orderCommandUnavailable.value=true; }
}
watch(() => [auth.accountId, app.accountBindingEpoch, id.value, apiRuntimeConfig?.environment], () => {
  orderCommandDenial.value = undefined;
  restoreOrderAction();
}, { flush: 'sync' });
const stopPurchaseRelease = onPurchaseRecordReleased((accountKey, key) => {
  // The release event precedes lock cleanup in the same turn; read it after that work finishes.
  void nextTick(() => {
    if (detailMounted && accountKey === orders.currentAccountKey() && orderAction.value?.key === key) restoreOrderAction();
  });
});
async function recoverOrderAction(retryCancel=false, justRead=false, recoverDenied=false, confirmedOrder?: Order):Promise<void> {
  if (!canReadDetail() || remoteOrderDenied.value || remoteOrderTransient.value || remoteOrderAsOf.value === null
      || orderCommandQuerying.value || orderCommandReading.value || payingFromWallet.value || cancellingOrder.value) return;
  if (orderCommandDenial.value && !recoverDenied || Date.now() < orderCommandRetryAt()) return;
  const scope=captureDetailScope(),accountKey=orders.currentAccountKey();
  const sourceCurrent = orderApi.captureListRead();
  const current = () => isCurrentDetailScope(scope) && sourceCurrent() && !remoteOrderDenied.value;
  const receiptScope=app.captureRemoteAccountRequest();
  if (retryCancel) orderCommandQuerying.value=true;
  else orderCommandReading.value=true;
  try {
    restoreOrderAction();
    const action = orderAction.value;
    if (!action || refusedPayment.value) { resumePaymentAllowed.value=false;return; }
    const sameAction = () => isCurrentDetailScope(scope) && readOrderAction(accountKey, action.orderNo)?.key === action.key;
    if (action.kind==='cancel') {
      const outcome = retryCancel ? await orders.cancelOrderRemoteResult(action.orderNo) : null;
      if (!current()) return;
      if (outcome === 'payment-in-progress') {
        restoreOrderAction();
        showCancelPaymentRefusal();
        return;
      }
      if (!justRead || retryCancel) await refreshOrder();
      if (!current()) return;
      if (!remoteOrderError.value&&liveOrder.value&&liveOrder.value.status!=='placed') clearOrderAction(accountKey,action.orderNo,action.key);
      orderAction.value=readOrderAction(accountKey,action.orderNo);return;
    }
    if (action.phase!=='paid') {
      let result;
      try {
        if (Date.now() < orderCommandRetryAt()) return;
        result = await readPaymentCommand(apiClient, 'order-pay', action.key);
      } catch (cause) {
        if (sameAction() && isReadAuthorizationDenial(cause)) {
          orderCommandDenial.value = cause;
          paymentSheetOpen.value = false;
          useUI().clearConfirmsBy(topupConfirmOwner);
          const password = usePaymentPassword();
          if (password.ui.context?.owner === topupConfirmOwner) password.cancel();
        }
        throw cause;
      }
      if (!sameAction() || !current()) return;
      orderCommandDenial.value = undefined;
      orderCommandUnavailable.value = false;
      if (result.status==='SUCCEEDED') {
        resumePaymentAllowed.value=false;
        const receipt=paidOrderReceipt(result.receipt);
        if (receipt.orderNo!==action.orderNo||receipt.amountUsdt!==action.amount) throw new Error('PAYMENT_COMMAND_RECEIPT_MISMATCH');
        markOrderActionPaid(accountKey,action.orderNo,receipt);walletPaymentConfirmed.value=true;
        orderAction.value=readOrderAction(accountKey,action.orderNo);
        confirmedPaymentReceipt.value = receipt;
        if (receipt.paymentMethod==='WALLET') {
          if (receipt.walletBalanceAfterUsdt===null || !app.adoptCommerceWallet(receipt.walletBalanceAfterUsdt,receiptScope))
            throw new Error('PAYMENT_COMMAND_WALLET_UNAVAILABLE');
        }
      } else if (result.status==='REJECTED') {
        resumePaymentAllowed.value=false;
        if (orderTrialConversionRequired(new ApiError({ kind: 'http', status: result.code, code: result.code, message: result.message ?? '' }))) {
          clearOrderAction(accountKey, action.orderNo, action.key, true);
          restoreOrderAction();
          showTrialConversionRequired();
          return;
        }
        if (!justRead || retryCancel) await refreshOrder();
        if (current()&&!remoteOrderError.value&&!remoteOrderRefreshing.value&&liveOrder.value) {
          clearOrderAction(accountKey,action.orderNo,action.key,true);
          toast.warn(recoveryCopy.value.rejected);
        }
        if (current()) orderAction.value=readOrderAction(accountKey,action.orderNo);
        return;
      } else if (result.status==='NOT_SEEN'&&result.canResumeSameKey) {
        if (!confirmedOrder && (!justRead || retryCancel)) await refreshOrder();
        const original = confirmedOrder ?? liveOrder.value;
        if (current()) resumePaymentAllowed.value=!remoteOrderError.value&&!remoteOrderRefreshing.value
          &&original?.id===action.orderNo&&original.status==='placed'&&original.total===action.amount;
        return;
      } else { resumePaymentAllowed.value=false;return; }
    }
    walletPaymentConfirmed.value=true;
    if (!justRead || retryCancel) await refreshOrder();
    if (current()&&!remoteOrderError.value&&liveOrder.value&&['activated','inventory'].includes(liveOrder.value.status)) {
      clearOrderAction(accountKey,action.orderNo,action.key);orderAction.value=null;
      void app.refreshRemoteFleet(receiptScope);
    }
  } catch {
    if (current()) {
      orderCommandUnavailable.value=true;
      if (retryCancel) toast.warn(recoveryCopy.value.paymentPending);
    }
  } finally {
    orderCommandQuerying.value=false;
    orderCommandReading.value=false;
  }
}
const purchaseReadBusy = () => remoteOrderRefreshing.value || orderCommandReading.value || orderCommandQuerying.value
  || payingFromWallet.value || cancellingOrder.value || pendingPaymentChecking.value || autoPayRequested.value
  || paymentSheetOpen.value || walletRefreshing.value;
const waitingForOrderDelivery = () => !!resultOrder.value && ['paid', 'provisioning'].includes(resultOrder.value.status);
const paymentDiscoveryFailed = () => {
  const scope = failedPaymentDiscovery.value;
  return !!scope && isCurrentDetailScope(scope) && liveOrder.value?.status === 'placed'
    && !originalPaymentReadDenial.value && !refusedPayment.value
    && !pendingOrderPayment(scope.accountScope.accountKey, scope.orderNo, true);
};
useAutoRecovery({
  active: () => detailVisible.value && !!remoteOrderBoundAccount.value,
  failed: paymentDiscoveryFailed,
  async retry() {
    const scope = failedPaymentDiscovery.value;
    const order = liveOrder.value;
    if (!scope || !order || !paymentDiscoveryFailed() || !canReadDetail()) return false;
    await lookupOrderPayment(scope, order, { fresh: true }).result;
    return true;
  },
  retryNotBefore: () => orderPaymentDiscoveryRetryNotBefore(id.value),
  eventRead: true,
});
const orderRecovery = useAutoRecovery({
  active: () => detailVisible.value && !!remoteOrderBoundAccount.value,
  failed: () => remoteOrderTransient.value
    || !remoteOrderDenied.value && !purchaseReadBusy() && !orderAction.value && !orderCommandUnavailable.value && waitingForOrderDelivery(),
  retry: readVisibleDetail,
  retryNotBefore: detailRetryNotBefore,
  pullManagedByPage: true,
  eventRead: true,
  repeatMs: 15_000,
  repeatWhile: () => waitingForOrderDelivery() && !remoteOrderTransient.value,
});
useAutoRecovery({
  active: () => detailVisible.value && !!remoteOrderBoundAccount.value,
  failed: () => !orderCommandDenial.value && !remoteOrderDenied.value && !remoteOrderTransient.value && remoteOrderAsOf.value !== null
    && !purchaseReadBusy() && !resumePaymentAllowed.value
    && !refusedPayment.value && (orderCommandUnavailable.value || !!orderAction.value)
    && (!liveOrder.value || liveOrder.value.status === 'placed' || ['paid','provisioning'].includes(liveOrder.value.status)),
  retry: () => recoverOrderAction(false),
  retryNotBefore: orderCommandRetryAt,
  eventRead: true,
  pullManagedByPage: true,
  repeatMs: 15_000,
});
const pendingOrderActionsVisible = computed(() => order.value?.status === "placed" && !walletPaymentConfirmed.value
  && (!order.value.promotionQuoteId || !paymentExpired.value || externalPayment.value));
// Any state with a next action gets the bottom action bar.
const stickyActionsVisible = computed(() => !!order.value && (pendingOrderActionsVisible.value || needsRecovery.value
  || order.value.status === 'activated' || order.value.status === 'inventory' || canBuyAgain.value));
const cancellable = computed(() => canCancelCurrentOrder()
  && !cancellingOrder.value);
const paymentExpired = computed(() => order.value?.expiresAt != null
  && order.value.expiresAt <= detailNow.value);
const canPayFromWallet = computed(() => remoteApiEnabled
  && currentOrderPayable()&&!cancellingOrder.value&&!orderCommandQuerying.value&&!orderCommandUnavailable.value
  && !trialOrderWaitReason.value
  // An external payment already underway resumes its own intent; it never debits the wallet again.
  && (!orderAction.value || (orderAction.value.kind==='pay'&&(resumePaymentAllowed.value||externalPayment.value)))
  && !walletRefreshing.value && !paymentExpired.value);
const freeTrial = useFreeTrial();
function plainTrialOrderProduct(original: Order) {
  if ((original.promotionQuoteId && original.hasPromotionActivity !== false) || Number(original.promotionDiscountUsdt) > 0 || original.discount > 0
      || (original.orderType && original.orderType.toUpperCase() !== 'SINGLE')
      || original.tradeInDeviceId || original.trialReward || original.quantity !== 1
      || (original.lineItems && (original.lineItems.length !== 1 || original.lineItems[0]?.quantity !== 1))) return null;
  return original.lineItems?.[0]?.sku ?? original.productId;
}
function shouldDiscoverOrderPayment(order: Order): boolean {
  // The create receipt proves the order exists. Payment still needs its own lookup before a trial conversion.
  return !topupNetwork.value && (!orderCreateReadback || !!plainTrialOrderProduct(order));
}
const trialOrderProduct = computed(() => order.value?.status === 'placed' ? plainTrialOrderProduct(order.value) : null);
const trialOrderPaymentUnresolved = computed(() => {
  const sku = trialOrderProduct.value;
  return remoteApiEnabled && !topupNetwork.value && !!sku && !walletPaymentConfirmed.value
    && !pendingExternalPayment.value?.intentNo && !refusedPayment.value && !freeTrial.canConfirmOrdinaryProduct(sku)
    && (!noOriginalPayment.value || !isCurrentDetailScope(noOriginalPayment.value));
});
const trialOrderPaymentDiscoveryFailed = computed(() => trialOrderPaymentUnresolved.value && paymentDiscoveryFailed());
defineExpose({ walletCommandWaitReason, trialOrderPaymentDiscoveryFailed });
watch(() => freeTrial.authorityStatus, status => {
  const productNo = trialOrderProduct.value;
  if (status === 'ready' && trialConversionRefused.value && productNo && freeTrial.canConfirmOrdinaryProduct(productNo)) {
    trialConversionRefused.value = false;
  }
});
function showTrialConversionRequired() {
  trialConversionRefused.value = true;
  trialOrderReadStarted.value = true;
  if (foregroundReadAllowed()) void freeTrial.refreshRemote(true);
}
const trialOrderWaitReason = computed(() => {
  const productNo = trialOrderProduct.value;
  if (!remoteApiEnabled || walletPaymentConfirmed.value || !productNo) return null;
  if (trialOrderPaymentUnresolved.value) return 'loading';
  if (pendingExternalPayment.value?.intentNo || (!trialConversionRefused.value && freeTrial.canConfirmOrdinaryProduct(productNo))) return null;
  if (!trialOrderReadStarted.value || freeTrial.authorityStatus === 'unknown') return 'loading';
  if (freeTrial.authorityStatus === 'loading') return freeTrial.lastReadFailed ? 'failed' : 'loading';
  if (freeTrial.authorityStatus === 'error') return 'failed';
  return freeTrial.isOwnTrialDevice(productNo) ? 'ownTrialDeviceOrder' : 'failed';
});
const ownTrialOrderProduct = computed(() => trialOrderWaitReason.value === 'ownTrialDeviceOrder' ? trialOrderProduct.value : null);
// The original payment's lookup keeps failing: pay stays busy and cancel grey, so the tray says it is retrying (03 §3.1, §3.4).
// A trial start or cancel still being confirmed is said as such, as checkout does, not as a failed read (04 普通结算与本人试用设备).
const trialOrderWaitNote = computed(() => ownTrialOrderProduct.value ? purchaseCopy.value.coOwnTrialOrderDetail
  : trialOrderPaymentDiscoveryFailed.value ? pendingCopy.value.paymentStatusRetrying
  : trialOrderWaitReason.value === 'failed' ? freeTrial.authorityResultUnknown ? trialLifecycle.value.resultConfirming : purchaseCopy.value.coLoadFailed : '');
useAutoRecovery({
  failed: () => trialOrderWaitReason.value === 'failed',
  retry: () => freeTrial.refreshRemote(),
  repeatMs: 30_000,
});
const canResumeWalletPayment = computed(() => orderAction.value?.kind === 'pay' && resumePaymentAllowed.value
  && canPayFromWallet.value && !externalPayment.value && !refusedPayment.value);
const isProvisioning = computed(() => order.value?.status === "provisioning");
// Orders that closed without completing; their close reason is shown when the backend sent one.
const CLOSED_STATUSES: OrderStatus[] = ['cancelled', 'expired', 'payment_failed', 'provisioning_failed', 'chargeback'];
const needsRecovery = computed(() => !!order.value && ['payment_failed','provisioning_failed','chargeback','expired'].includes(order.value.status));
const recoveryHint = computed(() => order.value?.status === 'expired' ? t.value.orders.expiredNext : t.value.orders.recoveryNext);
const canBuyAgain = computed(() => !!order.value && ['activated','inventory','cancelled','expired','refunded'].includes(order.value.status)
  && !payingFromWallet.value && !cancellingOrder.value && !remoteOrderRefreshing.value && !remoteOrderError.value);
const distinctOrderProducts = computed(() => new Set(order.value?.lineItems?.map(line => line.sku)).size);
const bundleDiscountOnly = computed(() => !!order.value && Number(order.value.promotionDiscountUsdt) === 0
  && attributedBundleDiscount(distinctOrderProducts.value, order.value.discount, order.value.promotionDiscountUsdt) !== undefined);
const buyAgainLabel = computed(() => order.value && commerceOrderIsPaid(order.value) && distinctOrderProducts.value > 1
  ? pendingCopy.value.buyBundleAgain : t.value.promotion.buyAgain);
// The actions tray as rendered: two buttons wrap to two rows in a long language, and the content clears that (04 §4.0).
const orderTray = ref<unknown>(null);
const orderTrayHeight = useTrayHeight(orderTray);
function formatAmount(value: Parameters<typeof formatPlainAmount>[0]): string {
  return formatPlainAmount(value).replace(/\B(?=(\d{3})+\.)/g, ',');
}
function goStore() { if(canBuyAgain.value)void navTo('/store'); }
function contactOrderSupport() {
  if(!needsRecovery.value||!order.value)return;
  const scope=captureDetailScope();
  void openOrderAdvisorChat(conversations, order.value.id, () => isCurrentDetailScope(scope));
}
// Hero glow, fallback icon and the current track step share the status tag's tone (design system 03 §3.8).
const STATUS_COLORS: Record<OrderStatus, string> = {
  placed: "var(--v5-warning-ink)",
  paid: "var(--v5-brand)",
  provisioning: "var(--v5-brand)",
  activated: "var(--v5-success-ink)",
  inventory: "var(--v5-success-ink)",
  cancelled: "var(--v5-ink-3)",
  payment_failed: "var(--v5-danger)",
  expired: "var(--v5-ink-3)",
  provisioning_failed: "var(--v5-danger)",
  refunded: "var(--v5-ink-3)",
  chargeback: "var(--v5-danger)",
};
const STATUS_TONES: Record<OrderStatus, "neutral" | "brand" | "success" | "warning" | "danger"> = {
  placed: "warning",
  paid: "brand",
  provisioning: "brand",
  activated: "success",
  inventory: "success",
  cancelled: "neutral",
  payment_failed: "danger",
  expired: "neutral",
  provisioning_failed: "danger",
  refunded: "neutral",
  chargeback: "danger",
};
const statusColor = computed(() => (order.value ? STATUS_COLORS[order.value.status] : "var(--v5-ink-3)"));
const statusTone = computed(() => (order.value ? STATUS_TONES[order.value.status] : "neutral"));
// An external payment for this order is underway: the hero says so and resumes it.
const purchasePaymentState = usePurchasePayment().state;
const pendingExternalPayment = computed(() => {
  purchasePaymentState.revision;
  return order.value?.status === 'placed' ? pendingOrderPayment(app.accountKey, id.value) : null;
});
const externalPayment = computed(() => !!pendingExternalPayment.value);
// The payment page withdrawn by the original payment's refusal (F01): focus lands on the refusal note above the grey
// 继续付款, the result in place, not on 取消订单 that the shared fallback takes from the bar (03 §3.5).
watch(() => purchasePaymentState.open, (open, wasOpen) => {
  if (open || !wasOpen || !originalPaymentDenialText.value || typeof document === 'undefined') return;
  void nextTick(() => document.getElementById('order-payment-denied-note')?.focus({ preventScroll: true }));
});
watch(() => purchasePaymentState.notice, notice => {
  if (notice === 'existing' && purchasePaymentState.orderNo === id.value) {
    paymentLookup = null;
    noOriginalPayment.value = undefined;
  }
});
const heroImage = computed(() => order.value
  ? order.value.imageUrl ?? getOrderProductMedia(order.value.productId, order.value.lineItems)?.src
  : undefined);

// lucide outline paths per status (Clock / CheckCircle2 / Server / Cpu / XCircle)
function iconFor(status: OrderStatus): string[] {
  switch (status) {
    case "placed": return ["M12 6v6l4 2", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"];
    case "paid": return ["M22 11.08V12a10 10 0 1 1-5.93-9.14", "m9 11 3 3L22 4"];
    case "provisioning": return ["M5 2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M5 14h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z", "M6 6h.01", "M6 18h.01"];
    case "inventory":
    case "activated": return ["M12 20v2", "M12 2v2", "M17 20v2", "M17 2v2", "M2 12h2", "M2 17h2", "M2 7h2", "M20 12h2", "M20 17h2", "M20 7h2", "M7 20v2", "M7 2v2", "M4 8h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z", "M8 12h8"];
    case "cancelled": return ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "m15 9-6 6", "m9 9 6 6"];
    case "payment_failed":
    case "provisioning_failed": return ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "m15 9-6 6", "m9 9 6 6"];
    case "expired": return ["M12 6v6l4 2", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"];
    case "refunded": return ["M20 11a8.1 8.1 0 0 0-15.5-2M4 5v4h4"];
    case "chargeback": return ["M12 2v12m0 4v4m-7-5 3 3m11-3-3 3"];
  }
}
const statusIcon = computed(() => (order.value ? iconFor(order.value.status) : []));

function statusLabel(s: OrderStatus): string {
  switch (s) {
    case "placed": return t.value.orders.statusPlaced;
    case "paid": return t.value.orders.statusPaid;
    case "provisioning": return t.value.orders.statusProvisioning;
    case "activated": return t.value.orders.statusActivated;
    case "inventory": return t.value.orders.statusInventory;
    case "cancelled": return t.value.orders.cancelStatus;
    case "payment_failed": return t.value.orders.statusPaymentFailed;
    case "expired": return t.value.orders.statusExpired;
    case "provisioning_failed": return t.value.orders.statusProvisioningFailed;
    case "refunded": return t.value.orders.statusRefunded;
    case "chargeback": return t.value.orders.statusChargeback;
  }
}

const dataCenterLabel = computed(() => {
  const dc = order.value?.dataCenter?.trim();
  if (!dc) return "—";
  const name = dc.toLowerCase();
  if (name === "frankfurt" || name === "frankfurt dc") return t.value.store.coDcFrankfurt;
  if (name === "singapore" || name === "singapore dc") return t.value.store.coDcSingapore;
  return dc;
});
// The place inside a sentence. Each language's template carries its own spacing; Chinese runs straight into a Chinese
// name (「已在东京开始运行」) and keeps a space on each side of a Latin one (「已在 Tokyo 开始运行」).
const dataCenterInText = computed(() =>
  locale.code === "zh" && !/[\u3400-\u9fff\uf900-\ufaff]/.test(dataCenterLabel.value) ? ` ${dataCenterLabel.value} ` : dataCenterLabel.value);
const dynamicHint = computed(() => {
  const o = order.value;
  if (!o) return "";
  if (!o.dataCenter?.trim()) return o.status === "provisioning" ? commerceCopy(locale.code).provisioningLocationPending : commerceCopy(locale.code).activatedLocationPending;
  const tmpl = o.status === "provisioning" ? t.value.orders.provisioningHint : t.value.orders.activatedHint;
  return tmpl.replace("{dc}", () => dataCenterInText.value);
});
const activatedHint = computed(() =>
  !order.value ? "" : !order.value.dataCenter?.trim() ? commerceCopy(locale.code).activatedLocationPending : t.value.orders.activatedHint.replace("{dc}", () => dataCenterInText.value),
);

// One line under the title: the countdown while unpaid, otherwise the result the
// server recorded (provisioning and activation carry their own hints above).
const heroHint = computed(() => {
  const current = order.value;
  if (!current) return "";
  if (current.status === "placed") {
    const left = current.expiresAt == null ? 0 : current.expiresAt - detailNow.value;
    return left > 0 ? fmt(externalPayment.value ? t.value.orders.paymentInProgress : t.value.orders.pendingCloseIn, { min: Math.ceil(left / 60000) }) : "";
  }
  if (current.status === "inventory") return t.value.orders.inventoryToast;
  if (current.status === "refunded") return current.refundReasonCode ? t.value.orders.refundReasons[current.refundReasonCode] : "";
  return current.closeReasonCode && CLOSED_STATUSES.includes(current.status) ? t.value.orders.closeReasons[current.closeReasonCode] : "";
});
// An order closed before payment never reached a data center.
const showDataCenter = computed(() => !!order.value && !["payment_failed", "expired", "cancelled"].includes(order.value.status));

type TrackState = "done" | "current" | "todo" | "failed" | "stopped";
// Progress track: steps done so far, the one in progress, and where a closed order stopped.
// Refunds and disputes leave the deployment flow, so they show no track.
const trackSteps = computed(() => {
  const current = order.value;
  if (!current || current.status === "refunded" || current.status === "chargeback") return [];
  const stopAt = ["payment_failed", "expired", "cancelled"].includes(current.status) ? 1
    : current.status === "provisioning_failed" ? 2 : -1;
  const reached = stopAt >= 0 ? stopAt
    : current.status === "placed" ? 1
    : current.status === "paid" || current.status === "provisioning" ? 2
    : stages.value.length;
  const steps = stages.value.map((stage, index) => {
    const state: TrackState = index === stopAt
      ? (current.status === "payment_failed" || current.status === "provisioning_failed" ? "failed" : "stopped")
      : index < reached ? "done" : index === reached && stopAt < 0 ? "current" : "todo";
    // The step an unpaid order waits on says what it waits for (待支付), not the 已付款 it has not reached (04 §4.0).
    return { stage, state, label: index === stopAt ? statusLabel(current.status)
      : state === "current" && current.status === "placed" ? t.value.promotion.pending : statusLabel(stage), segmentDone: false };
  });
  steps.forEach((step, index) => {
    const next = steps[index + 1];
    step.segmentDone = !!next && (next.state === "done" || next.state === "current");
  });
  return steps;
});

function dt(ts: number): string {
  return Number.isFinite(ts) && Number.isFinite(new Date(ts).getTime())
    ? formatTrialDateTime(ts, dateLocale())
    : "—";
}

async function handleCancel() {
  if (externalPayment.value) { cancelBlocked.value = true; return; }
  if (!cancellable.value) return;
  const scope = captureDetailScope();
  const baseUrl = apiRuntimeConfig?.baseUrl;
  const sameOrder = () => isCurrentDetailVisit(scope)
    && !orderEnvironmentInvalidated.value && !remoteOrderDenied.value && apiRuntimeConfig?.baseUrl === baseUrl;
  const cancelAttempt = ++cancelAttemptSequence;
  cancellingOrder.value = true;
  try {
    const ok = await uiConfirm({
      owner: topupConfirmOwner,
      title: t.value.orders.cancelOrder,
      message: t.value.orders.cancelConfirm,
      confirmLabel: t.value.orders.cancelOrder,
      danger: true,
      icon: "warn",
    });
    if (!ok || !sameOrder()) return;
    if (remoteApiEnabled && !await recheckOrderBeforeCancel(sameOrder)) return;
    if (!sameOrder()) return;
    if (externalPayment.value) { cancelBlocked.value = true; return; }
    if (!canCancelCurrentOrder()) return;
    const outcome = await orders.cancelOrderRemoteResult(scope.orderNo);
    if (!sameOrder()) return;
    restoreOrderAction();
    if (outcome === 'payment-in-progress') {
      showCancelPaymentRefusal();
    } else if (outcome === 'cancelled') {
      toast.warn(t.value.orders.cancelDoneToast);
    } else {
      toast.warn(t.value.orders.cancelPendingServer);
    }
  } catch {
    if (sameOrder()) { restoreOrderAction(); toast.warn(recoveryCopy.value.cancelPending); }
  } finally {
    if (cancelAttempt === cancelAttemptSequence) cancellingOrder.value = false;
  }
}

async function recheckOrderBeforeCancel(sameOrder: () => boolean): Promise<boolean> {
  // Get an order projection initiated after confirmation, then check this order's current intent.
  if (remoteOrderRefreshing.value) await remoteOrderRead;
  if (!sameOrder()) return false;
  if (!await refreshOrder(false, false, true)) return false;
  const order = liveOrder.value;
  if (!sameOrder() || order?.status !== 'placed' || remoteOrderError.value) return false;
  const scope = captureDetailScope();
  const current = () => sameOrder() && isCurrentDetailScope(scope) && liveOrder.value?.status === 'placed';
  const payment = await discoverOrderPayment(scope.accountScope.accountKey, scope.orderNo, order.productName, current);
  if (!current()) return false;
  if (payment === 'active' || externalPayment.value) {
    noOriginalPayment.value = undefined;
    paymentNotice.value = '';
    cancelBlocked.value = true;
    return false;
  }
  if (payment === 'unavailable') {
    paymentLookup = null;
    noOriginalPayment.value = undefined;
    remoteOrderError.value = true;
    return false;
  }
  return true;
}

function showCancelPaymentRefusal(): void {
  paymentNotice.value = '';
  cancelBlocked.value = true;
  // A second device can start a payment between the fresh check and the cancel POST.
  const scope = captureDetailScope();
  const order = liveOrder.value;
  if (order?.status === 'placed' && !externalPayment.value) {
    paymentLookup = null;
    noOriginalPayment.value = undefined;
    lookupOrderPayment(scope, order, { recoverUnavailable: true });
  }
}

async function offerWalletTopup(requiredUsdt: number): Promise<void> {
  const scope = captureDetailScope();
  const accepted = await uiConfirm({
    owner: topupConfirmOwner,
    title: t.value.errors.insufficientBalanceTitle,
    message: t.value.errors.insufficientBalanceMsg.replace("{amt}", formatAmount(requiredUsdt)),
    confirmLabel: t.value.me.topup,
    cancelLabel: t.value.store.coCancel,
    icon: "warn",
  });
  if (accepted && isCurrentDetailScope(scope) && !remoteOrderDenied.value) navTo("/pages/me/wallet-topup");
}

/** Re-read the original order and its eligibility before the payment sheet opens; the server rechecks everything at pay. */
async function requestPendingPayment(confirmedRead: false | (() => boolean) = false, source?: 'tray'): Promise<void> {
  // A background read of the original command must not swallow this tap.
  if (orderCommandReading.value) await new Promise<void>(resolve => {
    const stop = watch(orderCommandReading, reading => { if (!reading) { stop(); resolve(); } });
  });
  if (confirmedRead && !confirmedRead()) return;
  if (!remoteApiEnabled || !detailVisible.value || !detailPaymentReadAuthorized.value
    || walletCommandBlocksPayment.value
    || pendingPaymentChecking.value || payingFromWallet.value || cancellingOrder.value || orderCommandQuerying.value || orderCommandReading.value) return;
  if (source === 'tray' && canResumeWalletPayment.value) {
    await handleWalletPayment();
    return;
  }
  const scope = captureDetailScope();
  const sourceCurrent = orderApi.captureListRead();
  const current = () => isCurrentDetailScope(scope) && sourceCurrent() && !remoteOrderDenied.value;
  const network = topupNetwork.value;
  if (confirmedRead && pendingPaymentIntentAccount && pendingPaymentIntentAccount !== scope.accountScope.accountKey) {
    autoPayRequested.value = false;
    pendingPaymentIntentAccount = '';
    return;
  }
  const attempt = ++pendingPaymentSequence;
  pendingPaymentIntentAccount = scope.accountScope.accountKey;
  pendingPaymentChecking.value = true;
  paymentSheetError.value = '';
  paymentNotice.value = '';
  noticeCancelFailed.value = false;
  try {
    if ((!confirmedRead || remoteOrderRefreshing.value) && !await refreshOrder()) return;
    if (!current()) return;
    if (remoteOrderError.value || !liveOrder.value) throw new Error('ORDER_READ_UNAVAILABLE');
    let original = liveOrder.value;
    restoreOrderAction();
    if (originalPaymentReadDenial.value) return;
    const paymentOnFile = () => liveOrder.value?.status === 'placed'
      ? pendingOrderPayment(scope.accountScope.accountKey, scope.orderNo) ?? refusedPayment.value : null;
    let originalPayment = paymentOnFile();
    if (original.status === 'placed' && !originalPayment) {
      const lookup = lookupOrderPayment(scope, original, { fresh: true });
      const outcome = await lookup.result;
      if (!current() || originalPaymentReadDenial.value) return;
      if (!detailPaymentReadAuthorized.value || !liveOrder.value) throw new Error('ORDER_READ_UNAVAILABLE');
      original = liveOrder.value;
      originalPayment = paymentOnFile();
      if (original.status === 'placed' && !originalPayment && outcome !== 'none') {
        if (paymentLookup === lookup) paymentLookup = null;
        throw new Error('ORDER_PAYMENT_LOOKUP_UNAVAILABLE');
      }
    }
    if (originalPayment) {
      autoPayRequested.value = false;
      pendingPaymentIntentAccount = '';
      void usePurchasePayment().resume(originalPayment);
      return;
    }
    if ((orderAction.value || orderCommandUnavailable.value) && !externalPayment.value) {
      await recoverOrderAction(false, false, false, original);
      if (!current() || orderCommandUnavailable.value || orderAction.value
          && !(orderAction.value.paymentMethod === 'WALLET' && resumePaymentAllowed.value)) return;
      if (!liveOrder.value) throw new Error('ORDER_READ_UNAVAILABLE');
      original = liveOrder.value;
    }
    if (commerceOrderIsPaid(original)) {
      if (!network) paymentResultVisible.value = true;
      else autoPayRequested.value = false;
      return;
    }
    if (original.status !== 'placed' || !network && (original.expiresAt == null || original.expiresAt <= Date.now())) {
      paymentNoticeReason.value = original.status === 'placed' ? pendingCopy.value.expiredPending : pendingCopy.value.closed;
      paymentNotice.value = 'blocked';
      return;
    }
    const trialSku = plainTrialOrderProduct(original);
    if (trialSku && (trialOrderWaitReason.value || !freeTrial.canConfirmOrdinaryProduct(trialSku))) {
      if (trialOrderWaitReason.value !== 'ownTrialDeviceOrder') await freeTrial.refreshRemote();
      if (!current()) return;
      if (trialOrderWaitReason.value || !freeTrial.canConfirmOrdinaryProduct(trialSku)) {
        paymentNoticeReason.value = freeTrial.isOwnTrialDevice(trialSku) ? purchaseCopy.value.coOwnTrialOrderDetail
          : freeTrial.authorityResultUnknown ? trialLifecycle.value.resultConfirming : purchaseCopy.value.coLoadFailed;
        paymentNotice.value = 'blocked';
        return;
      }
    }
    if (original.promotionQuoteId) {
      autoPayRequested.value = false;
      pendingPaymentIntentAccount = '';
      const query = new URLSearchParams({ orderNo: original.id });
      if (network) query.set('topupNetwork', network);
      await navTo(`/pages/store/checkout?${query}`);
      return;
    }
    const facts = network ? await purchasePaymentApi.orderTopup(original.id, network) : null;
    if (!current()) return;
    if (facts && (!orderTopupPayable(facts) || hasUsdt(facts.shortfallUsdt))) {
      autoPayRequested.value = false;
      if (facts.state === 'PAID') await refreshOrder(false);
      else await navTo(orderTopupHref(original.id, network!, original.productName));
      return;
    }
    // The backend owns ALL/EITHER qualification semantics; do not recompute
    // its overall decision from individual policy conditions.
    const purchaseItems = original.lineItems?.map(item => ({ productNo: item.sku, quantity: item.quantity }))
      ?? [{ productNo: original.productId, quantity: original.quantity }];
    const eligibility = await Promise.all([...new Set(purchaseItems.map(item => item.productNo))]
      .map(productNo => purchaseEligibilityApi.get(productNo)));
    if (!current()) return;
    if (eligibility.some(item => !item.eligible)) {
      paymentNoticeReason.value = t.value.store.gateBlockedToast;
      paymentNotice.value = 'blocked';
      return;
    }
    await refreshOrderWallet();
    if (!current()) return;
    // A wallet snapshot is optional for choosing an external payment method.
    if (!canPayFromWallet.value || liveOrder.value?.id !== original.id || liveOrder.value?.total !== original.total
        || liveOrder.value?.quantity !== original.quantity) {
      paymentNoticeReason.value = recoveryCopy.value.changed;
      paymentNotice.value = 'query';
      return;
    }
    if (facts) {
      const confirmed = await confirmOrderTopupPayment(facts.amountDueUsdt, topupConfirmOwner,
        { name: original.productName ?? t.value.headerTitles.storeProduct, image: heroImage.value });
      if (!current()) return;
      autoPayRequested.value = false;
      if (!confirmed) return;
    }
    paymentSheetAmount.value = original.total;
    paymentSheetOpen.value = true;
    void handleWalletPayment(facts?.deadlineAt ?? undefined, facts?.amountDueUsdt);
  } catch (error) {
    if (current()) {
      const stockRefused = isApiRefusal(error, 409, 'PRODUCT_OUT_OF_STOCK');
      paymentNoticeReason.value = stockRefused ? t.value.store.temporarilyOutOfStock : pendingCopy.value.queryFailed;
      paymentNotice.value = stockRefused ? 'blocked' : 'query';
    }
  } finally {
    // Data authority may expire during bootstrap; the attempt still owns its
    // local lock, but must never unlock a newer attempt after hide/re-entry.
    if (attempt === pendingPaymentSequence) {
      pendingPaymentChecking.value = false;
      if (current()) {
        autoPayRequested.value = false;
        pendingPaymentIntentAccount = '';
      } else {
        // The new authority may already have confirmed its read while this attempt held the lock.
        startRequestedPayment();
      }
    }
  }
}

function topupPendingOrder(): void {
  paymentSheetOpen.value = false;
  void navTo('/pages/me/wallet-topup');
}

async function runPaymentNoticeAction(): Promise<void> {
  if (pendingPaymentChecking.value || cancellingOrder.value || orderCommandQuerying.value) return;
  if (paymentNotice.value === 'query') { await requestPendingPayment(); return; }
  if (orderAction.value?.kind === 'pay' || orderCommandUnavailable.value) { paymentNotice.value = ''; return; }
  const scope = captureDetailScope();
  noticeCancelFailed.value = false;
  if (orderAction.value?.kind === 'cancel') {
    await recoverOrderAction(true);
    if (!isCurrentDetailScope(scope) || !paymentNotice.value) return;
    if (liveOrder.value?.status === 'cancelled') paymentNotice.value = '';
    else noticeCancelFailed.value = true;
    return;
  }
  if (!canCancelCurrentOrder()) { paymentNotice.value = ''; return; }
  cancellingOrder.value = true;
  try {
    if (!await recheckOrderBeforeCancel(() => isCurrentDetailScope(scope)) || !canCancelCurrentOrder()) return;
    const outcome = await orders.cancelOrderRemoteResult(id.value);
    if (!isCurrentDetailScope(scope)) return;
    restoreOrderAction();
    if (outcome === 'payment-in-progress') showCancelPaymentRefusal();
    else if (outcome === 'cancelled') paymentNotice.value = '';
    else noticeCancelFailed.value = true;
  } catch {
    if (isCurrentDetailScope(scope)) { restoreOrderAction(); noticeCancelFailed.value = true; }
  } finally { cancellingOrder.value = false; }
}

async function handleWalletPayment(topupDeadline?: string, topupAmount?: string) {
  if (!canPayFromWallet.value || payingFromWallet.value || !liveOrder.value) return;
  if (paymentSheetOpen.value && paymentSheetAmount.value !== liveOrder.value.total) {
    paymentSheetOpen.value = false; paymentNoticeReason.value = recoveryCopy.value.changed; paymentNotice.value = 'query'; return;
  }
  if (typeof liveOrder.value.total !== 'number') return; // Promoted orders resume through their original-command checkout above.
  const scope = captureDetailScope();
  const originalOrder = liveOrder.value;
  const requestOrderNo = liveOrder.value.id;
  const requestAmountUsdt = liveOrder.value.total;
  const fromOrderTopup = topupDeadline !== undefined;
  const deadlineAt = topupDeadline ? Date.parse(topupDeadline) : originalOrder.expiresAt;
  const requestItems = liveOrder.value.lineItems?.map(item => ({ productNo: item.sku, quantity: item.quantity }))
    ?? [{ productNo: liveOrder.value.productId, quantity: liveOrder.value.quantity }];
  const sourceCurrent = orderApi.captureListRead();
  const paymentOrderScopeCurrent = () => isCurrentDetailScope(scope) && sourceCurrent() && !remoteOrderDenied.value && !orderEnvironmentInvalidated.value;
  function paymentOrderMatches(): boolean {
    const current = liveOrder.value;
    const cutoff = fromOrderTopup ? deadlineAt : current?.expiresAt;
    if (!current || current.id !== requestOrderNo || current.total !== requestAmountUsdt
        || current.status !== 'placed' || cutoff == null || cutoff <= Date.now()) return false;
    const items = current.lineItems?.map(item => ({ productNo: item.sku, quantity: item.quantity }))
      ?? [{ productNo: current.productId, quantity: current.quantity }];
    return items.length === requestItems.length && items.every((item, index) => item.productNo === requestItems[index].productNo && item.quantity === requestItems[index].quantity);
  }
  function paymentOrderCurrent(): boolean {
    return paymentOrderScopeCurrent() && !originalPaymentReadDenial.value && !orderCommandDenial.value && !remoteOrderRefreshing.value && !remoteOrderError.value && !orders.remoteListError
      && trialOrderWaitReason.value !== 'ownTrialDeviceOrder' && paymentOrderMatches();
  }
  async function checkPaymentOrder(): Promise<PurchaseContextCheck> {
    while (paymentOrderScopeCurrent() && remoteOrderRead) await remoteOrderRead;
    if (!paymentOrderScopeCurrent() || remoteOrderError.value) return 'abandoned';
    return paymentOrderMatches() ? 'current' : 'changed';
  }
  const receiptScope = app.captureRemoteAccountRequest();
  const walletOnly = canResumeWalletPayment.value;
  payingFromWallet.value = true;
  paymentSheetOpen.value = false;
  let paymentConfirmed = false;
  try {
      const receipt = await executeSelectedPurchase({
        owner: topupConfirmOwner, amount:topupAmount ?? requestAmountUsdt,currency:'USDT',summary:originalOrder.productName??t.value.store.coConfirmPurchase,precision:topupAmount === undefined ? undefined : 'full',
        details:originalOrder.lineItems?.map(item=>({name:item.name,quantity:item.quantity,amount:item.lineAmountUsdt})),
      },
        async authorization=>{
          if (!paymentOrderCurrent()) {
            if (paymentOrderScopeCurrent()) { paymentNoticeReason.value = recoveryCopy.value.changed; paymentNotice.value = 'query'; }
            return null;
          }
          const action=beginOrderAction(orders.currentAccountKey(),'pay',requestOrderNo,requestAmountUsdt,'WALLET');
          orderAction.value=action;resumePaymentAllowed.value=false;
          try {return await orderApi.pay(requestOrderNo,action.key,authorization);}
          catch(error){
            if (/^PAYMENT_PASSWORD_(INCORRECT|LOCKED|VERSION_CONFLICT|NOT_CONFIGURED|REQUIRED)$/.test(asApiError(error).message)) {
              clearOrderAction(scope.accountScope.accountKey,requestOrderNo,action.key);
              if (isCurrentDetailScope(scope)) orderAction.value=null;
            }
            throw error;
          }
        },
        paymentOrderCurrent,{kind:'ORDER_PAY',payload:{orderNo:requestOrderNo},walletOnly,scopeCurrent:paymentOrderScopeCurrent,checkCurrent:checkPaymentOrder,commandKey:()=>{const action=beginOrderAction(orders.currentAccountKey(),'pay',requestOrderNo,requestAmountUsdt,'EXTERNAL');orderAction.value=action;return action.key;},parseReceipt:paidOrderReceipt,
          onTrialConversionRequired: () => { if (paymentOrderScopeCurrent()) showTrialConversionRequired(); },
          orderNo:requestOrderNo,deadlineAt:deadlineAt??null,image:heroImage.value||undefined,reorder:()=>void navTo('/store')}, fromOrderTopup);
      // A refused payment means this page's order is out of date.
      if (!receipt) { if (isCurrentDetailScope(scope)) void refreshOrder(); return; }
    if (!isCurrentDetailScope(scope)) return;
    if (receipt.orderNo !== requestOrderNo) {
      throw new Error("WALLET_PAYMENT_RECEIPT_ORDER_MISMATCH");
    }
    paymentConfirmed = true;
    topupPaid.value = topupAmount === undefined ? null : { orderNo: requestOrderNo, amount: topupAmount };
    if (!remoteOrderDenied.value) {
      paymentResultOrder.value = originalOrder;
      paymentResultVisible.value = true;
    }
    markOrderActionPaid(scope.accountScope.accountKey,requestOrderNo);
    orderAction.value=readOrderAction(scope.accountScope.accountKey,requestOrderNo);
    walletPaymentConfirmed.value = true;
    if (receipt.paymentMethod === "WALLET"
        && (receipt.walletBalanceAfterUsdt === null
          || !app.adoptCommerceWallet(receipt.walletBalanceAfterUsdt, receiptScope))) {
      throw new Error("WALLET_PAYMENT_RECEIPT_ACCOUNT_MISMATCH");
    }
    confirmedPaymentReceipt.value = receipt;
    if (!paymentOrderScopeCurrent()) return;
    await refreshOrder(true, false, true);
    if (!paymentOrderScopeCurrent()) return;
    if (remoteOrderError.value || !liveOrder.value || !['activated', 'inventory'].includes(liveOrder.value.status)) return;
    if(orderAction.value)clearOrderAction(scope.accountScope.accountKey,requestOrderNo,orderAction.value.key);orderAction.value=null;
    void app.refreshRemoteFleet(receiptScope);
  } catch (error) {
    if (!paymentOrderScopeCurrent()) return;
    if (paymentConfirmed) {
      remoteOrderError.value = true;
      toast.warn(t.value.orders.walletPaymentConfirmedRefreshPending);
    } else {
      // A definitive refusal leaves the order unpaid: retire this payment key so
      // the next attempt is a new command, and give the reason, not "confirming".
      const message = asApiError(error).message;
      const rejection = orderPaymentRejection(error, locale.code);
      const trialRequired = orderTrialConversionRequired(error);
      const topupChanged = fromOrderTopup && topupNetwork.value && orderTopupPaymentChanged(error);
      if ((trialRequired || rejection || topupChanged || message === "ORDER_WALLET_INSUFFICIENT") && orderAction.value?.kind === 'pay') {
        clearOrderAction(scope.accountScope.accountKey, requestOrderNo, orderAction.value.key, true);
        orderAction.value = null;
      }
      if (trialRequired) {
        showTrialConversionRequired();
      } else if (topupChanged && topupNetwork.value) {
        await navTo(orderTopupHref(requestOrderNo, topupNetwork.value, originalOrder.productName));
      } else if (message === "ORDER_WALLET_INSUFFICIENT") {
        await offerWalletTopup(requestAmountUsdt);
      } else if (rejection) {
        paymentNoticeReason.value = rejection;
        paymentNotice.value = 'blocked';
        if (message === "ORDER_NOT_PAYABLE" || message === "ORDER_PAYMENT_EXPIRED") await orders.ensureRemoteOrder(requestOrderNo);
      } else {
        restoreOrderAction();toast.warn(recoveryCopy.value.paymentPending);
      }
    }
  } finally {
    // This handler owns the private lock; stale results still finish its attempt.
    payingFromWallet.value = false;
  }
}

function goOrders() {
  navTo(ordersBackHref.value);
}
function goEarn() {
  navTo("/earn");
}
const purchaseCopy = useTrialPurchaseCopy();
const trialLifecycle = useTrialLifecycleCopy();
// Open the warehouse on a fresh stack: back returns to Me, never to this finished result.
function goDevices() {
  void navReset("/pages/me/devices");
}
const usdt = (value: number | string) => `${formatAmount(value)}\u00a0USDT`;
// Only subtotal and total rows carry the unit.
function summaryMoney(value: number | string, unit = false): string {
  if (!unit) return formatAmount(value);
  return order.value && commerceOrderAmount(order.value).currency === 'USDT' ? usdt(value) : `$${formatAmount(value)}`;
}
// Line rows: $ on a dollar order (a currency sign, not a unit); a USDT order keeps bare numbers, its unit said once on the
// subtotal and total rows (03 §3.6.1).
function lineMoney(value: number): string {
  return order.value && commerceOrderAmount(order.value).currency === 'USDT' ? formatAmount(value) : `$${formatAmount(value)}`;
}
// The bare USDT line numbers still carry their unit for screen readers (03 §3.6.1 读屏仍读单位).
const lineUnitHidden = computed(() => !!order.value && commerceOrderAmount(order.value).currency === 'USDT');
// Deduction rows read −$50.00 as on checkout (the same formatter); USDT-paid orders keep the unit like their subtotal and total rows.
function discountMoney(value: number): string {
  return formatCheckoutReviewAmount(value, order.value ? commerceOrderAmount(order.value).currency : 'USD', { discount: true, unit: true });
}
const trialRewardText = computed(() => {
  const reward = order.value?.trialReward;
  if (!reward || (reward.usdt <= 0 && reward.nex <= 0)) return "";
  const nex = `${formatAmount(reward.nex)}\u00a0UVT`;
  return reward.usdt > 0 ? `${formatAmount(reward.usdt)}\u00a0USDT · ${nex}` : nex;
});
const orderSaved = computed(() => {
  const current = order.value;
  if (!current?.trialReward) return 0;
  const saved = Number(current.subtotal) - Number(current.total);
  return Number.isFinite(saved) && saved > 0 ? +saved.toFixed(2) : 0;
});
const resultRunningText = computed(() => {
  const current = order.value;
  if (!current?.trialReward) return undefined;
  const device = commerceOrderTitle(current, locale.code);
  return current?.dataCenter?.trim()
    ? fmt(purchaseCopy.value.resultRunning, { device, dc: dataCenterInText.value })
    : fmt(purchaseCopy.value.resultRunningNoDc, { device });
});

function cleanup() {
  releaseActiveRefresh();
  detailMounted = false;
  detailVisible.value = false;
  detailEpoch += 1;
  unsubscribeRuntimeRevision();
  stopPurchaseRelease();
  if (tickTimer) clearInterval(tickTimer);
}
onUnload(() => cleanup());
onUnmounted(() => cleanup());

// ─── styles ───
const notFoundBtnStyle: CSSProperties = {
  minHeight: "44px",
  padding: "0 20px",
  borderRadius: "999px",
  background: "var(--v5-surface)", // 空态 CTA 贴页面底:原 surface-2 与页面底同色不可辨,改 L1
  color: "var(--v5-ink)",
  fontFamily: "var(--font-v5)",
  fontSize: "13px",
  fontWeight: 600,
};
const sectionLabelStyle: CSSProperties = {
  marginBottom: "12px",
  fontFamily: "var(--font-jet-mono), ui-monospace, monospace",
  fontSize: "12px",
  fontWeight: 500,
  color: "var(--v5-ink-3)",
  letterSpacing: "0.06em",
};


</script>

<style scoped>
/* Status hero (DS-28): the page's focal card, tinted in its status tone (it used to be a tone glow); the blocks below stay solid. */
.order-hero { --nx-tint: var(--order-tone); position: relative; overflow: hidden; margin: 0 16px; padding: var(--ui-space-inset-hero); border-radius: var(--ui-radius-surface); }
.order-block { margin: var(--ui-space-card-gap) 16px 0; padding: var(--ui-space-inset); border-radius: var(--ui-radius-surface); background: var(--v5-content-surface); color: var(--v5-ink); }
[data-theme="light"] .order-block { box-shadow: var(--v5-glass-shadow); }
.order-hero__top { display: flex; align-items: center; gap: 12px; }
.order-hero__text { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
.order-hero__title { margin-top: 8px; color: var(--v5-ink); overflow-wrap: break-word; text-wrap: balance; font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5); }
.order-hero__hint { display: flex; align-items: flex-start; gap: 6px; margin-top: 4px; color: var(--v5-ink-3); overflow-wrap: break-word; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.order-hero__hint--warning { color: var(--v5-warning-ink); }
.order-hero__hint-icon { flex: none; margin-top: 3px; }
.order-hero__art { position: relative; flex: none; width: 116px; height: 116px; margin: -8px -6px -8px 0; }
.order-hero__art::before { content: ""; position: absolute; left: 18px; right: 18px; bottom: 12px; height: 16px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, #000 55%, transparent), transparent); }
[data-theme="light"] .order-hero__art::before { background: radial-gradient(closest-side, rgba(20,16,8,.16), transparent); }
.order-hero__image { position: relative; width: 116px; height: 116px; }
/* Bundle: two models on one floor shadow, the second (back, right) 90 and the first (front, left) 82 inside the 116 box. */
.order-hero__group { position: absolute; inset: 0; }
.order-hero__group .order-hero__image { position: absolute; }
.order-hero__image--back { left: 30px; top: 6px; width: 90px; height: 90px; }
.order-hero__image--front { left: -6px; top: 34px; width: 82px; height: 82px; }
.order-hero__icon { position: relative; display: grid; place-items: center; width: 72px; height: 72px; margin: 22px; border-radius: 50%; background: color-mix(in srgb, var(--order-tone) 12%, transparent); }
.order-hero__note { display: block; margin-top: 20px; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
/* Buttons sit side by side while their labels fit, otherwise each takes a full row. */
/* 40px basis = the L button's side padding, so a 1:2 pair splits the remaining width like the design. */
.order-hero__pay { flex-grow: 2; }
.order-sticky { position: absolute; z-index: 36; display: flex; flex-wrap: wrap; }
/* Content clearance under the bottom actions (04 §4.0), so the last card scrolls to 16 above them, less what the chassis
   already pads below the content (tray bottom + 18): the measured tray height − 2 (orderTrayHeight, two rows when a long
   language wraps the pair). Until it is read: a lone button 48 + 22 + 16; two buttons share a one-row tray, 64 + 22 + 16
   (the same two-child test as the shared tray form). */
.order-tray-space { height: calc(48px + 16px - 18px); }
.nx-chassis:has(> .order-sticky > :nth-child(2)) .order-tray-space { height: calc(var(--nx-tray-clearance) - var(--nx-tray-bottom) - 18px); }
.order-end-space { height: 24px; }
.order-sticky > * { flex: 1 1 40px; min-width: fit-content; }
/* A reason or note in the tray is its own row above the buttons (03 §3.1, 04 托盘 .nx-tray-note), never a column beside them. */
.order-sticky > .nx-tray-note { flex: 1 0 100%; min-width: 0; }
.order-sticky:not(.order-sticky--result) :deep(.nx-button__surface) { padding-inline: 16px; }
/* Purchase result bar (board A): the one primary takes the free width, a secondary beside it keeps its label's width
   as a tray text button; two secondaries share the row. It slides up once when the exits appear. */
.order-sticky--result { animation: order-result-bar-in 260ms cubic-bezier(.16, 1, .3, 1) both; }
.order-sticky--result.is-waiting { visibility: hidden; animation: none; }
.order-sticky--result > * { flex: 1 1 0; min-width: fit-content; }
.order-sticky--result:has(> .nx-button--primary) > .nx-button--secondary { flex: 0 0 auto; }
@keyframes order-result-bar-in { from { opacity: 0; transform: translateY(16px); } }
@media (prefers-reduced-motion: reduce) { .order-sticky--result { animation: none; } }
/* Paired buttons share a card row, so they take the M side padding (16px) to fit two labels. */
/* Progress track: 24px steps joined by 2px segments; done segments grow in (DS-29). */
.order-track { display: grid; margin-top: 20px; }
.order-track__step { position: relative; display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 0; text-align: center; }
.order-track__segment { position: absolute; top: 11px; left: calc(50% + 16px); width: calc(100% - 32px); height: 2px; overflow: hidden; border-radius: 2px; background: var(--v5-surface-3); }
.order-track__fill { width: 100%; height: 100%; background: var(--v5-brand); }
.order-track__dot { position: relative; box-sizing: border-box; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--v5-surface-3); color: var(--v5-ink-3); }
.order-track__dot--done { background: var(--v5-brand); color: var(--v5-on-brand); }
.order-track__dot--current { background: transparent; border: 2px solid var(--order-tone); box-shadow: 0 0 0 4px color-mix(in srgb, var(--order-tone) 18%, transparent); }
.order-track__dot--current::after { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--order-tone); }
/* The live halo is one pre-drawn ring animated by transform/opacity only; it retraces the 4px/18% → 7px/8% spread pulse.
   Its hole sits under the opaque 2px border at every scale, so the dot's centre stays clear. */
@media (prefers-reduced-motion: no-preference) {
  .order-track__dot--live { box-shadow: none; }
  .order-track__dot--live::before { content: ""; position: absolute; inset: -9px; border-radius: 50%; pointer-events: none; background: radial-gradient(circle closest-side, transparent 12px, var(--order-tone) 12px); opacity: .18; transform: scale(.8421); animation: order-track-pulse 1.8s ease-in-out infinite; }
}
:is(.nx-loops-paused, .nx-chassis[data-page-visible="false"], .nx-chassis[data-scrolling="true"]) .order-track__dot--live::before { animation-play-state: paused; }
.order-track__dot--failed { background: var(--v5-danger); color: var(--v5-on-brand); }
[data-theme="light"] .order-track__dot--failed { color: #fff; }
/* Break between words; a single word wider than its column is hyphenated (the page sets <html lang>). */
.order-track__label { max-width: calc(100% + 8px); padding: 0 2px; color: var(--v5-ink); overflow-wrap: break-word; font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* A step that waits on the user (unpaid) reads as not done yet; server-side progress stays in primary ink. */
.order-track__label--stopped, .order-track__label--waiting { color: var(--v5-ink-3); font-weight: 400; }
.order-track__label--failed { color: var(--v5-danger); }
@keyframes order-track-pulse { 50% { opacity: .08; transform: none; } }
/* Order summary: total first (DS-27 amount), then field rows; one divider before the record. */
.order-summary__title { display: block; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.order-summary__total { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-top: 12px; padding-bottom: 4px; }
.order-summary__total-label { flex: none; color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.order-summary__amount { min-width: 0; color: var(--v5-ink); font-size: 28px; line-height: 34px; letter-spacing: -.02em; }
.order-summary__amount :deep(.checkout-amount__symbol) { font-size: 16px; }
.order-summary__amount :deep(.checkout-amount__unit) { margin-left: 6px; font: 500 12px/16px var(--font-v5); letter-spacing: 0; }
.order-summary__lines { margin: 4px 0; padding: 8px 0; border-top: 1px solid var(--v5-border); border-bottom: 1px solid var(--v5-border); }
.order-summary__line { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; }
/* 40px model thumbnail on the inner-block surface; the pedestal image overhangs its box like the catalog art. */
.order-summary__line-thumb { position: relative; flex: none; width: 40px; height: 40px; overflow: hidden; border-radius: 10px; background: var(--ui-content-surface-2); }
.order-summary__line-image { position: absolute; left: -5px; top: -7px; width: 50px; height: 50px; }
/* The row does not open, so a long model name wraps in full instead of ending in an ellipsis (03 §3.6.1). */
.order-summary__line-name { display: block; overflow-wrap: break-word; color: var(--v5-ink); font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.order-summary__line-meta { display: block; color: var(--v5-ink-3); font-variant-numeric: tabular-nums; font: 400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.order-summary__line-amount { flex: none; color: var(--v5-ink); font-variant-numeric: tabular-nums; font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.order-summary__note { display: block; padding: 6px 0; color: var(--v5-ink-3); font: 400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
/* I09: under the kept total, the note role in auxiliary ink (03 §3.4, 10.1). */
/* Kept data after a failed read: the batch's retained line (warning icon and one line, as the bank top-up's .nx-bank-retained). */
.order-summary__retained { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 4px; color: var(--v5-warning-ink); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.order-summary__retained > .nx-retained__icon { flex: none; margin-top: 2px; }
/* D16: result head, the debit on its own line (Montserrat via CheckoutAmount), then the page's reload and support side by side. */
.order-denied-paid { display: flex; flex-direction: column; align-items: center; padding: 32px 16px 0; text-align: center; }
.order-denied-paid__amount { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 4px 8px; margin-top: 16px; }
.order-denied-paid__label { color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.order-denied-paid__value { color: var(--v5-ink); font-size: 24px; line-height: 32px; letter-spacing: -.02em; }
.order-denied-paid__value :deep(.checkout-amount__unit) { font: 500 12px/16px var(--font-v5); letter-spacing: 0; }
.order-denied-paid__actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 24px; margin-top: 24px; }
.order-summary__settled { margin-top: 8px; padding: 10px 12px; border-radius: 12px; background: var(--v5-brand-soft); color: var(--v5-ink); font: 400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
.order-summary__divider { height: 1px; margin: 8px 0; background: var(--v5-border); }
.order-detail-support { margin-top: 8px; }
</style>

<style scoped>
/* The result's head sits 8 under the nav, as on the result board (A: icon 60 on 844); the page's 24 breathing is for the order view. */
.order-payment-result { display:flex; flex-direction:column; gap:var(--v5-space-3); margin-top:calc(var(--v5-space-2) - 24px); }
.order-summary :deep(.copy-code-button) { width:44px; height:44px; margin:-6px -12px -6px -4px; }
.order-summary :deep(.copy-code-button svg) { width:16px; height:16px; }
/* A dialog's hint line (10.2 弹层提示行): 16px warning icon, description size, ink. */
.pending-notice-reason { align-self:stretch; display:flex; align-items:flex-start; justify-content:center; gap:8px; margin-top:var(--v5-space-3); text-align:left; color:var(--v5-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.pending-notice-reason__icon { flex:none; margin-top:2px; color:var(--v5-warning); }
/* Focus lands on the refusal note after the payment page is withdrawn; it is a result, not a control, so no focus ring
   (as the shared non-control landings). */
#order-payment-denied-note:focus { outline: none; }
.pending-notice-error { display:block; margin-top:var(--v5-space-3); font:400 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color:var(--v5-danger); }

.trial-result { display:flex;flex-direction:column;gap:var(--v5-space-3); }
.trial-result-head { display:flex;flex-direction:column;align-items:center;gap:var(--v5-space-2);padding:var(--v5-space-4) 0;text-align:center; }
.trial-result-icon { width:64px;height:64px;border-radius:var(--v5-radius-full);background:var(--v5-brand-soft);color:var(--v5-brand); }
.trial-result-title { font-size:var(--ui-type-page-title);line-height:var(--ui-type-page-title-lh);font-weight:600;color:var(--v5-ink); }
/* Credited rewards: the shared tinted card (01 §1.1.2 整体底色, soft inner rim, no hard stroke) in the reward hue, amber;
   it is the result screen's one tinted card, 16 under the summary (board A, 试用转购). */
.trial-result-credit { --nx-tint: var(--v5-warning); flex:none; display:flex;flex-direction:column;gap:var(--v5-space-2);margin-top:var(--v5-space-4);padding:var(--v5-space-4);border-radius:var(--ui-radius-surface); }
/* The card's heading takes the subheading role in main ink (10.1, 01 §1.1.1); amounts stay 500 (01 §1.2), the unit is the
   12/16 auxiliary part of the amount, joined by a no-break space (01 §1.2, 06 §6.2), and UVT text uses nex-ink (01 §1.1.1). */
.trial-result-credit-label { font:var(--ui-type-subheading-weight) var(--ui-type-subheading)/var(--ui-type-subheading-lh) var(--font-v5);color:var(--v5-ink); }
.trial-result-row { display:flex;justify-content:space-between;align-items:baseline;gap:var(--v5-space-3);font-size:var(--ui-type-list-subtitle);line-height:var(--ui-type-list-subtitle-lh);color:var(--v5-ink-3); }
.trial-result-row > text:first-child { white-space:nowrap; }
.trial-result-row > text:last-child { font-weight:var(--ui-type-list-title-weight);font-variant-numeric:tabular-nums;white-space:nowrap; }
.trial-result-unit { font-size:var(--ui-type-meta);line-height:var(--ui-type-meta-lh);font-weight:inherit;color:var(--v5-ink-3); }
.trial-result-usdt { color:var(--v5-brand); }
.trial-result-uvt { color:var(--v5-nex-ink); }
.trial-result-primary { display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:var(--v5-radius-full);font-size:var(--ui-type-button);line-height:var(--ui-type-button-lh);font-weight:600; }
.trial-result-primary { background:var(--v5-brand);color:var(--v5-on-brand); }
</style>
