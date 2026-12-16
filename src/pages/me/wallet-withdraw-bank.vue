<template>
  <AppChassis active="me">
    <SubPageHeader back="/pages/me/wallet-withdraw-method" :title="c.title" :back-action="goBack" />
    <view class="bank-withdraw" :aria-busy="!remoteSessionReady || busy">
      <template v-if="remoteSessionReady">
      <!-- Not on the first-read failure below: its centred result already says it once; not while the original quote is held
           below, which says the denial once with it. A denied read is a result, not a failed action: warning, not error tone. -->
      <view v-if="error && !quoteHeld && (order || uncertain || displayIntents.length || displayConfig || (requestedOrder === null && pendingAttempt))" class="notice" :class="{ danger: !quoteReadDenial }" role="alert"><text>{{ error }}</text></view>
      <!-- Not while a still placeholder below stands in: it already carries the loading status in the loaded layout's place. -->
      <text v-if="busy && !silentRead && !stillPlaceholder() && bankSavePhase !== 'saving' && bankSavePhase !== 'confirming'" class="muted loading" role="status">{{ c.loading }}</text>
      <!-- A pending USDT withdrawal: where the quote tray already gives the reason (03 §3.1, one sentence once) only the way to
           it stays here, its label readable alone; elsewhere the sentence stays with it. -->
      <view v-if="remoteSessionReady && pendingAttempt" :class="pendingInTray ? 'resume-usdt' : 'notice'" :role="pendingInTray ? undefined : 'status'" data-testid="bank-pending-usdt">
        <text v-if="!pendingInTray">{{ c.resumeUsdt }}</text>
        <NxButton class="page-action" variant="secondary" icon="arrow-right" :label="c.resumeUsdtCta" data-testid="bank-resume-usdt" :disabled="busy" @click="openUsdt" />
      </view>

      <template v-if="order">
        <NxResultHead class="result-head" :tone="resultTone" :icon="outcome === 'held' ? 'shield' : undefined" :title="statusLabel" :description="showOrderBankCompletion ? bankCopy.orderCompleteHint : c.resultNotes[outcome]" title-testid="bank-order-status" :live="!terminal" />
        <!-- The bank amount is the receipt's main figure, centred in its card; the account joins the detail rows (01 §1.3 卡内对齐).
             Every USDT row names its unit in the label once, as the quote ticket does (03 §3.6.1). -->
        <view class="amount-card amount-card--result"><text class="muted">{{ c.receiveLabel }}</text><text class="money">{{ formatAmount(order.bank.amountVnd, 'VND') }}<text class="money__unit">{{ '\u00A0₫' }}</text></text></view>
        <view class="details">
          <view v-if="orderBankName" class="row" data-testid="bank-order-bank"><text>{{ bankCopy.bankLabel }}</text><text class="row__bank">{{ orderBankName }}</text></view>
          <view class="row"><text>{{ useTranslations.bankBinding.accountRoutedLabel }}</text><text class="row__account">{{ dots(order.bank.maskedAccount) }}</text></view>
          <view class="row row--code"><text>{{ c.orderNumber }}</text><NxCodeValue :value="order.withdrawalNo" :label="c.orderNumber" fill /></view>
          <view class="row"><text>{{ c.totalDebitUsdt }}</text><text>{{ usdt2(order.bank.amountUsdt) }}</text></view>
          <view class="row"><text>{{ c.fee }}</text><text>{{ usdt2(order.bank.feeUsdt) }}</text></view>
          <view class="row"><text>{{ c.net }}</text><text>{{ usdt2(order.bank.netUsdt) }}</text></view>
          <view v-if="outcome === 'refunded'" class="row"><text>{{ c.refundAmount }}</text><text>{{ usdt2(order.settlementEvidence!.amountUsdt!) }}</text></view>
          <view v-if="terminal && order.settlementEvidence?.checkedAt" class="row"><text>{{ c.confirmedAt }}</text><text>{{ displayDate(order.settlementEvidence.checkedAt) }}</text></view>
        </view>
        <template v-if="showOrderBankCompletion">
          <view
            v-if="chosenBankName"
            class="complete-bank"
            :class="{ 'complete-bank--locked': !canSelectBank }"
            role="button"
            :tabindex="canSelectBank ? 0 : -1"
            aria-haspopup="dialog"
            :aria-expanded="pickerOpen"
            :aria-disabled="!canSelectBank"
            :aria-label="`${bankCopy.bankLabel} · ${chosenBankName}`"
            data-testid="bank-complete-selected"
            @click="openBankPicker('selected')"
            @keydown.enter.prevent="openBankPicker('selected')"
            @keydown.space.prevent="openBankPicker('selected')"
          >
            <view class="complete-bank__copy">
              <text class="k">{{ bankCopy.bankLabel }}</text>
              <text class="complete-bank__name">{{ chosenBankName }}</text>
            </view>
            <NxIcon v-if="canSelectBank" class="complete-bank__chev" name="chevron-right" :size="18" />
          </view>
          <view v-if="bankSavePhase === 'uncertain'" class="warn complete-hint" role="status" data-testid="bank-complete-uncertain">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
            <text>{{ bankCopy.saveUncertain }}</text>
          </view>
        </template>
        <view class="bar-space" :class="showOrderBankCompletion && orderCompleteTrayNote ? 'bar-space--result-note' : 'bar-space--result'" />
      </template>

      <template v-else-if="uncertain || displayIntents.length || (!quote && displayConfig && displayConfig.unresolvedIntent === undefined)">
        <!-- No in-page title: the header already shows it (06 §6.1), and focus that loses its trigger lands on that title (03 §3.5). -->
        <!-- R4′: the original quote's read is denied while it is unconfirmed. One result: the denial (geo copy, else the generic
             one), the original still pending and not to be repeated, and when the one permitted check comes (foreground,
             reconnect, pull-down). Nothing confirms on its own meanwhile, so no 「正在自动确认」; submit, give-up and consent
             are gone with the quote (03 §3.4, §3.5.2). -->
        <view v-if="quoteHeld" id="bank-quote-held" class="held" role="status" tabindex="-1" data-testid="bank-quote-held">
          <svg class="held__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          <view class="held__copy">
            <!-- 联系客服 sits right under this block, so the denial is the short sentence (no 请联系客服). -->
            <text id="bank-quote-held-title" class="held__title">{{ geoPolicyUserMessage(quoteReadDenial, useTranslations.geoPolicyShort) ?? useTranslations.rewards.readDeniedShort }}</text>
            <text class="held__desc">{{ c.confirmHeld }}</text>
            <text class="held__desc">{{ c.recheckOnReturn }}</text>
          </view>
        </view>
        <!-- The result's next step (03 §3.4, R4): a text link under it, as on the orders and bank top-up denials; outside the live
             region so it is not re-announced, described by the denial it answers. Leaving does not wait on reads (03 §3.5.2). -->
        <NxButton v-if="quoteHeld" class="held__link" variant="link" size="small" icon="chevron-right" :label="useTranslations.help.contactSupport" aria-describedby="bank-quote-held-title" data-testid="bank-quote-held-support" @click="navTo('/pages/me/support')" />
        <view v-else-if="!busy || !uncertain" class="notice" role="alert"><text>{{ displayIntents.length ? c.multipleIntents : uncertain ? c.unknown : c.recoveryUnavailable }}</text></view>
        <NxButton v-for="intent in displayIntents" :key="intent.quoteNo" class="page-action page-action--intent" variant="secondary" :disabled="busy" @click="openIntent(intent)"><NxCodeValue class="intent-code" :value="intent.withdrawalNo || intent.quoteNo" :label="c.orderNumber" :copyable="false" /></NxButton>
        <NxButton v-if="!uncertain" class="page-text-action" variant="text" size="small" :label="c.reload" data-testid="bank-refresh" :disabled="busy" @click="load" />
      </template>

      <template v-else-if="quote || (displayConfig && !pendingAttempt)">
        <text class="vh" role="heading" aria-level="1">{{ title }}</text>
        <!-- D01: the first submit was refused because the bank channel is closed. The quote stays readable; the reason sits above
             it in the warning colour with an icon (approved 09 warning block), once, not again in the tray. -->
        <view v-if="channelRefused" class="warn" role="status" data-testid="bank-channel-refused"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg><text>{{ c.bankClosedNote }}</text></view>
        <!-- P-45 account step: the bound account as a physical bank card, then the binding rule or bank completion. -->
        <template v-if="!quote && formStep === 'account'">
          <view class="bcard" :aria-label="`${c.recipientTitle} ${beneficiaryBankName ? `${beneficiaryBankName} ` : ''}${recipient?.maskedAccount ?? '—'}`">
            <view class="bcard__top">
              <view class="bcard__bk" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M12 3 3 8h18z" /></svg></view>
              <text class="bcard__nm" :class="{ 'bcard__nm--bank': !!beneficiaryBankName }" data-testid="bank-card-name">{{ beneficiaryBankName || (userSelectedBankAvailable(displayConfig) ? useTranslations.bankBinding.type : c.recipientSubtitle) }}</text>
              <NxTag class="bcard__tag" :tone="cardTag.tone" :label="cardTag.label" data-testid="bank-account-status" role="status" />
            </view>
            <view class="bcard__bot">
              <view><text class="vh">{{ c.recipientTitle }}</text><text class="bcard__lb">{{ useTranslations.bankBinding.accountRoutedLabel }}</text><text class="bcard__no">{{ recipient ? dots(recipient.maskedAccount) : "—" }}</text></view>
              <text class="bcard__cur">VND</text>
            </view>
          </view>
        </template>
        <!-- Amount / quote steps: the account as a compact row. -->
        <view v-else-if="recipient" class="acct">
          <view class="acct__ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M12 3 3 8h18z" /></svg></view>
          <view class="acct__grow">
            <text class="k">{{ c.recipientTitle }}</text>
            <view class="acct__val">
              <text v-if="!quote && recipientBankName" class="acct__bank" data-testid="bank-recipient-name">{{ recipientBankName }}</text>
              <text class="acct__no">{{ dots(recipient.maskedAccount) }}</text>
            </view>
          </view>
          <!-- Changing the account is offered before a quote exists; a live quote is left with "重新填写金额" first. -->
          <view v-if="!quote" class="acct__change nx-frosted-button" role="button" tabindex="0" :aria-disabled="navigationLocked" :aria-label="c.changeAccount" @click="goBack" @keydown.enter.prevent="goBack" @keydown.space.prevent="goBack"><text>{{ c.change }}</text></view>
        </view>
        <!-- Unverified routing: the tray says it above the grey button (account and amount steps through the account reason,
             the quote through submitNote). Only an expired quote, which has no button, keeps it here. -->
        <view v-if="quote && quoteExpired && !hasVerifiedBankIdentity(quote)" class="notice" role="status"><text>{{ c.bankRoutingUnverified }}</text></view>

        <template v-if="quote">
          <view class="stage">
            <view class="aura" aria-hidden="true"><view /><view /></view>
            <view class="slab nx-tint">
              <view class="slab__head"><text class="k">{{ c.amount }}</text></view>
              <text class="slab__amt">{{ usdt2(quote.amountUsdt).replace(/\.\d*$/, "") }}<text class="slab__dec">{{ usdt2(quote.amountUsdt).replace(/^[^.]*/, "") }}</text><text class="slab__unit">{{ '\u00A0' }}USDT</text></text>
              <!-- Balance and single limit on two lines, as on the amount step, so the range never breaks at its dash. Limits that
                   came back missing keep their lines with 「—」 while the system re-reads them (03 §3.4, §3.5.2). -->
              <view class="limits">
                <text data-testid="bank-balance">{{ format(c.availableLabel, { amount: displayConfig?.capacity ? usdt2(displayConfig.capacity.maxWithdrawableUsdt) : "—" }) }}</text>
                <text data-testid="bank-single-limit">{{ displayConfig?.policy ? format(c.rangeLabel, { min: usdt2(displayConfig.policy.minAmountUsd), max: usdt2(displayConfig.policy.maxAmountUsd) }) : c.rangeUnknown }}</text>
              </view>
            </view>
          </view>
          <view class="ticket" :aria-label="c.quoteTitle">
            <view class="ticket__top">
              <text class="ticket__title">{{ c.quoteTitle }}</text>
              <view v-if="!channelRefused" class="cdw" role="timer" :aria-label="`${c.expiresIn} ${quoteExpired ? c.quoteExpired : format(c.seconds, { s: secondsLeft })}`" :style="{ '--cdw-offset': (63 * (1 - quoteRatio)).toFixed(1) }">
                <text class="k">{{ c.expiresIn }}</text>
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle class="cdw__trk" cx="11" cy="11" r="10" /><circle class="cdw__val" cx="11" cy="11" r="10" /></svg>
                <text data-testid="bank-countdown" class="cdw__s" :class="{ warn: quoteExpired }">{{ quoteExpired ? c.quoteExpired : format(c.seconds, { s: secondsLeft }) }}</text>
              </view>
            </view>
            <view class="ticket__rows">
              <view v-if="quoteBankName" class="qrow" data-testid="bank-quote-bank"><text class="k">{{ bankCopy.bankLabel }}</text><text class="qrow__v qrow__v--bank">{{ quoteBankName }}</text></view>
              <view class="qrow"><text class="k">{{ c.fee }}</text><text class="qrow__v">{{ usdt2(quote.feeUsdt) }}</text></view>
              <view class="qrow"><text class="k">{{ c.net }}</text><text class="qrow__v">{{ usdt2(quote.netUsdt) }}</text></view>
              <view class="qrow"><text class="k">{{ c.rate }}</text><text class="qrow__v">{{ formatHowNumber(quote.rateVnd, dateLocale()) }}</text></view>
            </view>
            <view class="tear" aria-hidden="true" />
            <view class="ticket__net">
              <text class="k">{{ c.receive }}</text>
              <text class="ticket__vnd">{{ formatAmount(quote.amountVnd, 'VND') }}<text class="ticket__cur">{{ '\u00A0₫' }}</text></text>
              <text class="hint">{{ c.feeIncluded }}</text>
            </view>
          </view>
          <!-- A refused quote can no longer be submitted: its countdown, daily count, tick and notice go with the submit (03 §3.4);
               only 放弃报价 stays, the shared reverse action that runs the existing abandon. -->
          <text v-if="!channelRefused" class="hint pad" data-testid="bank-daily">{{ format(c.dailyLabel, { remaining: displayConfig?.capacity?.dailyRemainingCount ?? "—", total: displayConfig?.capacity?.dailyLimitCount ?? "—" }) }}</text>
          <!-- The shared confirmation tick (03 §3.3 勾选框); toggleConsent keeps the busy and expired guards, submit checks again. -->
          <NxCheckbox v-if="!quoteExpired && !channelRefused && !quoteBankSelectionBlocked" class="consent" data-testid="bank-consent" :model-value="accepted" :label="c.consent" :locked="busy || !!currentQuoteAdmissionRefusal" @update:model-value="toggleConsent" />
          <text v-if="!channelRefused && !quoteBankSelectionBlocked" class="hint pad">{{ c.confirmNotice }}</text>
          <NxButton v-if="channelRefused || !quoteBankSelectionBlocked" class="page-text-action nx-reverse-action" variant="text" size="small" :label="channelRefused ? c.abandonQuote : c.backToAmount" data-testid="bank-abandon" :disabled="busy" @click="abandon" />
        </template>

        <template v-else-if="displayConfig && formStep === 'account'">
          <template v-if="showBankCompletion">
            <view
              v-if="chosenBankName"
              class="complete-bank"
              :class="{ 'complete-bank--locked': !canSelectBank }"
              role="button"
              :tabindex="canSelectBank ? 0 : -1"
              aria-haspopup="dialog"
              :aria-expanded="pickerOpen"
              :aria-disabled="!canSelectBank"
              :aria-label="`${bankCopy.bankLabel} · ${chosenBankName}`"
              data-testid="bank-complete-selected"
              @click="openBankPicker('selected')"
              @keydown.enter.prevent="openBankPicker('selected')"
              @keydown.space.prevent="openBankPicker('selected')"
            >
              <view class="complete-bank__copy">
                <text class="k">{{ bankCopy.bankLabel }}</text>
                <text class="complete-bank__name">{{ chosenBankName }}</text>
              </view>
              <NxIcon v-if="canSelectBank" class="complete-bank__chev" name="chevron-right" :size="18" />
            </view>
            <view v-if="bankSavePhase === 'uncertain' || (!chosenBankName && bankSavePhase === 'idle')" class="warn complete-hint" role="status" :data-testid="bankSavePhase === 'uncertain' ? 'bank-complete-uncertain' : 'bank-complete-hint'">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
              <text>{{ bankSavePhase === 'uncertain' ? bankCopy.saveUncertain : bankCopy.completeHint }}</text>
            </view>
          </template>
          <view v-else class="note"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-9h.01" /></svg><text>{{ displayConfig.beneficiary ? c.bindingNotice : c.unboundNotice }}</text></view>
        </template>

        <template v-else-if="displayConfig">
          <view class="stage">
            <view class="aura" aria-hidden="true"><view /><view /></view>
            <view class="slab nx-tint">
              <view class="slab__head">
                <text class="k">{{ c.amount }}</text>
                <NxButton variant="text" size="small" :label="c.all" data-testid="bank-max" :disabled="busy || !canContinue || maxAmount <= 0" @click="useMax" />
              </view>
              <view class="amount-input">
                <input data-testid="bank-amount" v-model="amount" type="text" inputmode="decimal" :disabled="busy || !canContinue" placeholder="0.00" :aria-label="c.amount" :aria-describedby="quoteReason ? 'bank-quote-reason' : undefined" :aria-invalid="!!amount.trim() && ['format', 'range', 'balance'].includes(amountProblem ?? '') ? 'true' : undefined" :style="{ width: `calc(${Math.max(amount.length, 4)} * (1ch - .02em) + 4px)` }" />
                <text class="slab__unit">USDT</text>
              </view>
              <!-- Limits that came back missing keep their lines with 「—」 while the system re-reads them (03 §3.4, §3.5.2). -->
              <view class="limits">
                <text data-testid="bank-balance">{{ format(c.availableLabel, { amount: displayConfig.capacity ? usdt2(displayConfig.capacity.maxWithdrawableUsdt) : "—" }) }}</text>
                <text data-testid="bank-single-limit">{{ displayConfig.policy ? format(c.rangeLabel, { min: usdt2(displayConfig.policy.minAmountUsd), max: usdt2(displayConfig.policy.maxAmountUsd) }) : c.rangeUnknown }}</text>
              </view>
            </view>
          </view>
          <view v-if="displayConfig.capacity && app.user.usdtBalance < 0" class="note note--debt" role="note"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 8v4" /><path d="M12 16h.01" /></svg><text>{{ format(useTranslations.me.walletDebtNote, { amount: usdt2(-app.user.usdtBalance) }) }}</text></view>
          <view class="daily" data-testid="bank-daily">
            <text>{{ format(c.dailyLabel, { remaining: displayConfig.capacity?.dailyRemainingCount ?? "—", total: displayConfig.capacity?.dailyLimitCount ?? "—" }) }}</text>
          </view>
          <text class="hint pad">{{ feeNote || c.feeIncluded }}</text>
          <view v-if="rulesReady" class="rules-link"><NxButton variant="link" icon="chevron-right" :label="c.rules.title" aria-haspopup="dialog" @click="rulesMode = 'read'" /></view>
          <NxButton class="page-text-action nx-reverse-action" variant="text" size="small" :label="c.backToAccount" :disabled="navigationLocked" @click="goBack" />
        </template>
        <NxButton v-if="error" class="page-text-action" variant="text" size="small" :label="c.reload" data-testid="bank-refresh" :disabled="busy" @click="load" />
        <!-- The account step bar holds two buttons that stack in long languages; leave room for both. -->
        <view class="bar-space" :class="{ 'bar-space--result': !quote && formStep === 'account' && !!displayConfig?.beneficiary, 'bar-space--result-note': !quote && formStep === 'account' && (showBankCompletion ? !!completeTrayNote : !!continueReason), 'bar-space--note': quote ? (!!submitNote || quoteBankSelectionBlocked) && !channelRefused : formStep === 'amount' && !!quoteReason }" />
      </template>
      <!-- First config or ?order= receipt read with nothing to show (03 §3.4, §3.5.2): when it fails, the page's one centred
           result and its one 重新加载; while it runs, the still placeholder below. An ?order= number that is not a withdrawal
           number can never load, so its result says no record was found and offers the way back (neutral glass L, 03 §3.1). -->
      <template v-else-if="requestedOrder !== null || !pendingAttempt">
        <EmptyState v-if="error && orderRouteInvalid" kind="empty-list" page :title="useTranslations.wallet.withdrawalNotFound" :cta-label="c.backToWallet" cta-size="large" @cta="backToWallet" />
        <EmptyState v-else-if="error" kind="recoverable-error" page  :title="configDeniedMessage || useTranslations.pageLoad.unknown" :cta-label="c.reload" :cta-busy="busy" @cta="load" />
      </template>
      <NxButton v-else-if="error" class="page-text-action" variant="text" size="small" :label="c.reload" data-testid="bank-refresh" :disabled="busy" @click="load" />
      </template>
      <!-- Session restore and first reads (03 §3.4): a still placeholder at the size of the layout the read lands on, the bound
           account step or the ?order= receipt, with an empty tray in the bar; no grey main-action buttons. -->
      <view v-if="stillPlaceholder() === 'account'" class="first-read" role="status" aria-busy="true" data-testid="bank-first-read">
        <text class="vh">{{ c.loading }}</text>
        <view class="first-read__card" aria-hidden="true">
          <view class="first-read__top"><view class="first-read__dot" /><view class="first-read__bar first-read__bar--name" /><view class="first-read__bar first-read__bar--tag" /></view>
          <view class="first-read__bot"><view class="first-read__bar first-read__bar--label" /><view class="first-read__bar first-read__bar--no" /></view>
        </view>
        <view class="first-read__bar first-read__bar--note" aria-hidden="true" />
        <view class="bar-space bar-space--result" />
      </view>
      <view v-else-if="stillPlaceholder() === 'receipt'" class="first-read" role="status" aria-busy="true" data-testid="bank-receipt-read">
        <text class="vh">{{ c.loading }}</text>
        <view class="result-head first-read__head" aria-hidden="true"><view class="first-read__dot first-read__dot--head" /><view class="first-read__bar first-read__bar--title" /><view class="first-read__bar first-read__bar--desc" /><view class="first-read__bar first-read__bar--desc2" /></view>
        <view class="amount-card amount-card--result" aria-hidden="true"><view class="first-read__bar first-read__bar--muted" /><view class="first-read__bar first-read__bar--money" /></view>
        <view class="details" aria-hidden="true"><view v-for="n in 5" :key="n" class="row first-read__row"><view class="first-read__bar first-read__bar--k" /><view class="first-read__bar first-read__bar--v" /></view></view>
        <view class="bar-space bar-space--result" />
      </view>
    </view>
    <!-- Main actions in the fixed bottom bar (DS-30): account → change + continue; amount → quote; quote → confirm; result → new withdrawal + back to wallet.
         A result with only 返回钱包 is a way back, neutral glass L floating on its own (03 §3.1 返回, 04 §4.0 悬浮按钮); with
         再次提现 beside it the tray keeps one primary. -->
    <template #pageFixed>
      <!-- While a still placeholder stands in: the tray in its place, empty until the read lands. -->
      <view v-if="stillPlaceholder()" class="bar bar--first-read nx-glass-bar" aria-hidden="true"><view class="bar__hold" /></view>
      <view v-if="remoteSessionReady && order" class="bar bar--result nx-glass-bar">
        <template v-if="showOrderBankCompletion">
          <text v-if="orderCompleteTrayNote" class="nx-tray-note" role="status" data-testid="bank-complete-reason">{{ orderCompleteTrayNote }}</text>
          <NxButton v-if="bankSavePhase !== 'uncertain'" variant="secondary" :label="c.backToWallet" :disabled="navigationLocked" @click="backToWallet" />
          <view v-if="bankSavePhase === 'confirming'" class="nx-tray-status" role="status" data-testid="bank-complete-confirming">
            <view class="tray-spin" aria-hidden="true" />
            <text>{{ bankCopy.confirming }}</text>
          </view>
          <template v-else>
            <NxButton
              v-if="bankSavePhase === 'uncertain'"
              variant="primary"
              :label="useTranslations.ui.retry"
              :busy="busy"
              :disabled="!canSaveBankSelection"
              data-testid="bank-complete-save"
              @click="saveBankSelection"
            />
            <NxButton
              v-else-if="chosenBankName"
              variant="primary"
              :label="bankCopy.save"
              :busy="bankSavePhase === 'saving' || busy"
              :disabled="!canSaveBankSelection"
              data-testid="bank-complete-save"
              @click="saveBankSelection"
            />
            <NxButton
              v-else
              variant="primary"
              :label="bankCopy.chooseBank"
              :disabled="!canSelectBank"
              data-testid="bank-complete-choose"
              @click="openBankPicker('choose')"
            />
          </template>
        </template>
        <template v-else>
          <NxButton v-if="terminal" variant="secondary" :label="c.newWithdrawal" data-testid="bank-new" :disabled="busy || !newWithdrawalAllowed" :style="{ opacity: silentRead ? 1 : undefined }" @click="startNew" />
          <NxButton :variant="terminal ? 'primary' : 'secondary'" :label="c.backToWallet" :disabled="navigationLocked" :style="{ opacity: silentRead ? 1 : undefined }" @click="backToWallet" />
        </template>
      </view>
      <view v-if="remoteSessionReady && !order && !uncertain && (quote || (!pendingAttempt && displayConfig && !displayIntents.length && displayConfig.unresolvedIntent !== undefined))" class="bar nx-glass-bar">
        <!-- D01: one way out, back to the methods page with the quote kept for recovery there; a way back has no arrow (03 §3.1). -->
        <NxButton v-if="quote && channelRefused" variant="primary" :label="c.backToMethods" data-testid="bank-back-to-methods" :disabled="navigationLocked" @click="toMethods" />
        <template v-else-if="quote && quoteBankSelectionBlocked">
          <text class="nx-tray-note" role="status" data-testid="bank-submit-reason">{{ bankCopy.quoteMissingBank }}</text>
          <NxButton variant="primary" :label="bankCopy.chooseBank" data-testid="bank-abandon" :disabled="busy || uncertain" @click="abandonAndChooseBank" />
        </template>
        <template v-else-if="quote">
          <text v-if="submitNote" class="nx-tray-note" role="status" data-testid="bank-submit-reason">{{ submitNote }}</text>
          <NxButton v-if="!quoteExpired" variant="primary" :label="c.confirm" data-testid="bank-submit" :disabled="busy || !canSubmit" @click="confirmSubmit" />
        </template>
        <template v-else-if="displayConfig && formStep === 'account'">
          <template v-if="showBankCompletion">
            <view v-if="bankSavePhase === 'confirming'" class="nx-tray-status" role="status" data-testid="bank-complete-confirming">
              <view class="tray-spin" aria-hidden="true" />
              <text>{{ bankCopy.confirming }}</text>
            </view>
            <template v-else>
              <text v-if="completeTrayNote" class="nx-tray-note" role="status" data-testid="bank-complete-reason">{{ completeTrayNote }}</text>
              <NxButton v-if="bankSavePhase !== 'uncertain'" variant="secondary" :label="c.changeAccount" :disabled="navigationLocked || !!bankCompletion" @click="manageBank" />
              <NxButton
                v-if="bankSavePhase === 'uncertain'"
                variant="primary"
                :label="useTranslations.ui.retry"
                :busy="busy"
                :disabled="!canSaveBankSelection"
                data-testid="bank-complete-save"
                @click="saveBankSelection"
              />
              <NxButton
                v-else-if="chosenBankName"
                variant="primary"
                :label="bankCopy.save"
                :busy="bankSavePhase === 'saving' || busy"
                :disabled="!canSaveBankSelection"
                data-testid="bank-complete-save"
                @click="saveBankSelection"
              />
              <NxButton
                v-else
                variant="primary"
                :label="bankCopy.chooseBank"
                :disabled="!canSelectBank"
                data-testid="bank-complete-choose"
                @click="openBankPicker('choose')"
              />
            </template>
          </template>
          <template v-else>
            <!-- Grey 「继续提现」: its reason above both buttons (03 §3.1 bottom bar), as on the amount step. -->
            <text v-if="continueReason" class="nx-tray-note" role="status" data-testid="bank-continue-reason">{{ continueReason }}</text>
            <!-- Unbound: 添加收款账户 is the page's one action, so it is the primary (04 §4.0 floating button). -->
            <NxButton :variant="displayConfig.beneficiary ? 'secondary' : 'primary'" :label="displayConfig.beneficiary ? c.changeAccount : c.addAccount" :disabled="navigationLocked" @click="manageBank" />
            <NxButton v-if="displayConfig.beneficiary" variant="primary" :label="c.continueWithdrawal" data-testid="bank-continue" :disabled="busy || !canContinue" @click="continueWithdrawal" />
          </template>
        </template>
        <template v-else>
          <!-- Grey 「获取报价」: its reason above it (03 §3.1 bottom bar); the amount field no longer repeats it. -->
          <text v-if="quoteReason" id="bank-quote-reason" class="nx-tray-note" role="status" data-testid="bank-quote-reason">{{ quoteReason }}</text>
          <NxButton variant="primary" :label="c.quote" data-testid="bank-quote" :disabled="quoteDisabled" @click="getQuote" />
        </template>
      </view>
    </template>
    <!-- 提现说明:只读时一个「确认」;确认提现时同一个弹窗,「确认提现」按原流程提交,「取消」回到报价(勾选保留)。
         确认时先列这笔的对象和后果(03 §3.5),取同一份报价:收款账号尾号、总扣、银行到账金额,再接提现说明。 -->
    <NxNoticeDialog :open="rulesMode !== null && rulesReady" :title="rulesMode === 'submit' && quote ? c.confirmTitle : c.rules.title" :primary="rulesMode === 'submit' ? c.confirm : useTranslations.ui.confirm"
      :secondary="rulesMode === 'submit' ? useTranslations.ui.cancel : undefined" icon="none" scroll-body focus-title mask-secondary :dismissible="rulesMode === 'read'"
      @primary="rulesPrimary" @secondary="rulesMode = null" @dismiss="rulesMode = null">
      <template v-if="rulesMode === 'submit' && quote">
        <view class="cfm-rows" data-testid="bank-confirm-rows">
          <view v-if="quoteBankName" class="cfm-row" data-testid="bank-confirm-bank"><text class="cfm-k">{{ bankCopy.bankLabel }}</text><text class="cfm-v cfm-v--text">{{ quoteBankName }}</text></view>
          <view class="cfm-row"><text class="cfm-k">{{ useTranslations.bankBinding.accountRoutedLabel }}</text><text class="cfm-v cfm-v--code">{{ dots(quote.maskedAccount) }}</text></view>
          <view class="cfm-row"><text class="cfm-k">{{ c.totalDebit }}</text><text class="cfm-v">{{ usdt2(quote.amountUsdt) }}<text class="cfm-u">{{ '\u00A0USDT' }}</text></text></view>
          <view class="cfm-row cfm-row--amount"><text class="cfm-k">{{ c.receive }}</text><text class="cfm-v">{{ formatAmount(quote.amountVnd, 'VND') }}<text class="cfm-cur">{{ '\u00A0₫' }}</text></text></view>
        </view>
        <text class="cfm-rules-title" role="heading" aria-level="3">{{ c.rules.title }}</text>
      </template>
      <NxRulesList :items="rulesItems" />
    </NxNoticeDialog>
    <BankPickerSheet
      :open="pickerOpen"
      :model-value="selectedBankCode"
      :popular="banks.popular"
      :all="banks.all"
      :search="searchBanks"
      @select="selectBank"
      @close="pickerOpen = false"
    />
  </AppChassis>
</template>

<script setup lang="ts">
import { formatHowNumber } from "@/lib/rank-how-content";
import { formatFinanceAmount as formatAmount } from "@/lib/finance-amount-display";
import { formatGroupedAmount, formatTruncatedAmount } from "@/lib/amount-display";
import { computed, nextTick, ref, watch } from "vue";
import { toast } from "@/store/ui";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { onLoad, onShow, onHide, onUnload } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import NxCodeValue from "@/components/ui/nx-code-value.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxResultHead from "@/components/ui/nx-result-head.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxCheckbox from "@/components/ui/nx-checkbox.vue";
import EmptyState from "@/components/empty-state.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxRulesList from "@/components/ui/nx-rules-list.vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import BankPickerSheet from "@/components/me/bank-picker-sheet.vue";
import type { RuleItem } from "@/store/ui";
import SubPageHeader from "@/components/sub-page-header.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale } from "@/i18n/format";
import { useApp } from "@/store/app";
import { useAuth } from "@/store/auth";
import { apiClient, apiRuntimeConfig, remoteApiEnabled, sessionVault, withdrawalApi } from "@/api/runtime";
import { ApiError, isAmbiguousOutcome, isApiRefusal } from "@/api/errors";
import { geoPolicyErrorKind, geoPolicyUserMessage } from "@/api/geo-policy-error";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { binarySessionReady } from "@/lib/binary-session-ready";
import { readWithdrawAttempt } from "@/lib/withdraw-attempt";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { bankDisplayName, createBankWithdrawalApi, hasVerifiedBankIdentity, type BankBeneficiary, type BankConfig, type BankQuote, type BankOrder, type BankIntent, type BankRecovery } from "@/api/bank-withdrawal-api";
import { parseServerTimestamp } from "@/api/server-time";
import { formatBankDateTime } from "@/lib/bank-date";
import { BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE, bankWithdrawalClosed, bankWithdrawalReadIncomplete, bankAccountNotice, bankBeneficiaryReady, bankCanQuote, bankOrderOutcome, bankAmountError, bankMaximumAmount, bankQuoteReady, bankSelectionNeeded, userSelectedBankAvailable } from "@/lib/bank-withdrawal-state";
import { bankDirectory, searchBankDirectory } from "@/lib/bank-directory";
import { requireCryptoUuid } from "@/lib/secure-command-id";
import { navBack, navReplace, navTo, takeNavigationQuery } from "@/lib/route";
import { previousRouteIs } from "@/lib/topup-context";
// #ifdef H5
import { useRouter } from "vue-router";
// #endif

const c = computed(() => useTranslations.value.bankWithdrawal);
const useTranslations = useT();
const bankCopy = computed(() => useTranslations.value.bankSelection);
const app = useApp();
const auth = useAuth();
// #ifdef H5
const routeHistory = useRouter().options.history;
// #endif
const remoteSessionReady = computed(() => binarySessionReady({
  remote: remoteApiEnabled,
  authenticated: auth.isAuthenticated,
  accountId: auth.accountId,
  appAccountKey: app.accountKey,
  sessionUserId: sessionVault.read()?.user.userId ?? null,
}));
const pendingAttempt = ref(remoteSessionReady.value ? readWithdrawAttempt(app.accountKey) : null);
const newWithdrawalAllowed = computed(() => remoteSessionReady.value && !pendingAttempt.value);
function refreshPendingAttempt() {
  pendingAttempt.value = remoteSessionReady.value ? readWithdrawAttempt(app.accountKey) : null;
}
watch([() => app.accountKey, () => app.accountBindingEpoch, remoteSessionReady], refreshPendingAttempt, { flush: "sync" });
const api = createBankWithdrawalApi(apiClient);
const config = ref<BankConfig | null>(null);
const configRefreshFailed = ref(false);
const configReadDenial = ref<unknown>(null);
const configDeniedMessage = computed(() => {
  const cause = configReadDenial.value;
  return cause ? geoPolicyUserMessage(cause, useTranslations.value.geoPolicy) ?? useTranslations.value.rewards.readDenied : "";
});
watch(config, () => { configRefreshFailed.value = false; }, { flush: "sync" });
const quote = ref<BankQuote | null>(null);
const bankRejectedQuoteNo = ref<string | null>(null);
const bankRequiredByServer = ref(false);
const refusedQuoteNo = ref<string | null>(null);
type QuoteAdmissionRefusal = "channel" | "j1" | "policy";
const admissionRefusal = ref<{ quoteNo: string; reason: QuoteAdmissionRefusal } | null>(null);
const quoteJ1State = ref<"ENABLED" | "DISABLED" | "UNKNOWN">("UNKNOWN");
const order = ref<BankOrder | null>(null);
const operationBusy = ref(false);
const openingOriginalQuote = ref(false);
const busy = computed(() => operationBusy.value || openingOriginalQuote.value);
const silentRead = ref(false);
const readingConfig = ref(false);
// Any config read, cold or warm, leaves the page free to navigate (03 §3.4, §3.5.2); writes (quote, submit, abandon) lock it.
const configReadInFlight = ref(false);
const navigationLocked = computed(() => operationBusy.value && !configReadInFlight.value);
const quoteReadDenial = ref<ApiError | null>(null);
const quoteReadFailed = ref(false);
const operationError = ref("");
// A region that cannot be confirmed is said as a result: the page has no retry here (06 §6.1), as on the bank top-up.
const error = computed(() => quoteReadDenial.value
  ? geoPolicyErrorKind(quoteReadDenial.value) === "unavailable" ? useTranslations.value.topupChrome.regionUnavailable
    : geoPolicyUserMessage(quoteReadDenial.value, useTranslations.value.geoPolicy) ?? useTranslations.value.rewards.readDenied
  : operationError.value);
const configPresentation = ref<{ owner: string; epoch: number; value: BankConfig } | null>(null);
const displayConfig = computed(() => {
  const snapshot = configPresentation.value;
  if (!snapshot || snapshot.owner !== app.accountKey || snapshot.epoch !== app.accountBindingEpoch) return null;
  return config.value ?? (busy.value && !error.value ? snapshot.value : null);
});
const uncertain = ref(false);
// The original quote is unconfirmed and its read is denied (R4′): the page shows one held result instead of the auto-confirm status.
const quoteHeld = computed(() => uncertain.value && !!quoteReadDenial.value && !order.value);
// Which loaded layout a still placeholder stands in for while nothing can show yet (03 §3.4): the ?order= receipt, else the
// account step; none once there is content or a failure to show. A function, not a computed: requestedOrder is a plain let.
function stillPlaceholder(): "receipt" | "account" | null {
  if (remoteSessionReady.value && (order.value || uncertain.value || displayConfig.value || error.value || (requestedOrder === null && pendingAttempt.value))) return null;
  return requestedOrder === null ? "account" : "receipt";
}
const pendingQuoteNo = ref<string | null>(null);
const amount = ref("");
const formStep = ref<"account" | "amount">("account");
const j1Closed = ref(false);
const showingAccountStep = computed(() => formStep.value === "account" && !quote.value && !order.value
  && !uncertain.value && !pendingAttempt.value && displayConfig.value?.unresolvedIntent === null);
const accountJ1Closed = computed(() => showingAccountStep.value && j1Closed.value
  && displayConfig.value?.enabled === true && displayConfig.value.capacity?.withdrawalEnabled === false);
const bankSelectionRequired = computed(() => bankRequiredByServer.value || bankSelectionNeeded(config.value));
const orderCanCompleteBank = computed(() => {
  const receipt = order.value;
  if (!receipt || receipt.providerState !== "READY" || receipt.bank.bankCode || bankOrderOutcome(receipt) !== "review") return false;
  const evidence = receipt.settlementEvidence;
  return !evidence || (evidence.status === "unconfirmed" && !evidence.providerOrderId && evidence.providerStatus === null);
});
const orderNeedsBank = computed(() => orderCanCompleteBank.value && bankSelectionNeeded(config.value));
const bankSelectionMode = computed(() => userSelectedBankAvailable(config.value));
const quoteBankSelectionBlocked = computed(() => !!quote.value && (bankRejectedQuoteNo.value === quote.value.quoteNo
  || (config.value?.bankSelection === "USER_SELECTED" && !quote.value.bankCode)));
const banks = computed(() => bankDirectory(bankSelectionMode.value ? config.value?.banks ?? [] : []));
const searchBanks = (query: string) => searchBankDirectory(banks.value.all, query);
const selectedBankCode = ref("");
const selectedBank = computed(() => banks.value.all.find(bank => bank.code === selectedBankCode.value) ?? null);
type BankCompletion = { key: string; bankCode: string; beneficiary: BankBeneficiary; receipt?: BankBeneficiary };
const bankCompletion = ref<BankCompletion | null>(null);
const bankSavePhase = ref<"idle" | "saving" | "uncertain" | "confirming" | "saved">("idle");
const canCompleteBank = computed(() => bankSelectionNeeded(config.value)
  && (!order.value || orderCanCompleteBank.value)
  && !!config.value?.beneficiary?.beneficiaryNo && !configRefreshFailed.value && !configReadDenial.value
  && canReadVisibleBankPage());
const canSelectBank = computed(() => canCompleteBank.value && !bankCompletion.value && !busy.value);
const canReplayBankSelection = computed(() => bankSavePhase.value === "uncertain"
  && (!order.value || orderCanCompleteBank.value)
  && bankSelectionMode.value && canReadVisibleBankPage() && !configReadDenial.value
  && !!bankCompletion.value && config.value?.beneficiary?.beneficiaryNo === bankCompletion.value.beneficiary.beneficiaryNo);
const canRetryBankSelection = computed(() => canReplayBankSelection.value && !busy.value);
const canSaveBankSelection = computed(() => (canSelectBank.value && !!selectedBank.value) || canRetryBankSelection.value);
const pickerOpen = ref(false);
const showBankCompletion = computed(() => !quote.value && formStep.value === "account"
  && !!displayConfig.value?.beneficiary && !bankWithdrawalClosed(displayConfig.value)
  && (bankSelectionRequired.value || !!bankCompletion.value));
const showOrderBankCompletion = computed(() => orderCanCompleteBank.value
  && (orderNeedsBank.value || !!bankCompletion.value));
const chosenBankName = computed(() => selectedBank.value?.name
  ?? banks.value.all.find(bank => bank.code === bankCompletion.value?.bankCode)?.name ?? null);
const completeTrayNote = computed(() => {
  if (!showBankCompletion.value || bankSavePhase.value !== "idle" || canSelectBank.value || busy.value) return "";
  if (configRefreshFailed.value) return c.value.capacityUnavailable;
  if (!newWithdrawalAllowed.value && pendingAttempt.value) return c.value.resumeUsdt;
  return "";
});
const orderCompleteTrayNote = computed(() => {
  if (!showOrderBankCompletion.value || bankSavePhase.value !== "idle" || canSelectBank.value || busy.value) return "";
  if (configRefreshFailed.value) return c.value.capacityUnavailable;
  return "";
});
function openBankPicker(source: "choose" | "selected") {
  if (!canSelectBank.value) return;
  if (typeof document !== "undefined") {
    const id = source === "selected" ? "bank-complete-selected" : "bank-complete-choose";
    const trigger = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (trigger && document.activeElement !== trigger) trigger.focus({ preventScroll: true });
  }
  pickerOpen.value = true;
}
watch(canSelectBank, allowed => { if (!allowed) pickerOpen.value = false; });
watch(bankSelectionRequired, required => {
  if (required && !quote.value && !order.value) formStep.value = "account";
});
const accepted = ref(false);
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
let requestedOrder: string | null = null;
let capacityRefusalQuoteNo: string | null = null;
let lastCapacityResetRead = "";
let revision = 0;
let alive = true;
const visible = ref(false);
const pendingKey = () => `nexgrid.bank-withdraw.pending:${app.accountKey}`;
function readPendingQuoteNo(): string | null {
  const pending: unknown = uni.getStorageSync(pendingKey());
  return typeof pending === "string" && /^BQ-[a-f0-9]{32}$/.test(pending) ? pending : null;
}
const admissionRefusalKey = () => `${pendingKey()}:channel-refused`;
function quoteAdmissionRefusal(quoteNo: string): QuoteAdmissionRefusal | undefined {
  if (admissionRefusal.value?.quoteNo === quoteNo) return admissionRefusal.value.reason;
  const stored = uni.getStorageSync(admissionRefusalKey());
  if (stored === quoteNo) return "channel"; // Existing device records stored the B205 quote number alone.
  if (stored?.quoteNo === quoteNo && ["channel", "j1", "policy"].includes(stored.reason)) return stored.reason;
}
function clearQuoteAdmissionRefusal(quoteNo: string) {
  if (!quoteAdmissionRefusal(quoteNo)) return;
  uni.removeStorageSync(admissionRefusalKey());
  admissionRefusal.value = null;
  quoteJ1State.value = "UNKNOWN";
}
const currentQuoteAdmissionRefusal = computed(() => quote.value && quoteAdmissionRefusal(quote.value.quoteNo));
// Display only: the first submit came back BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE (board D01); other admission refusals keep their tray.
const channelRefused = computed(() => currentQuoteAdmissionRefusal.value === "channel");
const money = (value: number) => formatAmount(value);
// Quote, confirm and result amounts (principal, fee, net, refund): two decimals cut off, never rounded. Display only.
const usdt2 = (value: number) => formatTruncatedAmount(value);
const displayDate = (value: string) => formatBankDateTime(value, dateLocale());
// The next-withdrawal moment as one unit (03 §3.6.1): minutes and UTC+7, no-break spaces so date, time and zone never split.
const resetTime = (value: string) => formatBankDateTime(value, dateLocale(), false).replace(/ /g, "\u00A0");
const quoteExpired = computed(() => !!quote.value && (parseServerTimestamp(quote.value.expiresAt) ?? 0) <= now.value);
const quoteLimitsChanged = computed(() => {
  const current = quote.value;
  if (!current) return false;
  if (refusedQuoteNo.value === current.quoteNo || currentQuoteAdmissionRefusal.value === "policy") return true;
  const policy = config.value?.policy;
  return !!policy && (current.amountUsdt < policy.minAmountUsd || current.amountUsdt > policy.maxAmountUsd
    || (current.d7Version !== undefined && policy.version > current.d7Version));
});
const canSubmit = computed(() => newWithdrawalAllowed.value && !submitReason.value && accepted.value && !!quote.value && !quoteExpired.value && !uncertain.value && config.value?.enabled === true
  && config.value.capacity?.withdrawalEnabled === true
  && config.value.unresolvedIntent !== undefined && config.value.unresolvedIntent?.state !== "MULTIPLE"
  && !bankSelectionRequired.value && !quoteBankSelectionBlocked.value && !bankCompletion.value
  && bankBeneficiaryReady(config.value.beneficiary, config.value) && bankQuoteReady(quote.value, config.value));
const multipleIntents = computed(() => config.value?.unresolvedIntent?.state === "MULTIPLE" ? config.value.unresolvedIntent.intents : []);
const displayIntents = computed(() => !quote.value && !pendingQuoteNo.value && displayConfig.value?.unresolvedIntent?.state === "MULTIPLE"
  ? displayConfig.value.unresolvedIntent.intents : []);
const configBlockReason = computed(() => {
  const shown = displayConfig.value;
  if (!shown) return "";
  if (bankWithdrawalClosed(shown)) return c.value.unavailable;
  if (bankCompletion.value) return bankCopy.value.confirming;
  if (bankRequiredByServer.value || bankSelectionNeeded(shown)) return bankCopy.value.completeHint;
  if (accountJ1Closed.value) return useTranslations.value.walletV3.submitReasonWithdrawalClosed;
  if (bankWithdrawalReadIncomplete(shown)) return c.value.capacityUnavailable;
  if (!shown.enabled) return c.value.unavailable;
  if (shown.beneficiary && !bankBeneficiaryReady(shown.beneficiary, shown)) {
    const notice = bankAccountNotice(shown.beneficiary, shown);
    return notice === "bankNeeded" ? bankCopy.value.completeHint : c.value.accountStatus[notice];
  }
  if (shown.beneficiary && (!shown.policy || !shown.capacity)) return c.value.capacityUnavailable;
  if (shown.capacity?.withdrawalEnabled === false) return c.value.capacityUnavailable;
  if (shown.capacity?.dailyRemainingCount === 0) return format(c.value.dailyExhausted, { time: resetTime(shown.capacity.dailyCountResetAt) });
  if (configRefreshFailed.value && shown.beneficiary) return c.value.capacityUnavailable;
  // Balance reasons need a bound account: unbound, the only action is 添加收款账户.
  if (shown.beneficiary && shown.policy && shown.capacity && shown.capacity.maxWithdrawableUsdt < shown.policy.minAmountUsd) {
    return format(c.value.balanceBelowMin, { min: usdt2(shown.policy.minAmountUsd) });
  }
  if (shown.beneficiary && shown.capacity && quote.value && shown.capacity.maxWithdrawableUsdt < quote.value.amountUsdt) return c.value.amountErrors.balance;
  return "";
});
const quoteAdmissionBlock = computed(() => {
  if (currentQuoteAdmissionRefusal.value === "j1") return quoteJ1State.value === "DISABLED"
    ? useTranslations.value.walletV3.submitReasonWithdrawalClosed : c.value.capacityUnavailable;
  if (currentQuoteAdmissionRefusal.value === "channel")
    return configRefreshFailed.value || !config.value ? c.value.capacityUnavailable : c.value.unavailable;
  return "";
});
const submitReason = computed(() => {
  if (!quote.value || quoteExpired.value) return "";
  // Channel, account, limits and daily count come first (PRD); a stale quote is said only when none applies. Both still block.
  return (currentQuoteAdmissionRefusal.value === "j1" ? quoteAdmissionBlock.value : "")
    || configBlockReason.value || quoteAdmissionBlock.value
    || (multipleIntents.value.length ? c.value.multipleIntents : "")
    || (quoteLimitsChanged.value ? c.value.quoteLimitsChanged : "");
});
// Display only, the one tray line above 确认提现 (03 §3.1 bottom bar). Order: channel, account, limits and count; the quote's
// unverified routing and a pending USDT withdrawal; a stale quote; the unticked confirmation. The guards stay as they are.
const submitNote = computed(() => {
  if (!quote.value || quoteExpired.value) return "";
  return (currentQuoteAdmissionRefusal.value === "j1" ? quoteAdmissionBlock.value : "")
    || configBlockReason.value || quoteAdmissionBlock.value
    || (multipleIntents.value.length ? c.value.multipleIntents : "")
    || (quoteBankSelectionBlocked.value ? c.value.quoteLimitsChanged : "")
    || (!bankQuoteReady(quote.value, config.value) ? c.value.bankRoutingUnverified : "")
    || (pendingAttempt.value ? c.value.resumeUsdt : "")
    || (quoteLimitsChanged.value ? c.value.quoteLimitsChanged : "")
    || (!accepted.value ? c.value.consentRequired : "");
});
// The quote tray carries the reason, so the pending-USDT notice keeps only its way out.
const pendingInTray = computed(() => !!quote.value && !quoteExpired.value);
// The card tag: a short word, green only when a withdrawal can start; a closed channel reads 暂不可用 like the tray (04.4, 03 §3.8).
const cardTag = computed(() => {
  const shown = displayConfig.value, c0 = c.value;
  if (shown && !bankWithdrawalClosed(shown) && bankSelectionRequired.value
    && (bankSavePhase.value === "saving" || bankSavePhase.value === "confirming")) {
    return { tone: "warning", label: bankCopy.value.bankNeeded } as const;
  }
  if (accountJ1Closed.value && !bankSelectionRequired.value) return { tone: "warning", label: c0.tagUnavailable } as const;
  if (configReadInFlight.value || configRefreshFailed.value || !shown) return { tone: "warning", label: c0.loading } as const;
  if (!bankWithdrawalClosed(shown) && bankSelectionRequired.value) return { tone: "warning", label: bankCopy.value.bankNeeded } as const;
  if (bankWithdrawalReadIncomplete(shown)
    || shown.enabled && shown.beneficiary && (!shown.policy || !shown.capacity || shown.capacity.withdrawalEnabled === false)) {
    return { tone: "warning", label: c0.loading } as const;
  }
  if (!shown.enabled) return { tone: "warning", label: c0.tagUnavailable } as const;
  if (!shown.beneficiary) return { tone: "warning", label: c0.unbound } as const;
  if (!bankBeneficiaryReady(shown.beneficiary, shown)) return { tone: "warning", label: bankAccountNotice(shown.beneficiary, shown) === "unverified" ? c0.tagUnverified : c0.tagUnavailable } as const;
  if (configBlockReason.value) return { tone: "warning", label: c0.tagUnavailable } as const;
  return { tone: "success", label: c0.available } as const;
});
const outcome = computed(() => order.value ? bankOrderOutcome(order.value) : "review");
const terminal = computed(() => !!order.value && ["paid", "refunded"].includes(outcome.value));
const statusLabel = computed(() => c.value[outcome.value]);
// Status map (DS 03 §3.8): paid = success, refunded = neutral, waiting / in transfer / under review = warning.
const resultTone = computed(() => outcome.value === "paid" ? "success" : outcome.value === "refunded" ? "neutral" : "warning");
const recipient = computed(() => order.value?.bank ?? quote.value ?? displayConfig.value?.beneficiary);
const recipientBankName = computed(() => bankDisplayName(recipient.value, displayConfig.value));
const beneficiaryBankName = computed(() => bankDisplayName(displayConfig.value?.beneficiary, displayConfig.value));
const quoteBankName = computed(() => bankDisplayName(quote.value, displayConfig.value));
const orderBankName = computed(() => bankDisplayName(order.value?.bank, displayConfig.value));
const canContinue = computed(() => newWithdrawalAllowed.value && !order.value && !bankSelectionRequired.value && !bankCompletion.value
  && bankCanQuote(config.value) && !configBlockReason.value);
const amountProblem = computed(() => bankAmountError(amount.value, config.value));
const quoteDisabled = computed(() => busy.value || !canContinue.value || !!amountProblem.value);
const maxAmount = computed(() => bankMaximumAmount(config.value));
// Card/row tail as "•••• 1234"; the masked prefix comes from the server.
function dots(masked: string): string { return masked.replace(/^[*•]+/, "•••• "); }
// Quote ring: share of the quote window still left. The quote carries only its expiry, so the window starts
// when this page first sees the quote; the seconds shown are the server countdown itself.
const quoteIssuedAt = ref<number | null>(null);
watch(() => quote.value?.quoteNo, (quoteNo) => { quoteIssuedAt.value = quoteNo ? now.value : null; });
const quoteRatio = computed(() => {
  const end = parseServerTimestamp(quote.value?.expiresAt) ?? 0, start = quoteIssuedAt.value ?? 0;
  return end > start ? Math.min(1, Math.max(0, (end - now.value) / (end - start))) : 0;
});
const secondsLeft = computed(() => Math.max(0, Math.ceil(((parseServerTimestamp(quote.value?.expiresAt) ?? 0) - now.value) / 1000)));
const title = computed(() => quote.value ? c.value.confirmTitle : formStep.value === "amount" ? c.value.amountTitle : c.value.recipientTitle);
const feeNote = computed(() => displayConfig.value?.policy ? format(c.value.feeNote, { rate: formatHowNumber(displayConfig.value.policy.feeRatePct, dateLocale()), min: money(displayConfig.value.policy.feeMinUsd), max: money(displayConfig.value.policy.feeMaxUsd) }) : "");
const quoteReason = computed(() => {
  if (!quoteDisabled.value) return "";
  if (configBlockReason.value) return configBlockReason.value;
  if (displayConfig.value && !displayConfig.value.beneficiary) return c.value.unboundNotice;
  const problem = bankAmountError(amount.value, displayConfig.value);
  if (!problem || problem === "unavailable") return busy.value ? c.value.loading : "";
  return problem === "format" && !amount.value.trim() ? useTranslations.value.walletV3.submitReasonAmountRequired : c.value.amountErrors[problem];
});
const continueReason = computed(() => configBlockReason.value || (busy.value && displayConfig.value?.beneficiary ? c.value.loading : ""));
function format(template: string, values: Record<string, string | number>) { return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? "")); }
// ── 提现说明:只在拿到单笔限额（policy）时出现。'submit' 是提交前的同一个弹窗,报价失效时收起。──
const rulesMode = ref<"read" | "submit" | null>(null);
const rulesReady = computed(() => !!displayConfig.value?.policy);
const rulesItems = computed(() => {
  const policy = displayConfig.value?.policy, r = c.value.rules;
  if (!policy) return [];
  const items: RuleItem[] = [
    { title: r.amountTitle, body: r.amountBody, figures: { range: `${formatGroupedAmount(policy.minAmountUsd, "full")}–${formatGroupedAmount(policy.maxAmountUsd, "full")}\u00A0USDT` } },
    { title: r.etaTitle, body: r.etaBody, figures: { window: r.window, weekend: r.weekend } },
    { title: r.feeTitle, body: r.feeBody },
    { title: r.accountTitle, body: r.accountBody },
  ];
  return items;
});
watch(() => !!quote.value && !quoteExpired.value, (live) => { if (!live && rulesMode.value === "submit") rulesMode.value = null; });
function confirmSubmit() {
  refreshPendingAttempt();
  if (busy.value || !canSubmit.value || uncertain.value) return;
  if (rulesReady.value) rulesMode.value = "submit";
  else void submit();
}
function rulesPrimary() {
  const submitting = rulesMode.value === "submit";
  rulesMode.value = null;
  if (submitting) void submit();
}
function continueWithdrawal() { if (!busy.value && canContinue.value) formStep.value = "amount"; }
function useMax() { if (!busy.value && canContinue.value && maxAmount.value > 0) amount.value = maxAmount.value.toFixed(6).replace(/\.?0+$/, ""); }
function toggleConsent() {
  if (!busy.value && !quoteExpired.value && !currentQuoteAdmissionRefusal.value) accepted.value = !accepted.value;
}
function toMethods() {
  const methods = "/pages/me/wallet-withdraw-method";
  if (previousRouteIs("pages/me/wallet-withdraw-method")) navBack(methods);
  else void navReplace(methods);
}
function goBack() {
  if (navigationLocked.value) return;
  if (currentQuoteAdmissionRefusal.value) { toMethods(); return; }
  // The quote reference is saved, so leaving is safe; the result is read again on return.
  if (uncertain.value || (quote.value && configReadInFlight.value)) {
    invalidateOriginalQuoteRead();
    navBack("/pages/me/wallet-withdraw-method");
    return;
  }
  if (quote.value) { void abandon(); return; }
  if (!order.value && formStep.value === "amount") { formStep.value = "account"; return; }
  navBack("/pages/me/wallet-withdraw-method");
}
function backToWallet() { if (!navigationLocked.value) navTo("/pages/me/me"); }
function openUsdt() {
  if (navigationLocked.value || !remoteSessionReady.value || !pendingAttempt.value) return;
  invalidateOriginalQuoteRead();
  navTo("/pages/me/wallet-withdraw");
}
function scope(id: number) {
  const owner = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  return () => alive && revision === id && app.accountKey === owner && app.accountBindingEpoch === epoch
    && apiRuntimeConfig.environment === environment && apiRuntimeConfig.baseUrl === baseUrl;
}
// Invalid references and authoritative not-found responses share the dead-link result.
const orderRouteInvalid = ref(false);
function report(err: unknown) {
  if (!config.value) configPresentation.value = null;
  if (requestedOrder !== null) {
    orderRouteInvalid.value = (err instanceof Error && err.message === "BANK_ORDER_ROUTE_INVALID")
      || isApiRefusal(err, 404, "BANK_WITHDRAWAL_NOT_FOUND");
  }
  operationError.value = c.value.error;
}
async function run(action: (current: () => boolean) => Promise<void>, quietRead = false) {
  await orderRead?.catch(() => {}); // Continue the explicit action even when the read failed.
  if (!canReadVisibleBankPage()) return;
  if (busy.value) return;
  const current = scope(++revision); operationBusy.value = true; silentRead.value = quietRead; operationError.value = "";
  try { await action(current); } catch (err) {
    if (current()) {
      if (readingConfig.value) throw err;
      report(err);
    }
  } finally {
    if (current()) { readingConfig.value = false; configReadInFlight.value = false; operationBusy.value = false; silentRead.value = false; }
  }
}
function load() {
  if (pendingQuoteNo.value || j1RecoveryQuoteNo()) return retryOriginalQuote(true);
  return loadConfig(false);
}
function applyBankConfig(loaded: BankConfig, owner: string, epoch: number) {
  if (!loaded.enabled || loaded.capacity?.withdrawalEnabled === true) j1Closed.value = false;
  config.value = loaded;
  configPresentation.value = { owner, epoch, value: loaded };
  if (userSelectedBankAvailable(loaded)) bankRequiredByServer.value = false;
  const receipt = bankCompletion.value?.receipt, beneficiary = loaded.beneficiary;
  if (receipt && beneficiary
    && beneficiary.beneficiaryNo === receipt.beneficiaryNo && beneficiary.bankCode === receipt.bankCode
    && !beneficiary.bankRequired && bankDisplayName(beneficiary, loaded)) {
    bankCompletion.value = null;
    selectedBankCode.value = "";
    bankSavePhase.value = "saved";
    toast.success(bankCopy.value.saved);
  }
}
async function loadConfig(recoverConfig: boolean, keepOriginal = false) {
  if (orderRouteInvalid.value || Date.now() < bankPageRetryNotBefore() || (recoverConfig && configReadDenial.value)) return;
  await run(async current => {
    const owner = app.accountKey, epoch = app.accountBindingEpoch;
    const readingReceipt = requestedOrder !== null && !order.value;
    const configOnly = keepOriginal || !!order.value;
    const displayedQuote = quote.value;
    const storedPending = readingReceipt || configOnly ? null : readPendingQuoteNo();
    const pending = storedPending === displayedQuote?.quoteNo ? null : storedPending;
    const warmRead = !readingReceipt && !pending && config.value !== null;
    readingConfig.value = !readingReceipt && !pending && (warmRead || recoverConfig || configOnly);
    configReadInFlight.value = true;
    if (!readingConfig.value && !pending) config.value = null;
    if (!configOnly && !displayedQuote && !pending) accepted.value = false;
    if (readingReceipt) {
      const orderNo = requestedOrder ?? order.value!.withdrawalNo;
      if (!/^WD-[A-Z0-9]+$/.test(orderNo)) throw new Error("BANK_ORDER_ROUTE_INVALID");
      const loadedOrder = await api.get(orderNo);
      if (current()) { order.value = loadedOrder; uncertain.value = false; }
      return;
    }
    if (pending) {
      await readOriginalQuote(pending, { recoverDenied: true });
      return;
    }
    let loaded: BankConfig;
    try {
      loaded = await api.config();
    } catch (err) {
      if (current()) {
        if (isReadAuthorizationDenial(err)) {
          configReadDenial.value = err;
          configPresentation.value = null;
          config.value = null;
        }
        configRefreshFailed.value = true;
        if (order.value) return;
        if (warmRead && !recoverConfig && !configReadDenial.value) return;
      }
      throw err;
    }
    if (!current() || (recoverConfig && readingConfig.value && !canReadVisibleBankPage())) return;
    readingConfig.value = false;
    configReadDenial.value = null;
    applyBankConfig(loaded, owner, epoch);
    if (configOnly) return;
    const nextQuoteNo = selectConfiguredIntent(loaded, displayedQuote);
    if (nextQuoteNo) await readOriginalQuote(nextQuoteNo, { recoverDenied: true });
  }, order.value !== null || config.value !== null);
}

function selectConfiguredIntent(loaded: BankConfig, displayedQuote: BankQuote | null = null): string | null {
  const unresolved = loaded.unresolvedIntent;
  if (unresolved?.state === "MULTIPLE") {
    quote.value = null;
    uncertain.value = true;
    return null;
  }
  const intent = unresolved?.intents[0];
  if (displayedQuote && (!intent || (intent.state === "NOT_SUBMITTED" && intent.quoteNo === displayedQuote.quoteNo))) return null;
  if (intent) {
    uncertain.value = true;
    pendingQuoteNo.value = intent.quoteNo;
    return intent.quoteNo;
  }
  if (unresolved === null) {
    quote.value = null;
    uncertain.value = false;
  }
  return null;
}

function canReadVisibleBankPage(): boolean {
  return visible.value && remoteSessionReady.value && auth.isAuthenticated && foregroundReadAllowed();
}

// Bank capacity projects both an explicit J1 closure and an unknown switch to false.
// Classified while an original quote is still shown, so returning to the account step already knows.
watch([canReadVisibleBankPage, () => !!order.value, config], async ([active, hasOrder, loaded]) => {
  if (!active || hasOrder || j1Closed.value || !loaded?.enabled || !loaded.policy
    || loaded.capacity?.withdrawalEnabled !== false || Date.now() < (withdrawalApi.policyRetryNotBefore?.() ?? 0)) return;
  const current = scope(revision);
  const policy = await withdrawalApi.policy().catch(() => null);
  if (policy?.j1State === "DISABLED" && current() && canReadVisibleBankPage()
    && !order.value && config.value === loaded) j1Closed.value = true;
});

function canPollOrder(): boolean {
  return canReadVisibleBankPage() && !!order.value
    && !terminal.value;
}

function canRecoverQuote(): boolean {
  return canReadVisibleBankPage() && uncertain.value && !order.value && !!pendingQuoteNo.value;
}
const readingOrder = ref(false);
const orderPollingUnblocked = computed(() => !busy.value || bankSavePhase.value === "saving" || bankSavePhase.value === "confirming");
let orderRead: Promise<void> | null = null;
let orderReadGeneration = 0;
function pollOrder(): Promise<void> {
  if (orderRead) return orderRead;
  const snapshot = order.value;
  const session = sessionVault.read();
  if (!snapshot || !canPollOrder() || !orderPollingUnblocked.value
      || !session?.accessToken || app.accountKey !== `user:${session.user.userId}`) return Promise.resolve();
  const readRevision = revision;
  const generation = orderReadGeneration;
  const owner = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const current = () => generation === orderReadGeneration && canPollOrder() && order.value === snapshot
    && revision === readRevision && app.accountKey === owner && app.accountBindingEpoch === epoch
    && apiRuntimeConfig.environment === environment && apiRuntimeConfig.baseUrl === baseUrl;
  readingOrder.value = true;
  const read = Promise.resolve().then(async () => {
    if (!current()) return;
    const loaded = await api.get(snapshot.withdrawalNo);
    if (!current()) return;
    order.value = loaded;
    if (terminal.value) toast.success(statusLabel.value);
  }).finally(() => {
    if (orderRead === read) { orderRead = null; readingOrder.value = false; }
  });
  orderRead = read;
  return read;
}

useAutoRecovery({
  failed: () => canPollOrder() && orderPollingUnblocked.value && !readingOrder.value,
  retry: pollOrder,
  repeatMs: 15_000,
});

let originalQuoteRead: Promise<boolean> | null = null;
let originalQuoteReadGeneration = 0;
function invalidateOriginalQuoteRead() {
  originalQuoteReadGeneration++;
  originalQuoteRead = null;
  openingOriginalQuote.value = false;
}

function readOriginalQuote(quoteNo: string, { opening = false, recoverDenied = false, notify = false, background = false } = {}): Promise<boolean> {
  if (!canReadVisibleBankPage() || (pendingQuoteNo.value && pendingQuoteNo.value !== quoteNo)) return Promise.resolve(false);
  if (originalQuoteRead) return originalQuoteRead;
  if (background && (j1RecoveryQuoteNo() !== quoteNo || busy.value)) return Promise.resolve(false);
  if (!background) {
    pendingQuoteNo.value = quoteNo;
    uncertain.value = true;
  }
  if ((quoteReadDenial.value && !recoverDenied) || Date.now() < api.quoteRetryNotBefore(quoteNo)) {
    if (!quoteReadDenial.value) quoteReadFailed.value = true;
    return Promise.resolve(false);
  }

  const generation = originalQuoteReadGeneration, readRevision = revision;
  const owner = app.accountKey, epoch = app.accountBindingEpoch;
  const { environment, baseUrl } = apiRuntimeConfig;
  const current = () => generation === originalQuoteReadGeneration && revision === readRevision
    && (background ? canReadVisibleBankPage() && !quoteExpired.value && quote.value?.quoteNo === quoteNo
      : canRecoverQuote() && pendingQuoteNo.value === quoteNo)
    && app.accountKey === owner && app.accountBindingEpoch === epoch
    && apiRuntimeConfig.environment === environment && apiRuntimeConfig.baseUrl === baseUrl;
  openingOriginalQuote.value = opening;
  const read = Promise.resolve().then(async () => {
    if (!current()) return false;
    let recovered: BankRecovery;
    try {
      recovered = await api.recover(quoteNo);
    } catch (cause) {
      if (!current() || background) return true;
      if (cause instanceof ApiError && !cause.sessionEndedReason && isReadAuthorizationDenial(cause)) {
        quote.value = null;
        rulesMode.value = null;
        quoteReadDenial.value = cause;
      } else if (!quoteReadDenial.value) {
        quoteReadFailed.value = true;
        if (!isTransientReadFailure(cause)) operationError.value = c.value.error;
      }
      return true;
    }
    if (!current()) return true;
    quoteReadDenial.value = null;
    quoteReadFailed.value = false;
    operationError.value = "";
    const closed = recovered.state === "ABANDONED" || recovered.state === "EXPIRED";
    const refreshCapacity = recovered.state === "NOT_SUBMITTED" && capacityRefusalQuoteNo === quoteNo;
    const refusal = quoteAdmissionRefusal(quoteNo);
    const refreshAdmission = recovered.state === "NOT_SUBMITTED" && refusal;
    let loaded: BankConfig | undefined;
    if (recovered.state !== "COMMITTED" && (!config.value || closed || refreshCapacity || refreshAdmission)) {
      try {
        loaded = await api.config();
        if (!current()) return true;
        applyBankConfig(loaded, owner, epoch);
      } catch (cause) {
        if (current()) {
          configRefreshFailed.value = true;
          operationError.value = c.value.error;
        }
        if (!refreshAdmission && !(closed && refusal)) return true;
      }
    }
    if (recovered.state === "NOT_SUBMITTED" && refreshAdmission === "j1") {
      const policy = await withdrawalApi.policy().catch(() => null);
      if (!current()) return true;
      quoteJ1State.value = policy?.j1State ?? "UNKNOWN";
      if (quoteJ1State.value === "ENABLED" && loaded?.enabled && loaded.capacity?.withdrawalEnabled === true
          && (parseServerTimestamp(recovered.quote.expiresAt) ?? 0) > Date.now()) clearQuoteAdmissionRefusal(quoteNo);
    }
    if (!current()) return true;
    if (closed && refusal) formStep.value = "amount";
    capacityRefusalQuoteNo = null;
    const switched = applyRecovery(recovered, quoteNo);
    if (closed && loaded && !switched) selectConfiguredIntent(loaded);
    if (notify && !switched && !(recovered.state === "NOT_SUBMITTED" && (configBlockReason.value || quoteAdmissionRefusal(quoteNo)))) {
      const title = recovered.state === "COMMITTED" ? c.value[bankOrderOutcome(recovered)]
        : recovered.state === "NOT_SUBMITTED" ? c.value.confirmTitle : c.value.intentClosed;
      toast.info(title, recovered.state === "NOT_SUBMITTED" ? c.value.confirmHint : undefined);
    }
    return true;
  }).finally(() => {
    if (originalQuoteRead === read) {
      originalQuoteRead = null;
      openingOriginalQuote.value = false;
    }
  });
  originalQuoteRead = read;
  return read;
}

function j1RecoveryQuoteNo() {
  return !uncertain.value && !order.value && !quoteExpired.value && currentQuoteAdmissionRefusal.value === "j1"
    ? quote.value?.quoteNo : undefined;
}
function retryOriginalQuote(recoverDenied = false) {
  const original = pendingQuoteNo.value;
  if (original) return readOriginalQuote(original, { notify: true, recoverDenied });
  const displayed = j1RecoveryQuoteNo();
  return displayed ? readOriginalQuote(displayed, { background: true, recoverDenied }) : Promise.resolve(false);
}
useAutoRecovery({
  active: () => canReadVisibleBankPage() && !busy.value,
  failed: () => (canRecoverQuote() || !!j1RecoveryQuoteNo()) && !quoteReadDenial.value,
  retry: () => retryOriginalQuote(),
  retryNotBefore: () => {
    const displayed = j1RecoveryQuoteNo();
    const original = pendingQuoteNo.value ?? displayed;
    return original ? Math.max(api.quoteRetryNotBefore(original),
      displayed ? Math.max(api.configRetryNotBefore(), withdrawalApi.policyRetryNotBefore?.() ?? 0) : 0) : 0;
  },
  repeatMs: 15_000,
  eventRead: true,
  quiet: () => !quoteReadFailed.value,
});
watch([canReadVisibleBankPage, quoteReadDenial], ([active, denied], _previous, onCleanup) => {
  if (!active || !denied) return;
  onCleanup(registerPageRecovery({
    failed: () => !!quoteReadDenial.value,
    pending: () => originalQuoteRead !== null,
    retry: () => retryOriginalQuote(true),
    quiet: () => false,
  }));
});
// Re-read missing limits and failed refreshes through the same recovery owner (03 §3.5.2).
const limitsMissing = computed(() => !!config.value?.enabled && !!config.value.beneficiary && (!config.value.policy || !config.value.capacity));
const canRereadConfig = () => {
  if (configReadDenial.value) return false;
  if (bankSavePhase.value === "confirming") return true;
  if (order.value) return !config.value || configRefreshFailed.value;
  return !j1RecoveryQuoteNo() && !uncertain.value && (configRefreshFailed.value || bankWithdrawalReadIncomplete(config.value)
    || config.value?.capacity?.withdrawalEnabled === false || limitsMissing.value);
};
const canRereadOrderLink = () => requestedOrder !== null && !order.value && !!error.value && !orderRouteInvalid.value;
function bankPageRetryNotBefore(): number {
  const orderNo = !order.value && requestedOrder;
  return orderNo ? api.orderRetryNotBefore(orderNo) : api.configRetryNotBefore();
}
useAutoRecovery({
  failed: () => canReadVisibleBankPage() && !busy.value && (canRereadConfig() || canRereadOrderLink()),
  retry: () => loadConfig(true, bankSavePhase.value === "confirming"),
  retryNotBefore: bankPageRetryNotBefore,
  repeatMs: 30_000,
});

watch([visible, foregroundReadAllowed, remoteSessionReady, () => auth.isAuthenticated], ([isVisible, allowed, sessionReady, authenticated], [wasVisible, wasAllowed]) => {
  if (!isVisible || !allowed || !sessionReady || !authenticated) return;
  if (quoteReadDenial.value && (!wasVisible || !wasAllowed) && !busy.value) {
    void retryOriginalQuote(true);
    return;
  }
  if (configReadDenial.value && (!wasVisible || !wasAllowed) && !busy.value) {
    void load();
    return;
  }
  if (orderNeedsBank.value && (!wasVisible || !wasAllowed)) {
    void loadConfig(false, true);
    return;
  }
  // Orders and unknown results have one read owner; load() would reset consent.
  if (order.value || uncertain.value || j1RecoveryQuoteNo() || canRereadConfig() || canRereadOrderLink()) return;
  if (!wasVisible || (!config.value && !quote.value)) void load();
});

function applyRecovery(recovered: BankRecovery, quoteNo: string) {
  accepted.value = false;
  if (recovered.state !== "NOT_SUBMITTED") {
    if (uni.getStorageSync(pendingKey()) === quoteNo) uni.removeStorageSync(pendingKey());
    clearQuoteAdmissionRefusal(quoteNo);
    if (bankRejectedQuoteNo.value === quoteNo) bankRejectedQuoteNo.value = null;
  }
  if (recovered.state === "COMMITTED") { order.value = recovered; quote.value = null; }
  else if (recovered.state === "NOT_SUBMITTED") quote.value = recovered.quote;
  else quote.value = null;
  if (!quote.value && bankSelectionRequired.value) formStep.value = "account";
  uncertain.value = false; pendingQuoteNo.value = null;
  const pending = readPendingQuoteNo();
  if (pending && pending !== quoteNo) {
    // Recover the adopted reference with fresh configuration, just like opening its page.
    config.value = null; configPresentation.value = null; amount.value = ""; formStep.value = "account";
    order.value = null; quote.value = null; uncertain.value = true; pendingQuoteNo.value = pending;
    // Every recovery entry point reports this receipt once, before the adopted reference recovers.
    const title = recovered.state === "COMMITTED" ? c.value[bankOrderOutcome(recovered)]
      : recovered.state === "NOT_SUBMITTED" ? c.value.notSubmitted : c.value.intentClosed;
    toast.info(format(useTranslations.value.walletV3.withdrawEarlierOutcome, { outcome: title }),
      useTranslations.value.walletV3.withdrawOtherPending);
    return true;
  }
  if (recovered.state === "COMMITTED") replaceOrderInH5(recovered.withdrawalNo);
  return false;
}
async function openIntent(intent: BankIntent) {
  if (busy.value) return;
  await readOriginalQuote(intent.quoteNo, { opening: true, recoverDenied: true });
}
function manageBank() { if (!navigationLocked.value && !bankCompletion.value && !quote.value && !uncertain.value && !multipleIntents.value.length) navTo("/pages/me/wallet-cards-new?returnTo=%2Fpages%2Fme%2Fwallet-withdraw-bank"); }
function selectBank(code: string) {
  if (canSelectBank.value && banks.value.all.some(bank => bank.code === code)) selectedBankCode.value = code;
}
async function saveBankSelection() {
  refreshPendingAttempt();
  if (!canSaveBankSelection.value) return;
  let readBack = false;
  await run(async current => {
    refreshPendingAttempt();
    const beneficiary = config.value?.beneficiary;
    let operation = bankCompletion.value;
    if (operation ? !canReplayBankSelection.value : !canCompleteBank.value || !selectedBank.value || !beneficiary) return;
    if (!operation && selectedBank.value && beneficiary) {
      try {
        operation = { key: `bank-complete:${requireCryptoUuid()}`, bankCode: selectedBank.value.code, beneficiary };
      } catch {
        toast.error(bankCopy.value.saveError);
        return;
      }
      bankCompletion.value = operation;
    }
    if (!operation) return;
    bankSavePhase.value = "saving";
    try {
      const receipt = await api.completeBank(operation.bankCode, operation.key, operation.beneficiary);
      if (!current()) return;
      bankCompletion.value = { ...operation, receipt };
      bankSavePhase.value = "confirming";
      readBack = true;
    } catch (cause) {
      if (!current()) return;
      const invalid = isApiRefusal(cause, 422, "BANK_CODE_INVALID");
      const beneficiaryChanged = isApiRefusal(cause, 409, "BANK_CODE_ALREADY_SET", "BANK_BENEFICIARY_REQUIRED");
      if (!invalid && !beneficiaryChanged && isAmbiguousOutcome(cause)) {
        bankSavePhase.value = "uncertain";
        return;
      }
      bankCompletion.value = null;
      bankSavePhase.value = "idle";
      readBack = beneficiaryChanged;
      toast.error(invalid ? bankCopy.value.bankInvalid : bankCopy.value.saveError);
    }
  });
  if (readBack) await loadConfig(false, true);
}
function requireBankSelection() {
  bankRequiredByServer.value = true;
  formStep.value = "account";
  accepted.value = false;
}
async function getQuote() {
  refreshPendingAttempt();
  if (!canContinue.value || amountProblem.value || uncertain.value || quote.value) return;
  await run(async current => {
    refreshPendingAttempt();
    if (!canContinue.value || amountProblem.value || uncertain.value || quote.value) return;
    try {
      const value = await api.quote(amount.value.trim().replace(",", "."));
      if (current()) { quote.value = value; accepted.value = false; }
    } catch (cause) {
      if (current() && isApiRefusal(cause, 409, "BANK_CODE_REQUIRED")) {
        requireBankSelection();
        return;
      }
      if (current() && isApiRefusal(cause, 409, BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE)) configRefreshFailed.value = true;
      throw cause;
    }
  });
  if (bankRequiredByServer.value) await loadConfig(false);
}
async function submit() {
  refreshPendingAttempt();
  if (!canSubmit.value || uncertain.value) return;
  const stored = readPendingQuoteNo();
  if (stored && stored !== quote.value?.quoteNo) {
    await readOriginalQuote(stored, { opening: true, recoverDenied: true });
    return;
  }
  await run(async current => {
    refreshPendingAttempt();
    if (!canSubmit.value) return;
    const no = quote.value!.quoteNo;
    const pending = readPendingQuoteNo();
    if (pending && pending !== no) {
      configReadInFlight.value = true;
      await readOriginalQuote(pending, { opening: true, recoverDenied: true });
      return;
    }
    uni.setStorageSync(pendingKey(), no); // Recovery reference only; never persist bank details, OTPs or balances.
    if (uni.getStorageSync(pendingKey()) !== no) throw new Error("BANK_RECOVERY_NOT_DURABLE");
    uncertain.value = true; pendingQuoteNo.value = no;
    try {
      const value = await api.submit(no, `bank-submit:${no}`);
      if (current()) applyRecovery(value, no);
    } catch (cause) {
      if (!current()) throw cause;
      if (isApiRefusal(cause, 409, "BANK_CODE_REQUIRED")) {
        bankRejectedQuoteNo.value = no;
        if (readPendingQuoteNo() === no) uni.removeStorageSync(pendingKey());
        uncertain.value = false; pendingQuoteNo.value = null;
        requireBankSelection();
        return;
      }
      if (isApiRefusal(cause, 409, "BANK_QUOTE_RECONFIRM_REQUIRED")) {
        refusedQuoteNo.value = no;
        if (readPendingQuoteNo() === no) uni.removeStorageSync(pendingKey());
        accepted.value = false; uncertain.value = false; pendingQuoteNo.value = null;
        return;
      }
      if (isApiRefusal(cause, 409, "WITHDRAWAL_BALANCE_LIMIT_EXCEEDED",
        "WITHDRAWAL_RELEASE_BUCKET_INSUFFICIENT", "WITHDRAWAL_DAILY_LIMIT_EXCEEDED")) {
        capacityRefusalQuoteNo = no;
        return;
      }
      const denial = isApiRefusal(cause, 409, BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE) ? "channel"
        : isApiRefusal(cause, 409, "WITHDRAWAL_KILL_SWITCH_DISABLED") ? "j1"
        : isApiRefusal(cause, 409, "WITHDRAWAL_POLICY_VERSION_CONFLICT") ? "policy" : undefined;
      if (denial) {
        admissionRefusal.value = { quoteNo: no, reason: denial };
        accepted.value = false;
        uni.setStorageSync(admissionRefusalKey(), admissionRefusal.value);
        return;
      }
      // A definitive refusal still goes to run's error handler. An unknown result waits for the original quote.
      const refused = isApiRefusal(cause, 409,
        "BANK_QUOTE_ABANDONED", "BANK_QUOTE_EXPIRED", "BANK_WITHDRAWAL_UNRESOLVED_INTENT",
        "BANK_ROUTING_IDENTITY_UNVERIFIED",
        "BANK_BENEFICIARY_REQUIRED", "BANK_BENEFICIARY_CHANGED", "BANK_ORDER_LINK_CONFLICT",
        "WITHDRAWAL_WALLET_UNAVAILABLE", "WITHDRAWAL_WALLET_CONFLICT")
        || isApiRefusal(cause, 503, "BANK_WITHDRAWAL_PROFILE_FORBIDDEN");
      if (refused || !isAmbiguousOutcome(cause)) throw cause;
    }
  });
  if (bankRequiredByServer.value) await loadConfig(false);
  if (pendingQuoteNo.value && quoteAdmissionRefusal(pendingQuoteNo.value)) void readOriginalQuote(pendingQuoteNo.value);
}
async function abandon() {
  if (!quote.value || busy.value || uncertain.value) return;
  let readBack = false;
  await run(async current => {
    if (!quote.value || uncertain.value) return;
    const no = quote.value!.quoteNo;
    uncertain.value = true; pendingQuoteNo.value = no;
    const recovered = await api.abandon(no); if (!current()) return;
    const switched = applyRecovery(recovered, no);
    if (!switched && (recovered.state === "ABANDONED" || recovered.state === "EXPIRED")) {
      formStep.value = bankSelectionRequired.value ? "account" : "amount";
      readBack = true;
    }
  });
  // Keep the account visible and re-read through the config recovery path; a read held by Retry-After is retried by it later.
  if (readBack && Date.now() < bankPageRetryNotBefore()) configRefreshFailed.value = true;
  else if (readBack) await loadConfig(false);
}
async function abandonAndChooseBank() {
  if (!quote.value || !quoteBankSelectionBlocked.value || busy.value || uncertain.value) return;
  await abandon();
  if (order.value || quote.value || uncertain.value || error.value || formStep.value !== "account" || !showBankCompletion.value) return;
  await nextTick();
  openBankPicker("choose");
}
function replaceOrderInH5(orderNo: string | null) {
  // #ifdef H5
  const location = routeHistory.location;
  const question = location.indexOf("?");
  const path = question < 0 ? location : location.slice(0, question);
  if (path !== "/pages/me/wallet-withdraw-bank") return;
  const query = new URLSearchParams(question < 0 ? "" : location.slice(question + 1));
  if (query.get("order") === orderNo) return;
  if (orderNo === null) query.delete("order");
  else query.set("order", orderNo);
  const search = query.toString();
  // Sync the router's history state without navigating or remounting the page.
  routeHistory.replace(search ? `${path}?${search}` : path);
  // #endif
}
async function startNew() {
  refreshPendingAttempt();
  if (!newWithdrawalAllowed.value || !terminal.value || busy.value) return;
  await run(async current => {
    configReadInFlight.value = true;
    const loaded = await api.config();
    if (!current()) return;
    const j1Closed = loaded.enabled && loaded.capacity?.withdrawalEnabled !== true
      && (await withdrawalApi.policy()).j1State === "DISABLED";
    if (!current()) return;
    if (bankWithdrawalClosed(loaded) || j1Closed) { toMethods(); return; }
    replaceOrderInH5(null);
    order.value = null; quote.value = null; requestedOrder = null; amount.value = "";
    formStep.value = "account"; accepted.value = false;
    applyBankConfig(loaded, app.accountKey, app.accountBindingEpoch);
    const nextQuoteNo = selectConfiguredIntent(loaded);
    if (nextQuoteNo) await readOriginalQuote(nextQuoteNo, { recoverDenied: true });
  });
}
function clearScope() {
  invalidateOriginalQuoteRead();
  quoteReadDenial.value = null; quoteReadFailed.value = false;
  pendingQuoteNo.value = refusedQuoteNo.value = capacityRefusalQuoteNo = null; orderReadGeneration++;
  admissionRefusal.value = null; quoteJ1State.value = "UNKNOWN"; j1Closed.value = false;
  bankRejectedQuoteNo.value = null; bankRequiredByServer.value = false;
  bankCompletion.value = null; bankSavePhase.value = "idle"; selectedBankCode.value = ""; pickerOpen.value = false;
  orderRouteInvalid.value = false;
  revision++; configReadDenial.value = null; configPresentation.value = null; config.value = null; quote.value = null; order.value = null; operationBusy.value = false; silentRead.value = false; readingConfig.value = false; configReadInFlight.value = false; operationError.value = ""; uncertain.value = false;
  amount.value = ""; formStep.value = "account"; accepted.value = false; lastCapacityResetRead = "";
}
function invalidate() {
  clearScope();
  if (alive && canReadVisibleBankPage()) void load();
}
watch(() => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, clearScope, { flush: "sync" });
watch(() => [app.accountKey, app.accountBindingEpoch, apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl] as const, invalidate);
onLoad(params => {
  const fallback = new URLSearchParams(takeNavigationQuery("/pages/me/wallet-withdraw-bank")).get("order");
  const value = params?.order ?? fallback;
  requestedOrder = value == null ? null : typeof value === "string" ? value : "";
});
watch(now, () => {
  const resetAt = config.value?.capacity?.dailyCountResetAt;
  if (!canReadVisibleBankPage() || busy.value || quote.value || order.value || uncertain.value || !resetAt || lastCapacityResetRead === resetAt) return;
  if ((parseServerTimestamp(resetAt) ?? Infinity) <= now.value) { lastCapacityResetRead = resetAt; void load(); }
});
function stopTimer() { if (timer) clearInterval(timer); timer = undefined; }
onShow(() => {
  refreshPendingAttempt();
  visible.value = true; now.value = Date.now(); stopTimer(); timer = setInterval(() => { now.value = Date.now(); }, 1000);
});
onHide(() => { visible.value = false; orderReadGeneration++; invalidateOriginalQuoteRead(); stopTimer(); });
onUnload(() => { alive = false; visible.value = false; invalidateOriginalQuoteRead(); stopTimer(); revision++; });
</script>

<style scoped>
.bank-withdraw { padding: 0 16px 40px; color: var(--v5-ink); font-family: var(--font-v5); }
.muted { display: block; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.loading { margin-bottom: 12px; }
.account-card, .amount-card { border-radius: var(--ui-radius-surface); background: var(--v5-surface-2); padding: 18px; margin: 20px 0; }
.amount-card--result { text-align: center; }
.amount-card--result > .first-read__bar { margin-inline: auto; }
.row > .row__account { font-family: var(--font-metric); letter-spacing: .5px; }
.row > .row__bank { flex: 0 1 auto; min-width: 0; white-space: normal; overflow-wrap: break-word; font-weight: 500; color: var(--v5-ink); }
/* D01 warning block (approved 09): warning ink on its 14% tint (light: 6% on the surface), 16px icon, 13/18. */
.warn { display: flex; align-items: flex-start; gap: 10px; margin: 12px 0; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--v5-warning) 14%, transparent); color: var(--v5-warning-ink); font: 400 var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
[data-theme="light"] .warn { background: color-mix(in srgb, var(--v5-warning) 6%, var(--v5-surface)); }
.warn > svg, .warn > .nx-native-svg { flex: none; margin-top: 1px; }
.warn > text { flex: 1 1 0; min-width: 0; overflow-wrap: break-word; }
.chip { display: inline-block; border-radius: 999px; background: var(--v5-surface-2); color: var(--v5-brand); padding: 4px 10px; font-size: 12px; }
/* Page notices (pending, unknown result, routing, limits, daily count): a 16px status icon before the text instead of a
   side stripe (design-rules: warnings in the warning colour with an icon); errors in the error colour, plain facts neutral. */
.notice { --notice-glyph: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 8v4M12 16h.01'/%3E%3C/svg%3E"); display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; color: var(--v5-ink-2); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); margin: 20px 0; }
.notice::before { content: ""; flex: none; width: 16px; height: 16px; margin-top: calc((var(--ui-type-note-lh) - 16px) / 2); background: var(--v5-warning-ink); -webkit-mask: var(--notice-glyph) center / contain no-repeat; mask: var(--notice-glyph) center / contain no-repeat; }
.notice > text { flex: 1 1 0; min-width: 0; overflow-wrap: break-word; }
.notice > .page-action { flex: 1 1 100%; }
.notice.danger::before { background: var(--v5-danger); }
@media (forced-colors: active) { .notice::before { forced-color-adjust: none; background: CanvasText; } }
.danger { color: var(--v5-danger); }
/* Denied read while the original quote is held (R4′): warning icon, the result in main ink 500, then what it means for the
   original and when it is checked again in secondary ink; one group, 4px between lines (01 §1.1.1, 01.3, design-rules). */
.held { display: flex; align-items: flex-start; gap: 8px; margin: 20px 0 0; padding: 0 4px; }
.held:focus { outline: none; }
.held__icon { flex: none; margin-top: 2px; color: var(--v5-warning-ink); }
.held__copy { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.held__title { color: var(--v5-ink); font: 500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
.held__desc { color: var(--v5-ink-3); font: 400 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap: break-word; }
/* 联系客服 under the result's text column (4 inset + 16 icon + 8 gap), 8px below it as a related element (01.3); the shared
   text link (03 §3.9: 13/18, 500, secondary ink, chevron) keeps its 44px target. */
.bank-withdraw .held__link { display: flex; width: max-content; margin: 8px 0 20px 28px; }
/* The expired countdown is a status: warning ink, not the accent (01 §1.1.1 rules 4 and 7: 4.5:1 in light). Compound,
   so it outranks the countdown's own ink further down. */
.cdw__s.warn { color: var(--v5-warning-ink); }
/* In-page buttons are the shared NxButton (03 §3.1); the page sets only layout. Full-width: the USDT entry and the intent
   rows (neutral glass L). Text buttons sit centred on their label
   line with the shared 44px hit layer: 重新加载 in brand; 重新填写金额 and 返回收款账户 give up or step back, so they take
   the shared quiet reverse-action style (.nx-reverse-action: ink-3, 13/18, 400) and do not compete with the bar. */
.page-action { width: 100%; margin-top: 12px; }
.resume-usdt { margin-top: 8px; }
.bank-withdraw .page-action--intent { min-width: 0; }
.bank-withdraw .page-text-action { display: flex; width: max-content; margin: 21px auto 13px; }
/* Margins collapse, so a second text button right below takes 34: the two 44px hit layers keep 8 between them. */
.bank-withdraw .page-text-action + .page-text-action { margin-top: 34px; }
/* NxCheckbox locks at its own 50% (03 §3.3). */
[aria-disabled="true"]:not(.nx-button, .nx-checkbox) { opacity: .5; cursor: default; }
.amount-input { display: flex; align-items: center; gap: 8px; border: 1px solid var(--v5-border-strong); border-radius: 12px; padding: 8px 12px; }
.amount-input input { flex: 1; min-width: 0; font-size: 26px; height: 44px; color: var(--v5-ink); }
.limits { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--v5-ink-3); margin-top: 12px; line-height: 1.5; }
.fee-rule { display: block; margin-top: 6px; }
/* 「提现说明 ›」 under the fee sentence, right-aligned (03 §3.9 文字链接). */
.rules-link { display: flex; justify-content: flex-end; min-height: 44px; align-items: center; margin: 4px 0 0; }
.rules-link :deep(text) { white-space: nowrap; }
.details { margin: 20px 0; }
.row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--v5-border); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); }
/* The label wraps before a value is squeezed: amounts and dates stay on one line, the code ellipsizes in the middle. */
.row > text:first-child { flex: 0 1 auto; min-width: 0; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.row > text:last-child { flex: none; white-space: nowrap; text-align: right; font-variant-numeric: tabular-nums; }
.row--code { align-items: center; }
/* A unit after a figure (01.2): the 辅助数值 role in secondary ink. */
.row__unit { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* Result amount: the 10.1 钱包主金额上限 role (390: 36/44, 360: 32/38), the page's main amount, at 500 (01.2). The unit follows
   a no-break space (03 §3.6.1) instead of a margin. */
.money { display: block; margin-top: 8px; font: 500 var(--ui-type-wallet-amount)/var(--ui-type-wallet-amount-lh) var(--font-amount); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* The ₫ is a currency symbol (01.2): max(12px, .55em), 500, secondary ink, as on the quote ticket. */
.money__unit { color: var(--v5-ink-3); font-size: max(12px, .55em); font-weight: 500; letter-spacing: 0; }
/* Result: centred head, then the amount; actions sit in the fixed bar. */
.result-head { margin: var(--v5-space-2) 0 var(--v5-space-1); }
.intent-code { max-width: 100%; color: inherit; }
/* The confirmation tick: placement only; box, text role, target and lock are NxCheckbox's. */
.consent { margin: 16px 4px 0; }
/* P-45 bank withdrawal: physical bank card, compact account row, amount on glass, quote ticket, fixed actions. */
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* Field names in the 10.1 辅助数值 role. */
.k { display: block; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.hint { display: block; margin-top: 4px; color: var(--v5-ink-3); font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
.hint.pad { margin: 12px 4px 0; }
.bcard { position: relative; display: flex; flex-direction: column; height: 208px; margin-top: 15px; padding: 20px; box-sizing: border-box; overflow: hidden; border-radius: var(--ui-radius-surface); color: color-mix(in srgb, white 96%, transparent);
  --bcard-ok: #9EDC1D; --bcard-warn: #FFCB4D;
  background: radial-gradient(120% 90% at 0% 0%, rgba(255,255,255,.09), transparent 55%), linear-gradient(150deg, #2B2E35, #17191D 55%, #0F1013);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), inset 0 8px 12px -10px rgba(255,255,255,.35), inset 0 -12px 18px -14px rgba(0,0,0,.6), 0 16px 36px rgba(0,0,0,.40); }
/* The card stays dark in both themes; on a light page a lighter, cooler drop shadow keeps it from looking heavy. */
[data-theme="light"] .bcard { box-shadow: inset 0 0 0 1px rgba(255,255,255,.08), inset 0 8px 12px -10px rgba(255,255,255,.35), inset 0 -12px 18px -14px rgba(0,0,0,.6), 0 2px 4px rgba(15,17,22,.10), 0 18px 32px -14px rgba(15,17,22,.40); }
.bcard::before { content: ""; position: absolute; right: -70px; top: -90px; width: 300px; height: 300px; border-radius: 50%; background: repeating-radial-gradient(circle, rgba(255,255,255,.07) 0 1px, transparent 1px 9px); -webkit-mask-image: radial-gradient(circle, #000 0 30%, transparent 71%); mask-image: radial-gradient(circle, #000 0 30%, transparent 71%); pointer-events: none; }
.bcard::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 35%, rgba(255,255,255,.16) 50%, transparent 65%); transform: translateX(-110%); animation: bcard-sweep 1200ms 480ms cubic-bezier(.4,0,.2,1) both; pointer-events: none; }
@keyframes bcard-sweep { to { transform: translateX(110%); } }
.bcard__top { position: relative; display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px; row-gap: 6px; }
.bcard__bk { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: rgba(255,255,255,.10); box-shadow: inset 0 1px 0 rgba(255,255,255,.12); }
.bcard__nm { flex: 1 1 0; min-width: min-content; max-width: calc(100% - 46px); color: color-mix(in srgb, white 72%, transparent); font: 400 13px/18px var(--font-v5); overflow-wrap: break-word; }
.bcard__nm--bank { color: color-mix(in srgb, white 94%, transparent); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
/* The card's NxTag (03 §3.8) in the card-face colours, not the theme's (04.4): available green, otherwise amber; 14% fill,
   24% ring. Size, padding and type stay NxTag's. */
.bcard .bcard__tag { margin-left: auto; --bcard-tag: var(--bcard-ok); background: color-mix(in srgb, var(--bcard-tag) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bcard-tag) 24%, transparent); color: var(--bcard-tag); }
.bcard .bcard__tag.nx-tag--warning { --bcard-tag: var(--bcard-warn); }
.bcard__bot { position: relative; display: flex; align-items: flex-end; justify-content: space-between; margin-top: auto; }
.bcard__lb { display: block; color: color-mix(in srgb, white 55%, transparent); font: 400 12px/16px var(--font-v5); }
.bcard__no { display: block; margin-top: 4px; font: 500 26px/32px var(--font-metric); letter-spacing: .08em; text-shadow: 0 1px 0 rgba(0,0,0,.45); }
.bcard__cur { color: color-mix(in srgb, white 55%, transparent); font: 500 12px/16px var(--font-metric); letter-spacing: .08em; }
.note { display: flex; align-items: flex-start; gap: 8px; margin: 14px 4px 0; color: var(--v5-ink-3); font: 400 12px/18px var(--font-v5); }
.note--debt { color: var(--v5-ink-2); }
.note--debt svg { flex-shrink: 0; margin-top: 2px; color: var(--v5-warning-ink); }
.note > svg, .note > .nx-native-svg { flex: none; margin-top: 2px; }
.acct { display: flex; align-items: center; gap: 12px; min-height: 56px; margin-top: 15px; padding: 8px 14px; box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.acct__ico { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; background: var(--v5-success-soft); color: var(--v5-success-ink); }
.acct__grow { flex: 1; min-width: 0; }
.acct__val { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: var(--v5-space-2); row-gap: 2px; }
.acct__bank { color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.acct__no { display: block; color: var(--v5-ink); font: 500 14px/20px var(--font-metric); }
.complete-bank { display: flex; align-items: center; gap: var(--v5-space-3); min-height: 60px; margin-top: var(--v5-space-3); padding: var(--v5-space-3) var(--v5-space-4); box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); cursor: pointer; transition: opacity 100ms ease; }
.complete-bank:not(.complete-bank--locked):active { opacity: .75; }
.complete-bank:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.complete-bank--locked { cursor: default; }
.complete-bank__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.complete-bank__name { display: block; color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); overflow-wrap: break-word; }
.complete-bank__chev { flex: none; color: var(--v5-ink-4); }
.complete-hint { margin: var(--v5-space-3) 0 0; }
.tray-spin { flex: none; width: 16px; height: 16px; box-sizing: border-box; border-radius: var(--v5-radius-full); border: 2px solid currentColor; border-right-color: transparent; animation: spin 800ms linear infinite; }
.stage { position: relative; margin-top: 12px; }
.aura { position: absolute; inset: -8px -6px; pointer-events: none; }
.aura > view { position: absolute; width: 180px; height: 140px; border-radius: 50%; filter: blur(42px); }
.aura > view:first-child { left: -10px; top: -6px; background: color-mix(in srgb, var(--v5-warning) 22%, transparent); }
.aura > view:last-child { right: -14px; bottom: 10px; background: color-mix(in srgb, var(--v5-brand-2) 26%, transparent); }
[data-theme="light"] .aura > view:first-child { background: color-mix(in srgb, var(--v5-warning) 14%, transparent); }
[data-theme="light"] .aura > view:last-child { background: color-mix(in srgb, var(--v5-brand-2) 16%, transparent); }
/* Amount slab: its amber as one uniform tint (.nx-tint) over the outer aura. */
.slab { --nx-tint: var(--v5-warning); position: relative; padding: 18px 20px 16px; border-radius: var(--v5-radius-xl); }
.slab__head { display: flex; align-items: center; justify-content: space-between; min-height: 32px; }
/* The quote amount: the 10.1 钱包主金额上限 role (390: 36/44, 360: 32/38) at 500 (01.2, as the result amount); the amount
   input keeps its own size (10.2). */
.slab__amt { display: block; margin-top: 4px; color: var(--v5-ink); font: 500 var(--ui-type-wallet-amount)/var(--ui-type-wallet-amount-lh) var(--font-amount); letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
/* The unit beside the amount input in the 辅助数值 role at the unit weight 500 (01.2), secondary ink. */
.slab__unit { margin-left: 6px; color: var(--v5-ink-3); font: 500 var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); letter-spacing: 0; }
/* The quote amount follows the 01.2 anatomy: integer in main ink, decimals and unit in secondary ink, unit max(12px, .4em),
   after a no-break space (03 §3.6.1), not the input row's 6px margin. The unit beside the amount input keeps 12/16 (10.2:
   the amount input is outside the type roles). Descendant, not child: uni-text puts nested text inside its own span. */
.slab__dec { color: var(--v5-ink-3); }
.slab__amt .slab__unit { margin-left: 2px; font-size: max(12px, .4em); }
.slab .amount-input { display: flex; align-items: baseline; gap: 0; margin-top: 4px; padding: 0; border: 0; border-radius: 0; }
.slab .amount-input input { flex: 0 1 auto; max-width: calc(100% - 48px); height: 48px; color: var(--v5-ink); font: 500 40px/48px var(--font-amount); letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.slab .limits { gap: 0; margin-top: 4px; font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); }
.daily { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 12px 4px 0; color: var(--v5-ink-3); font: 400 12px/18px var(--font-v5); }
.ticket { position: relative; margin-top: 12px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.ticket__top { display: flex; align-items: center; justify-content: space-between; padding: 16px 16px 10px; }
.ticket__title { font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.cdw { display: flex; align-items: center; gap: 8px; }
.cdw > svg, .cdw > .nx-native-svg { transform: rotate(-90deg); }
.cdw__trk { fill: none; stroke: color-mix(in srgb, var(--v5-ink) 12%, transparent); stroke-width: 3; }
/* The remaining time comes in as a CSS variable on the real .cdw view: on the App the svg is written through NxNativeSvg,
   and a per-second attribute change would rewrite it (no transition). */
.cdw__val { fill: none; stroke: var(--v5-brand); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 63; stroke-dashoffset: var(--cdw-offset); transition: stroke-dashoffset 1s linear; }
/* A live figure: the 行内数值 role in mono (01.2, 10.1). */
.cdw__s { color: var(--v5-ink); font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); }
.ticket__rows { padding: 0 16px 12px; }
.qrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 36px; }
/* Fee, net and rate are plain list figures (01.2): the interface face's tabular digits in the list-subtitle role, main ink,
   as the result rows below show the same fee and net. */
.qrow__v { color: var(--v5-ink); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); font-variant-numeric: tabular-nums; }
.qrow__v--bank { font-weight: 500; text-align: right; overflow-wrap: break-word; }
.tear { position: relative; height: 0; margin: 0 18px; border-top: 1.5px dashed var(--v5-border-strong); }
.tear::before, .tear::after { content: ""; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: 50%; background: var(--v5-bg); }
.tear::before { left: -28px; } .tear::after { right: -28px; }
.ticket__net { padding: 14px 16px 16px; }
.ticket__net > .k:first-child { padding-top: 3.5px; }
/* The bank amount in main ink like both confirms: success colour is for status only (01 §1.1.1 rule 4); the ₫ symbol
   follows the 01.2 amount anatomy (max(12px, .55em), 500, secondary ink). Size: the 10.1 display-title role, the nearest
   to the old 28/34 (390: 26/34, 360: 24/32), in the amount face at 500 (01.2: amounts do not take 600). */
.ticket__vnd { display: block; margin-top: 4px; color: var(--v5-ink); font: 500 var(--ui-type-display-title)/var(--ui-type-display-title-lh) var(--font-amount); letter-spacing: -.02em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ticket__cur { color: var(--v5-ink-3); font-size: max(12px, .55em); font-weight: 500; letter-spacing: 0; }
.ticket__net .hint { margin-top: 6px; }
.acct__change { position: relative; flex: none; display: inline-flex; align-items: center; height: 32px; padding: 0 12px; border-radius: var(--v5-radius-full); color: var(--v5-ink); font: 500 13px/18px var(--font-v5); cursor: pointer; }
.acct__change::after { content: ""; position: absolute; inset: -6px -2px; }
/* Confirm: this withdrawal's rows above the rules, the recessed detail list of the USDT submit confirm. */
/* An info block inside the dialog (01.3): surface-2, 12px corners, no shadow. */
.cfm-rows { padding: 4px 14px; border-radius: 12px; background: var(--v5-surface-2); }
.cfm-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; min-height: 40px; padding: 8px 0; box-sizing: border-box; }
.cfm-row + .cfm-row { border-top: 1px solid var(--v5-border); }
.cfm-k { min-width: 0; overflow-wrap: break-word; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* Plain amounts in the list-subtitle role and interface face (01.2), as .qrow__v; the masked account stays a code in mono. */
.cfm-v { flex: none; white-space: nowrap; color: var(--v5-ink); font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); font-variant-numeric: tabular-nums; }
.cfm-v--text { flex: 0 1 auto; min-width: 0; white-space: normal; overflow-wrap: break-word; text-align: right; font-weight: 500; }
.cfm-v--code { font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric); }
.cfm-row--amount .cfm-v { color: var(--v5-ink); font: var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount); }
/* 01.2 amount anatomy, as on the ticket: under 30px the unit takes the 辅助数值 role, the currency symbol max(12px, .55em) 500; both secondary ink. */
.cfm-u { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.cfm-cur { color: var(--v5-ink-3); font-size: max(12px, .55em); font-weight: 500; letter-spacing: 0; }
.cfm-rules-title { display: block; margin: 20px 0 12px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
/* First config read (03 §3.4): still blocks where the bound account step's card and binding note land, no shimmer. */
.first-read__card { display: flex; flex-direction: column; justify-content: space-between; height: 208px; margin-top: 15px; padding: 20px; box-sizing: border-box; border-radius: var(--ui-radius-surface); background: var(--v5-surface); box-shadow: var(--v5-glass-shadow); }
.first-read__top, .first-read__bot { display: flex; align-items: center; gap: 10px; }
.first-read__bot { flex-direction: column; align-items: flex-start; gap: 8px; }
.first-read__dot { flex: none; width: 36px; height: 36px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.first-read__bar { height: 12px; border-radius: 6px; background: color-mix(in srgb, var(--v5-ink) 6%, transparent); }
.first-read__bar--name { width: 40%; }
.first-read__bar--tag { width: 64px; height: 24px; margin-left: auto; border-radius: 999px; }
.first-read__bar--label { width: 30%; }
.first-read__bar--no { width: 62%; height: 28px; border-radius: 8px; }
.first-read__bar--note { width: 62%; margin: 17px 4px 0; }
/* Receipt first read: the result head, amount card, account card and detail rows at their loaded sizes. */
.first-read__head { display: flex; flex-direction: column; align-items: center; padding-top: 8px; }
.first-read__dot--head { width: 56px; height: 56px; }
.first-read__bar--title { width: 36%; height: 24px; margin: 20px 0 4px; border-radius: 8px; }
.first-read__bar--desc { width: 56%; margin: 8px 0 4px; }
.first-read__bar--desc2 { width: 40%; margin: 4px 0 4px; }  /* the result description usually runs to two lines */
.first-read__bar--muted { width: 28%; margin: 4px 0; }
.first-read__bar--money { width: 52%; height: 32px; margin: 17px 0 6px; border-radius: 8px; }
.first-read__row { align-items: center; height: 38.5px; box-sizing: border-box; }
.first-read__bar--k { width: 22%; }
.first-read__bar--v { width: 30%; }
.bar--first-read .bar__hold { flex: 1 1 100%; height: 48px; }
.bar-space { height: 110px; }
.bar-space--result { height: 168px; }
/* A reason above the button makes the tray taller: up to two note lines over the 48 button (04 §4.0 clearance). */
.bar-space--note { height: 150px; }
/* Account step with a reason: up to two note lines over the two buttons, which stack in long languages. */
.bar-space--result-note { height: 208px; }
.bar > .nx-tray-note { flex: 1 1 100%; }
/* Buttons size to their words so no label wraps; when two labels cannot share one row (long languages at 360), the bar stacks them. */
.bar { position: absolute; z-index: 36; display: flex; flex-wrap: wrap; }
.bar > .nx-button { flex: 1 1 0; }
@media (prefers-reduced-motion: reduce) { .bcard::after { animation: none; opacity: 0; } .cdw__val { transition: none; } .complete-bank { transition: none; } .tray-spin { animation: none; } }
</style>
