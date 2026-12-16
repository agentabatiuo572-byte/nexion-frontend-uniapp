<!-- Checkout review presentation. Transaction quotes, confirmation and recovery remain server-authoritative. -->
<template>
  <AppChassis active="store" :checkout-capacity-target="promotionRoute ? promotionCheckout?.keepRecoveryTarget : keepCheckoutTarget" @checkout-capacity-cleared="resumeCheckoutAfterCapacity">
    <template #pageTop><SubPageHeader class="checkout-header" design :no-back="checkoutResultVisible" :back="checkoutBackHref" :back-action="requestCheckoutBack" :title="checkoutResultVisible ? flowCopy.resultTitle : promotionRoute && promotionCheckout?.orderPending ? t.promotion.pending : auditCopy.review" /></template>
    <PromotionCheckout class="checkout-promotion" :class="{ 'checkout-promotion--result': checkoutResultVisible }" v-if="promotionRoute" :key="app.accountKey+':'+app.accountBindingEpoch+':'+promotionCheckoutRevision" ref="promotionCheckout" :tray-height="promotionTrayHeight" :activity-id="promotionRoute.activityId" :items="promotionRoute.items" :order-no="promotionRoute.orderNo" :voucher-id="promotionRoute.voucherId" :upgrade-activity-id="promotionRoute.upgradeActivityId" :from-bundle="promotionRoute.fromBundle" :capacity-paid-receipt="verifiedCheckoutCapacity?.receipt"
      :topup-network="promotionRoute.topupNetwork" :external-order-no="cancelBlockedPayment?.orderNo" :leave-confirmation-open="leaveKeepOpen" @cancel-blocked="showCancelPaymentRefusal" @resume-external="resumeBlockedPayment" @restore-routed-order="promotionCheckoutRevision += 1">
      <template #review-footer>
        <CheckoutLegal @navigate="openCheckoutLegal" />
      </template>
    </PromotionCheckout>
    <view v-else class="checkout-content" :class="{ 'checkout-content--result': checkoutResultVisible }">

      <view v-if="(originalOrderReadDenied || originalCheckoutClosed || originalOrderNavigationFailed || pendingCreateUnresolved || pendingCreateTerms) && !paymentFlowBusy" class="checkout-original-open checkout-page-center nx-step-in" :class="{ 'checkout-original-open--action': originalOrderReadDenied || originalCheckoutClosed || originalOrderNavigationFailed || pendingCreateTerms }">
        <!-- A closed original order (expired, cancelled, not found) is a closed state: neutral tone (03 §3.8, 已关闭), the status
             as the result; its way on is the floating 查看原订单 / 我的订单 below (04 §4.0). -->
        <NxResultHead :tone="originalCheckoutClosed ? 'neutral' : 'warning'" :icon="originalCheckoutClosed === 'expired' ? 'clock' : originalCheckoutClosed === 'cancelled' ? 'failed' : originalCheckoutClosed || originalOrderNavigationFailed || originalOrderReadDenied ? 'alert' : 'clock'" :title="originalOrderDenialMessage || originalCheckoutClosedTitle || pendingCreateTitle" :description="originalOrderReadDenied || originalCheckoutClosed ? undefined : pendingCreateDescription" />
        <view v-if="pendingCreateTerms && !originalOrderReadDenied" class="checkout-group checkout-fees">
          <CheckoutRow :label="t.store.coRowTotal" :value="reviewMoney(pendingCreateTerms.amount, false, true)" class="checkout-fee" />
          <CheckoutRow :label="t.headerTitles.storeProduct" :value="pendingCreateTerms.product" class="checkout-fee" />
          <CheckoutRow :label="t.store.coRowQuantity" :value="pendingCreateTerms.quantity" class="checkout-fee" />
          <CheckoutRow :label="t.voucher.checkoutRowLabel" :value="pendingCreateTerms.voucher" :code="pendingCreateTerms.voucherCode" class="checkout-fee" />
        </view>
      </view>
      <!-- Original purchase state (03 §3.6.1 结果头): the result, which purchase it is, what not to do. No query button (03 §3.5.2). -->
      <view v-else-if="keepCheckoutTarget && !verifiedCheckoutCapacity" class="checkout-page-center checkout-keep-state" :class="{ 'checkout-keep-state--float': keepResumeAllowed, 'checkout-keep-state--tray': keepCheckoutReadError && !keepResumeAllowed }">
        <NxResultHead tone="warning" :icon="keepCheckoutReadError ? 'alert' : 'clock'" :title="keepRecoveryNotice.title" :description="keepRecoveryProduct ? capacityOrderLine(keepRecoveryProduct) : keepRecoveryNotice.note">
          <text v-if="keepRecoveryProduct" class="checkout-keep-note">{{ keepRecoveryNotice.note }}</text>
        </NxResultHead>
      </view>
      <!-- BUG-997: the server confirms the original trade-in key was never executed and may continue under the same key. The result
           head names that purchase and what not to do; its one way on is the tray's 继续本笔支付 (same pattern as the keep state above). -->
      <view v-else-if="tradeinUnpaidView && !settledResultReplay" class="checkout-page-center checkout-keep-state checkout-keep-state--float" role="status">
        <NxResultHead tone="warning" icon="clock" :title="tradeinUnpaidView.title" :description="tradeinUnpaidView.line">
          <text class="checkout-keep-note">{{ tradeinUnpaidView.note }}</text>
        </NxResultHead>
      </view>
      <!-- A trade-in the server has decided against (review T07): the result in words, no auto-check text; its one way on is the tray. -->
      <view v-else-if="remoteTradeinRecoveryError && !settledResultReplay && tradeinRefusalView" class="checkout-page-center" role="status">
        <NxResultHead tone="warning" icon="alert" :title="tradeinRefusalView.title" :description="tradeinRefusalView.note" />
      </view>
      <!-- 409 订单信息已更新 on a trade-in (S09): the result in words; the way on is the tray (the original order when its number is
           confirmed, else support). -->
      <view v-else-if="remoteTradeinRecoveryError && !settledResultReplay && tradeinConflictView" class="checkout-page-center" role="status">
        <NxResultHead tone="warning" :icon="tradeinConflictView.checking ? 'clock' : 'alert'" :title="tradeinConflictView.title" :description="tradeinConflictView.note" />
      </view>
      <!-- BUG-525 (PRD 原结果核对中): the original trade-in is still being checked. The result head names that purchase and what not to
           do; the page checks by itself, so there is no action here (03 §3.5.2). -->
      <view v-else-if="remoteTradeinRecoveryError && !settledResultReplay && tradeinCheckingView" class="checkout-page-center checkout-keep-state" role="status">
        <NxResultHead tone="warning" icon="clock" :title="tradeinCheckingView.title" :description="tradeinCheckingView.line">
          <text class="checkout-keep-note">{{ tradeinCheckingView.note }}</text>
        </NxResultHead>
      </view>
      <view v-else-if="remoteTradeinRecoveryError && !settledResultReplay" class="checkout-recovery-state nx-empty--page" role="status">
        <text>{{ tradeinRecoveryText }}</text>
        <!-- An unsent quote whose eligibility could not be checked leaves nothing else on the page: its one 重新加载 re-reads only
             that quote, never the payment (03 §3.4, §3.5.2). -->
        <NxButton v-if="tradeinEligibilityUnavailable" variant="text" size="small" :label="t.ui.reload" :busy="remoteTradeinRecoveryBusy" @click="reloadTradeinEligibility" />
      </view>
      <CheckoutResult ref="storeResult" v-else-if="remoteApiEnabled && settledResultReplay && (!receiptWriteFailure || activeSession)" :order-no="orderId" :payment-confirmed="checkoutResultPaymentConfirmed" :state="checkoutResultState" :delivery="checkoutResultReadDenied ? undefined : completedOrder?.deviceDelivery" :inventory-fallback-device-id="!checkoutResultReadDenied && completedOrder?.status === 'inventory' ? completedOrder.deviceId : undefined" :product-name="checkoutResultReadDenied ? undefined : completedOrder?.productName" :product-image="checkoutResultReadDenied ? undefined : completedOrder?.imageUrl" :amount="checkoutResultAmount" :currency="checkoutResultCurrency" :amount-precision="checkoutResultReadDenied ? 'full' : undefined" :order-denied="checkoutResultReadDenied" :voucher-settled="checkoutResultReadDenied && verifiedCheckoutPayment?.receipt.paymentMethod === 'VOUCHER'" :error="checkoutResultDenialMessage" @devices="viewPurchasedDevices" @support="contactResultSupport" @order="goTrack" />
      <view v-else-if="catalogStatus === 'loading' && !trialOriginal && !trialReadDenialMessage" class="text-center" style="padding: var(--v5-space-5)">
        <text class="block" style="font-size: var(--ui-type-list-subtitle); color: var(--v5-ink-3); margin-bottom: var(--v5-space-3)">{{ t.store.catalogLoadingTitle }}</text>
      </view>

      <view v-else-if="catalogStatus === 'error' && !trialOriginal && !trialReadDenialMessage" class="checkout-page-center">
        <text class="checkout-page-state">{{ t.store.catalogErrorTitle }}</text>
        <NxButton variant="text" size="small" :label="t.ui.reload" @click="refreshVisibleCheckout(true)" />
      </view>

      <!-- Waiting on the trial state (03 §3.4, §3.5.2): a trial start or cancel still being confirmed is a status with no button,
           read on its own; a first read keeps the checkout's shape; only a failed read is the page result with its one 重新加载. -->
      <view v-else-if="trialQuoteScreenUnavailable && trialWaitReason === 'confirming'" class="checkout-page-center" role="status">
        <NxResultHead tone="warning" icon="clock" :title="trialCopy.resultConfirming" :description="trialCopy.resultConfirmingNote" />
      </view>
      <view v-else-if="trialQuoteScreenUnavailable && trialWaitReason === 'loading'" class="checkout-trial-wait" aria-busy="true">
        <view class="checkout-product checkout-group">
          <view class="checkout-product-art"><image v-if="checkoutImage" :src="checkoutImage" mode="aspectFit" aria-hidden="true" @error="checkoutImageError" /></view>
          <view class="checkout-product-copy"><text class="checkout-product-name">{{ product?.name }}</text><view class="checkout-skeleton checkout-skeleton--price" aria-hidden="true" /></view>
        </view>
        <view class="checkout-section">
          <view class="checkout-section-heading"><text>{{ t.store.coReviewOrder }}</text></view>
          <view class="checkout-group checkout-fees">
            <view class="checkout-fee checkout-trial-fee"><text class="checkout-trial-fee__label">{{ t.store.coRowSubtotal }}</text><view class="checkout-skeleton" aria-hidden="true" /></view>
            <view class="checkout-fee checkout-fee--total checkout-summary-total"><text>{{ flowCopy.paymentTotal }}</text><view class="checkout-skeleton checkout-skeleton--total" aria-hidden="true" /></view>
          </view>
        </view>
      </view>
      <EmptyState v-else-if="trialQuoteScreenUnavailable" kind="recoverable-error" page title-id="checkout-trial-result" :title="trialReadDenialMessage || purchaseCopy.coLoadFailed" :cta-label="t.ui.reload" :cta-disabled="trialReloadCooling" :cta-note="trialReloadCooling ? t.ui.refreshFailed : undefined" :cta-busy="trialPermissionReading || freeTrial.authorityStatus === 'loading'" @cta="reloadTrialCheckout" />

      <!-- Product not found -->
      <view v-else-if="!product && !trialOriginal" class="text-center" style="padding: var(--v5-space-5)">
        <text class="checkout-page-state">{{ t.store.coProductNotFound }}</text>
        <NxButton :label="t.store.coBackToStore" @click="goStore" />
      </view>

      <template v-else>
        <view v-if="!remoteApiEnabled" class="checkout-steps" :aria-label="auditCopy.review">
          <view v-for="(s, i) in stepLabels" :key="s.key" :aria-current="i === stepDisplay ? 'step' : undefined">
            <view class="checkout-step-track"><view class="checkout-step-fill" :style="stepFillStyle(i)" /></view>
            <text class="checkout-step-label" :class="{ 'checkout-step-label--active': i <= stepDisplay }">{{ i + 1 }} {{ s.label }}</text>
          </view>
        </view>

        <!-- P4 on the plain checkout: the original order's external payment is under way (the activity host's card). The page
             says so on the page floor and drops its pay tray (04 §4.0: no action, no tray). -->
        <CheckoutPaying v-if="originalExternalPaying && createdCheckoutOrder && (step === 'select-payment' || step === 'confirm')" class="checkout-paying-card" :order-no="createdCheckoutOrder.orderNo" @view="navTo('/pages/store/order-detail?id=' + encodeURIComponent(createdCheckoutOrder.orderNo))" />
        <view v-if="step === 'select-payment' || step === 'confirm'" class="checkout-product checkout-group">
          <view class="checkout-product-art"><image v-if="checkoutImage" :src="checkoutImage" mode="aspectFit" aria-hidden="true" @error="checkoutImageError" /></view>
          <view class="checkout-product-copy"><text class="checkout-product-name">{{ checkoutProductName }}</text><text v-if="checkoutTagline && (!trialOriginal || trialOriginal.kind === 'EXTERNAL')" class="checkout-product-meta">{{ checkoutTagline }}</text><view v-if="trialQuoteLoading" class="checkout-skeleton checkout-skeleton--price" aria-hidden="true" /><CheckoutAmount v-else class="checkout-product-price" :value="shownPurchaseSubtotal" currency="USD" :precision="reviewPrecision" /><view v-if="multiTrialCheckout && !trialOriginalLocked && (trialReviewStatus !== 'terminal' || freeTrial.conversionWindowOpen)" class="checkout-change-device" role="link" tabindex="0" @click="changeTrialDevice" @keydown.enter.prevent="changeTrialDevice"><text class="nx-after-chevron">{{ purchaseCopy.coChangeDevice }}</text></view></view>
          <view class="checkout-quantity"><text class="checkout-product-meta">{{ t.store.coRowQuantity }}</text><text v-if="multiTrialCheckout" class="checkout-quantity-value">{{ trialShare ? checkoutQuantityLabel : fmt(purchaseCopy.coQtyDevice, { n: 1 }) }}</text><view v-else class="checkout-quantity-controls">
            <button class="checkout-quantity-button" disabled :aria-label="t.uiChrome.decreaseQty"><NxIcon name="minus" :size="20" /></button>
            <text class="checkout-quantity-value" aria-live="polite">{{ checkoutQuantityLabel }}</text>
            <view class="checkout-quantity-button" data-testid="checkout-quantity-increase" role="button" :tabindex="canIncreaseCheckoutQuantity() ? 0 : -1" :aria-disabled="!canIncreaseCheckoutQuantity()" :aria-label="t.uiChrome.increaseQty" @click.stop="increaseCheckoutQuantity" @keydown.enter.prevent.stop="onKeyboardActivate($event, increaseCheckoutQuantity)" @keydown.space.prevent.stop="onKeyboardActivate($event, increaseCheckoutQuantity)"><NxIcon name="plus" :size="20" /></view>
          </view></view>
        </view>

        <!-- A receipt-only write is a recoverable post-order failure. Keep the
             checkout on this explicit state; the timer chain must not announce
             activation while the bill is still missing.
             不许盖住本页正在展示的活票(地址 / 金额 / 倒计时 / 取消都在被它压掉的那一支里):
             恢复行是持久行,resume 进来的票会被它整页遮蔽而全站失联(审计 R5 P0)—— 有活票先付票,
             票结清 / 作废后这张卡再露出来。 -->
        <view v-if="receiptWriteFailure && !activeSession" class="checkout-group checkout-receipt-failure nx-step-in" role="status">
          <text class="checkout-receipt-failure__title">{{ t.errors.billMissingTitle }}</text>
          <text class="checkout-receipt-failure__body">{{ t.errors.billMissingMsg }}</text>
          <view class="checkout-receipt-failure__actions"><NxButton variant="text" size="small" :label="t.ui.retry" :busy-label="t.store.catalogLoadingTitle" :busy="receiptRetrying" @click="retryReceiptWrite" /></view>
        </view>

        <!-- Review uses the existing quote, redemption and explicit confirmation flow. -->
        <template v-else-if="step === 'select-payment' || step === 'confirm'">
          <view v-if="!trialCheckoutShown" class="checkout-section">
            <view class="checkout-section-heading"><text>{{ t.promotion.discount }}</text></view>
            <view class="checkout-group">
              <view class="checkout-option checkout-voucher" role="button" :tabindex="multiTrialCheckout ? -1 : 0" :aria-disabled="multiTrialCheckout" :aria-expanded="voucherDetailsOpen" @click="toggleVoucherDetails" @keydown.enter.prevent="toggleVoucherDetails" @keydown.space.prevent="toggleVoucherDetails">
                <NxIconTile tone="amber" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" /><path d="M14 6v2m0 3v2m0 3v2" /></svg></NxIconTile>
                <view class="checkout-option-copy"><text class="checkout-row-title">{{ t.voucher.checkoutRowLabel }}</text><text class="checkout-row-description">{{ remoteApiEnabled && trialConversionMode ? trialCopy.voucherUnavailable : hasVoucher ? auditCopy.autoApplyVoucher : !voucherAutomatic ? t.promotion.noVoucher : voucherAmountUnknown ? '' : expiredVoucherForSku ? t.voucher.expiredNote : t.voucher.noneAvailable }}</text></view>
                <text v-if="hasVoucher" class="checkout-discount">{{ reviewMoney(voucherDiscount, true) }}</text><view class="checkout-chevron" :class="{ 'checkout-chevron--open': voucherDetailsOpen }" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg></view>
              </view>
              <!-- The discount kept from the last voucher read while a refresh fails (R2/R3): one warning line, no button (03 §3.4). -->
              <view v-if="voucherAmountFromLastRead && hasVoucher" class="checkout-voucher-note checkout-voucher-note--retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
              <!-- A refused voucher read (R4, 03 §3.4 无权限): the result under the voucher row, its next step support. -->
              <view v-if="voucherDeniedText" id="checkout-voucher-denied" class="checkout-voucher-note checkout-voucher-note--denied" role="status"><svg class="checkout-voucher-note__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg><text class="checkout-voucher-note__text">{{ voucherDeniedText }}</text><NxButton class="checkout-voucher-note__link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" :busy="recoverySupportOpening" @click="openRecoverySupport" /></view>
              <view v-if="voucherDetailsOpen && !multiTrialCheckout" class="checkout-voucher-details">
                <!-- Locked group (03 §3.5 整组暂时不能改选): every row at 50% and one sentence under the group's title saying why. -->
                <view v-if="!voucherLockedByOrder && voucherChoiceWaitText" id="checkout-voucher-wait" class="checkout-voucher-lock" role="status"><svg class="checkout-voucher-lock__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ voucherChoiceWaitText }}</text></view>
                <view v-if="voucherLockedByOrder" id="checkout-voucher-lock" class="checkout-voucher-lock"><svg class="checkout-voucher-lock__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg><text>{{ reviewCopy.voucherLocked }}</text></view>
                <text v-if="voucherMatch" class="checkout-row-description checkout-voucher-match">{{ voucherMatch.def.name }}</text>
                <view class="checkout-voucher-choices" role="radiogroup" :aria-label="t.promotion.voucher" :aria-describedby="voucherLockedByOrder ? 'checkout-voucher-lock' : voucherChoiceWaitText ? 'checkout-voucher-wait' : voucherDeniedText ? 'checkout-voucher-denied' : undefined">
                  <!-- Single-select rows (03 §3.5): the checked row is the one tab stop; arrows move to the other choice and select it; Space/Enter select.
                       Written out (no v-for) so the radio-group keyboard gate sees both members. -->
                  <view class="checkout-voucher-choice" :class="{ 'checkout-voucher-choice--refused': voucherAutomaticRefused }" role="radio" data-automatic="true" :aria-checked="voucherAutomatic === true && !voucherAutomaticRefused" :aria-disabled="!canChangeVoucher(true)" :aria-describedby="voucherAutomaticRefused ? 'checkout-voucher-denied' : undefined" :tabindex="canChangeVoucher(true) && voucherAutomatic === true ? 0 : -1" @click="selectAutomaticVoucher(true)"
                    @keydown.space.stop.prevent="selectAutomaticVoucher(true)" @keydown.enter.stop.prevent="selectAutomaticVoucher(true)"
                    @keydown.down.stop.prevent="moveVoucherChoice(true)" @keydown.right.stop.prevent="moveVoucherChoice(true)" @keydown.up.stop.prevent="moveVoucherChoice(true)" @keydown.left.stop.prevent="moveVoucherChoice(true)">
                    <view class="checkout-voucher-choice__icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z" /><path d="M9 9h.01" /><path d="m15 9-6 6" /><path d="M15 15h.01" /></svg></view>
                    <!-- Refused (review V01, 03 §3.5 单选行): this row alone cannot be chosen, so it is not shown checked and 不用券 stays the
                         group's tab stop. Its reason is the refusal line right above the group (#checkout-voucher-denied), which the row's
                         description points at instead of repeating it in the row (brief 1c-3). -->
                    <view class="checkout-voucher-choice__copy"><text class="checkout-voucher-choice__label">{{ reviewCopy.automaticVoucher }}</text></view>
                    <view class="checkout-voucher-radio" :class="{ 'checkout-voucher-radio--on': voucherAutomatic === true && !voucherAutomaticRefused }" aria-hidden="true" />
                  </view>
                  <view class="checkout-voucher-choice" role="radio" data-automatic="false" :aria-checked="voucherAutomatic === false" :aria-disabled="!canChangeVoucher(false)" :tabindex="canChangeVoucher(false) && (voucherAutomatic === false || voucherAutomaticRefused) ? 0 : -1" @click="selectAutomaticVoucher(false)"
                    @keydown.space.stop.prevent="selectAutomaticVoucher(false)" @keydown.enter.stop.prevent="selectAutomaticVoucher(false)"
                    @keydown.down.stop.prevent="moveVoucherChoice(false)" @keydown.right.stop.prevent="moveVoucherChoice(false)" @keydown.up.stop.prevent="moveVoucherChoice(false)" @keydown.left.stop.prevent="moveVoucherChoice(false)">
                    <view class="checkout-voucher-choice__icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z" /><path d="m9.5 14.5 5-5" /><path d="m9.5 9.5 5 5" /></svg></view>
                    <text class="checkout-voucher-choice__label">{{ t.promotion.noVoucher }}</text>
                    <view class="checkout-voucher-radio" :class="{ 'checkout-voucher-radio--on': voucherAutomatic === false }" aria-hidden="true" />
                  </view>
                </view>
                <view class="checkout-voucher-link" role="link" tabindex="0" @click="navTo('/pages/me/rewards-list?cat=voucher')" @keydown.enter.stop.prevent="navTo('/pages/me/rewards-list?cat=voucher')"><text>{{ auditCopy.vouchers }}</text><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view>
              </view>
              <view v-if="promoDiscount > 0" class="checkout-option"><NxIconTile tone="amber" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 12v9h16v-9M2 7h20v5H2zM12 7v14M12 7C3 8 4 0 8 2c3 1 4 5 4 5s1-4 4-5c4-2 5 6-4 5" /></svg></NxIconTile><view class="checkout-option-copy"><text class="checkout-row-title">{{ promoRowLabel }}</text></view><text class="checkout-discount">{{ reviewMoney(promoDiscount, true) }}</text></view>
              <view v-if="trialOffsetView.offsetUSD > 0" class="checkout-option"><NxIconTile tone="amber" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg></NxIconTile><view class="checkout-option-copy"><text class="checkout-row-title">{{ t.store.coRowTrialOffset }}</text></view><text class="checkout-discount">{{ reviewMoney(trialOffsetView.offsetUSD, true) }}</text></view>
              <view v-if="trialOffsetView.earlyDiscountUSD > 0" class="checkout-option" data-testid="checkout-trial-early-discount"><NxIconTile tone="amber" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z" /></svg></NxIconTile><view class="checkout-option-copy"><text class="checkout-row-title">{{ trialCopy.earlyDiscountLabel }}</text></view><text class="checkout-discount">{{ reviewMoney(trialOffsetView.earlyDiscountUSD, true) }}</text></view>
              <!-- Trade-in remains a separate, reversible action, never a payment switch. -->
              <view v-if="!trialConversionMode && !hasVoucher && !app.deviceControlRestricted && (hasTradein || removedTradein || tradeinAvailable)" class="checkout-option checkout-tradein">
                <NxIconTile tone="coral" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 4-4 4 4 4M3 8h13m1 12 4-4-4-4M21 16H8" /></svg></NxIconTile>
                <view class="checkout-option-copy"><text class="checkout-row-title">{{ t.tradein.checkoutRowLabel }}</text><text v-if="hasTradein" class="checkout-row-description">{{ tradeinChipText }}</text></view>
                <NxButton v-if="hasTradein && !remoteTradeinRecoveryRequired" class="nx-reverse-action" variant="text" size="small" :label="t.tradein.checkoutRemove" @click="removeTradein" />
                <NxButton v-else-if="!hasTradein" variant="text" size="small" :disabled="reAddingTradein || remoteTradeinRecoveryRequired" :busy="reAddingTradein" :label="t.tradein.checkoutReAdd" @click="reAddTradein" />
              </view>
            </view>
          </view>

          <!-- Trial checkout payment (04 试用结算): only the wallet can pay another device, and a zero due only needs the
               payment password, so this is a statement row, not a choice. The trial device's own three methods stay in the pay sheet. -->
          <view v-if="!trialOriginal && (trialWalletOnly || (multiTrialCheckout && (trialZeroDue || (trialQuotePending && productId !== trialDeviceNo))))" class="checkout-section">
            <view class="checkout-section-heading"><text>{{ t.store.coPaymentMethod }}</text></view>
            <view class="checkout-group"><view class="checkout-option">
              <NxIconTile tone="teal" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="WALLET_PATH" /><path :d="WALLET_PATH2" /><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" /></svg></NxIconTile>
              <view class="checkout-option-copy"><text class="checkout-row-title">{{ t.me.walletBalance }}</text><text class="checkout-row-description">{{ trialWalletRowNote }}</text></view>
            </view></view>
          </view>

          <view v-if="!remoteApiEnabled" class="checkout-section">
            <view class="checkout-section-heading"><text>{{ t.store.coPaymentMethod }}</text></view>
            <view class="checkout-group" role="group" :aria-label="t.store.coPaymentMethod">
              <view v-for="m in PAYMENT_METHODS" :key="m.id" class="checkout-option checkout-payment" :class="{ 'checkout-payment--active': payment === m.id }" role="button" tabindex="0" :aria-pressed="payment === m.id" @click.stop="selectPayment(m.id)">
                <NxIconTile tone="teal" size="m"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="m.iconPath" /><path v-if="m.iconPath2" :d="m.iconPath2" /></svg></NxIconTile>
                <view class="checkout-option-copy"><text class="checkout-row-title">{{ m.label }}</text><text class="checkout-row-description">{{ m.hint }}</text></view>
                <view class="checkout-radio" :class="{ 'checkout-radio--active': payment === m.id }" aria-hidden="true" />
              </view>
            </view>
          </view>

          <view class="checkout-section">
            <view class="checkout-section-heading"><text>{{ t.store.coReviewOrder }}</text></view>
            <view class="checkout-group checkout-fees">
              <template v-if="trialQuotePending">
                <view v-for="label in [t.store.coRowSubtotal, purchaseCopy.coPromoShort, t.store.coRowTrialOffset, trialDetailCopy.earlyRow]" :key="label" class="checkout-fee checkout-trial-fee"><text class="checkout-trial-fee__label">{{ label }}</text><view v-if="trialQuoteLoading" class="checkout-skeleton" aria-hidden="true" /><text v-else class="checkout-trial-fee__unknown">—</text></view>
              </template>
              <template v-else>
              <CheckoutRow :label="t.store.coRowSubtotal" :value="reviewMoney(shownPurchaseSubtotal, false, true, reviewPrecision)" class="checkout-fee" />
              <CheckoutRow v-if="shownTrialDiscounts.promo === null || shownTrialDiscounts.promo > 0" :label="shownTrialDiscounts.promo === null ? purchaseCopy.coPromoShort : trialCheckoutShown ? trialPromoRowLabel : promoRowLabel" :value="reviewMoney(shownTrialDiscounts.promo, true)" class="checkout-fee checkout-fee--discount" />
              <CheckoutRow v-if="shownTrialDiscounts.offset === null || shownTrialDiscounts.offset > 0" :label="t.store.coRowTrialOffset" :value="reviewMoney(shownTrialDiscounts.offset, true)" class="checkout-fee checkout-fee--discount" />
              <CheckoutRow v-if="shownTrialDiscounts.early === null || shownTrialDiscounts.early > 0" :label="trialCheckoutShown ? trialDetailCopy.earlyRow : trialCopy.earlyDiscountLabel" :value="reviewMoney(shownTrialDiscounts.early, true)" class="checkout-fee checkout-fee--discount" />
              <CheckoutRow v-if="hasVoucher" :label="t.voucher.checkoutRowLabel" :value="reviewMoney(voucherDiscount, true)" class="checkout-fee checkout-fee--discount" />
              <CheckoutRow v-if="hasTradein" :label="t.tradein.checkoutRowLabel" :value="reviewMoney(tradeinCredit, true, false, reviewPrecision)" class="checkout-fee checkout-fee--discount" />
              <CheckoutRow v-if="!trialCheckoutShown && isCard" :label="fmt(t.store.coRowCardFee, { rate: cardFeeRateLabel() })" :value="reviewMoney(cardFee)" class="checkout-fee" />
              <CheckoutRow v-else-if="!trialCheckoutShown && !remoteApiEnabled" :label="t.store.coRowNetworkFee" :value="t.store.coFeeFree" class="checkout-fee" />
              <CheckoutRow v-if="!trialCheckoutShown && !remoteApiEnabled" :label="t.store.coRowShipping" :value="t.store.coShippingValue" class="checkout-fee" />
              </template>
              <!-- While the original order's external payment is under way, this is the order's amount, not what that payment
                   charges (its total, fees included, lives on the payment itself). -->
              <view class="checkout-fee checkout-fee--total checkout-summary-total" :class="{ 'checkout-fee--noted': trialCheckoutShown }"><text>{{ originalExternalPaying ? t.promotion.total : shownTrialDueCeilingOnly ? purchaseCopy.dueCeiling : flowCopy.paymentTotal }}</text><view v-if="trialQuoteLoading" class="checkout-skeleton checkout-skeleton--total" aria-hidden="true" /><CheckoutAmount v-else :value="shownConfirmationTotal" :currency="shownTrialDueBelowCent ? 'USDT' : 'USD'" :precision="reviewPrecision" :below-cent="shownTrialDueBelowCent" /></view>
              <!-- The amounts above are the last confirmed quote while its refresh fails (R2/R3): one warning line, no button. -->
              <view v-if="trialUnavailablePrice && retainedTrialReviewQuote || trialPrincipalFromLastRead" class="checkout-fees-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
              <text v-if="trialCheckoutShown" class="checkout-fees-note">{{ trialCopy.voucherUnavailable }}</text>
            </view>
            <view v-if="trialCreditText" class="checkout-trial-credit" data-testid="checkout-trial-credit">
              <text>{{ trialCopy.afterPurchaseLabel }}</text>
              <text class="checkout-trial-credit-value">{{ trialCreditText }}</text>
            </view>
            <view v-if="tradeinPlacementText" class="checkout-note"><text>{{ tradeinPlacementText }}</text></view>
            <view v-if="checkoutCapacityBlocked && checkoutCapacityRefusal === 'purchase-conditions'" class="checkout-capacity-notice" data-testid="checkout-capacity-notice">
              <view class="checkout-capacity-actions">
                <NxButton variant="link" size="small" :label="t.store.coBrowseOtherDevices" @click="goStore"><text class="nx-after-chevron">{{ t.store.coBrowseOtherDevices }}</text></NxButton>
              </view>
            </view>
            <view v-if="checkoutFullSlots && !checkoutCapacityBlocked" class="checkout-note checkout-note--warning" role="status" data-testid="checkout-inventory-notice"><text>{{ slotsFullText }}</text></view>
            <view v-else-if="!remoteApiEnabled && capped" class="checkout-note checkout-note--warning"><text>{{ slotsFullText }}</text></view>
            <CheckoutLegal @navigate="openCheckoutLegal" />
          </view>
        </template>

        <!-- === pay-instructions === -->
        <view v-else-if="step === 'pay-instructions'" class="mx-4 nx-step-in">
          <CardPayment v-if="isCard" :amount="netPrice" @complete="goAwaiting" @cancel="goConfirm" />
          <ChainPayment v-else-if="activeSession" :session="activeSession" @complete="goAwaiting" @cancel="onChainCancel" @restart="onChainRestart" />
        </view>

        <!-- === awaiting === -->
        <view v-else-if="step === 'awaiting'" class="nx-glass-card mx-4 rounded-2xl text-center nx-step-in" :style="centerCardStyle">
          <view v-if="!remoteOrderFailure" class="mx-auto grid place-items-center nx-spin" :style="spinnerWrapStyle">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
          </view>
          <text class="block" :style="centerTitleStyle">{{ remoteOrderFailure ? t.tradein.errPurchaseFailed : t.store.coAwaiting }}</text>
          <text class="block" style="margin-top: var(--v5-space-1); font-size: 12px; color: var(--v5-ink-3); line-height: 1.4; padding: 0 8px">{{ remoteOrderFailure ? t.store.coRecoverOriginalOrder : remoteApiEnabled ? t.store.coAwaitingServer : isCard ? t.store.coAwaitingCard : t.store.coAwaitingChain }}</text>
          <view v-if="orderId" class="inline-flex items-center justify-center active:opacity-80" :style="doneBtnStyle" role="button" tabindex="0" style="margin-top: 14px" :aria-label="t.store.coTrackOrder" @click.stop="goTrack">
            <text class="nx-after-arrow">{{ t.store.coTrackOrder }}</text>
          </view>
        </view>

        <!-- === confirmed === -->
        <view v-else-if="step === 'confirmed'" class="nx-glass-card mx-4 rounded-2xl text-center relative overflow-hidden nx-pop-in" :style="centerCardStyle">
          <template v-if="firstOrderCelebrating">
            <view aria-hidden :style="celebrateGlowStyle" />
            <view class="relative">
              <view class="mx-auto grid place-items-center nx-pop-in" :style="medalStyle">
                <text style="font-size: 26px">🏅</text>
              </view>
              <text class="block" :style="centerTitleStyle" style="margin-top: var(--v5-space-3)">{{ t.store.firstOrderTitle }}</text>
              <text class="block" style="margin-top: var(--v5-space-1); font-size: 12px; color: var(--v5-ink-2); line-height: 1.4">{{ t.store.firstOrderBody }}</text>
              <!-- No server grants a first-hardware reward, so the achievement line stays in the local demo only. -->
              <view v-if="!remoteApiEnabled" class="inline-flex items-center justify-center" style="margin-top: var(--v5-space-2); gap: var(--v5-space-1); font-size: 12px; color: var(--v5-brand)">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.94 14.34 12 22l2.06-7.66L22 12l-7.94-2.34L12 2 9.94 9.66 2 12z" /></svg>
                <text>{{ t.store.firstOrderAchievement }}</text>
              </view>
            </view>
          </template>
          <template v-else>
            <view class="mx-auto grid place-items-center" :style="spinnerWrapStyle">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </view>
            <text class="block" :style="centerTitleStyle" style="color: var(--v5-brand)">{{ t.store.coPaymentConfirmed }}</text>
            <text class="block" style="margin-top: var(--v5-space-1); font-size: 12px; color: var(--v5-ink-3)">{{ t.store.coConfirmedSub }}</text>
          </template>
        </view>

        <!-- === activating === -->
        <view v-else-if="step === 'activating'" class="nx-glass-card mx-4 rounded-2xl text-center nx-step-in" :style="centerCardStyle">
          <view class="mx-auto grid place-items-center nx-spin" :style="spinnerWrapStyle">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
          </view>
          <text class="block" :style="centerTitleStyle">{{ t.store.coActivating }}</text>
          <text class="block" style="margin-top: var(--v5-space-1); font-size: 12px; color: var(--v5-ink-3)">{{ activatingSubText }}</text>
          <view class="mx-auto rounded-full overflow-hidden" style="margin-top: var(--v5-space-4); max-width: 200px; height: 6px; background: var(--v5-surface-2)">
            <view class="h-full nx-progress-fill" style="background: var(--v5-brand)" />
          </view>
          <view v-if="orderId" class="inline-flex items-center justify-center active:opacity-80" :style="doneBtnStyle" role="button" tabindex="0" style="margin-top: var(--v5-space-4)" :aria-label="t.store.coTrackOrder" @click.stop="goTrack">
            <text class="nx-after-arrow">{{ t.store.coTrackOrder }}</text>
          </view>
        </view>

        <!-- === live === -->
        <view v-else-if="step === 'live'" class="nx-glass-card mx-4 rounded-2xl text-center nx-pop-in" :style="liveCardStyle">
          <view class="mx-auto grid place-items-center" :style="liveSpinnerWrapStyle">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" /><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /></svg>
          </view>
          <text class="block" :style="liveTitleStyle">{{ completedOrderTitle }}</text>
          <text class="block" style="margin-top: var(--v5-space-1); font-size: 12px; color: var(--v5-ink-3); line-height: 1.45; padding: 0 4px">{{ orderPlacedBody }}</text>
          <view class="flex" style="margin-top: var(--v5-space-5); gap: var(--v5-space-2)">
            <view class="flex-1 grid place-items-center active:opacity-90" :style="trackBtnStyle" role="button" tabindex="0" :aria-label="t.store.coTrackOrder" @click.stop="goTrack">
              <text class="nx-after-arrow" @click.stop="goTrack">{{ t.store.coTrackOrder }}</text>
            </view>
            <view class="grid place-items-center active:opacity-80" :style="doneBtnStyle" role="button" tabindex="0" :aria-label="t.store.coDone" @click.stop="goStore">
              <text @click.stop="goStore">{{ t.store.coDone }}</text>
            </view>
          </view>
        </view>
      </template>
    </view>
    <NxSheet :open="purchasePolicyOpen" :title="policyCopy.entry" @close="purchasePolicyOpen=false">
      <view class="checkout-policy-body">
        <view v-if="policyHasDevice" class="checkout-policy-section"><text class="checkout-policy-title">{{ policyCopy.deviceScope }}{{ t.store.faq.refund.q }}</text><text>{{ t.store.faq.refund.a }}</text></view>
        <view v-for="section in [t.store.faq.location,t.store.faq.demand]" :key="section.q" class="checkout-policy-section"><text class="checkout-policy-title">{{ section.q }}</text><text>{{ section.a }}</text></view>
        <text class="checkout-policy-section">{{ policyCopy.review }}</text>
        <text v-if="promotionRoute && promotionCheckout?.hasRewardTerms" class="checkout-policy-section">{{ policyCopy.rewards }}</text>
        <view class="checkout-policy-links"><button class="checkout-policy-link" @click="navTo('/pages/onboarding/terms')"><text class="nx-after-chevron">{{ auditCopy.terms }}</text></button><button class="checkout-policy-link" @click="navTo('/pages/me/risk-disclosure')"><text class="nx-after-chevron">{{ t.me.riskRow }}</text></button></view>
      </view>
    </NxSheet>
    <template #pageFixed>
      <!-- The purchase result's exits (store or activity checkout): the one primary 查看设备 with any secondary exit as a
           tray text button (PRD purchase payment, line 49; 04 §4.0). The bar keeps its place, hidden and untouchable,
           until the presentation completes, so the result reserves its final height from the start. -->
      <view v-if="resultBar && (resultBar.exits.length || promotionBuyAgain)" class="checkout-sticky checkout-sticky--result checkout-result-tray nx-glass-bar" :class="{ 'is-waiting': !resultBar.done }">
        <NxButton v-if="promotionBuyAgain" data-testid="checkout-buy-again" variant="secondary" :label="(promotionRoute?.items.length ?? 0) > 1 ? flowCopy.buyBundleAgain : t.promotion.buyAgain" @click="promotionCheckout?.startNewPurchase()" />
        <NxButton v-for="exit in resultBar.exits" :key="exit.key" :variant="exit.primary ? 'primary' : 'secondary'" :label="exit.label" @click="exit.run()" />
      </view>
      <view v-if="promotionRoute && promotionCheckout?.footer" ref="promotionTray" class="checkout-sticky checkout-promotion-tray nx-glass-bar" :class="{ 'checkout-sticky--single': promotionCheckout.footer.amountless }">
        <!-- One note above the button: the bar's own block reason first, else the page's most pressing notice (decision ⑦). -->
        <text v-if="promotionCheckout.footer.note || promotionCheckout.trayNotice" id="checkout-promotion-tray-note" class="nx-tray-note w-full" role="status">{{ promotionCheckout.footer.note || promotionCheckout.trayNotice }}</text>
        <view v-if="!promotionCheckout.footer.amountless" class="checkout-sticky-copy nx-tray-copy"><CheckoutAmount class="checkout-total" :value="promotionCheckout.footer.amountValue" :currency="promotionCheckout.footer.currency" /><text class="checkout-product-meta">{{ flowCopy.paymentTotal }}</text></view>
        <!-- The button's name carries the total it pays (the amount beside it is not part of the button). -->
        <NxButton variant="primary" :disabled="promotionCheckout.footer.disabled" :aria-describedby="promotionCheckout.footer.note || promotionCheckout.trayNotice ? 'checkout-promotion-tray-note' : undefined" :label="promotionCheckout.footer.amountless || promotionCheckout.footer.note || promotionCheckout.footer.amountValue == null ? promotionCheckout.footer.label : promotionCheckout.footer.label + ' · ' + flowCopy.paymentTotal + ' ' + promotionCheckout.footer.amount" @click="promotionCheckout.footer.action"><text>{{ promotionCheckout.footer.label }}</text></NxButton>
      </view>
      <!-- The server allows the original keep payment to continue with its own key: that continuation is the page's one action (03 §3.5.2, 04 §4.0). -->
      <view v-if="promotionRoute ? promotionCheckout?.keepResumeAllowed : keepResumeAllowed" class="checkout-sticky checkout-sticky--single nx-glass-bar">
        <NxButton variant="primary" :disabled="tradein.state.kind === 'keep-recovery'" :label="purchaseRecoveryCopy(locale.code).resume" @click="promotionRoute ? promotionCheckout?.openKeepResume() : openKeepResume()" />
      </view>
      <!-- BUG-997: the unpaid original trade-in's one way on (03 §3.5.2, 04 §4.0). -->
      <view v-if="tradeinUnpaidView && !settledResultReplay" class="checkout-sticky checkout-sticky--single nx-glass-bar">
        <NxButton variant="primary" :busy="tradeinUnpaidView.busy" :label="purchaseRecoveryCopy(locale.code).resume" @click="resumeUnpaidTradein" />
      </view>
      <!-- The original purchase cannot be identified: payment stays blocked, the ways out are the orders list and support (04 §4.0 tray). -->
      <view v-if="(promotionRoute ? promotionCheckout?.keepRecoveryTarget && promotionCheckout.keepRecoveryReadError && !promotionCheckout.keepResumeAllowed : keepCheckoutTarget && keepCheckoutReadError && !keepResumeAllowed)" class="checkout-sticky checkout-sticky--exits nx-glass-bar">
        <NxButton variant="secondary" :label="t.tradein.recoveryContactSupport" :busy="recoverySupportOpening" @click="openRecoverySupport" />
        <NxButton variant="primary" :label="t.tradein.recoveryViewOrders" @click="navTo('/pages/store/orders')" />
      </view>
      <view v-if="!promotionRoute && (originalOrderReadDenied || originalCheckoutClosed || originalOrderNavigationFailed || pendingCreateTerms) && !paymentFlowBusy" class="checkout-sticky checkout-sticky--single nx-glass-bar">
        <NxButton v-if="originalOrderReadDenied || originalCheckoutClosed" variant="primary" :label="originalCheckoutClosed === 'missing' ? t.orders.title : t.store.coOpenOriginalOrder" @click="openClosedOriginal" />
        <NxButton v-else variant="primary" :label="originalOrderNavigationFailed ? t.store.coOpenOriginalOrder : t.store.coResubmitOrder" :disabled="!originalOrderNavigationFailed && !confirmedOrdinaryProduct" :busy="checkoutLeaving || serverOrderRecovery !== null" @click="retryOriginalCheckout" />
      </view>
      <!-- The decided trade-in's one way on (review T07, 04 §4.0). -->
      <view v-if="remoteTradeinRecoveryError && !settledResultReplay && tradeinRefusalView" class="checkout-sticky checkout-sticky--single nx-glass-bar">
        <NxButton variant="primary" :label="tradeinRefusalView.exitLabel" @click="tradeinRefusalView.exit()" />
      </view>
      <!-- The 409 result's one way on (04 §4.0): the original order, or support when its number is not confirmed. -->
      <view v-if="remoteTradeinRecoveryError && !settledResultReplay && !tradeinRefusalView && tradeinConflictView" class="checkout-sticky checkout-sticky--single nx-glass-bar">
        <NxButton v-if="tradeinInputConflict?.orderHref" variant="primary" :label="t.store.coOpenOriginalOrder" @click="navTo(tradeinInputConflict.orderHref)" />
        <!-- While the original is still being checked the page updates by itself, so support is a secondary way out, not the main action. -->
        <NxButton v-else :variant="tradeinConflictView.checking ? 'secondary' : 'primary'" :label="t.tradein.recoveryContactSupport" :busy="recoverySupportOpening" @click="openRecoverySupport" />
      </view>
      <!-- No tray while the original order's external payment is under way: nothing to do here, and its USD total would read
           as the external payment's total (P4 card on the page instead). -->
      <view v-if="!promotionRoute && !keepCheckoutTarget && !originalOrderReadDenied && !originalCheckoutClosed && !pendingCreateUnresolved && !pendingCreateTerms && !originalOrderNavigationFailed && !remoteTradeinRecoveryError && (product || trialOriginal) && (!trialQuoteScreenUnavailable || trialWaitLoading) && !receiptWriteFailure && !originalExternalPaying && (step === 'select-payment' || step === 'confirm')" class="checkout-sticky nx-glass-bar" :class="{ 'checkout-sticky--single': ownTrialOrderExit }">
        <!-- A balance payment still confirming has nothing to press (03 §3.5.2): the tray holds only its status line. -->
        <view v-if="trialProgressOnly" class="nx-tray-status checkout-tray-status" role="status"><text>{{ purchaseCopy.coConfirming }}</text></view>
        <template v-else>
          <template v-if="multiTrialCheckout">
            <view v-if="trialTrayWarning" class="nx-tray-note w-full checkout-tray-warning" role="status"><svg class="checkout-tray-warning__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></svg><text>{{ trialTrayWarning }}</text></view>
            <text v-if="trialTrayNote" class="nx-tray-note w-full checkout-tray-consequence" :role="trialTrayWarning ? undefined : 'status'">{{ trialTrayNote }}</text>
          </template>
          <text v-else-if="trayNotice || trialConversionMode" id="checkout-tray-note" class="nx-tray-note w-full" :role="trayNotice ? 'status' : undefined">{{ trayNotice || purchaseCopy.coTrialNotice }}</text>
          <!-- An unpaid full-price order for the device now on trial (R13): no total to pay here; the way on is the trial credit. -->
          <NxButton v-if="ownTrialOrderExit" variant="primary" :label="t.store.buyWithTrialCredit" @click="openOwnTrialPurchase"><text>{{ t.store.buyWithTrialCredit }}</text><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m12 5 7 7-7 7" /></svg></NxButton>
          <!-- A ceiling ("at most") reads label first, then the amount it caps; the plain total keeps the amount over its caption. -->
          <view v-if="!ownTrialOrderExit" class="checkout-sticky-copy nx-tray-copy"><text v-if="shownTrialDueCeilingOnly" class="checkout-product-meta checkout-product-meta--lead">{{ purchaseCopy.dueCeiling }}<text v-if="trialPreviousTotal" class="checkout-total-was">{{ trialPreviousTotal }}</text></text><view v-if="trialQuoteLoading || (trialWaitLoading && trialQuoteScreenUnavailable)" class="checkout-skeleton checkout-skeleton--tray" aria-hidden="true" /><CheckoutAmount v-else class="checkout-total" :value="shownConfirmationTotal" :currency="shownTrialDueBelowCent ? 'USDT' : 'USD'" :precision="reviewPrecision" :below-cent="shownTrialDueBelowCent" /><text v-if="!shownTrialDueCeilingOnly" class="checkout-product-meta">{{ flowCopy.paymentTotal }}<text v-if="trialPreviousTotal" class="checkout-total-was">{{ trialPreviousTotal }}</text></text></view>
          <NxButton v-if="!ownTrialOrderExit" variant="primary" :disabled="trayDisabled || quantitySwitching || reAddingTradein || paymentFlowBusy || checkoutLeaving" :busy="trayBusy || trialWaitLoading || checkoutWalletRefreshing || quantitySwitching || reAddingTradein || paymentFlowBusy || checkoutLeaving" :label="trayLabel" :aria-describedby="!multiTrialCheckout && (trayNotice || trialConversionMode) ? 'checkout-tray-note' : voucherPurchaseBlocked && voucherDeniedText ? 'checkout-voucher-denied' : undefined" @click="submitReview" />
        </template>
      </view>
      <!-- D1 (contract P2): back on a checkout whose unpaid original order can still be cancelled stops here and asks. Keeping is
           the quiet exit (back, Esc and H5 back all keep, the mask does not close it); cancelling is the explicit danger primary;
           focus opens on the title so Enter does not cancel (03 §3.5). It sits with the tray, outside the scrolling content,
           as order detail's dialogs do, so the tray can stay over the content under its mask. -->
      <NxNoticeDialog :open="leaveKeepOpen" icon="clock" tone="warning" :title="flowCopy.leaveKeepTitle" :body="purchasePaymentCopy(locale.code).keepOrderBody"
        :primary="flowCopy.cancelOrder" primary-tone="danger" :secondary="flowCopy.keepAndBack" focus-title @primary="leaveKeepCancel" @secondary="leaveKeepBack" />
      <!-- The original payment's read was refused (F01, R4): 继续付款 stays grey with the refusal as its reason under the body
           (03 §3.1); 稍后再说 stays the exit. -->
      <NxNoticeDialog :open="cancelBlockedOpen" icon="clock" :title="t.orders.cancelBlockedTitle" :body="t.orders.cancelBlockedBody"
        :primary="t.orders.paymentInProgressContinue" :secondary="t.orders.cancelBlockedOk" :disabled="!!cancelBlockedPaymentDenial"
        :primary-describedby="cancelBlockedDenialText ? 'checkout-cancel-blocked-denied' : undefined"
        @primary="resumeBlockedPayment" @secondary="cancelBlockedOpen = false">
        <view v-if="cancelBlockedDenialText" id="checkout-cancel-blocked-denied" class="checkout-notice-reason" role="status"><svg class="checkout-notice-reason__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg><text>{{ cancelBlockedDenialText }}</text></view>
      </NxNoticeDialog>
    </template>
    <NxSheet :open="!originalOrderReadDenied && checkoutLeaveError !== ''" :title="flowCopy.cancelFailed" @close="!checkoutLeaving && (checkoutLeaveError = '')"><view class="checkout-exit-error"><text>{{ checkoutLeaveError }}</text><NxButton v-if="!checkoutPaymentCommandDenial" :label="t.ui.retry" :busy="checkoutLeaving" @click="cancelCheckout(checkoutLeaveRetry)" /></view></NxSheet>
    <NxSheet :open="paymentBlocked !== ''" :title="flowCopy.cannotPay" @close="!checkoutLeaving && (paymentBlocked = '')"><view class="checkout-exit-error"><text>{{ paymentBlocked }}</text><NxButton :label="flowCopy.cancelOrder" :busy="checkoutLeaving" @click="cancelCheckout('cancel')" /></view></NxSheet>
  </AppChassis>
</template>

<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { useTrialClaimSheet } from "@/store/trial-claim-sheet";
import { formatAmount as formatPlainAmount, formatGroupedAmount } from "@/lib/amount-display";
import { formatCheckoutReviewAmount } from '@/lib/checkout-review-amount';
import { ref, reactive, shallowRef, nextTick, computed, watch, provide, onMounted, onUnmounted, getCurrentInstance, type CSSProperties } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import EmptyState from "@/components/empty-state.vue";
import NxSheet from "@/components/ui/nx-sheet.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import { purchasePaymentCopy } from "@/lib/purchase-payment-copy";
import { registerCheckoutPushGuard } from "@/lib/promotion-leave-guard";
import { useTrayHeight } from "@/composables/use-tray-height";
import CheckoutAmount from '@/components/checkout/CheckoutAmount.vue';
import CheckoutPaymentSheet from '@/components/checkout/CheckoutPaymentSheet.vue';
import CheckoutResult from '@/components/checkout/CheckoutResult.vue';
import CheckoutLegal from '@/components/checkout/CheckoutLegal.vue';
import CheckoutPaying from '@/components/checkout/CheckoutPaying.vue';
import { capacityOrderLine, capacityRecoveryNotice, checkoutCapacityPaidKey, checkoutCapacityUnreadableTargetKey, checkoutKeepResumeKey, describeCapacityOriginal, originalCapacityCheckoutHref, ownsCheckoutCapacityPaymentKey, showsCheckoutCapacityResumeKey, type CheckoutCapacityRecovery, type CheckoutKeepResume, type OwnsCheckoutCapacityPayment } from "@/components/checkout/checkout-keep-resume";
import { checkoutFlowCopy } from '@/lib/checkout-flow-copy';
import { advisorChatRoute, openOrderAdvisorChat } from '@/lib/advisor-chat-route';
import { useConversations } from '@/store/conversations';
import type { CreatedOrder, PaidOrderReceipt } from '@/api/order-api';
import { useAuditUiCopy } from "@/i18n/audit-ui";
import { onHide, onLoad, onShow, onUnload, onBackPress } from "@dcloudio/uni-app";
import { appDeviceOffline, documentReadVisible, foregroundReadAllowed } from "@/lib/foreground-read";
import PromotionCheckout from '@/components/promotion/promotion-checkout.vue';
import { orderTopupNetwork, trialExternalRequote, type OrderTopupNetwork } from '@/api/purchase-payment-api';
import { capacityPaymentKind, readCapacityPending } from '@/lib/capacity-command-recovery';
import { checkoutCreateBlock, checkoutQuoteBlock, validatePromotionItems, type PromotionItem } from '@/api/promotion-api';
import { takeNavigationParameters } from '@/lib/route';
import { promotionCheckoutHref,promotionStoreHref,voucherEntryContext,type VoucherEntryContext } from '@/lib/promotion-entry';
import AppChassis from "@/components/app-chassis.vue";
import CheckoutRow from "@/components/store/checkout-row.vue";
import ChainPayment from "@/components/store/chain-payment.vue";
import CardPayment from "@/components/store/card-payment.vue";
import { useT } from "@/i18n/use-t";
import { canSelectNewUsdtNetwork } from "@/lib/usdt-network-options";
import { commerceCopy } from '@/lib/commerce-review';
import { purchaseRecoveryCopy } from '@/lib/purchase-recovery-copy';
import { useLocaleStore } from "@/store/locale";
import { deviceName } from "@/lib/device-copy";
import { fmt } from "@/i18n/format";
import { cardFeeRateLabel, cardFeeUsd } from "@/store/deposits-core";
import { getProduct, type Product } from "@/mock/products";
import { computeTradeInCredit, DEFAULT_TRADEIN_CONFIG, getTradeinSourcePrice } from "@/mock/tradein-config";
import { isDeviceTaskBlocked } from "@/mock/eligibility";
import { getMonthsSince, tradeInEarlyWindowOk } from "@/store/product-phase";
import { useProductPhase } from "@/composables/use-product-phase";
import { voucherAppliesToSku } from "@/mock/vouchers";
import { useApp } from "@/store/app";
import { useOrders, type Order } from "@/store/orders";
import { useAuth } from "@/store/auth";
import { acquireAccountCommandKey, readAccountRow, writeAccountRow } from "@/store/account-scoped-storage";
import { readCheckoutOrderPointer, rememberCheckoutOrder, recoverCheckoutOrder, routeRecoveredCheckoutOrder, forgetCheckoutOrder, checkoutTradeinDue, readCheckoutTradein, finishCheckoutTradein, hasKnownCheckoutTradeinStatus, type CheckoutTradeinRecovery } from "@/lib/checkout-order-recovery";
import { checkoutCreateRequest, confirmedOrderAmountUsdt, readCheckoutCreate, rememberCheckoutCreate, forgetCheckoutCreate, completeFailedCheckoutCreate, type PendingCheckoutCreate } from '@/lib/checkout-create-recovery';
import { orderPaymentRejection, orderTrialConversionRequired, trialConversionReviewHref, tradeinPaymentRejection, tradeinRejectionKey, tradeinRejectionToast, TRADEIN_RUNTIME_RECOVERING } from '@/lib/order-payment-rejection';
import { CheckoutRouteFence, type CheckoutRouteScope } from "@/lib/checkout-route-fence";
import { postMoneyBill, postReceiptOnce, postReceiptOnly, reportStuckFunds, type ReceiptDraft } from "@/lib/money-receipt";
import { useVoucher } from "@/store/voucher";
import { useTradeinSheet } from "@/store/tradein-sheet";
import type { PurchaseEligibilitySnapshot } from "@/api/purchase-eligibility-api";
import { isLegacyTrialEligibilityRefusal, trialReservesSlotNow, useFreeTrial } from "@/store/free-trial";
import { useTrialCheckout } from "@/store/trial-checkout";
import { trialOrderResultKey, trialRefusalResultKey, useTrialPurchaseResult } from "@/store/trial-purchase-result";
import { trialOptionReadFailed, useTrialPurchaseOptions } from "@/store/trial-purchase-options";
import { useTrialLifecycleCopy } from "@/i18n/trial-lifecycle";
import { useTrialPurchaseCopy } from "@/i18n/trial-purchase";
import { useTrialDetailCopy } from "@/i18n/trial-detail";
import { useTrialConfig, computeDiscountedPrice, computeTrialOffset, formatTrialDiscountPercent, resolveTrialCheckoutProductId, resolveTrialDeviceName } from "@/store/trial-config";
import { resolveTrialAt, accruedShadow } from "@/store/trial-boundary";
import { mockServerNow } from "@/store/server-time";
import { useDeviceEligibility } from "@/composables/use-device-eligibility";
import { usePurchaseGate } from "@/composables/use-purchase-gate";
import SubPageHeader from "@/components/sub-page-header.vue";
import { useProductImage } from "@/composables/use-product-image";
import { navReplace, navReset, navBack, navTo } from "@/lib/route";
import { clearTrialTopup, originalTrialCheckoutHref, readTrialTopup, rememberTrialTopup } from "@/lib/trial-topup-return";
import type { DeviceKind } from "@/store/types";
import { confirm, toast, useUI } from "@/store/ui";
import { useDeviceSlotReplacementCopy } from "@/i18n/device-slot-replacement";
import { onlyControllableSlotsAreGiftTrials } from "@/composables/use-fleet-slots";
import { isGiftTrialDevice } from "@/lib/device-slot-policy";
import { confirmInventoryPlacement, inventoryPlacementNotice } from "@/lib/inventory-placement-confirm";
import { apiRuntimeConfig, deviceE3Api, orderApi, purchaseEligibilityApi, remoteApiEnabled } from "@/api/runtime";
import { ApiError, asApiError, isAmbiguousEnvelopeOutcome, isApiRefusal, isRobotOperationForbidden } from "@/api/errors";
import { executeSelectedPurchase } from "@/lib/selected-purchase-payment";
import { executePaymentWithPassword } from "@/lib/authorized-payment";
import { discoverOrderPayment, purchaseWalletBalanceKnown, hasTradeinPurchaseIntent, orderPaymentReadDenial, pendingOrderPayment, markTradeinPurchaseExpired, onPurchaseRecordReleased, prepareTradeinPaymentRecovery, originalPurchaseReadDenied, recoverOrderPaymentRead, recoverOriginalPurchaseRead, recoverTrialPurchaseCommandRead, readTrialPurchasePayment, refreshPendingPayments, refusedPurchasePayment, resumeTrialPurchasePayment, showTerminalTrialPurchasePayment, trialExternalCreatePending, trialPurchaseCommandDenial, type PurchasePaymentReadDenial, type QuoteSheetAnswer, unfinishedOrderPayment, usePurchasePayment } from "@/store/purchase-payment";
import { paidOrderReceipt } from "@/api/order-api";
import { isCanonicalPaidOrder } from "@/api/order-readback";
import { parseTrialConvertReceipt, trialPriceChanged as trialPriceRefused, type TrialAuthorityState, type TrialConversionQuote, type TrialOriginalPurchase, type TrialPurchaseOption } from "@/api/trial-api";
import { trialDeviceNeedsReselection, trialPurchaseReasonMessage, trialPurchaseLimitRefused } from "@/lib/trial-purchase-reason";
import { paymentAccessReady, paymentReadFailure, usePaymentPassword, walletPaymentAccess, type PaymentAccess } from "@/store/payment-password";
import type { PurchasePaymentIntent } from "@/api/purchase-payment-api";
import { formatTrialDiscountCap, hasTrialDiscountTerms, trialDiscountDisplay, trialDiscountTerms } from "@/lib/trial-discount-display";
import { landingCopy } from "@/i18n/promotion-landing";
import { purchasePrincipalUsdt } from "@/api/device-e3-api";
import { beginOrderAction, clearOrderAction, markOrderActionPaid, readOrderAction } from "@/lib/order-command-fence";
import { paymentCommandRetryNotBefore, readPaymentCommand, type PaymentCommandReceipt } from "@/api/payment-command-api";
import { apiClient } from "@/api/runtime";
import { parseCanonicalTradeinResult } from "@/api/device-e3-api";
import type { CanonicalCapacityKeepResult, CanonicalTradeinEligibility, CanonicalTradeinQuote, CanonicalTradeinResult } from "@/api/device-e3-api";
import { monthlyQuotaExhausted, resolvePurchaseEligibilityMessage } from "@/lib/purchase-eligibility-copy";
import { completeVerifiedMutation, RemoteCapacityGate, StableCommandKey } from "@/domain/e20-capacity-coordinator";
import { resolveTradeinCheckoutPreflight } from "@/domain/tradein-checkout-preflight";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { productCatalogLanguageReadFailed, productCatalogPresentation, productCatalogState, refreshProductCatalog, settleProductCatalogRefresh } from "@/store/product-catalog";
import { serverTagline } from "@/lib/product-copy";
import { productDisplayName } from "@/lib/product-display-name";
import { ensureServerProductPhase, refreshServerProductPhase } from "@/store/server-product-phase";
import { isProductAvailable, productHasStock, productOutOfStock } from "@/store/product-availability";
import { usePendingCheckout } from "@/store/pending-checkout";
import { formatCountdown, PENDING_CHECKOUT_WINDOW_MIN, reconcileInvoiceQuote, type PendingCheckoutMethod, type PendingCheckoutSession } from "@/store/pending-checkout-core";
import { uiLocale, type LocaleCode } from "@/i18n";
import { useDialogBackHeld } from "@/composables/use-dialog-a11y";
// #ifdef H5
import { hasOpenDialog, registerBrowserPageBack } from "@/composables/use-dialog-a11y";
// #endif

// cap applies to ACTIVE slots, not inventory (source Sprint #146-1).

type Step =
  | "select-payment"
  | "confirm"
  | "pay-instructions"
  | "awaiting"
  | "confirmed"
  | "activating"
  | "live";

interface PaymentMethod {
  id: string;
  label: string;
  hint: string;
  iconPath: string;
  iconPath2?: string;
}

const t = useT();
function formatAmount(value: Parameters<typeof formatPlainAmount>[0]): string {
  return formatGroupedAmount(value);
}
const locale = useLocaleStore();
const flowCopy = computed(() => checkoutFlowCopy(locale.code));
const leaveKeepOpen = ref(false);
const cancelBlockedOpen = ref(false);
const cancelBlockedPayment = shallowRef<{ orderNo: string; summary: string } | null>(null);
let checkoutBackApproved = false;
type CheckoutLeaveIntent = 'resume-cancel' | 'cancel' | 'confirmed-leave';
let checkoutLeaveRetry: CheckoutLeaveIntent = 'cancel';
const createdCheckoutOrder = ref<CreatedOrder | null>(null);
const originalCheckoutClosed = ref<'expired' | 'cancelled' | 'missing' | null>(null);
const originalCheckoutClosedTitle = computed(() => {
  switch (originalCheckoutClosed.value) {
    case 'expired': return t.value.orders.statusExpired;
    case 'cancelled': return t.value.orders.cancelStatus;
    case 'missing': return t.value.orders.notFound;
    default: return '';
  }
});
const failedKnownOrderNo = ref<string | null>(null);
const pendingCheckoutCreate = ref<PendingCheckoutCreate | null>(null);
const pendingCreatePointer = ref<ReturnType<typeof readCheckoutOrderPointer>>(null);
const pendingCreateReadDenial = shallowRef<{ key: string; cause: unknown }>();
const currentCreateKey = () => pendingCheckoutCreate.value?.request.idempotencyKey ?? pendingCreatePointer.value?.commandKey;
const pendingCreateDenied = computed(() => pendingCreateReadDenial.value?.key === currentCreateKey()
  ? pendingCreateReadDenial.value?.cause : undefined);
const checkoutPaymentCommandDenial = shallowRef<{ orderNo: string; key: string; cause: unknown }>();
const checkoutPaymentCommandPending = shallowRef<{ orderNo: string; key: string }>();
const checkoutPaymentCommandReading = ref(false);
const checkoutPaymentCommandBlocked = computed(() => !!(checkoutPaymentCommandDenial.value || checkoutPaymentCommandPending.value));
const originalOrderReadDenied = computed(() => orders.remoteListDenied
  && Boolean(createdCheckoutOrder.value || pendingCreatePointer.value) && !settledResultReplay.value);
const originalOrderDenialMessage = computed(() => originalOrderReadDenied.value
  ? geoPolicyUserMessage(orders.remoteListDenial, t.value.geoPolicy) || t.value.rewards.readDenied : "");

const confirmedMissingCreateKey = ref<string | null>(null);
const pendingCreateFound = ref(false);
const pendingCreateReplayBusy = ref(false);
const pendingCreateUnresolved = computed(() => !createdCheckoutOrder.value
  && (!!pendingCreatePointer.value || (!!pendingCheckoutCreate.value
    && pendingCheckoutCreate.value.request.idempotencyKey !== confirmedMissingCreateKey.value)));
const canResubmitPendingCreate = computed(() => !createdCheckoutOrder.value && !!pendingCheckoutCreate.value
  && confirmedMissingCreateKey.value === pendingCheckoutCreate.value.request.idempotencyKey && catalogStatus.value === 'error');
const pendingCreateTerms = computed(() => {
  const pending = pendingCheckoutCreate.value;
  if (!pending || (!canResubmitPendingCreate.value && !pendingCreateReplayBusy.value)) return null;
  const { productNo, quantity, voucherId } = pending.request;
  const productName = productDisplayName(productNo, t.value.headerTitles.storeProduct, pending.productName);
  const voucherName = voucherId ? (typeof pending.voucherName === 'string' && pending.voucherName)
    || voucher.catalog.find(offer => offer.id === voucherId)?.name : t.value.promotion.noVoucher;
  return {
    amount: pending.amount,
    product: productName,
    quantity: String(quantity),
    voucher: voucherName || String(voucherId),
    voucherCode: !voucherName,
  };
});
const pendingCreateTitle = computed(() => originalOrderNavigationFailed.value ? t.value.store.coOriginalOrderOpenFailed
  : canResubmitPendingCreate.value ? t.value.store.coPendingCreateNotFound : t.value.store.coPendingCreateTitle);
const pendingCreateDescription = computed(() => originalOrderNavigationFailed.value
  ? (pendingCreateFound.value ? t.value.store.coPendingCreateFound : t.value.store.coOriginalOrderOpenHint)
  : pendingCreateDenied.value ? geoPolicyUserMessage(pendingCreateDenied.value, t.value.geoPolicy) || t.value.rewards.readDenied
    : (canResubmitPendingCreate.value ? t.value.store.coResubmitOrderHint : t.value.store.coPendingCreateChecking));
// A definitive server refusal of this payment: shown with its reason and a cancel-order exit.
const paymentBlocked = ref('');
const hasOriginalCheckout = computed(() => !!createdCheckoutOrder.value || !!pendingCheckoutCreate.value || !!pendingCreatePointer.value);
const purchasePolicyOpen = ref(false);
function openCheckoutLegal(kind: 'aftersales' | 'terms') {
  if (kind === 'aftersales') purchasePolicyOpen.value = true;
  else navTo('/pages/onboarding/terms');
}
// Reuse the published store FAQ verbatim; this sheet introduces no refund or
// warranty promises. Reward-specific recovery terms remain in PromotionTerms.
const policyCopy = computed(() => ({
  zh: { entry:'购买、退款与售后说明', deviceScope:'设备商品（不含 Cloud Share）：', review:'付款前请阅读服务条款和风险提示书，确认所选商品的购买与售后条件。', rewards:'活动奖励的退款与回收条件，请查看结算页的「活动说明」。' },
  en: { entry:'Purchase, refund and after-sales information', deviceScope:'Devices (excluding Cloud Share): ', review:'Before paying, read the terms of service and risk disclosure, and confirm the purchase and after-sales conditions for your selected products.', rewards:'See the offer terms on checkout for reward refund and recovery conditions.' },
  vi: { entry:'Mua hàng, hoàn tiền và hậu mãi', deviceScope:'Thiết bị (không gồm Cloud Share): ', review:'Trước khi thanh toán, vui lòng đọc Điều khoản dịch vụ và Công bố rủi ro, đồng thời xác nhận điều kiện mua hàng, hậu mãi của sản phẩm đã chọn.', rewards:'Xem điều khoản ưu đãi tại trang thanh toán để biết cách xử lý và thu hồi phần thưởng khi hoàn tiền.' },
  id: { entry:'Info pembelian, pengembalian dana, dan purnajual', deviceScope:'Perangkat (tidak termasuk Cloud Share): ', review:'Sebelum membayar, baca ketentuan layanan dan pengungkapan risiko, serta pastikan syarat pembelian dan purnajual produk yang Anda pilih.', rewards:'Lihat ketentuan promo di halaman checkout untuk syarat pengembalian dana dan penarikan kembali hadiah.' },
  ms: { entry:'Maklumat pembelian, bayaran balik dan selepas jualan', deviceScope:'Peranti (tidak termasuk Cloud Share): ', review:'Sebelum membayar, baca terma perkhidmatan dan pendedahan risiko, dan sahkan syarat pembelian serta selepas jualan bagi produk yang dipilih.', rewards:'Lihat terma tawaran di halaman pembayaran untuk syarat bayaran balik dan penarikan balik ganjaran.' },
  fil: { entry:'Impormasyon sa pagbili, refund at after-sales', deviceScope:'Device (hindi kasama ang Cloud Share): ', review:'Bago magbayad, basahin ang tuntunin ng serbisyo at paalala sa panganib, at kumpirmahin ang kondisyon sa pagbili at after-sales ng mga napili mong produkto.', rewards:'Tingnan ang terms ng offer sa checkout para sa kondisyon ng refund at pagbawi ng reward.' },
  ru: { entry:'Покупка, возврат и обслуживание', deviceScope:'Устройства (кроме Cloud Share): ', review:'Перед оплатой прочитайте условия использования и информацию о рисках и проверьте условия покупки и обслуживания для выбранных товаров.', rewards:'Условия возврата и отзыва наград — в «Условиях акции» при оформлении.' },
  kk: { entry:'Сатып алу, ақшаны қайтару және сатудан кейінгі қызмет туралы', deviceScope:'Құрылғылар (Cloud Share-ден басқа): ', review:'Төлемес бұрын қызмет шарттары мен тәуекелдер туралы ақпаратты оқып, таңдалған тауарларды сатып алу және сатудан кейінгі қызмет шарттарын растаңыз.', rewards:'Сыйақыны қайтару және кері алу шарттарын рәсімдеу бетіндегі акция шарттарынан қараңыз.' },
  uz: { entry:'Xarid, pul qaytarish va xariddan keyingi xizmat haqida', deviceScope:'Qurilmalar (Cloud Sharedan tashqari): ', review:'Toʻlashdan oldin xizmat shartlari va xatarlar haqidagi maʼlumotni oʻqing hamda tanlangan mahsulotlarning xarid va xariddan keyingi xizmat shartlarini tasdiqlang.', rewards:'Mukofotlarni qaytarish va qaytarib olish shartlarini toʻlov sahifasidagi aksiya shartlarida koʻring.' },
})[uiLocale(locale.code)]);
const reviewCopy = computed(()=>commerceCopy(locale.code));
const legalCopy = computed(() => ({
  zh: { before: '支付前请阅读', join: '及', end: '。' },
  en: { before: 'Before paying, review ', join: ' and ', end: '.' },
  vi: { before: 'Trước khi thanh toán, hãy đọc ', join: ' và ', end: '.' },
  id: { before: 'Sebelum membayar, baca ', join: ' dan ', end: '.' },
  ms: { before: 'Sebelum membayar, semak ', join: ' dan ', end: '.' },
  fil: { before: 'Bago magbayad, basahin ang ', join: ' at ', end: '.' },
  ru: { before: 'Перед оплатой прочитайте: ', join: ' и ', end: '.' },
  kk: { before: 'Төлемес бұрын оқыңыз: ', join: ' және ', end: '.' },
  uz: { before: 'Toʻlashdan oldin oʻqing: ', join: ' va ', end: '.' },
})[uiLocale(locale.code)]);
const app = useApp();
const promotionRoute=ref<({activityId:string;items:PromotionItem[];orderNo?:string;fromBundle?:boolean;topupNetwork?:OrderTopupNetwork}&VoucherEntryContext)|null>(null);
const keepCheckoutRecovery = shallowRef<(CheckoutCapacityRecovery & { accountKey: string }) | null>(null);
const keepCheckoutTarget = computed(() => keepCheckoutRecovery.value?.target ?? null);
const capacityUnreadableTarget = shallowRef<string | null>(null);
provide(checkoutCapacityUnreadableTargetKey, capacityUnreadableTarget);
const keepCheckoutReadError = computed(() => keepCheckoutRecovery.value?.commandKey === null || (
  keepCheckoutTarget.value !== null && keepCheckoutTarget.value === capacityUnreadableTarget.value
));
const keepRecoveryProduct = computed(() => {
  const original = keepCheckoutRecovery.value;
  return original?.accountKey === app.accountKey && original.operation && !keepCheckoutReadError.value
    ? { productName: original.productName, payableUsdt: original.payableUsdt }
    : null;
});
const keepRecoveryOperation = computed(() => keepCheckoutRecovery.value?.operation ?? null);
const checkoutKeepResume = shallowRef<CheckoutKeepResume | null>(null);
provide(checkoutKeepResumeKey, checkoutKeepResume);
const keepResumeAllowed = computed(() => {
  const resume = checkoutKeepResume.value;
  const recovery = keepCheckoutRecovery.value;
  return !!resume && recovery?.accountKey === app.accountKey
    && resume.target === recovery.target && resume.commandKey === recovery.commandKey && resume.operation === recovery.operation;
});
const keepRecoveryNotice = computed(() => capacityRecoveryNotice(t.value, keepCheckoutReadError.value, keepRecoveryOperation.value, keepResumeAllowed.value));
const promotionCheckout=ref<InstanceType<typeof PromotionCheckout>|null>(null);
const promotionCheckoutRevision = ref(0);
// The bundle / activity tray as rendered, which the review content clears (04 §4.0).
const promotionTray=ref<unknown>(null);
const promotionTrayHeight=useTrayHeight(promotionTray, '.checkout-promotion-tray', () => [locale.code, promotionCheckout.value?.footer?.label,
  promotionCheckout.value?.footer?.note, promotionCheckout.value?.trayNotice, promotionCheckout.value?.footer?.amount, promotionCheckout.value?.footer?.amountless]);
const storeResult=ref<InstanceType<typeof CheckoutResult>|null>(null);
const resultBar=computed(()=>promotionRoute.value?promotionCheckout.value?.resultView:storeResult.value);
const promotionBuyAgain=computed(()=>!!promotionRoute.value&&promotionCheckout.value?.resultBuyAgain===true);
const checkoutResultVisible = computed(() => promotionRoute.value ? promotionCheckout.value?.resultVisible === true : remoteApiEnabled && settledResultReplay.value);
const policyHasDevice=computed(()=>promotionRoute.value ? promotionCheckout.value?.hasDevicePolicy===true : !!product.value&&product.value.productType!=='SHARE');
// An open payment layer registers its own back handler on this page; checkout leaves that press to it. So does any
// other dialog on the page (the trade-in recovery sheet, the policy sheet): back closes it first, the next press leaves.
const dialogHoldsBack = useDialogBackHeld();
onBackPress(options => { if (options.from === 'navigateBack') return false; if (!purchasePayment.state.open && !dialogHoldsBack(options)) requestCheckoutBack(); return true; });
const auth = useAuth();
const orders = useOrders();
const voucher = useVoucher();

// wallet icon path (lucide Wallet), credit-card path
// 本地付款选项和原单标签使用同一份方式定义。
const WALLET_PATH = "M21 12V7H5a2 2 0 0 1 0-4h14v4";
const WALLET_PATH2 = "M3 5v14a2 2 0 0 0 2 2h16v-5";
const ALL_PAYMENT_METHODS = computed<PaymentMethod[]>(() => {
  if (remoteApiEnabled) return [{
    id: "nexgrid-wallet",
    label: t.value.wallet.title,
    hint: walletBalanceHint.value,
    iconPath: WALLET_PATH,
    iconPath2: WALLET_PATH2,
  }];
  const methods: PaymentMethod[] = [
    { id: "usdt-trc20", label: "USDT (TRC20)", hint: t.value.store.coHintTrc20, iconPath: WALLET_PATH, iconPath2: WALLET_PATH2 },
    { id: "usdt-bep20", label: "USDT (BEP20)", hint: t.value.store.coHintBep20, iconPath: WALLET_PATH, iconPath2: WALLET_PATH2 },
    { id: "usdt-erc20", label: "USDT (ERC20)", hint: t.value.store.coHintErc20, iconPath: WALLET_PATH, iconPath2: WALLET_PATH2 },
  ];
  // The current hosted card vault emits mock tokens. Keep Card strictly inside
  // the isolated frontend mock; production cannot advertise a route the server
  // intentionally rejects.
  if (!remoteApiEnabled) methods.push({ id: "card", label: "Card",
    hint: fmt(t.value.store.coCardHint, { rate: cardFeeRateLabel() }),
    iconPath: "M2 5h20a0 0 0 0 1 0 0v14a0 0 0 0 1 0 0H2a0 0 0 0 1 0 0V5a0 0 0 0 1 0 0z M2 10h20" });
  return methods;
});
const PAYMENT_METHODS = computed(() => ALL_PAYMENT_METHODS.value.filter((method) => canSelectNewUsdtNetwork(method.id)));

const tradein = useTradeinSheet();
const auditCopy = useAuditUiCopy(), tradeinAvailable = ref(false);
// 上架节奏门判定与商城正门同源(含 demo pin)。
const phase = useProductPhase();

// ─── 待支付会话(链上付款的「发票」)───────────────────────────────────────
// 进扫码步开票(金额 / 地址 / 截止冻结),用户离开再回来仍是同一笔;到点作废。
// 本页只持有「正在展示的那张」;持久与账号隔离在 store。
const pending = usePendingCheckout();
const activeSession = ref<PendingCheckoutSession | null>(null);
let resumeSessionId: string | null = null;
// 页面卸载后禁止任何「等弹框回来再动状态」的路径继续执行(弹框是全局层,页面死了它还活着)。
let pageAlive = true;
let dialogsOpen = 0;
// 本页开的确认框都带这个 owner:卸载 / 换号时只收自己的,不碰别人排队中的框。
const dialogOwner = `checkout:${mintDialogOwner()}`;
function mintDialogOwner(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const productId = ref("");
const checkoutRouteFence = new CheckoutRouteFence();
let purchaseEligibilityRequestSequence = 0;
let activeCheckoutLoad: CheckoutRouteScope | null = null;
let checkoutRouteInitialized = false;
const checkoutRouteLoaded = ref(false);
const ordinaryCheckoutInitialized = ref(false);
const serverOrderRecovery = shallowRef<{ key: string; promise: Promise<boolean> } | null>(null);
const originalOrderNavigationFailed = ref(false);
const capacityPaymentOwner = computed(() => {
  if (!remoteApiEnabled) return null;
  const route = promotionRoute.value;
  const promotion = promotionCheckout.value;
  const ordinary = keepCheckoutRecovery.value;
  const recovery = route ? promotion?.keepRecovery : ordinary?.accountKey === app.accountKey ? ordinary : null;
  if (recovery?.operation) return recovery;
  // The floating host can mount before onLoad resolves the checkout target.
  const routeLoaded = checkoutRouteLoaded.value;
  const resolvingOriginal = route ? !route.orderNo && (!promotion || promotion.resolvingOriginalCapacity) : !!serverOrderRecovery.value;
  if (routeLoaded && !resolvingOriginal) return null;
  try {
    const saved = readCapacityPending(app.accountKey);
    if (!saved || refusedPurchasePayment(app.accountKey, saved.key)) return null;
    const target = saved.quote ? saved.quote.targetProductNo : saved.targetProductNo;
    const matches = !routeLoaded || (route ? route.items.some(item => item.productNo === target) : productId.value === target);
    return matches ? { operation: saved.operation, commandKey: saved.key } : null;
  } catch { return null; }
});
const ownsCheckoutCapacityPayment: OwnsCheckoutCapacityPayment = row => {
  const owner = capacityPaymentOwner.value;
  return !!owner && row.commandKey === owner.commandKey && row.kind === capacityPaymentKind(owner.operation);
};
provide(ownsCheckoutCapacityPaymentKey, ownsCheckoutCapacityPayment);
provide(showsCheckoutCapacityResumeKey, row => {
  const resume = checkoutKeepResume.value;
  const shown = promotionRoute.value ? promotionCheckout.value?.keepResumeAllowed : keepResumeAllowed.value;
  return !!resume && !!shown && row.commandKey === resume.commandKey && row.kind === capacityPaymentKind(resume.operation);
});
const checkoutPurchaseChecking = computed(() => remoteApiEnabled && !createdCheckoutOrder.value
  && (serverOrderRecovery.value !== null || (!ordinaryCheckoutInitialized.value && !originalOrderNavigationFailed.value)));
type PurchaseEligibilityResult = "eligible" | "ineligible" | "outOfStock" | "productUnavailable" | "unavailable" | "stale";
type CheckoutLoadMode = "entry" | "read-only";
const checkoutStockRefused = ref<boolean | null>(null);
const eligibilityCatalogUnconfirmed = ref(false);
const recoveredCreateRefusal = ref(false);
const foregroundEligibilityBlocked = ref(false);
watch(productId, () => {
  checkoutStockRefused.value = null;
  eligibilityCatalogUnconfirmed.value = false;
  recoveredCreateRefusal.value = false;
  foregroundEligibilityBlocked.value = false;
});
const trialCheckoutSource = ref(false);
const trialTopupId = ref<string | null>(null);
const trialTopupWalletReady = ref(false);
let trialResumeNo: string | undefined;
let trialRefusalNo: string | undefined;
const trialPaymentNo = ref<string>();
const hasRoutedTrialIdentity = () => !!(trialResumeNo || trialRefusalNo || trialPaymentNo.value);
let handledTrialRefusalNo: string | undefined;
const remotePurchaseEligibility = ref<PurchaseEligibilitySnapshot | null>(null);
const remotePurchaseEligibilityStatus = ref<"idle" | "loading" | "ready" | "error" | "unavailable">("idle");
const checkoutWalletRefreshing = ref(false);
let checkoutWalletRefreshSequence = 0;
// The wallet payment row must state the server-confirmed available USDT before
// the user continues, with the same readability rule the wallet page uses
// (a receipt-only balance stays readable). Server re-validates at submit.
const checkoutWalletReadable = computed(() => !remoteApiEnabled || purchaseWalletBalanceKnown());
const walletBalanceHint = computed(() => {
  if (!remoteApiEnabled) return "";
  // A refused wallet read is a result, not a refresh that will come back by itself (R4).
  const walletAccess = app.remoteWalletAccess;
  if (!checkoutWalletReadable.value && walletAccess.status === "denied") {
    return geoPolicyUserMessage(walletAccess.cause, t.value.geoPolicy) || t.value.rewards.readDenied;
  }
  if (!checkoutWalletReadable.value) {
    return checkoutWalletRefreshing.value || app.remoteFleetStatus === "idle" || app.remoteFleetStatus === "loading"
      ? t.value.help.loadingMore : t.value.wallet.fundsUnavailableTitle;
  }
  return `${t.value.wallet.usdtBalance} · ${formatAmount(app.user.usdtBalance)}`;
});

function checkoutRouteIdentity() {
  const account = captureAccountScope();
  return { accountKey: account.accountKey, accountEpoch: account.epoch, productNo: productId.value };
}

function beginCheckoutRoute(): CheckoutRouteScope {
  ordinaryCheckoutInitialized.value = false;
  return checkoutRouteFence.begin(checkoutRouteIdentity());
}

function captureCheckoutRoute(): CheckoutRouteScope {
  return checkoutRouteFence.capture(checkoutRouteIdentity());
}

function invalidateCheckoutRoute(keepOrdinaryInitialization = false): void {
  checkoutRouteFence.invalidate();
  pendingAutomaticVoucher.value = null;
  legacyTrialResultOwner.value = null;
  trialPaymentState.value = null;
  trialPaymentSnapshot.value = null;
  trialPaymentPrincipalRead.value = null;
  activeCheckoutLoad = null;
  serverOrderRecovery.value = null;
  if (!keepOrdinaryInitialization) ordinaryCheckoutInitialized.value = false;
  remoteTradeinRecoveryBusy.value = false;
}

function isCurrentCheckoutRoute(scope: CheckoutRouteScope): boolean {
  return pageAlive
    && pageVisible
    && checkoutRouteFence.isCurrent(scope, checkoutRouteIdentity());
}

function isForegroundCheckoutRoute(scope: CheckoutRouteScope): boolean {
  return isCurrentCheckoutRoute(scope) && foregroundReadAllowed();
}

const checkoutCatalogCheckFailed = ref(false);
const remotePurchaseEligibilityAccess = shallowRef<PaymentAccess>({ status: "pending" });
async function settleCheckoutCatalogRefresh(scope: CheckoutRouteScope, read: Promise<boolean>): Promise<boolean> {
  const ready = await settleProductCatalogRefresh(read, { requireFresh: true });
  if (isCurrentCheckoutRoute(scope)) {
    checkoutCatalogCheckFailed.value = !ready && productCatalogLanguageReadFailed.value;
  }
  return ready;
}

function clearRemotePurchaseEligibility(): void {
  purchaseEligibilityRequestSequence += 1;
  eligibilityCatalogUnconfirmed.value = false;
  recoveredCreateRefusal.value = false;
  foregroundEligibilityBlocked.value = false;
  remotePurchaseEligibility.value = null;
  remotePurchaseEligibilityStatus.value = "idle";
  remotePurchaseEligibilityAccess.value = { status: "pending" };
}

async function refreshCheckoutWallet(): Promise<void> {
  if (!remoteApiEnabled) return;
  const request = app.captureRemoteAccountRequest();
  const sequence = ++checkoutWalletRefreshSequence;
  checkoutWalletRefreshing.value = true;
  try {
    const ready = await app.refreshRemoteFleet(request);
    if (sequence === checkoutWalletRefreshSequence && trialTopupId.value) trialTopupWalletReady.value = ready;
  } finally {
    if (sequence === checkoutWalletRefreshSequence) checkoutWalletRefreshing.value = false;
  }
}

/** A stale response is not a denial and must not drive a navigation or mutation. */
async function refreshPurchaseEligibility(scope = captureCheckoutRoute(), refreshCatalogOnMissing = true, recoverDenied = false): Promise<PurchaseEligibilityResult> {
  if (!remoteApiEnabled) return purchaseGate.value.blocked ? "ineligible" : "eligible";
  const previous = remotePurchaseEligibilityAccess.value;
  if (previous.status === "denied" && !recoverDenied || Date.now() < purchaseEligibilityApi.readCooldownUntil(scope.productNo))
    return "unavailable";
  const sequence = ++purchaseEligibilityRequestSequence;
  const current = () => sequence === purchaseEligibilityRequestSequence && isCurrentCheckoutRoute(scope);
  if (!current()) return "stale";
  if (previous.status !== "denied") remotePurchaseEligibilityAccess.value = { status: "pending" };
  remotePurchaseEligibilityStatus.value = "loading";
  try {
    const snapshot = await purchaseEligibilityApi.get(scope.productNo);
    if (!current()) return "stale";
    remotePurchaseEligibility.value = snapshot;
    remotePurchaseEligibilityStatus.value = "ready";
    remotePurchaseEligibilityAccess.value = snapshot.eligible ? paymentAccessReady : { status: "changed" };
    eligibilityCatalogUnconfirmed.value = false;
    if (snapshot.eligible) checkoutStockRefused.value = false;
    return snapshot.eligible ? "eligible" : "ineligible";
  } catch (error) {
    if (!current()) return "stale";
    const failure = isApiRefusal(error, 403, "PURCHASE_GATE_NOT_MET", "PURCHASE_GATE_SOLD_OUT")
      ? { status: "changed" } as const
      : paymentReadFailure(error, `/api/store/purchase-eligibility?productNo=${encodeURIComponent(scope.productNo)}`);
    remotePurchaseEligibilityAccess.value = previous.status === "denied" && failure.status !== "denied" ? previous : failure;
    remotePurchaseEligibilityStatus.value = "error";
    if (!isTransientReadFailure(error)) remotePurchaseEligibility.value = null;
    if (failure.status === "denied" || previous.status === "denied" || isTransientReadFailure(error)) return "unavailable";
    if (isApiRefusal(error, 409, "PRODUCT_OUT_OF_STOCK")) {
      eligibilityCatalogUnconfirmed.value = false;
      remotePurchaseEligibilityStatus.value = "unavailable";
      checkoutStockRefused.value = true;
      return "outOfStock";
    }
    if (refreshCatalogOnMissing && isApiRefusal(error, 404, "PRODUCT_NOT_AVAILABLE")) {
      const ready = await settleProductCatalogRefresh(refreshProductCatalog(true), { requireFresh: true });
      if (!current()) return "stale";
      if (ready) {
        const listing = productCatalogPresentation.value?.products.find(entry => entry.id === scope.productNo);
        if (!listing?.available) {
          eligibilityCatalogUnconfirmed.value = false;
          return "productUnavailable";
        }
        if (productOutOfStock(listing)) {
          eligibilityCatalogUnconfirmed.value = false;
          remotePurchaseEligibilityStatus.value = "unavailable";
          checkoutStockRefused.value = true;
          return "outOfStock";
        }
      }
      eligibilityCatalogUnconfirmed.value = true;
    }
    if (eligibilityCatalogUnconfirmed.value) return "unavailable";
    return "ineligible";
  }
}

function remotePurchaseEligibilityFailureCopy(): string {
  switch (resolvePurchaseEligibilityMessage(
    remotePurchaseEligibilityStatus.value,
    remotePurchaseEligibility.value,
  )) {
    case "quotaDepleted": return monthlyQuotaExhausted(remotePurchaseEligibility.value) ? t.value.store.purchaseMonthlyQuotaDepleted : t.value.store.gateSoldOutToast;
    case "ineligible": return t.value.store.gateBlockedToast;
    default: return t.value.store.purchaseEligibilityError;
  }
}

function purchaseEligibilityFailureCopy(): string {
  if (remoteApiEnabled) return remotePurchaseEligibilityFailureCopy();
  return purchaseGate.value.soldOut
    ? t.value.store.gateSoldOutToast
    : t.value.store.gateBlockedToast;
}

function dropResumeInvoice(scope: CheckoutRouteScope): void {
  if (!resumeSessionId) return;
  // Keep the saved invoice available if the current product can no longer be bought.
  if (pending.get(resumeSessionId)?.productId === scope.productNo) toast.warn(t.value.store.pendingResumeBlocked);
  resumeSessionId = null;
}

function leaveUnavailableProduct(scope: CheckoutRouteScope, listing: Product | undefined): void {
  dropResumeInvoice(scope);
  if (listing) {
    toast.info(t.value.store.releaseComingToast);
    navTo("/store");
    return;
  }
  const unavailableCopy = trialCheckoutSource.value ? t.value.store.trialProductUnavailable : t.value.store.productUnavailable;
  if (trialCheckoutSource.value) navBack("/pages/me/trial");
  else navTo("/store");
  setTimeout(() => { toast.info(unavailableCopy, undefined, 2600); }, 120);
}

let refusedCapacityTarget: string | null = null;
function openKeepResume(): boolean {
  const resume = checkoutKeepResume.value;
  if (!resume || !keepResumeAllowed.value || tradein.state.kind === "keep-recovery"
      || !auth.isAuthenticated || !isCurrentCheckoutRoute(captureCheckoutRoute())) return false;
  return resume.kind === "intent" ? resume.open() : recoverCapacityBeforePurchase([resume.target], false, resume);
}
function recoverCapacityBeforePurchase(targets: string[], explicit = false, resume?: CheckoutKeepResume): boolean {
  if (!resume) refusedCapacityTarget = null;
  if (!remoteApiEnabled) return false;
  const accountKey = app.accountKey;
  for (const target of targets) {
    let recovery: CheckoutCapacityRecovery = { target, commandKey: null, operation: null };
    try {
      const pending = readCapacityPending(accountKey, target);
      if (!pending) continue;
      if (resume && (pending.operation !== resume.operation || pending.key !== resume.commandKey)) return false;
      if (refusedPurchasePayment(accountKey, pending.key)) {
        if (resume) return false;
        refusedCapacityTarget = target;
        if (!explicit || !pending.quote) continue;
        keepCheckoutRecovery.value = null;
        tradein.showCanonicalReplace(target as DeviceKind, pending.quote.payableUsdt, pending.quote);
        return true;
      }
      recovery = { ...describeCapacityOriginal(pending, t.value), commandKey: pending.key, operation: pending.operation };
    }
    catch {
      if (resume) return false;
      // A failed read still blocks a new purchase.
    }
    keepCheckoutRecovery.value = { ...recovery, accountKey };
    productId.value = target;
    if (resume) tradein.showKeepRecovery(target as DeviceKind);
    return true;
  }
  if (!resume) keepCheckoutRecovery.value = null;
  return false;
}

onLoad(async (options) => {
  const identifiers = ["trialResume", "trialRefusal", "trialPayment", "trialTopup", "product", "id", "orderNo"];
  const query = takeNavigationParameters("/pages/store/checkout", identifiers);
  const o: Record<string, string | undefined> = { ...options };
  query.forEach((value, key) => {
    if (identifiers.includes(key) || o[key] === undefined) o[key] = value;
  });
  trialTopupId.value = o.trialTopup || null;
  trialResumeNo = o.trialResume;
  trialRefusalNo = o.trialRefusal;
  trialPaymentNo.value = o.trialPayment;
  trialCheckoutSource.value = o.source === "trial" || !!trialTopupId.value || hasRoutedTrialIdentity();
  if (!trialCheckoutSource.value && (o.orderNo || o.items !== undefined || o.activityId || o.voucherId || o.promotion==='1')) {
    try {
      const items:PromotionItem[]=o.items ? JSON.parse(o.items.trim().startsWith('%')?decodeURIComponent(o.items):o.items) : o.product ? [{productNo:o.product,quantity:Number(o.quantity??1)}] : [];
      if(!o.orderNo)validatePromotionItems(items);
      const context=voucherEntryContext(o);
      promotionRoute.value={activityId:context.voucherId?'':o.activityId??'',items,orderNo:o.orderNo,fromBundle:o.fromBundle==='1',
        topupNetwork:o.orderNo ? orderTopupNetwork(o.topupNetwork) ?? undefined : undefined,...context};
    } catch { toast.warn(t.value.promotion.errorNote);void navTo('/store'); }
    checkoutRouteLoaded.value = true;
    return;
  }
  // accept ?product= (canonical) or ?id=.
  const routedProductNo = o.product || o.id || "";
  productId.value = resolveTrialCheckoutProductId(routedProductNo) ?? routedProductNo;
  resumeSessionId = o.resume || null;
  const routeScope = beginCheckoutRoute();
  checkoutRouteInitialized = true;
  const initialRead = initializeCheckout(routeScope);
  checkoutRouteLoaded.value = true;
  await initialRead;
});

async function initializeCheckout(routeScope: CheckoutRouteScope, mode: CheckoutLoadMode = "entry"): Promise<void> {
  let catalogReady = false;
  activeCheckoutLoad = routeScope;
  quantityReady.value = false;
  try {
    if (!routeScope.productNo && !trialCheckoutSource.value) {
      leaveUnavailableProduct(routeScope, undefined);
      return;
    }
    // A durable server order is a recovery route, never a fresh purchase. It has
    // priority over catalog/eligibility gates so a newly denied purchase cannot
    // hide an already committed original order.
    if (mode === "entry" && remoteApiEnabled && !trialCheckoutSource.value && await resumeServerOrder(routeScope)) return;
    if (!isCurrentCheckoutRoute(routeScope)) return;

    const read = refreshProductCatalog(true);
    // Keep the shared trial read running, but a known unrelated SKU does not wait for it.
    const ordinary = isConfirmedOrdinaryProduct();
    const trialRead = hasRoutedTrialIdentity() ? trialSourceDenial.value ? undefined : refreshTrialReviewState(routeScope, true)
      : ordinary || !remoteApiEnabled ? freeTrial.refreshVisible() : refreshTrialReviewState(routeScope);
    await Promise.all([
      read,
      refreshServerProductPhase(true),
      ordinary ? undefined : trialRead,
    ]);
    if (!isCurrentCheckoutRoute(routeScope)) return;
    // A retry may have replaced the failed read while phase and trial were still loading.
    catalogReady = await settleCheckoutCatalogRefresh(routeScope, read);
    if (!isCurrentCheckoutRoute(routeScope)) return;
    if (await refreshMultiTrialReview(routeScope, false, true)) {
      if (isCurrentCheckoutRoute(routeScope)) ordinaryCheckoutInitialized.value = true;
      return;
    }
    if (trialQuoteScreenUnavailable.value) return;
    // Remote 商品授权只取 catalog.available；H1 节奏镜像失败不能跳过商城发布门。
    if (!isCurrentCheckoutRoute(routeScope) || !catalogReady) return;
    // 上架节奏门(FEAT-DEV02b,深链防线,先于购买门):未正式上架 SKU 仅当
    // 「携置换上下文 + 抢先购窗口(开关默认关)」才放行;商城正门不受抢先购影响。
    const pp = getProduct(routeScope.productNo);
    if (!pp) {
      leaveUnavailableProduct(routeScope, pp);
      return;
    }
    // The existing trade-in action can read a refused original before any new-purchase gate.
    if (refusedCapacityTarget === routeScope.productNo) {
      tradeinAvailable.value = true;
      return;
    }
    const trialConversion = trialQuoteAt(mockServerNow()).applied;
    if (!trialConversion && pp.purchaseBlocked && !productOutOfStock(pp)) {
      dropResumeInvoice(routeScope);
      toast.info(t.value.store.specUnavailable);
      navTo("/store");
      return;
    }
    if (!isProductAvailable(pp, phase.value)) {
      const viaTradeIn = tradein.appliedTradein?.targetKind === pp.id;
      const mockEarlyWindow = pp.available === undefined && pp.unlocksAtPhase
        && viaTradeIn && tradeInEarlyWindowOk(pp.unlocksAtPhase, getMonthsSince(app.user.joinedAt));
      if (!mockEarlyWindow) {
        leaveUnavailableProduct(routeScope, pp);
        return;
      }
    }
    const eligibility = checkoutOutOfStock.value ? "outOfStock"
      : trialConversion ? "eligible" : await refreshPurchaseEligibility(routeScope);
    if (!isCurrentCheckoutRoute(routeScope) || eligibility === "stale") return;
    if (eligibility === "productUnavailable") {
      leaveUnavailableProduct(routeScope, product.value);
      return;
    }
    if (eligibility === "outOfStock") {
      eligibilityCatalogUnconfirmed.value = false;
      if (resumeSessionId && resumePendingSession(resumeSessionId)) return;
      ordinaryCheckoutInitialized.value = true;
      return;
    }
    if (eligibility === "unavailable" || (eligibility === "ineligible" && recoveredCreateRefusal.value)) {
      ordinaryCheckoutInitialized.value = true;
      return;
    }
    if (eligibility === "ineligible") {
      dropResumeInvoice(routeScope);
      toast.info(purchaseEligibilityFailureCopy());
      if (resolvePurchaseEligibilityMessage(remotePurchaseEligibilityStatus.value, remotePurchaseEligibility.value) === "quotaDepleted") {
        navTo(`/pages/store/detail?id=${routeScope.productNo}`);
      } else {
        navTo("/pages/team/quota");
      }
      return;
    }
    // Resuming a local pending invoice is not a new checkout and remains after
    // the server-order recovery branch above.
    if (resumeSessionId && resumePendingSession(resumeSessionId)) return;
    if (!isCurrentCheckoutRoute(routeScope)) return;
    // New Share purchases use the ordinary server quote. Recovery above keeps
    // its original order/session rather than migrating a committed intent.
    if (remoteApiEnabled && pp.productType === 'SHARE' && !trialConversion) {
      promotionRoute.value = { activityId: '', items: [{ productNo: pp.id, quantity: 1 }] };
      return;
    }
    await fireTradeinIntercept(mode === "entry" && !entryTradeinChecked ? "entry" : "review");
    if (isCurrentCheckoutRoute(routeScope)) ordinaryCheckoutInitialized.value = true;
  } finally {
    if (activeCheckoutLoad?.generation === routeScope.generation
      && activeCheckoutLoad.accountKey === routeScope.accountKey
      && activeCheckoutLoad.productNo === routeScope.productNo) {
      activeCheckoutLoad = null;
      quantityReady.value = catalogReady;
    }
  }
}

const catalogStatus = computed(() => checkoutCatalogCheckFailed.value && productCatalogState.status === "ready"
  ? "error" : productCatalogState.status);
const product = computed<Product | undefined>(() => !productId.value || (remoteApiEnabled && catalogStatus.value !== "ready") ? undefined
  : remoteApiEnabled
    ? productCatalogPresentation.value?.products.find((entry) => entry.id === productId.value)
    : getProduct(productId.value));
const checkoutTagline = computed(() => {
  if (originalTrialBreakdown.value) return originalTrialBreakdown.value.productSubtitle ?? "";
  const listing = product.value;
  if (!listing || (trialOriginal.value && trialOriginal.value.device.productNo !== listing.id)) return "";
  return remoteApiEnabled ? serverTagline(t.value, listing, locale.code) : listing.tagline;
});
const purchaseUnavailable = computed(() => !trialConversionMode.value && product.value?.purchaseBlocked === true
  && !productOutOfStock(product.value));
watch(productCatalogPresentation, snapshot => {
  const listing = snapshot?.products.find(entry => entry.id === productId.value);
  if (productOutOfStock(listing)) checkoutStockRefused.value = true;
  else if (productHasStock(listing)) checkoutStockRefused.value = false;
}, { flush: "sync" });
const checkoutStockUnavailable = computed(() => !activeSession.value
  && (checkoutStockRefused.value ?? productOutOfStock(product.value)));
const checkoutOutOfStock = computed(() => !hasOriginalCheckout.value && checkoutStockUnavailable.value);
const originalCheckoutOutOfStock = computed(() => checkoutStockUnavailable.value && originalCheckoutAwaitingPayment());
const checkoutEligibilityBlock = computed(() => {
  if (hasOriginalCheckout.value || activeSession.value) return "";
  if (eligibilityCatalogUnconfirmed.value) return t.value.store.purchaseEligibilityError;
  if (!recoveredCreateRefusal.value && !foregroundEligibilityBlocked.value) return "";
  switch (resolvePurchaseEligibilityMessage(remotePurchaseEligibilityStatus.value, remotePurchaseEligibility.value)) {
    case "quotaDepleted": return monthlyQuotaExhausted(remotePurchaseEligibility.value) ? t.value.store.purchaseMonthlyQuotaDepleted : t.value.store.purchaseEligibilityQuotaDepleted;
    case "ineligible": return t.value.store.coCapacityPurchaseConditions;
    case "error": return remotePurchaseEligibilityStatus.value === "error" || remotePurchaseEligibility.value?.eligible === false
      ? t.value.store.purchaseEligibilityError : "";
    default: return "";
  }
});
// Hard purchase gate (等级门 + 锁额) — single source via usePurchaseGate.
const { gate: purchaseGate } = usePurchaseGate(product);

// ─── FEAT-TRIAL02 trial conversion quote — 单一解析 ───────────────────────
// The mode derives from STORE STATE (trial ∈ active|grace ∧ this SKU is the
// trial product) — deliberately NO URL marker: a trial user reaching this
// checkout through ANY entry (trial page CTA, store grid, deep link) gets the
// credit rows, so the capability is never silently withheld; once the trial
// has ended the same link falls back to the plain flow (spec ⑥ — post-grace
// CTA is a plain purchase).
//
// 🔴 R2 P0 根治(2026-08-04):本页曾一半读 store 里未推进的原始 `status` ref
// (模式 / 促销 / 抵扣行),一半读 `liveShadow*` 的实时解析器 —— 宽限期刚过、
// 4s poll 未到的窗口里两边给出互斥答案(模式说「还能转化」而影子说「已结束」),
// 净额被拼成一个报价页从未展示过的数字并直接扣款。修法:本页所有试用派生值
// (是否适用 / 促销 / 抵扣 / 余额返还 / NEX)只有 `trialQuoteAt(now)` 一个出处
// —— 一个时间戳、一次 resolveTrialAt,其余全部从这次解析结果派生;本页任何位置
// 都不再读原始 `freeTrial.status`。展示侧按 1s ticker 解析,越界后 ≤1s 自动收回
// 抵扣行;支付侧按 mockServerNow() 重解一次只用于「还能不能按这份报价成交」。
const freeTrial = useFreeTrial();
const trialCheckout = useTrialCheckout();
const trialResults = useTrialPurchaseResult();
const trialOptions = useTrialPurchaseOptions();
const trialCfg = computed(() => useTrialConfig().config);
type TrialReviewStatus = "ordinary" | "loading" | "failed" | "legacy" | "ready" | "terminal" | "unavailable";
const trialReviewStatus = ref<TrialReviewStatus>("ordinary");
const trialConversionRefused = ref(false);
const trialReviewOption = shallowRef<TrialPurchaseOption | null>(null);
const trialReviewClaimNo = ref<string | null>(null);
const trialQuoteChange = shallowRef<{ previousAmountUSD: number; quote: TrialConversionQuote; historicalTerms?: boolean } | null>(null);
const trialServerShortfall = ref(false);
const trialExternalWalletOnly = ref(false);
const trialPaymentState = shallowRef<TrialAuthorityState | null>(null);
const trialPaymentSnapshot = shallowRef<PurchasePaymentIntent | null>(null);
const trialPaymentPrincipalRead = shallowRef<{
  paymentNo: string; claimNo: string; productNo: string; amount: number; status: "confirmed" | "last-confirmed";
} | null>(null);
const legacyTrialResultOwner = shallowRef<{ scope: CheckoutRouteScope; claimNo: string; key: string } | null>(null);
const routedTrialRefusal = shallowRef<Extract<Awaited<ReturnType<typeof trialCheckout.readRoutedResult>>, { status: "refused" }> | null>(null);
function clearTrialReviewQuote() {
  trialReviewClaimNo.value = null;
  trialReviewOption.value = null;
  trialQuoteChange.value = null;
}
watch([productId, () => trialCheckout.authority?.claimNo], clearTrialReviewQuote, { flush: "sync" });
watch([productId, () => app.accountBindingEpoch], () => { trialConversionRefused.value = false; }, { flush: "sync" });
watch(() => freeTrial.authorityStatus, status => {
  if (status === "ready" && trialConversionRefused.value && freeTrial.canConfirmOrdinaryProduct(productId.value)) {
    trialConversionRefused.value = false;
  }
});
watch(() => app.accountBindingEpoch, () => {
  trialReviewStatus.value = "ordinary";
  checkoutTrialDenial.value = null;
  clearTrialReviewQuote();
  trialServerShortfall.value = false;
  trialExternalWalletOnly.value = false;
  trialPaymentState.value = null;
  trialPaymentSnapshot.value = null;
  trialPaymentPrincipalRead.value = null;
  legacyTrialResultOwner.value = null;
  trialTopupWalletReady.value = false;
  handledTrialRefusalNo = undefined;
  routedTrialRefusal.value = null;
}, { flush: "sync" });
const trialDeviceNo = computed(() => resolveTrialCheckoutProductId(
  freeTrial.displayState?.config.trialProductId ?? trialCfg.value.trialProductId));
const hasLegacyTrialBalance = () => freeTrial.pendingConversion(productId.value) !== null;
const legacyTrialResume = computed(() => freeTrial.legacyConversionResumable ? freeTrial.pendingConversion(productId.value) : null);
const trialsCanConvert = (status: string) => status === "active" || status === "grace";
const trialAuthorityCanConvert = computed(() => freeTrial.authorityServerState === "ACTIVE"
  || freeTrial.authorityServerState === "GRACE" || freeTrial.authorityServerState === "EXTENDED");
// A conversion of this claim still in progress does not make another product a trial purchase (R13).
function isConfirmedOrdinaryProduct() {
  return !trialCheckoutSource.value && !trialConversionRefused.value && freeTrial.canConfirmOrdinaryProduct(productId.value);
}
const confirmedOrdinaryProduct = computed(isConfirmedOrdinaryProduct);
const trialRoute = computed(() => !hasOriginalCheckout.value && !trialConversionRefused.value && (trialCheckoutSource.value || hasLegacyTrialBalance()
  || (!freeTrial.authorityResultUnknown && (remoteApiEnabled ? freeTrial.isOwnTrialDevice(productId.value)
    : productId.value === trialDeviceNo.value && trialsCanConvert(resolveTrialAt(freeTrial.snapshot(), mockServerNow(), trialCfg.value).status)))
  || (trialReviewStatus.value !== "ordinary" && trialReviewStatus.value !== "legacy")));
const multiTrialCheckout = computed(() => remoteApiEnabled && trialRoute.value && trialReviewStatus.value !== "legacy");
const activeTrialOutcome = computed(() => {
  const state = routedTrialRefusal.value ?? trialCheckout.outcome;
  if (state.status === "refused" && state.claimNo !== trialCheckout.authority?.claimNo) return null;
  return multiTrialCheckout.value ? state : null;
});
const trialExternalConfirming = computed(() => trialExternalCreatePending(freeTrial.displayState?.claimNo ?? trialCheckout.authority?.claimNo));
const trialOriginalLocked = computed(() => trialExternalConfirming.value
  || ["original", "processing", "resumable", "submitting"].includes(activeTrialOutcome.value?.status ?? ""));
const trialOriginal = computed<TrialOriginalPurchase | null>(() => {
  if (trialSourceDenial.value) return null;
  const state = activeTrialOutcome.value;
  if (!state) return null;
  if (state.status === "original") return state.originalPurchase.kind === "BALANCE"
    ? trialCheckout.originalPurchase ?? state.originalPurchase : state.originalPurchase;
  return "submission" in state ? { ...state.submission, status: state.status === "resumable" ? "RESUMABLE" : "PROCESSING" } : null;
});
const trialOriginalPaymentNo = computed(() => trialPaymentNo.value
  ?? (trialCheckout.originalPurchase?.kind === "EXTERNAL" ? trialCheckout.originalPurchase.paymentNo : undefined));
const originalTrialReadDenial = computed(() => {
  const paymentNo = trialOriginalPaymentNo.value;
  return paymentNo ? originalPurchaseReadDenied("TRIAL_CONVERT", paymentNo) : undefined;
});
const trialCommandReadDenial = computed(() => trialPurchaseCommandDenial(freeTrial.authorityClaimNo, productId.value));
const checkoutTrialDenial = shallowRef<PurchasePaymentReadDenial | null>(null);
const trialSourceDenial = computed(() => {
  if (freeTrial.stateAccess.status === "denied") return freeTrial.stateAccess.cause;
  if (originalTrialReadDenial.value) return originalTrialReadDenial.value;
  if (trialCommandReadDenial.value) return trialCommandReadDenial.value.cause;
  const denied = checkoutTrialDenial.value;
  if (denied?.accountKey === app.accountKey && denied.claimNo === freeTrial.authorityClaimNo) return denied.cause;
  const access = trialOptions.current.access;
  return trialOptions.claimNo === freeTrial.authorityClaimNo && access.status === "denied" ? access.cause : undefined;
});
const trialReadDenialMessage = computed(() => trialSourceDenial.value
  ? geoPolicyUserMessage(trialSourceDenial.value, t.value.geoPolicy) || t.value.rewards.readDenied : "");
function trialPaymentAccess(scope: CheckoutRouteScope, claimNo: string | null, useOptions = true, original = false): PaymentAccess {
  if (!isCurrentCheckoutRoute(scope)) return { status: "changed" };
  if (freeTrial.stateAccess.status !== "ready") return freeTrial.stateAccess;
  if (!claimNo || claimNo !== freeTrial.authorityClaimNo || freeTrial.authorityResultUnknown) return { status: "changed" };
  if (original && originalTrialReadDenial.value) return { status: "denied", cause: originalTrialReadDenial.value };
  if (useOptions) {
    const options = trialOptions.forClaim(claimNo);
    if (options.access.status !== "ready") return options.access;
    const row = options.options.find(option => option.productNo === scope.productNo);
    if (trialOptionReadFailed(row)) return { status: "transient" };
    if (!row?.canBuy || !row.quote) return { status: "changed" };
  }
  return paymentAccessReady;
}
function rememberCheckoutTrialDenial(denial: PurchasePaymentReadDenial) {
  // State, options and numbered payments already publish their current denial.
  if (!trialSourceDenial.value) checkoutTrialDenial.value = denial;
}
function trialWalletAccess(amount: number, access: () => PaymentAccess): PaymentAccess {
  const permission = access();
  return permission.status === "ready" ? walletPaymentAccess(amount) : permission;
}
watch(trialSourceDenial, cause => {
  if (!cause) return;
  clearTrialReviewQuote();
  trialPaymentState.value = null;
  trialPaymentSnapshot.value = null;
  trialPaymentPrincipalRead.value = null;
  if (trialRoute.value) trialReviewStatus.value = "failed";
}, { flush: "sync" });
const originalTrialSnapshot = computed(() => {
  const original = trialOriginal.value;
  const snapshot = trialPaymentSnapshot.value;
  if (original?.kind === "EXTERNAL" && snapshot?.intentNo === original.paymentNo
      && snapshot.claimNo === original.claimNo && original.device.productNo === productId.value) return snapshot;
});
const originalTrialBreakdown = computed(() => {
  const breakdown = originalTrialSnapshot.value?.trialPurchaseBreakdown;
  if (breakdown?.productNo === productId.value) return breakdown;
});
async function readCheckoutTrialPayment(scope: CheckoutRouteScope, paymentNo: string, claimNo: string, recoverDenied: boolean) {
  const current = () => isCurrentCheckoutRoute(scope) && trialCheckout.authority?.claimNo === claimNo
    && trialOriginalPaymentNo.value === paymentNo;
  const denial = checkoutTrialDenial.value;
  let snapshot: PurchasePaymentIntent | null = null;
  try {
    snapshot = await readTrialPurchasePayment(paymentNo, claimNo, { current, recoverDenied });
    // The cashier can close before trial/state names its payment. Clear that local refusal after the matching read succeeds.
    if (snapshot && current() && checkoutTrialDenial.value === denial && denial?.intentNo === paymentNo
        && denial.claimNo === claimNo && denial.accountKey === scope.accountKey && !originalTrialReadDenial.value) {
      checkoutTrialDenial.value = null;
    }
    return snapshot;
  } finally {
    if (current() && !trialSourceDenial.value) {
      const breakdown = snapshot?.trialPurchaseBreakdown;
      const businessAmount = snapshot?.businessAmountUsdt;
      const amount = breakdown?.productNo === scope.productNo ? breakdown.amountUSD
        : businessAmount === undefined ? undefined : Number(businessAmount);
      const previous = trialPaymentPrincipalRead.value;
      if (amount !== undefined) {
        trialPaymentPrincipalRead.value = { paymentNo, claimNo, productNo: scope.productNo, amount, status: "confirmed" };
      } else if (previous?.status === "confirmed" && previous.paymentNo === paymentNo
        && previous.claimNo === claimNo && previous.productNo === scope.productNo) {
        trialPaymentPrincipalRead.value = { ...previous, status: "last-confirmed" };
      }
    }
  }
}
const checkoutProductName = computed(() => {
  const original = trialOriginal.value;
  return productDisplayName(productId.value, t.value.headerTitles.storeProduct,
    originalTrialBreakdown.value?.productName ?? original?.device.productName ?? activeTradeinQuote.value?.targetProductName);
});
const scopedTrialReviewQuote = computed(() => {
  const option = trialReviewOption.value;
  if (trialReviewClaimNo.value !== trialCheckout.authority?.claimNo) return;
  return trialQuoteChange.value?.quote ?? (option?.productNo === productId.value ? option.quote : undefined);
});
const trialReviewQuote = computed(() => trialReviewStatus.value === "ready" && !trialOriginalLocked.value
  ? scopedTrialReviewQuote.value : undefined);
// A failed refresh can retain displayed amounts without authorizing a payment.
const retainedTrialReviewQuote = computed(() => multiTrialCheckout.value && !trialOriginalLocked.value
    && (trialReviewStatus.value === "loading" || trialReviewStatus.value === "failed")
  ? scopedTrialReviewQuote.value : undefined);
const trialUnavailablePrice = computed(() => multiTrialCheckout.value && !trialReviewQuote.value);
const trialShare = computed(() => multiTrialCheckout.value
  && (trialOriginal.value?.device.productType ?? trialReviewOption.value?.productType ?? product.value?.productType) === "SHARE");
const checkoutQuantityLabel = computed(() => trialShare.value
  ? fmt(landingCopy(locale.code).qtyGift, { n: 1 }).replace(/^×\s*/, "") : "1");

type TrialQualificationExit = { scope: CheckoutRouteScope; claimNo: string };

function leaveTrialReview(message: string | null = trialDetailCopy.value.deviceGone, refusalResultKey?: string,
  qualificationExit?: TrialQualificationExit) {
  if (trialReviewStatus.value === "unavailable") return false;
  trialReviewStatus.value = "unavailable";
  clearTrialReviewQuote();
  clearTrialTopup(app.accountKey, trialTopupId.value);
  if (message && (!refusalResultKey || trialResults.consume(refusalResultKey, true))) toast.warn(message);
  if (qualificationExit && paymentFlowBusy.value) pendingTrialQualificationExit = qualificationExit;
  else navigateFromTrialReview(qualificationExit?.claimNo);
  return true;
}

function navigateFromTrialReview(claimNo?: string) {
  const pages = getCurrentPages<{ $?: { exposed?: { isCheckoutOriginForClaim?: (claimNo: string) => boolean } } }>();
  const previous = pages[pages.length - 2];
  if (!paymentFlowBusy.value && previous?.route === "pages/me/trial"
      && (!claimNo || previous.$?.exposed?.isCheckoutOriginForClaim?.(claimNo))) navBack("/pages/me/trial");
  else void navReplace("/pages/me/trial");
}

async function recoverRoutedTrialPurchase(scope: CheckoutRouteScope, state: TrialAuthorityState, recoverDenied = false): Promise<boolean> {
  const claimNo = state.claimNo;
  if (!claimNo) return leaveTrialReview(null);
  const key = trialResumeNo ?? trialRefusalNo;
  const paymentNo = trialPaymentNo.value;
  const handleCurrentOriginal = async () => {
    const original = trialCheckout.originalPurchase;
    if (!original) return trialExternalConfirming.value;
    const matchesRoute = original.device.productNo === scope.productNo
      && (original.kind === "EXTERNAL" ? original.paymentNo === paymentNo : original.submissionNo === key);
    if (!matchesRoute) {
      await navReplace(originalTrialCheckoutHref(original));
      return true;
    }
    return original.kind === "BALANCE";
  };
  const current = () => isForegroundCheckoutRoute(scope) && trialCheckout.authority?.claimNo === claimNo;
  if (await handleCurrentOriginal() || !current()) return true;
  if (paymentNo) {
    const intent = await readCheckoutTrialPayment(scope, paymentNo, claimNo, recoverDenied);
    if (!current() || await handleCurrentOriginal() || !current()) return true;
    // External trial payments are limited to the original trial SKU on the server.
    if (!intent || resolveTrialCheckoutProductId(state.config.trialProductId) !== scope.productNo)
      return leaveTrialReview(null);
    trialPaymentSnapshot.value = intent;
    if (intent.status === "DELIVERED" || intent.fulfilmentStatus === "DELIVERED") {
      const receipt = parseTrialConvertReceipt(intent.receipt);
      if (receipt.productNo !== scope.productNo || (receipt.claimNo && receipt.claimNo !== claimNo)) return leaveTrialReview(null);
      await openTrialOrder(receipt.orderNo, scope, true);
      return true;
    }
    if (intent.trialPurchaseOutcome || intent.refundStatus === "REFUNDED") {
      trialReviewStatus.value = "terminal";
      const breakdown = intent.trialPurchaseBreakdown;
      const name = productDisplayName(scope.productNo, t.value.headerTitles.storeProduct,
        breakdown?.productNo === scope.productNo ? breakdown.productName
          : resolveTrialCheckoutProductId(state.config.trialProductId) === scope.productNo
            ? resolveTrialDeviceName(state.config.trialProductId, state.config.trialProductName) : undefined);
      const shown = await showTerminalTrialPurchasePayment(intent, claimNo, scope.productNo, name, () => {
        if (isCurrentCheckoutRoute(scope) && isTopCheckoutPage()) leaveTrialReview(null);
      });
      if (!current()) return true;
      if (!shown) throw new Error("TRIAL_ORIGINAL_PAYMENT_NOT_READY");
      return true;
    }
    if (trialCheckout.originalPurchase?.kind === "EXTERNAL" && trialCheckout.originalPurchase.paymentNo === paymentNo) return true;
    // The original is absent from state and has no final result yet. Keep checking.
    throw new Error("TRIAL_ORIGINAL_PAYMENT_NOT_READY");
  }
  if (!key) return false;
  const known = trialCheckout.outcome;
  const result = known.status === "refused" && known.claimNo === claimNo && known.submissionNo === key && known.productNo === scope.productNo
    ? known : await trialCheckout.readRoutedResult(claimNo, scope.productNo, key);
  if (!current() || await handleCurrentOriginal() || !current()) return true;
  if (!result) return leaveTrialReview(null);
  if (result.status === "settled") {
    await openTrialOrder(result.receipt.orderNo, scope, true);
    return true;
  }
  if (result.legacyRefusal || !trialsCanConvert(state.status)) {
    return leaveTrialReview(trialRefusalCopy(result.refusal.reasonCode, locale.code), trialRefusalResultKey(claimNo, key));
  }
  if (trialPurchaseLimitRefused(result.refusal.reasonCode)) {
    trialOptions.bindClaim(claimNo);
    return reselectTrialDevice(scope, { claimNo, reason: result.refusal.reasonCode, resultKey: trialRefusalResultKey(claimNo, key) });
  }
  routedTrialRefusal.value = result;
  trialRefusalNo = key;
  trialResumeNo = undefined;
  const quote = result.refusal.quote;
  if (!scopedTrialReviewQuote.value && quote && trialPriceRefused(result.refusal.reasonCode)) {
    trialReviewClaimNo.value = claimNo;
    trialQuoteChange.value = { previousAmountUSD: result.confirmedAmountUSD ?? quote.amountUSD, quote,
      historicalTerms: !hasTrialDiscountTerms(quote) };
  }
  return false;
}

async function refreshTrialReviewState(scope: CheckoutRouteScope, force = false, recoverDenied = false) {
  if (!remoteApiEnabled) return;
  const { state } = await freeTrial.readRemoteState(force, undefined, recoverDenied);
  if (isCurrentCheckoutRoute(scope)) trialPaymentState.value = state;
}

/** True means this route must stay on the trial path. A legacy A quote still uses the original flow. */
async function refreshMultiTrialReview(scope: CheckoutRouteScope, quiet = false, reuseEntryRead = false, refusalResultKey?: string,
  recoverDenied = false): Promise<boolean> {
  if (!trialRoute.value) return false;
  if (!remoteApiEnabled) {
    if (!trialCheckoutSource.value || trialQuoteAt(mockServerNow()).applied) return false;
    leaveTrialReview();
    return true;
  }
  if (!isForegroundCheckoutRoute(scope)) return true;
  if (trialReviewStatus.value === "unavailable") return true;
  if (trialReviewStatus.value === "terminal") {
    // The result closed without its own exit (another original opened, the page was hidden): do not stay on an idle page.
    if (!usePurchasePayment().state.open) leaveTrialReview(null);
    return true;
  }
  if (trialSourceDenial.value && !recoverDenied) {
    trialReviewStatus.value = "failed";
    return true;
  }
  if (!trialSourceDenial.value && (!quiet || trialReviewStatus.value !== "ready")) trialReviewStatus.value = "loading";
  try {
    if (!reuseEntryRead || recoverDenied) await refreshTrialReviewState(scope, false, recoverDenied);
    if (!isForegroundCheckoutRoute(scope)) return true;
    const state = freeTrial.stateAccess.status === "ready" && freeTrial.authorityStatus === "ready" ? freeTrial.displayState : null;
    if (!state) throw new Error("TRIAL_STATE_UNAVAILABLE");
    const before = trialCheckout.outcome;
    trialCheckout.adoptAuthority(state);
    if (trialTopupId.value) {
      const target = readTrialTopup(scope.accountKey, trialTopupId.value);
      if (!target || target.productNo !== scope.productNo || target.claimNo !== state.claimNo) {
        leaveTrialReview(null);
        return true;
      }
    }
    if (hasRoutedTrialIdentity()) {
      if (await recoverRoutedTrialPurchase(scope, state, recoverDenied)) return true;
      if (!isForegroundCheckoutRoute(scope)) return true;
    }
    if (!routedTrialRefusal.value && before.status === "settled" && before.claimNo === state.claimNo) {
      await openTrialOrder(state.conversion?.orderNo ?? before.receipt.orderNo, scope);
      return true;
    }
    if (!state.originalPurchase && state.status === "converted" && state.conversion?.orderNo) {
      await openTrialOrder(state.conversion.orderNo, scope);
      return true;
    }
    if (scope.productNo === trialDeviceNo.value && hasLegacyTrialBalance()) {
      trialReviewStatus.value = "legacy";
      return false;
    }
    if (trialOriginalLocked.value) {
      const original = trialCheckout.originalPurchase;
      if (original?.kind === "EXTERNAL" && original.device.productNo === scope.productNo
        && (!originalTrialSnapshot.value || originalTrialPrincipal.value?.status === "last-confirmed")) {
        const snapshot = await readCheckoutTrialPayment(scope, original.paymentNo, original.claimNo, recoverDenied);
        if (isCurrentCheckoutRoute(scope) && trialCheckout.authority?.claimNo === original.claimNo) trialPaymentSnapshot.value = snapshot;
      }
      return true;
    }
    if (!scope.productNo || !state.claimNo || !trialsCanConvert(state.status)) {
      leaveTrialReview(null);
      return true;
    }
    if (trialOptions.claimNo !== state.claimNo) trialOptions.bindClaim(state.claimNo);
    if (trialOptions.current.status !== "unsupported" && trialOptions.current.status !== "not-convertible") await trialOptions.refresh(recoverDenied);
    if (!isForegroundCheckoutRoute(scope) || trialCheckout.authority?.claimNo !== state.claimNo || trialOptions.claimNo !== state.claimNo) return true;
    if (trialOptions.current.status === "unsupported") {
      if (scope.productNo !== trialDeviceNo.value) {
        leaveTrialReview();
        return true;
      }
      trialReviewStatus.value = "legacy";
      return false;
    }
    if (trialOptions.current.status === "not-convertible") {
      const latest = freeTrial.displayState;
      if (latest?.claimNo === state.claimNo && latest.status === "converted" && latest.conversion?.orderNo)
        await openTrialOrder(latest.conversion.orderNo, scope);
      else leaveTrialReview(null);
      return true;
    }
    if (trialOptions.current.status !== "ready") throw new Error("TRIAL_OPTIONS_NOT_READY");
    const option = trialOptions.current.options.find(row => row.productNo === scope.productNo);
    if (trialOptionReadFailed(option)) throw new Error("TRIAL_PRODUCT_QUOTE_UNAVAILABLE");
    if (!option?.canBuy || !option.quote) {
      const reason = option?.reasonCode;
      const reselect = !option || trialDeviceNeedsReselection(reason);
      if (reason && trialPurchaseLimitRefused(reason)) {
        reselectTrialDevice(scope, { claimNo: state.claimNo, reason, resultKey: refusalResultKey });
        return true;
      }
      if (reselect) trialOptions.invalidateSelection(scope.productNo);
      leaveTrialReview(reselect ? trialDetailCopy.value.deviceGone : trialRefusalCopy(reason), refusalResultKey);
      return true;
    }
    trialReviewClaimNo.value = state.claimNo;
    trialReviewOption.value = option;
    if (trialQuoteChange.value) trialQuoteChange.value = { previousAmountUSD: trialQuoteChange.value.previousAmountUSD, quote: option.quote };
    trialReviewStatus.value = "ready";
    const outcome = activeTrialOutcome.value;
    if (trialRefusalNo && outcome?.status === "refused" && outcome.submissionNo === trialRefusalNo) {
      trialRefusalNo = undefined;
      applyTrialCheckoutOutcome(scope, true);
      routedTrialRefusal.value = null;
    }
    return true;
  } catch {
    if (isForegroundCheckoutRoute(scope)) trialReviewStatus.value = "failed";
    return true;
  }
}
const trialCopy = useTrialLifecycleCopy();
const purchaseCopy = useTrialPurchaseCopy();
const trialDetailCopy = useTrialDetailCopy();
// 1s ticker — the credit keeps accruing during active (display freshness).
const nowTick = ref(mockServerNow());
let trialTicker: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  trialTicker = setInterval(() => { nowTick.value = mockServerNow(); }, 1000);
});

interface TrialQuote {
  /** 该时刻试用可转化 ∧ 本单就是试用机 → 促销/抵扣行生效 */
  applied: boolean;
  promo: number;
  offsetUSD: number;
  remainderUSD: number;
  shadowNEX: number;
  /** FEAT-TRIAL05 (server quote only): fixed early discount and the quote version echoed to convert. */
  earlyDiscountUSD: number;
  quoteVersion: string | null;
}
const NO_TRIAL: TrialQuote = { applied: false, promo: 0, offsetUSD: 0, remainderUSD: 0, shadowNEX: 0, earlyDiscountUSD: 0, quoteVersion: null };

/** 单一解析:给定时刻解析一次试用状态机,派生本页全部试用金额(纯函数,零落盘)。 */
function trialQuoteAt(now: number): TrialQuote {
  const cfg = trialCfg.value;
  const r = resolveTrialAt(freeTrial.snapshot(), freeTrial.serverTimeAt(now), cfg);
  const trialProductId = resolveTrialCheckoutProductId(cfg.trialProductId);
  if (!multiTrialCheckout.value
      && ((r.status !== "active" && r.status !== "grace") || !trialProductId || productId.value !== trialProductId)) return NO_TRIAL;
  // A server quote carries every amount convert() settles, including the
  // full-term rewards and the early discount; display it verbatim.
  const serverQuote = multiTrialCheckout.value ? trialReviewQuote.value
    : remoteApiEnabled ? freeTrial.authoritativeQuote ?? null : null;
  if (serverQuote) {
    return {
      applied: true,
      promo: serverQuote.promoDiscountUSD,
      offsetUSD: serverQuote.offsetUSD,
      remainderUSD: serverQuote.remainderUSD,
      shadowNEX: serverQuote.rewardNEX,
      earlyDiscountUSD: serverQuote.earlyDiscountUSD,
      quoteVersion: serverQuote.quoteVersion,
    };
  }
  if (multiTrialCheckout.value) return { ...NO_TRIAL, applied: true };
  // Remote credit is the same server projection shown by free-trial.liveShadow*.
  // Only local mode accrues by time; recomputing remote credit would quote a
  // different discount from the trial page and the conversion authority.
  const acc = remoteApiEnabled
    ? { usd: freeTrial.authoritativeShadowUSD, nex: freeTrial.authoritativeShadowNEX }
    : accruedShadow(r, now, cfg);
  const split = remoteApiEnabled
    ? { offsetUSD: freeTrial.authoritativeOffsetUSD ?? 0, remainderUSD: freeTrial.authoritativeRemainderUSD ?? 0 }
    : computeTrialOffset(cfg, r.status === "active" ? acc.usd : r.shadowFrozenAtUSD);
  return {
    applied: true,
    promo: computeDiscountedPrice(cfg).discount,
    offsetUSD: split.offsetUSD,
    remainderUSD: split.remainderUSD,
    shadowNEX: remoteApiEnabled || r.status === "active" ? acc.nex : r.shadowFrozenAtNEX,
    earlyDiscountUSD: 0,
    quoteVersion: null,
  };
}

/** 展示侧的那一次解析 —— 确认页渲染的每个数字都出自它。 */
const trialView = computed(() => hasOriginalCheckout.value || trialConversionRefused.value ? NO_TRIAL : trialQuoteAt(nowTick.value));
// Until the claim snapshot has been read, an ordinary full-price order could
// accidentally bypass an existing trial. Keep review/payment closed on that read.
// An early quote past its original-term end is stale too: never show or pay a lapsed offer.
const trialEarlyQuoteLapsed = computed(() => {
  const quote = freeTrial.authoritativeQuote;
  return !!quote?.earlyPurchase && quote.earlyEndsAt !== null && freeTrial.serverTimeAt(nowTick.value) >= quote.earlyEndsAt;
});
const trialQuoteIncomplete = computed(() => trialEarlyQuoteLapsed.value
  || (trialAuthorityCanConvert.value
    && (freeTrial.authoritativeOffsetUSD === null || freeTrial.authoritativeRemainderUSD === null
      || freeTrial.authoritativePriceUSD === null)));
const trialQuoteUnavailable = computed(() => trialConversionRefused.value || (multiTrialCheckout.value ? !trialReviewQuote.value
  : remoteApiEnabled && !confirmedOrdinaryProduct.value
    && (trialReviewStatus.value !== "legacy" || freeTrial.authorityStatus !== "ready" || trialQuoteIncomplete.value)));
// While trial authority is loading, keep the last confirmed quote on
// screen meanwhile instead of swapping the page out (which also threw the scroll back to the top);
// every action still waits on trialQuoteUnavailable.
const trialQuoteScreenUnavailable = computed(() => ((trialRoute.value && !!trialReadDenialMessage.value) || !multiTrialCheckout.value) && remoteApiEnabled && !hasOriginalCheckout.value
  && !trialConversionRefused.value
  && !confirmedOrdinaryProduct.value
  && (!!trialReadDenialMessage.value || !(trialRoute.value && (pendingTrialPurchase.value || legacyTrialResume.value)))
  && (!!trialReadDenialMessage.value || trialReviewStatus.value !== "legacy" || trialQuoteIncomplete.value
    || (freeTrial.authorityStatus !== "ready" && !(freeTrial.authorityStatus === "loading" && freeTrial.authorityServerState !== null))));
const trialReloadRetryNotBefore = computed(() => {
  void nowTick.value;
  return Math.max(freeTrial.stateRetryNotBefore(), multiTrialCheckout.value ? trialOptions.retryNotBefore() : 0);
});
const trialReloadCooling = computed(() => trialQuoteScreenUnavailable.value && !trialSourceDenial.value
  && Date.now() < trialReloadRetryNotBefore.value);
// Why an ordinary checkout waits on the trial state, for the page and its tray only (what may be paid stays trialQuoteUnavailable):
// a start or cancel still being confirmed, a read under way with no failure behind it (as trial.vue), else a failed read.
const trialWaitReason = computed(() => freeTrial.authorityResultUnknown ? "confirming" : trialReadDenialMessage.value ? "failed"
  : (hasOriginalCheckout.value || trialConversionRefused.value)
    && (!trialConversionRefused.value || freeTrial.authorityStatus === "ready")
    && freeTrial.isOwnTrialDevice(productId.value) ? "ownTrialDeviceOrder"
  : (freeTrial.authorityStatus === "loading" ? !freeTrial.lastReadFailed && !freeTrial.authorityIncomplete
    : freeTrial.authorityStatus === "unknown" && freeTrial.authorityError === null && !appDeviceOffline.value) ? "loading" : "failed");
const trialWaitLoading = computed(() => !multiTrialCheckout.value && trialQuoteUnavailable.value && trialWaitReason.value === "loading");
const trialWaitNote = computed(() => {
  if (multiTrialCheckout.value || (!hasOriginalCheckout.value && !trialConversionRefused.value)
      || !trialQuoteUnavailable.value || trialWaitReason.value === "loading") return "";
  if (trialWaitReason.value === "confirming") return trialCopy.value.resultConfirming;
  if (trialWaitReason.value === "ownTrialDeviceOrder") return hasOriginalCheckout.value ? purchaseCopy.value.coOwnTrialOrder : "";
  return purchaseCopy.value.coLoadFailed;
});
// The trial detail preselects the product from this checkout (04 普通结算与本人试用设备).
const ownTrialOrderExit = computed(() => !multiTrialCheckout.value && (hasOriginalCheckout.value || trialConversionRefused.value) && trialQuoteUnavailable.value
  && trialWaitReason.value === "ownTrialDeviceOrder");
function openOwnTrialPurchase() { navTo(trialConversionReviewHref(productId.value)); }
function showTrialConversionRequired() {
  trialConversionRefused.value = true;
  if (foregroundReadAllowed()) void freeTrial.refreshRemote(true);
}
useAutoRecovery({
  failed: () => remoteApiEnabled && !multiTrialCheckout.value && !useTrialClaimSheet().open
    && !freeTrial.stateReadDenied && (freeTrial.authorityStatus === "error" || trialQuoteUnavailable.value && trialWaitReason.value === "failed"),
  retry: () => freeTrial.refreshRemote(),
  retryNotBefore: freeTrial.stateRetryNotBefore,
  repeatMs: 30_000,
});
const trialConversionMode = computed(() => trialView.value.applied);
const purchaseSubtotal = computed(() => createdCheckoutOrder.value?.subtotalUsdt ?? pendingCheckoutCreate.value?.subtotal
  ?? activeTradeinQuote.value?.targetPriceUsdt ?? (multiTrialCheckout.value ? trialReviewQuote.value?.priceUSD ?? 0
    : remoteApiEnabled && trialConversionMode.value ? freeTrial.authoritativePriceUSD ?? 0 : product.value?.price ?? 0));
const promoDiscount = computed(() => trialView.value.promo);
const trialOffsetView = computed(() => trialView.value);
const promoDiscountText = computed(() => formatAmount(promoDiscount.value));
const trialOffsetText = computed(() => formatAmount(trialOffsetView.value.offsetUSD));
const trialEarlyDiscountText = computed(() => formatAmount(trialOffsetView.value.earlyDiscountUSD));
// What the trial purchase credits right after payment (server quote convert() settles).
const trialCreditText = computed(() => {
  const quote = multiTrialCheckout.value ? trialReviewQuote.value ?? retainedTrialReviewQuote.value
    : remoteApiEnabled && trialConversionMode.value ? freeTrial.authoritativeQuote : null;
  if (!quote) return "";
  // Number and unit never split (03 §3.6.1): U+00A0 between them.
  const nex = `${formatGroupedAmount(quote.rewardNEX)}\u00A0UVT`;
  return quote.remainderUSD > 0 ? `${formatGroupedAmount(quote.remainderUSD)}\u00A0USDT · ${nex}` : nex;
});
// An empty trial discount cap means no cap: drop the "up to" clause instead of printing "0".
const promoRowLabel = computed(() => {
  const pct = formatTrialDiscountPercent(trialCfg.value.discountRate);
  const cap = trialCfg.value.discountCapUSD;
  return cap === null ? fmt(t.value.store.coRowTrialDiscountNoCap, { pct }) : fmt(t.value.store.coRowTrialDiscount, { pct, cap: String(cap) });
});

// ─── Voucher redemption ──────────────────────────────────────────────────
// Best claimed-unused voucher applicable to this SKU at its base price. The
// discount applies to the device subtotal; the card fee (if any) is then
// computed on the discounted subtotal. The voucher is marked used once the
// order persists (single-use). bestVoucherFor returns null when none applies.
// Trial conversion excludes vouchers in both remote and local checkout.
// 不可提现 is inherent — the discount only reduces price, never credits the balance; 不可拆分 is inherent —
// one voucher applied whole, then markUsed.
// Real backend: redemption is server-side & atomic — the checkout sends `voucherId`
// in the POST /api/orders body; the server re-validates (claimed/unused/applicable/
// stacking) + marks it redeemed in the same transaction as order creation. The
// markUsed() below is the mock's optimistic mirror of that server effect.
const VOUCHER_PREFERENCE_KEY = 'nexgrid-checkout-voucher-preference-v1';
const voucherAutomatic = ref(true);
const voucherSelecting = ref(false);
const pendingAutomaticVoucher = shallowRef<CheckoutRouteScope | null>(null);
const voucherChoiceRelevant = computed(() => remoteApiEnabled && !promotionRoute.value && !trialCheckoutSource.value
  && !trialConversionMode.value && !hasOriginalCheckout.value);
const voucherAuthorityRequired = computed(() => voucherChoiceRelevant.value && voucherAutomatic.value);
const voucherPurchaseBlocked = computed(() => !!pendingAutomaticVoucher.value && !voucher.remoteDenial
  || voucherAuthorityRequired.value && voucher.remoteStatus !== "ready");
const voucherAmountUnknown = computed(() => voucherAuthorityRequired.value && !voucher.catalogLoadedAt);
const voucherAmountFromLastRead = computed(() => voucherAuthorityRequired.value && !voucherAmountUnknown.value
  && voucher.remoteStatus === "error" && !voucher.remoteDenial);
const voucherWaitNote = computed(() => !voucherPurchaseBlocked.value ? "" : voucher.remoteDenial
  ? geoPolicyUserMessage(voucher.remoteDenial, t.value.geoPolicy) || t.value.voucher.deniedNote
  : voucher.remoteStatus === "error" ? t.value.voucher.loadRetrying : "");
const voucherCooling = computed(() => {
  void nowTick.value;
  return Date.now() < voucher.retryNotBefore();
});
const voucherAutomaticDenial = computed(() => voucherChoiceRelevant.value ? voucher.remoteDenial : undefined);
const voucherChoiceWaitReason = computed(() => voucherAutomaticDenial.value ? "denied"
  : voucherCooling.value ? "rate-limited" : pendingAutomaticVoucher.value ? "awaiting-vouchers" : null);
function toggleVoucherDetails() {
  if (!multiTrialCheckout.value) voucherDetailsOpen.value = !voucherDetailsOpen.value;
}
watch([()=>app.accountKey,()=>app.accountBindingEpoch,productId],()=>{
  try { voucherAutomatic.value=readAccountRow<Record<string,boolean>>(VOUCHER_PREFERENCE_KEY,app.accountKey,true)?.[productId.value]!==false; }
  catch { voucherAutomatic.value=false; }
},{immediate:true});
function canChangeVoucher(automatic: boolean): boolean {
  if (trialConversionMode.value) return false;
  if (voucherAutomaticDenial.value ? automatic : voucherCooling.value || pendingAutomaticVoucher.value) return false;
  return pageAlive&&pageVisible&&quantityReady.value&&checkoutRouteInitialized&&!activeCheckoutLoad
    &&!promotionRoute.value&&!!product.value&&!purchaseUnavailable.value
    &&(step.value==='select-payment'||step.value==='confirm')
    &&!voucherSelecting.value&&!quantitySwitching.value&&!confirming&&!purchaseConfirmationOpen&&dialogsOpen===0
    &&!remoteTradeinRecoveryRequired.value&&!activeSession.value&&!resumeSessionId&&!orderId.value
    &&!remoteOrderFailure.value&&!receiptWriteFailure.value&&!createdCheckoutOrder.value&&!pendingCheckoutCreate.value;
}
// A submitted order already carries its voucher: the choice stays locked and says why (03 §3.5 整组暂时不能改选).
const voucherLockedByOrder = computed(() => !!(createdCheckoutOrder.value || pendingCheckoutCreate.value || orderId.value || activeSession.value));
function saveVoucherPreference(scope: CheckoutRouteScope, enabled: boolean) {
  const preferences=readAccountRow<Record<string,boolean>>(VOUCHER_PREFERENCE_KEY,scope.accountKey,true)??{};
  if(!writeAccountRow(VOUCHER_PREFERENCE_KEY,scope.accountKey,{...preferences,[scope.productNo]:enabled}))throw new Error('STORAGE_UNAVAILABLE');
  voucherAutomatic.value=enabled;
  step.value='select-payment';
}
function finishAutomaticVoucherSelection() {
  const scope = pendingAutomaticVoucher.value;
  if (!scope || voucher.remoteStatus !== "ready" || !isCurrentCheckoutRoute(scope)) return;
  pendingAutomaticVoucher.value = null;
  if (hasOriginalCheckout.value) return;
  try { saveVoucherPreference(scope, true); }
  catch { toast.warn(t.value.store.coRecoverOriginalOrder); }
}
// Why the voucher choice is locked for now, in words (03 §3.5 整组暂时不能改选): a read cooling down or failed retries by
// itself; a read still on its way says so; a refusal is the result under the voucher row, not repeated here.
const voucherChoiceWaitText = computed(() => {
  const reason = voucherChoiceWaitReason.value;
  // A choice being saved or a quantity being switched also holds both rows for a moment: that is said too (BUG-763/12).
  if (!reason) return voucherSelecting.value || quantitySwitching.value ? t.value.help.loadingMore : "";
  if (reason === "denied") return "";
  return reason === "rate-limited" || voucher.remoteStatus === "error" ? t.value.voucher.loadRetrying : t.value.help.loadingMore;
});
// Shown whichever choice is selected: a tap on 自动 that the refusal stops then has its result in place (R4), not silence.
const voucherDeniedText = computed(() => remoteApiEnabled && !promotionRoute.value && !trialCheckoutSource.value && !trialConversionMode.value
  && !hasOriginalCheckout.value && voucher.remoteDenial
  ? geoPolicyUserMessage(voucher.remoteDenial, t.value.geoPolicy) || t.value.voucher.deniedTitle : "");
const voucherAutomaticRefused = computed(() => !!voucherAutomaticDenial.value && !!voucherDeniedText.value);
async function selectAutomaticVoucher(enabled:boolean):Promise<void> {
  if (!canChangeVoucher(enabled)) return;
  if (!enabled && !voucherAutomatic.value && pendingAutomaticVoucher.value) {
    pendingAutomaticVoucher.value = null;
    return;
  }
  const scope=captureCheckoutRoute();voucherSelecting.value=true;
  try {
    if(await resumeServerOrder(scope)||!isCurrentCheckoutRoute(scope))return;
    const commands=readAccountRow<RemoteCheckoutCommands>(REMOTE_CHECKOUT_COMMANDS_KEY,scope.accountKey,true);
    if(Object.keys(commands?.commands??{}).some(intent=>intent.split('|')[0]===scope.productNo)){
      toast.warn(t.value.store.coRecoverOriginalOrder);return;
    }
    if (enabled && remoteApiEnabled) {
      if (!await voucher.readBackRemote(() => isCurrentCheckoutRoute(scope))) {
        if (isCurrentCheckoutRoute(scope) && !voucherAutomatic.value && voucher.remoteStatus === "error") {
          pendingAutomaticVoucher.value = scope;
        }
        if (isCurrentCheckoutRoute(scope) && voucherWaitNote.value) toast.warn(voucherWaitNote.value);
        return;
      }
    }
    if(!isCurrentCheckoutRoute(scope))return;
    if (!enabled && (hasVoucher.value || voucher.remoteDenial) && remoteApiEnabled && product.value?.productType === 'DEVICE') {
      tradeinAvailable.value = false;
      await retryCheckoutCapacity();
      if (!isCurrentCheckoutRoute(scope)) return;
    }
    saveVoucherPreference(scope, enabled);
  }catch{if(isCurrentCheckoutRoute(scope))toast.warn(t.value.store.coRecoverOriginalOrder);}
  finally{voucherSelecting.value=false;}
}
const voucherMatch = computed(() => {
  if (trialConversionMode.value) return null;
  if(!voucherAutomatic.value)return null;
  const p = product.value;
  if (!p) return null;
  // Canonical E3 submit owns the complete quote and wallet debit. Client-side
  // voucher stacking is not part of that command and therefore fails closed.
  if (remoteApiEnabled && tradein.appliedTradein?.canonicalQuote) return null;
  return voucher.bestVoucherFor(p.id, p.price);
});
const voucherDiscount = computed(() => createdCheckoutOrder.value?.discountUsdt ?? pendingCheckoutCreate.value?.discount ?? voucherMatch.value?.discountUSD ?? 0);
const hasVoucher = computed(() => voucherDiscount.value > 0);
const voucherDiscountText = computed(() => formatAmount(voucherDiscount.value));

// ─── FEAT-DEV02 旧机抵扣 ─────────────────────────────────────────────────
// retire 流(设备页下架)或本页 choice 弹层确认后,tradein.appliedTradein 携带
// {oldDeviceId, targetKind};目标与本单 SKU 匹配且旧机仍在时生效；远端旧任务由升级命令取消。
// Mock 路径继续要求无运行中任务。
// 生效。抵扣只减应付,永不入余额;真值 server-authoritative(POST /api/orders
// 服务端同事务复算+下架)。
const appliedTradeinView = computed(() => {
  if (!remoteApiEnabled && !DEFAULT_TRADEIN_CONFIG.enabled) return null;
  // 试用转化单不叠加旧机抵扣(规格未定义四重叠加,intercept 早就不弹);展示 / 结算两条解析路径同一条闸,
  // 别处挂进来的抵扣上下文在转化单上一律不生效(审计 R7 P1:护栏只焊在 intercept)。
  if (trialConversionMode.value) return null;
  const a = tradein.appliedTradein;
  const p = product.value;
  if (!a || !p || a.targetKind !== p.id) return null;
  const device = app.devices.find((d) => d.id === a.oldDeviceId);
  if (!device || isGiftTrialDevice(device) || (!remoteApiEnabled && isDeviceTaskBlocked(device))) return null;
  const quote = a.canonicalQuote;
  if (remoteApiEnabled && (!quote || quote.sourceDeviceId !== Number(device.id)
      || quote.targetProductNo !== p.id)) return null;
  const credit = quote?.discountUsdt ?? computeTradeInCredit(
      getTradeinSourcePrice(device),
      Math.max(0, device.cumulativeEarningsUsdt ?? 0),
      p.price,
    );
  // canonicalQuote 只随通过了上面四道校验的视图外露:净额 / 卡费 / 容量闸都读这里,不再直读全局槽
  // (审计 R6 P1:抵扣行因设备失效消失后,总额却仍按槽里的折后价展示、卡费仍归 0)。
  return credit > 0 ? { device, credit, canonicalQuote: quote ?? null } : null;
});
const activeTradeinQuote = computed(() => remoteApiEnabled ? appliedTradeinView.value?.canonicalQuote ?? null : null);
const reviewPrecision = computed(() => activeTradeinQuote.value ? 6 : 2);

function sameTradeinTerms(previous: CanonicalTradeinQuote, current: CanonicalTradeinQuote): boolean {
  return previous.sourceDeviceId === current.sourceDeviceId
    && previous.sourceRowVersion === current.sourceRowVersion
    && previous.targetProductNo === current.targetProductNo
    && previous.targetDeviceStatus === current.targetDeviceStatus
    && previous.targetPriceUsdt === current.targetPriceUsdt
    && previous.discountUsdt === current.discountUsdt
    && previous.payableUsdt === current.payableUsdt;
}

const tradeinQuoteAccess = shallowRef<{ source: number; target: string; access: PaymentAccess; retryAt: number } | null>(null);
const tradeinCommandAccess = shallowRef<{ key: string; access: PaymentAccess } | null>(null);
const tradeinReview = shallowRef<{ key: string; quote: CanonicalTradeinQuote } | null>(null);
const originalTradein = shallowRef<CheckoutTradeinRecovery | null>(null);
const unpaidTradein = shallowRef<CheckoutTradeinRecovery | null>(null);
function tradeinOrderLine(original: CheckoutTradeinRecovery) {
  const quote = original.tradeinQuote;
  const productName = productDisplayName(quote.targetProductNo, t.value.headerTitles.storeProduct, quote.targetProductName);
  return capacityOrderLine({ productName, payableUsdt: checkoutTradeinDue(original) }, 6);
}
const tradeinUnpaidView = computed(() => {
  const original = unpaidTradein.value;
  if (!original || !remoteTradeinRecoveryError.value) return null;
  return { title: t.value.tradein.tradeinUnpaid, line: tradeinOrderLine(original),
    note: t.value.tradein.recoveryNoReorder, busy: remoteTradeinRecoveryBusy.value };
});
async function resumeUnpaidTradein() {
  const original = unpaidTradein.value;
  if (!original || remoteTradeinRecoveryBusy.value || checkoutLeaving.value) return;
  await resumePendingRemoteTradein(captureCheckoutRoute(), { resumeUnpaidKey: original.commandKey, recoverDenied: true });
}
const tradeinInputChanged = ref(false);
type TradeinLayerRecovery = PurchasePaymentReadDenial & {
  eligibility?: 'refused' | 'unavailable';
};
const tradeinLayerDenial = shallowRef<TradeinLayerRecovery | null>(null);
const tradeinReviewRefusal = shallowRef<{ key: string; reason: string } | null>(null);
const tradeinQuotePath = "/api/app/trade-in/quote";
function tradeinReviewRefusalReason(cause: unknown) {
  if (isApiRefusal(cause, 409, "TRADEIN_SOURCE_NOT_ACTIVE_OR_NOT_OWNED", "TRADEIN_DISABLED")
      || isApiRefusal(cause, 403, "TRADEIN_ELIGIBILITY_NOT_MET")) return asApiError(cause).message;
}
const tradeinReadDenial = computed(() => {
  const access = [tradeinCommandAccess.value?.access, remotePurchaseEligibilityAccess.value, tradeinQuoteAccess.value?.access]
    .find(value => value?.status === "denied");
  return access?.status === "denied" ? access.cause : tradeinLayerDenial.value?.cause;
});
// A trade-in review the server has decided (review T07): the reason in words (06 §6.1, no codes) and one exit, choosing the
// device again when the old one cannot be traded in, else back to the store. The original key was never accepted, so nothing
// was charged.
const tradeinRefusalView = computed(() => {
  const reason = !unpaidTradein.value && (tradeinLayerDenial.value?.eligibility === 'refused'
    ? 'TRADEIN_ELIGIBILITY_NOT_MET' : tradeinReviewRefusal.value?.reason);
  if (!reason) return null;
  if (reason === "TRADEIN_SOURCE_NOT_ACTIVE_OR_NOT_OWNED")
    return { title: flowCopy.value.rejectTradeinBusyTitle, note: flowCopy.value.noCharge, exitLabel: t.value.store.coChooseOtherDevice, exit: () => void navTo("/pages/me/devices") };
  return { title: reason === "TRADEIN_DISABLED" ? t.value.tradein.errReplaceUnavailable : flowCopy.value.rejectConditionsUnmetTitle,
    note: flowCopy.value.noCharge, exitLabel: t.value.store.coBackToStore, exit: goStore };
});
const tradeinEligibilityUnavailable = computed(() => tradeinLayerDenial.value?.eligibility === 'unavailable');
const tradeinRecoveryText = computed(() => tradeinInputChanged.value ? purchaseRecoveryCopy(locale.code).changed
  : tradeinReadDenial.value ? geoPolicyUserMessage(tradeinReadDenial.value, t.value.geoPolicy) || t.value.rewards.readDenied
  : tradeinLayerDenial.value?.eligibility === 'unavailable' ? t.value.store.purchaseEligibilityError
  : t.value.tradein.recoveryChecking);
watch([() => app.accountBindingEpoch, productId, () => apiRuntimeConfig.environment, () => apiRuntimeConfig.baseUrl], () => {
  tradeinQuoteAccess.value = tradeinCommandAccess.value = null;
  originalTradein.value = null;
  unpaidTradein.value = null;
  tradeinReview.value = null;
  tradeinInputChanged.value = false;
  tradeinLayerDenial.value = null;
  tradeinReviewRefusal.value = null;
}, { flush: "sync" });

function readTradeinQuoteAccess(source: number, target: string): PaymentAccess {
  const value = tradeinQuoteAccess.value;
  return value?.source === source && value.target === target ? value.access : { status: "pending" };
}

async function readCheckoutTradeinQuote(scope: CheckoutRouteScope, reviewed: CanonicalTradeinQuote,
  current: () => boolean, recoverDenied = false) {
  const source = reviewed.sourceDeviceId, target = reviewed.targetProductNo;
  const previous = readTradeinQuoteAccess(source, target);
  const cached = tradeinQuoteAccess.value;
  if (cached?.source === source && cached.target === target && Date.now() < cached.retryAt
      || previous.status === "denied" && !recoverDenied) return null;
  const setAccess = (access: PaymentAccess, retryAt = 0) => { tradeinQuoteAccess.value = { source, target, access, retryAt }; };
  const environment = apiRuntimeConfig.environment, baseUrl = apiRuntimeConfig.baseUrl;
  const applies = () => current() && environment === apiRuntimeConfig.environment && baseUrl === apiRuntimeConfig.baseUrl;
  if (!applies()) return null;
  if (app.devices.some(device => device.id === String(source) && isGiftTrialDevice(device))) {
    setAccess({ status: "changed" });
    return null;
  }
  if (previous.status !== "denied") setAccess({ status: "pending" });
  try {
    const fresh = await deviceE3Api.quote(source, target);
    if (!applies()) return null;
    if (fresh.sourceDeviceId !== source || fresh.targetProductNo !== scope.productNo)
      throw new Error("E3_TRADEIN_QUOTE_REQUIRED");
    setAccess(paymentAccessReady);
    return fresh;
  } catch (cause) {
    if (applies()) {
      const refusal = tradeinReviewRefusalReason(cause);
      const failure: PaymentAccess = refusal ? { status: "changed" } : paymentReadFailure(cause, tradeinQuotePath, "POST");
      setAccess(!refusal && previous.status === "denied" && failure.status !== "denied" ? previous : failure,
        failure.status === "limited" ? failure.retryNotBefore : 0);
    }
    throw cause;
  }
}

function applyChangedTradeinQuote(fresh: CanonicalTradeinQuote, afterRefusal = false) {
  tradein.applyTradein(String(fresh.sourceDeviceId), fresh.targetProductNo as DeviceKind, fresh, tradeinOwner);
  step.value = "select-payment";
  if (afterRefusal) toast.warn(flowCopy.value.rejectTradeinRequotedTitle, flowCopy.value.rejectTradeinRequotedBody);
  else toast.warn(t.value.store.coTotalQuoteChanged);
}

async function refreshAppliedTradeinQuote(scope: CheckoutRouteScope, reviewed: CanonicalTradeinQuote, recoverDenied = false) {
  const fresh = await readCheckoutTradeinQuote(scope, reviewed,
    () => isCurrentCheckoutRoute(scope) && activeTradeinQuote.value === reviewed, recoverDenied);
  if (fresh && !sameTradeinTerms(reviewed, fresh)) applyChangedTradeinQuote(fresh);
  return fresh;
}
/** 支付时刻用:按**本页报价快照**里的那台设备解析抵扣,不看全局槽(兄弟实例 / 报价后的变化都不影响这一单)。 */
function resolveQuotedTradeIn(): { device: (typeof app.devices)[number]; credit: number } | null {
  const p = product.value;
  if (!quotedTradeIn || !p || trialConversionMode.value) return null;
  const device = app.devices.find((d) => d.id === quotedTradeIn!.deviceId);
  if (!device || isGiftTrialDevice(device) || (!remoteApiEnabled && isDeviceTaskBlocked(device))) return null;
  const credit = computeTradeInCredit(getTradeinSourcePrice(device), Math.max(0, device.cumulativeEarningsUsdt ?? 0), p.price);
  return credit > 0 ? { device, credit } : null;
}
const tradeinCredit = computed(() => appliedTradeinView.value?.credit ?? 0);
const hasTradein = computed(() => tradeinCredit.value > 0);
const tradeinChipText = computed(() => {
  const ti = appliedTradeinView.value;
  if (!ti) return "";
  return deviceName(t.value, ti.device) + ' · ' + reviewMoney(tradeinCredit.value, true, false, reviewPrecision.value);
});
const tradeinPlacementText = computed(() => !appliedTradeinView.value ? ""
  : (appliedTradeinView.value.canonicalQuote ? appliedTradeinView.value.canonicalQuote.targetDeviceStatus === "ACTIVE"
    : appliedTradeinView.value.device.activatedAt != null)
    ? t.value.tradein.inheritActiveHint : t.value.tradein.inheritInventoryHint);
const removedTradein = ref(false);
const reAddingTradein = ref(false);
function removeTradein() {
  if (remoteApiEnabled && remoteTradeinRecoveryRequired.value) {
    toast.warn(t.value.tradein.errPleaseRetry);
    return;
  }
  tradein.clearApplied();
  removedTradein.value = true;
}
// 移除后的找回入口(PR-D 债 #2:intercept 一次性,移除后本页原无恢复路径)。
async function reAddTradein() {
  if (app.deviceControlRestricted || app.deviceControlPreflightDenied || hasVoucher.value || reAddingTradein.value) return;
  if (remoteApiEnabled && remoteTradeinRecoveryRequired.value) {
    toast.warn(t.value.tradein.errPleaseRetry);
    return;
  }
  const scope = captureCheckoutRoute();
  reAddingTradein.value = true;
  try {
    if (remoteApiEnabled && remoteCapacityGate.pending) await checkoutCapacityRead;
    if (!isCurrentCheckoutRoute(scope) || hasVoucher.value) return;
    interceptFired = false;
    if (recoverCapacityBeforePurchase([scope.productNo], true)) return;
    const opened = await fireTradeinIntercept('interactive');
    if (!isCurrentCheckoutRoute(scope)) return;
    if (opened) removedTradein.value = false;
    else if (opened === false && checkoutFullSlots.value) toast.info(t.value.tradein.fullSlotsNoTradein);
    else if (remoteApiEnabled && opened === undefined) {
      toast.warn(t.value.tradein.errReplaceUnavailable, t.value.tradein.errPleaseRetry);
    } else if (opened === false) toast.warn(t.value.tradein.errPleaseRetry);
  } finally {
    reAddingTradein.value = false;
  }
}

const ordinaryOrderAmount = computed(() => confirmedOrderAmountUsdt(purchaseSubtotal.value, voucherMatch.value?.def));
const netPrice = computed(() => {
  if (createdCheckoutOrder.value) return createdCheckoutOrder.value.amountUsdt;
  if (pendingCheckoutCreate.value) return pendingCheckoutCreate.value.amount;
  const canonical = activeTradeinQuote.value;
  if (canonical) return canonical.payableUsdt;
  // The server trial quote states the six-decimal amount convert() settles.
  // Re-adding its parts here would round it in binary before confirmationTotal.
  const trialAmount = exactTrialDue.value;
  if (trialAmount !== undefined) return trialAmount;
  if (remoteApiEnabled && isConfirmedOrdinaryProduct()) return Number(ordinaryOrderAmount.value);
  return Math.max(
    0,
    +(
      (purchaseSubtotal.value -
        voucherDiscount.value -
        tradeinCredit.value -
        promoDiscount.value -
        trialOffsetView.value.offsetUSD -
        trialOffsetView.value.earlyDiscountUSD)
    ).toFixed(2),
  );
});
const exactTrialDue = computed(() => multiTrialCheckout.value ? trialReviewQuote.value?.amountUSD
  : remoteApiEnabled && trialConversionMode.value ? freeTrial.authoritativeQuote?.amountUSD : undefined);
const trialZeroDue = computed(() => remoteApiEnabled ? exactTrialDue.value === 0
  : trialConversionMode.value && netPrice.value === 0);
// A positive due below one cent: channels price in cents, so only the wallet can take it (R12; 0 is the no-charge confirm).
function trialDueBelowCent(amount: number | undefined): boolean {
  return amount !== undefined && amount > 0 && amount < 0.01;
}
const trialWalletOnly = computed(() => (multiTrialCheckout.value || remoteApiEnabled && trialConversionMode.value)
  && (trialExternalWalletOnly.value || trialDueBelowCent(exactTrialDue.value)
    || multiTrialCheckout.value && trialReviewOption.value?.paymentMethods.every(method => method === "WALLET") === true));
// P2-1: if the user CLAIMED a voucher that applies to this SKU but it has expired
// (so bestVoucherFor skipped it), surface a muted "已过期" note instead of silently
// showing no discount. Only when no active voucher applies.
const expiredVoucherForSku = computed(() => {
  const p = product.value;
  if (!p || hasVoucher.value) return null;
  return voucher.expiredVouchers.some((def) => voucherAppliesToSku(def, p.id));
});

// The capacity quote tells checkout whether to show the inventory notice.
// Trade-in availability is separate from permission to pay for a regular order.
let entryTradeinChecked = false;
watch([() => app.accountKey, () => app.accountBindingEpoch, productId], () => { entryTradeinChecked = false; }, { flush: "sync" });
let interceptFired = false;
let checkoutCapacityRead: Promise<boolean | undefined> | null = null;
const remoteCapacityGate = reactive(new RemoteCapacityGate());
const quotedAssignableSlots = ref<number | null>(null);
const checkoutCapacityRefusal = ref<"product-unavailable" | "purchase-conditions" | null>(null);
const checkoutCapacityTradeinRejection = ref<ReturnType<typeof tradeinPaymentRejection>>();
watch(() => tradein.replacementPaymentRefusal, refusal => {
  if (pageVisible && !promotionRoute.value && refusal?.targetProductNo === productId.value) {
    checkoutCapacityTradeinRejection.value = refusal.reason;
  }
}, { flush: 'sync' });
watch(() => tradein.appliedTradein?.canonicalQuote, quote => {
  if (quote?.targetProductNo === productId.value) checkoutCapacityTradeinRejection.value = undefined;
});
watch(() => tradein.state, selection => {
  if (selection.kind === 'replace' && selection.newKind === productId.value && selection.canonicalCapacityQuote) {
    checkoutCapacityTradeinRejection.value = undefined;
  }
});
const checkoutCapacityReadFailed = ref(false);
watch([() => app.accountKey, () => app.accountBindingEpoch], () => {
  interceptFired = false;
  tradeinAvailable.value = false;
  checkoutStockRefused.value = null;
  checkoutCapacityReadFailed.value = false;
  remoteCapacityGate.reset();
  quotedAssignableSlots.value = null;
  checkoutCapacityRefusal.value = null;
  checkoutCapacityTradeinRejection.value = undefined;
  checkoutCapacityRead = null;
  checkoutWalletRefreshSequence += 1;
  checkoutWalletRefreshing.value = false;
  quantityReady.value = false;
  invalidateCheckoutRoute();
  clearRemotePurchaseEligibility();
  // Checkout progress is money state owned by one account. Clear every
  // projection immediately so a late response cannot expose account A's order
  // after the session has switched to account B.
  confirming = false;
  orderId.value = null;
  createdCheckoutOrder.value = null;
  pendingCheckoutCreate.value = null;
  pendingCreatePointer.value = null;
  pendingCreateReadDenial.value = undefined;
  checkoutPaymentCommandDenial.value = undefined;
  checkoutPaymentCommandPending.value = undefined;
  foregroundTradeinSignature = null;
  originalCheckoutClosed.value = null;
  failedKnownOrderNo.value = null;
  confirmedMissingCreateKey.value = null;
  pendingCreateFound.value = false;
  pendingCreateReplayBusy.value = false;
  originalOrderNavigationFailed.value = false;
  paymentBlocked.value = '';
  settledResultReplay.value = false;
  confirmedCheckoutPayment.value = null;
  confirmedCheckoutTradein.value = null;
  confirmedCheckoutCapacity.value = null;
  checkoutResultReadDenial.value = undefined;
  checkoutLeaveError.value = '';
  cancelBlockedOpen.value = false;
  cancelBlockedPayment.value = null;
  checkoutLeaving.value = false;
  closePaymentSheet();
  remoteOrderFailure.value = null;
  receiptWriteFailure.value = null;
  receiptRetrying.value = false;
  restoreReceiptRecovery();
  remoteTradeinRecoveryRequired.value = false;
  keepCheckoutRecovery.value = null;
  remoteTradeinRecoveryError.value = false;
  remoteTradeinRecoveryBusy.value = false;
  remoteOrderCommandKey.clear();
  activeSession.value = null;
  // 正开着的确认框渲染的是上一个账号的商品名与金额 —— 一并收掉。
  if (dialogsOpen > 0) useUI().clearConfirmsBy(dialogOwner);
  step.value = "select-payment";
  // Cookie restoration can invalidate onLoad's guest scope before its new-order
  // gates run. Resume the same full read path for the newly bound account;
  // initializeCheckout still recovers an original command before new quotes.
  if (remoteApiEnabled && checkoutRouteInitialized && pageAlive && pageVisible) void initializeCheckout(beginCheckoutRoute());
});
function missingTradeinSource(eligibility: CanonicalTradeinEligibility): boolean {
  return eligibility.eligible && eligibility.sources.some(source => source.eligible
    && !app.devices.some(device => device.id === String(source.sourceDeviceId)));
}

function paidTradeinSourceIds(eligibility: CanonicalTradeinEligibility | null, productNo: string): string[] {
  if (!eligibility?.eligible || eligibility.targetProductNo !== productNo) return [];
  return eligibility.sources.filter(source => source.eligible && app.devices.some(device =>
    device.id === String(source.sourceDeviceId) && !isGiftTrialDevice(device) && device.kind !== "phone" && device.paidPriceUsdt > 0))
    .map(source => String(source.sourceDeviceId));
}

async function fireTradeinIntercept(mode: 'entry' | 'review' | 'interactive' | 'foreground' = 'review'): Promise<boolean | undefined> {
  if (interceptFired || checkoutOutOfStock.value || checkoutEligibilityBlock.value || trialConversionMode.value
      || (remoteApiEnabled && !confirmedOrdinaryProduct.value)) return;
  if (remoteApiEnabled && !foregroundReadAllowed()) {
    checkoutCapacityReadFailed.value = true;
    return;
  }
  interceptFired = true;
  if (mode === 'entry') entryTradeinChecked = true;
  const p = product.value;
  if (p?.productType !== "DEVICE") return;
  const kind = p.id as DeviceKind;
  if (tradein.appliedTradein?.targetKind === kind) {
    const reviewed = activeTradeinQuote.value;
    if (reviewed && p.price !== reviewed.targetPriceUsdt)
      await refreshAppliedTradeinQuote(captureCheckoutRoute(), reviewed).catch(() => null);
    return;
  }
  if (remoteApiEnabled) {
    if (app.deviceControlRestricted || app.deviceControlPreflightDenied) {
      quotedAssignableSlots.value = null;
      checkoutCapacityReadFailed.value = false;
      checkoutCapacityRefusal.value = null;
      checkoutCapacityTradeinRejection.value = undefined;
      tradeinAvailable.value = false;
      return false;
    }
    if (remoteCapacityGate.pending) return checkoutCapacityRead ?? undefined;
    const requestScope = captureCheckoutRoute();
    if (mode === "interactive") {
      if (!confirmedOrdinaryProduct.value || hasVoucher.value || hasOriginalCheckout.value || activeSession.value) return;
      const eligibility = await deviceE3Api.eligibility(p.id).catch((error) => {
        if (isRobotOperationForbidden(error)) {
          app.markDeviceControlPreflightDenied(requestScope.accountKey, requestScope.accountEpoch);
        }
        return null;
      });
      if (!isCurrentCheckoutRoute(requestScope) || !eligibility || eligibility.targetProductNo !== p.id) return;
      if (missingTradeinSource(eligibility)) {
        if (!await app.refreshRemoteFleet() || !isCurrentCheckoutRoute(requestScope)) return;
      }
      const sourceIds = paidTradeinSourceIds(eligibility, p.id);
      if (!confirmedOrdinaryProduct.value || hasVoucher.value || hasOriginalCheckout.value || activeSession.value) return;
      if (recoverCapacityBeforePurchase([kind], true)) return true;
      tradeinAvailable.value = sourceIds.length > 0;
      if (tradeinAvailable.value) tradein.showChoice(kind, p.price, sourceIds);
      return tradeinAvailable.value;
    }
    checkoutCapacityRefusal.value = null;
    checkoutCapacityRead = remoteCapacityGate.resolve(
      async () => {
        const eligibilityPromise = deviceE3Api.eligibility(p.id).catch((error) => {
          if (isRobotOperationForbidden(error)) {
            app.markDeviceControlPreflightDenied(requestScope.accountKey, requestScope.accountEpoch);
          }
          throw error;
        });
        const { capacity, eligibility } = await resolveTradeinCheckoutPreflight(
          eligibilityPromise, deviceE3Api.capacityQuote(p.id),
        );
        return { ...capacity, eligibility };
      },
      () => {},
      () => isCurrentCheckoutRoute(requestScope),
    ).then(async ({ assignableSlots, eligibility }) => {
      if (!isCurrentCheckoutRoute(requestScope)) return;
      quotedAssignableSlots.value = assignableSlots ?? null;
      checkoutCapacityReadFailed.value = false;
      checkoutCapacityTradeinRejection.value = undefined;
      tradeinAvailable.value = paidTradeinSourceIds(eligibility, p.id).length > 0;
      if (mode !== "entry" || !eligibility?.eligible || hasVoucher.value) return tradeinAvailable.value;
      if (missingTradeinSource(eligibility) && !await app.refreshRemoteFleet()) return tradeinAvailable.value;
      if (!isCurrentCheckoutRoute(requestScope)) return;
      const sourceIds = paidTradeinSourceIds(eligibility, p.id);
      tradeinAvailable.value = sourceIds.length > 0;
      if (!tradeinAvailable.value) return false;
      if (voucherAutomatic.value && voucher.remoteStatus !== "ready" && !await voucher.revalidateRemote()) return true;
      if (!isCurrentCheckoutRoute(requestScope) || !confirmedOrdinaryProduct.value || !canPreviewPurchasePlacement.value || hasVoucher.value
          || checkoutOutOfStock.value || checkoutEligibilityBlock.value || tradein.state.kind !== "none") return;
      if (recoverCapacityBeforePurchase([kind]) || refusedCapacityTarget === kind) return true;
      tradein.showChoice(kind, p.price, sourceIds);
      return true;
    }).catch((error): undefined => {
      const failure = asApiError(error);
      if (isRobotOperationForbidden(failure)) {
        app.markDeviceControlPreflightDenied(requestScope.accountKey, requestScope.accountEpoch);
      }
      if (!isCurrentCheckoutRoute(requestScope)) return;
      quotedAssignableSlots.value = null;
      if (isRobotOperationForbidden(failure) || app.deviceControlPreflightDenied) {
        checkoutCapacityReadFailed.value = false;
        checkoutCapacityRefusal.value = null;
        checkoutCapacityTradeinRejection.value = undefined;
        tradeinAvailable.value = false;
        return;
      }
      if (checkoutQuoteBlock(failure) === 'outOfStock') {
        checkoutStockRefused.value = true;
      } else if (isApiRefusal(failure, 409, "TRADEIN_TARGET_NOT_ACTIVE", "TRADEIN_TARGET_NOT_RELEASED")) {
        checkoutCapacityRefusal.value = "product-unavailable";
      } else if (isApiRefusal(failure, 403, "PURCHASE_GATE_NOT_MET", "PURCHASE_GATE_SOLD_OUT")) {
        checkoutCapacityRefusal.value = "purchase-conditions";
      }
      const tradeinRejection = tradeinPaymentRejection(failure);
      checkoutCapacityReadFailed.value = !checkoutOutOfStock.value && !checkoutCapacityRefusal.value && !tradeinRejection;
      if (!checkoutCapacityReadFailed.value) checkoutCapacityTradeinRejection.value = tradeinRejection;
      tradeinAvailable.value = false;
    });
    return checkoutCapacityRead;
  }
  // Mock/demo keeps the isolated local eligibility composer.
  const { canTradeIn, tradeInSources } = useDeviceEligibility(kind);
  // Local/demo mode retains its isolated composer. Remote mode above never
  // reaches browser-owned replacement or order/device writes.
  if (canTradeIn.value && tradeInSources.value.length > 0) {
    tradeinAvailable.value = true;
    if (mode !== "interactive" && (mode !== "entry" || hasVoucher.value)) return true;
    tradein.showChoice(kind, p.price, tradeInSources.value.map((d) => d.id));
    return true;
  }
  return false;
}
async function retryCheckoutCapacity() {
  if (!foregroundReadAllowed()) return;
  if (remoteCapacityGate.pending) { await checkoutCapacityRead; return; }
  interceptFired = false;
  await fireTradeinIntercept();
}
const checkoutBackHref = computed(() => promotionRoute.value
  ? promotionRoute.value.orderNo
    ? '/pages/store/order-detail?id=' + encodeURIComponent(promotionRoute.value.orderNo)
    : promotionRoute.value.fromBundle ? '/pages/store/bundle' : promotionStoreHref(promotionRoute.value.activityId,promotionRoute.value)
  : product.value ? '/pages/store/detail?id=' + encodeURIComponent(product.value.id) : '/pages/store/store');
const { imageSrc: checkoutImage, imageError: checkoutImageError } = useProductImage(
  () => trialOriginal.value ? trialOriginal.value.device.imageUrl ?? undefined : product.value?.imageUrl);
const voucherDetailsOpen = ref(false);
/** Arrow keys on the voucher choices: two choices, so any arrow selects the other one; focus follows the choice that ends up checked (03 §3.5). */
async function moveVoucherChoice(automatic: boolean) {
  if (!canChangeVoucher(!automatic)) return;
  // uni-app hands handlers a normalized target: find the radio through the focused element's group.
  const group = (document.activeElement as HTMLElement | null)?.closest('[role="radiogroup"]');
  await selectAutomaticVoucher(!automatic);
  await nextTick();
  // A failed selection leaves the old choice checked: focus stays with the one tab stop. Only while focus is still in the group
  // (or on nothing): a user who moved on during the wait keeps their place.
  const active = document.activeElement;
  if (group?.isConnected && (!active || active === document.body || group.contains(active)))
    group.querySelector<HTMLElement>(`[role="radio"][data-automatic="${voucherAutomatic.value}"]`)?.focus();
}

const step = ref<Step>("select-payment");
const payment = ref<string>(remoteApiEnabled ? "nexgrid-wallet" : "usdt-bep20");
const quantitySwitching = ref(false);
const quantityReady = ref(false);
const orderId = ref<string | null>(null);
const remoteOrderFailure = ref<string | null>(null);
const CHECKOUT_RECEIPT_RECOVERY_KEY = "nexgrid-checkout-receipt-recovery-v1";
type CheckoutReceiptRecovery = { accountKey: string; draft: ReceiptDraft; orderId: string; productId?: string };
const receiptWriteFailure = ref<CheckoutReceiptRecovery | null>(null);
const receiptRetrying = ref(false);
// Re-entry guard for the confirm→pay tap (mirrors source confirmingRef) —
// prevents a double-tap from racing the step transition.
let confirming = false;
// Retries of one visible confirmation must resolve to the same server command;
// navigating back to payment selection intentionally starts a new checkout.
const remoteOrderCommandKey = new StableCommandKey();
const REMOTE_CHECKOUT_COMMANDS_KEY = "nexgrid-remote-checkout-commands-v1";
type RemoteCheckoutCommands = { commands?: Record<string, string> };
// Freeze the canonical quote and endpoint after any remote mutation attempt;
// an ambiguous-success retry must never switch from trade-in to /api/orders.
const remoteTradeinRecoveryRequired = ref(false);
const remoteTradeinRecoveryError = ref(false);
const remoteTradeinRecoveryBusy = ref(false);
watch(remoteTradeinRecoveryRequired, required => {
  if (!required) originalTradein.value = null;
}, { flush: "sync" });
// Snapshot "was empty before this checkout" BEFORE createOrder increments it.
const wasEmptyBefore = ref(orders.orders.length === 0);
const firstOrderCelebrating = ref(false);
// Remote purchases settle in one server transaction. Once the receipt and order
// readback prove payment and activation, replay the original confirmed →
// activating → live presentation (PRD §7.3.1/§7.3.4). Time only paces a result
// that is already settled; it never decides one.
const settledResultReplay = ref(false);
const confirmedCheckoutPayment = shallowRef<{ receipt: PaidOrderReceipt; account: ReturnType<typeof captureAccountScope>;
  productNo: string; paymentKey: string | null } | null>(null);
const confirmedCheckoutTradein = shallowRef<{ receipt: CanonicalTradeinResult; account: ReturnType<typeof captureAccountScope>; productNo: string } | null>(null);
const confirmedCheckoutCapacity = shallowRef<{ receipt: CanonicalTradeinResult | CanonicalCapacityKeepResult;
  account: ReturnType<typeof captureAccountScope>; commandKey: string; productNo: string; recoverDenied: () => Promise<void> } | null>(null);
const verifiedCheckoutCapacity = computed(() => {
  void app.accountBindingEpoch;
  const payment = confirmedCheckoutCapacity.value;
  if (!payment || !isCurrentAccountScope(payment.account)) return null;
  const owned = promotionRoute.value ? promotionCheckout.value?.keepRecovery?.commandKey === payment.commandKey
    : payment.productNo === productId.value && payment.receipt.orderNo === orderId.value;
  return owned ? payment : null;
});
provide(checkoutCapacityPaidKey, (original, recoverDenied) => {
  const recovery = promotionRoute.value ? promotionCheckout.value?.keepRecovery : keepCheckoutRecovery.value;
  const target = (original.quote ?? original).targetProductNo;
  if (recovery?.commandKey !== original.key || recovery.target !== target) return;
  confirmedCheckoutCapacity.value = { receipt: original.receipt, account: captureAccountScope(),
    commandKey: original.key, productNo: target, recoverDenied };
  if (promotionRoute.value) return;
  orderId.value = original.receipt.orderNo;
  if (!settledResultReplay.value) presentSettledPurchase(false);
});
const checkoutResultReadDenial = shallowRef<unknown>();
const verifiedCheckoutPayment = computed(() => {
  void app.accountBindingEpoch;
  const payment = confirmedCheckoutPayment.value;
  return payment && payment.productNo === productId.value && isCurrentAccountScope(payment.account)
    && payment.receipt.orderNo === orderId.value ? payment : null;
});
const verifiedCheckoutTradein = computed(() => {
  void app.accountBindingEpoch;
  const purchase = confirmedCheckoutTradein.value;
  return purchase && purchase.productNo === productId.value && isCurrentAccountScope(purchase.account)
    && purchase.receipt.orderNo === orderId.value ? purchase.receipt : null;
});
const checkoutResultReadDenied = computed(() => settledResultReplay.value && Boolean(checkoutResultReadDenial.value || orders.remoteListDenied));
const paidTradeinOrderReadDenied = computed(() => !!verifiedCheckoutTradein.value && checkoutResultReadDenied.value);
const checkoutResultPaymentConfirmed = computed(() => !checkoutResultReadDenied.value
  || !!(verifiedCheckoutPayment.value || verifiedCheckoutTradein.value || verifiedCheckoutCapacity.value));
const checkoutResultDenialMessage = computed(() => checkoutResultReadDenied.value
  ? geoPolicyUserMessage(checkoutResultReadDenial.value || orders.remoteListDenial, t.value.geoPolicy) || flowCopy.value.orderDataDenied : undefined);
const checkoutResultAmount = computed(() => {
  const receipt = verifiedCheckoutPayment.value?.receipt;
  const replacement = verifiedCheckoutTradein.value ?? verifiedCheckoutCapacity.value?.receipt;
  if (!checkoutResultReadDenied.value && completedOrder.value) {
    if (completedOrder.value.paidTotal !== undefined) return completedOrder.value.paidTotal;
    if (!replacement?.paymentMethod) return completedOrder.value.total;
  }
  if (receipt) return receipt.paymentMethod === "WALLET" ? receipt.amountUsdt : receipt.paidTotalUsdt ?? receipt.amountUsdt;
  if (replacement) return replacement.paymentMethod ? replacement.paidTotalUsdt ?? null : replacement.walletDebitUsdt;
});
const checkoutResultCurrency = computed(() => ((!checkoutResultReadDenied.value ? completedOrder.value?.paymentMethod : undefined)
  ?? verifiedCheckoutPayment.value?.receipt.paymentMethod ?? verifiedCheckoutTradein.value?.paymentMethod
  ?? verifiedCheckoutCapacity.value?.receipt.paymentMethod) === "HDPAY_BANK" ? "USD" : "USDT");
watch(() => orders.remoteListDenial, denial => {
  if (denial && !verifiedCheckoutCapacity.value && (settledResultReplay.value || verifiedCheckoutPayment.value)) checkoutResultReadDenial.value = denial;
}, { flush: "sync" });
let forgetSettledOrder: (() => void) | null = null;
function presentSettledPurchase(firstHardwareOrder: boolean, onResultShown: (() => void) | null = null) {
  firstOrderCelebrating.value = firstHardwareOrder;
  forgetSettledOrder = onResultShown;
  settledResultReplay.value = true;
  step.value = "confirmed";
  // CheckoutResult renders the authoritative result and owns only its
  // presentation timing; the order status alone decides success.
  void nextTick(() => { if (pageAlive && settledResultReplay.value) { forgetSettledOrder?.(); forgetSettledOrder = null; } });
}
const checkoutResultState = computed(() => checkoutResultReadDenied.value ? 'error'
  : (verifiedCheckoutTradein.value && remoteTradeinRecoveryRequired.value || verifiedCheckoutCapacity.value && keepCheckoutTarget.value) ? 'processing' : completedOrder.value?.status === 'activated' ? 'activated'
  : completedOrder.value?.status === 'inventory' ? 'inventory' : completedOrder.value?.status === 'provisioning_failed' ? 'failed' : 'processing');
const conversations = useConversations();
function contactResultSupport() {
  const orderNo = completedOrder.value?.id ?? verifiedCheckoutPayment.value?.receipt.orderNo
    ?? verifiedCheckoutTradein.value?.orderNo ?? verifiedCheckoutCapacity.value?.receipt.orderNo;
  if (!orderNo) return;
  void openOrderAdvisorChat(conversations, orderNo, () => pageAlive);
}
// Support from the unreadable original-purchase state: there is no order number to copy, only the chat to open.
const recoverySupportOpening = ref(false);
async function openRecoverySupport() {
  if (recoverySupportOpening.value) return;
  recoverySupportOpening.value = true;
  try { const route = await advisorChatRoute(conversations); if (pageAlive) void navTo(route); }
  finally { recoverySupportOpening.value = false; }
}
const tradeinInputConflict = computed(() => {
  if (!tradeinInputChanged.value) return null;
  const orderNo = verifiedCheckoutTradein.value?.orderNo ?? null;
  const cause = tradeinReadDenial.value;
  return {
    orderNo,
    orderHref: orderNo ? `/pages/store/order-detail?id=${encodeURIComponent(orderNo)}` : null,
    checkingOriginal: !orderNo && !cause,
    cause,
  };
});
// The 409 result in words (S09): which original it waits on, or the refusal, or the check still under way.
const tradeinConflictView = computed(() => {
  const conflict = !unpaidTradein.value && tradeinInputConflict.value;
  if (!conflict) return null;
  const changedTitle = purchasePaymentCopy(locale.code).changedTitle;
  if (conflict.orderHref) return { title: changedTitle, note: purchaseRecoveryCopy(locale.code).original, checking: false };
  if (conflict.cause) return { title: changedTitle, note: geoPolicyUserMessage(conflict.cause, t.value.geoPolicy) || t.value.rewards.readDenied, checking: false };
  return { title: changedTitle, note: t.value.tradein.recoveryCheckingNote, checking: true };
});
const tradeinCheckingView = computed(() => {
  const original = originalTradein.value;
  if (!original || !remoteTradeinRecoveryError.value || unpaidTradein.value || tradeinRefusalView.value
      || tradeinLayerDenial.value?.eligibility === 'unavailable'
      || tradeinConflictView.value || original.tradeinInputChanged || tradeinInputChanged.value || tradeinReadDenial.value) return null;
  return { title: t.value.tradein.recoveryPending, line: tradeinOrderLine(original),
    note: t.value.tradein.recoveryCheckingNote };
});
const checkoutResultReading = ref(false);
async function refreshCheckoutResult(recoverDenied = false) {
  const orderNo = orderId.value;
  if (!orderNo || !pageAlive || !pageVisible || checkoutResultReading.value) return;
  const scope = captureCheckoutRoute();
  checkoutResultReading.value = true;
  try {
    const lookup = await orders.lookupRemoteOrder(orderNo, { recoverDenied });
    if (!lookup?.isCurrent() || !lookup.order || !isCurrentCheckoutRoute(scope) || orderId.value !== orderNo) return;
    checkoutResultReadDenial.value = undefined;
    const paid = verifiedCheckoutPayment.value;
    if (!paid || !["activated", "inventory", "provisioning_failed"].includes(lookup.order.status)) return;
    if (paid.paymentKey) clearOrderAction(scope.accountKey, orderNo, paid.paymentKey);
    retireRemoteOrderKey();
    forgetCheckoutOrder(scope.accountKey, scope.productNo, orderNo);
  } finally { checkoutResultReading.value = false; }
}
// Open the warehouse on a fresh stack: back returns to Me, never to this finished result.
function viewPurchasedDevices() { void navReset('/pages/me/devices'); }
// First paid order and the item is hardware (Cloud Share is not a device).
function isFirstHardwareOrder(orderNo: string): boolean {
  return product.value?.productType !== "SHARE"
    && !orders.orders.some((order) => order.id !== orderNo && order.paidAt != null);
}

function restoreReceiptRecovery() {
  const accountKey = orders.currentAccountKey();
  const row = readAccountRow<CheckoutReceiptRecovery>(CHECKOUT_RECEIPT_RECOVERY_KEY, accountKey);
  // 恢复行只属于它那笔结算的商品页(老行没有 productId → 兼容放行);别的商品的结算页不被它劫持。
  const diskRow = row?.accountKey === accountKey && row.orderId === row.draft?.ref
      && (!row.productId || row.productId === productId.value)
    ? row
    : null;
  // 磁盘没有行时,内存里同账号的卡**保留**:恢复行自己也可能写不进去(它与收据走同一层 storage),
  // 那张卡是用户手上唯一的补写入口,不能被一次 onShow 抹掉(审计 R6 P0)。换号 → 别人的卡才清。
  const memRow = receiptWriteFailure.value?.accountKey === accountKey ? receiptWriteFailure.value : null;
  receiptWriteFailure.value = diskRow ?? memRow;
}

function persistReceiptRecovery(failure: CheckoutReceiptRecovery) {
  receiptWriteFailure.value = failure;
  // 恢复行也写不进去 = 连补写入口都留不住:登记待对账 + 给交易号(钱与单都对,只缺凭据)。
  if (!writeAccountRow<CheckoutReceiptRecovery>(CHECKOUT_RECEIPT_RECOVERY_KEY, failure.accountKey, failure)) {
    reportStuckFunds(app.captureMoney(), failure.orderId, "receipt");
  }
}

function clearReceiptRecovery(accountKey = orders.currentAccountKey()) {
  // persist-verdict-ok: 清不掉最多让卡多露一次;补写走 postReceiptOnce 按 ref 幂等,不会写出第二条收据
  writeAccountRow<CheckoutReceiptRecovery | null>(CHECKOUT_RECEIPT_RECOVERY_KEY, accountKey, null);
}

function retryReceiptWrite() {
  const failure = receiptWriteFailure.value;
  if (!failure || receiptRetrying.value) return;
  if (failure.accountKey !== orders.currentAccountKey()) {
    restoreReceiptRecovery();
    return;
  }
  receiptRetrying.value = true;
  try {
    if (!postReceiptOnce(failure.draft)) return; // 按 ref 幂等:恢复行清不掉再点一次也不会写出第二条
    receiptWriteFailure.value = null;
    clearReceiptRecovery(failure.accountKey);
    // 补写成功接续的是那笔已成交的订单;本页若还持有一张新开的发票,不能让它绕过咽喉活成孤儿票。
    dropActiveSession();
    orderId.value = failure.orderId;
    step.value = "activating";
  } finally {
    receiptRetrying.value = false;
  }
}

const isCard = computed(() => payment.value === "card");
const reservedSlots = computed(() => (trialReservesSlotNow() ? 1 : 0));
const cappedRaw = computed(() => (app.remoteSlotsUsed ?? app.activeSlotCount + reservedSlots.value) >= app.slotCap);
const checkoutCapacityRequired = computed(() => remoteApiEnabled && !trialConversionMode.value
  && !hasLegacyTrialBalance() && product.value?.productType === "DEVICE");
const canPreviewPurchasePlacement = computed(() => checkoutCapacityRequired.value && !hasOriginalCheckout.value
  && !activeSession.value && !resumeSessionId && !remoteTradeinRecoveryRequired.value
  && tradein.appliedTradein?.targetKind !== productId.value);
const checkoutFullSlots = computed(() => canPreviewPurchasePlacement.value
  && (remoteCapacityGate.decision === "INVENTORY_ONLY"
    || (quotedAssignableSlots.value ?? (app.remoteSlotsUsed === null ? null : Math.max(0, app.slotCap - app.remoteSlotsUsed))) === 0));
const checkoutCapacityBlocked = computed(() => !hasOriginalCheckout.value
  && checkoutCapacityRequired.value && (checkoutCapacityRefusal.value === "purchase-conditions"
    || (checkoutCapacityTradeinRejection.value && !!appliedTradeinView.value?.canonicalQuote)));
const checkoutCapacityMessage = computed(() => checkoutCapacityRefusal.value === "purchase-conditions" ? t.value.store.coCapacityPurchaseConditions
  : checkoutCapacityTradeinRejection.value ? flowCopy.value[checkoutCapacityTradeinRejection.value] : "");
const pendingTrialPurchase = computed(() => trialExternalConfirming.value || freeTrial.legacyConversionPending);
const checkoutTrayBlock = computed(() => (legacyTrialResultOwner.value || trialRoute.value && pendingTrialPurchase.value) ? purchaseCopy.value.coConfirming
  : checkoutOutOfStock.value || originalCheckoutOutOfStock.value ? t.value.store.temporarilyOutOfStock
  : checkoutEligibilityBlock.value || (checkoutCapacityBlocked.value ? checkoutCapacityMessage.value : ""));
// Conversion order = the trial's own reserved slot converts into the real
// device (slot exchange) — don't scare the user with a slots-full warning that
// counts the very slot this purchase frees (only warn when real actives cap).
const capped = computed(() => !hasTradein.value && (
  trialConversionMode.value ? (app.remoteSlotUsage ? app.remoteSlotUsage.slotsUsed - (app.remoteSlotUsage.trialSlotCount ?? reservedSlots.value) : app.activeSlotCount) >= app.slotCap : cappedRaw.value
));

// ── derived text ──
const priceText = computed(() => formatAmount(purchaseSubtotal.value));
// Header "Total" = device price after voucher (still excludes card fee, matching
// the pre-voucher convention). Card fee is computed on the discounted subtotal.
const netPriceText = computed(() => formatAmount(netPrice.value));
// 算法也单源:整数域(cent × bps)与入金同一套。浮点直乘再 toFixed 会在半分边界
// 被 IEEE754 压低一分(实测 14 个金额少收 1 分),同一笔费率两种算法两个答案。
const cardFee = computed(() => (trialCheckoutShown.value || remoteApiEnabled && appliedTradeinView.value?.canonicalQuote
  ? 0 : isCard.value ? cardFeeUsd(netPrice.value) : 0));
// Trial quotes retain six decimals; convert confirms cents using decimal HALF_UP.
// Add the existing cent-denominated card fee without changing its calculation.
const confirmationTotal = computed(() => {
  if (!remoteApiEnabled || !trialConversionMode.value) return netPrice.value + cardFee.value;
  let cents = 0n;
  for (const amount of [netPrice.value, cardFee.value]) {
    const [mantissa, exponent = "0"] = String(amount).toLowerCase().split("e");
    const [whole, fraction = ""] = mantissa.split(".");
    const scale = fraction.length - Number(exponent);
    const digits = BigInt(whole + fraction);
    if (scale <= 2) cents += digits * 10n ** BigInt(2 - scale);
    else {
      const divisor = 10n ** BigInt(scale - 2);
      cents += (digits * 2n + divisor) / (divisor * 2n);
    }
  }
  return Number(cents) / 100;
});
const trialBalanceShortfallUSD = computed(() => {
  const due = exactTrialDue.value;
  if (due === undefined || due === 0 || !checkoutWalletReadable.value) return null;
  return Math.max(0, Math.round(due * 1_000_000) - Math.round(app.user.usdtBalance * 1_000_000)) / 1_000_000;
});
const trialBalanceShortfallBelowCent = computed(() => trialBalanceShortfallUSD.value !== null
  && trialBalanceShortfallUSD.value > 0 && trialBalanceShortfallUSD.value < 0.01);
const trialNeedsTopup = computed(() => trialWalletOnly.value && (exactTrialDue.value ?? 0) > 0
  && ((trialBalanceShortfallUSD.value ?? 0) > 0 || trialServerShortfall.value));
watch(() => app.user.usdtBalance, () => { trialServerShortfall.value = false; });
const originalTrialPrincipal = computed(() => {
  const original = trialOriginal.value;
  if (original?.kind !== "EXTERNAL") return;
  const read = trialPaymentPrincipalRead.value;
  if (read?.paymentNo === original.paymentNo && read.claimNo === original.claimNo
    && read.productNo === productId.value && original.device.productNo === productId.value) {
    return { amount: read.amount, status: read.status };
  }
  return { amount: null, status: "unknown" as const };
});
defineExpose({ keepRecoveryOperation, keepRecoveryProduct, keepResumeAllowed, openKeepResume,
  voucherChoiceWaitReason, voucherAutomaticDenial, voucherAmountFromLastRead, voucherAmountUnknown,
  trialReloadRetryNotBefore, trialReloadCooling, tradeinReviewRefusal, originalTrialPrincipal,
  tradeinInputConflict, openRecoverySupport, recoverySupportOpening });
const originalTrialPaymentQuote = computed(() => {
  const original = trialOriginal.value;
  const state = trialPaymentState.value;
  // Only this checkout's trial-state read can support the original payment's breakdown.
  if (original?.kind === "EXTERNAL" && originalTrialSnapshot.value && !originalTrialSnapshot.value.trialPurchaseBreakdown
      && state?.claimNo === original.claimNo
      && resolveTrialCheckoutProductId(state.config.trialProductId) === original.device.productNo
      && state.quote?.amountUSD === originalTrialPrincipal.value?.amount) return state.quote;
});
const shownTrialQuote = computed(() => trialReviewQuote.value ?? originalTrialPaymentQuote.value ?? retainedTrialReviewQuote.value);
const shownPurchaseSubtotal = computed(() => originalTrialBreakdown.value?.priceUSD
  ?? (trialUnavailablePrice.value ? shownTrialQuote.value?.priceUSD ?? null : purchaseSubtotal.value));
// The original payment's amount shown above is the last confirmed one while its re-read fails (R2): one retained line.
const trialPrincipalFromLastRead = computed(() => trialOriginal.value?.kind === "EXTERNAL" && originalTrialPrincipal.value?.status === "last-confirmed");
const shownConfirmationTotal = computed(() => trialOriginal.value?.kind === "EXTERNAL" ? originalTrialPrincipal.value?.amount ?? null
  : legacyTrialResume.value?.amount ?? trialOriginal.value?.confirmedAmountUSD
    ?? (trialUnavailablePrice.value ? retainedTrialReviewQuote.value?.amountUSD ?? null : voucherAmountUnknown.value ? null : confirmationTotal.value));
const shownTrialDueBelowCent = computed(() => {
  const original = trialOriginal.value;
  if (original?.kind === "EXTERNAL") return false;
  const legacy = legacyTrialResume.value;
  if (legacy) return legacy.belowCent;
  if (original?.kind === "BALANCE") {
    const outcome = activeTrialOutcome.value;
    return !!outcome && "submission" in outcome && outcome.submission.belowCent === true;
  }
  return trialDueBelowCent(exactTrialDue.value ?? retainedTrialReviewQuote.value?.amountUSD);
});
// A resumed original kept only as its two-decimal confirmation (an older record, or one made on another device) cannot
// tell 0 from below a cent: at 0.01 or less the figure is named as the most it charges, never as the due (PRD ⑧). Display only.
function trialDueCeilingOnly(amount: number | null | undefined, displayKnown: boolean | undefined): boolean {
  return !displayKnown && amount != null && amount <= 0.01;
}
const shownTrialDueCeilingOnly = computed(() => {
  const legacy = legacyTrialResume.value;
  if (legacy) return trialDueCeilingOnly(legacy.amount, legacy.belowCent);
  if (trialOriginal.value?.kind !== "BALANCE") return false;
  const outcome = activeTrialOutcome.value;
  return trialDueCeilingOnly(shownConfirmationTotal.value, !!outcome && "submission" in outcome && typeof outcome.submission.belowCent === "boolean");
});
const shownTrialDiscounts = computed(() => {
  const frozen = originalTrialBreakdown.value;
  if (frozen) return trialDiscountDisplay(frozen);
  if (trialOriginal.value?.kind === "EXTERNAL" && !originalTrialPaymentQuote.value)
    return { promo: null, offset: null, early: null };
  const quote = shownTrialQuote.value;
  if (!quote) return { promo: promoDiscount.value, offset: trialOffsetView.value.offsetUSD, early: trialOffsetView.value.earlyDiscountUSD };
  return trialDiscountDisplay(quote);
});
const trialCheckoutWorking = computed(() => pendingTrialPurchase.value || ["processing", "submitting"].includes(activeTrialOutcome.value?.status ?? ""));
const trialCheckoutNotice = computed(() => {
  if (activeTrialOutcome.value?.status === "storage-error") return t.value.errors.txNotSavedTitle;
  if (trialCheckoutWorking.value) return t.value.store.coRecoverOriginalOrder;
  if (trialReviewStatus.value === "failed" && !trialOriginalLocked.value) return t.value.trial.entryUnavailable;
  if (trialQuoteChange.value && !trialOriginalLocked.value) return t.value.store.coTrialQuoteChanged;
  if (trialNeedsTopup.value) {
    const shortfall = trialBalanceShortfallUSD.value;
    if (shortfall !== null && shortfall > 0) {
      const amount = trialBalanceShortfallBelowCent.value ? "<0.01" : formatAmount(shortfall);
      return `${t.value.errors.insufficientBalanceTitle} · ${amount}\u00a0USDT`;
    }
    return t.value.errors.insufficientBalanceTitle;
  }
  return "";
});
const trayNotice = computed(() => legacyTrialResume.value ? purchaseCopy.value.coUnfinished
  : multiTrialCheckout.value ? trialCheckoutNotice.value : checkoutTrayBlock.value
    // The original order's current status is not confirmed yet (R2/R3 例外): the disabled pay says why (03 §3.1).
    || (failedKnownOrderNo.value && !originalOrderReadDenied.value ? flowCopy.value.continueAfterRefresh : "")
    // A voucher refusal already stands above the voucher group (#checkout-voucher-denied): the tray does not repeat it (03 §3.1).
    || (voucherDeniedText.value ? "" : voucherWaitNote.value) || trialWaitNote.value
    || (trialNeedsTopup.value ? trialTrayWarning.value : ""));
const trayBusy = computed(() => multiTrialCheckout.value
  ? trialCheckoutWorking.value || (trialReviewStatus.value === "loading" && !trialOriginalLocked.value)
  : checkoutPurchaseChecking.value);
const trayDisabled = computed(() => {
  if (originalOrderReadDenied.value || failedKnownOrderNo.value || voucherPurchaseBlocked.value || checkoutPaymentCommandBlocked.value) return true;
  if (trialRoute.value && trialReadDenialMessage.value || trialTopupId.value && !trialTopupWalletReady.value) return true;
  if (legacyTrialResume.value) return false;
  if (!multiTrialCheckout.value) return trialQuoteUnavailable.value || !!checkoutTrayBlock.value || checkoutPurchaseChecking.value || checkoutWalletRefreshing.value
    || (remoteApiEnabled && !checkoutWalletReadable.value) || purchaseUnavailable.value;
  if (["original", "resumable"].includes(activeTrialOutcome.value?.status ?? "")) return false;
  return trialQuoteUnavailable.value || trialCheckoutWorking.value || activeTrialOutcome.value?.status === "storage-error"
    || (trialWalletOnly.value && !trialZeroDue.value && (!checkoutWalletReadable.value || checkoutWalletRefreshing.value));
});
// A balance submission or original balance payment whose result is still being read: no button (03 §3.5.2 提交结果未知).
const trialProgressOnly = computed(() => {
  if (!multiTrialCheckout.value || legacyTrialResume.value) return false;
  const outcome = activeTrialOutcome.value;
  if (outcome?.status === "resumable" || trialOriginal.value?.status === "AWAITING_PAYMENT" || trialOriginal.value?.status === "RESUMABLE") return false;
  return outcome?.status === "processing" || (outcome?.status === "original" && trialOriginal.value?.kind === "BALANCE");
});
const trayLabel = computed(() => {
  if (legacyTrialResume.value) return t.value.orders.pendingContinue;
  if (multiTrialCheckout.value) {
    const outcome = activeTrialOutcome.value;
    if (outcome?.status === "resumable" || trialOriginal.value?.status === "AWAITING_PAYMENT"
        || trialOriginal.value?.status === "RESUMABLE")
      return t.value.orders.pendingContinue;
    if (outcome?.status === "original") return trialDetailCopy.value.viewProgress;
  }
  if (trialNeedsTopup.value) return purchaseCopy.value.coTopup;
  if (remoteApiEnabled && trialZeroDue.value) return t.value.store.coConfirmPurchase;
  return isCard.value ? t.value.store.coContinueToPayment : t.value.store.coPayNow;
});
// A trial's offset grows with accrual under one quote version: a lower amount keeps the user's confirmation,
// a higher one needs a new one (B14 item 2). Every other total must stay exactly as confirmed.
function totalStillConfirmed(confirmed: number) {
  return trialView.value.applied ? confirmationTotal.value <= confirmed : confirmationTotal.value === confirmed;
}
// ── Trial checkout presentation (display only) ────────────────────────────────
// Reads the states the trial wiring exposes; never feeds a submit, quote or recovery decision.
// Every trial checkout (the multi-device list, the legacy trial-device path, the local mock) drops the 优惠 group and
// lists the trial discounts once in 核对订单 under the ticket's names.
const trialCheckoutShown = computed(() => multiTrialCheckout.value || trialConversionMode.value);
const trialQuotePending = computed(() => multiTrialCheckout.value && !trialOriginalLocked.value && !retainedTrialReviewQuote.value
  && (trialReviewStatus.value === "loading" || trialReviewStatus.value === "failed"));
const trialQuoteLoading = computed(() => trialQuotePending.value && trialReviewStatus.value === "loading");
const trialPromoRowLabel = computed(() => {
  const original = trialOriginal.value;
  const frozen = originalTrialBreakdown.value;
  if ((original?.kind === "EXTERNAL" && !hasTrialDiscountTerms(frozen)) || trialQuoteChange.value?.historicalTerms)
    return purchaseCopy.value.coPromoShort;
  const quote = multiTrialCheckout.value ? shownTrialQuote.value : freeTrial.authoritativeQuote;
  const { discountRate, discountCapUSD: cap } = trialDiscountTerms(frozen ?? quote, trialCfg.value);
  const pct = formatTrialDiscountPercent(discountRate);
  if (cap === null) return fmt(trialDetailCopy.value.promoRowNoCap, { pct });
  return fmt(trialDetailCopy.value.promoRow, { pct, cap: formatTrialDiscountCap(cap) });
});
const trialWalletRowNote = computed(() => {
  if (trialZeroDue.value) return purchaseCopy.value.coZeroPayNote;
  const balance = checkoutWalletReadable.value ? fmt(purchaseCopy.value.coAvailable, { amount: formatAmount(app.user.usdtBalance) }) : walletBalanceHint.value;
  return `${balance} · ${purchaseCopy.value.coBalanceOnly}`;
});
const trialPriceChanged = computed(() => !!trialQuoteChange.value && !trialOriginalLocked.value
  && formatAmount(trialQuoteChange.value.previousAmountUSD) !== formatAmount(trialQuoteChange.value.quote.amountUSD));
const trialPreviousTotal = computed(() => trialPriceChanged.value && trialQuoteChange.value ? `$${formatAmount(trialQuoteChange.value.previousAmountUSD)}` : "");
// Tray: one warning (what blocks or changed), then the consequence line (04 试用结算).
const trialTrayWarning = computed(() => {
  const status = activeTrialOutcome.value?.status;
  if (status === "storage-error") return t.value.errors.txNotSavedTitle;
  if (multiTrialCheckout.value && !trialOriginalLocked.value && trialReviewStatus.value === "failed")
    return !retainedTrialReviewQuote.value && (trialResumeNo || trialPaymentNo.value) ? purchaseCopy.value.coConfirming : purchaseCopy.value.coQuoteFailed;
  if (trialNeedsTopup.value) {
    const shortfall = trialBalanceShortfallUSD.value;
    if (shortfall === null || shortfall <= 0) return t.value.errors.insufficientBalanceTitle;
    return trialBalanceShortfallBelowCent.value ? purchaseCopy.value.coShortTiny : fmt(purchaseCopy.value.coShortBy, { amount: formatAmount(shortfall) });
  }
  if (trialQuoteChange.value && !trialOriginalLocked.value) {
    return trialPriceChanged.value ? fmt(purchaseCopy.value.coPriceUpdated, { amount: `${formatAmount(trialQuoteChange.value.quote.amountUSD)}\u00A0USDT` }) : purchaseCopy.value.coPolicyUpdated;
  }
  return "";
});
const trialTrayNote = computed(() => {
  const status = activeTrialOutcome.value?.status;
  if (status === "storage-error" || trialNeedsTopup.value) return "";
  if (status === "processing" || pendingTrialPurchase.value) return purchaseCopy.value.coConfirming;
  if (status === "resumable") return purchaseCopy.value.coUnfinished;
  if (status === "original" && trialOriginal.value?.kind === "BALANCE")
    return trialOriginal.value.status === "RESUMABLE" ? purchaseCopy.value.coUnfinished : purchaseCopy.value.coConfirming;
  return purchaseCopy.value.coTrialNotice;
});
// 更换设备 goes back to the trial detail's selection, as an unavailable trial device does (leaveTrialReview), minus its toast.
function changeTrialDevice() {
  const pages = getCurrentPages();
  if (pages[pages.length - 2]?.route === "pages/me/trial") navBack("/pages/me/trial");
  else void navReplace("/pages/me/trial");
}
const cardFeeText = computed(() => formatAmount(cardFee.value));
const paymentLabel = computed(() => ALL_PAYMENT_METHODS.value.find((m) => m.id === payment.value)?.label ?? "");
const replacementCopy = useDeviceSlotReplacementCopy();
const slotsFullText = computed(() => {
  if (remoteApiEnabled) return inventoryPlacementNotice(t.value, { count: 1, full: true });
  return onlyControllableSlotsAreGiftTrials(app.visibleDevices)
    ? replacementCopy.value.noCandidateGiftTrial : fmt(t.value.store.coSlotsFull, { max: app.slotCap });
});
const activatingSubText = computed(() => {
  const raw = completedOrder.value?.dataCenter?.trim();
  if (!raw) return reviewCopy.value.provisioningLocationPending;
  const name = raw.toLowerCase();
  const dc = /^frankfurt(?: dc| data center)?$/.test(name) ? t.value.store.coDcFrankfurt : /^singapore(?: dc| data center)?$/.test(name) ? t.value.store.coDcSingapore : raw;
  return fmt(t.value.store.coActivatingSub, { dc });
});
const completedOrder = computed(() => orders.orders.find(order => order.id === orderId.value));
const completedOrderTitle = computed(() => completedOrder.value?.status === 'activated'
  ? t.value.orders.statusActivated : completedOrder.value?.status === 'inventory' ? t.value.orders.statusInventory : t.value.orders.title);
const orderPlacedBody = computed(() => completedOrder.value?.status === 'activated'
  ? t.value.orders.activatedToast : completedOrder.value?.status === 'inventory' ? t.value.orders.inventoryToast : t.value.orders.resultReadback);

// ── stepper ──
const stepLabels = computed(() => [
  { key: 'review', label: t.value.promotion.steps[0] }, { key: 'payment', label: t.value.promotion.steps[1] }, { key: 'activation', label: t.value.promotion.steps[2] },
]);
const stepDisplay = computed(() => ['confirmed','activating','live'].includes(step.value) ? 2 : ['pay-instructions','awaiting'].includes(step.value) ? 1 : 0);
async function submitReview() {
  if (originalOrderReadDenied.value || failedKnownOrderNo.value || voucherPurchaseBlocked.value || checkoutPaymentCommandBlocked.value) return;
  if (trialRoute.value && (trialSourceDenial.value || pendingTrialPurchase.value)) return;
  const original = legacyTrialResume.value;
  if (original && original.amount !== null) {
    if (paymentFlowBusy.value || !product.value) return;
    const scope = captureCheckoutRoute();
    const amount = original.amount;
    const claimNo = freeTrial.authorityClaimNo;
    const canAccess = () => trialWalletAccess(amount, () => trialPaymentAccess(scope, claimNo, false));
    const current = () => isCurrentCheckoutRoute(scope) && legacyTrialResume.value?.key === original.key;
    confirming = paymentFlowBusy.value = true;
    try {
      const result = await executePaymentWithPassword({ amount, currency: "USDT", summary: product.value.name, canAccess, belowCent: original.belowCent,
        amountLabel: trialDueCeilingOnly(amount, original.belowCent) ? purchaseCopy.value.dueCeiling : undefined },
        authorization => canAccess().status === "ready" ? convertLegacyTrial(scope, amount, original.quoteVersion, authorization) : Promise.resolve(null), current);
      if (result?.ok && result.orderNo) await openTrialOrder(result.orderNo, scope);
    } finally {
      confirming = paymentFlowBusy.value = false;
    }
    return;
  }
  if (multiTrialCheckout.value) {
    await submitMultiTrialReview();
    return;
  }
  if (trialCheckoutSource.value && !trialView.value.applied) {
    leaveTrialReview();
    return;
  }
  if (dialogsOpen > 0 || reAddingTradein.value || originalCheckoutClosed.value || originalExternalPaying.value || checkoutTrayBlock.value || pendingCreateUnresolved.value
      || checkoutPurchaseChecking.value || originalOrderNavigationFailed.value) return;
  if (cancelBlockedPayment.value && cancelBlockedPayment.value.orderNo === createdCheckoutOrder.value?.orderNo) {
    await resumeBlockedPayment();
    return;
  }
  const scope = captureCheckoutRoute();
  // A tap during a trial read waits for it, then goes on with fresh authority.
  if (trialQuoteUnavailable.value && !trialQuoteScreenUnavailable.value) {
    const ready = await freeTrial.refreshRemote();
    if (!ready || !isCurrentCheckoutRoute(scope)) return;
  }
  if (trialQuoteUnavailable.value || quantitySwitching.value || (remoteApiEnabled && !checkoutWalletReadable.value)) return;
  if (trialNeedsTopup.value) { goToTrialTopup(scope); return; }
  if (dialogsOpen > 0 || checkoutPurchaseChecking.value) return;
  if (step.value === 'select-payment') { goConfirm(); await nextTick(); if (!isCurrentCheckoutRoute(scope)) return; }
  if (step.value === 'confirm' && !checkoutPurchaseChecking.value) await requestConfirmPay();
}

function selectPayment(id: string) {
  if (step.value === "confirm") step.value = "select-payment";
  payment.value = id;
}

function goConfirm() {
  if (trialQuoteUnavailable.value) return;
  if (purchaseUnavailable.value) {
    toast.warn(t.value.store.specUnavailable);
    navTo("/store");
    return;
  }
  if (step.value === "pay-instructions" || step.value === "confirm") {
    step.value = "confirm";
    return;
  }
  if (step.value !== "select-payment") return;
  if (checkoutCapacityBlocked.value) return;
  step.value = "confirm";
}

function goSelectPayment() {
  // Remote retries keep the same server command key even if the user revisits
  // payment selection after a transient readback failure. A new key is minted
  // only after the previous command has been durably verified and committed.
  if (!remoteApiEnabled) remoteOrderCommandKey.clear();
  step.value = "select-payment";
}

async function goAwaiting() {
  if (step.value !== "pay-instructions") return;
  // A dead invoice can never be "completed" (component hides the button; this is the second gate).
  if (activeSession.value && !pending.isLive(activeSession.value)) return;
  // 别处(另一个页面实例 / 标签页)已结算或取消了这张票 → 本页不能再推进它(先回灌再判)。
  if (activeSession.value) pending.refreshFromDisk();
  if (activeSession.value && !pending.get(activeSession.value.id)) {
    toast.warn(t.value.store.pendingSettledElsewhere);
    dropActiveSession();
    goConfirm();
    return;
  }
  step.value = "awaiting";
}

// FEAT-TRIAL02 quote snapshot: what the user committed to on the confirm step.
// 快照 = 确认页此刻渲染的那一次解析(trialView),不是「支付时再算一遍」的第二份
// 数字 —— 扣款金额只认这份快照(展示与扣款同源);支付时刻的重新解析只用来决定
// 「还能不能按这份报价成交」,不能就拒单回报价步(grace 可能在结账途中到点,全局
// 4s TRIAL_TICK 不会停),绝不改数字静默扣款。
let trialQuote: TrialQuote = NO_TRIAL;
/** 确认页展示过的应付总额(净额 + 卡费)—— 实际扣款不得超过它。 */
let quotedTotal = 0;
// Voucher context joins the quote snapshot (audit P1): the confirmed step used
// to LIVE-read voucherMatch — a voucher expiring/being redeemed mid-checkout
// silently charged the un-discounted price the confirm step never showed.
let voucherQuote: { id: string | null; discount: number } = { id: null, discount: 0 };
// Trade-in context the confirm step actually showed (or the invoice recorded). A device that only
// becomes eligible after the quote must NOT be retired at pay time — the user never saw that row
// (审计 R3 P1:确认页无抵扣行、发票按全价开,支付瞬间设备任务结束 → 抵扣现算生效 → 静默下架一台)。
let quotedTradeIn: { deviceId: string } | null = null;
/** 上一次结算尝试里核销了却没放回的券 id(storage 抖动);下一次尝试开头先补放回。 */
let pendingVoucherRelease: string | null = null;

let purchaseConfirmationOpen = false;
const paymentSheetOpen = ref(false);
const paymentSheetAmount = ref(0);
const paymentFlowBusy = ref(false);
let pendingTrialQualificationExit: TrialQualificationExit | null = null;
watch(paymentFlowBusy, busy => {
  if (busy || !pendingTrialQualificationExit) return;
  const { scope, claimNo } = pendingTrialQualificationExit;
  pendingTrialQualificationExit = null;
  if (isCurrentCheckoutRoute(scope) && isTopCheckoutPage() && trialCheckout.authority?.claimNo === claimNo)
    navigateFromTrialReview(claimNo);
}, { flush: "post" });
// The review page stays in dollars; the payment sheet shows the chosen method's currency.
function reviewMoney(amount: Parameters<typeof formatCheckoutReviewAmount>[0], discount = false, unit = false, precision: 2 | 6 = 2) {
  return amount === null ? "—" : formatCheckoutReviewAmount(amount, "USD", { discount, unit, precision });
}
const checkoutLeaving = ref(false);
let checkoutLeaveAttempt = 0;
const checkoutLeaveError = ref('');
let settlePaymentSheet: ((accepted: boolean) => void) | null = null;
function closePaymentSheet() { paymentSheetOpen.value = false; settlePaymentSheet?.(false); settlePaymentSheet = null; }
watch(originalOrderReadDenied, denied => {
  if (!denied) return;
  failedKnownOrderNo.value = createdCheckoutOrder.value?.orderNo ?? null;
  closePaymentSheet();
  leaveKeepOpen.value = false;
  cancelBlockedOpen.value = false;
  cancelBlockedPayment.value = null;
  checkoutLeaveError.value = '';
  paymentBlocked.value = '';
});
function confirmPaymentSheet() { paymentFlowBusy.value = true; paymentSheetOpen.value = false; settlePaymentSheet?.(true); settlePaymentSheet = null; }

let trialResultOpening = false;
async function openTrialOrder(orderNo: string, scope: CheckoutRouteScope, replay = false) {
  const resultKey = trialOrderResultKey(orderNo);
  if (!isForegroundCheckoutRoute(scope) || trialResultOpening || (!replay && trialResults.wasDelivered(resultKey))) return;
  trialResultOpening = true;
  try {
    if (!replay) await freeTrial.refreshRemote(true);
    if (!isForegroundCheckoutRoute(scope)) return;
    orderId.value = orderNo;
    if (await trialResults.deliverOrder(orderNo, () => navReplace(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}&result=trial`), replay)) {
      clearTrialTopup(scope.accountKey, trialTopupId.value);
      trialCheckout.clearSettled(orderNo);
      freeTrial.clearLegacyConversionResult(orderNo);
      legacyTrialResultOwner.value = null;
    }
  } finally {
    trialResultOpening = false;
  }
}

async function convertLegacyTrial(scope: CheckoutRouteScope, amount: number, quoteVersion: string | null,
  authorization?: Parameters<typeof freeTrial.convert>[3], belowCent?: boolean) {
  let key: string | undefined;
  try {
    return await freeTrial.convert(scope.productNo, amount, quoteVersion, authorization, submission => {
      if (!isCurrentCheckoutRoute(scope)) return;
      key = submission.key;
      legacyTrialResultOwner.value = { scope, claimNo: submission.claimNo, key };
    }, belowCent);
  } finally {
    if (key && legacyTrialResultOwner.value?.key === key && freeTrial.pendingConversion(scope.productNo)?.key !== key
        && freeTrial.confirmedLegacyConversion?.key !== key && freeTrial.deniedLegacyConversion?.key !== key)
      legacyTrialResultOwner.value = null;
  }
}

function applyTrialCheckoutOutcome(scope: CheckoutRouteScope, reviewAlreadyRead = false) {
  if (!isForegroundCheckoutRoute(scope) || (hasRoutedTrialIdentity() && !routedTrialRefusal.value)) return;
  const state = activeTrialOutcome.value;
  if (state?.status === "settled") {
    void openTrialOrder(state.receipt.orderNo, scope);
    return;
  }
  if (state?.status !== "refused" || handledTrialRefusalNo === state.submissionNo) return;
  const resultKey = trialRefusalResultKey(state.claimNo, state.submissionNo);
  if (trialResults.wasDelivered(resultKey)) return;
  const { reasonCode, quote } = state.refusal;
  if (state.productNo !== scope.productNo) {
    handledTrialRefusalNo = state.submissionNo;
    void navReplace(`/pages/store/checkout?product=${encodeURIComponent(state.productNo)}&source=trial&trialRefusal=${encodeURIComponent(state.submissionNo)}`);
    return;
  }
  handledTrialRefusalNo = state.submissionNo;
  if (trialPriceRefused(reasonCode) && quote) {
    const historicalTerms = state.recovered && !hasTrialDiscountTerms(quote);
    const liveQuote = reviewAlreadyRead ? trialReviewOption.value?.quote : undefined;
    trialQuoteChange.value = { previousAmountUSD: state.confirmedAmountUSD ?? quote.amountUSD,
      quote: liveQuote ?? quote, historicalTerms: historicalTerms && !liveQuote };
    if (!trialReviewQuote.value) toast.warn(t.value.store.coTrialQuoteChanged);
    trialResults.consume(resultKey);
    return;
  }
  if (reasonCode === "TRIAL_NOT_CONVERTIBLE") {
    toast.warn(trialPurchaseReasonMessage(t.value, reasonCode, locale.code) ?? purchaseCopy.value.coPurchaseUnavailable);
    trialResults.consume(resultKey, true);
    if (!reviewAlreadyRead) void refreshMultiTrialReview(scope, true);
    return;
  }
  if (trialDeviceNeedsReselection(reasonCode)) {
    if (reselectTrialDevice(scope)) trialResults.consume(resultKey, true);
    return;
  }
  if (trialPurchaseLimitRefused(reasonCode)) {
    reselectTrialDevice(scope, { claimNo: state.claimNo, reason: reasonCode, resultKey });
    return;
  }
  if (reasonCode === "TRIAL_WALLET_INSUFFICIENT") {
    trialServerShortfall.value = true;
    void refreshCheckoutWallet();
    const quote = trialReviewQuote.value;
    if (!trialWalletOnly.value && quote) void offerWalletTopup(quote.amountUSD, scope);
    else if (!quote) toast.warn(t.value.errors.insufficientBalanceTitle);
    trialResults.consume(resultKey);
    return;
  }
  if (reasonCode === "ZERO_PAYMENT_REQUIRES_WALLET") {
    trialExternalWalletOnly.value = true;
    trialResults.consume(resultKey);
    return;
  }
  if (trialExternalRequote(reasonCode) || reasonCode === "TRIAL_PRODUCT_NOT_AVAILABLE" || reasonCode === "ORDER_PAYMENT_EXPIRED") {
    void reloadTrialRefusal(scope, reasonCode, state.confirmedAmountUSD, resultKey, reviewAlreadyRead);
    return;
  }
  toast.warn(trialRefusalCopy(reasonCode, locale.code));
  trialResults.consume(resultKey, true);
}

function reselectTrialDevice(scope: CheckoutRouteScope, qualification?: { claimNo: string; reason: string; resultKey?: string }) {
  if (trialOptions.claimNo === trialCheckout.authority?.claimNo) trialOptions.invalidateSelection(scope.productNo);
  return qualification
    ? leaveTrialReview(trialRefusalCopy(qualification.reason, locale.code), qualification.resultKey, { scope, claimNo: qualification.claimNo })
    : leaveTrialReview();
}

async function reloadTrialRefusal(scope: CheckoutRouteScope, reason: string, amount: number | null, resultKey?: string, reviewAlreadyRead = false) {
  if (!reviewAlreadyRead) await refreshMultiTrialReview(scope, true, false, resultKey);
  if (trialReviewStatus.value === "unavailable") return;
  if (!isCurrentCheckoutRoute(scope) || (resultKey && trialResults.wasDelivered(resultKey))) return;
  const quote = trialReviewQuote.value;
  if (trialExternalRequote(reason) && quote) {
    trialQuoteChange.value = { previousAmountUSD: amount ?? quote.amountUSD, quote };
    if (resultKey) trialResults.consume(resultKey);
  } else if (resultKey || trialExternalRequote(reason) || reason === "TRIAL_PRODUCT_NOT_AVAILABLE") {
    toast.warn(trialExternalRequote(reason) ? t.value.store.coTrialQuoteChanged : purchaseCopy.value.coPurchaseUnavailable);
    if (resultKey) trialResults.consume(resultKey, true);
  }
}

function trialRefusalCopy(reason?: string, language?: LocaleCode) {
  return reason === "ORDER_MONTHLY_QUOTA_UNAVAILABLE" ? purchaseCopy.value.coPurchaseUnavailable
    : trialPurchaseReasonMessage(t.value, reason, language) ?? purchaseCopy.value.coPurchaseUnavailable;
}

function checkoutTrialTopupHref(scope: CheckoutRouteScope, amountUSD: number, shortfallUSD: number | null) {
  const claimNo = trialCheckout.authority?.claimNo ?? freeTrial.authorityClaimNo;
  const productName = trialReviewOption.value?.productName ?? product.value?.name;
  if (!claimNo || !productName || !isCurrentCheckoutRoute(scope) || !Number.isFinite(amountUSD) || amountUSD <= 0) return;
  try {
    return rememberTrialTopup({ accountKey: scope.accountKey, claimNo, productNo: scope.productNo, productName, amountUSD, shortfallUSD });
  } catch {
    toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
  }
}

function goToTrialTopup(scope: CheckoutRouteScope) {
  const due = exactTrialDue.value;
  if (due === undefined || due <= 0) return;
  const shortfall = trialBalanceShortfallUSD.value;
  const href = checkoutTrialTopupHref(scope, due, shortfall !== null && shortfall > 0 ? shortfall : null);
  if (href) void navTo(href);
}

function trialPasswordContext(confirmedAmount: number, summary: string) {
  const due = exactTrialDue.value;
  const belowCent = due !== undefined && trialDueBelowCent(due);
  return { amount: belowCent ? due : confirmedAmount, currency: "USDT" as const, summary, belowCent };
}

async function submitMultiTrialReview() {
  if (dialogsOpen > 0 || paymentFlowBusy.value || checkoutLeaving.value || trayDisabled.value) return;
  const scope = captureCheckoutRoute();
  const routeCurrent = () => isCurrentCheckoutRoute(scope) && multiTrialCheckout.value;
  if (!routeCurrent()) return;
  const original = activeTrialOutcome.value;
  const shown = trialReviewQuote.value;
  if (trialNeedsTopup.value) {
    goToTrialTopup(scope);
    return;
  }
  paymentFlowBusy.value = true;
  try {
    if (original?.status === "original" && original.originalPurchase.kind === "BALANCE") {
      const purchase = trialOriginal.value;
      if (purchase?.kind === "BALANCE" && purchase.status === "RESUMABLE")
        await navReplace(`/pages/store/checkout?product=${encodeURIComponent(purchase.device.productNo)}&source=trial`);
      return;
    }
    if (original?.status === "original" && original.originalPurchase.kind === "EXTERNAL") {
      const purchase = original.originalPurchase;
      await resumeTrialPurchasePayment(purchase.paymentNo, purchase.claimNo, purchase.device.productNo, checkoutProductName.value, routeCurrent, {
        canAccess: () => trialPaymentAccess(scope, purchase.claimNo, false, true),
        onReadDenied: rememberCheckoutTrialDenial,
        onDelivered: completion => {
          if (routeCurrent()) trialCheckout.settleExternal(purchase.claimNo, parseTrialConvertReceipt(completion.receipt));
        },
        onExpired: () => { if (routeCurrent()) void refreshMultiTrialReview(scope, true); },
      });
      return;
    }
    if (original?.status === "resumable") {
      const submission = original.submission;
      await refreshMultiTrialReview(scope, true);
      if (!routeCurrent() || activeTrialOutcome.value?.status !== "resumable"
          || trialCheckout.workingSubmission?.submissionNo !== submission.submissionNo) return;
      const canAccess = () => trialWalletAccess(submission.confirmedAmountUSD,
        () => trialPaymentAccess(scope, submission.claimNo, false));
      await executePaymentWithPassword({ amount: submission.confirmedAmountUSD, currency: "USDT", canAccess,
        belowCent: submission.belowCent,
        amountLabel: trialDueCeilingOnly(submission.confirmedAmountUSD, typeof submission.belowCent === "boolean") ? purchaseCopy.value.dueCeiling : undefined,
        summary: productDisplayName(submission.device.productNo, t.value.headerTitles.storeProduct, submission.device.productName) },
        authorization => canAccess().status === "ready" ? trialCheckout.submit(submission, authorization) : Promise.resolve(),
        () => routeCurrent() && activeTrialOutcome.value?.status === "resumable"
          && trialCheckout.workingSubmission?.submissionNo === submission.submissionNo);
      return;
    }
    if (!shown) return;
    const confirmedCeiling = Number(formatPlainAmount(shown.amountUSD));
    const checkQuote = async () => {
      await refreshMultiTrialReview(scope, true);
      if (!routeCurrent() || !foregroundReadAllowed() || trialOriginalLocked.value) return;
      const fresh = trialReviewQuote.value;
      if (!fresh) return;
      if (fresh.quoteVersion !== shown.quoteVersion || Number(formatPlainAmount(fresh.amountUSD)) > confirmedCeiling) {
        trialQuoteChange.value = { previousAmountUSD: shown.amountUSD, quote: fresh };
        return;
      }
      return fresh;
    };
    const fresh = await checkQuote();
    const option = trialReviewOption.value;
    const claimNo = trialCheckout.authority?.claimNo;
    if (!fresh || !option || !claimNo || trialNeedsTopup.value) return;
    const current = () => routeCurrent() && !trialOriginalLocked.value && trialCheckout.authority?.claimNo === claimNo;
    const { productNo, productName, imageUrl, productType } = option;
    const walletOnly = fresh.amountUSD === 0 || trialWalletOnly.value;
    const confirmedAmountUSD = walletOnly && (fresh.amountUSD === 0 || trialDueBelowCent(fresh.amountUSD))
      ? Number(formatPlainAmount(fresh.amountUSD)) : confirmedCeiling;
    const readAccess = () => trialPaymentAccess(scope, claimNo);
    const canPayWallet = (): PaymentAccess => {
      const access = trialWalletAccess(fresh.amountUSD, readAccess);
      if (access.status !== "ready") return access;
      const latest = trialReviewQuote.value;
      if (!current() || !latest || latest.quoteVersion !== fresh.quoteVersion
          || (fresh.amountUSD === 0 && latest.amountUSD !== 0)
          || Number(formatPlainAmount(latest.amountUSD)) > confirmedAmountUSD) return { status: "changed" };
      return paymentAccessReady;
    };
    const password = { ...trialPasswordContext(confirmedAmountUSD, productName), canAccess: canPayWallet };
    const wallet = async (authorization: Parameters<typeof trialCheckout.submit>[1]) => {
      if (canPayWallet().status !== "ready" || (trialBalanceShortfallUSD.value ?? 0) > 0) return;
      trialQuoteChange.value = null;
      await trialCheckout.submit({
        claimNo, device: { productNo, productName, imageUrl, productType },
        confirmedAmountUSD, quoteVersion: shown.quoteVersion, belowCent: password.belowCent,
      }, authorization);
    };
    if (walletOnly) {
      await executePaymentWithPassword(password, wallet, current);
    } else {
      const beforePayment = trialCheckout.outcome;
      let refused = false;
      await executeSelectedPurchase(password, wallet, current, {
        kind: "TRIAL_CONVERT", claimNo, image: imageUrl ?? undefined, scopeCurrent: routeCurrent, paymentMethods: option.paymentMethods,
        trialOriginalProduct: option.isTrialProduct,
        exactAmount: fresh.amountUSD, canAccess: phase => phase === "intent" ? trialPaymentAccess(scope, claimNo, false) : readAccess(),
        onReadDenied: rememberCheckoutTrialDenial,
        payload: { productNo, expectedAmountUsdt: confirmedAmountUSD, quoteVersion: shown.quoteVersion },
        onTrialRefusal: refusal => {
          if (!routeCurrent() || trialCheckout.authority?.claimNo !== claimNo) return;
          refused = true;
          if (refusal.action === "wallet") {
            trialExternalWalletOnly.value = true;
            return;
          }
          if (refusal.action === "review") {
            if (refusal.quote) trialQuoteChange.value = { previousAmountUSD: confirmedAmountUSD, quote: refusal.quote };
            else void reloadTrialRefusal(scope, refusal.reasonCode, confirmedAmountUSD);
            return;
          }
          if (refusal.action === "unavailable") {
            if (trialPurchaseLimitRefused(refusal.reasonCode)) reselectTrialDevice(scope, { claimNo, reason: refusal.reasonCode });
            else if (trialDeviceNeedsReselection(refusal.reasonCode)) reselectTrialDevice(scope);
            else if (refusal.reasonCode === "TRIAL_PRODUCT_NOT_AVAILABLE" || refusal.reasonCode === "TRIAL_NOT_CONVERTIBLE"
                || refusal.reasonCode === "ORDER_PAYMENT_EXPIRED")
              void reloadTrialRefusal(scope, refusal.reasonCode, confirmedAmountUSD);
            else toast.warn(trialRefusalCopy(refusal.reasonCode));
            return;
          }
          const original = refusal.originalPurchase;
          if (original.claimNo !== claimNo) return;
          trialCheckout.adoptOriginal(original);
          if (original.kind === "EXTERNAL") {
            void resumeTrialPurchasePayment(original.paymentNo, original.claimNo, original.device.productNo, checkoutProductName.value, routeCurrent, {
              canAccess: () => trialPaymentAccess(scope, claimNo, false, true),
              onReadDenied: rememberCheckoutTrialDenial,
              onDelivered: completion => {
                if (routeCurrent()) trialCheckout.settleExternal(claimNo, parseTrialConvertReceipt(completion.receipt));
              },
              onExpired: () => { if (routeCurrent()) void refreshMultiTrialReview(scope, true); },
            }).catch(() => { if (routeCurrent()) toast.warn(purchaseCopy.value.coPurchaseUnavailable); });
          }
        },
        topupHref: shortfall => checkoutTrialTopupHref(scope, trialReviewQuote.value?.amountUSD ?? shown.amountUSD, shortfall),
        currentAmount: () => trialReviewQuote.value?.amountUSD,
        checkCurrent: async method => {
          if (!routeCurrent()) return "abandoned";
          const latest = await checkQuote();
          if (!latest) return "changed";
          // The existing review must own the new wallet-only amount before presenting PIN.
          if (latest.amountUSD === 0 || trialDueBelowCent(latest.amountUSD)) return method === "WALLET" ? "changed" : "wallet-required";
          return "current";
        },
        onTrialWalletRequired: () => { if (current()) trialExternalWalletOnly.value = true; },
        parseReceipt: raw => { trialCheckout.settleExternal(claimNo, parseTrialConvertReceipt(raw)); },
      });
      if (!refused && routeCurrent() && !trialSourceDenial.value && !trialOriginalLocked.value && trialCheckout.outcome === beforePayment)
        await refreshMultiTrialReview(scope, true);
    }
  } catch {
    if (routeCurrent() && !trialCheckoutWorking.value) toast.warn(t.value.store.coRecoverOriginalOrder);
  } finally {
    paymentFlowBusy.value = false;
  }
}

async function requestConfirmPay() {
  if (voucherPurchaseBlocked.value) return;
  if (trialQuoteUnavailable.value && !createdCheckoutOrder.value && !pendingCheckoutCreate.value) return;
  if (voucherSelecting.value || purchaseConfirmationOpen || confirming || checkoutWalletRefreshing.value || step.value !== "confirm") return;
  const scope = captureCheckoutRoute();
  const amount = confirmationTotal.value;
  const reviewedTrialApplied = trialView.value.applied;
  const reviewedTrialQuoteVersion = trialView.value.quoteVersion;
  if (!Number.isFinite(amount) || amount < 0) return;
  purchaseConfirmationOpen = true;
  paymentBlocked.value = '';
  dialogsOpen += 1;
  try {
    paymentSheetAmount.value = amount;
    await nextTick();
    if (!isCurrentCheckoutRoute(scope) || ((!createdCheckoutOrder.value && !pendingCheckoutCreate.value) && trialQuoteScreenUnavailable.value) || step.value !== "confirm") return;
    if (!totalStillConfirmed(amount)
        || (!createdCheckoutOrder.value && !pendingCheckoutCreate.value && !hasLegacyTrialBalance() && (reviewedTrialApplied !== trialView.value.applied
          || reviewedTrialQuoteVersion !== trialView.value.quoteVersion))) {
      toast.warn(t.value.store.coTotalQuoteChanged);
      step.value = "select-payment";
      return;
    }
    paymentFlowBusy.value = true;
    await onConfirmPay();
  } finally {
    confirming = false;
    paymentFlowBusy.value = false;
    closePaymentSheet();
    purchaseConfirmationOpen = false;
    dialogsOpen = Math.max(0, dialogsOpen - 1);
  }
}

async function onConfirmPay() {
  if (voucherPurchaseBlocked.value) return;
  if (trialQuoteScreenUnavailable.value && !createdCheckoutOrder.value && !pendingCheckoutCreate.value) return;
  if (voucherSelecting.value || confirming || checkoutWalletRefreshing.value || step.value !== "confirm") return;
  confirming = true;
  if (remoteApiEnabled && (createdCheckoutOrder.value || pendingCheckoutCreate.value)) {
    if (!isConfirmedOrdinaryProduct()) { confirming = false; return; }
    quotedTotal = netPrice.value;
    voucherQuote = { id: createdCheckoutOrder.value?.voucherId ?? pendingCheckoutCreate.value?.request.voucherId ?? null, discount: voucherDiscount.value };
    await submitRemoteOrder();
    return;
  }
  const recoveryScope = captureCheckoutRoute();
  const confirmedAmount = confirmationTotal.value;
  const reviewedTradein = activeTradeinQuote.value;
  const reviewedVoucherId = voucherMatch.value?.def.id ?? null;
  const reviewedVoucherDiscount = voucherDiscount.value;
  const confirmedTrialApplied = trialView.value.applied;
  const confirmedTrialQuoteVersion = trialView.value.quoteVersion;
  if (remoteApiEnabled) {
    const recovering = createdCheckoutOrder.value ? false : await resumeServerOrder(recoveryScope, reviewedTradein);
    if (recovering || !isCurrentCheckoutRoute(recoveryScope)) { confirming = false; return; }
    // Only a checkout that may use trial credit needs fresh trial authority before payment.
    if (!isConfirmedOrdinaryProduct()) {
      const trialReady = await freeTrial.refreshRemote();
      if (!trialReady || !isCurrentCheckoutRoute(recoveryScope)) { confirming = false; return; }
    }
  }
  if (trialCheckoutSource.value && !trialView.value.applied) {
    confirming = false;
    leaveTrialReview();
    return;
  }
  if (trialQuoteUnavailable.value) { confirming = false; return; }
  if (!totalStillConfirmed(confirmedAmount) || reviewedTradein !== activeTradeinQuote.value
      || reviewedVoucherId !== (voucherMatch.value?.def.id ?? null) || reviewedVoucherDiscount !== voucherDiscount.value
      || (!hasLegacyTrialBalance() && (confirmedTrialApplied !== trialView.value.applied
        || confirmedTrialQuoteVersion !== trialView.value.quoteVersion))) {
    confirming = false;
    toast.warn(t.value.store.coTotalQuoteChanged);
    step.value = "select-payment";
    return;
  }
  trialQuote = trialView.value;
  // The amount the user confirmed is the ceiling sent to the server, which settles its current, possibly lower, quote.
  quotedTotal = remoteApiEnabled ? confirmedAmount : +(netPrice.value + cardFee.value).toFixed(2);
  voucherQuote = { id: reviewedVoucherId, discount: reviewedVoucherDiscount };
  quotedTradeIn = appliedTradeinView.value ? { deviceId: appliedTradeinView.value.device.id } : null;
  if (remoteApiEnabled) {
    // Trial conversion is already a backend transaction (trial lock + wallet
    // debit + order creation). It must run before the ordinary order path so
    // the checkout cannot create a second, permanently pending order.
    const recoveringTrial = hasLegacyTrialBalance();
    if (trialQuote.applied || recoveringTrial) {
      const confirmationScope = captureCheckoutRoute();
      const p = product.value;
      const payQuote = trialQuoteAt(mockServerNow());
      if (!p || (!recoveringTrial && !payQuote.applied)) {
        confirming = false;
        toast.warn(t.value.store.coTrialQuoteChanged);
        step.value = "select-payment";
        return;
      }
      if (!Number.isFinite(quotedTotal) || quotedTotal < 0) {
        confirming = false;
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
      // A replay keeps the original payload and key, so this authorization covers the original amount, never a lower one.
      // Live quotes keep the <= rule. The server settles its current amount either way, within that ceiling.
      const replay = freeTrial.pendingConversion(p.id);
      const originalAmount = replay?.amount ?? quotedTotal, originalVersion = replay ? replay.quoteVersion : trialQuote.quoteVersion;
      quotedTotal = originalAmount;
      if (!replay && trialNeedsTopup.value) { confirming = false; return; }
      const claimNo = freeTrial.authorityClaimNo;
      const legacyAccess = () => trialPaymentAccess(confirmationScope, claimNo, false);
      const canPayWallet = () => trialWalletAccess(replay ? originalAmount : exactTrialDue.value ?? originalAmount, legacyAccess);
      const currentAmount = () => replay ? originalAmount : freeTrial.authoritativeQuote?.amountUSD ?? originalAmount;
      const paymentCurrent = () => isCurrentCheckoutRoute(confirmationScope) && (!!replay || (!trialQuoteScreenUnavailable.value
        && totalStillConfirmed(confirmedAmount) && confirmedTrialApplied === trialView.value.applied
        && confirmedTrialQuoteVersion === trialView.value.quoteVersion));
      let conversion = await convertLegacyTrial(confirmationScope, originalAmount, originalVersion);
      if (conversion.reason === 'payment-required') {
        if (originalAmount !== confirmedAmount) {
          const copy = purchaseRecoveryCopy(locale.code);
          const accepted = await confirm({ title: copy.resume, message: fmt(copy.resumeAmount, { amt: formatAmount(originalAmount) }),
            confirmLabel: copy.resume, cancelLabel: t.value.store.coCancel, icon: "warn", owner: dialogOwner });
          if (!accepted || !isCurrentCheckoutRoute(confirmationScope)) { confirming = false; return; }
        }
        const password = { ...(replay ? { amount: originalAmount, currency: "USDT", summary: p.name, belowCent: replay.belowCent,
            amountLabel: trialDueCeilingOnly(originalAmount, replay.belowCent) ? purchaseCopy.value.dueCeiling : undefined }
          : trialPasswordContext(originalAmount, p.name)), canAccess: canPayWallet };
        const authorized = await executeSelectedPurchase(password,
          async authorization=>{
            if (!paymentCurrent() || canPayWallet().status !== "ready") return null;
            return convertLegacyTrial(confirmationScope, originalAmount, originalVersion, authorization, password.belowCent);
          },
          paymentCurrent,
          {kind:'TRIAL_CONVERT',claimNo: claimNo ?? undefined,canAccess: legacyAccess, onReadDenied: rememberCheckoutTrialDenial,payload:{productNo:p.id,expectedAmountUsdt:originalAmount,quoteVersion:originalVersion},
            exactAmount: netPrice.value,
            legacyTrialExpiry: trialOptions.claimNo === freeTrial.authorityClaimNo && trialOptions.current.status === 'unsupported',
            topupHref: shortfall => checkoutTrialTopupHref(confirmationScope, currentAmount(), shortfall),
            currentAmount,
            walletOnly: !!replay,
            checkCurrent: async method => {
              if (!isCurrentCheckoutRoute(confirmationScope)) return "abandoned";
              if (method === "WALLET") return paymentCurrent() ? "current" : "changed";
              const ready = await freeTrial.refreshRemote();
              if (!isCurrentCheckoutRoute(confirmationScope)) return "abandoned";
              if (!foregroundReadAllowed()) return "changed";
              if (!ready || !paymentCurrent()) return "changed";
              return trialDueBelowCent(exactTrialDue.value) || exactTrialDue.value === 0 ? "wallet-required" : "current";
            },
            onTrialWalletRequired: () => {
              if (paymentCurrent()) trialExternalWalletOnly.value = true;
            },
            parseReceipt: raw => ({ ok: true, orderNo: parseTrialConvertReceipt(raw).orderNo })}, !replay && trialWalletOnly.value);
        if (!authorized) { confirming=false; return; }
        conversion = authorized;
      }
      if (!isCurrentCheckoutRoute(confirmationScope)) { confirming = false; return; }
      confirming = false;
      if (!conversion.ok || !conversion.orderNo) {
        if (conversion.reason === "refusal-readback") return;
        if (conversion.eligibilityRefusal) {
          leaveTrialReview(trialRefusalCopy(conversion.eligibilityRefusal, locale.code), undefined,
            claimNo ? { scope: confirmationScope, claimNo } : undefined);
          return;
        }
        if (conversion.reason === "insufficient-funds") {
          if (!replay && trialWalletOnly.value) {
            trialServerShortfall.value = true;
            void refreshCheckoutWallet();
          } else {
            await offerWalletTopup(quotedTotal, confirmationScope);
          }
        } else if (conversion.reason === "unknown" || (conversion.ok && !conversion.orderNo)) {
          if (!pendingTrialPurchase.value) toast.warn(t.value.store.coRecoverOriginalOrder);
        } else if (conversion.reason === "storage-unavailable") {
          toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
        } else {
          toast.warn(conversion.reason === "quote-changed" ? t.value.store.coTrialQuoteChanged : purchaseCopy.value.coPurchaseUnavailable);
          step.value = "select-payment";
        }
        return;
      }
      await openTrialOrder(conversion.orderNo, confirmationScope);
      return;
    }
    // Refresh the placement hint before a fresh order, after recovering possible originals.
    if (canPreviewPurchasePlacement.value) {
      await retryCheckoutCapacity();
      if (!isCurrentCheckoutRoute(recoveryScope) || step.value !== "confirm") return;
      if (!totalStillConfirmed(confirmedAmount) || confirmedTrialApplied !== trialView.value.applied
          || confirmedTrialQuoteVersion !== trialView.value.quoteVersion || hasLegacyTrialBalance()) {
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
    }
    if (checkoutOutOfStock.value) { step.value = "select-payment"; return; }
    if (checkoutCapacityBlocked.value) {
      step.value = "select-payment";
      return;
    }
    // The device goes to inventory at the capacity just re-read (the full-slots note): the user confirms before the
    // order is created (PRD §7.3), and the total must still be the one they tapped.
    if (checkoutFullSlots.value) {
      const accepted = await confirmInventoryPlacement(t.value, { count: 1, full: true }, "order", dialogOwner);
      if (!accepted || !isCurrentCheckoutRoute(recoveryScope) || step.value !== "confirm") { confirming = false; return; }
      if (!totalStillConfirmed(confirmedAmount)) {
        confirming = false;
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
    }
    await submitRemoteOrder();
    return;
  }
  // $0 due (credits cover the displayed total, 异常4) → nothing to transfer:
  // the chain QR / card form would solicit a 0-USDT payment with no executable
  // action (and a real backend would invite a 0-value on-chain transfer). All
  // money/order side effects hang on the step==='confirmed' watch below, so
  // skipping pay-instructions + awaiting is pure navigation; non-zero totals
  // keep the exact pre-existing path. 判据取快照总额,与下面扣款同一个数。
  if (quotedTotal === 0 || isCard.value) {
    step.value = quotedTotal === 0 ? "confirmed" : "pay-instructions";
    setTimeout(() => { confirming = false; }, 0);
    return;
  }
  // Chain payment = open an invoice (pending session). An older live invoice is
  // never silently replaced — the user chooses (openChainSession asks).
  // 远端档在上面的分支里已经 return;这里再钉一次:本地发票腿(伪地址 / 本地 30 分钟窗)只属于 mock 档,
  // 远端分支哪天落到公共尾巴上也不许开票 —— 否则支付步是一块空白 + 「请重试」死循环。
  if (remoteApiEnabled) { confirming = false; return; }
  const opened = await openChainSession();
  confirming = false;
  if (opened) step.value = "pay-instructions";
}

/** 恢复一张仍在窗内的发票:按发票复位报价上下文,回到扫码步。 */
function adoptSession(s: PendingCheckoutSession) {
  payment.value = s.method;
  // 🔴 信任边界:发票行来自 localStorage,任何人开 devtools 就能改。持久化的报价分项
  // (券折扣 / 试用促销与抵扣)**不能原样当扣款算术**(审计 R3 P0:篡改 voucher.discount 成 648
  // 可用 $1 买 $649 设备)。规则 = **逐项取 min(此刻现算值, 发票记录值)**:
  //   · 现算值封顶 → 发票改大没用(扣的不超过现算);
  //   · 发票值封顶 → 窗内新到的券 / 多累计的试用抵扣金不参与这一单 —— 二维码告诉用户转 X,
  //     本单就恰好按 X 成交(支付时刻另有「实扣 = 票面」闸;审计 R4 P1:此前现算值可低于票面,
  //     QR 说转 649 却按 600 入账,差额无账目落点)。
  //   · 现算比发票少(券失效 / 试用结束 / 试用未再挂上)→ 实扣高于票面 → 支付时刻拒单重报价。
  // 发票的应付总额同时仍是「不得高于」的天花板(quotedTotal)。
  quotedTotal = s.quote.total;
  quotedTradeIn = s.quote.tradeIn;
  // 旧机抵扣上下文是内存态(离开结算页即清),凭发票记录重新挂上;抵扣额在支付瞬间
  // 由 confirmed 步按现值复算并受「不得高于确认页总额」族级闸保护。发票没有抵扣时必须
  // 清掉本页可能残留的抵扣上下文。
  if (s.quote.tradeIn) tradein.applyTradein(s.quote.tradeIn.deviceId, s.productId as DeviceKind, undefined, tradeinOwner);
  else tradein.clearApplied();
  // 逐项对账(纯函数,vitest 钉住):现算与记录值取 min;券只认「就是发票那张」。
  const reconciled = reconcileInvoiceQuote(
    { trial: trialView.value, voucher: { id: voucherMatch.value?.def.id ?? null, discount: voucherDiscount.value } },
    s.quote,
  );
  // Invoices belong to the local payment leg; a server trial quote never reaches them.
  trialQuote = { ...reconciled.trial, earlyDiscountUSD: 0, quoteVersion: null };
  voucherQuote = reconciled.voucher;
  interceptFired = true;
  activeSession.value = s;
  pending.setViewing(s.id);
  step.value = "pay-instructions";
}

function resumePendingSession(id: string): boolean {
  pending.refreshFromDisk(); // 别的标签页可能已结算 / 取消了它 —— 先回灌再判
  const s = pending.get(id);
  if (!s || !pending.isLive(s) || s.productId !== productId.value) {
    // 票不在册 = 已在别处结算或取消;票在但过期 / 商品对不上 = 付款时间已过(重新下单)。
    toast.warn(!s ? t.value.store.pendingSettledElsewhere : t.value.store.pendingResumeGone);
    return false;
  }
  adoptSession(s);
  return true;
}

/**
 * 开票。已有一张在途发票 → 确认框二选一:confirm(true)=「放弃它,开始新的」(danger),
 * cancel / 点遮罩(false)=「继续那一笔」—— 安全默认落在保留旧单那边(用户可能已转账)。
 * 返回 true 表示本页新开了一张发票;原地恢复旧票时 step 已由 adoptSession 切好,返回 false。
 */
async function openChainSession(): Promise<boolean> {
  const p = product.value;
  if (!p) return false;
  const method = payment.value as PendingCheckoutMethod;
  // 任何一张在窗内的发票都要先问 —— 包括本页自己曾经开出的那张(支付时刻守卫回弹会把页面
  // 送回这里;发票在回弹那一刻已由 watch(step) 作废,能走到这一步说明还有一张活票就得问)。
  const existing = pending.current;
  let replaceId: string | null = null;
  if (existing) {
    dialogsOpen += 1;
    const dropOld = await confirm({
      title: t.value.store.pendingCollisionTitle,
      message: fmt(t.value.store.pendingCollisionBody, {
        name: productDisplayName(existing.productId, t.value.headerTitles.storeProduct),
        amount: formatAmount(existing.amountUsdt),
        left: formatCountdown(pending.secondsLeft(existing)),
      }),
      confirmLabel: t.value.store.pendingCollisionDrop,
      cancelLabel: t.value.store.pendingCollisionKeep,
      danger: true,
      icon: "warn",
      owner: dialogOwner,
    });
    dialogsOpen -= 1;
    // 弹框期间页面已卸载 / 离开 confirm 步(换号 / 返回)→ 什么都不做:页面死了不许再动全局态。
    if (!pageAlive || step.value !== "confirm") return false;
    // 「保留它」(含点遮罩)= 什么都不动:旧发票原样在,浮动条就在本页顶上,想回去点它即可;
    // 不在这里替用户跳页 —— 一个「关掉」手势不该把人带到另一商品的付款页。
    if (!dropOld) return false;
    replaceId = existing.id; // 与开新票同一次提交(store 内销旧开新,没有半执行窗口)
  }
  const s = pending.begin({
    productId: p.id,
    method,
    // 链上付款无卡费:要求转账的金额 = 确认页展示过的应付总额(同一份快照)。
    amountUsdt: quotedTotal,
    quote: {
      total: quotedTotal,
      voucher: { ...voucherQuote },
      trial: { ...trialQuote },
      // 与其余分项同一份确认页快照(quotedTradeIn),不是撞单确认框 await 之后的实时读数。
      tradeIn: quotedTradeIn ? { ...quotedTradeIn } : null,
    },
    replaceId,
  });
  if (!s) {
    // 远端模式 / 入参非法 / 磁盘最新行里还有别的活票(另一个标签页开的):store 已把最新行同步
    // 进内存,浮动条会露出那张票;这里只提示重试,不再铸第二张。
    toast.warn(t.value.tradein.errPleaseRetry);
    return false;
  }
  activeSession.value = s;
  pending.setViewing(s.id);
  return true;
}

/** 扫码步「取消」= 作废这张发票。确认框防误触:若已转账,销毁 = 孤儿化他的钱。 */
async function onChainCancel() {
  const s = activeSession.value;
  if (!s) { goConfirm(); return; }
  dialogsOpen += 1;
  const ok = await confirm({
    title: t.value.store.pendingCancelTitle,
    message: t.value.store.pendingCancelBody,
    confirmLabel: t.value.store.pendingCancelConfirm,
    cancelLabel: t.value.store.pendingCancelKeep,
    danger: true,
    icon: "warn",
    owner: dialogOwner,
  });
  dialogsOpen -= 1;
  if (!pageAlive || !ok || activeSession.value !== s) return;
  // 取消 = 磁盘上那张票必须真的没了;删不掉就别宣布已取消(票还在、浮动条还会催,页面若丢了引用用户就找不回它)。
  if (!pending.remove(s.id)) {
    toast.warn(t.value.tradein.errPleaseRetry);
    return;
  }
  activeSession.value = null;
  toast.info(t.value.store.pendingCancelledToast);
  goConfirm();
}

/** 超时态唯一出口:回 confirm 步重新报价,下一次「Pay now」开新票(新地址、新 30 分钟)。 */
function onChainRestart() {
  dropActiveSession();
  goConfirm();
}

function dropActiveSession() {
  const s = activeSession.value;
  if (!s) return;
  // persist-verdict-ok: 回弹 / 重开时作废本页那张票;删不掉 = 票留在磁盘,浮动条会继续露出它、用户仍能回去处理,本页只是不再展示
  pending.remove(s.id);
  activeSession.value = null;
}

/**
 * 离开结算页(返回 / 刷新前卸载):发票静默保留 —— 不弹确认框(用户可能已经转账,
 * 销毁 = 孤儿化他的钱);首次离开给一次性提示,浮动条接手提醒。
 */
function releaseSessionOnLeave() {
  const s = activeSession.value;
  if (!s) return;
  activeSession.value = null;
  if (pending.viewingId === s.id) pending.setViewing(null);
  if (pending.isLive(s) && pending.markLeftNotice(s.id)) {
    // 报的是这张票**真实**剩余分钟(与浮动条倒计时同源),不是编译期的 30(审计 R9 P1:剩 3 分钟却说保留 30 分钟)。
    toast.info(fmt(t.value.store.pendingKeptToast, { min: String(Math.max(1, Math.ceil(pending.secondsLeft(s) / 60))) }));
  }
}

const originalExternalPaying = computed(() => {
  const created = createdCheckoutOrder.value;
  if (!created || settledResultReplay.value || originalOrderReadDenied.value) return false;
  return !!unfinishedOrderPayment(created.orderNo);
});

function originalCheckoutAwaitingPayment(): boolean {
  const created = createdCheckoutOrder.value;
  if (!created || settledResultReplay.value || originalOrderReadDenied.value || created.paymentStatus !== 'PENDING'
      || pendingCheckoutCreate.value || originalCheckoutClosed.value || originalExternalPaying.value) return false;
  if (cancelBlockedPayment.value?.orderNo === created.orderNo) return false;
  const original = orders.getById(created.orderNo);
  if (original && original.status !== 'placed') return false;
  try {
    return !readOrderAction(app.accountKey, created.orderNo);
  } catch {
    return false;
  }
}

function canConfirmCheckoutLeave(): boolean {
  if (checkoutBackApproved || !pageAlive || !pageVisible || !isTopCheckoutPage()
      || purchasePayment.state.open || paymentSheetOpen.value || originalOrderReadDenied.value) return false;
  if (promotionRoute.value) return promotionCheckout.value?.canConfirmLeave() === true;
  return !confirming && !paymentFlowBusy.value && !checkoutLeaving.value && originalCheckoutAwaitingPayment();
}

let releaseCheckoutPushGuard: (() => void) | undefined;
async function allowReminderNavigation() {
  if (!pageAlive || !pageVisible || !isTopCheckoutPage() || purchasePayment.state.open
    || paymentSheetOpen.value || confirming || paymentFlowBusy.value || checkoutLeaving.value) return false;
  if (!canConfirmCheckoutLeave()) return true;

  const copy = purchasePaymentCopy(locale.code);
  dialogsOpen += 1;
  try {
    const leave = await confirm({ title: copy.keepOrderTitle, message: copy.keepOrderBody,
      confirmLabel: copy.leave, owner: dialogOwner });
    return leave && pageAlive && pageVisible && isTopCheckoutPage();
  } finally {
    dialogsOpen -= 1;
  }
}

async function showCancelPaymentRefusal(orderNo: string, summary: string) {
  const target = { orderNo, summary };
  if (orders.remoteListDenied) return;
  cancelBlockedPayment.value = target;
  const scope = captureCheckoutRoute();
  const current = () => isCurrentCheckoutRoute(scope) && !orders.remoteListDenied && cancelBlockedPayment.value === target;
  await discoverOrderPayment(scope.accountKey, orderNo, summary, current);
  if (current()) cancelBlockedOpen.value = true;
}

async function resumeBlockedPayment() {
  const target = cancelBlockedPayment.value;
  if (!target || cancelBlockedPaymentDenial.value || orders.remoteListDenied || purchasePayment.state.open) return;
  const scope = captureCheckoutRoute();
  const current = () => isCurrentCheckoutRoute(scope) && !orders.remoteListDenied && cancelBlockedPayment.value === target;
  let payment = pendingOrderPayment(scope.accountKey, target.orderNo, true);
  if (!payment) {
    await discoverOrderPayment(scope.accountKey, target.orderNo, target.summary, current);
    payment = pendingOrderPayment(scope.accountKey, target.orderNo, true);
  }
  if (!current() || cancelBlockedPaymentDenial.value) return;
  cancelBlockedOpen.value = !payment;
  if (payment) void purchasePayment.resume(payment);
}

const cancelBlockedPaymentDenial = computed(() => {
  const orderNo = cancelBlockedPayment.value?.orderNo;
  return orderNo ? orderPaymentReadDenial(orderNo) : undefined;
});
const cancelBlockedDenialText = computed(() => cancelBlockedPaymentDenial.value
  ? geoPolicyUserMessage(cancelBlockedPaymentDenial.value.cause, t.value.geoPolicy) || t.value.rewards.readDenied : "");
function recoverBlockedPayment() {
  const target = cancelBlockedPayment.value;
  if (!target || !cancelBlockedPaymentDenial.value) return Promise.resolve(true);
  const scope = captureCheckoutRoute();
  return recoverOrderPaymentRead(scope.accountKey, target.orderNo, target.summary,
    () => isCurrentCheckoutRoute(scope) && isTopCheckoutPage() && !orders.remoteListDenied && cancelBlockedPayment.value === target);
}

function leaveCheckout() {
  checkoutBackApproved = true;
  promotionCheckout.value?.approveBack();
  navBack(checkoutBackHref.value);
}

function leaveKeepBack() {
  if (!leaveKeepOpen.value) return;
  leaveKeepOpen.value = false;
  leaveCheckout();
}

async function leaveKeepCancel() {
  if (!leaveKeepOpen.value) return;
  leaveKeepOpen.value = false;
  if (!canConfirmCheckoutLeave()) return;
  if (promotionRoute.value) {
    if (await promotionCheckout.value?.cancelForLeave()) leaveCheckout();
  } else {
    await cancelCheckout('confirmed-leave');
  }
}

function requestCheckoutBack() {
  if (purchasePayment.state.open) return;
  if (paymentSheetOpen.value) { closePaymentSheet(); return; }
  if (originalOrderReadDenied.value || promotionCheckout.value?.originalReadDenied) { leaveCheckout(); return; }
  if (checkoutPaymentCommandReading.value || checkoutPaymentCommandBlocked.value) { leaveCheckout(); return; }
  if (leaveKeepOpen.value) { leaveKeepBack(); return; }
  if (canConfirmCheckoutLeave()) { leaveKeepOpen.value = true; return; }
  if (promotionRoute.value) { promotionCheckout.value?.back(); return; }
  if (checkoutLeaving.value || paymentFlowBusy.value || confirming) return;
  const created = createdCheckoutOrder.value;
  if (created && !originalCheckoutClosed.value) {
    try {
      if (readOrderAction(app.accountKey, created.orderNo)?.kind === 'cancel') {
        void cancelCheckout('resume-cancel');
        return;
      }
    } catch { /* An unreadable command stays with the original order. */ }
  }
  leaveCheckout();
}
// A closed original: its detail (where 再买一台 starts a new purchase), or the order list when the order is not found.
function openClosedOriginal() {
  const orderNo = createdCheckoutOrder.value?.orderNo ?? pendingCreatePointer.value?.orderNo;
  const showList = !orderNo || !originalOrderReadDenied.value && originalCheckoutClosed.value === 'missing';
  void navTo(showList ? '/pages/store/orders' : '/pages/store/order-detail?id=' + encodeURIComponent(orderNo));
}
function reviewChangedOrderAmount(voucherAlreadyRead = false) {
  step.value = 'select-payment';
  toast.warn(t.value.store.coTotalQuoteChanged);
  if (!voucherAlreadyRead) {
    refreshVisibleCheckout(true, 'read-only');
    void voucher.refreshRemote();
  }
}

async function retryOriginalCheckout() {
  if (serverOrderRecovery.value || checkoutLeaving.value) return;
  if (originalOrderNavigationFailed.value) {
    await initializeCheckout(beginCheckoutRoute());
    return;
  }
  const pendingCreate = pendingCheckoutCreate.value;
  if (!pendingCreate || !canResubmitPendingCreate.value || !isConfirmedOrdinaryProduct()) return;
  const scope = captureCheckoutRoute();
  const attempt = ++checkoutLeaveAttempt;
  checkoutLeaving.value = true;
  pendingCreateReplayBusy.value = true;
  try {
    // A submitted replay is uncertain again until the server confirms its result.
    confirmedMissingCreateKey.value = null;
    const created = await orderApi.create(checkoutCreateRequest(pendingCreate));
    if (!isCurrentCheckoutRoute(scope)) return;
    rememberCheckoutOrder(scope.accountKey, { productNo: scope.productNo, orderNo: created.orderNo, intent: pendingCreate.intent, commandKey: pendingCreate.request.idempotencyKey });
    createdCheckoutOrder.value = created;
    orderId.value = created.orderNo;
    forgetCheckoutCreate(scope.accountKey, pendingCreate);
    pendingCheckoutCreate.value = null;
    await navigateOriginalCheckoutOrder(`/pages/store/order-detail?id=${encodeURIComponent(created.orderNo)}`, scope);
  } catch (error) {
    if (!isCurrentCheckoutRoute(scope)) return;
    const trialRequired = orderTrialConversionRequired(error);
    if (trialRequired || isApiRefusal(error, 409, 'ORDER_AMOUNT_CHANGED')) {
      retireRemoteOrderKey(pendingCreate.intent, scope.accountKey, pendingCreate.request.idempotencyKey);
      forgetCheckoutCreate(scope.accountKey, pendingCreate);
      pendingCheckoutCreate.value = null;
      if (trialRequired) showTrialConversionRequired();
      else reviewChangedOrderAmount();
    } else toast.warn(t.value.store.coPendingCreateTitle);
  } finally {
    if (attempt === checkoutLeaveAttempt) {
      pendingCreateReplayBusy.value = false;
      checkoutLeaving.value = false;
    }
  }
}

async function readCheckoutPaymentCommand(scope: CheckoutRouteScope, orderNo: string, key: string, recoverDenied = false) {
  if (checkoutPaymentCommandReading.value || orders.remoteListDenied || orders.remoteListLoading
    || checkoutPaymentCommandDenial.value?.key === key && !recoverDenied
    || Date.now() < paymentCommandRetryNotBefore(apiClient, 'order-pay', key)) return;
  const sourceCurrent = orderApi.captureListRead();
  const current = () => isCurrentCheckoutRoute(scope) && sourceCurrent()
    && createdCheckoutOrder.value?.orderNo === orderNo && readOrderAction(scope.accountKey, orderNo)?.key === key;
  checkoutPaymentCommandReading.value = true;
  try {
    const result = await readPaymentCommand(apiClient, 'order-pay', key);
    if (!current()) return;
    checkoutPaymentCommandDenial.value = undefined;
    return result;
  } catch (cause) {
    if (isReadAuthorizationDenial(cause) && isCurrentCheckoutRoute(scope)
      && readOrderAction(scope.accountKey, orderNo)?.key === key) checkoutPaymentCommandDenial.value = { orderNo, key, cause };
    throw cause;
  } finally { checkoutPaymentCommandReading.value = false; }
}

async function recoverCheckoutPaymentCommand(recoverDenied = false) {
  const command = checkoutPaymentCommandDenial.value ?? checkoutPaymentCommandPending.value;
  if (!command || !isTopCheckoutPage() || !foregroundReadAllowed()) return false;
  const scope = captureCheckoutRoute();
  const { orderNo, key } = command;
  const result = await readCheckoutPaymentCommand(scope, orderNo, key, recoverDenied).catch(() => undefined);
  if (!result || !isCurrentCheckoutRoute(scope) || readOrderAction(scope.accountKey, orderNo)?.key !== key) return false;
  if (result.status === 'SUCCEEDED') {
    const receipt = paidOrderReceipt(result.receipt);
    markOrderActionPaid(scope.accountKey, orderNo, receipt);
    confirmedCheckoutPayment.value = { receipt, account: captureAccountScope(), productNo: scope.productNo, paymentKey: key };
    orderId.value = orderNo;
    checkoutPaymentCommandPending.value = undefined;
    checkoutLeaveError.value = '';
    presentSettledPurchase(false);
  } else if (result.status === 'REJECTED') {
    clearOrderAction(scope.accountKey, orderNo, key, true);
    checkoutPaymentCommandPending.value = undefined;
    checkoutLeaveError.value = '';
    if (orderTrialConversionRequired(new ApiError({ kind: 'http', status: result.code, code: result.code, message: result.message ?? '' }))) {
      showTrialConversionRequired();
    } else toast.warn(purchaseRecoveryCopy(locale.code).rejected);
  } else if (result.status === 'NOT_SEEN' && result.canResumeSameKey) {
    checkoutPaymentCommandPending.value = undefined;
    checkoutLeaveError.value = '';
  } else {
    checkoutPaymentCommandPending.value = { orderNo, key };
  }
  return true;
}

async function cancelCheckout(intent: CheckoutLeaveIntent) {
  if (originalOrderReadDenied.value) { leaveCheckout(); return; }
  const explicitLeave = intent === 'confirmed-leave';
  if (checkoutLeaving.value || paymentFlowBusy.value || confirming) return;
  const created = createdCheckoutOrder.value;
  if (!created || settledResultReplay.value) {
    // Keep the unresolved create command for explicit recovery on the next visit.
    navBack(checkoutBackHref.value);
    return;
  }
  const scope = captureCheckoutRoute();
  const sourceCurrent = orderApi.captureListRead();
  const attempt = ++checkoutLeaveAttempt;
  checkoutLeaving.value = true;
  let leaveError = '';
  try {
    const action = readOrderAction(scope.accountKey, created.orderNo);
    // A bank or USDT payment already started cannot be cancelled (ORDER_EXTERNAL_PAYMENT_IN_PROGRESS): back leaves the
    // order as it is, the payment bar keeps it in reach, and an unpaid one closes at its deadline.
    if ((action?.kind === 'pay' && action.paymentMethod === 'EXTERNAL') || pendingOrderPayment(scope.accountKey, created.orderNo)
        || cancelBlockedPayment.value?.orderNo === created.orderNo) {
      leaveCheckout();
      return;
    }
    // Only an existing command needs reconciliation on back. A fresh cancellation needs an explicit choice.
    if (intent === 'resume-cancel' && action?.kind !== 'cancel') { leaveCheckout(); return; }
    if (explicitLeave && action?.kind === 'pay') return;
    let unseenPaymentKey: string | null = null;
    if (action?.kind === 'pay') {
      const outcome = await readCheckoutPaymentCommand(scope, created.orderNo, action.key);
      if (!isCurrentCheckoutRoute(scope) || !sourceCurrent()) return;
      if (!outcome) throw new Error('ORIGINAL_ORDER_COMMAND_UNRESOLVED');
      if (outcome.status === 'REJECTED') clearOrderAction(scope.accountKey, created.orderNo, action.key, true);
      else if (outcome.status === 'NOT_SEEN' && outcome.canResumeSameKey && action.paymentMethod === 'WALLET') unseenPaymentKey = action.key;
      else if (outcome.status === 'SUCCEEDED') {
        const receipt = paidOrderReceipt(outcome.receipt);
        markOrderActionPaid(scope.accountKey, created.orderNo, receipt);
        confirmedCheckoutPayment.value = { receipt, account: captureAccountScope(), productNo: scope.productNo, paymentKey: action.key };
        orderId.value = created.orderNo;
        presentSettledPurchase(false);
        return;
      } else {
        checkoutPaymentCommandPending.value = { orderNo: created.orderNo, key: action.key };
        throw new Error('ORIGINAL_ORDER_COMMAND_UNRESOLVED');
      }
    }
    const lookup = await orders.lookupRemoteOrder(created.orderNo, { fresh: true });
    if (!isCurrentCheckoutRoute(scope) || !sourceCurrent()) return;
    const order = lookup?.isCurrent() ? lookup.order : undefined;
    if (!order) throw new Error('ORDER_READBACK_UNAVAILABLE');
    if (order.status === 'activated' || order.status === 'inventory') {
      if (action?.kind === 'pay') clearOrderAction(scope.accountKey, created.orderNo, action.key);
      orderId.value = created.orderNo;
      presentSettledPurchase(false);
      return;
    }
    if (order.status !== 'cancelled' && order.status !== 'expired') {
      if (order.status !== 'placed') throw new Error('ORIGINAL_ORDER_COMMAND_UNRESOLVED');
      if (unseenPaymentKey) clearOrderAction(scope.accountKey, created.orderNo, unseenPaymentKey, false);
      // After an ambiguous response, the explicit retry only reads the original until its state is settled.
      if (explicitLeave && action?.kind === 'cancel') throw new Error('ORDER_CANCELLATION_UNCONFIRMED');
      if (intent === 'resume-cancel' && readOrderAction(scope.accountKey, created.orderNo)?.key !== action?.key) { leaveCheckout(); return; }
      const cancellation = beginOrderAction(scope.accountKey, 'cancel', created.orderNo, null);
      const outcome = await orders.cancelOrderRemoteResult(created.orderNo);
      if (!isCurrentCheckoutRoute(scope) || originalOrderReadDenied.value) return;
      if (outcome === 'payment-in-progress') {
        const latest = await orders.ensureRemoteOrder(created.orderNo).catch(() => undefined);
        if (!isCurrentCheckoutRoute(scope) || originalOrderReadDenied.value) return;
        if (latest && ['paid', 'provisioning', 'activated', 'inventory', 'provisioning_failed'].includes(latest.status)) {
          orderId.value = latest.id;
          presentSettledPurchase(false);
          return;
        }
        await showCancelPaymentRefusal(order.id, order.productName);
        return;
      }
      if (outcome !== 'cancelled') {
        const latest = orders.orders.find(item => item.id === created.orderNo);
        if (latest?.status === 'activated' || latest?.status === 'inventory') {
          clearOrderAction(scope.accountKey, created.orderNo, cancellation.key);
          orderId.value = created.orderNo; presentSettledPurchase(false); return;
        }
        if (latest?.status !== 'expired') throw new Error('ORDER_CANCELLATION_UNCONFIRMED');
      }
      clearOrderAction(scope.accountKey, created.orderNo, cancellation.key);
    } else {
      const settledKey = action?.kind === 'cancel' ? action.key : unseenPaymentKey;
      if (settledKey) clearOrderAction(scope.accountKey, created.orderNo, settledKey, false);
    }
    forgetCheckoutOrder(scope.accountKey, scope.productNo, created.orderNo);
    retireRemoteOrderKey();
    createdCheckoutOrder.value = null;
    leaveCheckout();
  } catch {
    if (!isCurrentCheckoutRoute(scope) || originalOrderReadDenied.value) return;
    const denial = checkoutPaymentCommandDenial.value?.cause;
    leaveError = denial ? geoPolicyUserMessage(denial, t.value.geoPolicy) || t.value.rewards.readDenied
      : t.value.orders.resultReadback;
    checkoutLeaveRetry = intent;
  } finally {
    // Hiding invalidates route writes, but must still release this attempt's UI.
    if (attempt === checkoutLeaveAttempt) {
      if (isCurrentCheckoutRoute(scope) && !originalOrderReadDenied.value) {
        paymentBlocked.value = '';
        checkoutLeaveError.value = leaveError;
      }
      checkoutLeaving.value = false;
    }
  }
}

function canIncreaseCheckoutQuantity(): boolean {
  if(voucherSelecting.value)return false;
  return pageAlive && pageVisible && quantityReady.value && checkoutRouteInitialized && !activeCheckoutLoad
    && !promotionRoute.value && !!product.value && !purchaseUnavailable.value
    && (step.value === 'select-payment' || step.value === 'confirm')
    && !quantitySwitching.value && !confirming && !purchaseConfirmationOpen && dialogsOpen === 0
    && !trialCheckoutSource.value && !trialConversionMode.value && !appliedTradeinView.value
    && !reAddingTradein.value && !remoteTradeinRecoveryRequired.value
    && !activeSession.value && !resumeSessionId && !orderId.value
    && !remoteOrderFailure.value && !receiptWriteFailure.value && !pendingCheckoutCreate.value;
}

async function increaseCheckoutQuantity(): Promise<void> {
  if (!canIncreaseCheckoutQuantity()) return;
  const scope = captureCheckoutRoute();
  quantitySwitching.value = true;
  try {
    // A quantity edit must never bypass an original single-item transaction.
    if (await resumeServerOrder(scope) || !isCurrentCheckoutRoute(scope)) return;
    const commands = readAccountRow<RemoteCheckoutCommands>(REMOTE_CHECKOUT_COMMANDS_KEY, scope.accountKey, true);
    if (Object.keys(commands?.commands ?? {}).some(intent => intent.split('|')[0] === scope.productNo)) {
      toast.warn(t.value.store.coRecoverOriginalOrder);
      return;
    }
    // Use the existing items contract and a new read-only quote. This action
    // neither creates an order nor pays; the normal confirmation remains next.
    await navReplace(promotionCheckoutHref([{ productNo: scope.productNo, quantity: 2 }]));
  } catch {
    if (isCurrentCheckoutRoute(scope)) toast.warn(t.value.store.purchaseEligibilityError);
  } finally {
    quantitySwitching.value = false;
  }
}

// IDEMPOTENCY-FRESH-OK: 下面 738-740 行先读**持久化**的 durable 键(readAccountRow),命中就直接返回 ——
// 这把钥匙跨 App 重启都稳,是全仓最强的一处;现铸分支只在「这个 intent 头一次」时走到。
function remoteOrderIntent(): string {
  const p = product.value;
  const intent = [p?.id ?? "unknown", voucherQuote.id ?? "", payment.value,
    tradein.appliedTradein?.canonicalQuote?.sourceDeviceId ?? "ordinary"].join("|");
  const sourceVersion = tradein.appliedTradein?.canonicalQuote?.sourceRowVersion;
  return sourceVersion == null ? intent : `${intent}|${sourceVersion}`;
}

function remoteOrderKey(): string {
  const intent = remoteOrderIntent();
  const accountKey = orders.currentAccountKey();
  return acquireAccountCommandKey(REMOTE_CHECKOUT_COMMANDS_KEY, accountKey, intent, "h7-order");
}

function retireRemoteOrderKey(intent = remoteOrderIntent(), accountKey = orders.currentAccountKey(), expectedKey?: string): void {
  const persisted = readAccountRow<RemoteCheckoutCommands>(REMOTE_CHECKOUT_COMMANDS_KEY, accountKey, expectedKey !== undefined);
  const storedKey = persisted?.commands?.[intent];
  if (persisted?.commands && storedKey && (expectedKey === undefined || storedKey === expectedKey)) {
    const commands = { ...persisted.commands };
    delete commands[intent];
    // persist-verdict-ok: 退役旧键失败只会让下一次同 intent 复用旧键(服务端幂等回同一单),不铸新单
    const saved = writeAccountRow<RemoteCheckoutCommands>(REMOTE_CHECKOUT_COMMANDS_KEY, accountKey, { commands });
    if (expectedKey !== undefined && !saved) throw new Error("ACCOUNT_COMMAND_STORAGE_UNAVAILABLE");
  }
  remoteOrderCommandKey.clear();
}

function resetRejectedTradein(recovery: CheckoutTradeinRecovery, clearSelection: boolean) {
  remoteTradeinRecoveryRequired.value = false;
  remoteTradeinRecoveryError.value = false;
  step.value = 'select-payment';
  if (clearSelection) clearRejectedTradeinSelection(recovery);
}

function clearRejectedTradeinSelection(recovery: CheckoutTradeinRecovery) {
  if (tradein.appliedTradein?.canonicalQuote?.sourceDeviceId === recovery.tradeinQuote.sourceDeviceId
      && tradein.appliedTradein.canonicalQuote.sourceRowVersion === recovery.tradeinQuote.sourceRowVersion) {
    tradein.clearApplied(tradeinOwner);
    removedTradein.value = true;
  }
}

function restoreInsufficientTradein(quote: CanonicalTradeinQuote) {
  // A resumed payment can use the command's quote before checkout has applied it.
  tradein.applyTradein(String(quote.sourceDeviceId), quote.targetProductNo as DeviceKind, quote, tradeinOwner);
  void refreshCheckoutWallet();
}

function rejectRemoteTradein(accountKey: string, recovery: CheckoutTradeinRecovery, key: string, message?: string): never {
  if (message === 'PURCHASE_PAYMENT_EXPIRED') markTradeinPurchaseExpired(accountKey, key);
  finishCheckoutTradein(accountKey, recovery);
  const reason = tradeinRejectionKey(message);
  const insufficient = reason === 'rejectTradeinInsufficient';
  const recovering = message === TRADEIN_RUNTIME_RECOVERING;
  resetRejectedTradein(recovery, !recovering && !insufficient);
  if (insufficient) restoreInsufficientTradein(recovery.tradeinQuote);
  if (reason) toast.warn(...tradeinRejectionToast(reason, locale.code));
  else toast.warn(recovering ? t.value.tradein.errPleaseRetry : purchaseRecoveryCopy(locale.code).rejected);
  throw new Error('PAYMENT_CANCELLED');
}

function applyExternalTradeinRejection(recovery: CheckoutTradeinRecovery, reason: NonNullable<ReturnType<typeof tradeinPaymentRejection>>) {
  const insufficient = reason === 'rejectTradeinInsufficient';
  resetRejectedTradein(recovery, !insufficient);
  if (insufficient) return restoreInsufficientTradein(recovery.tradeinQuote);
  checkoutCapacityTradeinRejection.value = reason;
}

function isUnsubmittedTradeinQuote(stored: CheckoutTradeinRecovery, denial: PurchasePaymentReadDenial, accountKey: string, key: string) {
  return denial.accountKey === accountKey && stored.tradeinCommandSubmitted === false && !stored.orderNo && !stored.tradeinResult
    && !denial.orderNo && !denial.intentNo && !stored.tradeinOriginal && !hasTradeinPurchaseIntent(accountKey, key);
}

async function requoteRejectedTradein(recovery: CheckoutTradeinRecovery, scope: CheckoutRouteScope,
  current: () => boolean, recoverDenied: boolean, message: string): Promise<never> {
  resetRejectedTradein(recovery, false);
  const fresh = await readCheckoutTradeinQuote(scope, recovery.tradeinQuote, current, recoverDenied).catch(() => null);
  if (fresh) applyChangedTradeinQuote(fresh, true);
  else if (current()) {
    clearRejectedTradeinSelection(recovery);
    const reason = message === "TRADEIN_SOURCE_VERSION_CONFLICT" ? "rejectCapacitySourceChanged" : "rejectTradeinPriceChanged";
    toast.warn(...tradeinRejectionToast(reason, locale.code));
  }
  throw new Error("PAYMENT_CANCELLED");
}

async function completeRemoteTradein(recovery: CheckoutTradeinRecovery, submissionScope: CheckoutRouteScope, options: {
  newSubmission?: boolean; retainRecovery?: boolean; readOnly?: boolean; recoverDenied?: boolean; current?: () => boolean;
  resumeUnpaidKey?: string;
  recoveredQuoteAnswer?: QuoteSheetAnswer;
  confirmedTradein?: CanonicalTradeinQuote | null;
} = {}): Promise<CanonicalTradeinResult> {
  const { newSubmission = false, retainRecovery = false, readOnly = false, recoverDenied = false, confirmedTradein } = options;
  const scopeIsCurrent = options.current ?? (() => isCurrentCheckoutRoute(submissionScope));
  const key = recovery.commandKey.replace("h7-order:", "e3-tradein:");
  const accountKey = submissionScope.accountKey;
  const stillOwnsKey = () => scopeIsCurrent() && readCheckoutTradein(accountKey, recovery.productNo)?.commandKey === recovery.commandKey;
  // BUG-524: a rejected command can be read back before this page has any applied quote.
  const rejectCommand = async (message?: string): Promise<never> => {
    if (message !== "TRADEIN_QUOTE_CHANGED" && message !== "TRADEIN_SOURCE_VERSION_CONFLICT")
      rejectRemoteTradein(accountKey, recovery, key, message);
    finishCheckoutTradein(accountKey, recovery);
    return requoteRejectedTradein(recovery, submissionScope, scopeIsCurrent, recoverDenied, message);
  };
  const readCommand = async () => {
    const previous = tradeinCommandAccess.value?.key === key ? tradeinCommandAccess.value.access : undefined;
    if (previous?.status === "denied" && !recoverDenied || Date.now() < paymentCommandRetryNotBefore(apiClient, "trade-in", key))
      throw new Error("PAYMENT_RESULT_UNRESOLVED");
    let result: PaymentCommandReceipt;
    try {
      result = await readPaymentCommand(apiClient, "trade-in", key);
      if (!stillOwnsKey()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
      tradeinCommandAccess.value = { key, access: paymentAccessReady };
    } catch (cause) {
      if (stillOwnsKey()) {
        const access = paymentReadFailure(cause, `/api/app/payment-commands/trade-in/${encodeURIComponent(key)}`);
        if (previous?.status !== "denied" || access.status === "denied") tradeinCommandAccess.value = { key, access };
      }
      throw cause;
    }
    if (result.status === "REJECTED") return rejectCommand(result.message);
    return result;
  };
  let reviewedQuote = recovery.tradeinQuote;
  const canResumeOriginal = (result: PaymentCommandReceipt) => result.status === "NOT_SEEN" && result.canResumeSameKey
    && hasKnownCheckoutTradeinStatus(reviewedQuote) && !recovery.tradeinInputChanged && !recovery.tradeinResult
    && !recovery.orderNo && !hasTradeinPurchaseIntent(accountKey, key);
  const resumingUnpaid = !readOnly && options.resumeUnpaidKey === recovery.commandKey && recovery.tradeinCommandSubmitted !== false;
  tradeinInputChanged.value = recovery.tradeinInputChanged === true;
  let recoveredResult = recovery.tradeinResult ? parseCanonicalTradeinResult(recovery.tradeinResult) : undefined;
  if (recoveredResult && recovery.orderNo !== recoveredResult.orderNo) throw new Error("E3_TRADEIN_RECEIPT_QUOTE_MISMATCH");
  if (!newSubmission && !recoveredResult && !options.recoveredQuoteAnswer) {
    if (!stillOwnsKey()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
    const result = await readCommand();
    if (result.status === "SUCCEEDED") {
      unpaidTradein.value = null;
      recoveredResult = parseCanonicalTradeinResult(result.receipt);
    } else if (canResumeOriginal(result)) {
      // BUG-997: an unseen submitted command can only proceed from its own explicit resume action.
      if (recovery.tradeinCommandSubmitted !== false && !resumingUnpaid) throw new Error("TRADEIN_UNPAID");
      if (readOnly && !remoteTradeinRecoveryError.value) throw new Error("PAYMENT_RESULT_UNRESOLVED");
      const sku = await refreshPurchaseEligibility(submissionScope, false, recoverDenied);
      if (!stillOwnsKey()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
      if (sku !== "eligible") {
        if (!resumingUnpaid) throw new Error("TRADEIN_REVIEW_UNAVAILABLE");
        toast.warn(sku === "outOfStock" ? t.value.store.temporarilyOutOfStock : purchaseEligibilityFailureCopy());
        throw new Error("TRADEIN_UNPAID");
      }
      const fresh = await readCheckoutTradeinQuote(submissionScope, reviewedQuote, stillOwnsKey, recoverDenied).catch(cause => {
        const reason = tradeinReviewRefusalReason(cause);
        if (reason && stillOwnsKey()) {
          if (resumingUnpaid) {
            if (hasTradeinPurchaseIntent(accountKey, key)) throw new Error("PAYMENT_RESULT_UNRESOLVED");
            finishCheckoutTradein(accountKey, recovery);
            resetRejectedTradein(recovery, true);
            foregroundTradeinSignature = null;
          }
          tradeinReviewRefusal.value = { key, reason };
        }
        if (resumingUnpaid && !reason) return null;
        throw cause;
      });
      if (!stillOwnsKey()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
      if (!fresh) {
        if (!resumingUnpaid) throw new Error("TRADEIN_REVIEW_UNAVAILABLE");
        toast.warn(t.value.tradein.errPleaseRetry);
        throw new Error("TRADEIN_UNPAID");
      }
      if (resumingUnpaid) {
        if (hasTradeinPurchaseIntent(accountKey, key)) throw new Error("PAYMENT_RESULT_UNRESOLVED");
        unpaidTradein.value = null;
        // A sent key is bound to the frozen input. Changed terms require a new confirmation and key.
        if (!sameTradeinTerms(reviewedQuote, fresh)) {
          finishCheckoutTradein(accountKey, recovery);
          applyChangedTradeinQuote(fresh);
          throw new Error("PAYMENT_CANCELLED");
        }
        tradein.applyTradein(String(reviewedQuote.sourceDeviceId), reviewedQuote.targetProductNo as DeviceKind, reviewedQuote, tradeinOwner);
      } else if (!sameTradeinTerms(reviewedQuote, fresh) || tradeinReview.value || readOnly) {
        if (!readOnly && tradeinReview.value?.key === key && confirmedTradein && sameTradeinTerms(confirmedTradein, fresh)
            && activeTradeinQuote.value === confirmedTradein && !hasTradeinPurchaseIntent(accountKey, key)) {
          // The original pointer proves this key has never been sent. Replace only its local review terms.
          recovery = { ...recovery, tradeinQuote: fresh };
          rememberCheckoutOrder(accountKey, recovery);
          originalTradein.value = recovery;
          reviewedQuote = fresh;
          tradeinReview.value = null;
        } else {
          tradeinReview.value = { key, quote: fresh };
          tradein.applyTradein(String(fresh.sourceDeviceId), fresh.targetProductNo as DeviceKind, fresh, tradeinOwner);
          remoteTradeinRecoveryError.value = false;
          step.value = "select-payment";
          if (!readOnly) toast.warn(t.value.store.coTotalQuoteChanged);
          throw new Error("TRADEIN_REVIEW_REQUIRED");
        }
      }
      remoteTradeinRecoveryError.value = false;
    } else throw new Error("PAYMENT_RESULT_UNRESOLVED");
  }
  const knownTargetStatus = hasKnownCheckoutTradeinStatus(reviewedQuote);
  if (!knownTargetStatus && !recoveredResult) throw new Error("PAYMENT_RESULT_UNRESOLVED");
  const verifiedTargetStatus = knownTargetStatus && !recovery.tradeinInputChanged ? reviewedQuote.targetDeviceStatus : recoveredResult?.targetDeviceStatus;
  const expectedActive = verifiedTargetStatus == null ? null : verifiedTargetStatus === "ACTIVE";
  const authorizationIsCurrent = () => {
    if (!scopeIsCurrent()) return false;
    if (!newSubmission && !activeTradeinQuote.value) return true;
    const shown = activeTradeinQuote.value;
    return !!shown && sameTradeinTerms(reviewedQuote, shown);
  };
  const canAccess = (): PaymentAccess => {
    if (!authorizationIsCurrent() || recovery.tradeinInputChanged) return { status: "changed" };
    if (remotePurchaseEligibilityAccess.value.status !== "ready") return remotePurchaseEligibilityAccess.value;
    return readTradeinQuoteAccess(reviewedQuote.sourceDeviceId, reviewedQuote.targetProductNo);
  };
  const canPayWallet = () => trialWalletAccess(reviewedQuote.payableUsdt, canAccess);
  const markCommandSubmitted = () => {
    if (canAccess().status !== "ready" || !stillOwnsKey()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
    recovery = { ...recovery, tradeinCommandSubmitted: true };
    rememberCheckoutOrder(accountKey, recovery);
    return key;
  };
  let orderSourceCurrent = () => false;
  const retainReceipt = (receipt: CanonicalTradeinResult) => {
    if (receipt.sourceDeviceId !== reviewedQuote.sourceDeviceId
      || !recovery.tradeinInputChanged && Math.abs(purchasePrincipalUsdt(receipt) - reviewedQuote.payableUsdt) > 0.000001)
      throw new Error("E3_TRADEIN_RECEIPT_QUOTE_MISMATCH");
    if (recovery.tradeinResult?.orderNo !== receipt.orderNo) {
      recovery = { ...recovery, orderNo: receipt.orderNo, tradeinResult: receipt };
      rememberCheckoutOrder(submissionScope.accountKey, recovery);
    }
    confirmedCheckoutTradein.value = { receipt, account: captureAccountScope(), productNo: recovery.productNo };
    orderId.value = receipt.orderNo;
    if (!settledResultReplay.value) presentSettledPurchase(false);
    return receipt;
  };
  return completeVerifiedMutation({
        submit: async () => {
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          remoteTradeinRecoveryRequired.value = true;
          if (recoveredResult) return retainReceipt(recoveredResult);
          let submitted: CanonicalTradeinResult | null = null;
          let externalSourceConflict = false;
          const summary = productDisplayName(reviewedQuote.targetProductNo, t.value.headerTitles.storeProduct, reviewedQuote.targetProductName);
          const paid = await executeSelectedPurchase({amount:recovery.tradeinQuote.payableUsdt,currency:'USDT',summary,precision:6,canAccess:canPayWallet},
            async authorization=>{
              if (canPayWallet().status !== "ready") return null;
              try {
                return await deviceE3Api.submit(recovery.tradeinQuote.sourceDeviceId,recovery.productNo,markCommandSubmitted(),recovery.tradeinQuote,authorization);
              } catch (error) {
                // A refused PIN ends this resume attempt. The next one starts by checking the original command again.
                if (resumingUnpaid && stillOwnsKey() && (isApiRefusal(error, 422, "PAYMENT_PASSWORD_INCORRECT")
                    || isApiRefusal(error, 429, "PAYMENT_PASSWORD_LOCKED") || isApiRefusal(error, 423, "PAYMENT_PASSWORD_LOCKED"))) {
                  const pin = await usePaymentPassword().refreshStatus({ isCurrent: stillOwnsKey, silent: true });
                  if (stillOwnsKey()) toast.warn(pin?.lockedUntil ? t.value.paymentPin.lockedLabel
                    : pin ? fmt(t.value.paymentPin.incorrect, { n: pin.remainingAttempts }) : t.value.paymentPin.readFailed);
                  return null;
                }
                if (stillOwnsKey() && isApiRefusal(error, 409, "PAYMENT_COMMAND_INPUT_CHANGED")) {
                  recovery = { ...recovery, tradeinInputChanged: true };
                  rememberCheckoutOrder(accountKey, recovery);
                  tradeinInputChanged.value = true;
                  remoteTradeinRecoveryError.value = true;
                  const original = await readCommand();
                  if (original.status === "SUCCEEDED") return parseCanonicalTradeinResult(original.receipt);
                  throw new Error("PAYMENT_RESULT_UNRESOLVED");
                }
                if (scopeIsCurrent() && (isApiRefusal(error, 409, "TRADEIN_SOURCE_VERSION_CONFLICT")
                    || tradeinPaymentRejection(error) || isApiRefusal(error, 503, TRADEIN_RUNTIME_RECOVERING))) {
                  return rejectCommand(asApiError(error).message);
                }
                throw error;
              }
            },authorizationIsCurrent,
            {kind:'TRADE_IN',payload:{sourceDeviceId:reviewedQuote.sourceDeviceId,expectedSourceVersion:reviewedQuote.sourceRowVersion,targetProductNo:recovery.productNo,expectedPayableUsdt:reviewedQuote.payableUsdt,expectedDiscountUsdt:reviewedQuote.discountUsdt},
              walletOnly: resumingUnpaid, recoveredQuoteAnswer: options.recoveredQuoteAnswer,
              onTradeinSourceConflict: () => { externalSourceConflict = true; },
              image:product.value?.id === recovery.productNo ? product.value.imageUrl : undefined,
              commandKey:markCommandSubmitted,tradeinKey:key,canAccess: phase => {
                const access = canAccess();
                return phase === "intent" && recovery.tradeinCommandSubmitted && access.status !== "denied" ? paymentAccessReady : access;
              },
              onReadDenied: denial => {
                if (!tradeinReadDenial.value) tradeinLayerDenial.value = denial;
                remoteTradeinRecoveryError.value = true;
              },
              onReplacementRefused: reason => {
                if (scopeIsCurrent()) applyExternalTradeinRejection(recovery, reason);
              },
              parseReceipt:parseCanonicalTradeinResult});
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          if (!paid) {
            if (externalSourceConflict) {
              if (hasTradeinPurchaseIntent(accountKey, key)) throw new Error("PAYMENT_RESULT_UNRESOLVED");
              // An empty intent lookup after a refused create already released the caller before automatic quoting.
              if (!readCheckoutTradein(accountKey, recovery.productNo) && !readCheckoutOrderPointer(accountKey, recovery.productNo))
                return requoteRejectedTradein(recovery, submissionScope, scopeIsCurrent, recoverDenied, "TRADEIN_SOURCE_VERSION_CONFLICT");
              return rejectCommand("TRADEIN_SOURCE_VERSION_CONFLICT");
            }
            const denial = tradeinLayerDenial.value;
            if (denial?.recoverQuote && denial.commandKey === key
                && isApiRefusal(denial.cause, 403, 'TRADEIN_ELIGIBILITY_NOT_MET')) {
              const stored = readCheckoutTradein(accountKey, recovery.productNo);
              if (stored?.commandKey === recovery.commandKey && isUnsubmittedTradeinQuote(stored, denial, accountKey, key)) {
                // Keep the recoverable denial, not a final review refusal that would block recoverQuote.
                tradeinLayerDenial.value = { ...denial, eligibility: 'refused' };
                throw new Error('TRADEIN_QUOTE_INELIGIBLE');
              }
            }
            if (tradeinReadDenial.value || canAccess().status !== "ready") throw new Error("PAYMENT_RESULT_UNRESOLVED");
            if (refusedPurchasePayment(submissionScope.accountKey, key)) throw new Error('PAYMENT_CANCELLED');
            // The server no longer holds this payment and its record is released: nothing is left to recover.
            if (!readCheckoutTradein(submissionScope.accountKey, recovery.productNo)) {
              remoteTradeinRecoveryRequired.value = false;
              throw new Error('PAYMENT_CANCELLED');
            }
            // A reload must not turn an unsubmitted choice into a permanent lock.
            // A resumed command keeps its key when the user closes the payment layer or PIN.
            const original = await readCommand();
            if (!scopeIsCurrent()) throw new Error('CHECKOUT_ACCOUNT_CHANGED');
            if (original.status === 'SUCCEEDED') submitted = parseCanonicalTradeinResult(original.receipt);
            else {
              if (resumingUnpaid && canResumeOriginal(original)) throw new Error("TRADEIN_UNPAID");
              if (recovery.tradeinCommandSubmitted === false && original.status === 'NOT_SEEN' && original.canResumeSameKey) {
                finishCheckoutTradein(submissionScope.accountKey, recovery);
                remoteTradeinRecoveryRequired.value = false;
                throw new Error('PAYMENT_CANCELLED');
              }
              throw new Error('PAYMENT_RESULT_UNRESOLVED');
            }
          } else submitted = paid;
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          return retainReceipt(submitted);
        },
        readback: async (submitted) => {
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          const lookup = await orders.lookupRemoteOrder(submitted.orderNo, { fresh: true, recoverDenied });
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          if (!lookup?.isCurrent()) return;
          orderSourceCurrent = orderApi.captureListRead();
          return lookup.canonicalOrder;
        },
        verifyOrder(submitted, persisted) {
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          const active = expectedActive ?? persisted?.canonicalStatus === "activated";
          if (!persisted || persisted.productNo !== recovery.productNo || persisted.tradeinNo !== submitted.tradeinNo
              || persisted.sourceDeviceId !== submitted.sourceDeviceId
              || persisted.targetDeviceId !== submitted.targetDeviceId
              || persisted.canonicalStatus !== (active ? "activated" : "inventory")
              || persisted.paymentStatus.toUpperCase() !== "PAID"
              || persisted.orderStatus.toUpperCase() !== "COMPLETED"
              || persisted.activationStatus.toUpperCase() !== (active ? "ACTIVATED" : "INVENTORY")
              || typeof persisted.amountUsdt !== "number"
              || Math.abs(persisted.amountUsdt - purchasePrincipalUsdt(submitted)) > 0.000001
              || Math.abs(persisted.discountUsdt - submitted.discountUsdt) > 0.000001) {
            throw new Error("E3_TRADEIN_READBACK_MISMATCH");
          }
        },
        // refreshRemoteFleet 自吞不 reject(resilience 门);verified mutation 靠 reject
        // 中断验证链,适配层把 false 升回 throw,保住「fleet 刷新失败 ≠ READBACK_MISMATCH」的语义。
        refreshFleet: async () => {
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          if (!(await app.refreshRemoteFleet())) throw new Error("E3_FLEET_REFRESH_UNAVAILABLE");
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
        },
        verifyFleet(submitted) {
          if (!scopeIsCurrent()) throw new Error("CHECKOUT_ACCOUNT_CHANGED");
          const target = app.devices.find((device) => device.id === String(submitted.targetDeviceId));
          const source = app.devices.find((device) => device.id === String(submitted.sourceDeviceId));
          if (!target || target.activationUnconfirmed || (newSubmission && (target.activatedAt != null) !== expectedActive)
              || (source && source.activatedAt != null)) {
            throw new Error("E3_TRADEIN_FLEET_READBACK_MISMATCH");
          }
        },
        commit(submitted) {
          if (!scopeIsCurrent()) return;
          if (!orderSourceCurrent()) throw new Error("E3_TRADEIN_ORDER_READ_UNAVAILABLE");
          checkoutResultReadDenial.value = undefined;
          if (!retainRecovery) finishCheckoutTradein(submissionScope.accountKey, recovery);
          orderId.value = submitted.orderNo;
          if (tradein.appliedTradein?.canonicalQuote?.sourceDeviceId === recovery.tradeinQuote.sourceDeviceId
              && tradein.appliedTradein.canonicalQuote.sourceRowVersion === recovery.tradeinQuote.sourceRowVersion) tradein.clearApplied();
          remoteTradeinRecoveryRequired.value = false;
          remoteTradeinRecoveryError.value = false;
          tradeinInputChanged.value = false;
          presentSettledPurchase(false);
        },
      });
}

async function resumeTradeinOriginal(original: CheckoutTradeinRecovery, scope: CheckoutRouteScope,
  recoverDenied: boolean, showPayment: boolean) {
  const { accountKey, productNo } = scope;
  const intentNo = original.tradeinOriginal?.intentNo;
  const current = () => {
    if (!isForegroundCheckoutRoute(scope)) return false;
    const stored = readCheckoutTradein(accountKey, productNo);
    return stored?.commandKey === original.commandKey && stored.tradeinOriginal?.intentNo === intentNo;
  };
  originalTradein.value = original;
  remoteTradeinRecoveryError.value = true;
  tradeinLayerDenial.value = null;
  const summary = productDisplayName(productNo, t.value.headerTitles.storeProduct, original.tradeinQuote.targetProductName);
  try {
    await purchasePayment.recoverTradeinOriginal(accountKey, original, summary, current, recoverDenied, showPayment);
    if (current()) originalTradein.value = readCheckoutTradein(accountKey, productNo);
  } catch (cause) {
    if (!isReadAuthorizationDenial(cause)) throw cause;
    if (current()) tradeinLayerDenial.value = { accountKey, kind: 'TRADE_IN', intentNo, cause };
  }
  return true;
}

async function resumePendingRemoteTradein(scope: CheckoutRouteScope,
  { navigate = false, readOnly = false, recoverDenied = false, confirmedTradein, resumeUnpaidKey }: {
    navigate?: boolean; readOnly?: boolean; recoverDenied?: boolean; confirmedTradein?: CanonicalTradeinQuote | null; resumeUnpaidKey?: string;
  } = {}): Promise<boolean> {
  const current = () => isCurrentCheckoutRoute(scope) && (!readOnly || foregroundReadAllowed());
  if (!remoteApiEnabled || !current()) return false;
  let recovery: CheckoutTradeinRecovery | null;
  try { recovery = readCheckoutTradein(scope.accountKey, scope.productNo); }
  catch {
    originalTradein.value = null;
    unpaidTradein.value = null;
    remoteTradeinRecoveryRequired.value = true;
    remoteTradeinRecoveryError.value = true;
    return true;
  }
  originalTradein.value = recovery;
  if (!recovery || recovery.commandKey !== unpaidTradein.value?.commandKey || recovery.tradeinResult) unpaidTradein.value = null;
  if (!recovery) return false;
  const key = recovery.commandKey.replace("h7-order:", "e3-tradein:");
  const statusKnown = hasKnownCheckoutTradeinStatus(recovery.tradeinQuote);
  const refused = !recovery.tradeinOriginal && statusKnown && refusedPurchasePayment(scope.accountKey, key);
  if (refused) {
    originalTradein.value = null;
    unpaidTradein.value = null;
    remoteTradeinRecoveryRequired.value = false;
    remoteTradeinRecoveryError.value = false;
    if (navigate) return false;
    await usePurchasePayment().resume(refused);
    return true;
  }
  remoteTradeinRecoveryRequired.value = true;
  if (tradeinReviewRefusal.value?.key === key) return true;
  if (remoteTradeinRecoveryBusy.value || tradeinReadDenial.value && !recoverDenied) return true;
  remoteTradeinRecoveryBusy.value = true;
  try {
    if (recovery.tradeinOriginal) return await resumeTradeinOriginal(recovery, scope, recoverDenied, !readOnly);
    let recoveredQuoteAnswer: QuoteSheetAnswer | undefined;
    const denial = tradeinLayerDenial.value;
    if (denial && (recoverDenied || denial.eligibility === 'unavailable')) {
      readOnly = true;
      const recovered = denial.recoverQuote ? await denial.recoverQuote()
        : denial.intentNo ? await recoverOriginalPurchaseRead("TRADE_IN", denial.intentNo, current) : false;
      if (!recovered || !current()) return true;
      if (denial.recoverQuote) {
        const stored = readCheckoutTradein(scope.accountKey, scope.productNo);
        if (denial.commandKey !== key || stored?.commandKey !== recovery.commandKey) return true;
        recovery = stored;
        if (stored.tradeinOriginal) return await resumeTradeinOriginal(stored, scope, recoverDenied, true);
        if (recovered !== true && isUnsubmittedTradeinQuote(stored, denial, scope.accountKey, key)) {
          if (recovered.kind === 'original') {
            // Bind before the first snapshot so closing checkout cannot lose this payment's identity.
            const linked = { ...stored, tradeinOriginal: { intentNo: recovered.intentNo } };
            rememberCheckoutOrder(scope.accountKey, linked);
            return await resumeTradeinOriginal(linked, scope, recoverDenied, true);
          }
          if (recovered.kind === 'denied') {
            tradeinLayerDenial.value = { ...denial, cause: recovered.cause,
              eligibility: isApiRefusal(recovered.cause, 403, 'TRADEIN_ELIGIBILITY_NOT_MET') ? 'refused' : undefined };
            return true;
          }
          if (recovered.kind === 'unavailable') {
            tradeinLayerDenial.value = { ...denial, cause: undefined, eligibility: 'unavailable' };
            return true;
          }
          tradeinLayerDenial.value = null;
          if (recovered.kind === 'sheet') {
            // Reattach the unsent choice to checkout so wallet fallback still requires an explicit confirmation.
            recoveredQuoteAnswer = recovered;
            remoteTradeinRecoveryError.value = false;
          } else {
            finishCheckoutTradein(scope.accountKey, stored);
            if (recovered.kind === 'requote') return await requoteRejectedTradein(stored, scope, current, recoverDenied, recovered.message);
            applyExternalTradeinRejection(stored, recovered.reason);
            toast.warn(...tradeinRejectionToast(recovered.reason, locale.code));
            throw new Error('PAYMENT_CANCELLED');
          }
        }
      }
      tradeinLayerDenial.value = null;
    }
    const tracking = readOnly || recovery.tradeinResult || !statusKnown ? null : prepareTradeinPaymentRecovery(scope.accountKey, key, recovery.tradeinCommandSubmitted === false);
    if (tracking) {
      await tracking;
      if (!current()) return true;
      const stored = readCheckoutTradein(scope.accountKey, scope.productNo);
      originalTradein.value = stored;
      if (!stored) throw new Error('PAYMENT_CANCELLED');
      if (stored.commandKey !== recovery.commandKey) return true;
      recovery = stored;
    }
    const result = await completeRemoteTradein(recovery, scope, { retainRecovery: navigate, readOnly, recoverDenied, current, confirmedTradein, resumeUnpaidKey, recoveredQuoteAnswer });
    if (navigate && current()) {
      const navigated = await navReplace(`/pages/store/order-detail?id=${encodeURIComponent(result.orderNo)}`);
      if (navigated && isCurrentAccountScope({ accountKey: scope.accountKey, epoch: scope.accountEpoch })) {
        const stored = readCheckoutTradein(scope.accountKey, scope.productNo);
        if (stored?.commandKey === recovery.commandKey) finishCheckoutTradein(scope.accountKey, stored);
      } else if (current()) {
        remoteTradeinRecoveryRequired.value = true;
        remoteTradeinRecoveryError.value = true;
      }
    }
  } catch (error) {
    if (current()) {
      if (error instanceof Error && error.message === "TRADEIN_UNPAID") {
        unpaidTradein.value = recovery;
        remoteTradeinRecoveryError.value = true;
        return true;
      }
      unpaidTradein.value = null;
      if (error instanceof Error && error.message === "TRADEIN_REVIEW_REQUIRED") {
        if (!ordinaryCheckoutInitialized.value && !activeCheckoutLoad) await initializeCheckout(scope, "read-only");
        return false;
      }
      if (error instanceof Error && error.message === 'PAYMENT_CANCELLED') {
        remoteTradeinRecoveryRequired.value = false;
        remoteTradeinRecoveryError.value = false;
        step.value = 'select-payment';
        if (!ordinaryCheckoutInitialized.value) {
          if (activeCheckoutLoad) return false;
          // Release this recovery before reloading the ordinary checkout.
          remoteTradeinRecoveryBusy.value = false;
          await initializeCheckout(beginCheckoutRoute(), readOnly ? "read-only" : "entry");
          return true;
        }
        await retryCheckoutCapacity();
      } else remoteTradeinRecoveryError.value = true;
    }
  } finally {
    if (isCurrentCheckoutRoute(scope)) remoteTradeinRecoveryBusy.value = false;
  }
  return true;
}

async function navigateOriginalCheckoutOrder(url: string, scope: CheckoutRouteScope): Promise<boolean> {
  if (!isCurrentCheckoutRoute(scope)) return false;
  const navigated = await navReplace(url);
  if (isCurrentCheckoutRoute(scope)) originalOrderNavigationFailed.value = !navigated;
  return navigated;
}

let pendingCreateRead: Promise<void> | null = null;
function readPendingCheckoutCreate(recoverDenied = false) {
  if (pendingCreateRead) return pendingCreateRead;
  const read = checkPendingCheckoutCreate(recoverDenied).finally(() => {
    if (pendingCreateRead === read) pendingCreateRead = null;
  });
  pendingCreateRead = read;
  return read;
}
const createCommandRetryNotBefore = () => apiClient.readCooldownUntil?.("/api/orders/commands") ?? 0;
async function checkPendingCheckoutCreate(recoverDenied: boolean) {
  const pending = pendingCheckoutCreate.value;
  const pointer = pendingCreatePointer.value;
  const scope = captureCheckoutRoute();
  const key = currentCreateKey();
  if (!key || !isCurrentCheckoutRoute(scope) || !isTopCheckoutPage() || !foregroundReadAllowed()
    || pendingCreateDenied.value && !recoverDenied || Date.now() < createCommandRetryNotBefore()) return;
  const sourceCurrent = orderApi.captureListRead();
  const associated = !pending && !!pointer;
  if (associated && (!sourceCurrent() || orders.remoteListLoading)) return;
  const current = () => isCurrentCheckoutRoute(scope) && isTopCheckoutPage() && foregroundReadAllowed() && currentCreateKey() === key;
  let result;
  try {
    result = await orderApi.createCommand(key);
  } catch (cause) {
    if (current() && isReadAuthorizationDenial(cause)) pendingCreateReadDenial.value = { key, cause };
    return;
  }
  if (!current() || associated && !sourceCurrent()) return;
  pendingCreateReadDenial.value = undefined;
  if (!pending && (!pointer || pendingCreatePointer.value !== pointer)) return;
  if (result.status === 'SUCCEEDED') {
    const original = pending ? { productNo: scope.productNo, orderNo: result.orderNo,
      intent: pending.intent, commandKey: pending.request.idempotencyKey } : pointer;
    if (!original || original.orderNo !== result.orderNo) return;
    if (pending) {
      rememberCheckoutOrder(scope.accountKey, original);
      forgetCheckoutCreate(scope.accountKey, pending);
      pendingCheckoutCreate.value = null;
    }
    pendingCreatePointer.value = null;
    const outcome = await routeRecoveredCheckoutOrder(scope.accountKey, original, result.canonicalStatus, {
      isCurrentAccount: () => isCurrentAccountScope({ accountKey: scope.accountKey, epoch: scope.accountEpoch }),
      navigate: url => {
        pendingCreateFound.value = true;
        return navigateOriginalCheckoutOrder(`${url}&readback=1`, scope);
      },
    });
    if (outcome === 'absent' && isCurrentCheckoutRoute(scope)) {
      step.value = 'select-payment';
      if (!ordinaryCheckoutInitialized.value) await initializeCheckout(beginCheckoutRoute(), 'read-only');
    }
    return;
  }
  if (!pending) {
    if (result.status === "FAILED" || result.status === "NOT_FOUND") pendingCreatePointer.value = null;
    return;
  }
  if (!isCurrentCheckoutRoute(scope) || !isTopCheckoutPage() || !foregroundReadAllowed()
      || pendingCheckoutCreate.value?.request.idempotencyKey !== pending.request.idempotencyKey) return;
  if (result.status === 'NOT_FOUND') {
    // Release the pending screen while retaining the original payload and key for the next explicit confirm.
    confirmedMissingCreateKey.value = pending.request.idempotencyKey;
    step.value = 'select-payment';
    const reviewScope = ordinaryCheckoutInitialized.value ? scope : beginCheckoutRoute();
    if (!ordinaryCheckoutInitialized.value) await initializeCheckout(reviewScope, "read-only");
    if (isCurrentCheckoutRoute(reviewScope) && !canResubmitPendingCreate.value) toast.info(t.value.store.coPendingCreateNotFound);
  } else if (result.status === 'FAILED') {
    // The active key can be released while the original request still owns the B60 readback.
    retireRemoteOrderKey(pending.intent, scope.accountKey, pending.request.idempotencyKey);
    if (!completeFailedCheckoutCreate(scope.accountKey, pending, result)) {
      pendingCheckoutCreate.value = readCheckoutCreate(scope.accountKey, scope.productNo);
      if (!pendingCreateUnresolved.value) await initializeCheckout(beginCheckoutRoute(), "read-only");
      return;
    }
    pendingCheckoutCreate.value = null;
    step.value = 'select-payment';
    const failure = new ApiError({ kind: 'http', status: result.code, code: result.code, message: result.message });
    if (orderTrialConversionRequired(failure)) {
      showTrialConversionRequired();
      return;
    }
    if (isApiRefusal(failure, 409, 'ORDER_AMOUNT_CHANGED')) {
      reviewChangedOrderAmount();
      return;
    }
    const outOfStock = isApiRefusal(failure, 409, 'PRODUCT_OUT_OF_STOCK');
    recoveredCreateRefusal.value = !ordinaryCheckoutInitialized.value;
    if (outOfStock) checkoutStockRefused.value = true;
    const reason = outOfStock ? t.value.store.temporarilyOutOfStock
      : isApiRefusal(failure, 409, 'F4B_MONTHLY_QUOTA_EXHAUSTED') ? t.value.store.purchaseMonthlyQuotaDepleted
      : isApiRefusal(failure, 409, 'PURCHASE_GATE_SOLD_OUT')
      ? t.value.store.purchaseEligibilityQuotaDepleted
      : isApiRefusal(failure, 403, 'PURCHASE_GATE_NOT_MET', 'PURCHASE_GATE_SOLD_OUT')
        || isApiRefusal(failure, 409, 'PURCHASE_GATE_NOT_MET', 'F4B_REQUIREMENTS_NOT_MET')
        ? t.value.store.coCapacityPurchaseConditions
        : isApiRefusal(failure, 404, 'PRODUCT_NOT_AVAILABLE')
          ? t.value.store.coCapacityProductUnavailable
          : orderPaymentRejection(failure, locale.code) ?? t.value.tradein.errPurchaseFailed;
    toast.warn(reason);
    if (!ordinaryCheckoutInitialized.value) await initializeCheckout(beginCheckoutRoute(), "read-only");
  }
}

function resumeServerOrder(routeScope = captureCheckoutRoute(), confirmedTradein?: CanonicalTradeinQuote | null): Promise<boolean> {
  if (!remoteApiEnabled || !isCurrentCheckoutRoute(routeScope)) return Promise.resolve(false);
  pendingCheckoutCreate.value = readCheckoutCreate(routeScope.accountKey, routeScope.productNo);
  if (pendingCheckoutCreate.value) return Promise.resolve(pendingCreateUnresolved.value);
  const key = JSON.stringify([routeScope.accountKey, routeScope.accountEpoch, routeScope.productNo, routeScope.generation]);
  if (serverOrderRecovery.value?.key === key) return serverOrderRecovery.value.promise;
  const promise = (async () => {
    if (tradeinReview.value && !confirmedTradein) return false;
    if (await resumePendingRemoteTradein(routeScope, { navigate: true, confirmedTradein })) return true;
    if (tradeinReview.value) return false;
    if (pendingCreatePointer.value && pendingCreateDenied.value) return true;
    const orderSourceCurrent = orderApi.captureListRead();
    const result = await recoverCheckoutOrder(routeScope.accountKey, routeScope.productNo, {
      list: orderApi.list,
      isCurrent: () => isCurrentCheckoutRoute(routeScope),
      isCurrentAccount: () => orderSourceCurrent() && isCurrentAccountScope({ accountKey: routeScope.accountKey, epoch: routeScope.accountEpoch }),
      navigate: (url) => isCurrentCheckoutRoute(routeScope) ? navReplace(url) : Promise.resolve(false),
    });
    if (!isCurrentCheckoutRoute(routeScope)) return true;
    originalOrderNavigationFailed.value = result === "navigation-failed";
    return result !== "absent" || recoverCapacityBeforePurchase([routeScope.productNo]);
  })().finally(() => { if (serverOrderRecovery.value?.key === key) serverOrderRecovery.value = null; });
  serverOrderRecovery.value = { key, promise };
  return promise;
}

function onKeyboardActivate(event: KeyboardEvent, action: () => void) {
  if (event.repeat) return;
  action();
}

async function offerWalletTopup(requiredUsdt: number, routeScope = captureCheckoutRoute()): Promise<void> {
  dialogsOpen += 1;
  const accepted = await confirm({
    title: t.value.errors.insufficientBalanceTitle,
    message: fmt(t.value.errors.insufficientBalanceMsg, { amt: formatAmount(requiredUsdt) }),
    confirmLabel: t.value.me.topup,
    cancelLabel: t.value.store.coCancel,
    icon: "warn",
    owner: dialogOwner,
  });
  dialogsOpen = Math.max(0, dialogsOpen - 1);
  if (!accepted || !isCurrentCheckoutRoute(routeScope)) return;
  const trialAmount = trialReviewQuote.value?.amountUSD ?? freeTrial.authoritativeQuote?.amountUSD ?? requiredUsdt;
  const shortfall = Math.max(0, Math.round(trialAmount * 1_000_000) - Math.round(app.user.usdtBalance * 1_000_000)) / 1_000_000;
  const href = trialRoute.value ? checkoutTrialTopupHref(routeScope, trialAmount, shortfall > 0 ? shortfall : null) : "/pages/me/wallet-topup";
  if (href) void navTo(href);
}

async function submitRemoteOrder(): Promise<void> {
  if (originalOrderReadDenied.value || failedKnownOrderNo.value || checkoutPaymentCommandBlocked.value) { confirming = false; return; }
  const submissionScope = captureCheckoutRoute();
  const scopeIsCurrent = () => isCurrentCheckoutRoute(submissionScope);
  const reviewedTotal = confirmationTotal.value;
  const reviewedTradein = activeTradeinQuote.value;
  const reviewedSubtotal = purchaseSubtotal.value;
  const reviewedDiscount = voucherDiscount.value;
  const reviewedOrderAmount = ordinaryOrderAmount.value;
  const reviewedVoucher = voucher.catalog.find(offer => offer.id === voucherQuote.id);
  const reviewedTrialVersion = trialView.value.quoteVersion;
  if (await resumePendingRemoteTradein(submissionScope)
      || (!hasOriginalCheckout.value && recoverCapacityBeforePurchase([submissionScope.productNo], true))) { confirming = false; return; }
  const walletReceiptScope = app.captureRemoteAccountRequest();
  const p = product.value;
  const requestedVoucherId = voucherQuote.id;
  if (!p || originalCheckoutClosed.value || checkoutOutOfStock.value || originalCheckoutOutOfStock.value || (!hasOriginalCheckout.value && purchaseUnavailable.value)) {
    confirming = false;
    return;
  }
  if (!Number.isFinite(quotedTotal) || quotedTotal < 0) {
    confirming = false;
    toast.warn(t.value.store.coTotalQuoteChanged);
    step.value = "select-payment";
    return;
  }
  const eligibility = createdCheckoutOrder.value || pendingCheckoutCreate.value ? 'eligible' : await refreshPurchaseEligibility(submissionScope);
  if (eligibility !== "eligible") {
    confirming = false;
    if (scopeIsCurrent() && eligibility !== "stale") {
      step.value = "select-payment";
      if (eligibility === "productUnavailable") leaveUnavailableProduct(submissionScope, product.value);
      else if (eligibility === "ineligible" && !checkoutEligibilityBlock.value) toast.warn(purchaseEligibilityFailureCopy());
    }
    return;
  }
  // Eligibility is account/SKU/page scoped. A late result cannot create an
  // order after an account change, product change, or page exit.
  if (!scopeIsCurrent()) {
    confirming = false;
    return;
  }
  if (!isConfirmedOrdinaryProduct()) {
    confirming = false;
    step.value = "select-payment";
    return;
  }
  if (!createdCheckoutOrder.value && !pendingCheckoutCreate.value && (trialQuoteScreenUnavailable.value || trialView.value.applied || hasLegacyTrialBalance()
      || reviewedTrialVersion !== trialView.value.quoteVersion || reviewedTotal !== confirmationTotal.value
      || reviewedTradein !== activeTradeinQuote.value)) {
    confirming = false;
    toast.warn(t.value.store.coTotalQuoteChanged);
    step.value = "select-payment";
    return;
  }
  let canonicalOrderCommitted = false;
  let recoveryOrderNo: string | null = null;
  let paymentKey: string | null = null;
  try {
    const tradeinContext = hasOriginalCheckout.value ? null : appliedTradeinView.value;
    if (!hasOriginalCheckout.value && tradein.appliedTradein && !tradeinContext) {
      throw new Error("E3_TRADEIN_QUOTE_REQUIRED");
    }
    if (tradeinContext) {
      const recoveryHref = originalCapacityCheckoutHref(submissionScope.accountKey);
      if (recoveryHref) {
        confirming = false;
        void navReplace(recoveryHref);
        return;
      }
      if (!reviewedTradein || quotedTotal !== reviewedTradein.payableUsdt) {
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
      let fresh: CanonicalTradeinQuote | null;
      try { fresh = await refreshAppliedTradeinQuote(submissionScope, reviewedTradein); }
      catch {
        if (scopeIsCurrent()) toast.warn(t.value.tradein.errPleaseRetry);
        return;
      }
      if (!fresh || !sameTradeinTerms(reviewedTradein, fresh)) return;
      const recovery: CheckoutTradeinRecovery = { productNo: p.id, orderNo: "", intent: remoteOrderIntent(),
        commandKey: remoteOrderKey(), tradeinQuote: { ...reviewedTradein }, tradeinCommandSubmitted: false };
      rememberCheckoutOrder(submissionScope.accountKey, recovery);
      originalTradein.value = recovery;
      remoteTradeinRecoveryRequired.value = true;
      await completeRemoteTradein(recovery, submissionScope, { newSubmission: true });
      return;
    }
    const existingOrder = createdCheckoutOrder.value;
    const pendingCreate = pendingCheckoutCreate.value;
    if (!existingOrder && (pendingCreate ? pendingCreate.request.voucherId : voucherAuthorityRequired.value)) {
      if (!await voucher.readBackRemote(scopeIsCurrent) || !scopeIsCurrent() || voucher.remoteStatus !== "ready") return;
      const match = pendingCreate
        ? voucher.bestVoucherFor(p.id, pendingCreate.subtotal) : voucherMatch.value;
      if ((match?.def.id ?? null) !== requestedVoucherId || (match?.discountUSD ?? 0) !== voucherQuote.discount
        || (!pendingCreate && (ordinaryOrderAmount.value !== reviewedOrderAmount || !totalStillConfirmed(quotedTotal)))) {
        reviewChangedOrderAmount(true);
        return;
      }
    }
    const creation = pendingCheckoutCreate.value ?? {
      request: { productNo: p.id, quantity: 1, voucherId: requestedVoucherId, idempotencyKey: remoteOrderKey() },
      intent: remoteOrderIntent(), subtotal: reviewedSubtotal, discount: reviewedDiscount, amount: reviewedTotal,
      expectedAmountUsdt: reviewedOrderAmount,
      productName: p.name, voucherName: reviewedVoucher?.name,
    };
    if (!existingOrder) {
      rememberCheckoutCreate(submissionScope.accountKey, creation);
      confirmedMissingCreateKey.value = null;
      pendingCheckoutCreate.value = creation;
    }
    const createRequest = checkoutCreateRequest(creation);
    const created = existingOrder ?? await orderApi.create(createRequest);
    if (!scopeIsCurrent()) return;
    createdCheckoutOrder.value = created;
    canonicalOrderCommitted = true;
    recoveryOrderNo = created.orderNo;
    // Persist the known server identity BEFORE payment. Refresh, lower balance,
    // consumed vouchers and full capacity must recover this order, not create another.
    rememberCheckoutOrder(orders.currentAccountKey(), {
      productNo: p.id, orderNo: created.orderNo, intent: creation.intent, commandKey: creation.request.idempotencyKey,
    });
    forgetCheckoutCreate(submissionScope.accountKey, creation);
    pendingCheckoutCreate.value = null;
    orderId.value = created.orderNo;
    const receipt = created.voucherRedemption;
    // A claimed voucher changes its UI state only after the order's explicit,
    // server-issued redemption receipt. Missing/mismatched receipts fail closed.
    if (requestedVoucherId
      ? created.voucherId !== requestedVoucherId
        || !receipt
        || receipt.voucherId !== requestedVoucherId
        || receipt.status !== "REDEEMED"
        || receipt.discountUsdt !== created.discountUsdt
      : receipt !== null) {
      throw new Error("H7_VOUCHER_REDEMPTION_RECEIPT_INVALID");
    }
    let lookup;
    try {
      lookup = await orders.lookupRemoteOrder(created.orderNo, { fresh: true });
    } catch (cause) {
      if (scopeIsCurrent() && (orders.remoteListDenied || isTransientReadFailure(cause))) {
        failedKnownOrderNo.value = created.orderNo;
        return;
      }
      throw cause;
    }
    if (!scopeIsCurrent()) return;
    if (!lookup?.isCurrent()) {
      failedKnownOrderNo.value = created.orderNo;
      return;
    }
    const persisted = lookup.canonicalOrder;
    const alreadySettled = persisted && ["activated", "inventory"].includes(persisted.canonicalStatus)
      && isCanonicalPaidOrder(persisted, created.orderNo);
    if (!persisted || persisted.productNo !== p.id || persisted.quantity !== 1
        || (!alreadySettled && (persisted.canonicalStatus !== "placed"
          || persisted.paymentStatus.toUpperCase() !== "PENDING"
          || persisted.orderStatus.toUpperCase() !== "PENDING_PAYMENT"
          || persisted.activationStatus.toUpperCase() !== "WAITING_PAYMENT"
          || created.paymentStatus.toUpperCase() !== "PENDING"
          || created.orderStatus.toUpperCase() !== "PENDING_PAYMENT"))
        || typeof persisted.amountUsdt !== "number"
        || Math.abs(persisted.amountUsdt - created.amountUsdt) > 0.000001
        || Math.abs(persisted.discountUsdt - created.discountUsdt) > 0.000001) {
      throw new Error("E20_CAPACITY_AVAILABLE_ORDER_READBACK_MISMATCH");
    }
    if (alreadySettled) { await resumeServerOrder(submissionScope); return; }
    if (created.amountUsdt !== (existingOrder ? reviewedTotal : Number(createRequest.expectedAmountUsdt))) {
      toast.warn(t.value.store.coTotalQuoteChanged);
      step.value = 'confirm';
      return;
    }
    if (readOrderAction(submissionScope.accountKey, created.orderNo)) {
      await navigateOriginalCheckoutOrder(`/pages/store/order-detail?id=${encodeURIComponent(created.orderNo)}`, submissionScope);
      return;
    }
    canonicalOrderCommitted = true;
    const sourceCurrent = orderApi.captureListRead();
    const paymentCurrent = () => scopeIsCurrent()&&sourceCurrent()&&!originalCheckoutClosed.value&&createdCheckoutOrder.value?.orderNo===created.orderNo
      &&isConfirmedOrdinaryProduct() && !orders.remoteListError && !failedKnownOrderNo.value
      &&createdCheckoutOrder.value.amountUsdt===created.amountUsdt&&reviewedTotal===netPrice.value
      &&persisted.expiresAt!==null&&nowTick.value<persisted.expiresAt;
    if (originalCheckoutOutOfStock.value) return;
    const paid = await executeSelectedPurchase({amount:created.amountUsdt,currency:'USDT',summary:p.name},
      async authorization=>{
        if (!paymentCurrent()) return null;
        const action=beginOrderAction(submissionScope.accountKey,'pay',created.orderNo,created.amountUsdt,'WALLET');
        paymentKey=action.key;
        try {return await orderApi.pay(created.orderNo,action.key,authorization);}
        catch(error){
          if (/^PAYMENT_PASSWORD_(INCORRECT|LOCKED|VERSION_CONFLICT|NOT_CONFIGURED|REQUIRED)$/.test(asApiError(error).message))
            clearOrderAction(submissionScope.accountKey,created.orderNo,action.key);
          throw error;
        }
      },
      paymentCurrent,{kind:'ORDER_PAY',payload:{orderNo:created.orderNo},orderNo:created.orderNo,deadlineAt:persisted.expiresAt,image:p.imageUrl,
        reorder:()=>void navTo(`/pages/store/detail?id=${encodeURIComponent(p.id)}`),
        onTrialConversionRequired: () => { if (scopeIsCurrent()) showTrialConversionRequired(); },
        commandKey:()=>{const action=beginOrderAction(submissionScope.accountKey,'pay',created.orderNo,created.amountUsdt,'EXTERNAL');paymentKey=action.key;return action.key;},parseReceipt:paidOrderReceipt});
    if (!paid) { step.value='confirm'; return; }
    if (!scopeIsCurrent()) return;
    if (paid.orderNo !== created.orderNo) {
      throw new Error("WALLET_PAYMENT_RECEIPT_ORDER_MISMATCH");
    }
    markOrderActionPaid(submissionScope.accountKey,created.orderNo,paid);
    if (paid.paymentMethod === "WALLET"
        && (paid.walletBalanceAfterUsdt === null
          || !app.adoptCommerceWallet(paid.walletBalanceAfterUsdt, walletReceiptScope))) {
      throw new Error("WALLET_PAYMENT_RECEIPT_ACCOUNT_MISMATCH");
    }
    orderId.value = created.orderNo;
    confirmedCheckoutPayment.value = { receipt: paid, account: captureAccountScope(), productNo: p.id, paymentKey };
    if (orders.remoteListDenied) checkoutResultReadDenial.value = orders.remoteListDenial;
    remoteOrderFailure.value = null;
    if (requestedVoucherId) void voucher.readBackAfterPayment();
    presentSettledPurchase(false);
    const settled = await orders.ensureRemoteOrder(created.orderNo, { fresh: true }).catch(() => undefined);
    if (!scopeIsCurrent()) return;
    // A server-confirmed provisioning failure is a settled result shown as such, not a read-back mismatch (03 §3.5.2).
    if (!settled || !["activated", "inventory", "provisioning_failed"].includes(settled.status)) {
      return;
    }
    if (paymentKey) clearOrderAction(submissionScope.accountKey,created.orderNo,paymentKey);
    // Fleet refresh is best effort after the authoritative paid receipt and
    // order readback. A temporary projection outage must not re-submit payment.
    void app.refreshRemoteFleet(walletReceiptScope);
    retireRemoteOrderKey();
    // Keep the durable original-order pointer until the result card is visible.
    // A reload during the replay still recovers this purchase before quoting.
    const accountKey = orders.currentAccountKey();
    presentSettledPurchase(isFirstHardwareOrder(created.orderNo), () => forgetCheckoutOrder(accountKey, p.id, created.orderNo));
  } catch (error) {
    if (!scopeIsCurrent()) return;
    if (verifiedCheckoutTradein.value) {
      remoteTradeinRecoveryError.value = true;
      return;
    }
    if (verifiedCheckoutPayment.value && (orders.remoteListDenied || checkoutResultReadDenial.value)) {
      presentSettledPurchase(false);
      return;
    }
    if (error instanceof Error && (error.message === 'PAYMENT_CANCELLED' || error.message === 'TRADEIN_QUOTE_INELIGIBLE')) return;
    const apiError = asApiError(error);
    const rejection = orderPaymentRejection(error, locale.code);
    const trialRequired = orderTrialConversionRequired(error);
    // Known purchase refusals settle the create. An ambiguous response keeps the original command.
    const amountChanged = !canonicalOrderCommitted && !remoteTradeinRecoveryRequired.value
      && isApiRefusal(error, 409, 'ORDER_AMOUNT_CHANGED');
    const keepForReadback = !trialRequired && !amountChanged && !checkoutCreateBlock(error)
      && !(rejection && isApiRefusal(error, 409, apiError.message))
      && (isAmbiguousEnvelopeOutcome(error) || apiError.message === "IDEMPOTENCY_RESULT_UNKNOWN");
    if (!remoteTradeinRecoveryRequired.value && !keepForReadback && !canonicalOrderCommitted) {
      const pending = pendingCheckoutCreate.value;
      if (pending) forgetCheckoutCreate(submissionScope.accountKey, pending);
      pendingCheckoutCreate.value = null;
      if (trialRequired && pending) retireRemoteOrderKey(pending.intent, submissionScope.accountKey, pending.request.idempotencyKey);
      else retireRemoteOrderKey();
    }
    if (amountChanged) {
      reviewChangedOrderAmount();
      return;
    }
    if (trialRequired) {
      if (recoveryOrderNo && paymentKey) clearOrderAction(submissionScope.accountKey, recoveryOrderNo, paymentKey, true);
      showTrialConversionRequired();
      return;
    }
    // An existing order stays unpaid after a definitive payment refusal.
    const walletShort = recoveryOrderNo && apiError.message === "ORDER_WALLET_INSUFFICIENT";
    if ((rejection && (canonicalOrderCommitted || !keepForReadback)) || walletShort) {
      if (recoveryOrderNo && paymentKey) clearOrderAction(submissionScope.accountKey, recoveryOrderNo, paymentKey, true);
      step.value = 'confirm';
      if (walletShort) await offerWalletTopup(quotedTotal, submissionScope);
      else paymentBlocked.value = rejection!;
      return;
    }
    if (recoveryOrderNo) {
      // A timeout is not a failed purchase. The canonical order page reads the
      // current status and the persisted original command before allowing another action.
      toast.warn(t.value.store.coRecoverOriginalOrder);
      step.value = "awaiting";
      if (!(await navigateOriginalCheckoutOrder(`/pages/store/order-detail?id=${encodeURIComponent(recoveryOrderNo)}`, submissionScope)) && scopeIsCurrent()) {
        step.value = "confirm";
        const original = readOrderAction(submissionScope.accountKey, recoveryOrderNo);
        if (original?.kind === 'pay' && original.paymentMethod === 'WALLET' && original.phase === 'pending') {
          checkoutPaymentCommandPending.value = { orderNo: original.orderNo, key: original.key };
        }
      }
      return;
    }
    if (remoteTradeinRecoveryRequired.value) remoteTradeinRecoveryError.value = true;
    if (!remoteTradeinRecoveryRequired.value && !canonicalOrderCommitted
        && (isApiRefusal(apiError, 409, 'PRODUCT_OUT_OF_STOCK') || checkoutQuoteBlock(apiError) === 'outOfStock')) {
      checkoutStockRefused.value = true;
    } else if (apiError.message === "ACCOUNT_COMMAND_STORAGE_UNAVAILABLE") {
      toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
    } else if (apiError.message === "ORDER_WALLET_INSUFFICIENT") {
      await offerWalletTopup(quotedTotal, submissionScope);
    } else if (["ORDER_MONTHLY_QUOTA_PAUSED", "ORDER_MONTHLY_QUOTA_EXHAUSTED"].includes(apiError.message)) {
      toast.warn(t.value.quota.stockUnavailable);
    } else if (!pendingCreateUnresolved.value && !tradeinInputChanged.value) {
      toast.warn(remoteTradeinRecoveryRequired.value ? purchaseRecoveryCopy(locale.code).paymentPending : t.value.tradein.errPurchaseFailed);
    }
    // No local order, balance debit, or voucher redemption mirror in remote mode.
    step.value = "confirm";
  } finally {
    confirming = false;
  }
}

// ── 抵扣上下文的页级镜像(审计 R5 P0)──
// tradein.appliedTradein 是全局单槽,而浮动条 / 绑卡返回会让两个结算页实例同时在栈上:上层实例的
// adoptSession / cleanup 会改写它。本页只在**可见**时把槽的变化收进自己的镜像(用户在本页做的选择),
// 重新可见时把镜像挂回去(P-044 页头同款「onShow 重设」),卸载时只清自己 owner 的那份(P-116 同款)。
const tradeinOwner = Symbol("checkout-tradein");
let pageVisible = true;
const checkoutPage = getCurrentInstance()?.proxy;
function isTopCheckoutPage(): boolean {
  const pages = getCurrentPages<{ $vm?: unknown }>();
  const top = pages[pages.length - 1];
  return !!checkoutPage && (top === checkoutPage || top?.$vm === checkoutPage);
}
const purchasePayment = usePurchasePayment();
let releaseTrialPresenter = () => {};
function ownsLegacyTrialResult(result: { claimNo: string; key?: string }) {
  const owner = legacyTrialResultOwner.value;
  return !!owner && result.claimNo === owner.claimNo && result.key === owner.key && isCurrentCheckoutRoute(owner.scope);
}
function registerCheckoutTrialPresenter() {
  releaseTrialPresenter();
  releaseTrialPresenter = trialResults.registerPresenter(result => pageVisible && pageAlive && isTopCheckoutPage()
    && (legacyTrialResultOwner.value ? ownsLegacyTrialResult(result)
      : trialRoute.value && (freeTrial.displayState?.claimNo ?? trialCheckout.authority?.claimNo) === result.claimNo));
}
registerCheckoutTrialPresenter();
onUnmounted(() => releaseTrialPresenter());
watch(() => freeTrial.confirmedLegacyConversion, result => {
  if (!result || !isTopCheckoutPage()) return;
  if (ownsLegacyTrialResult(result) || (!legacyTrialResultOwner.value && trialRoute.value && !confirming
      && freeTrial.displayState?.claimNo === result.claimNo)) void openTrialOrder(result.orderNo, captureCheckoutRoute());
});
watch(() => freeTrial.deniedLegacyConversion, result => {
  if (!result || !isTopCheckoutPage()) return;
  const owned = ownsLegacyTrialResult(result);
  if (!owned && (legacyTrialResultOwner.value || !trialRoute.value || freeTrial.displayState?.claimNo !== result.claimNo)) return;
  const key = trialRefusalResultKey(result.claimNo, result.key);
  const message = trialRefusalCopy(result.reason, locale.code);
  if (owned && isLegacyTrialEligibilityRefusal(result.reason))
    leaveTrialReview(message, key, { scope: captureCheckoutRoute(), claimNo: result.claimNo });
  else if (trialResults.consume(key, true)) toast.warn(message);
  if (owned) legacyTrialResultOwner.value = null;
});
watch(() => trialCheckout.outcome, state => {
  if (!multiTrialCheckout.value || !pageVisible || !pageAlive || !isTopCheckoutPage()) return;
  const scope = captureCheckoutRoute();
  if (hasRoutedTrialIdentity() && (state.status === "settled" || state.status === "refused"))
    void refreshMultiTrialReview(scope, true);
  else applyTrialCheckoutOutcome(scope);
  if (state.status === "processing" && foregroundReadAllowed()) void trialCheckout.readSubmission().catch(() => {});
}, { flush: "post" });
watch(() => trialCheckout.authority, state => {
  if (!activeCheckoutLoad && state && !state.originalPurchase && !trialsCanConvert(state.status) && multiTrialCheckout.value && isTopCheckoutPage())
    void refreshMultiTrialReview(captureCheckoutRoute(), true, true);
});
useAutoRecovery({
  failed: () => multiTrialCheckout.value && trialReviewStatus.value === "failed"
    && (!trialOriginalLocked.value || trialOriginal.value?.kind === "EXTERNAL"
      && (!originalTrialSnapshot.value || originalTrialPrincipal.value?.status === "last-confirmed"))
    && !trialSourceDenial.value && !paymentFlowBusy.value && isTopCheckoutPage(),
  retry: () => refreshMultiTrialReview(captureCheckoutRoute()),
  retryNotBefore: () => Math.max(freeTrial.stateRetryNotBefore(), trialOptions.retryNotBefore()),
  repeatMs: 30_000,
});
useAutoRecovery({
  failed: () => !!trialTopupId.value && !trialTopupWalletReady.value && !checkoutWalletRefreshing.value && isTopCheckoutPage(),
  retry: refreshCheckoutWallet,
  repeatMs: 30_000,
});
let foregroundTradeinSignature: string | null = null;
function resumeCheckoutAfterCapacity(target: string) {
  if (promotionRoute.value) {
    promotionCheckout.value?.resumeAfterCapacityRecovery(target);
    return;
  }
  if (keepCheckoutTarget.value !== target || !isCurrentCheckoutRoute(captureCheckoutRoute())) return;
  keepCheckoutRecovery.value = null;
  const sheet = tradein.state;
  if (sheet.kind === "keep-recovery" && sheet.targetKind === target) tradein.hide();
  refreshVisibleCheckout(false, "read-only");
}
const stopCheckoutCapacityRelease = onPurchaseRecordReleased((accountKey, commandKey) => {
  const original = originalTradein.value;
  if (original?.tradeinOriginal && original.commandKey === commandKey && app.accountKey === accountKey) {
    tradeinLayerDenial.value = null;
    remoteTradeinRecoveryRequired.value = remoteTradeinRecoveryError.value = false;
    clearRejectedTradeinSelection(original);
    return;
  }
  const recovery = keepCheckoutRecovery.value;
  if (recovery?.accountKey !== accountKey || recovery.commandKey !== commandKey) return;
  const scope = captureCheckoutRoute();
  // Some releases notify in the same turn as they remove the saved payment.
  void nextTick(() => {
    if (!pageAlive || app.accountKey !== accountKey || keepCheckoutRecovery.value !== recovery) return;
    if (isCurrentCheckoutRoute(scope) && scope.productNo === recovery.target) resumeCheckoutAfterCapacity(recovery.target);
  });
});
useAutoRecovery({
  active: () => !promotionRoute.value && isTopCheckoutPage(),
  failed: () => (voucherAuthorityRequired.value || !!pendingAutomaticVoucher.value) && !voucher.remoteDenial && voucher.remoteStatus === "error",
  retry: async () => {
    const attempted = await voucher.retryRemoteRead();
    if (attempted) finishAutomaticVoucherSelection();
    return attempted;
  },
  retryNotBefore: voucher.retryNotBefore,
  eventRead: true,
  repeatMs: 30_000,
});
// A skipped entry read stays idle, so neither error recovery nor a permission retry will start it.
watch([foregroundReadAllowed, voucherAuthorityRequired, () => app.accountBindingEpoch], ([allowed, required]) => {
  if (allowed && required && pageVisible && voucher.remoteStatus === "idle") void voucher.refreshRemote();
}, { flush: "post" });
let releaseVoucherPermissionPull = () => {};
async function recoverCheckoutVoucher() {
  if (!voucherAutomaticDenial.value || !isTopCheckoutPage()) return false;
  const recovered = await voucher.refreshRemote(true);
  if (recovered) finishAutomaticVoucherSelection();
  return recovered;
}
function registerCheckoutVoucherPermission() {
  releaseVoucherPermissionPull();
  releaseVoucherPermissionPull = registerPageRecovery({
    failed: () => !!voucherAutomaticDenial.value,
    pending: () => false, retry: recoverCheckoutVoucher, quiet: () => false,
  });
}
useAutoRecovery({
  failed: () => eligibilityCatalogUnconfirmed.value && !hasOriginalCheckout.value
    && !promotionRoute.value && !checkoutLeaving.value && isTopCheckoutPage(),
  retry: async () => { if (!activeCheckoutLoad) await initializeCheckout(beginCheckoutRoute(), "read-only"); },
  repeatMs: 30_000,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && pendingCreateUnresolved.value && !pendingCreateDenied.value
    && (!pendingCreatePointer.value || !orders.remoteListDenied && !orders.remoteListLoading)
    && !paymentFlowBusy.value && !checkoutLeaving.value && isTopCheckoutPage(),
  retry: () => readPendingCheckoutCreate(),
  retryNotBefore: createCommandRetryNotBefore,
  repeatMs: 30_000,
});
// The read-only quote recovery the page runs by itself (useAutoRecovery below, which also owns the pull); 重新加载 joins a read in flight.
let tradeinEligibilityRead: Promise<boolean> | null = null;
function reloadTradeinEligibility() {
  tradeinEligibilityRead ??= resumePendingRemoteTradein(captureCheckoutRoute(), { navigate: !verifiedCheckoutTradein.value, readOnly: true })
    .finally(() => { tradeinEligibilityRead = null; });
  return tradeinEligibilityRead;
}
let releaseCheckoutCommandPull = () => {};
function recoverCheckoutCommands() {
  if (promotionRoute.value || !isTopCheckoutPage()) return;
  if (pendingCreateDenied.value) void readPendingCheckoutCreate(true).catch(() => {});
  if (checkoutPaymentCommandDenial.value) void recoverCheckoutPaymentCommand(true).catch(() => {});
}
function registerCheckoutCommandPull() {
  releaseCheckoutCommandPull();
  releaseCheckoutCommandPull = registerPageRecovery({
    failed: () => !!(pendingCreateDenied.value || checkoutPaymentCommandDenial.value || verifiedCheckoutCapacity.value && orders.remoteListDenied
      || paidTradeinOrderReadDenied.value || cancelBlockedPaymentDenial.value
      || trialRoute.value && trialSourceDenial.value || tradeinReadDenial.value),
    pending: () => checkoutPaymentCommandReading.value,
    retry: async () => {
      if (pendingCreateDenied.value) await readPendingCheckoutCreate(true);
      if (checkoutPaymentCommandDenial.value) await recoverCheckoutPaymentCommand(true);
      if (orders.remoteListDenied) await verifiedCheckoutCapacity.value?.recoverDenied();
      if (paidTradeinOrderReadDenied.value) {
        checkoutPermissionPending = true;
        await recoverDeniedCheckoutOrder();
      }
      if (trialRoute.value && trialSourceDenial.value) await reloadTrialCheckout();
      if (tradeinReadDenial.value) await recoverDeniedTradein();
      if (cancelBlockedPaymentDenial.value) await recoverBlockedPayment();
      return !pendingCreateDenied.value && !checkoutPaymentCommandDenial.value && !(verifiedCheckoutCapacity.value && orders.remoteListDenied)
        && !paidTradeinOrderReadDenied.value && !cancelBlockedPaymentDenial.value && !(trialRoute.value && trialSourceDenial.value) && !tradeinReadDenial.value;
    },
    quiet: () => false,
  });
}
useAutoRecovery({
  failed: () => !!checkoutPaymentCommandPending.value && !checkoutPaymentCommandDenial.value
    && !orders.remoteListDenied && isTopCheckoutPage(),
  retry: () => recoverCheckoutPaymentCommand(),
  retryNotBefore: () => {
    const command = checkoutPaymentCommandPending.value;
    return command ? paymentCommandRetryNotBefore(apiClient, 'order-pay', command.key) : 0;
  },
  repeatMs: 15_000,
});
useAutoRecovery({
  failed: () => checkoutCapacityRequired.value && checkoutCapacityReadFailed.value && !app.deviceControlRestricted && !app.deviceControlPreflightDenied && !checkoutOutOfStock.value && !pendingCreateUnresolved.value
    && !createdCheckoutOrder.value && !promotionRoute.value && !activeSession.value && isTopCheckoutPage(),
  retry: retryCheckoutCapacity,
  repeatMs: 30_000,
});
watch(() => app.deviceControlRestricted || app.deviceControlPreflightDenied, (blocked) => {
  if (!blocked) return;
  quotedAssignableSlots.value = null;
  checkoutCapacityReadFailed.value = false;
  checkoutCapacityRefusal.value = null;
  checkoutCapacityTradeinRejection.value = undefined;
  tradeinAvailable.value = false;
  tradein.clearApplied(tradeinOwner);
  tradein.hide();
}, { flush: "sync" });
useAutoRecovery({
  failed: () => remoteApiEnabled && pageAlive && pageVisible && auth.isAuthenticated
    && !promotionRoute.value && remoteTradeinRecoveryError.value && !remoteTradeinRecoveryBusy.value && !tradeinReadDenial.value
    && !unpaidTradein.value && !tradeinReviewRefusal.value
    && !(verifiedCheckoutTradein.value && orders.remoteListDenied)
    && !serverOrderRecovery.value && !purchasePayment.state.open && !checkoutLeaving.value,
  retry: reloadTradeinEligibility,
  // Ordinarily a quiet repeat; when the page holds only 暂时无法验证购买资格, a pull that still fails says so once (03 §3.5.2).
  quiet: () => !tradeinEligibilityUnavailable.value,
  retryNotBefore: () => {
    const quote = tradeinQuoteAccess.value;
    const command = tradeinCommandAccess.value;
    return Math.max(purchaseEligibilityApi.readCooldownUntil(productId.value),
      quote?.retryAt ?? 0,
      command ? paymentCommandRetryNotBefore(apiClient, "trade-in", command.key) : 0,
      verifiedCheckoutTradein.value ? orders.lookupRetryNotBefore(verifiedCheckoutTradein.value.orderNo) : 0);
  },
  repeatMs: 15_000,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && !orders.remoteListDenied && failedKnownOrderNo.value !== null
    && createdCheckoutOrder.value?.orderNo === failedKnownOrderNo.value && isTopCheckoutPage()
    && !settledResultReplay.value && !paymentFlowBusy.value && !checkoutLeaving.value,
  retry: async () => {
    const orderNo = failedKnownOrderNo.value;
    if (orderNo) await refreshKnownCheckoutOrder(captureCheckoutRoute(), orderNo);
  },
  retryNotBefore: () => failedKnownOrderNo.value ? orders.lookupRetryNotBefore(failedKnownOrderNo.value) : 0,
  repeatMs: 30_000,
});
useAutoRecovery({
  // The recovery show hook runs before checkout sets pageVisible for this visit.
  // Saved external payments the user can go back to; the payment layer covers the tray while it is open.
  failed: () => remoteApiEnabled && pageAlive && auth.isAuthenticated
    && isTopCheckoutPage() && !purchasePayment.state.open
    && purchasePayment.unsettledCheckoutPayments(!remoteTradeinRecoveryRequired.value).length > 0,
  retry: () => {
    const scope = captureCheckoutRoute();
    // The same read the payment bar runs: expiry, review and delivery all apply, once for both.
    return refreshPendingPayments(scope.accountKey, () => isCurrentCheckoutRoute(scope) && isTopCheckoutPage() && foregroundReadAllowed(),
      row => !ownsCheckoutCapacityPayment(row));
  },
  repeatMs: 15_000,
});
useAutoRecovery({
  failed: () => remoteApiEnabled && settledResultReplay.value && !!orderId.value
    && !remoteTradeinRecoveryRequired.value && !verifiedCheckoutCapacity.value
    && !orders.remoteListDenied && !checkoutResultReading.value && !checkoutWalletRefreshing.value && !paymentFlowBusy.value && !checkoutLeaving.value && !confirming
    && (checkoutResultReadDenied.value || !completedOrder.value || ['paid', 'provisioning'].includes(completedOrder.value.status)),
  retry: () => refreshCheckoutResult(),
  retryNotBefore: () => orderId.value ? orders.lookupRetryNotBefore(orderId.value) : 0,
  repeatMs: 15_000,
});
let checkoutPermissionPending = false;
let checkoutPermissionReading = false;
async function recoverDeniedCheckoutOrder() {
  if (!checkoutPermissionPending || checkoutPermissionReading || !pageVisible || !pageAlive
    || !isTopCheckoutPage() || !foregroundReadAllowed()) return;
  const promotion = promotionCheckout.value;
  const scope = captureCheckoutRoute();
  const paidOrder = settledResultReplay.value ? orderId.value : null;
  const knownOrder = createdCheckoutOrder.value?.orderNo;
  if (promotionRoute.value && !promotion) return;
  checkoutPermissionPending = false;
  checkoutPermissionReading = true;
  try {
    const pointer = !promotionRoute.value && !paidOrder && !knownOrder
      ? pendingCreatePointer.value ?? readCheckoutOrderPointer(scope.accountKey, scope.productNo)
      : null;
    if (verifiedCheckoutCapacity.value) {
      await verifiedCheckoutCapacity.value.recoverDenied();
    } else if (promotionRoute.value) {
      await promotion?.reloadDeniedOrder();
    } else if (paidOrder && verifiedCheckoutTradein.value && remoteTradeinRecoveryRequired.value) {
      await resumePendingRemoteTradein(scope, { readOnly: true, recoverDenied: true });
    } else if (paidOrder) {
      await refreshCheckoutResult(orders.remoteListDenied);
    } else if (knownOrder) {
      await refreshKnownCheckoutOrder(scope, knownOrder, orders.remoteListDenied);
    } else if (pointer) {
      const first = await orders.refreshRemote({ recoverDenied: true });
      if (first?.isCurrent() && isCurrentCheckoutRoute(scope)
        && readCheckoutOrderPointer(scope.accountKey, scope.productNo)?.orderNo === pointer.orderNo) {
        pendingCreatePointer.value = pointer;
        await readPendingCheckoutCreate(true);
      }
    }
  } catch { /* The order remains unavailable until an allowed read succeeds. */ }
  finally { checkoutPermissionReading = false; }
}
watch(foregroundReadAllowed, allowed => {
  checkoutPermissionPending = allowed && isTopCheckoutPage() && (orders.remoteListDenied
    || checkoutResultReadDenied.value || promotionCheckout.value?.originalReadDenied === true);
  if (checkoutPermissionPending) void recoverDeniedCheckoutOrder();
  else if (allowed && pageVisible) recoverCheckoutCommands();
  if (allowed && pageVisible) void recoverCheckoutVoucher();
  if (allowed && pageVisible && cancelBlockedPaymentDenial.value) void recoverBlockedPayment();
  if (allowed && pageVisible && checkoutRouteInitialized && !promotionRoute.value && !checkoutBrowserReturning()) void freeTrial.refreshVisible();
}, { flush: "post" });
let tradeinMirror: NonNullable<typeof tradein.appliedTradein> | null = null;
watch(() => tradein.appliedTradein, (v) => {
  if (!pageVisible) return;
  tradeinMirror = v ? { ...v } : null;
  // 置换 sheet 写进来的是无主的:本页认领,别的实例的 owner 清法就动不了它。
  if (v && !tradein.appliedBy(tradeinOwner)) tradein.applyTradein(v.oldDeviceId, v.targetKind, v.canonicalQuote, tradeinOwner);
}, { immediate: true });
function reassertTradeinContext() {
  if (tradeinMirror) tradein.applyTradein(tradeinMirror.oldDeviceId, tradeinMirror.targetKind, tradeinMirror.canonicalQuote, tradeinOwner);
  else tradein.clearApplied(tradeinOwner);
}

async function resumeReadyCheckout(scope: CheckoutRouteScope, catalogRead: Promise<boolean>, mode: CheckoutLoadMode) {
  if (trialRoute.value && await refreshMultiTrialReview(scope, true)) {
    if (activeTrialOutcome.value?.status === "settled") applyTrialCheckoutOutcome(scope);
    if (isCurrentCheckoutRoute(scope)) await catalogRead;
    return;
  }
  if (mode === "entry" && await resumeServerOrder(scope)) return;
  if (await catalogRead && isCurrentCheckoutRoute(scope) && ordinaryCheckoutInitialized.value
    && !activeSession.value && checkoutCapacityRequired.value) {
    await fireTradeinIntercept();
  }
}

function refreshVisibleCheckout(retryCatalog = false, mode: CheckoutLoadMode = "entry") {
  const legacyResult = freeTrial.confirmedLegacyConversion;
  if (legacyResult && ownsLegacyTrialResult(legacyResult)) {
    void openTrialOrder(legacyResult.orderNo, captureCheckoutRoute());
    return;
  }
  if (activeCheckoutLoad) {
    // An explicit catalog retry may replace the read the initialization owns.
    if (retryCatalog) void refreshProductCatalog(true);
    return;
  }
  if (!checkoutRouteInitialized || createdCheckoutOrder.value || settledResultReplay.value) {
    void refreshProductCatalog(true);
    return;
  }
  // An original payment can finish before the ordinary checkout reaches eligibility.
  if (!quantityReady.value || (!ordinaryCheckoutInitialized.value && !activeSession.value)) {
    void initializeCheckout(beginCheckoutRoute(), mode);
  } else {
    const scope = captureCheckoutRoute();
    void resumeReadyCheckout(scope, settleCheckoutCatalogRefresh(scope, refreshProductCatalog(true)), mode);
  }
}

watch([confirmedOrdinaryProduct, trialRoute], ([ordinary, trial], [wasOrdinary, wasTrial]) => {
  if (!remoteApiEnabled || !pageVisible || !isTopCheckoutPage() || !checkoutRouteInitialized
      || promotionRoute.value || activeCheckoutLoad || hasOriginalCheckout.value || paymentFlowBusy.value) return;
  if ((!wasOrdinary && ordinary && !ordinaryCheckoutInitialized.value) || (!wasTrial && trial))
    refreshVisibleCheckout();
});

async function refreshKnownCheckoutOrder(scope: CheckoutRouteScope, orderNo: string, recoverDenied = false) {
  const current = () => isCurrentCheckoutRoute(scope) && createdCheckoutOrder.value?.orderNo === orderNo;
  let lookup;
  try {
    lookup = await orders.lookupRemoteOrder(orderNo, { recoverDenied });
  } catch (cause) {
    // A failed read leaves the last known order in effect.
    if (current()) failedKnownOrderNo.value = orders.remoteListDenied || isTransientReadFailure(cause) ? orderNo : null;
    return;
  }
  if (!current()) return;
  if (!lookup?.isCurrent()) {
    failedKnownOrderNo.value = orderNo;
    return;
  }
  const { order } = lookup;
  failedKnownOrderNo.value = null;
  originalCheckoutClosed.value = !order ? 'missing'
    : order.status === 'expired' || order.status === 'cancelled' ? order.status : null;
  if (order && ['paid', 'provisioning', 'activated', 'inventory', 'provisioning_failed'].includes(order.status)) {
    orderId.value = orderNo;
    presentSettledPurchase(false);
  }
}

const trialPermissionReading = ref(false);
let checkoutShown = false;
async function reloadTrialCheckout() {
  if (trialPermissionReading.value || trialReloadCooling.value || !pageVisible || !foregroundReadAllowed()) return false;
  const scope = captureCheckoutRoute();
  trialPermissionReading.value = true;
  try {
    const original = trialCommandReadDenial.value;
    if (original) {
      const current = () => isCurrentCheckoutRoute(scope) && foregroundReadAllowed()
        && freeTrial.authorityClaimNo === original.claimNo;
      if (!await recoverTrialPurchaseCommandRead(scope.accountKey, original.commandKey, original.claimNo, scope.productNo, current)) return false;
      if (checkoutTrialDenial.value?.commandKey === original.commandKey) checkoutTrialDenial.value = null;
    }
    const denial = checkoutTrialDenial.value;
    if (denial?.recoverQuote) {
      if (!await denial.recoverQuote() || !isCurrentCheckoutRoute(scope)) return false;
      checkoutTrialDenial.value = null;
    }
    if (trialRoute.value) await refreshMultiTrialReview(scope, true, false, undefined, true);
    else await freeTrial.refreshRemote(true, undefined, true);
    return isCurrentCheckoutRoute(scope) && !trialSourceDenial.value;
  } finally {
    trialPermissionReading.value = false;
  }
}
async function recoverDeniedTradein() {
  const scope = captureCheckoutRoute();
  if (remoteTradeinRecoveryRequired.value) {
    await resumePendingRemoteTradein(scope, { readOnly: true, recoverDenied: true });
    return;
  }
  if (remotePurchaseEligibilityAccess.value.status === "denied") await refreshPurchaseEligibility(scope, false, true);
  const quote = activeTradeinQuote.value;
  if (quote && isCurrentCheckoutRoute(scope)
      && readTradeinQuoteAccess(quote.sourceDeviceId, quote.targetProductNo).status === "denied")
    await refreshAppliedTradeinQuote(scope, quote, true).catch(() => null);
}
watch(foregroundReadAllowed, allowed => {
  if (!allowed || !isTopCheckoutPage()) return;
  if (trialSourceDenial.value) void reloadTrialCheckout();
  if (tradeinReadDenial.value) void recoverDeniedTradein();
});
function showCheckout() {
  pageVisible = true;
  const returning = checkoutShown;
  checkoutShown = true;
  if (returning && trialSourceDenial.value) void reloadTrialCheckout();
  if (returning && tradeinReadDenial.value) void recoverDeniedTradein();
  if (returning && cancelBlockedPaymentDenial.value) void recoverBlockedPayment();
  registerCheckoutVoucherPermission();
  registerCheckoutCommandPull();
  if (!checkoutPermissionPending) recoverCheckoutCommands();
  if (voucherAutomaticDenial.value) void recoverCheckoutVoucher();
  else if (voucherAuthorityRequired.value) void voucher.refreshRemote();
  if (checkoutPermissionPending || orders.remoteListDenied && verifiedCheckoutCapacity.value || returning && paidTradeinOrderReadDenied.value) {
    checkoutPermissionPending = true;
    void nextTick(recoverDeniedCheckoutOrder);
  }
  if(promotionRoute.value){promotionCheckout.value?.show();return;}
  if (!orders.remoteListDenied && !checkoutPermissionPending && !checkoutPermissionReading && createdCheckoutOrder.value && !settledResultReplay.value && !paymentFlowBusy.value && !checkoutLeaving.value) {
    void refreshKnownCheckoutOrder(captureCheckoutRoute(), createdCheckoutOrder.value.orderNo);
  }
  void freeTrial.refreshVisible();
  refreshVisibleCheckout();
  reassertTradeinContext();
  // 页面重新可见 → 先回灌磁盘:这张票若已在别处结算 / 取消,本页不能继续展示一张死票。
  if (activeSession.value) {
    pending.refreshFromDisk();
    if (!pending.get(activeSession.value.id) && pending.isLive(activeSession.value)) {
      toast.warn(t.value.store.pendingSettledElsewhere);
      dropActiveSession();
      if (step.value === "pay-instructions" || step.value === "awaiting") step.value = "confirm";
    } else {
      pending.setViewing(activeSession.value.id); // 它展示的那张发票不需要浮动条重复提醒
    }
  }
  void ensureServerProductPhase();
  void refreshCheckoutWallet();
  restoreReceiptRecovery();
}

function checkoutBrowserReturning(): boolean {
  // #ifdef H5
  return checkoutDocumentHidden;
  // #endif
  // #ifndef H5
  return false;
  // #endif
}

// #ifdef H5
let checkoutHistoryEntry: { href: string; position: number | undefined } | null = null;
let checkoutShownFromHistory = false;
const FOREGROUND_CHECKOUT_INTERVAL = 30_000;
let checkoutDocumentHidden = false;
let foregroundReadAt = -Infinity;
let foregroundReadTimer: ReturnType<typeof setTimeout> | undefined;
let foregroundReadInFlight = false;

function pauseForegroundCheckout() {
  clearTimeout(foregroundReadTimer);
  foregroundReadTimer = undefined;
}

function refreshForegroundCheckout() {
  if (!remoteApiEnabled || !pageVisible || !pageAlive || !foregroundReadAllowed()) return;
  const wait = FOREGROUND_CHECKOUT_INTERVAL - (Date.now() - foregroundReadAt);
  if (wait > 0) {
    foregroundReadTimer ??= setTimeout(() => {
      foregroundReadTimer = undefined;
      refreshForegroundCheckout();
    }, wait);
    return;
  }
  const promotion = promotionCheckout.value;
  if (promotionRoute.value) {
    if (promotion?.refreshForegroundReview()) foregroundReadAt = Date.now();
    return;
  }
  if (!checkoutRouteInitialized || activeCheckoutLoad || foregroundReadInFlight || paymentFlowBusy.value
      || checkoutLeaving.value || purchasePayment.state.open || settledResultReplay.value) return;
  foregroundReadAt = Date.now();
  foregroundReadInFlight = true;
  void refreshForegroundOrdinaryCheckout().catch(() => {
    // Existing command and page read recovery handle unavailable storage or authority.
  }).finally(() => { foregroundReadInFlight = false; });
}

async function refreshForegroundOrdinaryCheckout() {
  const scope = captureCheckoutRoute();
  if (trialRoute.value && await refreshMultiTrialReview(scope, true)) {
    if (activeTrialOutcome.value?.status === "settled") applyTrialCheckoutOutcome(scope);
    return;
  }
  const pendingCreate = readCheckoutCreate(scope.accountKey, scope.productNo);
  if (pendingCreate && pendingCheckoutCreate.value?.request.idempotencyKey !== pendingCreate.request.idempotencyKey) {
    pendingCheckoutCreate.value = pendingCreate;
    pendingCreatePointer.value = null;
  }
  if (!pendingCheckoutCreate.value && !createdCheckoutOrder.value) {
    const recent = readCheckoutOrderPointer(scope.accountKey, scope.productNo);
    if (pendingCreatePointer.value?.commandKey !== recent?.commandKey) pendingCreatePointer.value = recent;
  }
  // The existing B60 recovery owns the read, backoff and order navigation.
  if (pendingCreateUnresolved.value) return;

  const tradeinRecord = readCheckoutTradein(scope.accountKey, scope.productNo);
  if (tradeinRecord) {
    const signature = JSON.stringify([tradeinRecord, hasTradeinPurchaseIntent(scope.accountKey, tradeinRecord.commandKey.replace("h7-order:", "e3-tradein:"))]);
    if (signature !== foregroundTradeinSignature) {
      foregroundTradeinSignature = signature;
      await resumePendingRemoteTradein(scope, { readOnly: true });
    }
    return;
  }
  if (foregroundTradeinSignature) {
    foregroundTradeinSignature = null;
    unpaidTradein.value = null;
    remoteTradeinRecoveryRequired.value = false;
    remoteTradeinRecoveryError.value = false;
  }

  const knownOrder = createdCheckoutOrder.value?.orderNo;
  if (knownOrder) {
    if (orders.remoteListDenied || checkoutPermissionPending || checkoutPermissionReading || failedKnownOrderNo.value) return;
    return refreshKnownCheckoutOrder(scope, knownOrder);
  }
  // Register the original with the checkout host; only its recovery reads the intent.
  if (recoverCapacityBeforePurchase([scope.productNo])) return;
  if (!ordinaryCheckoutInitialized.value || !product.value || activeSession.value) return;
  const eligibility = await refreshPurchaseEligibility(scope, false);
  if (!isCurrentCheckoutRoute(scope) || eligibility === "stale") return;
  foregroundEligibilityBlocked.value = eligibility !== "eligible" && eligibility !== "outOfStock";
  if (checkoutCapacityRequired.value && eligibility === "eligible") {
    interceptFired = false;
    await fireTradeinIntercept("foreground");
  }
}

function restoreCheckoutFromHistory() {
  if (!pageAlive || pageVisible || !checkoutHistoryEntry
      || window.location.href !== checkoutHistoryEntry.href
      || window.history.state?.position !== checkoutHistoryEntry.position
      || !isTopCheckoutPage()) return;
  checkoutShownFromHistory = true;
  showCheckout();
}
watch([documentReadVisible, foregroundReadAllowed], ([visible, allowed]) => {
  if (!remoteApiEnabled || !pageVisible || !pageAlive) return;
  if (!visible) {
    checkoutDocumentHidden = true;
    pauseForegroundCheckout();
    promotionCheckout.value?.pauseBrowserTab();
  } else if (allowed && checkoutDocumentHidden) {
    checkoutDocumentHidden = false;
    promotionCheckout.value?.resumeBrowserTab();
    refreshForegroundCheckout();
  }
}, { flush: "post" });
let unregisterBrowserBack: (() => void) | undefined;
function checkoutHandlesBack(): boolean {
  return !checkoutBackApproved && pageAlive && pageVisible && isTopCheckoutPage();
}
function checkoutEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || hasOpenDialog()
      || !checkoutHandlesBack()) return;
  event.preventDefault();
  requestCheckoutBack();
}
onMounted(() => {
  window.addEventListener("popstate", restoreCheckoutFromHistory);
  window.addEventListener("keydown", checkoutEscape);
  unregisterBrowserBack = registerBrowserPageBack(() => {
    if (!checkoutHandlesBack()) return;
    if (originalOrderReadDenied.value || promotionCheckout.value?.originalReadDenied) return;
    if (canConfirmCheckoutLeave()) return () => { leaveKeepOpen.value = true; };
    const busy = promotionRoute.value ? promotionCheckout.value?.backDisabled : confirming || paymentFlowBusy.value || checkoutLeaving.value;
    if (busy) return () => {}; // The write still owns this back press.
  });
});
// #endif

onShow(() => {
  releaseCheckoutPushGuard?.();
  releaseCheckoutPushGuard = registerCheckoutPushGuard(allowReminderNavigation);
  registerCheckoutTrialPresenter();
  checkoutBackApproved = false;
  // #ifdef H5
  // uni-app also calls page onShow when the browser tab becomes visible.
  if (remoteApiEnabled && pageVisible && checkoutHistoryEntry) return;
  checkoutHistoryEntry = { href: window.location.href, position: window.history.state?.position };
  if (checkoutShownFromHistory) return;
  // #endif
  showCheckout();
});

onHide(() => {
  releaseCheckoutPushGuard?.();
  releaseCheckoutPushGuard = undefined;
  // #ifdef H5
  checkoutShownFromHistory = false;
  // #endif
  closePaymentSheet();
  purchasePolicyOpen.value = false;
  tradein.hide();
  // #ifdef H5
  // A hidden document pauses background reads through foregroundReadAllowed.
  // Keep the checkout route and its confirmed quote for the same page.
  pauseForegroundCheckout();
  if (remoteApiEnabled && document.hidden) return;
  checkoutDocumentHidden = false;
  // #endif
  releaseTrialPresenter();
  releaseVoucherPermissionPull();
  releaseCheckoutCommandPull();
  pageVisible = false;
  if(promotionRoute.value){promotionCheckout.value?.hide();return;}
  invalidateCheckoutRoute(true);
  interceptFired = false;
  checkoutCapacityReadFailed.value = false;
  remoteCapacityGate.reset();
  quotedAssignableSlots.value = null;
  checkoutCapacityRefusal.value = null;
  checkoutCapacityTradeinRejection.value = undefined;
  checkoutCapacityRead = null;
  if (dialogsOpen > 0) useUI().clearConfirmsBy(dialogOwner);
  // 页面被别的页压住(前向导航)时,让浮动条在上面那页露出这张发票;回来 onShow 再收起。
  if (activeSession.value && pending.viewingId === activeSession.value.id) pending.setViewing(null);
});

// ── state-machine timers (mirror source useEffect auto-advance chain) ──
let advanceTimer: ReturnType<typeof setTimeout> | undefined;
function clearAdvance() {
  if (advanceTimer) { clearTimeout(advanceTimer); advanceTimer = undefined; }
}

watch(step, async (s) => {
  clearAdvance();
  // 🔴 回到报价前的步骤 = 这张发票作废(支付时刻任一守卫回弹 / 换支付方式 / 撞单放弃):
  // 发票绑的是那份报价,报价既然要重来,票就不能活着 —— 否则下一次 Pay now 会再开一张,
  // 两个地址同时催付、落单后旧票成孤儿继续拉人二次付款(独立审计 P0 族)。单一咽喉,
  // 不在十来处回弹点各写一遍。
  if (s === "select-payment" || s === "confirm") {
    if (activeSession.value) dropActiveSession();
    if (!canSelectNewUsdtNetwork(payment.value)) payment.value = PAYMENT_METHODS.value[0].id;
  }
  if (settledResultReplay.value && (s === "confirmed" || s === "activating")) {
    // CheckoutResult advances its rendered phases on animationend.
    return;
  }
  if (s === "live" && settledResultReplay.value) {
    settledResultReplay.value = false;
    forgetSettledOrder?.();
    forgetSettledOrder = null;
  }
  // Remote wallet payment is completed synchronously by the Java transaction;
  // only the local mock keeps the guided timer demonstration below.
  if (remoteApiEnabled && (s === "awaiting" || s === "confirmed" || s === "activating")) return;
  if (s === "awaiting") {
    advanceTimer = setTimeout(() => { step.value = "confirmed"; }, 2400);
    return;
  }
  if (s === "confirmed") {
    const p = product.value;
    if (!p) return;
    // Persist order + spend bill — only ONCE per checkout (orderId guard).
    if (!orderId.value) {
      // 到点即死的发票在真正花钱的这一刻也要有判据(扫码页的守卫与这里隔着 2.4s)。
      if (activeSession.value && !pending.isLive(activeSession.value)) {
        toast.warn(t.value.store.pendingExpiredTitle);
        step.value = "select-payment";
        return;
      }
      // 上一次结算里券放回失败(storage 抖动)→ 这次先把它放回,否则下面的券一致性闸会把这一单拒回报价步、
      // 顺手销掉那张用户可能已转账的发票(审计 R10 P1:「请重试」的重试反而销票)。
      if (pendingVoucherRelease && voucher.release(pendingVoucherRelease)) pendingVoucherRelease = null;
      // ── Voucher pay-time revalidation(与 trade-in/trial 失效守卫同构)──
      // 快照里带券时,券可能在结算途中失效/被核销:live match 与确认页快照(voucherQuote)
      // 不一致 → 拒单回报价步,绝不按确认页没展示过的净额静默扣款;相等才用冻结值继续。
      // 快照里**没有券**(确认页 / 发票按全价报,或恢复发票时对账清空)→ 这一单不依赖任何券:窗内新到
      // 的券不参与、也不该把单拒掉 —— 实扣仍是用户看到的那个数(审计 R5 P1:此前 null ≠ 新券 id 就拒单,
      // 一张合法发票因为用户去领了张券而永久付不掉、还被销票)。
      if (voucherQuote.id !== null && (voucherMatch.value?.def.id ?? null) !== voucherQuote.id) {
        toast.warn(t.value.voucher.quoteChanged);
        step.value = "select-payment";
        return;
      }
      const discount = voucherQuote.discount;
      const usedVoucherId = voucherQuote.id;
      // FEAT-DEV02:先快照抵扣上下文(clearApplied 会把 computed 归零),再走
      // 扣款→下架的同步原子块。抵扣只减应付;新机由订单履约管线 addDevice
      // 未激活入库,本块不生成设备。
      // 只承认确认页(或发票)当时就有的那台抵扣设备:报价后才变得可抵扣的设备不参与,否则会按
      // 用户没见过的净额少扣、并静默下架一台确认页从未提及的设备。
      // 由本页快照解析,不读全局槽:兄弟结算页实例改了槽、或本实例在隐藏态被定时器推进,都不影响这一单
      // (审计 R6 P1:此前用槽的 targetKind 当前件,全价单被误拒并销票,还顺手清掉兄弟实例的抵扣)。
      const ti = resolveQuotedTradeIn();
      // 抵扣在支付瞬间失效(设备消失/任务开始/开关关闭)→ 拒单重报价,
      // 绝不按确认页没展示过的全价静默扣款。
      if (quotedTradeIn && !ti) {
        tradein.clearApplied(tradeinOwner);
        toast.warn(t.value.tradein.errPleaseRetry);
        step.value = "select-payment";
        return;
      }
      // 上架节奏门支付时复验(与 onLoad 同谓词):未正式上架 SKU 必须在支付
      // 瞬间仍「携有效抵扣上下文 ∧ 抢先购窗口」——堵住「过门后移除抵扣 →
      // 全价买未上架机」的旁路(对抗审查 F1)。
      if (!isProductAvailable(p, phase.value)) {
        const mockEarlyWindow = p.available === undefined && p.unlocksAtPhase
          && ti && tradeInEarlyWindowOk(p.unlocksAtPhase, getMonthsSince(app.user.joinedAt));
        if (!mockEarlyWindow) {
          toast.warn(t.value.store.releaseComingToast);
          step.value = "select-payment";
          return;
        }
      }
      // 购买门支付时复验(同构纵深):onLoad 拦截后若经返回键回到留栈实例,
      // 支付时刻仍按门拒单(对抗审查 F4b)。
      // Remote mode already refreshed the server decision at the start of this
      // submit. Do not let a stale client rank/team snapshot overrule that
      // authority; the order endpoint performs the final transactional check.
      const purchaseBlockedNow = remoteApiEnabled
        ? remotePurchaseEligibility.value?.eligible !== true
        : purchaseGate.value.blocked;
      if (!trialQuote.applied && purchaseBlockedNow) {
        toast.warn(purchaseEligibilityFailureCopy());
        step.value = "select-payment";
        return;
      }
      // ── FEAT-TRIAL02 支付时刻单一解析(R2 P0 根治)──
      // 一个时间戳、一次 resolveTrialAt:`applyTrial` 与全部试用金额都出自这条
      // 链,不再「模式读原始 ref、影子读解析器」拼出一个没人展示过的净额。解析
      // 说已不可转化 → 拒单回报价步重新确认(与 voucher / trade-in 守卫同构),
      // 绝不静默扣款。整段同步执行,poll 无法在守卫与 convert 之间插入。
      const payNow = mockServerNow();
      const payQuote = trialQuoteAt(payNow);
      if (trialQuote.applied && !payQuote.applied) {
        toast.warn(t.value.store.coTrialQuoteChanged);
        step.value = "select-payment";
        return;
      }
      const applyTrial = trialQuote.applied;
      // 金额一律取确认页那份报价快照(展示与扣款同源);支付时刻的解析只做闸不
      // 改数字 —— 期间多累计的影子收益按「所见即所付」让渡,绝不反向多扣。
      const promo = applyTrial ? trialQuote.promo : 0;
      const trialOffsetUSD = applyTrial ? trialQuote.offsetUSD : 0;
      const trialRemainderUSD = applyTrial ? trialQuote.remainderUSD : 0;
      const shadowNEXNow = applyTrial ? trialQuote.shadowNEX : 0;
      const tradeInCredit = ti?.credit ?? 0;
      const net = Math.max(0, +(p.price - discount - tradeInCredit - promo - trialOffsetUSD).toFixed(2));
      // Card payment charges the displayed total INCLUDING the card fee
      // (chain payments have no fee). Mock approximation of server-side PSP
      // debit — production: POST /api/orders does authorize+capture atomically.
      const fee = isCard.value ? cardFeeUsd(net) : 0;
      const chargeTotal = +(net + fee).toFixed(2);
      // 族级兜底闸:任何一项在确认页之后变差(如旧机抵扣随累计收益跌档),差额
      // 都不许静默扣到用户头上 —— 超过展示过的总额一律拒单重报价。反向(变便宜)
      // 放行:少收不伤用户,拒单反而白丢一单。
      if (chargeTotal > quotedTotal) {
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
      // 链上发票按票面成交:二维码让用户转 X,本地只承认恰好 X 的结算 —— 差一分都拒单重报价
      // (审计 R4 P1:恢复发票后现算值与票面分家,QR 说 649 却按 600 入账,差额无账目落点)。
      // adoptSession 的逐项 min 规则保证正常恢复时二者恰好相等;不等 = 报价环境真变了。
      if (activeSession.value && Math.abs(chargeTotal - activeSession.value.amountUsdt) > 0.000001) {
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
      // 🔴 非数值金额必须在**任何终态副作用之前**拦掉(R3 P1)。NaN 参与比较恒为假 ——
      // 上面的族级兜底闸(`chargeTotal > quotedTotal`)与下面的余额预检(`余额 < chargeTotal`)
      // **两道都会静默放行**,于是 convert() 把试用打成 converted(不可逆终态),而随后的
      // debitBalance(NaN) 被 store 侧的 Number.isFinite 守卫拒掉 —— 净结果是「单没下、钱没扣、
      // 试用永久没了」。app.ts 的余额三函数早已为同一类污染加了守卫,这里是对称的调用侧缺口。
      // 一条闸收全族:入账两项(试用剩余 / NEX)虽有 `> 0` 挡着不会污染余额,但 NaN 会让它们
      // **静默漏发**给用户 —— 同一处判掉,不留「一个金额一道守卫」的散点。
      if (![chargeTotal, net, fee, trialRemainderUSD, shadowNEXNow].every((v) => Number.isFinite(v) && v >= 0)) {
        toast.warn(t.value.store.coTotalQuoteChanged);
        step.value = "select-payment";
        return;
      }
      // Production conversion is one server transaction: the server locks the
      // trial and catalogue row, creates the order, and closes the trial. Do
      // not debit local mock money or mint a second local order in this branch.
      if (applyTrial && remoteApiEnabled) {
        const conversion = await freeTrial.convert(p.id, chargeTotal);
        if (!conversion.ok) {
          toast.warn(t.value.store.coTrialQuoteChanged);
          step.value = "select-payment";
          return;
        }
        orderId.value = conversion.orderNo ?? null;
        step.value = "awaiting";
        return;
      }
      // 🔴 扣款排在 convert() **之前**(2026-08-04 R5 改序)。原顺序是「只读预检 → convert
      // → 扣款」,理由是"预检使 convert 成功后扣款必成功" —— 但预检堵不住 debitBalance 的
      // 另一条失败路径:**落盘失败**。那时试用已被打成 converted(不可逆终态且已持久化)、
      // 余额被回滚、用户只看到「余额不足」,充值重试才发现试用永久没了 —— 不可恢复。
      // 反过来排之后:扣款失败 → 试用一根汗毛没动(余额不足与落盘失败共用同一条退出);
      // convert() 仍是状态机的最终裁决(自取 server now 再解析一次),只是挪到钱确实扣住
      // 之后再问。PRODUCTION:两步本就是 POST /api/orders 的同一个事务,不存在先后。
      // 🔴 先原子消费发票再花钱:CAS 在磁盘最新行上要求这张票仍在册且在窗内,删成功才算本实例抢到
      // 结算权。别的页面实例 / 标签页已结算或取消了它 → false → 拒单回报价步。花钱动作只许排在它之后
      // (审计 R2 P0 族:此前只验「过期」不验「还在不在」,同一张票被两处各结算一次、取消后仍能扣)。
      // 余额预检排在消费发票之前:钱不够就别先把付款指令销掉(consume 不可逆)。
      if (app.user.usdtBalance < chargeTotal) {
        toast.warn(fmt(t.value.errors.insufficientBalanceMsg, { amt: formatAmount(chargeTotal) }));
        step.value = "select-payment";
        return;
      }
      // 🔴 单次券与发票同款「先占后花」:核销走 CAS(磁盘最新账本要求「已领且未用」),抢不到 = 别的标签页 /
      // 页面实例已经用掉这张券 → 拒单重报价。排在一切不可逆动作之前;之后任何失败面都把券放回(releaseVoucher)。
      // (审计 R5 P0:此前核销排在建单之后且返回 void,两处各结算一次同一张券,后到者的 CAS 失败被吞,双花不留痕。)
      const voucherClaimed = discount > 0 && !!usedVoucherId && voucher.markUsed(usedVoucherId);
      if (discount > 0 && usedVoucherId && !voucherClaimed) {
        toast.warn(t.value.voucher.quoteChanged);
        step.value = "select-payment";
        return;
      }
      /** 券放回:true = 已放回或本就没占;false = 放不回(storage 又坏了)→ 调用方按响亮终态处理。 */
      const releaseVoucher = (): boolean => (voucherClaimed && usedVoucherId ? voucher.release(usedVoucherId) : true);
      const invoice = activeSession.value;
      if (invoice) {
        const taken = pending.consume(invoice.id);
        if (taken !== "consumed") {
          if (!releaseVoucher()) {
            reportStuckFunds(app.captureMoney(), invoice.id, "voucher");
            if (usedVoucherId) pendingVoucherRelease = usedVoucherId; // 下一次结算尝试先补放回
          }
          if (taken === "failed") {
            // storage 故障:票还活着、地址还在,用户可能已转账 —— 留在扫码步,让他重试,别谎称「已在别处结算」。
            toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
            step.value = "pay-instructions";
            return;
          }
          toast.warn(t.value.store.pendingSettledElsewhere);
          activeSession.value = null;
          step.value = "select-payment";
          return;
        }
        activeSession.value = null; // 票已消费;下面任何失败都回报价步重开新票,不再回到它
      }
      const beforePay = app.captureMoney();
      const ok = app.debitBalance(chargeTotal);
      if (!ok) {
        // 余额预检已经在上面过了、金额也过了数值闸,这里 false 只剩一种可能:落盘失败(store 已把内存拨回,
        // 余额没动)。那是系统故障,不许说成「余额不足」把用户支去充值(审计 R8 P1)。
        if (!releaseVoucher()) reportStuckFunds(beforePay, "", "voucher");
        toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
        step.value = "select-payment";
        return;
      }
      if (applyTrial && !(await freeTrial.convert(p.id)).ok) {
        // 扣款与 convert 之间跨过宽限终点的极窄窗口:把刚扣的钱按增量精确退回
        // (含 withdrawableUsdt);退不回去 = 钱真扣着,走响亮终态(交易号 + 待对账队列),
        // 绝不再弹一句"报价已变"了事。
        const voucherBack = releaseVoucher();
        const moneyBack = app.restoreMoney(beforePay);
        // 钱没退回永远是第一优先级(券的文案宣称「余额没有变化」,钱真扣着时不许说这句)。
        if (moneyBack && voucherBack) toast.warn(t.value.store.coTrialQuoteChanged);
        else reportStuckFunds(beforePay, "", moneyBack ? "voucher" : "funds");
        step.value = "select-payment";
        return;
      }
      // 扣款成功后同步移除旧机(下架),再清抵扣上下文——全程同步无 await,
      // 不存在半执行窗口;失败路径(上面 return)未动任何状态。
      let retiredByMe = false;
      if (ti) {
        // 只在设备此刻仍在册时下架(store 内断言 + 落盘):别的结算实例已经拿它抵扣过 → "absent" → 这一单不许
        // 再吃一次抵扣(审计 R9 P0:页面直写 filter 对不在册设备是 no-op,同一台旧机两处各抵扣一次)。
        const retired = app.retireDevice(ti.device.id);
        retiredByMe = retired === "retired";
        if (retired !== "retired") {
          // "absent":抵扣的前提不成立(设备已被别处消费);"unpersisted":下架没落盘(内存已拨回,设备仍在)。
          // 两种都不能按抵扣价成交:钱按快照精确冲正;冲不回去 = 响亮终态。
          tradein.clearApplied(tradeinOwner);
          const voucherBack = releaseVoucher();
          const moneyBack = app.restoreMoney(beforePay);
          if (moneyBack && voucherBack && !applyTrial) toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
          else reportStuckFunds(beforePay, applyTrial ? p.id : "", !moneyBack ? "funds" : !voucherBack ? "voucher" : "trial");
          step.value = "select-payment";
          return;
        }
        tradein.clearApplied(tradeinOwner);
      }
      const ord = orders.createOrder({
        productId: p.id as Order["productId"],
        productName: p.name,
        unitPrice: p.price,
        paymentMethod: payment.value,
        discount,
        ...(ti && { tradeInCredit, tradeInDeviceId: ti.device.id }),
        ...(applyTrial && { promoDiscountUSD: promo, trialOffsetUSD }),
      });
      if (!ord) {
        // 单子没落盘(store 已把内存那条撤掉):把上面已做掉的两件事按原路退回 —— 旧机重新上架、
        // 资金精确冲正;任一退不回去 = 响亮终态(交易号 + 待对账),绝不静默让「钱扣了 / 设备没了 /
        // 单子查无」并存(审计 R4 P1)。试用 convert 已落终态,与上面 convert 之后各失败面同一残余。
        // 三件都做(不短路):设备回架(只还**本实例**下架的那台 —— 别处合法抵扣掉的不许被本实例复活)、资金冲正、券放回;
        // 任一没成 → 响亮终态。试用已被 convert 打成终态(不可逆)→ 单独一档告知 + 登记,不许说「没有产生任何记录」。
        const deviceBack = !retiredByMe || app.restoreDevice(ti!.device);
        const moneyBack = app.restoreMoney(beforePay);
        const voucherBack = releaseVoucher();
        if (deviceBack && moneyBack && voucherBack && !applyTrial) toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
        // 优先级 钱 > 设备 > 券 > 试用;设备卡住时 ref 带上设备 id,对账端才知道该还哪一台。
        else if (!moneyBack) reportStuckFunds(beforePay, "", "funds");
        else if (!deviceBack) reportStuckFunds(beforePay, ti ? ti.device.id : "", "device");
        else if (!voucherBack) reportStuckFunds(beforePay, "", "voucher");
        else reportStuckFunds(beforePay, p.id, "trial");
        step.value = "select-payment";
        return;
      }
      orderId.value = ord.id;
      // 链上腿的票已在扣款前被 consume(见上);卡 / $0 直付腿从不碰票 —— 这一单成交 = 该商品的购买意图已兑现,
      // 同账号仍在窗内的那张链上旧票一并作废,否则浮动条继续催第二笔(审计 R8 P0)。
      // persist-verdict-ok: 作废不掉 = 票留在磁盘,浮动条继续露出;用户回去看到的是可取消的旧票,不会二次扣款(consume 仍要 CAS)
      pending.settleProduct(p.id);
      // ── FEAT-TRIAL02 conversion side effects(订单落盘同笔,同步块内)──
      // convert() 已在扣款前裁决并落 converted(见上);这里只做返还入账。设备由
      // 既有订单履约管线生成(tickOrders → advanceOrder → addDevice,吃 order.total
      // 作置换基数),这里绝不直插。金额全部来自确认页那份报价快照。
      if (applyTrial) {
        const convRef = `${ord.id}-TRIAL`;
        // 🔴 入账 ⊗ 收据走同一个收口点(2026-08-04 R4)。原实现是「creditBalance / creditNex →
        // 裸 bills.add」,收据写失败时返回 null 没人接:钱加了、账单没有,而下面的 toast 还
        // 照旧宣布「你到手了 $X」。收口后收据落不了盘 = 入账原样退回、这一项不进 toast。
        // silentFailure:通用文案「余额没有变化,也没有产生任何记录,请重试」在这条路径上是假的(订单 / 扣款 / 转化都已记,
        // 且这一单不可能再跑一次);返还没到账 = 平台欠用户的钱,登记待对账 + 交易号(审计 R10 P1)。
        const usdtCredited =
          trialRemainderUSD > 0 &&
          postMoneyBill({
            type: "bonus",
            symbol: "USDT",
            amount: trialRemainderUSD,
            status: "posted",
            memo: fmt(t.value.store.coBillTrialRemainderMemo, { name: p.name }),
            ref: `${convRef}-EARN-USDT`,
          }, { silentFailure: true }) === "ok";
        const nexCredited =
          shadowNEXNow > 0 &&
          postMoneyBill({
            type: "bonus",
            symbol: "UVT",
            amount: shadowNEXNow,
            status: "posted",
            memo: fmt(t.value.store.coBillTrialNexMemo, { name: p.name }),
            ref: `${convRef}-EARN-NEX`,
          }, { silentFailure: true }) === "ok";
        if ((trialRemainderUSD > 0 && !usdtCredited) || (shadowNEXNow > 0 && !nexCredited)) {
          reportStuckFunds(app.captureMoney(), convRef, "payout");
        }
        // 只报**真的到账**的那几项 —— 报了没到账的钱等于二次欺骗。
        const earnParts: string[] = [];
        if (usdtCredited) earnParts.push(fmt(t.value.store.coTrialEarnUsdtPart, { amount: formatAmount(trialRemainderUSD) }));
        if (nexCredited) earnParts.push(fmt(t.value.store.coTrialEarnNexPart, { n: formatAmount(shadowNEXNow) }));
        if (earnParts.length) toast.success(fmt(t.value.store.coTrialEarnToast, { parts: earnParts.join(" · ") }));
      }
      // 券已在扣款前核销(先占后花,见上);到这里订单已落盘,核销就是终态。
      // 账单 memo 走 i18n(用户账单页直接渲染,禁硬编码英文)。
      const memoParts: string[] = [];
      if (discount > 0) memoParts.push(fmt(t.value.store.coBillVoucherPart, { amount: formatAmount(discount) }));
      // 设备名经 device-copy 解析(存档只认 kind,显示随语言切换);试用促销/抵扣两行为 FEAT-TRIAL02 转化单分项。
      if (ti) memoParts.push(fmt(t.value.store.coBillTradeinPart, { name: deviceName(t.value, ti.device), amount: tradeInCredit }));
      if (promo > 0) memoParts.push(fmt(t.value.store.coBillTrialDiscountPart, { amount: promo.toFixed(2) }));
      if (applyTrial && trialOffsetUSD > 0) memoParts.push(fmt(t.value.store.coBillTrialOffsetPart, { amount: trialOffsetUSD.toFixed(2) }));
      if (fee > 0) memoParts.push(fmt(t.value.store.coBillCardFeePart, { amount: fee, rate: cardFeeRateLabel() }));
      // 🔴 主账单走 postReceiptOnly 而不是 postMoneyBill(2026-08-04 R4)。这一笔的扣款发生在
      // 上面(必须先扣款才建单),中间夹着 createOrder + 旧机下架 + voucher 核销 —— 全都没有
      // undo。收据写失败时回滚资金 = 只还钱、还不回已经进入履约管线的设备,等于白送一台;
      // 所以这里的既定处置是**让用户明确看见收据没记上**(与提现页同口径),而不是像原来那样
      // 丢弃 bills.add 的返回值、静默吞掉。
      const receiptDraft: ReceiptDraft = {
        type: "purchase",
        symbol: "USDT",
        amount: -chargeTotal,
        status: "posted",
        memo: memoParts.length
          ? fmt(t.value.store.coBillMemoWithParts, { name: p.name, parts: memoParts.join(" · ") })
          : fmt(t.value.store.coBillMemoBase, { name: p.name }),
        ref: ord.id,
      };
      if (!postReceiptOnly(receiptDraft)) {
        persistReceiptRecovery({
          accountKey: orders.currentAccountKey(),
          draft: receiptDraft,
          orderId: ord.id,
          productId: p.id, // 读侧按商品作用域过滤(restoreReceiptRecovery);不写 = 那道过滤永远放行
        });
        return;
      }
      if (wasEmptyBefore.value) firstOrderCelebrating.value = true;
    }
    // Timer lives OUTSIDE the !orderId guard, else the re-render from setting
    // orderId clears it and confirmed → activating never fires.
    advanceTimer = setTimeout(() => { step.value = "activating"; }, 1500);
    return;
  }
  if (s === "activating") {
    advanceTimer = setTimeout(() => { step.value = "live"; }, 3000);
    return;
  }
  if (s === "live" && product.value && orderId.value) {
    toast.success(t.value.store.coOrderPlaced, orderPlacedBody.value);
  }
});

function goStore() {
  navTo("/store");
}
function goTrack() {
  const url = orderId.value
    ? `/pages/store/order-detail?id=${orderId.value}`
    : "/pages/store/orders";
  navTo(url);
}

// 离开结算页即放弃未使用的抵扣上下文(内存态,无半执行风险)。
// 只跑一次:onUnload 与晚一拍的 onUnmounted 都挂着它,第二次已经在别的页面实例 onShow 之后 —— 那时再清
// 任何全局层都是在动别人的东西。
function cleanup() {
  if (!pageAlive) return;
  releaseCheckoutPushGuard?.();
  releaseCheckoutPushGuard = undefined;
  // #ifdef H5
  window.removeEventListener("popstate", restoreCheckoutFromHistory);
  window.removeEventListener("keydown", checkoutEscape);
  unregisterBrowserBack?.();
  pauseForegroundCheckout();
  // #endif
  stopCheckoutCapacityRelease();
  releaseVoucherPermissionPull();
  releaseCheckoutCommandPull();
  closePaymentSheet();
  clearAdvance();
  pageVisible = false;
  invalidateCheckoutRoute();
  tradein.clearApplied(tradeinOwner); // 只清本页 owner 的那份;在世实例的上下文不动
  // 本页拉起的置换 / 槽位 sheet 是 chassis 级全局层,不随页面卸载自动收 —— 不收会跟到落地页,
  // 整屏 backdrop 把浮动条与页面一起挡死(T3 黑盒 P1-2)。
  tradein.hide();
  if (trialTicker) { clearInterval(trialTicker); trialTicker = undefined; }
  releaseSessionOnLeave();
  pageAlive = false;
  // 本页开着的确认框(撞单 / 取消支付)随页面一起收掉 —— 确认框是全局层,不收会跟着用户去下一页,
  // 而它的按钮回调指向的是一个已卸载的页面(实测:弹框全站阻断 + 「继续那一笔」点了没反应)。
  // 只收本页 owner 的,别人排队中的框不动。
  if (dialogsOpen > 0) useUI().clearConfirmsBy(dialogOwner);
}
onUnload(() => {
  cleanup();
});
onUnmounted(() => cleanup());

// ─── styles ───
function stepFillStyle(i: number): CSSProperties {
  const w = i < stepDisplay.value ? "100%" : i === stepDisplay.value ? "100%" : "0%";
  return { width: w, background: "linear-gradient(90deg, var(--v5-brand-deep), var(--ui-lime-soft))", boxShadow: i <= stepDisplay.value ? "0 0 10px var(--v5-brand-border)" : "none", transition: "width 0.5s" };
}
const primaryBtnStyle: CSSProperties = {
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-brand)",
  color: "var(--v5-on-brand)",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-button)",
  fontWeight: 600,
};
const confirmCtaStyle: CSSProperties = {
  marginTop: "20px",
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-brand)",
  color: "var(--v5-on-brand)",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-button)",
  fontWeight: 600,
};
const changePayBtnStyle: CSSProperties = {
  marginTop: "8px",
  height: "40px",
  borderRadius: "12px",
  background: "var(--v5-surface-2)",
  color: "var(--v5-ink-2)",
  fontSize: "13px",
};
const centerCardStyle: CSSProperties = { borderRadius: "var(--nx-glass-radius)", boxShadow: "var(--nx-glass-edge)",
  background: "var(--nx-glass-fill)",
  padding: "var(--v5-space-6)",
};
// awaiting / activating / confirmed-check spinner — brand 15% (source).
const spinnerWrapStyle: CSSProperties = {
  width: "56px",
  height: "56px",
  borderRadius: "50%",
  background: "color-mix(in srgb, var(--v5-brand) 15%, transparent)",
};
// live (rocket) spinner — brand 20% (source), matches the medal tier.
const liveSpinnerWrapStyle: CSSProperties = {
  width: "56px",
  height: "56px",
  borderRadius: "50%",
  background: "var(--v5-brand-soft)",
};
const centerTitleStyle: CSSProperties = {
  marginTop: "16px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-card-title)",
  fontWeight: "var(--ui-type-card-title-weight)",
  color: "var(--v5-ink)",
};
// First-order celebration light behind the medal.
const celebrateGlowStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  background: "radial-gradient(60% 70% at 50% 0%, var(--v5-brand-soft), transparent 70%)",
  pointerEvents: "none",
};
const medalStyle: CSSProperties = {
  width: "56px",
  height: "56px",
  borderRadius: "50%",
  background: "var(--v5-brand-soft)",
};
const liveCardStyle: CSSProperties = { borderRadius: "var(--nx-glass-radius)", boxShadow: "var(--nx-glass-edge)",
  // Source: bg-gradient-to-br from-brand/15 via-#0F0F0F to-brand/10. Middle stop
  // uses --v5-surface (not the source's hardcoded #0F0F0F) for dual-theme safety.
  background:
    "var(--nx-glass-fill)",
  padding: "var(--v5-space-6)",
};
const liveTitleStyle: CSSProperties = {
  marginTop: "16px",
  fontFamily: "var(--font-v5)",
  fontSize: "20px",
  fontWeight: 600,
  color: "var(--v5-ink)",
};
const trackBtnStyle: CSSProperties = {
  height: "44px",
  borderRadius: "999px",
  background: "var(--v5-brand)",
  color: "var(--v5-on-brand)",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-button)",
  fontWeight: 600,
};
const doneBtnStyle: CSSProperties = {
  height: "44px",
  padding: "0 16px",
  borderRadius: "12px",
  background: "var(--v5-surface-2)",
  color: "var(--v5-ink-2)",
  fontSize: "13px",
};


</script>

<style scoped>
.nx-step-in {
  animation: nx-step-in 0.28s var(--ease-out, ease-out) both;
}
@keyframes nx-step-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}
.nx-pop-in {
  animation: nx-pop-in 0.3s var(--ease-out, ease-out) both;
}
@keyframes nx-pop-in {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}
.nx-spin {
  animation: nx-spin 1s linear infinite;
}
@keyframes nx-spin {
  to { transform: rotate(360deg); }
}
.nx-progress-fill {
  width: 0%;
  animation: nx-progress-fill 3s linear forwards;
}
@keyframes nx-progress-fill {
  to { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .nx-step-in, .nx-pop-in, .nx-spin, .nx-progress-fill { animation: none; }
  .nx-progress-fill { width: 100%; }
}
</style>

<style scoped>
.checkout-header { margin-bottom:0; }
.checkout-content { color:var(--v5-ink); padding-top:8px; padding-bottom:120px; }
/* The design header row is 56 tall; the result root starts 52 down, as on the result board (A: icon 60), so its
   full-height layout ends where the chassis foot pad starts and the page does not scroll. */
.checkout-content--result { padding-block: 0; margin-top: calc(-1 * var(--v5-space-1)); }
.checkout-steps { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:var(--v5-space-2); margin:0 16px; }
.checkout-step-track { height:3px; border-radius:999px; background:var(--v5-surface-3); }
.checkout-step-fill { height:100%; border-radius:inherit; }
.checkout-step-label { display:block; margin-top:var(--v5-space-2); font:400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); color:var(--v5-ink-3); }
.checkout-step-label--active { color:var(--v5-brand); font-weight:600; }
.checkout-group { position:relative; overflow:hidden; border:1px solid var(--v5-border); border-radius:22px; background:var(--ui-content-surface); }
/* Product summary: the device image is the card's main visual, copy beside it; quantity is its own full-width row
   (label left, stepper right) so long languages and narrow widths never leave the stepper stranded under the copy. */
.checkout-product { --checkout-art:120px; --checkout-art-h:76px; --checkout-art-image:128px; display:grid; grid-template-columns:var(--checkout-art) minmax(0,1fr); align-items:center; column-gap:var(--v5-space-3); margin:var(--v5-space-5) var(--v5-space-4) 0; padding:var(--ui-space-inset-hero) var(--ui-space-inset-hero) var(--v5-space-1); }
/* The pedestal art is square with wide transparent margins (device + disc ≈ 0.31–0.83 of its height): the box is
   only as tall as the device, and the image overflows it, centred on the device rather than on the canvas. */
.checkout-product-art { position:relative; width:var(--checkout-art); height:var(--checkout-art-h); }
.checkout-product-art image { position:absolute; left:50%; top:50%; width:var(--checkout-art-image); height:var(--checkout-art-image); transform:translate(-50%, -57%); pointer-events:none; }
.checkout-product:has(> .checkout-product-art:empty) { grid-template-columns:minmax(0,1fr); }
.checkout-product-art:empty { display:none; }
.checkout-product-copy { min-width:0; }
.checkout-product-name { display:block; font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-product-meta { display:block; margin-top:2px; font:400 var(--ui-type-list-subtitle)/18px var(--font-v5); color:var(--v5-ink-3); }
.checkout-product-meta--lead { margin:0 0 2px; }
.checkout-product .checkout-product-meta { margin-top:var(--v5-space-1); line-height:var(--ui-type-list-subtitle-lh); overflow-wrap:break-word; }
.checkout-product-price { display:block; margin-top:var(--v5-space-2); font-size:var(--ui-type-list-title); line-height:var(--ui-type-list-title-lh); }
.checkout-product-price :deep(.checkout-amount__symbol) { font-size:max(12px, .55em); }
.checkout-quantity { grid-column:1 / -1; display:flex; align-items:center; justify-content:space-between; gap:var(--v5-space-3); min-height:52px; margin-top:var(--v5-space-4); border-top:1px solid var(--v5-border); }
.checkout-product .checkout-quantity > .checkout-product-meta { margin-top:0; }
/* 20px glyphs in 44px targets: pull the row right so the + stroke, not its hit area, meets the divider end. */
.checkout-quantity-controls { display:flex; flex:none; align-items:center; margin-right:-16px; }
.checkout-quantity-button { display:grid; place-items:center; width:44px; min-height:44px; border-radius:999px; color:var(--v5-ink); cursor:pointer; }
.checkout-quantity-button[aria-disabled="true"],.checkout-quantity-button[disabled] { opacity:.5; cursor:default; }
button.checkout-quantity-button {margin:0;padding:0;background:transparent;color:var(--v5-ink);border:0;}
button.checkout-quantity-button::after {border:0;}
.checkout-quantity-button:focus-visible { outline:2px solid var(--v5-brand); outline-offset:-2px; }
.checkout-quantity-value { display:block; min-width:24px; text-align:center; font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); font-variant-numeric:tabular-nums; }
@media(max-width:374px) {
  .checkout-product { --checkout-art:104px; --checkout-art-h:66px; --checkout-art-image:112px; }
}
.checkout-section { margin:var(--v5-space-5) var(--v5-space-4) 0; }
.checkout-section-heading { display:flex; align-items:center; min-height:44px; padding:0 2px; font:600 var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); letter-spacing:-.012em; }
.checkout-option { display:flex; align-items:center; gap:var(--v5-space-3); min-height:64px; padding:10px 16px; border-bottom:1px solid var(--v5-border); }
.checkout-option:last-child { border-bottom:0; }
.checkout-option-copy { flex:1; min-width:0; }
.checkout-row-title { display:block; font:500 var(--ui-type-list-title)/20px var(--font-v5); }
.checkout-row-description { display:block; margin-top:2px; font:400 var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color:var(--v5-ink-3); overflow-wrap:break-word; }
.checkout-discount { flex:none; color:var(--v5-brand); font:500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); font-variant-numeric:tabular-nums; }
.checkout-chevron { display:grid; flex:none; width:16px; height:16px; color:var(--v5-ink-4); transition:transform 180ms ease; }
.checkout-chevron--open { transform:rotate(180deg); }
.checkout-voucher { cursor:pointer; }
/* Voucher choice is a single-select list (03 §3.5 单选行), then a muted link to the voucher list. Each row leads with its own
   line glyph in the 36/32 leading slot (10 §10.3): a discount ticket for the best voucher, a crossed ticket for none, flat
   and auxiliary, so the 代金券 row's raised amber tile is not repeated beneath it. The slot sits where the indent was, so
   the labels keep their 64px start and width. */
.checkout-voucher-details { border-bottom:1px solid var(--v5-border); }
.checkout-voucher-match { padding:var(--v5-space-2) var(--v5-space-4) 0 64px; }
.checkout-voucher-choices { display:flex; flex-direction:column; gap:var(--v5-space-1); padding:var(--v5-space-1) var(--v5-space-1) var(--v5-space-2); }
.checkout-tradein :deep(.nx-button) { flex:none; max-width:42%; }
/* Long trade-in labels (ru, kk) would squeeze the title into 3 lines: the action drops below, right-aligned. */
.checkout-tradein { flex-wrap:wrap; }
.checkout-tradein .checkout-option-copy { flex:1 1 8em; }
.checkout-tradein :deep(.nx-button) { margin-left:auto; }.checkout-payment { cursor:pointer; transition:background 180ms ease; }
.checkout-payment--active { background:color-mix(in srgb,var(--v5-brand) 7%,transparent); box-shadow:inset 3px 0 0 var(--v5-brand); }
.checkout-radio { flex:none; width:20px; height:20px; border-radius:50%; border:1.5px solid var(--v5-ink-4); background:var(--v5-ink); }
.checkout-radio--active { box-sizing:border-box; padding:4px; border-color:var(--v5-brand); background:var(--v5-brand); background-clip:content-box; }
.checkout-fees { padding:6px 0; }
.checkout-fee { gap:var(--v5-space-4); min-height:40px; padding:6px 16px; }
.checkout-fee :deep(uni-text),.checkout-fee :deep(text) { font-size:14px !important; line-height:20px; }
.checkout-fee :deep(.tabular-nums) { text-align:right; flex-shrink:0; max-width:65%; overflow-wrap:break-word; }
.checkout-fee--total { margin-top:var(--v5-space-1); padding-block:12px; min-height:55px; box-sizing:border-box; border-top:1px solid var(--v5-border); }
/* Trial review: the note under the total carries the divider, so the total sits level between the rows and that line. */
.checkout-fee--noted { min-height:0; border-top:0; }
.checkout-fee--noted + .checkout-fees-note { margin-top:2px; }
.checkout-fee--total > text,.checkout-fee--total > uni-text { font-weight:500; }
/* The total's label is a field label like the rows above it (ink-3, checkout-row.vue); the amount keeps the main ink. */
.checkout-fee--total > text:first-child,.checkout-fee--total > uni-text:first-child { color:var(--v5-ink-3); }
.checkout-fee--total :deep(.tabular-nums) { font-size:18px !important; }
.checkout-note { display:block; margin:var(--v5-space-3) 2px 0; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color:var(--v5-ink-3); }
.checkout-trial-credit { display:flex; justify-content:space-between; align-items:baseline; gap:var(--v5-space-3); margin-top:var(--v5-space-3); padding:var(--v5-space-3) var(--v5-space-4); border-radius:var(--v5-radius-m); background:color-mix(in srgb, var(--v5-brand) 10%, transparent); font-size:var(--ui-type-list-subtitle); line-height:var(--ui-type-list-subtitle-lh); font-weight:400; color:var(--v5-ink-3); }
/* Trial checkout (04 试用结算). Text link 03 §3.9: 13/18 500 ink-3 + chevron; 44px target without growing the copy. */
.checkout-change-device { display:flex; align-items:center; width:fit-content; min-height:44px; margin:-6px 0 -10px; color:var(--v5-ink-3); font:var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); white-space:nowrap; cursor:pointer; }
.checkout-change-device:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; border-radius:4px; }
.checkout-change-device:active { opacity:.6; }
/* Static placeholders while the quote loads (03 §3.4 保持原结构尺寸); no shimmer. */
.checkout-skeleton { flex:none; width:72px; height:16px; border-radius:8px; background:var(--v5-surface-3); }
.checkout-skeleton--price { width:96px; height:16px; margin-top:var(--v5-space-2); }
.checkout-skeleton--total { width:88px; height:18px; align-self:center; }
.checkout-skeleton--tray { width:104px; height:24px; }
.checkout-trial-fee { display:flex; align-items:center; justify-content:space-between; }
.checkout-trial-fee__label { font-size:14px; line-height:20px; color:var(--v5-ink-3); }
.checkout-trial-fee__unknown { color:var(--v5-ink-3); font:500 14px/20px var(--font-amount); }
.checkout-fees-note { display:block; margin:var(--v5-space-2) 0 -6px; padding:var(--v5-space-3) 16px; border-top:1px solid var(--v5-border); color:var(--v5-ink-3); font:var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
.checkout-sticky .checkout-tray-warning { display:flex; align-items:flex-start; justify-content:center; gap:4px; color:var(--v5-warning-ink); }
.checkout-tray-warning__icon { flex:none; margin-top:0; }
.checkout-sticky .checkout-tray-warning + .checkout-tray-consequence { padding-top:2px; }
.checkout-total-was { margin-left:var(--v5-space-1); color:var(--v5-ink-3); text-decoration:line-through; font-variant-numeric:tabular-nums; }
.checkout-trial-credit-value { color:var(--v5-brand); font-weight:500; text-align:right; font-variant-numeric:tabular-nums; }
.checkout-note--warning { padding:10px 12px; border-radius:12px; background:var(--v5-warning-soft); color:var(--v5-warning-ink); }
/* Text buttons are their label line; the gaps keep each 44px target clear of its neighbour's. */
.checkout-capacity-actions { display:flex; flex-wrap:wrap; align-items:center; gap:26px var(--v5-space-4); margin-top:var(--v5-space-2); }
.checkout-legal { margin:var(--v5-space-3) 2px 0; font:400 var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); color:var(--v5-ink-3); text-align:center; }
.checkout-legal-link { display:inline; color:var(--v5-brand); cursor:pointer; }
.checkout-legal-link:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; border-radius:2px; }
.checkout-policy-notice { margin-top:var(--v5-space-3); font:400 var(--ui-type-list-subtitle)/20px var(--font-v5); color:var(--v5-ink-2); overflow-wrap:break-word; }
button.checkout-policy-link { display:block; width:100%; min-height:44px; margin:0; padding:var(--v5-space-2) 0; border:0; border-radius:0; background:transparent; color:var(--v5-ink-3); font:var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); text-align:left; overflow-wrap:break-word; }
.checkout-policy-notice > button.checkout-policy-link { text-align:center; }
button.checkout-policy-link::after { border:0; }
.checkout-policy-link:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; }
.checkout-policy-body { color:var(--v5-ink-2); font:400 14px/22px var(--font-v5); overflow-wrap:break-word; }
.checkout-policy-section { display:block; margin-bottom:var(--v5-space-5); }
.checkout-policy-title { display:block; margin-bottom:6px; color:var(--v5-ink); font-weight:600; }
.checkout-policy-links { border-top:1px solid var(--v5-border); }
/* Bundle / activity review: the legal block sits 24 below the wallet card (board CkNew), the column's gap included. */
.checkout-promotion .checkout-legal-group { margin-top:calc(var(--v5-space-6) - var(--ui-space-card-gap)); }
.checkout-cancel { display:grid; place-items:center; min-height:44px; margin-top:var(--v5-space-1); font:400 var(--ui-type-list-subtitle)/18px var(--font-v5); color:var(--v5-ink-3); cursor:pointer; }
.checkout-sticky { position:absolute; z-index:36; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; }
/* P4 card: the first block of the review column, with the product card's margins (16 sides, 20 to the next block). */
.checkout-paying-card { margin:var(--v5-space-5) var(--v5-space-4) 0; }
.checkout-sticky-copy { min-width:0; }
/* A button pushed onto its own line stays on the right (03 §3.6.1). */
.checkout-sticky-copy + :deep(.nx-button) { margin-left:auto; }
/* Text link (03 §3.9): 13/18, 500, muted, trailing chevron; one line; a 44px hit area that does not grow the note. */
.checkout-total { display:block; font:500 20px/24px var(--font-amount); font-variant-numeric:tabular-nums; color:var(--v5-ink); white-space:nowrap; }
.checkout-sticky :deep(.nx-button) { flex:0 1 auto; min-width:150px; min-height:48px; font-size:var(--ui-type-button); }
.checkout-sticky--single :deep(.nx-button) { flex:1 1 auto; }
/* Two exits share the row; if a long language still wraps, each button takes the full width (03 §3.6.1). */
.checkout-sticky--exits :deep(.nx-button) { flex:1 1 auto; }
/* Purchase result bar (board A): the one primary takes the free width, a secondary beside it keeps its label's width
   as a tray text button; a lone exit or two secondaries share the row. It slides up once when the exits appear. */
.checkout-sticky--result { animation: checkout-result-bar-in 260ms cubic-bezier(.16, 1, .3, 1) both; }
.checkout-sticky--result.is-waiting { visibility: hidden; animation: none; }
.checkout-sticky--result :deep(.nx-button) { flex:1 1 0; min-width:fit-content; }
.checkout-sticky--result:has(> .nx-button--primary) :deep(.nx-button--secondary) { flex:0 0 auto; }
@keyframes checkout-result-bar-in { from { opacity:0; transform:translateY(16px); } }
@media (prefers-reduced-motion: reduce) { .checkout-sticky--result { animation:none; } }
.checkout-summary-total { display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:var(--v5-space-2); }
.checkout-summary-total :deep(.checkout-amount) { font-size:var(--ui-type-section); }
/* Whole-page pending result (03 §3.4, §3.5.2): one centred status, no query button; short-body role (10.1). */
.checkout-recovery-state { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--v5-space-3); padding:var(--v5-space-6) var(--v5-space-5); text-align:center; }
.checkout-recovery-state text { max-width:320px; color:var(--v5-ink-2); font:var(--ui-type-body-weight) var(--ui-type-body)/var(--ui-type-body-lh) var(--font-v5); white-space:pre-line; text-wrap:balance; }
.checkout-exit-error { display:grid; gap:var(--v5-space-5); color:var(--v5-ink-2); line-height:1.6; }
/* Unknown last-order result is a whole-page state too: centred like the catalog failure (03 §3.4). */
.checkout-original-open { gap:var(--v5-space-2); }
.checkout-original-open > * { width:100%; }
/* Page states (catalog failed, product missing): one centred result line, short-body role (DS 03 §3.4, 10.1). */
.checkout-page-state { display:block; margin-bottom:var(--v5-space-4); color:var(--v5-ink-2); font:var(--ui-type-body-weight) var(--ui-type-body)/var(--ui-type-body-lh) var(--font-v5); text-wrap:pretty; }
/* Whole page without content (DS 03 §3.4, §3.5.2): the result and its one 重新加载 centre in the page height left
   under the header. The chassis scroller has a definite height, so each wrapper down to this state stretches to it. */
:global(.nx-content > :has(.checkout-page-center)) { display:flex; flex-direction:column; min-height:100%; }
:global(.nx-page-enter:has(.checkout-page-center)) { flex:1 0 auto; display:flex; flex-direction:column; }
.checkout-content:has(.checkout-page-center), .checkout-content:has(.nx-empty--page) { flex:1 0 auto; display:flex; flex-direction:column; padding-bottom:0; }
.checkout-page-center { flex:1 0 auto; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:var(--v5-space-5); text-align:center; }
/* With the floating 重新提交 button the group centres in the space above it (button 48 + offset 22 + gap 16). */
.checkout-content:has(.checkout-original-open--action) { padding-bottom:calc(48px + var(--nx-tray-bottom, 22px) + 16px); }
/* The original-purchase state centres above its bottom action: the lone 继续本笔支付, or the 联系客服／查看订单 tray (04 §4.0). */
.checkout-content:has(.checkout-keep-state--float) { padding-bottom:calc(48px + var(--nx-tray-bottom, 22px) + 16px); }
.checkout-content:has(.checkout-keep-state--tray) { padding-bottom:var(--nx-tray-clearance); }
.checkout-keep-note { display:block; max-width:320px; margin-top:var(--v5-space-1); color:var(--v5-ink-3); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); text-wrap:pretty; }
.checkout-capacity-notice { display:block; margin:var(--v5-space-2) 2px 0; }
/* Receipt write failure is a solid content card: title, one caption line, in-place retry bottom-right (DS 01 §1.1.2, 03 §3.1). */
.checkout-receipt-failure { margin:var(--ui-space-card-gap) var(--v5-space-4) 0; padding:var(--ui-space-inset); }
.checkout-receipt-failure__title { display:block; color:var(--v5-ink); font:var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.checkout-receipt-failure__body { display:block; margin-top:var(--v5-space-1); color:var(--v5-ink-3); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.checkout-receipt-failure__actions { display:flex; justify-content:flex-end; margin:var(--v5-space-1) -8px -8px 0; }
/* Same top offset as the single-item card (content padding 8 + card margin 20). */
.checkout-promotion { padding:calc(var(--v5-space-2) + var(--v5-space-5)) var(--v5-space-4) 120px; color:var(--v5-ink); }
.checkout-promotion--result { padding: 0; margin-top: calc(-1 * var(--v5-space-1)); }
.checkout-promotion :deep(.promotion-flat) { border:1px solid var(--v5-border); border-radius:22px; background:var(--ui-content-surface); padding:var(--v5-space-4); }
.checkout-promotion :deep(.promotion-summary) { min-height:40px; font-size:14px; }
.checkout-promotion :deep(.promotion-summary.total) { min-height:55px; font-size:18px; }
.checkout-promotion :deep(.promotion-price) { font-size:15px; font-weight:600; }
.checkout-voucher:focus-visible,.checkout-payment:focus-visible,.checkout-cancel:focus-visible { outline:2px solid var(--v5-brand); outline-offset:-2px; }
.checkout-voucher:active,.checkout-payment:active,.checkout-cancel:active { opacity:.8; }
@media(prefers-reduced-motion:reduce) { .checkout-step-fill { transition:none !important; }.checkout-payment,.checkout-chevron { transition:none; } }
</style>

<style scoped>
/* Single-select rows (03 §3.5): the checked row is brand 10% with a 1.5px brand inner edge; the circle is a 1.5px ink-3 ring,
   checked a 2px brand ring with a 12px brand dot; no movement on change. A group that cannot change is 50% throughout. */
/* Single-select row height follows 10.3: 64 standard, 56 at small widths (03 §3.5). */
.checkout-voucher-choice { min-height:64px; display:flex; align-items:center; gap:var(--v5-space-3); padding:0 var(--v5-space-3); border-radius:12px; cursor:pointer; }
.checkout-voucher-choice[aria-checked="true"] { background:color-mix(in srgb, var(--v5-brand) 10%, transparent); box-shadow:inset 0 0 0 1.5px var(--v5-brand); }
/* Row title = list title role in main ink, the same in both states (03 §3.5, 10.1). */
.checkout-voucher-choice__label { flex:1; min-width:0; color:var(--v5-ink); font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-voucher-choice:active:not([aria-disabled="true"]) { opacity:.85; }
.checkout-voucher-choice__icon { flex:none; display:grid; place-items:center; width:36px; height:36px; color:var(--v5-ink-3); }
@media (max-width:374px) { .checkout-voucher-choice { min-height:56px; padding-left:var(--v5-space-4); } .checkout-voucher-choice__icon { width:32px; height:32px; } }
.checkout-fees-retained { display:flex; align-items:flex-start; gap:8px; padding:var(--v5-space-2) var(--v5-space-4) var(--v5-space-3); color:var(--v5-warning-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-fees-retained > .nx-retained__icon { flex:none; margin-top:2px; }
.checkout-voucher-note { display:flex; flex-wrap:wrap; align-items:flex-start; gap:4px 8px; padding:0 var(--v5-space-4) var(--v5-space-3) 64px; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-voucher-note--retained { color:var(--v5-warning-ink); }
.checkout-voucher-note--retained > .nx-retained__icon, .checkout-voucher-note__icon { flex:none; margin-top:2px; }
.checkout-voucher-note--denied { color:var(--v5-ink); }
.checkout-voucher-note--denied > .checkout-voucher-note__icon { color:var(--v5-warning-ink); }
.checkout-voucher-note__text { flex:1 1 140px; min-width:0; }
.checkout-voucher-note__link { flex:none; margin-left:auto; }
.checkout-voucher-lock { display:flex; align-items:flex-start; gap:6px; padding:var(--v5-space-2) var(--v5-space-4) 0 64px; color:var(--v5-ink-3); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.checkout-voucher-lock__icon { flex:none; width:16px; height:16px; margin-top:2px; }
.checkout-voucher-choice[aria-disabled="true"] { opacity:.5; pointer-events:none; }
/* One refused row (review V01, 03 §3.5 单选行): circle and icon at 50%, title in secondary ink, the reason in its description
   place at normal contrast; the whole-group lock above keeps every row at 50%. */
.checkout-voucher-choice__copy { flex:1; min-width:0; display:flex; flex-direction:column; padding:var(--v5-space-2) 0; }
/* A dialog's hint line (10.2 弹层提示行): 16px warning icon, description size, ink. */
.checkout-notice-reason { align-self:stretch; display:flex; align-items:flex-start; justify-content:center; gap:8px; margin-top:var(--v5-space-3); text-align:left; color:var(--v5-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-notice-reason__icon { flex:none; margin-top:2px; color:var(--v5-warning); }
.checkout-voucher-choice--refused[aria-disabled="true"] { opacity:1; }
.checkout-voucher-choice--refused .checkout-voucher-choice__icon, .checkout-voucher-choice--refused .checkout-voucher-radio { opacity:.5; }
.checkout-voucher-choice--refused .checkout-voucher-choice__label { color:var(--v5-ink-3); }
/* Radio per design rules: hollow 1.5px ring; selected = 2px brand ring + 12px brand dot, no checkmark. */
.checkout-voucher-radio { width:22px; height:22px; flex:none; box-sizing:border-box; display:grid; place-items:center; border-radius:999px; border:1.5px solid var(--v5-ink-3); }
.checkout-voucher-radio--on { border:2px solid var(--v5-brand); }
.checkout-voucher-radio--on::after { content:""; width:12px; height:12px; border-radius:999px; background:var(--v5-brand); }
.checkout-voucher-link { min-height:48px; display:flex; align-items:center; justify-content:space-between; padding:0 16px 0 64px; border-top:1px solid var(--v5-border); color:var(--v5-ink-3); font:500 var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); cursor:pointer; }
.checkout-voucher-choice:focus-visible,.checkout-voucher-link:focus-visible { outline:2px solid var(--v5-brand); outline-offset:-2px; }
</style>
