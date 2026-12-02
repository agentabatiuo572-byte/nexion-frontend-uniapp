<template>
  <view class="promotion promotion-main" :class="{'promotion-main--result':order?.paymentStatus==='PAID'}">
    <view v-if="!auth.isAuthenticated" class="promotion-flat"><text class="promotion-title">{{ p.signIn }}</text><PromotionAction class="promotion-action primary" role="button" tabindex="0" @click="signIn"><text>{{ p.signIn }}</text></PromotionAction></view>
    <!-- The original order's data is refused and no receipt confirms a payment (R4): the page has nothing else to show, so the
         refused result sits in the middle with the page's one 重新加载 (03 §3.4, §3.5.2), as on the order list and detail. A
         cooldown adds no note: the grey reload is described by the result (PLAN R4′, 03 §3.1). -->
    <EmptyState v-else-if="!confirmedPaidReceipt && !capacityPaidReceipt && originalReadDenied" kind="recoverable-error" page title-id="promotion-denied-result"
      :title="orderDenialMessage" :cta-label="t.ui.reload" :cta-busy="deniedReloadBusy" :cta-disabled="deniedReloadCooling" @cta="reloadDeniedOrder" />
    <!-- Only the original order number is known and its first read failed for now (R5): one result in the middle and the page's
         one 重新加载, busy while it reads, and while it cools down grey with why (03 §3.4, §3.5.2). Automatic recovery keeps this
         result in place rather than flashing the first-read placeholder. -->
    <EmptyState v-else-if="!confirmedPaidReceipt && !capacityPaidReceipt && coldOriginalReadFailed" kind="recoverable-error" page title-id="promotion-cold-result"
      :title="t.orders.loadFailed" :cta-label="t.ui.reload" :cta-busy="coldOriginalReloadBusy" :cta-disabled="coldOriginalReloadCooling"
      :cta-note="coldOriginalReloadCooling ? t.ui.refreshFailed : undefined" @cta="reloadColdOriginal" />
    <view v-else-if="!confirmedPaidReceipt && !capacityPaidReceipt && (loading || reopenPaidOnEntry)" class="promotion-flat" role="status" aria-live="polite"><text>{{ p.loading }}</text></view>
    <!-- The result's exits (查看设备, and 再买一台 via resultBuyAgain) sit in the page's bottom bar (checkout.vue #pageFixed, 04 §4.0). -->
    <CheckoutResult ref="resultView" v-else-if="resultOrderNo" :order-no="resultOrderNo" payment-confirmed :state="shownResultState" :delivery="originalReadDenied ? undefined : orders.getById(resultOrderNo)?.deviceDelivery" :product-name="originalReadDenied ? undefined : capacityPaidReceipt ? keepRecoveryProduct?.productName : items.map(selectedItemName).join(' · ')" :product-image="!originalReadDenied && !capacityPaidReceipt && items[0] ? getProduct(items[0].productNo)?.imageUrl : undefined" :product-images="originalReadDenied || capacityPaidReceipt ? undefined : resultImages" :amount="resultExactAmount ?? (originalReadDenied ? receiptResultAmount?.value : resultAmount?.value ?? receiptResultAmount?.value)" :currency="originalReadDenied ? receiptResultAmount?.currency : resultAmount?.currency ?? receiptResultAmount?.currency" :amount-precision="resultExactAmount || originalReadDenied ? 'full' : undefined" :saved="originalReadDenied || capacityPaidReceipt ? undefined : bundleDiscount" :order-denied="originalReadDenied" :voucher-settled="originalReadDenied && confirmedPaidReceipt?.paymentMethod === 'VOUCHER'" :error="originalReadDenied ? orderDataDeniedMessage : resultError" @devices="viewDevices" @support="contactResultSupport" @order="viewOrder" />
    <template v-else>
      <!-- Another order of this account is in progress, and the page shows it instead of the order this checkout was opened
           for (the account's open payment comes first). The same page-floor hint as the original purchase state below: what
           the page shows, what it means for the original order, and the way back to that order (03 §3.9 text link). -->
      <view v-if="otherOrderShown" class="checkout-other-order" data-testid="checkout-other-order">
        <view class="checkout-keep-recovery" role="status">
          <svg class="checkout-keep-recovery__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg>
          <view class="promotion-grow">
            <text class="checkout-keep-recovery__title">{{ flowCopy.otherOrderTitle }}</text>
            <text>{{ flowCopy.otherOrderBody }}</text>
          </view>
        </view>
        <view class="checkout-order-link checkout-other-order__link" role="link" tabindex="0" @click="viewRoutedOrder" @keydown.enter.prevent="viewRoutedOrder"><text class="nx-after-chevron">{{ flowCopy.viewOriginalOrder }}</text></view>
      </view>
      <!-- Original purchase state: a page-floor hint (icon + text, no card, no stripe) above the products: the result, which purchase it is, what not to do. -->
      <view v-if="keepRecoveryTarget" class="checkout-keep-recovery" role="status">
        <svg class="checkout-keep-recovery__icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><template v-if="keepRecoveryReadError"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></template><template v-else><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></template></svg>
        <view class="promotion-grow">
          <text class="checkout-keep-recovery__title">{{ keepRecoveryNotice.title }}</text>
          <text v-if="keepRecoveryProduct">{{ capacityOrderLine(keepRecoveryProduct) }}</text>
          <text>{{ keepRecoveryNotice.note }}</text>
        </view>
      </view>
      <!-- P4: an external payment for this order is under way on this device (shared card; no button, no tray). -->
      <CheckoutPaying v-if="externalPaying" :order-no="order!.orderNo" @view="viewOrder" />
      <view v-else-if="unknown" class="promotion-flat" role="status"><text class="promotion-title">{{ session.record.pending?.operation==='payOrder'?p.unknownTitle:p.orderUnknownTitle }}</text><text class="promotion-copy">{{ p.unknownBody }}</text></view>
      <!-- The original order's state line on the page floor, above the products (board CkPend): time left in the warning
           colour (or the state of a closed order), the way to the order, and its number. -->
      <view v-if="order&&!externalPaying" class="checkout-order-status" data-testid="checkout-order-status">
        <view class="checkout-order-status__row">
          <view v-if="order.paymentStatus==='PENDING'" class="checkout-order-status__state checkout-order-status__state--warning" role="status">
            <svg class="checkout-order-status__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><template v-if="payWindow!==true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" /></template><template v-else><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></template></svg>
            <text>{{ payWindow!==true ? p.unknown : fmt(t.orders.pendingCloseIn,{min:payMinutesLeft ?? '—'}) }}</text>
          </view>
          <text v-else class="checkout-order-status__state">{{ order.paymentStatus==='REFUNDED' ? p.refunded : order.paymentStatus==='CANCELLED' ? p.rewardCancelled : order.paymentStatus==='EXPIRED' ? t.orders.statusExpired : p.unavailable }}</text>
          <view class="checkout-order-link" role="link" tabindex="0" @click="viewOrder" @keydown.enter.prevent="viewOrder"><text class="nx-after-chevron">{{ p.viewOrder }}</text></view>
        </view>
        <view class="checkout-order-no"><text class="checkout-order-no__label">{{ p.orderNo }}</text><NxCodeValue class="checkout-order-no__code" :value="order.orderNo" :label="p.orderNo" :copyable="false" /></view>
      </view>
      <view v-if="error&&!unknown&&!queryFailedInTray" class="promotion-notice" role="alert"><text>{{ error }}</text><view v-if="activityConflict" class="promotion-link" role="link" tabindex="0" @click="navTo('/pages/events/events')" @keydown.enter.prevent="navTo('/pages/events/events')" @keydown.space.prevent="navTo('/pages/events/events')"><text>{{ p.promotionList }}</text></view><view v-if="!quoteBlock&&!order&&!openedOriginal&&!session.record.pending&&!freshQuoteReady&&!busy" class="promotion-link" role="button" tabindex="0" @click="props.orderNo ? recover() : loadQuote()"><text>{{ t.empty.errorCta }}</text></view></view>
      <!-- Two or more models: one card, 已选 N 款 with the tier tag, and a two-column grid of model tiles (board CkNew):
           device art, name, line price, then 数量 with the stepper, or 数量 N once the order exists. One model keeps the row below. -->
      <view v-if="items.length>1" class="checkout-bundle" role="group" :aria-label="fmt(flowCopy.bundleSelected,{n:items.length})">
        <view class="checkout-bundle__head">
          <text class="checkout-bundle__title" role="heading">{{ fmt(flowCopy.bundleSelected,{n:items.length}) }}</text>
          <NxTag v-if="bundleTierPct!==null" class="checkout-bundle__tag" tone="brand" :label="fmt(flowCopy.bundleTierTag,{n:items.length,pct:bundleTierPct})" />
        </view>
        <view class="checkout-bundle__grid">
          <view v-for="item in items" :key="item.productNo" class="checkout-tile">
            <view class="checkout-tile__art" aria-hidden="true"><image v-if="getProduct(item.productNo)?.imageUrl&&!brokenImages.includes(item.productNo)" :src="getProduct(item.productNo)?.imageUrl" class="checkout-tile__image" mode="aspectFit" @error="brokenImages.push(item.productNo)" /></view>
            <text class="checkout-tile__name">{{ selectedItemName(item) }}</text>
            <CheckoutAmount v-if="displayQuote||order" class="checkout-tile__price" :value="itemSubtotal(item)" currency="USD" />
            <text v-if="order" class="checkout-tile__qty-label checkout-tile__qty-readonly">{{ p.quantity }}<text class="checkout-tile__qty-value">{{ item.quantity }}</text></text>
            <view v-else class="checkout-tile__qty">
              <text class="checkout-tile__qty-label" aria-hidden="true">{{ p.quantity }}</text>
              <view class="checkout-item-quantity checkout-tile__stepper" role="group" :aria-label="selectedItemName(item)+' · '+p.quantity">
                <view class="checkout-item-quantity-button" data-testid="checkout-item-decrease" role="button" :tabindex="canChangeQuantity(item.productNo,-1)?0:-1" :aria-disabled="!canChangeQuantity(item.productNo,-1)" :aria-label="t.uiChrome.decreaseQty" @click="changeQuantity(item.productNo,-1)" @keydown.enter.prevent="changeQuantity(item.productNo,-1,$event)" @keydown.space.prevent="changeQuantity(item.productNo,-1,$event)"><NxIcon name="minus" :size="18" /></view>
                <text class="checkout-item-quantity-value" aria-live="polite">{{ item.quantity }}</text>
                <view class="checkout-item-quantity-button" data-testid="checkout-item-increase" role="button" :tabindex="canChangeQuantity(item.productNo,1)?0:-1" :aria-disabled="!canChangeQuantity(item.productNo,1)" :aria-label="t.uiChrome.increaseQty" @click="changeQuantity(item.productNo,1)" @keydown.enter.prevent="changeQuantity(item.productNo,1,$event)" @keydown.space.prevent="changeQuantity(item.productNo,1,$event)"><NxIcon name="plus" :size="18" /></view>
              </view>
            </view>
          </view>
        </view>
      </view>
      <view v-else-if="items.length" class="checkout-group checkout-products" :aria-label="p.selected">
        <view v-for="item in items" :key="item.productNo" class="promotion-row checkout-product-line">
          <view class="checkout-product-art"><image v-if="getProduct(item.productNo)?.imageUrl&&!brokenImages.includes(item.productNo)" :src="getProduct(item.productNo)!.imageUrl" class="promotion-image" mode="aspectFit" aria-hidden="true" @error="brokenImages.push(item.productNo)" /></view>
          <view class="promotion-grow"><text class="checkout-item-name">{{ selectedItemName(item) }}</text>
            <CheckoutAmount v-if="displayQuote||order" class="checkout-line-price" :value="itemSubtotal(item)" currency="USD" />
          </view>
          <view class="checkout-item-quantity-row"><text class="promotion-copy">{{ p.quantity }}</text><view class="checkout-item-quantity" :aria-label="selectedItemName(item)+' · '+p.quantity">
            <view class="checkout-item-quantity-button" data-testid="checkout-item-decrease" role="button" :tabindex="canChangeQuantity(item.productNo,-1)?0:-1" :aria-disabled="!canChangeQuantity(item.productNo,-1)" :aria-label="t.uiChrome.decreaseQty" @click="changeQuantity(item.productNo,-1)" @keydown.enter.prevent="changeQuantity(item.productNo,-1,$event)" @keydown.space.prevent="changeQuantity(item.productNo,-1,$event)"><NxIcon name="minus" :size="20" /></view>
            <text class="checkout-item-quantity-value" aria-live="polite">{{ item.quantity }}</text>
            <view class="checkout-item-quantity-button" data-testid="checkout-item-increase" role="button" :tabindex="canChangeQuantity(item.productNo,1)?0:-1" :aria-disabled="!canChangeQuantity(item.productNo,1)" :aria-label="t.uiChrome.increaseQty" @click="changeQuantity(item.productNo,1)" @keydown.enter.prevent="changeQuantity(item.productNo,1,$event)" @keydown.space.prevent="changeQuantity(item.productNo,1,$event)"><NxIcon name="plus" :size="20" /></view>
          </view></view>
        </view>
      </view>
      <!-- Vouchers and activity rewards keep their own section; the discount amount itself is one row of 核对订单 below. -->
      <view v-if="(displayQuote||order||eventVoucherId)&&(eventVoucherId&&!order&&!openedOriginal&&!session.record.pending||!order&&items.length===1&&!openedOriginal&&!eventVoucherId||rewards.length)" class="checkout-section" data-testid="checkout-discounts">
        <text class="checkout-section-heading">{{ p.discount }}</text>
        <view class="checkout-group">
          <view v-if="eventVoucherId&&!order&&!openedOriginal&&!session.record.pending" class="checkout-discount-row" data-testid="checkout-event-voucher">
            <view class="checkout-discount-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" /><path d="M14 6v2m0 3v2m0 3v2" /></svg></view>
            <view class="promotion-grow"><text class="checkout-discount-title">{{ p.eventVoucher }}</text><text class="checkout-discount-description">{{ p.eventVoucherTerms }}</text>
              <PromotionAction v-if="eventVoucherStatus==='claimable'" class="promotion-action primary" role="button" tabindex="0" :aria-disabled="busy" @click="claimEventVoucher"><text>{{ p.claimEventVoucher }}</text></PromotionAction>
              <text v-else-if="eventVoucherStatus==='unavailable'" class="promotion-notice">{{ p.eventVoucherUnavailable }}</text>
              <!-- The same voucher already has a claim awaiting its result (03 §3.5.2): a neutral line, no failure, no action. -->
              <text v-else-if="eventVoucherStatus==='pending'" class="checkout-discount-description" role="status">{{ eventVoucherClaimState==='unconfirmed' ? t.voucher.claimUnconfirmed : t.voucher.claimChecking }}</text>
            </view>
            <text v-if="voucherOnlyDiscount!==undefined" class="checkout-discount-value">{{ formatDiscount(voucherOnlyDiscount) }}</text>
          </view>
          <view v-if="!order&&items.length===1&&!openedOriginal&&!eventVoucherId" class="checkout-discount-row promotion-link checkout-voucher-row" role="button" :tabindex="busy||voucherLoading||session.record.pending?-1:0" :aria-disabled="busy||voucherLoading||!!session.record.pending" @click="chooseVoucher" @keydown.enter.prevent="chooseVoucher" @keydown.space.prevent="chooseVoucher">
            <view class="checkout-discount-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 0 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z" /><path d="M14 6v2m0 3v2m0 3v2" /></svg></view>
            <view class="promotion-grow"><text class="checkout-discount-title">{{ p.voucher }}</text><text class="checkout-discount-description">{{ voucherLoading ? p.loading : selectedVoucherName }}</text></view>
            <text v-if="voucherOnlyDiscount!==undefined" class="checkout-discount-value">{{ formatDiscount(voucherOnlyDiscount) }}</text>
            <svg class="checkout-discount-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </view>
          <view v-if="rewards.length" class="checkout-rewards">
            <view v-if="compactGift" class="checkout-discount-row checkout-gift-summary" data-testid="checkout-gift-summary" role="button" tabindex="0" :aria-label="p.checkoutGiftTitle+' · '+compactGiftSummary+' · '+p.rulesLink" @click="termsOpen=true" @keydown.enter.prevent="termsOpen=true" @keydown.space.prevent="termsOpen=true">
              <view class="checkout-discount-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z" /></svg></view>
              <view class="promotion-grow"><text class="checkout-discount-title">{{ p.checkoutGiftTitle }}</text><text class="checkout-discount-description">{{ compactGiftSummary }} · {{ p.checkoutGiftSettlement }}</text></view>
              <NxTag class="checkout-gift-badge" tone="brand" :label="p.checkoutGiftBadge" />
            </view>
            <view v-else class="checkout-discount-row checkout-rewards-heading">
              <view class="checkout-discount-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z" /></svg></view>
              <view class="promotion-grow"><text class="checkout-discount-title">{{ rewardsReleased ? p.rewardCancelled : order ? (order.paymentStatus==='PENDING'?p.locked:p.orderRewards) : p.expected }}</text><text class="checkout-discount-description">{{ rewardsReleased ? reviewCopy.releasedRewards : p.rewardNote }}</text></view>
            </view>
            <RewardRows v-if="!compactGift&&!rewardsReleased" :expected="rewards" :lines="order?.items??displayQuote?.items" />
            <view v-if="!compactGift&&hasRewardTerms" class="promotion-link checkout-reward-terms" role="button" tabindex="0" @click="termsOpen=true" @keydown.enter.prevent="termsOpen=true" @keydown.space.prevent="termsOpen=true"><text>{{ p.rulesLink }}</text></view>
          </view>
        </view>
      </view>
      <view v-if="summary" class="checkout-section" data-testid="checkout-fees">
        <text class="checkout-section-heading">{{ t.store.coReviewOrder }}</text>
        <view class="checkout-group checkout-fees">
          <view class="promotion-summary"><text>{{ p.subtotal }}</text><CheckoutAmount class="checkout-fee-amount" :value="summary.subtotalUsdt" currency="USD" /></view>
          <view class="promotion-summary" data-testid="checkout-total-discount"><text>{{ bundleDiscountOnly ? flowCopy.bundleDiscount : p.discount }}</text><text class="checkout-discount-value">{{ formatDiscount(summary.discountUsdt) }}</text></view>
          <view class="promotion-summary total"><text>{{ p.total }}</text><CheckoutAmount :value="summary.amountUsdt" currency="USD" /></view>
        </view>
        <!-- The amounts kept from the last read of the original order or its voucher while a refresh fails (R2/R3): one warning line, no button. -->
        <view v-if="originalAmountFromLastRead || voucherAmountFromLastRead" class="checkout-fees-retained" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
        <view v-if="!order&&promotion?.endsAt" class="promotion-row"><NxIcon class="promotion-row__icon" name="clock" :size="18" /><view class="promotion-grow"><text class="promotion-copy">{{ p.deadline }}</text><text class="promotion-copy">{{ displayDeadline(promotion.endsAt,locale.code) }}</text></view></view>
      </view>
      <!-- The wallet card names itself (UVEL 钱包), so it carries no section heading of its own. -->
      <view v-if="displayQuote || order" class="checkout-group checkout-wallet" data-testid="checkout-payment">
        <view class="checkout-wallet-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M16 12h6v4h-6z" /></svg></view>
        <view class="promotion-grow checkout-wallet-details"><text class="checkout-item-name">{{ p.wallet }}</text>
          <view class="checkout-wallet-balance" aria-live="polite" :aria-busy="walletState==='loading'">
            <text class="checkout-wallet-label">{{ t.wallet.usdtBalance }}</text>
            <text v-if="app.remoteFleetHasSnapshot" class="checkout-wallet-amount">{{ formatAmount(app.user.usdtBalance) }}</text>
            <text v-else class="checkout-wallet-state">{{ walletState==='loading' ? reviewCopy.walletLoading : '—' }}</text>
          </view>
          <!-- The wallet read: a refusal says so in place of a balance (R4); a failed refresh keeps the last balance with its note (R2/R3). -->
          <text v-if="walletDeniedText" class="checkout-wallet-note checkout-wallet-note--denied" role="status">{{ walletDeniedText }}</text>
          <view v-else-if="walletState==='error' && app.remoteFleetHasSnapshot" class="checkout-wallet-note" role="status"><svg class="nx-retained__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v5" /><path d="M12 17h.01" /></svg><text>{{ t.rewards.retainedData }}</text></view>
        </view>
        <view class="checkout-wallet-topup" role="link" tabindex="0" @click="openWalletTopup" @keydown.enter.prevent="openWalletTopup"><text>{{ p.topup }}</text><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></view>
      </view>
      <!-- Notices sit in the bottom tray above its button (trayNotice, 04 §4.0); with no tray they stay on the page. -->
      <text v-if="!footer&&inventoryNotice" class="promotion-notice" role="status" data-testid="checkout-inventory-notice">{{ inventoryNotice }}</text>
      <view v-if="!footer&&displayQuote?.warnings.length" class="promotion-notice"><text v-for="(warning,index) in displayQuote.warnings" :key="index" class="promotion-copy">{{ localized(warning,locale.code) }}</text></view>
    </template>
    <!-- Pre-payment terms belong to the review only: a paid result (including a capacity receipt with no order loaded) has none. -->
    <slot v-if="order?.paymentStatus!=='PAID'&&!resultOrderNo&&(confirmedPaidReceipt||!originalReadDenied)&&!(coldOriginalReadFailed&&!confirmedPaidReceipt&&!capacityPaidReceipt)" name="review-footer" />
    <!-- In-flow clearance for the host's bottom tray (04 §4.0), so the last line scrolls to 16 above it: the tray's own
         height + 38, whatever its rows (a long language wraps the button under the price). With the measured height the
         spacer takes it as is; without it, a lone button 48 + 22 + 16, a one-row tray 64 + 22 + 16, and an invisible copy
         of the note at the note's width and type reserving the lines the note really takes. -->
    <view v-if="footer&&order?.paymentStatus!=='PAID'" class="promotion-tray-space" :class="trayHeight ? 'promotion-tray-space--measured' : { 'promotion-tray-space--note': footer.note||trayNotice, 'promotion-tray-space--float': footer.amountless&&!(footer.note||trayNotice) }" :style="trayHeight ? { height: 'calc(' + trayHeight + 'px - 2px)' } : undefined" aria-hidden="true"><text v-if="!trayHeight&&(footer.note||trayNotice)" class="promotion-tray-space__note">{{ footer.note||trayNotice }}</text></view>
    <NxSheet :open="voucherOpen" :title="p.voucher" @close="voucherOpen=false">
      <view class="checkout-voucher-options" role="group" :aria-label="p.voucher">
        <PromotionAction class="promotion-action" role="button" tabindex="0" :aria-pressed="voucherId===null" @click="selectVoucher(null)" @keydown.enter.prevent="selectVoucher(null)" @keydown.space.prevent="selectVoucher(null)"><text>{{ p.noVoucher }}</text></PromotionAction>
        <PromotionAction v-for="option in voucherOptions" :key="option.def.id" class="promotion-action checkout-voucher-option" role="button" tabindex="0" :aria-pressed="voucherId===option.def.id" @click="selectVoucher(option.def.id)" @keydown.enter.prevent="selectVoucher(option.def.id)" @keydown.space.prevent="selectVoucher(option.def.id)">
          <text class="checkout-item-name">{{ option.def.name }}</text>
          <text class="promotion-copy">{{ fmt(p.voucherSaving,{amount:formatAmount(option.discount)}) }}</text>
          <text class="promotion-copy">{{ voucherCondition(option.def) }}</text>
        </PromotionAction>
      </view>
    </NxSheet>
    <PromotionTerms :open="termsOpen" :title="localized(promotion?.title,locale.code)" :terms="order ? '' : localized(promotion?.terms,locale.code)" :rules="firstPurchaseTermsRules(checkoutFirstPurchaseCondition,locale.code)" :disclosures="disclosures" @close="termsOpen=false" />
  </view>
</template>
<script setup lang="ts">
import NxIcon from "@/components/ui/nx-icon.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import CheckoutPaying from "@/components/checkout/CheckoutPaying.vue";
import { landingCopy } from '@/i18n/promotion-landing';
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useNow } from "@/composables/use-now";
import { hasVisiblePullRefresh, registerPageRecovery } from "@/lib/active-page-refresh";
import { formatGroupedAmount as formatAmount } from "@/lib/amount-display";
import { formatCheckoutReviewAmount } from '@/lib/checkout-review-amount';
import { commerceCopy } from '@/lib/commerce-review';
import PromotionAction from '@/components/promotion/promotion-action.vue';
import NxSheet from '@/components/ui/nx-sheet.vue';
import CheckoutPaymentSheet from '@/components/checkout/CheckoutPaymentSheet.vue';
import CheckoutResult from '@/components/checkout/CheckoutResult.vue';
import EmptyState from '@/components/empty-state.vue';
import { landFocusOnPage } from '@/composables/use-dialog-a11y';
import CheckoutAmount from '@/components/checkout/CheckoutAmount.vue';
import { computed,inject,nextTick,ref,shallowRef,watch,onMounted,onBeforeUnmount } from 'vue';
import { capacityOrderLine, capacityRecoveryNotice, checkoutCapacityUnreadableTargetKey, checkoutKeepResumeKey, describeCapacityOriginal, type CheckoutCapacityRecovery, type CheckoutKeepResume } from '@/components/checkout/checkout-keep-resume';
// #ifdef H5
import { onBeforeRouteLeave } from 'vue-router';
// #endif
import { orderApi,promotionApi,purchaseEligibilityApi,purchasePaymentApi,sessionVault } from '@/api/runtime';
import { captureRuntimeRevision,isCurrentRuntimeRevision } from '@/api/order-api';
import type { PublicPromotion,ExpectedReward } from '@/api/promotion-api';
import type { PromotionItem, PromotionOrder } from '@/api/promotion-api';
import { checkoutQuoteBlock, validatePromotionItems, type CheckoutCreateBlock, type CheckoutQuoteBlock, type PromotionQuoteInput } from '@/api/promotion-api';
import type { Quote } from '@/api/promotion-api';
import { useT } from '@/i18n/use-t';import { useLocaleStore } from '@/store/locale';import { useApp } from '@/store/app';import { useAuth } from '@/store/auth';
import { readCapacityPending } from '@/lib/capacity-command-recovery';
import { isLiteProduct } from '@/lib/lite-scope';
import { useTradeinSheet } from '@/store/tradein-sheet';
import type { DeviceKind } from '@/store/types';
import { useVoucher } from '@/store/voucher';
import { useOrders, type RemoteOrderFirstPage } from '@/store/orders';
import { computeVoucherDiscount,isVoucherValid,voucherAppliesToSku,type VoucherDef } from '@/mock/vouchers';
import { ApiError,asApiError,isApiRefusal } from '@/api/errors';
import { getProduct as readProduct } from '@/mock/products';import { refreshProductCatalog,settleProductCatalogRefresh,productCatalogState,productCatalogPresentation } from '@/store/product-catalog';
import { navTo,navBack,navReplace,navReset } from '@/lib/route';import { confirm,toast,useUI } from '@/store/ui';
import { fmt } from '@/i18n/format';
import { confirmInventoryPlacement,type InventoryPlacement } from '@/lib/inventory-placement-confirm';
import { plainPromotionOrderProduct,PromotionCheckoutSession,selectPromotionCheckoutRecord,type PromotionCheckoutRecord,PROMOTION_CHECKOUT_TABLE } from '@/lib/promotion-checkout-session';
import { acquireAccountCommandKey,releaseAccountCommandKey,readAccountRow,writeAccountRow } from '@/store/account-scoped-storage';
import { registerCheckoutLeaveGuard } from '@/lib/promotion-leave-guard';
import { readTrustedMonotonicNowMs,projectServerNow } from '@/lib/server-deadline-clock';
import { checkoutQuoteBlockCopy,displayDeadline,localized,rewardSummary } from '@/lib/promotion-display';
import { promotionBundleHref, promotionCheckoutHref, promotionStoreHref, type PromotionDisclosure } from '@/lib/promotion-entry';
import { firstPurchaseTermsRules, litePromotion, quoteIncludesPhoneGift } from '@/lib/promotion-landing';
import { executeSelectedPurchase } from '@/lib/selected-purchase-payment';
import type { OrderTopupNetwork, OrderUsdtTopupRead } from '@/api/purchase-payment-api';
import { confirmOrderTopupPayment, hasUsdt, orderTopupHref, orderTopupPayable, orderTopupPaymentChanged } from '@/lib/order-usdt-topup';
import { discoverOrderPayment, onPurchaseRecordReleased, orderPaymentReadDenial, pendingOrderPayment, recoverOrderPaymentRead, unfinishedOrderPayment, refusedPurchasePayment, replaceWithOrder, usePurchasePayment } from '@/store/purchase-payment';
import { attributedBundleDiscount } from '@/api/bundle-quote';
import { orderPaymentRejection,trialConversionReviewHref } from '@/lib/order-payment-rejection';
import { useFreeTrial } from '@/store/free-trial';
import { useTrialPurchaseCopy } from '@/i18n/trial-purchase';
import { PromotionOrderReadLimited } from "@/api/promotion-api";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { geoPolicyUserMessage } from "@/api/geo-policy-error";
import { isReadAuthorizationDenial, isTransientReadFailure } from '@/lib/remote-read-failure';
import { checkoutFlowCopy } from '@/lib/checkout-flow-copy';
import { openOrderAdvisorChat } from '@/lib/advisor-chat-route';
import { commerceOrderIsPaid, commercePaidOrderAmount } from '@/lib/commerce-review';
import type { CanonicalCapacityKeepResult, CanonicalTradeinResult } from '@/api/device-e3-api';
import { useConversations } from '@/store/conversations';
import RewardRows from './reward-rows.vue';import PromotionTerms from './promotion-terms.vue';
// trayHeight: the host's bottom tray as rendered (the host reads it); until it is read the tray spacer estimates from the footer.
const props=defineProps<{activityId:string;items:PromotionItem[];orderNo?:string;voucherId?:string;upgradeActivityId?:string;fromBundle?:boolean;trayHeight?:number;externalOrderNo?:string;leaveConfirmationOpen?:boolean;topupNetwork?:OrderTopupNetwork;
  capacityPaidReceipt?: CanonicalCapacityKeepResult | CanonicalTradeinResult}>();
const emit=defineEmits<{
  (event:'cancel-blocked',orderNo:string,summary:string):void;
  (event:'resume-external'):void;
  (event:'restore-routed-order'):void;
}>();
function formatDiscount(value: Parameters<typeof formatAmount>[0]): string {
  return formatCheckoutReviewAmount(value, 'USD', { discount: true });
}
function getProduct(id:string){void productCatalogState.status;return readProduct(id);}
const t=useT(),p=computed(()=>t.value.promotion),locale=useLocaleStore(),app=useApp(),auth=useAuth(),voucher=useVoucher(),orders=useOrders();
function selectedItemName(item:{productNo:string;productName?:string}){return (item.productName??getProduct(item.productNo)?.name??productCatalogPresentation.value?.products.find(product=>product.id===item.productNo)?.name??p.value.unknown);}
const reviewCopy=computed(()=>commerceCopy(locale.code));
const flowCopy=computed(()=>checkoutFlowCopy(locale.code));
const walletState=ref<'idle'|'loading'|'ready'|'error'>('idle');
const walletDeniedText=computed(()=>app.remoteWalletAccess.status==='denied'
  ? geoPolicyUserMessage(app.remoteWalletAccess.cause,t.value.geoPolicy)||t.value.rewards.readDenied : '');
useAutoRecovery({ failed: () => walletState.value === "error" && app.remoteWalletAccess.status !== "denied",
  retry: () => refreshWallet(true), retryNotBefore: app.fleetRetryNotBefore, repeatMs: 30_000 });
let walletGeneration=0;
let walletTimer:ReturnType<typeof setInterval>|undefined;
let catalogRefresh:Promise<boolean>|null=null;
async function refreshWallet(coalesce=false,background=false){
  if(!current()||!visible.value||!auth.isAuthenticated)return;
  const generation=++walletGeneration;if(!background)walletState.value='loading';
  try{
    // Catalog completion advances the runtime fence. Capture the wallet read
    // afterwards, without delaying original-order or command recovery.
    if(catalogRefresh)await catalogRefresh;
    if(!current()||!visible.value||generation!==walletGeneration)return;
    const ok=await app.refreshRemoteFleet(app.captureRemoteAccountRequest(),{coalesce});
    if(current()&&visible.value&&generation===walletGeneration)walletState.value=ok&&app.remoteWalletAccess.status==='ready'?'ready':'error';
  }catch{if(current()&&visible.value&&generation===walletGeneration)walletState.value='error';}
}
const visible=ref(true);
const account=app.accountKey,epoch=app.accountBindingEpoch;let alive=true,readGeneration=0,refreshOnIdle=false;const current=()=>alive&&app.accountKey===account&&app.accountBindingEpoch===epoch;
const readCurrent=(generation:number)=>current()&&visible.value&&generation===readGeneration;
const recoveryRead=shallowRef<Promise<boolean>|null>(null);
const recoveryReadFailed=ref(false);
const paymentEligibilityReadFailed=ref(false);
const paymentEligibilityRecoveryBusy=ref(false);
let recoveryGeneration:number|null=null;
let recoverDeniedCommand = false;
const commandReadDenial = shallowRef<{ key: string; cause: unknown }>();
function commandRetryNotBefore() {
  const pending = session.record.pending;
  if (!pending) return 0;
  return pending.operation === 'payOrder' ? promotionApi.paymentCommandRetryNotBefore(pending.key)
    : promotionApi.commandRetryNotBefore(pending.key, pending.operation, pending.targetId);
}
async function readOriginalCommand<T>(key: string, read: () => Promise<T>): Promise<T> {
  const generation = readGeneration;
  const association = originalOrderNo.value;
  const sourceCurrent = orderApi.captureListRead();
  if ((association && !sourceCurrent()) || (commandReadDenial.value?.key === key && !recoverDeniedCommand)
    || Date.now() < commandRetryNotBefore()) throw new Error('ORIGINAL_COMMAND_READ_UNAVAILABLE');
  const sameCommand = () => current() && visible.value && session.record.pending?.key === key
    && originalOrderNo.value === association;
  try {
    const result = await read();
    if (!sameCommand() || !readCurrent(generation) || (association && !sourceCurrent()))
      throw new Error('ORIGINAL_COMMAND_READ_SUPERSEDED');
    commandReadDenial.value = undefined;
    return result;
  } catch (cause) {
    if (sameCommand() && isReadAuthorizationDenial(cause)) commandReadDenial.value = { key, cause };
    throw cause;
  }
}
const TABLE=PROMOTION_CHECKOUT_TABLE;
let storageReadable=true;let records:Record<string,PromotionCheckoutRecord>={};
try{records=readAccountRow<Record<string,PromotionCheckoutRecord>>(TABLE,account,true)??{};}catch{storageReadable=false;}
// A changed route cannot bypass an unresolved command from this same account.
const {intent,record:stored,openedOriginal}=selectPromotionCheckoutRecord(records,props);
const reopenPaidOnEntry=ref(!openedOriginal&&!props.orderNo&&props.items.length>0
  &&stored?.order?.paymentStatus==='PAID'&&!stored.pending);
const freeTrial=useFreeTrial(),trialPurchaseCopy=useTrialPurchaseCopy();
const trialConversionProduct=ref<string|null>(null);
function showTrialConversionRequired(productNo:string) {
  if (!current() || !visible.value) return;
  trialConversionProduct.value=productNo;
  if (foregroundReadAllowed()) void freeTrial.refreshRemote(true);
}
const session=new PromotionCheckoutSession({api:{
  ...promotionApi,
  paymentCommand: key => readOriginalCommand(key, () => promotionApi.paymentCommand(key)),
  command: (key, operation, targetId) => readOriginalCommand(key, () => promotionApi.command(key, operation, targetId)),
},onTrialConversionRequired:showTrialConversionRequired,isExternalPaymentRefused:key=>!!refusedPurchasePayment(account,key),current:()=>current()&&(recoveryGeneration===null||readCurrent(recoveryGeneration)),key:key=>acquireAccountCommandKey('nexgrid-promotion-commands-v1',account,key,'promotion'),releaseKey:(intent,key)=>releaseAccountCommandKey('nexgrid-promotion-commands-v1',account,intent,key),read:()=>readAccountRow<Record<string,PromotionCheckoutRecord>>(TABLE,account,true)?.[intent]??null,save:record=>{if(!storageReadable)throw new Error('STORAGE_UNAVAILABLE');const rows=readAccountRow<Record<string,PromotionCheckoutRecord>>(TABLE,account,true)??{};if(!writeAccountRow(TABLE,account,{...rows,[intent]:record}))throw new Error('STORAGE_UNAVAILABLE');}},stored);
const stopReleaseWatch=onPurchaseRecordReleased((accountKey,key)=>{if(accountKey===account&&current()&&session.releaseExternalPayment(key))revision.value++;});
const quotePresentation=shallowRef<{key:string;quote:Quote}|null>(null);
const freshQuoteReady=ref(false),revision=ref(0),quote=computed(()=>{revision.value;return session.record.pending||session.record.order||(freshQuoteReady.value&&quotePresentation.value?.key===quotePresentationKey())?session.record.quote:null;}),order=computed(()=>{revision.value;return session.record.order;}),unknown=computed(()=>{revision.value;return session.unknown;});
const routedOrderNo = computed(() => props.orderNo ?? null);
const presentedOrderNo = computed(() => order.value?.orderNo ?? null);
const originalOrderNo = computed(() => {
  const pending = session.record.pending;
  return order.value?.orderNo ?? (pending?.operation === "payOrder" || pending?.operation === "cancelOrder"
    ? pending.targetId : props.orderNo);
});
const originalPaymentReadDenial = computed(() => originalOrderNo.value ? orderPaymentReadDenial(originalOrderNo.value) : undefined);
const orderRecoveryTarget = computed(() => {
  void revision.value;
  const pending = session.record.pending;
  return originalOrderNo.value ?? (pending?.operation === 'createOrder' || pending?.operation === 'createBundle' ? pending.key : undefined);
});
const orderReadDenial = shallowRef<unknown>();
const originalCommandDenied = computed(() => {
  void revision.value;
  return commandReadDenial.value?.key === session.record.pending?.key ? commandReadDenial.value?.cause : undefined;
});
const originalReadDenied = computed(() => Boolean(originalCommandDenied.value || props.capacityPaidReceipt && orders.remoteListDenied
  || originalOrderNo.value && (orders.remoteListDenied || orderReadDenial.value)));
const deniedReload = shallowRef<Promise<boolean> | null>(null);
const deniedReloadBusy = computed(() => deniedReload.value !== null);
const nowSeconds = useNow(() => visible.value && (originalReadDenied.value || recoveryReadFailed.value));
const deniedReloadCooling = computed(() => {
  void nowSeconds.value;
  return Date.now() < Math.max(commandRetryNotBefore(), originalOrderNo.value ? orders.listRetryNotBefore() : 0);
});
const orderDenialMessage = computed(() => geoPolicyUserMessage(orders.remoteListDenial || orderReadDenial.value || originalCommandDenied.value, t.value.geoPolicy) || t.value.rewards.readDenied);
// B07: beside a receipt-confirmed debit, the refused part is the order's data (CheckoutResult orderDenied).
const orderDataDeniedMessage = computed(() => geoPolicyUserMessage(orders.remoteListDenial || orderReadDenial.value, t.value.geoPolicy) || flowCopy.value.orderDataDenied);
const confirmedPaidReceipt = computed(() => {
  void revision.value;
  const receipt = session.paidReceipt;
  return current() && receipt?.orderNo === originalOrderNo.value ? receipt : null;
});
const resultOrderNo = computed(() => props.capacityPaidReceipt?.orderNo ?? (originalReadDenied.value || !order.value
  ? confirmedPaidReceipt.value?.orderNo
  : order.value.paymentStatus === 'PAID' ? order.value.orderNo : undefined));
const receiptResultAmount = computed(() => {
  const capacity = props.capacityPaidReceipt;
  if (capacity) return {
    value: capacity.paymentMethod ? capacity.paidTotalUsdt : capacity.walletDebitUsdt,
    currency: capacity.paymentMethod === "HDPAY_BANK" ? "USD" as const : "USDT" as const,
  };
  const receipt = confirmedPaidReceipt.value;
  if (!receipt) return;
  const wallet = receipt.paymentMethod === "WALLET" || receipt.paymentMethod === "UVEL_WALLET";
  return { value: wallet ? receipt.amountUsdt : receipt.paidTotalUsdt ?? receipt.amountUsdt,
    currency: receipt.paymentMethod === "HDPAY_BANK" ? "USD" as const : "USDT" as const };
});
// Only while the shown order is still open: once it is paid, cancelled or expired the hint's "in progress" no longer holds.
const otherOrderShown = computed(() => !!routedOrderNo.value && !!presentedOrderNo.value && routedOrderNo.value !== presentedOrderNo.value
  && order.value?.paymentStatus === 'PENDING');
function viewRoutedOrder(){if(routedOrderNo.value)void navTo('/pages/store/order-detail?id='+encodeURIComponent(routedOrderNo.value));}
// Display memory never enters the executable session; refresh still invalidates that quote.
const displayQuote=computed(()=>current()&&visible.value&&auth.isAuthenticated ? quote.value??(!quoteSourceDenied() ? quotePresentation.value?.key===quotePresentationKey() ? quotePresentation.value.quote
    : selection.value.length > 1 ? quoteSource.value.quote : null : null):null);
const coldOriginalReadFailed = computed(() => !!props.orderNo && recoveryReadFailed.value
  && !originalReadDenied.value && !order.value && !resultOrderNo.value);
const coldOriginalReloadBusy = computed(() => coldOriginalReadFailed.value && !!recoveryRead.value);
const coldOriginalReloadRetryNotBefore = () => coldOriginalReadFailed.value ? originalReadRetryNotBefore() : 0;
const coldOriginalReloadCooling = computed(() => {
  void nowSeconds.value;
  void revision.value;
  return Date.now() < coldOriginalReloadRetryNotBefore();
});
function reloadColdOriginal() {
  if (!coldOriginalReadFailed.value || coldOriginalReloadBusy.value || coldOriginalReloadCooling.value) return Promise.resolve(false);
  return recover(true, undefined, false, true);
}
function quotePresentationKey(){return JSON.stringify([app.accountKey,app.accountBindingEpoch,auth.isAuthenticated,props.activityId,selection.value,eventVoucherId,props.upgradeActivityId??'',manualVoucher()?['manual',voucherId.value]:['auto'],locale.code]);}
const resultState=ref<'activated'|'inventory'|'processing'|'error'|'failed'>('processing'),resultError=ref(''),resultReading=ref(false);
// 再买一单 waits for a confirmed result as well as the finished presentation.
const shownResultState = computed(() => originalReadDenied.value ? "error" : resultState.value);
const resultSettled=computed(()=>!originalReadDenied.value&&(resultState.value==='activated'||resultState.value==='inventory'||resultState.value==='failed'));
const resultAmount = computed(() => {
  const receipt = order.value;
  if (receipt?.paymentStatus !== 'PAID') return undefined;
  const canonical = orders.visibleOrders.find(row => row.id === receipt.orderNo);
  if (canonical && commerceOrderIsPaid(canonical)) return commercePaidOrderAmount(canonical);
  return {
    value: receipt.paidTotalUsdt ?? receipt.amountUsdt,
    currency: receipt.paymentMethod === 'HDPAY_BANK' ? 'USD' as const : 'USDT' as const,
  };
});
// The order top-up path pays the exact amount due from the wallet, while paidTotalUsdt is two places by contract (B18):
// its result shows the amount the user confirmed and authorized, every digit (contract-b84 paidAmountUsdt). Display only.
const topupPaid=ref<{orderNo:string;key:string;amount:string}|null>(null);
const resultExactAmount=computed(() => {
  const topup = topupPaid.value;
  const receipt = confirmedPaidReceipt.value;
  return topup && receipt?.orderNo === topup.orderNo && session.paidReceiptKey === topup.key
    && (receipt.paymentMethod === 'WALLET' || receipt.paymentMethod === 'UVEL_WALLET') ? topup.amount : undefined;
});
let resultGeneration=0;
watch(()=>order.value?.orderNo,()=>{
  resultGeneration++;resultReading.value=false;resultState.value='processing';resultError.value='';
  paymentEligibilityReadFailed.value=false;
},{flush:'sync'});
const receiptQuote=computed(()=>order.value?.promotionQuoteId===quote.value?.quoteId?quote.value:null);
const summary=computed(()=>order.value?{
  subtotalUsdt:order.value.subtotalUsdt??receiptQuote.value?.subtotalUsdt,
  discountUsdt:order.value.discountUsdt??receiptQuote.value?.discountUsdt,
  amountUsdt:order.value.amountUsdt,
}:displayQuote.value);
function itemSubtotal(item:{productNo:string;quantity:number;subtotalUsdt?:string}) {
  if(item.subtotalUsdt!==undefined)return item.subtotalUsdt;
  return (order.value?receiptQuote.value:displayQuote.value)?.items.find(line=>line.productNo===item.productNo&&line.quantity===item.quantity)?.subtotalUsdt;
}
const promotion=shallowRef<PublicPromotion|null>(null),loading=ref(true),writeBusy=ref(false),error=ref(''),activityConflict=ref(false),termsOpen=ref(false);
const quoteRead=ref<number|null>(null);
const busy=computed(()=>writeBusy.value||quoteRead.value!==null);
const createBlock=ref<CheckoutCreateBlock|null>(null);
const quoteBlock=ref<CheckoutQuoteBlock|null>(null);
const paymentSheetOpen=ref(false),paymentConfirming=ref(false),leaving=ref(false);
const shouldRestoreRoutedOrder = computed(() => {
  void revision.value;
  const requested = routedOrderNo.value;
  return openedOriginal && !!requested && requested !== presentedOrderNo.value && !session.record.pending
    && current() && visible.value && !leaving.value && !originalReadDenied.value;
});
// Re-enter the requested order through the same read path as initial entry.
watch(shouldRestoreRoutedOrder, restore => {
  if (restore) emit('restore-routed-order');
}, { flush: 'sync' });
const paymentEntryChecking=ref(false);
const eventVoucherId=props.voucherId?.trim()??'';
const ordinaryMultiItemEntry = !openedOriginal && !props.orderNo && !props.activityId && !eventVoucherId
  && props.items.reduce((quantity, item) => quantity + item.quantity, 0) > 1;
const eventVoucherReadStatus=ref<'loading'|'claimable'|'available'|'unavailable'>('loading');
const eventVoucherClaimState = computed(() => eventVoucherId && selection.value.length === 1
  ? voucher.claimState(eventVoucherId) : undefined);
const eventVoucherStatus = computed(() => eventVoucherClaimState.value && !voucher.remoteDenial
  ? 'pending' : eventVoucherReadStatus.value);
const voucherId=ref(session.record.voucherId??(openedOriginal?null:eventVoucherId||null));const selectedVoucherName=computed(()=>voucher.catalog.find(v=>v.id===voucherId.value)?.name??p.value.noVoucher);
// The API has no voucher-specific amount. Attribute the total to the selected
// voucher only when this quote explicitly reports zero promotion discount.
const voucherOnlyDiscount=computed(()=>!order.value&&!openedOriginal&&!!voucherId.value&&session.record.voucherId===voucherId.value
  &&items.value.length===1&&!(eventVoucherId&&session.record.pending)
  &&displayQuote.value?.promotionDiscountUsdt!==undefined&&formatAmount(displayQuote.value.promotionDiscountUsdt)==='0.00'
  ?displayQuote.value.discountUsdt:undefined);
const voucherOpen=ref(false),voucherLoading=ref(false);
const manualVoucher=()=>session.record.voucherMode==='manual'||(session.record.voucherMode===undefined&&session.record.voucherId!==undefined);
const voucherSourceRequired = () => !openedOriginal && !props.orderNo && !session.record.order
  && selection.value.length === 1 && (!!eventVoucherId || !manualVoucher() || voucherId.value !== null);
const voucherQuoteBlocked = computed(() => {
  void revision.value;
  return voucherSourceRequired() && voucher.remoteStatus !== 'ready';
});
const voucherDenialMessage = computed(() => voucher.remoteDenial
  ? geoPolicyUserMessage(voucher.remoteDenial, t.value.geoPolicy) || t.value.rewards.readDenied : '');
const voucherAmountFromLastRead = computed(() => voucherQuoteBlocked.value && !voucher.remoteDenial
  && voucher.remoteStatus === 'error' && displayQuote.value?.amountUsdt != null);
const originalAmountFromLastRead = computed(() => recoveryReadFailed.value && !originalReadDenied.value
  && order.value?.amountUsdt != null);
function eligibleVouchers(subtotal:number) {
  if(selection.value.length!==1||!Number.isFinite(subtotal))return [];
  return voucher.claimedUnused.filter(def=>isVoucherValid(def)&&voucherAppliesToSku(def,selection.value[0].productNo))
    .map(def=>({def,discount:computeVoucherDiscount(def,subtotal)})).filter(option=>option.discount>0);
}
function voucherTerms(subtotal: number, selected: string | null): string {
  const available = eligibleVouchers(subtotal);
  const relevant = eventVoucherId || manualVoucher() ? available.filter(option => option.def.id === selected) : available;
  return JSON.stringify(relevant.map(({ def, discount }) => [def.id, discount]));
}
let quotedVoucherTerms: string | undefined;
const voucherOptions=computed(()=>eligibleVouchers(Number((trialConversionProduct.value ? displayQuote.value : quote.value)?.subtotalUsdt)));
function voucherCondition(def:VoucherDef):string {
  const scope=def.applicableSkus.length?def.applicableSkus.map(id=>selectedItemName({productNo:id})).join(' / '):p.value.voucherAllProducts;
  return [scope,fmt(p.value.voucherMinimum,{amount:formatAmount(def.minPurchaseUSD??0)}),def.endAt?p.value.deadline+' · '+displayDeadline(new Date(def.endAt).toISOString(),locale.code):''].filter(Boolean).join(' · ');
}
const selection=ref(props.items.map(({productNo,quantity})=>({productNo,quantity})));
// Lite gates fresh purchases only; an explicit retry of the frozen original command keeps its own items and key.
const liteSelectionAllowed=computed(()=>selection.value.every(item=>isLiteProduct(getProduct(item.productNo)??{id:item.productNo})));
// A product image that fails to load is dropped, so its art column collapses like the single-item card's.
const brokenImages=ref<string[]>([]);
const tradein=useTradeinSheet();
const keepRecovery=shallowRef<CheckoutCapacityRecovery|null>(null);
const keepRecoveryTarget=computed(() => keepRecovery.value?.target ?? null);
const capacityUnreadableTarget = inject(checkoutCapacityUnreadableTargetKey, null);
const keepRecoveryReadError=computed(() => keepRecovery.value?.commandKey === null || (
  keepRecoveryTarget.value !== null && keepRecoveryTarget.value === capacityUnreadableTarget?.value
));
const keepRecoveryOperation=computed(() => keepRecovery.value?.operation ?? null);
const keepRecoveryProduct = computed(() => {
  const original = keepRecovery.value;
  return current() && original?.operation && !keepRecoveryReadError.value
    ? { productName: original.productName, payableUsdt: original.payableUsdt }
    : null;
});
const resolvingOriginalCapacity=computed(() => loading.value && !props.orderNo && !session.record.order && !session.record.pending);
const checkoutKeepResume = inject(checkoutKeepResumeKey, null);
const keepResumeAllowed = computed(() => {
  const resume = checkoutKeepResume?.value;
  const recovery = keepRecovery.value;
  return !!resume && current() && visible.value && auth.isAuthenticated
    && resume.target === recovery?.target && resume.commandKey === recovery.commandKey && resume.operation === recovery.operation;
});
const keepRecoveryNotice = computed(() => capacityRecoveryNotice(t.value, keepRecoveryReadError.value, keepRecoveryOperation.value, keepResumeAllowed.value));
function openKeepResume(): boolean {
  const resume = checkoutKeepResume?.value;
  if (!resume || !keepResumeAllowed.value || tradein.state.kind === 'keep-recovery') return false;
  return resume.kind === 'intent' ? resume.open() : recoverKeepBeforeNewPurchase(true, resume);
}
function recoverKeepBeforeNewPurchase(reopen=false, resume?: CheckoutKeepResume):boolean {
  // Original orders and commands always recover before any new purchase gate.
  if(props.orderNo||session.record.order||session.record.pending)return false;
  // Keep the current owner until the synchronous recheck determines the next one.
  for(const {productNo} of selection.value){
    if (resume && productNo !== resume.target) continue;
    let recovery: CheckoutCapacityRecovery = { target: productNo, commandKey: null, operation: null };
    try{
      const pending=readCapacityPending(account, productNo);
      if(!pending)continue;
      if (resume && (pending.operation !== resume.operation || pending.key !== resume.commandKey)) return false;
      if(refusedPurchasePayment(account,pending.key)){
        if (resume) return false;
        if(!reopen||!pending.quote)continue;
        keepRecovery.value = null;
        tradein.showCanonicalReplace(productNo as DeviceKind,pending.quote.payableUsdt,pending.quote);
        return true;
      }
      recovery = { ...describeCapacityOriginal(pending, t.value), commandKey: pending.key, operation: pending.operation };
    }
    catch{if (resume) return false;}
    keepRecovery.value=recovery;
    freshQuoteReady.value=false;quoteFresh.value=false;quotePresentation.value=null;
    if(resume)tradein.showKeepRecovery(productNo as DeviceKind);
    return true;
  }
  if (!resume) keepRecovery.value = null;
  return false;
}
function resumeAfterCapacityRecovery(target: string) {
  if (!current() || !visible.value || keepRecoveryTarget.value !== target) return;
  keepRecovery.value = null;
  if (tradein.state.kind === 'keep-recovery' && tradein.state.targetKind === target) tradein.hide();
  void loadQuote();
}
const rewardsReleased=computed(()=>!!order.value&&['CANCELLED','EXPIRED','REFUNDED'].includes(order.value.paymentStatus));
const items=computed(()=>order.value?.items??displayQuote.value?.items??selection.value);const rewards=computed(()=>order.value?.rewards??displayQuote.value?.expectedRewards??[]);
// Match the published device FAQ's scope in store/detail; do not extend it to SHARE.
const hasDevicePolicy=computed(()=>items.value.some(item=>{const product=getProduct(item.productNo);return !!product&&product.productType!=='SHARE';}));
function canChangeQuantity(productNo:string,delta:-1|1):boolean {
  const item=selection.value.find(item=>item.productNo===productNo);
  const product=getProduct(productNo);
  const stock=product?.inventoryMode==='FINITE'?product.stock:null;
  return current()&&visible.value&&auth.isAuthenticated&&!loading.value&&!busy.value
    &&!openedOriginal&&!props.orderNo&&!session.record.pending&&!order.value&&!unknown.value
    &&!!item&&item.quantity+delta>=1&&selection.value.reduce((sum,item)=>sum+item.quantity,0)+delta<=100
    &&(delta<0||stock==null||item.quantity+delta<=stock);
}
async function changeQuantity(productNo:string,delta:-1|1,event?:KeyboardEvent):Promise<void> {
  if(event?.repeat||!canChangeQuantity(productNo,delta))return;
  const next=selection.value.map(item=>item.productNo===productNo?{...item,quantity:item.quantity+delta}:item);
  validatePromotionItems(next);
  quoteBlock.value=null;
  trialConversionProduct.value=null;
  selection.value=next;
  await loadQuote();
}
function disclosure(reward: ExpectedReward): PromotionDisclosure | null {
  const d = reward.disclosure;
  const complete = d && [d.title,d.terms,d.refundTerms,d.benefitDescription].every(
    text => text && (['zh','en','vi'] as const).every(lang => typeof text[lang] === 'string' && text[lang].trim()),
  );
  return complete ? { ...d, role: reward.beneficiaryRole } : null;
}
const disclosures=computed(()=>rewards.value.map(disclosure).filter((d):d is PromotionDisclosure=>!!d));const completeTerms=computed(()=>disclosures.value.length===rewards.value.length);
const checkoutFirstPurchaseCondition=computed(()=>{
  const activity=promotion.value;
  const reward=order.value?.rewards?.[0];
  const activityId=order.value?reward?.activityId:quote.value?.activityId;
  const version=order.value?reward?.version:quote.value?.activityVersion;
  if(activity && activity.activityId===activityId && activity.version===version)
    return activity.firstPurchaseCondition;
});
const hasRewardTerms=computed(()=>auth.isAuthenticated&&!loading.value&&disclosures.value.length>0);
// The compact gift row is only for a simple, eligible buyer gift before order
// creation. Multiple rewards, inviter benefits and receipt states keep their
// full breakdown; a short summary must never hide a condition or cancellation.
const compactGift=computed(()=>{
  const reward=rewards.value[0];
  return !order.value&&items.value.length===1&&rewards.value.length===1&&completeTerms.value&&hasRewardTerms.value
    &&reward.eligibility==='ELIGIBLE'&&!reward.message&&reward.beneficiaryRole==='BUYER'
    &&reward.reward.beneficiaryRole==='BUYER'&&reward.reward.type==='DEVICE' ? reward : null;
});
const compactGiftSummary=computed(()=>compactGift.value?rewardSummary(compactGift.value.reward,p.value,compactGift.value.disclosure.deviceName,compactGift.value.groups):'');
let receivedAt:number|null=null,promotionReceivedAt:number|null=null,orderClock:{serverNow:number;at:number}|null=null,clockGeneration=0;const quoteFresh=ref(false),payWindow=ref<boolean|null>(null),payMinutesLeft=ref<number|null>(null);let timer:ReturnType<typeof setInterval>|undefined;
watch(quotePresentationKey,()=>{
  quotePresentation.value=null;freshQuoteReady.value=false;receivedAt=null;quoteFresh.value=false;readGeneration++;
},{flush:'sync'});
watch(()=>locale.code,()=>{
  if(quoteBlock.value||!visible.value||!current()||openedOriginal||props.orderNo||session.record.pending||session.record.order||!auth.isAuthenticated)return;
  if(busy.value)refreshOnIdle=true;else void loadQuote();
},{flush:'post'});
function updateClock(){
  const now=readTrustedMonotonicNowMs();quoteFresh.value=!!quote.value&&receivedAt!==null&&now!==null&&projectServerNow(Date.parse(quote.value.serverTime),receivedAt,now)<Date.parse(quote.value.expiresAt);
  const sample=receivedAt!==null&&quote.value?{serverNow:Date.parse(quote.value.serverTime),at:receivedAt}:promotionReceivedAt!==null&&promotion.value?{serverNow:Date.parse(promotion.value.serverTime),at:promotionReceivedAt}:orderClock;
  const deadline=Date.parse(order.value?.payBy??'');
  payWindow.value=order.value?.paymentStatus==='PENDING'&&now!==null&&sample&&Number.isFinite(deadline)?projectServerNow(sample.serverNow,sample.at,now)<deadline:null;
  // Display only, for the state line's 剩 N 分钟自动关闭: minutes left on the same trusted projection as payWindow.
  payMinutesLeft.value=payWindow.value===true&&now!==null&&sample?Math.max(1,Math.ceil((deadline-projectServerNow(sample.serverNow,sample.at,now))/60000)):null;
}
async function loadOrderClock(markDispatched?: () => void){
  updateClock();
  if (!current() || order.value?.paymentStatus !== 'PENDING' || payWindow.value !== null
    || app.remoteWalletAccess.status === 'denied' || Date.now() < app.fleetRetryNotBefore()) return;
  const generation=++clockGeneration,read=readGeneration,sampledAt=readTrustedMonotonicNowMs();if(sampledAt===null)return;
  // Persisted quotes have no live monotonic anchor; an empty fleet still carries validated server time.
  const clockCurrent=()=>readCurrent(read)&&generation===clockGeneration;
  markDispatched?.();
  const serverNow=await app.readRemoteFleetClock(clockCurrent);
  if(serverNow===null||!clockCurrent())return;
  orderClock={serverNow,at:sampledAt};updateClock();
}
watch(()=>productCatalogState.status,status=>{
  if(status==='error'&&current()&&visible.value&&freshQuoteReady.value&&!order.value&&!openedOriginal&&!session.record.pending&&!quoteBlock.value){
    quoteBlock.value='unavailable';
  }
});
const canCreate=computed(()=>current()&&visible.value&&auth.isAuthenticated&&!busy.value&&!createBlock.value&&!quoteBlock.value&&!trialConversionProduct.value
  &&!voucherQuoteBlocked.value&&(session.retryOriginal || quoteSource.value.access.status==='ready' && productCatalogState.status==='ready')&&!unknown.value&&!keepRecoveryTarget.value&&(liteSelectionAllowed.value||session.retryOriginal)
  &&completeTerms.value&&(quoteFresh.value||session.retryOriginal)&&quote.value?.eligibility==='ELIGIBLE'&&session.canExecute(quote.value.items.length>1?'createBundle':'createOrder'));
const canPay=computed(()=>!originalReadDenied.value&&!originalPaymentReadDenial.value&&!trialConversionProduct.value&&!busy.value&&!recoveryRead.value&&!recoveryReadFailed.value&&!paymentEligibilityRecoveryBusy.value&&!externalPaying.value&&!unknown.value&&completeTerms.value&&session.confirmed&&order.value?.paymentStatus==='PENDING'&&payWindow.value===true&&session.canExecute('payOrder'));
const canCancel=computed(()=>{revision.value;return !originalReadDenied.value&&!originalPaymentReadDenial.value&&!busy.value&&!unknown.value&&session.confirmed&&order.value?.paymentStatus==='PENDING'
  &&order.value.orderNo!==props.externalOrderNo&&session.canExecute('cancelOrder');});
const canStartNew=computed(()=>{revision.value;return !originalReadDenied.value&&!busy.value&&!unknown.value&&session.confirmed&&!session.record.pending&&!!order.value&&['PAID','CANCELLED','EXPIRED','REFUNDED'].includes(order.value.paymentStatus);});
function showOperationError(cause:unknown){
  const rejection=orderPaymentRejection(cause,locale.code);
  if(rejection)error.value=rejection;
  else{const message=asApiError(cause).message;activityConflict.value=message==='PROMOTION_EXCLUSIVE_ACTIVITY_CONFLICT';error.value=activityConflict.value?p.value.activityConflictNote:message==='PROMOTION_NOT_ELIGIBLE_OR_UNAVAILABLE'?p.value.disabledNote:message.includes('CAPACITY_UNAVAILABLE')?p.value.capacityUnavailable:message==='PROMOTION_ACCOUNT_UNAVAILABLE'?p.value.accountUnavailable:message.includes('QUOTE_EXPIRED')||message.includes('QUOTE_INPUT_CHANGED')?p.value.quoteExpired:message.includes('INSUFFICIENT')?p.value.balanceInsufficient:p.value.errorNote;}
}
async function run(action:()=>Promise<void>){
  if(busy.value||!current())return;
  writeBusy.value=true;error.value='';activityConflict.value=false;
  try{await action();}catch(cause){if(current())showOperationError(cause);}
  finally{if(current()){writeBusy.value=false;revision.value++;updateClock();}}
}
let foregroundQuoteAt = -Infinity;
function readCheckoutPromotion(activityId:string,generation:number,orderVersion?:number){
  const sampledAt=readTrustedMonotonicNowMs();
  void promotionApi.get(activityId,auth.isAuthenticated).then(value=>{
    if(!readCurrent(generation)||value.activityId!==activityId)return;
    const matches=orderVersion===undefined?value.state==='ACTIVE':value.version===orderVersion;
    promotion.value=matches?litePromotion(value):null;
    if(orderVersion===undefined){promotionReceivedAt=sampledAt;updateClock();}
  }).catch(()=>{});
}
const quoteAttempt = shallowRef<{ presentation: string; input: PromotionQuoteInput }>();
const defaultQuoteInput = (): PromotionQuoteInput => ({
  items: selection.value, activityId: props.activityId || null, locale: locale.code,
  voucherId: manualVoucher() ? voucherId.value : null,
});
const quoteSource = computed(() => {
  void app.accountBindingEpoch;
  const attempt = quoteAttempt.value;
  return promotionApi.quoteRead(attempt?.presentation === quotePresentationKey() ? attempt.input : defaultQuoteInput());
});
const quoteSourceDenied = () => quoteSource.value.access.status === 'denied';
const quoteSourceRetryAt = () => quoteSource.value.retryNotBefore;

async function loadQuote(recheckCapacity=false,foreground=false,recoverVoucherDenied=false,recoverQuoteDenied=false,reuseVoucherRead=false){
  const block=quoteBlock.value;
  if(block&&block!=='unavailable'&&!(recheckCapacity&&block==='capacity'))return;
  if(busy.value||quoteRead.value!==null||!visible.value||!current()||openedOriginal||props.orderNo||session.record.pending||session.record.order||!auth.isAuthenticated)return false;
  if (quoteSourceDenied() && !recoverQuoteDenied || Date.now() < quoteSourceRetryAt()) {
    freshQuoteReady.value = false;
    quoteFresh.value = false;
    quoteBlock.value = 'unavailable';
    return false;
  }
  if (voucherSourceRequired() && (voucher.remoteDenial && !recoverVoucherDenied
    || Date.now() < voucher.retryNotBefore())) return;
  if(foreground&&createBlock.value)return;
  if(!foreground&&recoverKeepBeforeNewPurchase())return;
  createBlock.value=null;
  if(foreground)foregroundQuoteAt=Date.now();
  // A failed later read invalidates the successful catalog promise saved at mount.
  if(productCatalogState.status==='error')catalogRefresh=null;
  const generation=++readGeneration,inputKey=quotePresentationKey();
  quoteRead.value=generation;error.value='';activityConflict.value=false;
  let dispatched = false;
  const readQuote = (input: Omit<PromotionQuoteInput, 'locale'>) => {
    const scopedInput = { ...input, locale: locale.code };
    quoteAttempt.value = { presentation: inputKey, input: scopedInput };
    const source = promotionApi.quoteRead(scopedInput);
    if (Date.now() >= source.retryNotBefore && (source.access.status !== 'denied' || recoverQuoteDenied)) dispatched = true;
    return promotionApi.quote(scopedInput, recoverQuoteDenied);
  };
  if(quotePresentation.value?.key!==inputKey){quotePresentation.value=null;promotion.value=null;}
  if(!foreground){voucherOpen.value=false;freshQuoteReady.value=false;promotionReceivedAt=null;termsOpen.value=false;receivedAt=null;quoteFresh.value=false;}
  try{
    if(!foreground){
      try{session.invalidateQuote();revision.value++;}catch(cause){quotePresentation.value=null;throw cause;}
      // Publishing the catalog invalidates voucher reads. Quote only after this
      // checkout's catalog refresh has finished, as with its wallet read.
      catalogRefresh??=refreshProductCatalog(true);
      const catalogReady=await settleProductCatalogRefresh(catalogRefresh,{requireFresh:true});
      if(!readCurrent(generation))return;
      if(!catalogReady){
        catalogRefresh=null;quotePresentation.value=null;promotion.value=null;quoteBlock.value='unavailable';
        return;
      }
    }
    if(!liteSelectionAllowed.value)throw new ApiError({kind:'business',message:'PROMOTION_NOT_ELIGIBLE_OR_UNAVAILABLE'});
    const sampledAt=readTrustedMonotonicNowMs();
    if(!foreground&&props.activityId)readCheckoutPromotion(props.activityId,generation);
    try{
      const requestedItems=selection.value.map(item=>({...item}));
      let result:Quote;
      let selectedId:string|null=voucherId.value;
      let activityId=props.activityId||null;
      // Quotes each usable voucher against the same request and keeps the cheapest eligible one; null means the read went stale.
      const pickVoucher=async(base:Quote,activity:string|null,autoSelectPromotion=true)=>{
        let best=base,id:string|null=null;
        for(const option of eligibleVouchers(Number(base.subtotalUsdt))){
          try{
            const candidate=await readQuote({ items: requestedItems, activityId: activity, voucherId: option.def.id, autoSelectPromotion });
            if(!readCurrent(generation))return null;
            if(candidate.eligibility==='ELIGIBLE'&&(best.eligibility!=='ELIGIBLE'||Number(candidate.amountUsdt)<Number(best.amountUsdt))){
              best=candidate;id=option.def.id;
            }
          }catch(cause){
            if(!readCurrent(generation))return null;
            // A rejected coupon can be skipped; an unavailable quote cannot be charged.
            if(!isApiRefusal(cause,409,'VOUCHER_NOT_AVAILABLE_OR_NOT_APPLICABLE','VOUCHER_MIN_PURCHASE_NOT_MET',
                'VOUCHER_TYPE_UNSUPPORTED','VOUCHER_DISCOUNT_ZERO'))throw cause;
          }
        }
        return {quote:best,voucherId:id};
      };
      const readsVoucher = voucherSourceRequired();
      if (readsVoucher && (!readCurrent(generation)
          || !(reuseVoucherRead ? voucher.remoteStatus === 'ready' : await voucher.refreshRemote(recoverVoucherDenied))
          || !readCurrent(generation))) return;
      if(eventVoucherId){
        const available=voucher.claimedUnused.some(offer=>offer.id===eventVoucherId);
        const claimable=voucher.claimableVouchers.some(offer=>offer.id===eventVoucherId&&(!offer.claimSurfaces.length||offer.claimSurfaces.includes('store')));
        eventVoucherReadStatus.value=requestedItems.length!==1?'unavailable':available?'available':claimable?'claimable':'unavailable';
        if(eventVoucherStatus.value!=='available'){quotePresentation.value=null;promotion.value=null;return;}
        voucherId.value=eventVoucherId;activityId=null;
        if(props.upgradeActivityId){
          const candidate=litePromotion(await promotionApi.get(props.upgradeActivityId,true));if(!readCurrent(generation))return;
          if(candidate&&candidate.state==='ACTIVE'&&candidate.eligibility==='ESTIMATE_ELIGIBLE'&&candidate.productNos.includes(requestedItems[0].productNo)){
            activityId=candidate.activityId;promotion.value=candidate;promotionReceivedAt=sampledAt;
          }
        }
      }
      if(eventVoucherId){
        result=await readQuote({ items: requestedItems, activityId, voucherId: voucherId.value, autoSelectPromotion: false });
        selectedId=eventVoucherId;
      }else{
        result=await readQuote({ items: requestedItems, activityId: props.activityId || null, voucherId: manualVoucher() ? voucherId.value : null });
        if(!readCurrent(generation))return;
        selectedId=manualVoucher()?voucherId.value:null;
        if(!manualVoucher()&&requestedItems.length===1){
          const picked=await pickVoucher(result,props.activityId||null);if(!picked)return;
          result=picked.quote;selectedId=picked.voucherId;
        }
      }
      if(!readCurrent(generation)||inputKey!==quotePresentationKey())return;
      if (readsVoucher && voucher.remoteStatus !== 'ready') return;
      // Lite never gives a phone. A campaign the server chose by itself gives way to an ordinary quote
      // (same items) for the user to confirm; an explicitly chosen phone-gift campaign is
      // refused like a phone SKU selection. Rewards are never edited out of a server quote.
      if(quoteIncludesPhoneGift(result)&&!eventVoucherId&&!props.activityId){
        // A chosen voucher stays; otherwise the vouchers are weighed again, since one that lost to the campaign may now be best.
        const autoVoucher=!manualVoucher()&&requestedItems.length===1;
        result=await readQuote({ items: requestedItems, activityId: null, voucherId: autoVoucher?null:selectedId, autoSelectPromotion: false });
        if(!readCurrent(generation)||inputKey!==quotePresentationKey())return;
        if(autoVoucher){
          const picked=await pickVoucher(result,null,false);if(!picked||inputKey!==quotePresentationKey())return;
          result=picked.quote;selectedId=picked.voucherId;
        }
      }
      if(result.items.length!==requestedItems.length||requestedItems.some(item=>!result.items.some(line=>line.productNo===item.productNo&&line.quantity===item.quantity)))throw new Error('QUOTE_INPUT_CHANGED');
      if(quoteIncludesPhoneGift(result))throw new ApiError({kind:'business',message:'PROMOTION_NOT_ELIGIBLE_OR_UNAVAILABLE'});
      if (selectedId && !eligibleVouchers(Number(result.subtotalUsdt)).some(option => option.def.id === selectedId)) {
        freshQuoteReady.value = false;
        quoteFresh.value = false;
        return;
      }
      quotedVoucherTerms = readsVoucher ? voucherTerms(Number(result.subtotalUsdt), selectedId) : undefined;
      voucherId.value=selectedId;
      if (!eventVoucherId) quoteAttempt.value = { presentation: quotePresentationKey(),
        input: { ...defaultQuoteInput(), voucherId: selectedId } };
      quoteBlock.value=null;
      session.setQuote(result,selectedId);quotePresentation.value={key:quotePresentationKey(),quote:result};freshQuoteReady.value=true;receivedAt=sampledAt;revision.value++;updateClock();
    }catch(cause){
      if(!readCurrent(generation))return;
      const access = quoteSource.value.access.status;
      if (access === 'denied' || !isTransientReadFailure(cause) && checkoutQuoteBlock(cause) !== 'unavailable') {
        quotePresentation.value = null;
      }
      freshQuoteReady.value = false;
      quoteFresh.value = false;
      quoteBlock.value = ['transient', 'limited', 'denied'].includes(access) ? 'unavailable' : checkoutQuoteBlock(cause);
      if (!quoteBlock.value) throw cause;
    }
  }catch(cause){
    if(readCurrent(generation))showOperationError(cause);
  }finally{
    if(quoteRead.value===generation)quoteRead.value=null;
  }
  return dispatched;
}
useAutoRecovery({
  active:()=>visible.value&&current()&&auth.isAuthenticated,
  failed:()=>!quoteSourceDenied()&&quoteBlock.value==='unavailable',
  retry:()=>loadQuote(),
  retryNotBefore: quoteSourceRetryAt,
  eventRead: true,
  repeatMs:30_000,
  quiet:false,
});
useAutoRecovery({
  active: () => visible.value && current() && auth.isAuthenticated,
  failed: () => voucherSourceRequired() && !voucher.remoteDenial
    && (!!eventVoucherClaimState.value || voucher.remoteStatus === 'error'),
  retry: async () => {
    if (!eventVoucherClaimState.value) return loadQuote();
    const dispatched = await voucher.retryRemoteRead();
    if (dispatched && !eventVoucherClaimState.value) await loadQuote(false, true, false, false, true);
    return dispatched;
  },
  retryNotBefore: voucher.retryNotBefore,
  repeatMs: 30_000,
  repeatWhile: () => !!eventVoucherClaimState.value || !hasVisiblePullRefresh(),
  quiet: () => !!eventVoucherClaimState.value,
});
function recoverDeniedVoucher() {
  if (!voucherSourceRequired() || !voucher.remoteDenial || !visible.value || !current()) return Promise.resolve(false);
  return loadQuote(false, false, true).then(() => !voucher.remoteDenial);
}
watch(() => voucher.remoteDenial, denial => {
  if (!denial || !voucherSourceRequired() || session.record.pending) return;
  voucherOpen.value = false;
  quotePresentation.value = null;
  freshQuoteReady.value = false;
  quoteFresh.value = false;
  receivedAt = null;
  if (eventVoucherId) eventVoucherReadStatus.value = 'unavailable';
}, { flush: 'sync' });
watch(foregroundReadAllowed, allowed => {
  if (allowed) {
    void recoverDeniedVoucher(); void recoverDeniedExternalPayment();
    if (trialConversionProduct.value && current() && visible.value) void freeTrial.refreshRemote(true);
  }
});
watch(() => freeTrial.authorityStatus, status => {
  const productNo=trialConversionProduct.value;
  if (status !== 'ready' || !productNo || !freeTrial.canConfirmOrdinaryProduct(productNo)) return;
  trialConversionProduct.value=null;
  if (!order.value && !quote.value && !busy.value && foregroundReadAllowed()) void loadQuote();
});
useAutoRecovery({
  active:()=>visible.value&&current(),
  failed:()=>!!trialConversionProduct.value&&freeTrial.authorityStatus==='error'&&!freeTrial.stateReadDenied,
  retry:()=>freeTrial.refreshRemote(),retryNotBefore:freeTrial.stateRetryNotBefore,repeatMs:30_000,
});
async function claimEventVoucher(){
  if(!eventVoucherId||eventVoucherStatus.value!=='claimable'||voucher.claimingVoucherId!==null||voucherQuoteBlocked.value||busy.value||!visible.value||!current()||openedOriginal||session.record.pending||order.value)return;
  const generation=readGeneration;
  let refreshQuote = false;
  await run(async () => {
    const outcome = await voucher.claimRemote(eventVoucherId, 'store');
    if (outcome === 'claimed') refreshQuote = true;
    if (outcome === 'rejected' && readCurrent(generation)) {
      refreshQuote = voucher.remoteStatus === 'ready';
      throw new Error('VOUCHER_CLAIM_FAILED');
    }
  });
  // A repeated claim receipt is idempotent; only a fresh voucher-state read can authorize use.
  if (refreshQuote && readCurrent(generation)) await loadQuote();
}
async function chooseVoucher(){
  if(eventVoucherId||openedOriginal||props.orderNo||busy.value||voucherLoading.value||session.record.pending||order.value||items.value.length!==1)return;
  const generation=readGeneration;
  const selectable=()=>readCurrent(generation)&&!busy.value&&!session.record.pending&&!order.value;
  voucherLoading.value=true;
  try{
    if (!voucher.remoteDenial && Date.now() >= voucher.retryNotBefore()) await voucher.refreshRemote();
    if(selectable())voucherOpen.value=true;
  }finally{voucherLoading.value=false;}
}
async function selectVoucher(id:string|null){
  if(!voucherOpen.value||!current()||!visible.value||openedOriginal||props.orderNo||busy.value||session.record.pending||order.value||unknown.value)return;
  if(id!==null&&(voucher.remoteStatus !== 'ready'||!voucherOptions.value.some(option=>option.def.id===id)))return;
  try{session.selectVoucher(id);}catch{error.value=p.value.errorNote;return;}
  if(voucherId.value!==id)quoteBlock.value=null;
  if(id!==null)trialConversionProduct.value=null;
  voucherId.value=id;voucherOpen.value=false;await loadQuote();
}
// count is the quote's inventory estimate (the server adds buyer gift devices); purchased says whether bought devices are
// among them, which is when a new order is confirmed first (a gift alone keeps only the notice).
const inventoryPlacement = computed((): (InventoryPlacement & { purchased: boolean }) | null => {
  const quote = displayQuote.value;
  if (!quote || order.value || openedOriginal || session.record.pending || unknown.value) return null;
  const slots = quote.assignableSlots ?? (app.remoteSlotsUsed === null ? null : Math.max(0, app.slotCap - app.remoteSlotsUsed));
  const quantity = quote.inventoryQuantity ?? (slots === null ? 0 : Math.max(0, quote.quantity - slots));
  return quantity === 0 ? null : { count: quantity, full: slots === 0, purchased: slots === null || quote.quantity > slots };
});
const inventoryNotice = computed(() => {
  const placement = inventoryPlacement.value;
  if (!placement) return "";
  return placement.full ? t.value.tradein.fullSlotsInventoryNotice
    : fmt(t.value.tradein.partialSlotsInventoryNotice, { count: placement.count });
});
async function createOrder(){
  if(!current()||!visible.value||leaving.value||recoverKeepBeforeNewPurchase(true)||!canCreate.value)return;
  // Devices going to inventory (the notice above) need the user's confirmation before the order is created (PRD §7.3).
  const placement=inventoryPlacement.value;
  if(placement?.purchased){
    // The quote refreshes while the dialog is open: a new amount goes back to the page for review instead of into the order.
    const reviewed=displayQuote.value?.amountUsdt;
    if(!await confirmInventoryPlacement(t.value,placement,'order',paymentDialogOwner)||!current()||!visible.value||leaving.value||!canCreate.value)return;
    if(displayQuote.value?.amountUsdt!==reviewed){toast.warn(t.value.store.coTotalQuoteChanged);return;}
  }
  let orderRequested=false;
  let refreshVoucherQuote = false;
  await run(async()=>{
    const reviewed = quote.value;
    const selected = voucherId.value;
    if (!reviewed) return;
    if (voucherSourceRequired()) {
      const generation = readGeneration;
      if (!await voucher.readBackRemote(() => readCurrent(generation)) || !readCurrent(generation) || voucher.remoteStatus !== 'ready') return;
      const currentTerms = voucherTerms(Number(reviewed.subtotalUsdt), selected);
      const selectedAvailable = !selected || eligibleVouchers(Number(reviewed.subtotalUsdt)).some(option => option.def.id === selected);
      // A saved retry has frozen terms. Check the selected discount without changing its command body.
      const savedMatches = quotedVoucherTerms === undefined && session.retryOriginal
        && (!selected || eligibleVouchers(Number(reviewed.subtotalUsdt)).some(option => option.def.id === selected
          && option.discount === Number(reviewed.discountUsdt) - Number(reviewed.promotionDiscountUsdt ?? 0)));
      if (quote.value?.quoteId !== reviewed.quoteId || !selectedAvailable || currentTerms !== quotedVoucherTerms && !savedMatches) {
        if (session.retryOriginal) toast.warn(t.value.store.coTotalQuoteChanged);
        else refreshVoucherQuote = true;
        return;
      }
    }
    createBlock.value=await session.create();
    orderRequested=true;
  });
  if (refreshVoucherQuote && current() && visible.value) {
    await loadQuote(false, false, false, false, true);
    if (current() && visible.value) toast.warn(t.value.store.coTotalQuoteChanged);
  }
  if (orderRequested && current() && visible.value && session.record.order?.paymentStatus === 'PENDING') {
    await recover(false, undefined, false, true);
    if (canPay.value) void pay(true);
  } else if (orderRequested && current() && visible.value && session.record.order?.paymentStatus === 'PAID') {
    await readActivation(undefined, true);
  }
}
const paymentDialogOwner=`promotion-payment:${Date.now()}:${Math.random()}`;
// Photo signatures can renew while payment terms stay the same.
function orderItemSignature(items:PromotionOrder['items']) {
  return JSON.stringify(items?.map(({imageUrl,...line}: NonNullable<PromotionOrder['items']>[number] & {imageUrl?: string | null})=>line));
}
function paymentEntryFence(expected:PromotionOrder):()=>boolean {
  const generation=readGeneration,runtime=captureRuntimeRevision(),sessionRevision=sessionVault.revision();
  const signature=JSON.stringify([expected.orderNo,expected.amountUsdt,expected.payBy,orderItemSignature(expected.items)]);
  return ()=>readCurrent(generation)&&auth.isAuthenticated&&isCurrentRuntimeRevision(runtime)
    &&(sessionVault.revision()===sessionRevision||sessionVault.isRefreshContinuation(sessionRevision))
    &&session.confirmed&&!session.unknown&&order.value?.paymentStatus==='PENDING'
    &&JSON.stringify([order.value.orderNo,order.value.amountUsdt,order.value.payBy,orderItemSignature(order.value.items)])===signature;
}
async function checkPaymentEligibility(expected:PromotionOrder,entryCurrent:()=>boolean){
  const productNos=[...new Set((expected.items??[]).map(item=>item.productNo))];
  const results=await Promise.allSettled(productNos.map(productNo=>purchaseEligibilityApi.get(productNo)));
  updateClock();if(!entryCurrent()||payWindow.value!==true)return;
  const blocks=results.map(item=>item.status==='rejected'
    ?checkoutQuoteBlock(item.reason,'eligibility')
    :item.value.eligible?null:checkoutQuoteBlock(item.value.decisionCode,'eligibility'));
  const reason=blocks.find(block=>block&&block!=='unavailable')??null;
  const rejected=results.some(item=>item.status==='rejected');
  const blocked=reason?checkoutQuoteBlockCopy(reason,t.value)
    :!rejected&&results.some(item=>item.status==='fulfilled'&&!item.value.eligible)?t.value.store.gateBlockedToast:'';
  paymentEligibilityReadFailed.value=!blocked&&blocks.includes('unavailable');
  if(blocked||rejected)error.value=blocked||t.value.store.purchaseEligibilityError;
  else if(error.value===t.value.store.purchaseEligibilityError)error.value='';
  return {ready:!blocked&&!rejected,blocked};
}
async function pay(orderJustRead = false){
  if (originalPaymentReadDenial.value) return;
  if(order.value?.paymentStatus==='PENDING'&&order.value.orderNo===props.externalOrderNo){
    emit('resume-external');return;
  }
  updateClock();if(paymentEntryChecking.value||paymentConfirming.value||leaving.value||!visible.value||!current()||!canPay.value)return;
  const network=props.topupNetwork;
  if(session.externalPaymentRefused){
    if(network)return;
    paymentSheetOpen.value=true;
    void confirmPayment();
    return;
  }
  paymentEntryChecking.value=true;
  const generation=readGeneration;
  const stillChecking=()=>readCurrent(generation)&&!props.leaveConfirmationOpen&&!leaving.value&&!nativeBackApproved;
  try{
    // Keep the original order amount. A current quote is not current purchase
    // permission: all original lines need fresh overall server decisions.
    const recovered=orderJustRead || await recover(false, undefined, false, true);
    if(!stillChecking())return;
    if(!recovered||!canPay.value)return;
    const expectedOrder=order.value;
    if(!expectedOrder)return;
    const originalCurrent=paymentEntryFence(expectedOrder);
    const entryCurrent=()=>stillChecking()&&originalCurrent();
    error.value='';activityConflict.value=false;
    const summary=expectedOrder.items?.map(item=>item.productName).join(', ')||t.value.store.coConfirmPurchase;
    const discovery=await discoverOrderPayment(account,expectedOrder.orderNo,summary,entryCurrent);
    if(!entryCurrent()||originalPaymentReadDenial.value)return;
    if(discovery==='active'){
      const payment=pendingOrderPayment(account,expectedOrder.orderNo,true);
      if(payment)void usePurchasePayment().resume(payment);
      return;
    }
    if(discovery==='unavailable'){error.value=flowCopy.value.queryFailed;return;}
    const trialSku=plainPromotionOrderProduct(expectedOrder);
    if(trialSku&&!freeTrial.canConfirmOrdinaryProduct(trialSku)){
      await freeTrial.refreshRemote(true);
      if(!entryCurrent()||!foregroundReadAllowed())return;
      if(freeTrial.authorityStatus==='ready'&&freeTrial.isOwnTrialDevice(trialSku)){
        trialConversionProduct.value=trialSku;
        return;
      }
      if(!freeTrial.canConfirmOrdinaryProduct(trialSku)){error.value=trialPurchaseCopy.value.coLoadFailed;return;}
    }
    let facts:OrderUsdtTopupRead|undefined;
    if(network){
      if(expectedOrder.orderNo!==props.orderNo||!expectedOrder.promotionQuoteId)return;
      try{facts=await purchasePaymentApi.orderTopup(expectedOrder.orderNo,network);}
      catch{if(entryCurrent())error.value=flowCopy.value.queryFailed;return;}
      if(!entryCurrent())return;
      if(!orderTopupPayable(facts)||hasUsdt(facts.shortfallUsdt)){
        if(facts.state==='PAID')await recover();
        else await navTo(orderTopupHref(expectedOrder.orderNo,network,expectedOrder.items?.map(item=>item.productName).join(', ')??''));
        return;
      }
    }
    const result=await checkPaymentEligibility(expectedOrder,entryCurrent);
    if(!entryCurrent())return;
    if(result?.ready&&canPay.value){
      if(facts&&(!await confirmOrderTopupPayment(facts.amountDueUsdt,paymentDialogOwner,{name:expectedOrder.items?.map(selectedItemName).join(' · ')||t.value.headerTitles.storeProduct,image:getProduct(expectedOrder.items?.[0]?.productNo??'')?.imageUrl})||!entryCurrent()))return;
      paymentSheetOpen.value=true;void confirmPayment(facts);
    }
    else if(result?.blocked&&canCancel.value){
      const cancel=await confirm({title:flowCopy.value.cannotPay,message:result.blocked,confirmLabel:p.value.cancelOrder,cancelLabel:p.value.keep,owner:paymentDialogOwner});
      if(cancel&&entryCurrent())await cancelOrder();
    }
  }catch(cause){if(stillChecking())showOperationError(cause);}
  finally{paymentEntryChecking.value=false;}
}
async function confirmPayment(topup?:OrderUsdtTopupRead){
  updateClock();if(!paymentSheetOpen.value||paymentConfirming.value||leaving.value||!visible.value||!current()||!canPay.value)return;
  const expectedOrder=order.value,generation=readGeneration,runtime=captureRuntimeRevision(),sessionRevision=sessionVault.revision();
  if(!expectedOrder)return;
  const {orderNo,amountUsdt}=expectedOrder;
  if(amountUsdt===undefined||!Number.isFinite(Number(amountUsdt)))return;
  const lines=orderItemSignature(expectedOrder.items),payBy=expectedOrder.payBy;
  const orderSourceCurrent = orderApi.captureListRead();
  const paymentCurrent=()=>readCurrent(generation)&&auth.isAuthenticated&&isCurrentRuntimeRevision(runtime)
    &&orderSourceCurrent()&&!originalReadDenied.value&&!originalPaymentReadDenial.value&&!recoveryReadFailed.value
    &&(sessionVault.revision()===sessionRevision||sessionVault.isRefreshContinuation(sessionRevision))
    &&order.value?.orderNo===orderNo&&order.value?.amountUsdt===amountUsdt&&orderItemSignature(order.value?.items)===lines&&order.value?.payBy===payBy
    &&order.value?.paymentStatus==='PENDING'&&payWindow.value===true&&!session.unknown&&(!topup||orderTopupPayable(topup));
  paymentConfirming.value=true;paymentSheetOpen.value=false;
  if (!topup && app.remoteWalletAccess.status === 'pending' && walletState.value !== 'loading') void refreshWallet(true, true);
  let rejection='',paymentDestination='',paymentReplace=false,topupChanged=false,deniedOrderTarget='';paymentLeaveApproved=false;
  try{
    await run(async()=>{
      const pending = session.record.pending;
      const walletOnly = session.retryOriginal && pending?.operation === 'payOrder' && pending.paymentMethod !== 'EXTERNAL';
      const orderItems = expectedOrder.items ?? [];
      // Older receipts may need a read to complete their display amounts. The PIN layer owns that recovery.
      const needsOrderLines = orderItems.some(item => itemSubtotal(item) === undefined);
      const readOrderLines = async () => {
        if (!paymentCurrent() || Date.now() < orders.lookupRetryNotBefore(orderNo)) return;
        const lookup = await orders.lookupRemoteOrder(orderNo);
        if (paymentCurrent() && lookup?.isCurrent()) return lookup.order?.lineItems;
      };
      const orderLines = needsOrderLines ? orders.getById(orderNo)?.lineItems : undefined;
      if (!paymentCurrent()) return;
      const lineAmounts = (rows: typeof orderLines) => orderItems.map(item =>
        rows?.find(line => line.sku === item.productNo && line.quantity === item.quantity)?.lineAmountUsdt);
      const amounts = lineAmounts(orderLines);
      const details = orderItems.map((item, index) => ({
        name: item.productName,
        quantity: item.quantity,
        amount: itemSubtotal(item) ?? amounts[index],
      }));
      const readDetailAmounts = details.some(item => item.amount === undefined)
        ? async () => lineAmounts(await readOrderLines()) : undefined;
      await executeSelectedPurchase({owner:paymentDialogOwner,amount:topup?.amountDueUsdt??amountUsdt,currency:'USDT',summary:expectedOrder.items?.map(item=>item.productName).join(', ')||t.value.store.coConfirmPurchase,precision:topup?'full':undefined,
        details,readDetailAmounts,detailAmountsRetryNotBefore:readDetailAmounts ? () => orders.lookupRetryNotBefore(orderNo) : undefined},
        async authorization=>{
          try{
            updateClock();if(!paymentCurrent())return;
            // Set before the command: a lost response confirmed later through the original key shows the same exact amount.
            const payment = session.pay(authorization);
            const key = session.record.pending?.key;
            topupPaid.value = topup && key ? { orderNo, key, amount: topup.amountDueUsdt } : null;
            await payment;
          }
          catch(cause){
            const failure=asApiError(cause);
            // The server answers a refusal with its code as the HTTP status; only a recorded outcome then decides the page.
            const refused=failure.kind==='business'||failure.kind==='http'&&failure.status===failure.code&&failure.status!<500;
            if(refused&&!failure.message.startsWith('PAYMENT_PASSWORD_'))rejection=failure.message;
            topupChanged=!!topup&&orderTopupPaymentChanged(cause);
            throw cause;
          }
        },
        paymentCurrent,{refusedPaymentKey:session.externalPaymentRefused?session.record.pending?.key:undefined,kind:'ORDER_PAY',payload:{orderNo},walletOnly,orderNo,deadlineAt:Date.parse(payBy!),
          navigate:(href,replace)=>{paymentDestination=href;paymentReplace=!!replace;paymentLeaveApproved=routeLeavesPurchase(href);},
          onOrderReadDenied: deniedOrderNo => { if (deniedOrderNo === orderNo) deniedOrderTarget = deniedOrderNo; },
          onTrialConversionRequired: () => {
            const productNo=expectedOrder.items?.[0]?.productNo;
            if(productNo&&readCurrent(generation))showTrialConversionRequired(productNo);
          },
          reorder:()=>{
            const fromOrdinaryBundle=props.fromBundle&&!openedOriginal&&!props.orderNo&&!props.activityId
              &&new Set(expectedOrder.items?.map(item=>item.productNo)).size>=2&&expectedOrder.rewards?.length===0;
            paymentDestination=fromOrdinaryBundle?promotionBundleHref():promotionStoreHref(props.activityId,props);
            paymentLeaveApproved=!!fromOrdinaryBundle;
            paymentReplace=false;
          },
          commandKey:()=>session.externalPaymentKey(),parseReceipt:async raw=>{await session.acceptExternalPayment(raw);}}, !!topup);
    });
    if(!readCurrent(generation)||paymentDestination||deniedOrderTarget)return;
    if(order.value?.paymentStatus==='PAID')await readActivation(undefined, true);
    else{
      const walletRefresh=refreshWallet();
      if(!rejection)return;
      await walletRefresh;
      const reason=error.value;
      const recovered=await recover();
      if(!recovered||!readCurrent(generation)||unknown.value)return;
      if(topupChanged&&props.topupNetwork){
        paymentDestination=orderTopupHref(orderNo,props.topupNetwork,expectedOrder.items?.map(item=>item.productName).join(', ')??'');
        return;
      }
      if(!canCancel.value)return;
      const cancel=await confirm({title:flowCopy.value.cannotPay,message:reason||p.value.disabledNote,confirmLabel:p.value.cancelOrder,cancelLabel:p.value.keep,owner:paymentDialogOwner});
      if(cancel&&readCurrent(generation))await cancelOrder();
    }
  }finally{
    paymentConfirming.value=false;
    // A refusal invalidates the old read generation. The owning account and original order still own this exit.
    if (deniedOrderTarget && current() && visible.value && originalOrderNo.value === deniedOrderTarget) {
      const orderNo = deniedOrderTarget;
      deniedOrderTarget = '';
      paymentLeaveApproved = true;
      await replaceWithOrder(`/pages/store/order-detail?id=${encodeURIComponent(orderNo)}`);
    } else if(paymentDestination&&readCurrent(generation)) {
      await (paymentReplace?replaceWithOrder:navTo)(paymentDestination);
    }
  }
}
let recoveryReadGeneration=-1;
let lookupLimitedOrderNo: string | undefined;
let recoveryDispatched = false;
const orderLookupRetryAt = () => {
  const target = lookupLimitedOrderNo ?? originalOrderNo.value;
  return target ? promotionApi.orderLookupRetryNotBefore(target) : 0;
};
const originalReadRetryNotBefore = () => Math.max(commandRetryNotBefore(), orderLookupRetryAt());
function recover(foreground=false, firstPage?: RemoteOrderFirstPage, allowDeniedCommand = false, requireCurrentOrder = false):Promise<boolean>{
  if(!current()||!visible.value||busy.value||shouldRestoreRoutedOrder.value
    || originalOrderNo.value && orders.remoteListDenied || originalCommandDenied.value && !allowDeniedCommand)return Promise.resolve(false);
  if (Date.now() < originalReadRetryNotBefore()) {
    if (props.orderNo && !session.record.order && !session.record.pending) recoveryReadFailed.value = true;
    return Promise.resolve(false);
  }
  if(recoveryRead.value){
    // Back can arrive while the foreground read is checking this same order.
    if(recoveryReadGeneration===readGeneration)return recoveryRead.value;
    // A read from before the page was hidden cannot answer for this visit: read again once it ends.
    return recoveryRead.value.then(()=>recover(foreground, firstPage, allowDeniedCommand, requireCurrentOrder));
  }
  if(session.busy)return Promise.resolve(false);
  recoveryReadGeneration=readGeneration;
  recoveryDispatched = false;
  recoveryRead.value=readCheckout(foreground, firstPage, requireCurrentOrder, allowDeniedCommand).finally(()=>{recoveryRead.value=null;});
  return recoveryRead.value;
}
async function readCheckout(foreground=false, firstPage?: RemoteOrderFirstPage, requireCurrentOrder = false, allowDeniedCommand = false):Promise<boolean>{
  const generation=readGeneration;
  recoveryGeneration=generation;
  recoverDeniedCommand = allowDeniedCommand;
  const operation=session.record.pending?.operation;
  const recoveringCreation=operation==='createOrder'||operation==='createBundle';
  const routedOrderToRead = !session.record.order && !session.record.pending ? props.orderNo : undefined;
  const clockOnly=!requireCurrentOrder&&order.value?.paymentStatus==='PENDING'&&payWindow.value===null&&session.confirmed
    &&!session.record.pending&&!unknown.value&&!recoveryReadFailed.value;
  try{
    recoveryDispatched = !clockOnly;
    if(routedOrderToRead){
      const receipt=await promotionApi.findOrder(routedOrderToRead);
      if(!readCurrent(generation))return false;
      if(!receipt)throw new Error('ORIGINAL_ORDER_NOT_FOUND');
      session.resume(receipt);
      error.value='';
    }else if(!clockOnly)await session.recover();
    if(!readCurrent(generation))return false;
    if(recoveringCreation&&session.confirmed&&!session.record.pending&&session.record.order){
      error.value='';activityConflict.value=false;
    }else if(recoveryReadFailed.value&&error.value===flowCopy.value.queryFailed)error.value='';
    recoveryReadFailed.value=false;
    lookupLimitedOrderNo = undefined;
    if (session.record.order?.paymentStatus !== 'PAID' && session.confirmed) orderReadDenial.value = undefined;
    revision.value++;
    if(shouldRestoreRoutedOrder.value)return false;
    if(reopenPaidOnEntry.value){
      if(!session.confirmed||session.record.pending)return false;
      if(order.value?.paymentStatus==='PAID'&&canStartNew.value){
        await reopenConfirmedPaidCheckout();
        return current()&&visible.value&&!unknown.value;
      }
      reopenPaidOnEntry.value=false;
    }
    const reward=order.value?.rewards?.[0];
    if(reward&&(promotion.value?.activityId!==reward.activityId||promotion.value.version!==reward.version))
      readCheckoutPromotion(reward.activityId,generation,reward.version);
    const unpaidOrderEnded = order.value?.paymentStatus === 'EXPIRED' || order.value?.paymentStatus === 'CANCELLED';
    // If recovery was part of Back, let that navigation finish.
    if (!foreground && openedOriginal && !props.orderNo && !leaving.value && session.confirmed && !session.record.pending && unpaidOrderEnded) {
      return await navReplace(promotionCheckoutHref(props.items, props.activityId, props));
    }
    const reopenPurchase = ordinaryMultiItemEntry && canStartNew.value && !session.record.quote?.activityId
      && !order.value?.rewards?.length && unpaidOrderEnded;
    if (!foreground && reopenPurchase) {
      // The replacement quote has its own read generation.
      recoveryGeneration=null;
      void refreshWallet(true);
      await startNewPurchase();
      return current()&&visible.value&&!unknown.value;
    }
    await loadOrderClock(clockOnly ? () => { recoveryDispatched = true; } : undefined);
    if(!readCurrent(generation))return false;
    if(order.value?.paymentStatus==='PAID')await readActivation(firstPage);
    else if(!clockOnly&&(!foreground||routedOrderToRead))void refreshWallet(true,true);
    return readCurrent(generation)&&!unknown.value;
  }catch(cause){
    if(readCurrent(generation)){
      if (cause instanceof PromotionOrderReadLimited) {
        lookupLimitedOrderNo = cause.orderNo;
        recoveryDispatched = cause.dispatched;
      }
      const missingRoutedOrder = routedOrderToRead && !session.record.order;
      if(missingRoutedOrder&&!isTransientReadFailure(cause)&&!(cause instanceof PromotionOrderReadLimited))error.value=p.value.error;
      recoveryReadFailed.value=!missingRoutedOrder||isTransientReadFailure(cause)
        ||(cause instanceof ApiError&&cause.kind==='protocol');
    }
    if (current() && visible.value) revision.value++;
    return false;
  }
  finally{recoveryGeneration=null;recoverDeniedCommand=false;}
}
const conversations=useConversations();
function contactResultSupport(){
  // While the order's data is refused (B07) the receipt still names the order, so support stays reachable.
  const orderNo=resultOrderNo.value;if(!orderNo)return;
  void openOrderAdvisorChat(conversations, orderNo, () => current() && visible.value);
}
async function readActivation(firstPage?: RemoteOrderFirstPage, fresh = false){
  const orderNo = confirmedPaidReceipt.value?.orderNo ?? (order.value?.paymentStatus === 'PAID' ? order.value.orderNo : undefined);
  if(!orderNo||!current()||!visible.value||orders.remoteListDenied||resultReading.value)return;
  const generation=++resultGeneration;
  const valid=()=>current()&&visible.value&&generation===resultGeneration&&originalOrderNo.value===orderNo;
  resultReading.value=true;
  try{
    if(!firstPage&&catalogRefresh)await catalogRefresh;
    if(!valid())return;
    // The order determines fulfillment. Refresh the wallet and fleet independently.
    const walletRead = refreshWallet(true,true);
    const lookup=await orders.lookupRemoteOrder(orderNo, { firstPage, fresh });
    if(!valid())return;
    const canonical=lookup?.order;
    if(!lookup?.isCurrent()||!canonical||canonical.id!==orderNo)throw new Error('ACTIVATION_READBACK_UNAVAILABLE');
    if(canonical.status==='refunded'){
      session.applyRefundReadback(orderNo);
      reopenPaidOnEntry.value=false;
      revision.value++;
    }else if(canonical.status==='provisioning_failed')resultState.value='failed';
    else if(canonical.status==='activated'||canonical.status==='inventory')resultState.value=canonical.status;
    else if(['paid','provisioning'].includes(canonical.status))resultState.value='processing';
    else throw new Error('ACTIVATION_READBACK_UNCONFIRMED');
    resultError.value='';
    orderReadDenial.value = undefined;
    recoveryReadFailed.value = false;
    if (reopenPaidOnEntry.value && commerceOrderIsPaid(canonical)) {
      session.confirmPaidReadback(orderNo);
      revision.value++;
      if (canStartNew.value) await reopenConfirmedPaidCheckout(walletRead);
    }
  }catch{
    if(valid()){
      if(!resultSettled.value){
        resultState.value='error';
        resultError.value=t.value.orders.walletPaymentConfirmedRefreshPending;
      }
    }
  }
  finally{if(generation===resultGeneration)resultReading.value=false;}
}
const purchaseReadBusy=()=>loading.value||busy.value||session.busy||!!recoveryRead.value||resultReading.value
  ||deniedReloadBusy.value
  ||paymentConfirming.value||paymentEntryChecking.value||paymentEligibilityRecoveryBusy.value
  ||paymentSheetOpen.value||leaving.value||voucherLoading.value;
const clockPending = () => order.value?.paymentStatus === 'PENDING' && payWindow.value === null;
const checkoutRetryNotBefore = () => Math.max(originalReadRetryNotBefore(),
  clockPending() ? app.fleetRetryNotBefore() : 0);
useAutoRecovery({
  failed:()=>current()&&visible.value&&auth.isAuthenticated&&!originalReadDenied.value&&!purchaseReadBusy()&&paymentEligibilityReadFailed.value
    &&session.confirmed&&!unknown.value&&order.value?.paymentStatus==='PENDING'&&payWindow.value===true,
  retry:async()=>{
    const expected=order.value;
    if(!expected)return;
    paymentEligibilityRecoveryBusy.value=true;
    try{await checkPaymentEligibility(expected,paymentEntryFence(expected));}
    finally{paymentEligibilityRecoveryBusy.value=false;}
  },
  retryNotBefore:()=>Math.max(0,...(order.value?.items??[]).map(item=>purchaseEligibilityApi.readCooldownUntil(item.productNo))),
  repeatMs:30_000,
  repeatWhile:()=>!hasVisiblePullRefresh(),
});
useAutoRecovery({
  failed:()=>current()&&visible.value&&auth.isAuthenticated&&!originalReadDenied.value&&!purchaseReadBusy()&&!session.retryOriginal
    &&(unknown.value || !resultOrderNo.value) && (unknown.value||recoveryReadFailed.value||!!order.value&&!session.confirmed
      || order.value?.paymentStatus === 'PENDING' && (payWindow.value === false
        || clockPending() && app.remoteWalletAccess.status !== 'denied')),
  retry: async () => {
    if (!foregroundReadAllowed() || originalReadDenied.value || Date.now() < checkoutRetryNotBefore()) return false;
    const generation = readGeneration;
    await recover();
    return readCurrent(generation) && recoveryDispatched;
  },
  retryNotBefore: checkoutRetryNotBefore,
  eventRead: true,
  repeatMs:15_000,
});
useAutoRecovery({
  failed:()=>current()&&visible.value&&auth.isAuthenticated&&!orders.remoteListDenied&&!purchaseReadBusy()
    &&!props.capacityPaidReceipt&&Boolean(resultOrderNo.value)&&Boolean(orderReadDenial.value || ['processing','error'].includes(resultState.value)),
  retry:()=>readActivation(),
  retryNotBefore: () => originalOrderNo.value ? orders.lookupRetryNotBefore(originalOrderNo.value) : 0,
  repeatMs:15_000,
});
async function startNewPurchase(){if(!canStartNew.value||props.orderNo||openedOriginal)return;session.startNewPurchase();voucherId.value=props.voucherId?.trim()||null;revision.value++;await loadQuote();}
async function reopenConfirmedPaidCheckout(walletRead?: Promise<void>) {
  // The new quote has its own read generation.
  recoveryGeneration = null;
  if (!walletRead) void refreshWallet(true);
  await startNewPurchase();
  reopenPaidOnEntry.value = false;
}
async function cancelOrder(explicitLeave=false):Promise<boolean|'payment-in-progress'>{
  if(!canCancel.value||!current()||!visible.value)return false;
  const original=order.value!.orderNo;
  const summary=order.value!.items?.map(selectedItemName).join(', ')||t.value.store.coConfirmPurchase;
  let verified=false,paymentInProgress=false;
  await run(async()=>{
    try{await session.cancel();}
    catch(cause){
      if(!isApiRefusal(cause,409,'ORDER_EXTERNAL_PAYMENT_IN_PROGRESS'))throw cause;
      paymentInProgress=true;
      if(current()&&visible.value)await session.readAfterExternalPaymentRefusal(original).catch(()=>undefined);
      return;
    }
    finally{
      if(!paymentInProgress&&current()){
        // A late payment may win the server's order lock. Read the original outcome even after a lost/409 cancel response.
        if(!explicitLeave||session.record.pending?.operation==='cancelOrder')await session.recover();
        verified=true;
      }
    }
  });
  if(current()&&visible.value&&!unknown.value&&order.value?.paymentStatus==='PAID'){error.value='';await readActivation();return false;}
  if(paymentInProgress&&current()&&visible.value){
    error.value='';emit('cancel-blocked',original,summary);return 'payment-in-progress';
  }
  const cancelled=verified&&current()&&visible.value&&order.value?.orderNo===original&&!unknown.value&&['CANCELLED','EXPIRED'].includes(order.value.paymentStatus);
  if(!cancelled&&current())error.value=flowCopy.value.cancelFailed;
  return cancelled;
}
function viewOrder(){const orderNo=order.value?.orderNo??props.capacityPaidReceipt?.orderNo;if(orderNo)void navTo('/pages/store/order-detail?id='+encodeURIComponent(orderNo));}
// Open the warehouse on a fresh stack: back returns to Me, never to this finished result.
function viewDevices(){if(current()&&visible.value&&order.value?.paymentStatus==='PAID')void navReset('/pages/me/devices');}
function openWalletTopup(){paymentSheetOpen.value=false;void navTo('/pages/me/wallet-topup');}
function signIn(){void navTo('/pages/login/login?return='+encodeURIComponent(promotionCheckoutHref(selection.value,props.activityId,props)));}
let disposeGuard:(()=>void)|null=null;
function registerCheckoutGuards() {
  const releaseLeave = registerCheckoutLeaveGuard(allowAuxiliaryNavigation);
  const releasePull = registerPageRecovery({
    failed: () => current() && visible.value && originalReadDenied.value,
    pending: () => deniedReloadBusy.value,
    retry: reloadDeniedOrder,
    quiet: () => false,
  });
  const releaseVoucherPull = registerPageRecovery({
    failed: () => current() && visible.value && voucherSourceRequired() && !!voucher.remoteDenial,
    pending: () => false, retry: recoverDeniedVoucher, quiet: () => false,
  });
  const releasePaymentPull = registerPageRecovery({
    failed: () => current() && visible.value && !!originalPaymentReadDenial.value,
    pending: () => false, retry: recoverDeniedExternalPayment, quiet: () => false,
  });
  const releaseQuotePull = registerPageRecovery({
    failed: () => visible.value && current() && !session.record.order && !session.record.pending && quoteSourceDenied(),
    pending: () => quoteRead.value !== null,
    retry: async () => { await loadQuote(false, true, false, true); return !quoteSourceDenied(); },
    quiet: () => false,
  });
  return () => { releaseLeave(); releasePull(); releaseVoucherPull(); releasePaymentPull(); releaseQuotePull(); };
}
// A leave the user confirmed inside the payment flow keeps the order for later; it is not a checkout cancel.
let paymentLeaveApproved=false;
const backDisabled=computed(()=>writeBusy.value||paymentConfirming.value||leaving.value);
function canConfirmLeave():boolean{
  return current()&&visible.value&&!originalReadDenied.value&&!backDisabled.value&&session.confirmed&&!session.unknown&&!recoveryReadFailed.value
    &&!session.record.pending&&order.value?.paymentStatus==='PENDING'&&!externalPaying.value;
}
async function requestLeave(intent:'back'|'route'|'cancel'):Promise<boolean>{
  const explicitCancel=intent==='cancel';
  if(nativeBackApproved||paymentLeaveApproved)return true;
  if(order.value?.paymentStatus==='PAID')return !explicitCancel&&current()&&visible.value;
  if(originalReadDenied.value)return !explicitCancel&&current()&&visible.value;
  if(!current()||!visible.value||backDisabled.value)return false;
  if(externalPaying.value)return !explicitCancel;
  const pending=session.record.pending;
  // A back can reconcile a cancellation the user already requested. All other commands stay with the order.
  if(!explicitCancel&&pending?.operation!=='cancelOrder')return true;
  leaving.value=true;paymentSheetOpen.value=false;
  try{
    const recovered=await recover();
    if(!recovered||!current()||unknown.value||session.record.pending&&!session.retryOriginal&&!session.externalPaymentRefused){if(current()&&visible.value)error.value=t.value.orders.resultReadback;return false;}
    const original=session.record.order;
    if(!original)return !session.record.pending;
    if(explicitCancel&&original.paymentStatus==='PAID')return false;
    if(original.paymentStatus!=='PENDING')return true;
    if(!explicitCancel&&session.record.pending?.key!==pending?.key)return true;
    // Missing trusted time cannot turn an unresolved original order into a
    // successful cancellation. Keep it visible until a read settles it.
    if(payWindow.value===null){error.value=p.value.unknown;return false;}
    if(explicitCancel&&(session.record.pending||externalPaying.value))return false;
    const cancelled=await cancelOrder(explicitCancel);
    if(cancelled==='payment-in-progress')return false;
    if(!cancelled&&current()&&visible.value&&session.record.order?.paymentStatus!=='PAID'&&!error.value)error.value=t.value.orders.resultReadback;
    return cancelled;
  }finally{leaving.value=false;}
}
function allowAuxiliaryNavigation():Promise<boolean>{
  // Recharge and legal links are auxiliary navigation, not checkout cancel.
  return Promise.resolve(order.value?.paymentStatus==='PAID' || !writeBusy.value&&!paymentConfirming.value&&!leaving.value);
}
function routeLeavesPurchase(path:string):boolean{
  return /\/(?:pages\/)?store(?:\/store|\/detail|\/bundle)?(?:\?|$)/.test(path);
}
// #ifdef H5
onBeforeRouteLeave(to=>routeLeavesPurchase(to.path)?requestLeave('route'):allowAuxiliaryNavigation());
// #endif
let nativeBackApproved=false;
function approveBack(){nativeBackApproved=true;}
function cancelForLeave(){return canConfirmLeave()?requestLeave('cancel'):Promise.resolve(false);}
function back():boolean{
  if(nativeBackApproved){nativeBackApproved=false;return false;}
  void requestLeave('back').then(ok=>{if(ok&&current()){nativeBackApproved=true;navBack('/store');}});
  return true;
}
let foregroundPaymentSignature:string|undefined;
function pauseBrowserTab(){
  if(walletTimer){clearInterval(walletTimer);walletTimer=undefined;}
  paymentSheetOpen.value=false;termsOpen.value=false;voucherOpen.value=false;
  useUI().clearConfirmsBy(paymentDialogOwner);
}
function resumeBrowserTab(){if(current()&&visible.value)startWalletTimer();}
watch(() => orders.remoteListDenial, denial => {
  if (!denial || !originalOrderNo.value) return;
  orderReadDenial.value = denial;
  recoveryReadFailed.value = true;
  readGeneration++;
  paymentSheetOpen.value = false;
  useUI().clearConfirmsBy(paymentDialogOwner);
}, { immediate: true, flush: "sync" });
// The refusal replaces the checkout (as the order list, I02): focus that sat on a control it removed or disabled, or already
// on the page body, moves to the refused result (03 §3.5 焦点); focus on a control still there and usable, or in a dialog, stays.
// Once a read clears the refusal, focus that sat in the refused result (its 重新加载) goes with it: it lands on the restored
// checkout's title, or its bottom-bar action, when that has drawn (03 §3.4 成功, §3.5). Focus the user moved elsewhere stays.
watch(() => !confirmedPaidReceipt.value && originalReadDenied.value, (shown, was) => {
  if (typeof document === "undefined") return;
  if (!shown && was) {
    const result = document.getElementById("promotion-denied-result")?.closest(".nx-empty");
    if (result?.contains(document.activeElement)) landFocusOnPage(() => current() && visible.value && !originalReadDenied.value
      && !deniedReloadBusy.value && !loading.value);
    return;
  }
  if (!shown || was) return;
  const focused = document.activeElement;
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('[role="dialog"],[role="alertdialog"],[aria-modal="true"]')) return;
    if (active && active !== document.body && active !== focused) return;
    const kept = focused instanceof HTMLElement && focused !== document.body && focused.isConnected
      && !focused.closest('[aria-disabled="true"],[disabled]');
    // The checkout leaves over the next renders; follow until that control is gone (or focus moved on), up to ~1s.
    if (kept && active === focused) { if (++tries < 20) setTimeout(land, 50); return; }
    document.getElementById("promotion-denied-result")?.focus({ preventScroll: true });
  };
  void nextTick(land);
}, { flush: "sync" });
function recoverDeniedExternalPayment(): Promise<boolean> {
  const orderNo = originalOrderNo.value;
  if (!orderNo || !originalPaymentReadDenial.value) return Promise.resolve(true);
  const generation = readGeneration;
  const stillOriginal = () => readCurrent(generation) && originalOrderNo.value === orderNo;
  const summary = order.value?.items?.map(item=>item.productName).join(', ') || t.value.store.coConfirmPurchase;
  return recoverOrderPaymentRead(account, orderNo, summary, stillOriginal);
}
function reloadDeniedOrder(): Promise<boolean> {
  if (deniedReload.value) return deniedReload.value;
  const target = orderRecoveryTarget.value;
  const generation = readGeneration;
  if (!target || !originalReadDenied.value || !readCurrent(generation) || !foregroundReadAllowed()
    || Date.now() < Math.max(commandRetryNotBefore(), originalOrderNo.value ? orders.listRetryNotBefore() : 0)) return Promise.resolve(false);
  const needsOrderPermission = !!originalOrderNo.value && !!(orders.remoteListDenied || orderReadDenial.value);
  const permission = needsOrderPermission ? orders.refreshRemote({ recoverDenied: true }) : Promise.resolve(undefined);
  const read = permission.then(async first => {
    if ((needsOrderPermission && !first?.isCurrent()) || !readCurrent(generation) || orderRecoveryTarget.value !== target) return false;
    if (!session.record.pending && order.value?.paymentStatus === 'PAID') await readActivation(first ?? undefined);
    else await recover(true, first ?? undefined, true, true);
    return current() && visible.value && !originalReadDenied.value;
  }).catch(() => false).finally(() => { deniedReload.value = null; });
  deniedReload.value = read;
  return read;
}
function refreshForegroundReview():boolean{
  if(!current()||!visible.value||!auth.isAuthenticated||purchaseReadBusy())return false;
  try{
    const changed=session.restoreForegroundRecovery();
    if (changed) revision.value++;
    if (originalReadDenied.value) return false;
    const signature=order.value?JSON.stringify(unfinishedOrderPayment(order.value.orderNo)??null):undefined;
    const paymentChanged=signature!==foregroundPaymentSignature;
    foregroundPaymentSignature=signature;
    if(changed||paymentChanged){
      if(!changed)revision.value++;
      if(session.record.pending||session.record.order)void recover(true);
      return true;
    }
    if(props.orderNo&&recoveryReadFailed.value&&!session.record.order)void recover(true);
    if(session.record.pending||session.record.order||props.orderNo)return true;
    // The checkout host automatically reads any original command found here.
    if(!recoverKeepBeforeNewPurchase())void loadQuote(true,true,false,true);
  }catch{recoveryReadFailed.value=true;}
  return true;
}
function hide(){
  pauseBrowserTab();
  visible.value=false;quotePresentation.value=null;readGeneration++;walletGeneration++;resultGeneration++;resultReading.value=false;paymentSheetOpen.value=false;walletState.value='idle';refreshOnIdle=false;termsOpen.value=false;voucherOpen.value=false;promotion.value=null;promotionReceivedAt=null;
  quoteRead.value=null;
  useUI().clearConfirmsBy(paymentDialogOwner);
  if(current()&&!session.record.pending&&!session.record.order){
    freshQuoteReady.value=false;receivedAt=null;quoteFresh.value=false;
    try{if(session.record.quote)session.invalidateQuote();}catch{error.value=p.value.errorNote;}
    revision.value++;
  }
  disposeGuard?.();disposeGuard=null;
}
function show(){
  const returning=!visible.value;
  const recheckCapacity=!visible.value&&quoteBlock.value==='capacity';
  visible.value=true;nativeBackApproved=false;paymentLeaveApproved=false;if(!current())return;
  startWalletTimer();
  if(!disposeGuard)disposeGuard=registerCheckoutGuards();
  if(returning)void recoverDeniedExternalPayment();
  if(busy.value){refreshOnIdle=true;return;}
  if(originalReadDenied.value)void reloadDeniedOrder();
  else if(session.record.pending||session.record.order||(props.orderNo&&auth.isAuthenticated))void recover();
  else if(!props.orderNo){
    void refreshWallet(true);
    if(voucher.remoteDenial)void recoverDeniedVoucher();
    else if(!quoteBlock.value||recheckCapacity||quoteSourceDenied())void loadQuote(recheckCapacity,false,false,true);
  }
}
watch(busy,value=>{if(!value&&refreshOnIdle){refreshOnIdle=false;if(visible.value&&current())show();}});
// F02: when the tray already says why 继续支付 waits (continueAfterRefresh), the same failed read is not reported again at the top.
const queryFailedInTray = computed(() => error.value === flowCopy.value.queryFailed && footer.value?.note === flowCopy.value.continueAfterRefresh);
const footer = computed(() => {
  if (originalReadDenied.value || coldOriginalReadFailed.value || loading.value || reopenPaidOnEntry.value || !auth.isAuthenticated || unknown.value || externalPaying.value || keepRecoveryTarget.value || (!order.value&&!liteSelectionAllowed.value&&!session.retryOriginal)) return null;
  const rawAmount = order.value?.amountUsdt ?? displayQuote.value?.amountUsdt;
  const currency='USD' as const,amount=formatCheckoutReviewAmount(rawAmount,currency,{unit:true}),amountValue=rawAmount;
  const trialSku=trialConversionProduct.value;
  if(trialSku&&(!order.value||order.value.paymentStatus==='PENDING')&&!originalPaymentReadDenial.value
      &&freeTrial.authorityStatus==='ready'&&freeTrial.isOwnTrialDevice(trialSku)){
    return { amount, amountValue, currency, amountless:true, label:t.value.store.buyWithTrialCredit,
      disabled:busy.value||leaving.value||paymentConfirming.value||paymentEntryChecking.value,
      action:()=>navTo(trialConversionReviewHref(trialSku)),note:order.value?trialPurchaseCopy.value.coOwnTrialOrder:undefined };
  }
  // A failed original-order read keeps 继续支付 disabled until the status is confirmed (R2/R3 例外): its reason above it (03 §3.1).
  if (order.value?.paymentStatus === 'PENDING') return { amount, amountValue, currency, label: t.value.orders.paymentInProgressContinue, disabled: rawAmount==null||!canPay.value||leaving.value||paymentConfirming.value||paymentEntryChecking.value, action: () => pay(),
    note: recoveryReadFailed.value ? flowCopy.value.continueAfterRefresh
      // The original payment's read was refused (F01, R4): the refusal is why 继续支付 is grey (03 §3.1).
      : originalPaymentReadDenial.value ? geoPolicyUserMessage(originalPaymentReadDenial.value.cause, t.value.geoPolicy) || t.value.rewards.readDenied : undefined };
  if (!order.value && createBlock.value) {
    const block=createBlock.value;
    return { amount, amountValue, currency, disabled:busy.value||leaving.value,
      label:block==='capacity'?t.value.myDevices.inventoryTitle:t.value.store.coBrowseOtherDevices,
      action:()=>navTo(block==='capacity'?'/pages/me/devices':'/store'),
      note:block==='promotionIneligible'?landingCopy(locale.code).ineligibleGift
        :block==='promotionUnavailable'?p.value.disabled:checkoutQuoteBlockCopy(block,t.value) };
  }
  if (!order.value && quoteBlock.value === 'capacity') return { amount, amountValue, currency,
    label: t.value.myDevices.inventoryTitle, disabled: !visible.value||leaving.value,
    action: () => navTo('/pages/me/devices'), note: checkoutQuoteBlockCopy(quoteBlock.value,t.value) };
  if (!order.value) return { amount, amountValue, currency, label: p.value.confirmOrder, disabled: rawAmount==null||!canCreate.value||leaving.value, action: createOrder,
    // A voucher read that failed or was refused says so; it is not a purchase-eligibility check (a2 V04).
    note: voucherQuoteBlocked.value && voucher.remoteStatus === 'error' ? voucher.remoteDenial
        ? geoPolicyUserMessage(voucher.remoteDenial, t.value.geoPolicy) || t.value.voucher.deniedNote : t.value.voucher.loadRetrying
      : quoteSourceDenied() ? geoPolicyUserMessage(quoteSource.value.cause, t.value.geoPolicy) || t.value.rewards.readDenied
      : checkoutQuoteBlockCopy(quoteBlock.value,t.value) };
  // Original order refunded, cancelled or expired: 再买一单 is the page's main action, so it sits in the bottom bar (04 §4.0)
  // as a lone floating button; the old order's amount is not this purchase's total, so the bar shows no amount.
  if (order.value.paymentStatus !== 'PAID' && !openedOriginal && !props.orderNo && props.items.length && canStartNew.value)
    return { amount, amountValue, currency, amountless: true, label: props.items.length>1 ? flowCopy.value.buyBundleAgain : p.value.buyAgain, disabled: busy.value||leaving.value, action: startNewPurchase };
  return null;
});
// The tray's note above its button (04 §4.0): one line, the most pressing of the page's notices (decision ⑦): cannot buy or
// quote expired > terms missing > goes to inventory > quote warning. Each keeps the condition it had on the page.
const trayNotice=computed(()=>{
  if(trialConversionProduct.value){
    return freeTrial.authorityStatus==='error' ? trialPurchaseCopy.value.coLoadFailed : '';
  }
  const current=quote.value;
  if(auth.isAuthenticated&&!order.value&&!unknown.value&&current){
    if(current.eligibility!=='ELIGIBLE')return p.value.disabledNote;
    if(!quoteFresh.value)return p.value.quoteExpired;
    if(!completeTerms.value)return p.value.termsMissing;
  }
  if(inventoryNotice.value)return inventoryNotice.value;
  const warning=displayQuote.value?.warnings[0];
  return warning?localized(warning,locale.code):'';
});
// The page title says 待支付 while the original order waits for payment (board CkPend).
const orderPending=computed(()=>!originalReadDenied.value&&order.value?.paymentStatus==='PENDING');
const externalPaying=computed(()=>{
  void revision.value;
  const original=order.value,pending=session.record.pending;
  return original?.paymentStatus==='PENDING'&&(original.orderNo===props.externalOrderNo
    ||pending?.operation==='payOrder'&&pending.paymentMethod==='EXTERNAL'&&!session.externalPaymentRefused
    ||!!unfinishedOrderPayment(original.orderNo));
});
// The quote carries a policy version but no tier rate.
const bundleTierPct=null;
const discountSource=computed(()=>order.value?.discountUsdt!==undefined&&order.value?.promotionDiscountUsdt!==undefined
  ?order.value:order.value?receiptQuote.value:displayQuote.value);
const bundleDiscount=computed(()=>attributedBundleDiscount(new Set(items.value.map(item=>item.productNo)).size,
  discountSource.value?.discountUsdt,discountSource.value?.promotionDiscountUsdt));
const bundleDiscountOnly=computed(()=>bundleDiscount.value!==undefined&&Number(discountSource.value?.promotionDiscountUsdt)===0);
// Result stage: every model of a bundle on the one base; one model keeps productImage.
// A receipt read back after payment can carry no image: the catalog image of the same model stands in.
const resultImages=computed(()=>items.value.length>1?items.value.map(item=>getProduct(item.productNo)?.imageUrl).filter((src):src is string=>!!src):undefined);
const resultVisible = computed(() => Boolean(resultOrderNo.value && (confirmedPaidReceipt.value || !reopenPaidOnEntry.value)));
const resultView=ref<InstanceType<typeof CheckoutResult>|null>(null);
// 再买一台 waits for a settled result (PRD purchase payment, line 49); the page puts it in the bar beside 查看设备. A failure
// offers support instead, and a delivery to inventory has only its own two exits (替换一台在线设备, 稍后再说).
const resultBuyAgain=computed(()=>!openedOriginal&&!props.orderNo&&props.items.length>0&&canStartNew.value&&resultState.value==='activated');
defineExpose({originalReadDenied, originalPaymentReadDenial, reloadDeniedOrder, deniedReloadBusy, deniedReloadCooling, coldOriginalReadFailed, coldOriginalReloadBusy, coldOriginalReloadCooling, coldOriginalReloadRetryNotBefore, reloadColdOriginal, voucherAmountFromLastRead, originalAmountFromLastRead, voucherDenialMessage, back,approveBack,canConfirmLeave,cancelForLeave,hide,show,footer,trayNotice,orderPending,resultView,resultBuyAgain,startNewPurchase,hasDevicePolicy,hasRewardTerms,backDisabled,resultVisible,pauseBrowserTab,resumeBrowserTab,refreshForegroundReview,keepRecoveryTarget,keepRecovery,keepRecoveryOperation,keepRecoveryProduct,keepRecoveryReadError,resolvingOriginalCapacity,resumeAfterCapacityRecovery,keepResumeAllowed,openKeepResume});
function startWalletTimer(){
  if(walletTimer)return;
  walletTimer=setInterval(()=>{
    if(!visible.value||!current())return;
    if(walletState.value!=='loading')void refreshWallet(true, true);
    if(loading.value||busy.value||paymentConfirming.value||paymentSheetOpen.value||leaving.value||termsOpen.value||voucherOpen.value||voucherLoading.value)return;
    if(Date.now()-foregroundQuoteAt>=30_000&&!createBlock.value&&!quoteBlock.value&&!session.record.order&&!session.record.pending&&!voucherQuoteBlocked.value)void loadQuote();
  },30000);
}
onMounted(async()=>{
  disposeGuard??=registerCheckoutGuards();timer=setInterval(updateClock,1000);
  startWalletTimer();
  // Catalog and current campaign visibility cannot block an original order or
  // command receipt. Historical rewards always come from that receipt.
  if(auth.isAuthenticated)catalogRefresh=refreshProductCatalog(true).catch(()=>false);
  try {
    if(auth.isAuthenticated){
      if(originalReadDenied.value)await reloadDeniedOrder();
      else if(props.orderNo||session.record.pending||session.record.order)await recover();
      else {
        void refreshWallet(true);
        await (voucher.remoteDenial ? recoverDeniedVoucher() : loadQuote());
      }
    }
  }catch{if(current())error.value=p.value.error;}finally{if(current())loading.value=false;}
});
let topupPayRequested=false;
watch([canPay, loading], ([ready, pending])=>{
  if(!ready||pending||!props.topupNetwork||topupPayRequested)return;
  topupPayRequested=true;
  void pay();
});
onBeforeUnmount(()=>{hide();alive=false;stopReleaseWatch();if(timer)clearInterval(timer);if(walletTimer)clearInterval(walletTimer);});
</script>
<style src="./promotion.css"></style>

<style scoped>
.checkout-fees-retained, .checkout-wallet-note { display:flex; align-items:flex-start; gap:8px; margin-top:8px; color:var(--v5-warning-ink); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-fees-retained > .nx-retained__icon, .checkout-wallet-note > .nx-retained__icon { flex:none; margin-top:2px; }
.checkout-wallet-note--denied { display:block; color:var(--v5-ink-3); }
.promotion-main { padding-bottom:140px; }
/* The whole-page refused result has no tray below it: no tray foot, so it centres between the header and the screen bottom. */
.promotion-main:has(> .nx-empty--page) { padding-bottom:0; }
/* The purchase result fills the screen itself (CheckoutResult), so the wrapper adds no height or foot of its own. */
.promotion-main--result { box-sizing:border-box; }
/* Original purchase state: title in the main ink, order line and note in the description role (01 §1.1.1 pairing 2, 10.1); no query button (03 §3.5.2). */
.checkout-keep-recovery { display:flex; align-items:flex-start; gap:var(--v5-space-2); }
.checkout-keep-recovery__icon { flex:none; margin-top:1px; color:var(--v5-warning-ink); }
.checkout-keep-recovery text { display:block; color:var(--v5-ink-3); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.checkout-keep-recovery .checkout-keep-recovery__title { margin-bottom:var(--v5-space-1); color:var(--v5-ink); font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
/* Rhythm (01 §1.3): cards 12 apart, a titled section 32 below what precedes it (24 at ≤374). */
.promotion-main { gap:var(--ui-space-card-gap); }
/* The tray spacer replaces the page's foot. The chassis already pads tray bottom + 18 below the content, so the spacer
   adds the rest: tray height − 2 (a one-row tray 62; a lone button 46). With a note: tray padding 8 + note 4 + note +
   gap 8 + button 48 + padding 8, less 2; the note copy sits 16 in from the content (tray 12 + 8 + note 12 = 32 in all). */
.promotion-main:has(> .promotion-tray-space) { padding-bottom:0; }
.promotion-tray-space { flex:none; margin-top:calc(-1 * var(--ui-space-card-gap)); height:calc(var(--nx-tray-clearance) - var(--nx-tray-bottom) - 18px); visibility:hidden; pointer-events:none; }
.promotion-tray-space--float { height:calc(48px + 16px - 18px); }
.promotion-tray-space--note { height:auto; padding:12px 16px calc(8px + 48px + 8px - 2px); }
.promotion-tray-space--measured { padding:0; }
.promotion-tray-space__note { display:block; font:var(--ui-type-meta-weight, 400) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); text-align:center; overflow-wrap:break-word; text-wrap:pretty; }
.checkout-group { overflow:hidden; min-width:0; border:1px solid color-mix(in srgb,var(--v5-border) 40%,transparent); border-radius:var(--ui-radius-surface); background:var(--ui-content-surface); }
[data-theme="light"] .checkout-group, [data-theme="light"] .checkout-bundle { box-shadow:var(--v5-glass-shadow); }
.checkout-section { min-width:0; margin-top:calc(var(--ui-space-section-gap) - var(--ui-space-card-gap)); }
.checkout-section-heading { display:block; margin-bottom:var(--v5-space-3); color:var(--v5-ink); font:var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); }
/* Original order state line on the page floor (board CkPend): warning time or closed state, the order link, the number. */
.checkout-order-status { min-width:0; margin-bottom:var(--v5-space-1); }
.checkout-order-status__row { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:var(--v5-space-1) var(--v5-space-3); }
.checkout-order-status__state { display:inline-flex; align-items:center; gap:6px; min-width:0; color:var(--v5-ink-2); font:var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
.checkout-order-status__state--warning { color:var(--v5-warning-ink); }
.checkout-order-status__icon { flex:none; }
.checkout-order-link { position:relative; flex:none; display:inline-flex; align-items:center; color:var(--v5-ink-3); font:var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); white-space:nowrap; cursor:pointer; }
.checkout-order-link::after { content:""; position:absolute; top:calc(50% - 22px); bottom:calc(50% - 22px); left:-8px; right:-8px; }
.checkout-order-link:focus-visible { outline:2px solid var(--v5-brand); outline-offset:3px; }
.checkout-order-no { display:flex; align-items:baseline; gap:var(--v5-space-1); min-width:0; margin-top:6px; color:var(--v5-ink-3); font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.checkout-order-no__label { flex:none; }
.checkout-order-no .checkout-order-no__code { color:var(--v5-ink-2); font-size:var(--ui-type-meta); line-height:var(--ui-type-meta-lh); }
/* The other order's hint: the link sits under the hint's text, past the 18px icon and its 8px gap. */
.checkout-other-order__link { margin:var(--v5-space-1) 0 0 26px; }
/* Bundle card (board CkNew): solid card, 已选 N 款 + tier tag, two-column grid of model tiles on the inner surface. */
.checkout-bundle { min-width:0; padding:var(--ui-space-inset); border:1px solid color-mix(in srgb,var(--v5-border) 40%,transparent); border-radius:var(--ui-radius-surface); background:var(--ui-content-surface); }
.checkout-bundle__head { display:flex; align-items:center; justify-content:space-between; gap:var(--v5-space-3); }
.checkout-bundle__title { min-width:0; color:var(--v5-ink); font:var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.checkout-bundle__tag { flex:none; }
.checkout-bundle__grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--v5-space-2); margin-top:var(--v5-space-3); }
.checkout-tile { position:relative; min-width:0; padding:10px 12px 12px; border-radius:16px; background:var(--ui-content-surface-2); }
.checkout-tile__art { position:absolute; left:4px; top:-6px; width:84px; height:84px; pointer-events:none; }
.checkout-tile__image { width:84px; height:84px; }
.checkout-tile__name { display:block; margin-top:62px; color:var(--v5-ink); font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap:break-word; }
/* Line price in ordinary figures (01 §1.2): one colour, the $ at full size. */
.checkout-tile .checkout-tile__price { display:block; margin-top:2px; color:var(--v5-ink); font:500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.checkout-tile .checkout-tile__price :deep(.checkout-amount__symbol) { margin-right:0; font-size:1em; color:inherit; }
.checkout-tile .checkout-tile__price :deep(.checkout-amount__fraction) { color:inherit; }
.checkout-tile__qty { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:var(--v5-space-1) var(--v5-space-2); margin-top:10px; }
.checkout-tile__qty-label { display:block; color:var(--v5-ink-3); font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); white-space:nowrap; }
.checkout-tile__qty-readonly { margin-top:var(--v5-space-2); }
.checkout-tile__qty-value { margin-left:var(--v5-space-1); color:var(--v5-ink); font-weight:500; font-variant-numeric:tabular-nums; }
/* Tile stepper: a 32 pill on the deeper surface; visible buttons 36 (32 at ≤374, so 数量 fits beside it), each with a 44 target. */
.checkout-item-quantity.checkout-tile__stepper { height:32px; margin-right:0; border-radius:999px; background:var(--v5-surface-3); }
.checkout-tile__stepper .checkout-item-quantity-button { position:relative; width:36px; height:32px; min-height:32px; }
.checkout-tile__stepper .checkout-item-quantity-button::after { content:""; position:absolute; top:-6px; bottom:-6px; left:-4px; right:-4px; }
.checkout-tile__stepper .checkout-item-quantity-value { font:500 var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-metric); }
/* Same product summary as checkout.vue: device image as the main visual, quantity on its own full-width row. */
.checkout-product-line { --checkout-art:120px; --checkout-art-h:76px; --checkout-art-image:128px; display:grid; grid-template-columns:var(--checkout-art) minmax(0,1fr); align-items:center; gap:0 var(--v5-space-3); padding:var(--ui-space-inset-hero) var(--ui-space-inset-hero) var(--v5-space-1); border-color:color-mix(in srgb,var(--v5-border) 40%,transparent); }
.checkout-product-art { position:relative; width:var(--checkout-art); height:var(--checkout-art-h); }
.checkout-product-art .promotion-image { position:absolute; left:50%; top:50%; width:var(--checkout-art-image); height:var(--checkout-art-image); transform:translate(-50%, -57%); pointer-events:none; }
.checkout-product-line:has(> .checkout-product-art:empty) { grid-template-columns:minmax(0,1fr); }
.checkout-product-art:empty { display:none; }
.checkout-discount-row { display:flex; align-items:center; gap:var(--ui-space-inline); min-height:64px; box-sizing:border-box; padding:var(--ui-space-inline) var(--ui-space-inset); border-bottom:1px solid color-mix(in srgb,var(--v5-border) 40%,transparent); }
.checkout-discount-row:last-child { border-bottom:0; }
.checkout-discount-icon { display:grid; place-items:center; flex:none; width:36px; height:36px; border-radius:12px; background:var(--ui-content-surface-2); color:var(--v5-ink-2); }
.checkout-discount-title { display:block; font:500 var(--ui-type-list-title)/20px var(--font-v5); overflow-wrap:break-word; }
.checkout-discount-description { display:block; margin-top:2px; font:400 13px/18px var(--font-v5); color:var(--v5-ink-3); overflow-wrap:break-word; }
.checkout-discount-chevron { flex:none; color:var(--v5-ink-4); }
.checkout-voucher-row { gap:12px; color:var(--v5-ink); }
.checkout-voucher-row[aria-disabled="true"] { opacity:.45; }
.checkout-rewards-heading { border-bottom:0; }
.checkout-gift-summary { cursor:pointer; }
.checkout-gift-summary:focus-visible { outline:2px solid var(--v5-brand); outline-offset:-2px; }
.checkout-gift-badge { flex-shrink:0; }
.checkout-rewards :deep(.promotion-row) { align-items:center; min-height:64px; box-sizing:border-box; padding:10px 16px; }
.checkout-rewards :deep(.promotion-symbol) { display:grid; place-items:center; width:36px; height:36px; border-radius:12px; background:var(--ui-content-surface-2); color:var(--v5-ink-2); }
.checkout-rewards :deep(.promotion-symbol svg) { width:18px; height:18px; }
.checkout-rewards :deep(.promotion-grow > text:not([class])),.checkout-rewards :deep(.promotion-grow > uni-text:not([class])) { font:500 var(--ui-type-list-title)/20px var(--font-v5) !important; }
.checkout-rewards :deep(.promotion-copy) { margin-top:2px; font:400 var(--ui-type-list-subtitle)/18px var(--font-v5); }
.checkout-reward-terms { margin:0 16px 0 64px; }
.checkout-discount-value { color:var(--v5-ink); font-weight:500; font-variant-numeric:tabular-nums; white-space:nowrap; }
.checkout-discount-row .checkout-discount-value { flex-shrink:0; max-width:45%; overflow-wrap:break-word; text-align:right; font:600 15px/20px var(--font-v5); }
.checkout-wallet { display:grid; grid-template-columns:36px minmax(0,1fr) auto; align-items:center; gap:var(--v5-space-3); padding:14px var(--ui-space-inset); }
.checkout-wallet-icon { display:grid; place-items:center; width:36px; height:36px; border-radius:var(--ui-radius-icon); color:var(--v5-ink-2); background:var(--ui-content-surface-2); }
.checkout-wallet-details { min-width:0; }
/* Balance on one line under the name: label in the muted ink, the figure in ordinary 500 figures (01 §1.2). */
.checkout-wallet-balance { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 var(--v5-space-1); margin-top:2px; }
.checkout-wallet-label,.checkout-wallet-state { font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); color:var(--v5-ink-3); overflow-wrap:break-word; }
.checkout-wallet-amount { font:500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); font-variant-numeric:tabular-nums; color:var(--v5-ink); overflow-wrap:break-word; }
.checkout-wallet-topup { display:flex; align-items:center; justify-content:flex-end; gap:var(--v5-space-1); min-width:44px; min-height:44px; color:var(--v5-brand); font:500 var(--ui-type-list-subtitle)/18px var(--font-v5); cursor:pointer; }
.checkout-wallet-topup svg { flex:none; }
.checkout-wallet-topup:focus-visible { outline:2px solid var(--v5-brand); outline-offset:2px; }
.checkout-wallet-recovery { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:var(--v5-space-2); margin:0 var(--ui-space-inset); border-top:1px solid var(--v5-border); color:var(--v5-ink-3); font:400 var(--ui-type-list-subtitle)/18px var(--font-v5); }
/* 核对订单 (board CkNew): field rows 13/18, name muted, figure 500 in the main ink; one rule above 应付金额. */
.checkout-fees { padding:4px var(--ui-space-inset); }
.checkout-fees .promotion-summary { box-sizing:border-box; align-items:baseline; min-height:0; padding:11px 0; color:var(--v5-ink); font:500 var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); font-variant-numeric:tabular-nums; }
.checkout-fees .promotion-summary > :first-child { color:var(--v5-ink-3); font-weight:400; }
.checkout-fees .promotion-summary > :last-child { max-width:65%; }
.checkout-fees .checkout-fee-amount { font-family:var(--font-v5); }
.checkout-fees .checkout-fee-amount :deep(.checkout-amount__symbol) { margin-right:0; font-size:1em; color:inherit; }
.checkout-fees .checkout-fee-amount :deep(.checkout-amount__fraction) { color:inherit; }
.checkout-fees .promotion-summary.total { align-items:center; min-height:0; padding:14px 0 13px; border-top:1px solid var(--v5-border); }
.checkout-fees .promotion-summary.total > :first-child { color:var(--v5-ink); font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.checkout-fees .promotion-summary.total > :last-child { font-size:20px; line-height:24px; }
.checkout-item-name { display:block; font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap:break-word; }
.checkout-line-price { display:block; margin-top:var(--v5-space-2); font-size:var(--ui-type-list-title); line-height:var(--ui-type-list-title-lh); }
.checkout-line-price :deep(.checkout-amount__symbol) { font-size:max(12px, .55em); }
.checkout-voucher-options { display:flex; flex-direction:column; gap:var(--ui-space-inline); }
.checkout-voucher-option { align-items:flex-start; flex-direction:column; gap:6px; text-align:left; }
.checkout-voucher-options [aria-pressed="true"] { background:var(--v5-brand-soft); box-shadow:inset 0 0 0 1px var(--v5-brand); }
.checkout-item-quantity-row { grid-column:1 / -1; display:flex; align-items:center; justify-content:space-between; gap:var(--v5-space-3); min-height:52px; margin-top:var(--v5-space-4); border-top:1px solid var(--v5-border); }
.checkout-item-quantity-row .promotion-copy { line-height:var(--ui-type-list-subtitle-lh); }
/* 20px glyphs in 44px targets: pull the row right so the + stroke, not its hit area, meets the divider end. */
.checkout-item-quantity { display:flex; flex:none; align-items:center; margin-right:-16px; }
.checkout-item-quantity-button { display:grid; place-items:center; width:44px; min-height:44px; border-radius:999px; color:var(--v5-ink); cursor:pointer; }
.checkout-item-quantity-button[aria-disabled="true"] { opacity:.5; cursor:default; }
.checkout-item-quantity-button:focus-visible { outline:2px solid var(--v5-brand); outline-offset:-2px; }
.checkout-item-quantity-value { min-width:24px; text-align:center; font:var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); font-variant-numeric:tabular-nums; }
@media(max-width:374px) {
  .checkout-product-line { --checkout-art:104px; --checkout-art-h:66px; --checkout-art-image:112px; }
  .checkout-tile__qty { column-gap:var(--v5-space-1); }
  .checkout-tile__stepper .checkout-item-quantity-button { width:32px; }
  .checkout-tile__stepper .checkout-item-quantity-button::after { left:-6px; right:-6px; }
}
@media(prefers-reduced-motion:reduce) { .promotion-action:active { transform:none; } }
</style>
