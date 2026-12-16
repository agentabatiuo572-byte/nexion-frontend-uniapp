<!--
  Security — ported from Nexion-prototype/app/(main)/me/security/page.tsx.
  Password change (collapsible inline form) · 2FA toggle ·
  active sessions (revoke / revoke-all) · danger zone (delete account).

  Wrapped in <AppChassis active="me">; SubPageHeader (back chevron) scrolls
  with content. The source iOS grouped-list primitives (IOSList/IOSToggle, which
  hardcode #1C1C1E + text-white) are rebuilt here with the me-domain token
  surfaces — same structure, token-disciplined. Delete-account omits the
  /api/gate/logout reviewer-cookie fetch (no Next middleware in uni); it signs
  out + reLaunches to login, matching /me sign-out.
-->
<template>
  <AppChassis active="me">
    <view class="pb-6 security-page" style="color: var(--v5-ink)"
      :data-overview-readback-pending="!!overviewReadback" :data-deletion-readback-pending="!!deletionReadback">
      <SubPageHeader back="/pages/me/me" :title="t.security.title" />
      <view v-if="modeLabel" class="mx-4" :style="mockModeBannerStyle" data-testid="mock-security-label">
        <text :style="mockModeBannerTextStyle">{{ modeLabel }}</text>
      </view>

      <view
        v-if="retiredFlow"
        data-qa="retired-flow-notice"
        aria-live="polite"
        class="mx-4"
        style="margin-bottom: 14px; padding: var(--v5-space-3) 14px; border: 1px solid var(--v5-warning); border-radius:var(--ui-radius-icon); background: var(--v5-warning-soft); color: var(--v5-ink-2)"
      >
        <text class="block" style="font-size: var(--ui-type-list-subtitle); line-height: 1.5">{{ t.topupChrome.flowRetired }}</text>
      </view>

      <!-- The server refused a security read (R4): the result once, at the top, with 联系客服 as its next step (03 §3.4 无权限);
           the rows it blocks below are only disabled and point at it, without saying it again. -->
      <view v-if="securityPageDenial" id="security-denied-result" class="mx-4 security-denied" role="status">
        <svg class="security-denied__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
        <text class="security-denied__title">{{ securityPageDenial }}</text>
        <NxButton class="security-denied__link" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="navTo('/pages/me/support')" />
      </view>
      <view v-if="canShowThirdPartyLink" class="mx-4 security-providers"><ThirdPartyAuth ref="linkedProviders" :key="app.accountKey + ':' + app.accountBindingEpoch" intent="LINK" sheet :disabled="oauthLinkDisabled"
        :unavailable-reason="oauthOverviewUnavailableReason" :reason-shown-by="securityDenials.overview ? 'security-denied-result' : undefined" @busy="oauthBusy = $event" /></view>
      <view v-if="phoneBound === false" class="mx-4 nx-glass-card" style="padding: var(--v5-space-4); margin-bottom: 16px" role="status">
        <text class="block">{{ t.security.phoneBindingRequired }}</text>
        <view role="button" tabindex="0" style="min-height: 44px; color: var(--v5-brand); display: flex; align-items: center" @click="navTo('/pages/me/phone-binding')"><text class="nx-after-arrow">{{ t.security.phoneBindingTitle }}</text></view>
      </view>
      <!-- ───── Password + Two-factor (merged, de-carded group) ───── -->
      <view class="nx-glass-card mx-4 security-credentials" :class="{ 'security-credentials--joined': canShowPhoneChange }" :style="cardStyle">
        <view class="flex items-center active:opacity-90" :style="rowStyle" role="button" tabindex="0" :aria-expanded="editingPwd ? 'true' : 'false'" @click="editingPwd = !editingPwd">
          <NxIconTile tone="danger" size="m">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          </NxIconTile>
          <view class="flex-1 min-w-0">
            <text class="block" :style="rowLabelStyle">{{ t.security.passwordTitle }}</text>
            <text class="block" :style="passwordHintStyle">{{ passwordHintLine }}</text>
          </view>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" :style="chevronStyle"><path d="m9 6 6 6-6 6" /></svg>
        </view>

        <view class="flex items-center" :style="rowBorderedStyle">
          <NxIconTile :tone="displayTwoFactorEnabled === true ? 'teal' : 'muted'" size="m">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
          </NxIconTile>
          <view class="flex-1 min-w-0">
            <text class="block" :style="rowLabelStyle">{{ t.security.twoFactorTitle }}</text><text class="block" :style="rowSubStyle">{{ t.security.twoFactorHint }}</text>
          </view>
          <text v-if="displayTwoFactorEnabled === null" :style="unavailableValueStyle">{{ unknownMark(remoteSecurityReadFailed) }}</text>
          <view v-else class="shrink-0 flex items-center justify-center transition-opacity" :class="sessionWriteDimmed ? 'opacity-50' : 'active:opacity-70'" style="width: 44px; height: 44px" role="switch"
            :tabindex="sessionWriteDisabled ? -1 : 0" :aria-label="withReadReason(t.security.twoFactorSwitchLabel, remoteSecurityReadFailed)" :aria-checked="displayTwoFactorEnabled" :aria-disabled="sessionWriteDisabled" @click="openTwoFactorSheet">
            <NxSwitch :checked="displayTwoFactorEnabled" />
          </view>
        </view>

      </view>


      <view v-if="canShowPhoneChange" class="nx-glass-card mx-4 security-phone" :style="[cardStyle, groupGap]">
        <!-- Refused by policy the row is disabled: icon, title and chevron at 50%, the refusal under the title at full contrast
             (03 §3.1 禁用). -->
        <view class="flex items-center" :class="{ 'active:opacity-90': !phoneRowRefused }" :style="rowStyle" role="button" :tabindex="phoneRowRefused ? -1 : 0"
          :aria-disabled="phoneRowRefused ? 'true' : 'false'" :aria-describedby="phoneRowRefused ? 'security-denied-result' : undefined" :aria-expanded="phoneEditing ? 'true' : 'false'" @click="togglePhoneEditing">
          <NxIconTile tone="teal" size="m" :class="{ 'opacity-50': phoneRowRefused }"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg></NxIconTile><view class="flex-1 min-w-0">
            <text class="block" :class="{ 'opacity-50': phoneRowRefused }" :style="rowLabelStyle">{{ t.security.phoneChangeTitle }}</text>
            <text class="block" :style="rowSubStyle">{{ phonePolicy
              ? fmt(t.security.phoneChangeSummary, { days: phonePolicy.windowDays, max: phonePolicy.maxChanges, used: phonePolicy.usedChanges })
              : unknownMark(phonePolicyReadFailed || phoneRowRefused) }}</text>
          </view>
          <svg :class="{ 'opacity-50': phoneRowRefused }" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </view>

      </view>

      <!-- ───── Active sessions ───── -->
      <text class="block mx-4 security-section-head" :style="sectionHeadStyle">{{ t.security.sessionsTitle }}</text>
      <view class="nx-glass-card mx-4" :style="[cardStyle, groupGap]">
        <view v-if="remoteApiEnabled && !securityPresentation" class="flex items-center" :style="rowStyle">
          <text :style="unavailableValueStyle" :aria-describedby="securityDenials.overview ? 'security-denied-result' : undefined">{{ unknownMark(remoteSecurityReadFailed || !!securityDenials.overview) }}</text>
        </view>
        <view v-for="(s, i) in displaySessions" :key="s.id" class="flex items-center" :style="i === 0 ? rowStyle : rowBorderedStyle">
          <NxIconTile :tone="s.current ? 'teal' : 'muted'" size="m">
            <!-- Smartphone -->
            <svg v-if="deviceIconKind(s.deviceName) === 'phone'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg>
            <!-- Tablet -->
            <svg v-else-if="deviceIconKind(s.deviceName) === 'tablet'" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="20" x="4" y="2" rx="2" ry="2" /><line x1="12" x2="12.01" y1="18" y2="18" /></svg>
            <!-- Monitor -->
            <svg v-else width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2" /><line x1="8" x2="16" y1="21" y2="21" /><line x1="12" x2="12" y1="17" y2="21" /></svg>
          </NxIconTile>
          <view class="flex-1 min-w-0">
            <view class="security-session-parts" :style="sessionLabelStyle">
              <text class="security-session-parts__lead">{{ deviceNameParts(s)[0] }}</text>
              <view v-for="(part, k) in deviceNameParts(s).slice(1)" :key="k" class="security-session-parts__tail"><text aria-hidden="true">·</text><text>{{ part }}</text></view>
            </view>
            <view class="security-session-parts security-session-meta" :style="sessionMetaStyle">
              <text class="security-session-parts__lead">{{ sessionSecondaryParts(s)[0] }}</text>
              <view class="security-session-parts__tail"><text aria-hidden="true">·</text><text>{{ sessionSecondaryParts(s)[1] }}</text></view>
            </view>
          </view>
          <NxTag v-if="s.current" tone="success" :label="t.security.sessionCurrent" />
          <view v-else class="grid place-items-center" :class="sessionWriteDimmed ? 'opacity-50' : 'active:opacity-70'"
            :style="revokeBtnStyle" role="button" :tabindex="sessionWriteDisabled ? -1 : 0" :aria-disabled="sessionWriteDisabled"
            :data-disabled-reason="sessionWriteUnavailableReason" :aria-label="withReadReason(`${t.security.sessionRevoke} · ${sessionDeviceLabel(s)}`, remoteSecurityReadFailed)" @click="handleRevoke(s)">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-3)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
          </view>
        </view>
        <view v-if="displaySessions.some(s => !s.current)" class="flex items-center justify-center transition-transform"
          :class="sessionWriteDimmed ? 'opacity-50' : 'active:scale-[0.98]'" :style="revokeAllRowStyle" role="button"
          :tabindex="sessionWriteDisabled ? -1 : 0" :aria-disabled="sessionWriteDisabled" :data-disabled-reason="sessionWriteUnavailableReason"
          :aria-label="withReadReason(t.security.revokeAll, remoteSecurityReadFailed)" @click="handleRevokeAll">
          <text class="nx-reverse-action">{{ t.security.revokeAll }}</text>
        </view>
      </view>
      <view v-if="securityPresentation?.nextCursor" class="mx-4 flex items-center justify-center" :style="loadMoreRowStyle"
        :class="sessionPageLoading || (!remoteSecurity && !remoteSecurityLoading) || remoteSecurityReadFailed ? 'opacity-50' : 'active:opacity-70'"
        role="button" :tabindex="sessionPageLoading ? -1 : 0" :aria-disabled="sessionPageLoading || !remoteSecurity || remoteSecurityLoading"
        @click="loadMoreSessions">
        <text :style="loadMoreLabelStyle">{{ t.notifs.loadMore }}</text>
      </view>
      <text class="block mx-4" :style="footerStyle">{{ t.security.sessionsHint }}</text>

      <!-- ───── Danger zone ───── -->
      <view v-if="canShowAccountDeletion" class="nx-glass-card mx-4 security-danger" :style="[cardStyle, groupGap]">
        <!-- Shown disabled whenever openDeletionSheet would refuse: a refused read points at the result at the top of the page,
             a pending request or a command in flight only dims (03 §3.1 禁用, 临时互斥). -->
        <view class="flex items-center" :class="{ 'active:opacity-90': !deletionRowBlocked }" :style="rowStyle" role="button" :tabindex="deletionRowBlocked ? -1 : 0" :aria-disabled="deletionRowBlocked ? 'true' : 'false'" :aria-describedby="securityDenials.overview || securityDenials.deletion ? 'security-denied-result' : undefined" @click="openDeletionSheet">
          <NxIconTile tone="muted" size="m" :class="{ 'opacity-50': deletionRowBlocked }">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>
          </NxIconTile>
          <view class="flex-1 min-w-0">
            <text class="block" :style="dangerLabelStyle" :class="{ 'security-danger-label--pending': deletionPending, 'opacity-50': deletionRowBlocked }">{{ t.security.deleteAccount }}</text>
          </view><svg v-if="!deletionPending" :class="{ 'opacity-50': deletionRowBlocked }" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
        </view>
        <!-- A request in progress: what was submitted reads as a row of the card, and withdrawing it is the card's last
             action. The card is solid, so the in-card secondary action is neutral glass M at the bottom right (03 §3.1);
             it restores the account, so it is not drawn as a danger action. -->
        <AccountDeletionReason v-if="remoteApiEnabled && pendingDeletionReason !== null" class="security-danger-reason" :reason="pendingDeletionReason" />
        <view v-if="remoteApiEnabled && deletionPending" class="security-danger-actions">
          <NxButton variant="secondary" size="medium" :disabled="deletionCancelDimmed"
            :aria-disabled="deletionCancelDisabled" :tabindex="deletionCancelDisabled ? -1 : 0"
            :data-disabled-reason="deletionWriteUnavailableReason"
            :label="withReadReason(t.security.cancelDeletionRequest, remoteSecurityReadFailed || deletionStatusReadFailed)"
            @click="handleCancelAccountDeletion"><text>{{ t.security.cancelDeletionRequest }}</text></NxButton>
        </view>
      </view>
      <text v-if="canShowAccountDeletion && !securityDenials.deletion" class="block mx-4" :style="footerStyle">{{ (remoteApiEnabled && !deletionStatus ? unknownMark(deletionStatusReadFailed) : deletionStatus?.status === 'BLOCKED' ? fmt(t.security.deleteAccountBlocked, { reason: deletionBlockedReason }) : deletionPending ? t.security.deleteAccountPending : t.security.deleteAccountHint) }}</text>
    </view>
    <!-- The four input sheets share one structure (03 §3.3, §3.5): every field has a visible label with its error under it,
         ✕ is the close exit, and the footer holds one full-width primary L. -->
    <NxSheet :open="editingPwd" :title="t.security.passwordTitle" persistent @close="cancelPwd" class="security-half-sheet"><view class="security-sheet-form">
          <view class="security-field"><text class="security-field__label">{{ t.security.currentPassword }}</text>
            <input class="w-full" :style="pwdInputStyle" password :value="current" :aria-label="t.security.currentPassword" :maxlength="PASSWORD_MAX_LENGTH" :focus="pwdFocusField === PWD_FIELD_CURRENT" :aria-invalid="pwdErrorField === PWD_FIELD_CURRENT ? 'true' : 'false'" :aria-describedby="pwdErrorField === PWD_FIELD_CURRENT ? 'security-pwd-error-current' : undefined" @input="onCurrent" />
            <text v-if="err && pwdErrorField === PWD_FIELD_CURRENT" id="security-pwd-error-current" class="block" :style="errStyle" role="alert">{{ err }}</text></view>
          <view class="security-field"><text class="security-field__label">{{ t.security.newPassword }}</text>
            <input class="w-full" :style="pwdInputStyle" password :value="next" :aria-label="t.security.newPassword" :maxlength="PASSWORD_MAX_LENGTH" :focus="pwdFocusField === PWD_FIELD_NEXT" :aria-invalid="pwdErrorField === PWD_FIELD_NEXT ? 'true' : 'false'" :aria-describedby="pwdErrorField === PWD_FIELD_NEXT ? 'security-pwd-error-next' : undefined" @input="onNext" />
            <text v-if="err && pwdErrorField === PWD_FIELD_NEXT" id="security-pwd-error-next" class="block" :style="errStyle" role="alert">{{ err }}</text></view>
          <view class="security-field"><text class="security-field__label">{{ t.security.confirmPassword }}</text>
            <input class="w-full" :style="pwdInputStyle" password :value="confirmPwd" :aria-label="t.security.confirmPassword" :maxlength="PASSWORD_MAX_LENGTH" :focus="pwdFocusField === PWD_FIELD_CONFIRM" :aria-invalid="pwdErrorField === PWD_FIELD_CONFIRM ? 'true' : 'false'" :aria-describedby="pwdErrorField === PWD_FIELD_CONFIRM ? 'security-pwd-error-confirm' : undefined" @input="onConfirmPwd" />
            <text v-if="err && pwdErrorField === PWD_FIELD_CONFIRM" id="security-pwd-error-confirm" class="block" :style="errStyle" role="alert">{{ err }}</text></view>
          <text v-if="err && pwdErrorField !== PWD_FIELD_CURRENT && pwdErrorField !== PWD_FIELD_NEXT && pwdErrorField !== PWD_FIELD_CONFIRM" class="block" :style="errStyle" role="alert">{{ err }}</text>
        </view><template #footer><NxButton variant="primary" :disabled="passwordSubmitDisabled" @click="submitPasswordChange">{{ t.ui.save }}</NxButton></template></NxSheet>
    <NxSheet :open="twoFactorSheetOpen" :title="t.security.twoFactorTitle" persistent @close="closeTwoFactorSheet" class="security-half-sheet"><view class="security-sheet-form">
          <view class="security-field"><text class="security-field__label">{{ t.security.currentPassword }}</text>
            <input class="w-full" :style="pwdInputStyle" password :value="twoFactorPassword" :aria-label="t.security.twoFactorCurrentPassword" :aria-invalid="twoFactorPasswordError ? 'true' : 'false'" :aria-describedby="twoFactorPasswordError ? 'security-2fa-password-error' : undefined" :focus="twoFactorPasswordFocus" :maxlength="PASSWORD_MAX_LENGTH" @input="onTwoFactorPassword" />
            <text v-if="twoFactorPasswordError" id="security-2fa-password-error" class="block" :style="errStyle" role="alert">{{ twoFactorPasswordError }}</text></view>
          <view v-if="remoteApiEnabled && twoFactorChallengeNo" class="security-field"><text class="security-field__label">{{ t.thirdParty.codeLabel }}</text>
            <input class="w-full" :style="pwdInputStyle" inputmode="numeric" :value="twoFactorCode" :placeholder="t.addrRebind.otpPlaceholder" :aria-label="t.addrRebind.otpPlaceholder" :aria-invalid="twoFactorCodeError ? 'true' : 'false'" :aria-describedby="twoFactorCodeError ? 'security-2fa-code-error' : undefined" maxlength="6" @input="onTwoFactorCode" />
            <text class="block" :style="rowSubStyle">{{ fmt(twoFactorResent ? t.security.twoFactorCodeResent : t.addrRebind.otpBody, { phone: twoFactorPhoneMasked }) }}</text>
            <!-- A code problem sits on the field with the resend right under it (03 §3.3). Resend opens after a 60s cooldown and
                 shows the seconds left; the code's own validity is separate (see startTwoFactorTimers). -->
            <text v-if="twoFactorCodeError" id="security-2fa-code-error" class="block" :style="errStyle" role="alert">{{ twoFactorCodeError }}</text>
            <view class="security-2fa-resend"><NxButton variant="text" size="small" :disabled="twoFactorResendLeft > 0 || securityBusy" :label="twoFactorResendLeft > 0 ? fmt(t.addrRebind.otpResendIn, { s: twoFactorResendLeft }) : t.addrRebind.otpResendCta" @click="resendTwoFactorCode" /></view></view>
        </view><template #footer><NxButton v-if="!twoFactorChallengeNo" variant="primary" :busy="securityBusy" @click="toggleTwoFactor(requestedTwoFactor)">{{ t.ui.confirm }}</NxButton><NxButton v-else-if="remoteApiEnabled && twoFactorChallengeNo" variant="primary" :busy="securityBusy" @click="confirmTwoFactorChallenge">{{ t.addrRebind.otpConfirmCta }}</NxButton></template></NxSheet>
    <NxSheet v-if="canShowPhoneChange" :open="phoneEditing" :title="t.security.phoneChangeTitle" persistent @close="!securityBusy && (phoneEditing = false)" class="security-half-sheet"><view class="security-sheet-form">
          <text v-if="!phoneChallenge && phonePolicy?.remainingChanges === 0" class="block" :style="rowSubStyle">
            {{ t.security.phoneChangeLimit }} {{ phonePolicy.nextAvailableAt ? formatDisplayDate(phonePolicy.nextAvailableAt, dateLocale()) : "" }}
          </text>
          <template v-else-if="!phoneChallenge">
            <view class="security-field"><text class="security-field__label">{{ t.security.phoneChangeNew }}</text>
              <view class="flex" style="gap: 8px">
                <view :style="pwdInputStyle" role="button" tabindex="0" :aria-label="t.countryCodes.title"
                  :aria-expanded="showPhoneCountries" @click="showPhoneCountries = true"><text class="nx-after-chevron-down">{{ '+' + phoneCountry }}</text></view>
                <input class="flex-1" :style="pwdInputStyle" type="number" :value="phoneNext"
                  :aria-label="t.security.phoneChangeNew" maxlength="15" @input="phoneNext = detailVal($event)" />
              </view></view>
            <view class="security-field"><text class="security-field__label">{{ t.security.currentPassword }}</text>
              <input class="w-full" :style="pwdInputStyle" password :value="phonePassword"
                :aria-label="t.security.currentPassword" :maxlength="PASSWORD_MAX_LENGTH" @input="phonePassword = detailVal($event)" /></view>
            <view v-if="phonePolicyBlocksSend" class="security-policy-blocked">
              <text class="security-policy-blocked__copy">{{ t.security.phoneChangeUnavailable }}</text>
              <NxButton variant="text" size="small" :label="t.ui.retry" :disabled="phonePolicyLoading" @click="retryPhonePolicy" />
            </view>
          </template>
          <template v-else>
            <text class="block" :style="rowSubStyle">{{ fmt(t.security.phoneChangeCodesSent,
              { old: phoneChallenge.oldPhoneMasked, next: phoneChallenge.newPhoneMasked }) }}</text>
            <view class="security-field"><text class="security-field__label">{{ t.security.phoneChangeOldCode }}</text>
              <input class="w-full" :style="pwdInputStyle" type="number" :value="phoneOldCode"
                :aria-label="t.security.phoneChangeOldCode" maxlength="6" @input="phoneOldCode = detailVal($event)" /></view>
            <view class="security-field"><text class="security-field__label">{{ t.security.phoneChangeNewCode }}</text>
              <input class="w-full" :style="pwdInputStyle" type="number" :value="phoneNewCode"
                :aria-label="t.security.phoneChangeNewCode" maxlength="6" @input="phoneNewCode = detailVal($event)" /></view>
            <NxButton class="security-sheet-text-action" variant="text" size="small" :label="t.security.phoneChangeRestart" :disabled="securityBusy" @click="resetPhoneChallenge" />
          </template>
          <text v-if="phoneError" class="block" :style="errStyle" role="alert">{{ phoneError }}</text>
        </view><template v-if="phoneChallenge || phonePolicy?.remainingChanges !== 0" #footer><NxButton v-if="!phoneChallenge" variant="primary"
          :disabled="securityBusy || !phoneChangeAllowed"
          @click="startPhoneChange">{{ t.security.phoneChangeSendCodes }}</NxButton><NxButton v-else variant="primary" :disabled="securityBusy"
          @click="confirmPhoneChange">{{ t.security.phoneChangeConfirm }}</NxButton></template></NxSheet>
    <!-- The settlement conditions live here, read before submitting; the final confirm keeps one sentence (03 §3.5). -->
    <NxSheet v-if="canShowAccountDeletion" :open="deletionSheetOpen" :title="t.security.deleteAccount" persistent @close="closeDeletionSheet" class="security-half-sheet"><view class="security-sheet-form"><text class="security-sheet-note">{{ t.security.deleteAccountSettlementRequirements }}</text><template v-if="remoteApiEnabled && !deletionPending">
          <!-- Optional reason before the password. A retry after an unknown result resends the submitted reason, so it shows read-only. -->
          <AccountDeletionReason v-if="deletionSubmittedReason !== null" :reason="deletionSubmittedReason" retry />
          <view v-else class="security-reason-field">
            <view class="security-reason-head"><text class="security-reason-label">{{ t.security.deletionReasonLabel }}</text><text id="security-deletion-reason-count" class="security-reason-count" :class="{ 'security-reason-count--over': !deletionReasonValidation.ok }">{{ deletionReasonValidation.length }}/{{ ACCOUNT_DELETION_REASON_MAX_LENGTH }}</text></view>
            <textarea class="security-reason-input" :value="deletionReason" :placeholder="t.security.deletionReasonPlaceholder" placeholder-class="security-reason-ph" :aria-label="t.security.deletionReasonLabel" :aria-invalid="deletionReasonValidation.ok ? 'false' : 'true'" :aria-describedby="deletionReasonValidation.ok ? 'security-deletion-reason-count' : 'security-deletion-reason-error'" :maxlength="-1" :disabled="securityBusy" @input="deletionReason = detailVal($event)" />
            <text v-if="!deletionReasonValidation.ok" id="security-deletion-reason-error" class="block" :style="errStyle" role="alert">{{ fmt(t.security.deletionReasonTooLong, { n: ACCOUNT_DELETION_REASON_MAX_LENGTH }) }}</text>
          </view>
          <view class="security-field"><text class="security-field__label">{{ t.security.currentPassword }}</text>
            <input class="w-full" :style="pwdInputStyle" password :value="deletionPassword" :aria-label="t.security.deletionPassword" :maxlength="PASSWORD_MAX_LENGTH" @input="onDeletionPassword" /></view>
        </template></view><template #footer>
          <view v-if="deletionReadBlocked || deletionPrerequisitesLoading" class="security-policy-blocked security-deletion-blocked">
            <text class="security-policy-blocked__copy">{{ deletionReadBlocked ? t.wallet.syncFailedTitle : unknownMark(false) }}</text>
            <view v-if="deletionReadBlocked" class="nx-card-recovery-action nx-card-recovery-action--inline" :class="deletionReadsLoading ? 'opacity-50' : 'active:opacity-70'"
              role="button" :tabindex="deletionReadsLoading ? -1 : 0" :aria-disabled="deletionReadsLoading" @click="retryDeletionReads"><text>{{ t.ui.retry }}</text></view>
          </view>
          <NxButton variant="primary" :busy="securityBusy || deletionPrerequisitesLoading" :disabled="deletionSubmitDisabled" @click="handleDeleteAccount">{{ t.security.deleteAccount }}</NxButton>
        </template></NxSheet>
    <!-- Wallet debt blocks deletion: top up is the way forward, support stays one tap away, cancel only closes. -->
    <NxNoticeDialog v-if="canShowAccountDeletion" :open="deletionDebtOpen" :title="t.security.deleteAccountBlockedTitle" :body="fmt(t.security.deleteAccountBlockedByDebt, { usdt: formatAmount(-app.user.usdtBalance, 'full') })"
      :primary="t.security.deleteAccountTopUp" :secondary="t.ui.cancel" @primary="leaveForDebt('/pages/me/wallet-topup')" @secondary="deletionDebtOpen = false">
      <NxButton class="security-debt-support" variant="link" size="small" icon="chevron-right" :label="t.help.contactSupport" @click="leaveForDebt('/pages/support/chat?start=support')" />
    </NxNoticeDialog>
    <CountryCodeSheet v-if="canShowPhoneChange" :open="showPhoneCountries" :model-value="'+' + phoneCountry" @select="selectPhoneCountry" @close="showPhoneCountries = false" />
  </AppChassis>
</template>

<script lang="ts">
import type { SecurityRestrictedFeature } from "@/api/contracts";

type RestrictedFeaturesCacheEntry = {
  epoch: number;
  features: ReadonlySet<SecurityRestrictedFeature>;
};
// Module-level memory cache keyed by accountKey (with accountBindingEpoch guard):
// persists across leaving and re-entering /pages/me/security for the same signed-in account,
// cleared on account switch or sign-out, never written to local storage.
const restrictedFeaturesByAccount = new Map<string, RestrictedFeaturesCacheEntry>();
</script>

<script setup lang="ts">
import { dateLocale } from "@/i18n/format";
import { displayTimestamp, formatDisplayDate, formatDisplayDateTime } from "@/lib/display-date";
import NxSheet from "@/components/ui/nx-sheet.vue";
import NxNoticeDialog from "@/components/ui/nx-notice-dialog.vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxTag from "@/components/ui/nx-tag.vue";
import NxSwitch from "@/components/ui/nx-switch.vue";
import AccountDeletionReason from "@/components/me/account-deletion-reason.vue";
import ThirdPartyAuth from "@/components/third-party-auth.vue";
import { formatAmount } from "@/lib/amount-display";
import { computed, onUnmounted, ref, shallowRef, watch, type CSSProperties, type ShallowRef } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import AppChassis from "@/components/app-chassis.vue";
import CountryCodeSheet from "@/components/country-code-sheet.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import { parseServerTimestamp } from "@/api/server-time";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { useSecurity } from "@/store/security";
import { captureAccountScope, isCurrentAccountScope, rebindAccountScopedStores } from "@/lib/account-scope";
import { useAuth } from "@/store/auth";
import { useConversations } from "@/store/conversations";
import { useApp } from "@/store/app";
// 注销提交前核实锁定本金，未结清时引导用户先处理质押。
import { useStaking } from "@/store/staking";
import { useConfig } from "@/store/config";
import { navReset, navTo } from "@/lib/route";
import { useSession, type SessionListItem } from "@/store/session";
import { confirm as uiConfirm, toast, useUI } from "@/store/ui";
import { isPasswordOk, PASSWORD_MAX_LENGTH } from "@/auth/password-rules";
import { dialCodeForLocale, validateNationalPhone } from "@/auth/phone-number";
import { useLocaleStore } from "@/store/locale";
import { accountApi, apiClient, authApi, apiRuntimeConfig, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { isReadAuthorizationDenial, isTransientReadFailure } from "@/lib/remote-read-failure";
import { geoPolicyErrorKind, type GeoPolicyErrorKind } from "@/api/geo-policy-error";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { requireAccountPhone } from "@/lib/require-account-phone";
import { apiEnvironmentBadgeLabel } from "@/api/runtime-config";
import { deleteMockAuthAccount } from "@/api/mock-auth-api";
import type { SecurityState } from "@/api/contracts";
import { ACCOUNT_DELETION_REASON_MAX_LENGTH, validateAccountDeletionReason, type AccountDeletionStatus, type PhoneNumberChangePolicy, type PhoneNumberChangeChallenge } from "@/api/account-api";
import { ApiError, isApiRefusal } from "@/api/errors";
import { createP318AccountPageFence, type P318AccountPageScope } from "./p3-18-account-page-fence";
import { accountErrorMessageKey } from "@/lib/account-error-message";
import { acquireAccountCommand, acquireAccountCommandKey, readAccountRow, releaseAccountCommandKey, type AccountCommandRow } from "@/store/account-scoped-storage";

const SECURITY_COMMAND_TABLE = "nexgrid-security-command-accounts-v1";
const PASSWORD_CHANGE_INTENT = "password-change";
const DELETION_REQUEST_INTENT = "account-deletion-request";

const t = useT();
const retiredFlow = ref(false);

// 已下线验证流深链兜底：toast 提供即时反馈，页内 notice 保持可发现，
// 避免冷启较快时 toast 在验收/用户看清之前到时消失。
onLoad((options) => {
  if ((options as Record<string, string> | undefined)?.from === "retired-flow") {
    retiredFlow.value = true;
    toast.info(t.value.topupChrome.flowRetired);
  }
});
const security = useSecurity();
const auth = useAuth();
const app = useApp();
const staking = useStaking();
const config = useConfig();
const session = useSession();
const ui = useUI();
const securityPageFence = createP318AccountPageFence(
  () => String(app.accountKey),
  () => app.accountBindingEpoch,
);
const securityConfirmOwner = `p3-18-security:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
const securityPageVisible = ref(false);
let releaseActiveRefresh = () => {};
const linkedProviders = ref<InstanceType<typeof ThirdPartyAuth> | null>(null);

const remoteSecurity = ref<SecurityState | null>(null);
const securityPresentation = ref<SecurityState | null>(null);
const resolvedRestrictedFeatures = shallowRef<ReadonlySet<SecurityRestrictedFeature> | null>(null);
const securityLocale = useLocaleStore();
type SecurityRead = "overview" | "deletion" | "phone-policy";
const securityReadPaths: Record<SecurityRead, string> = {
  overview: "/api/app/security",
  deletion: "/api/app/security/account-deletion",
  "phone-policy": "/api/app/security/phone-number",
};
const securityDenials = ref<Partial<Record<SecurityRead, GeoPolicyErrorKind | "unknown">>>({});
const securityRetryable = ref<Partial<Record<SecurityRead, boolean>>>({});
const securityRetryNotBefore = (lane: SecurityRead) => apiClient.readCooldownUntil?.(securityReadPaths[lane]) ?? 0;
function securityDenialLabel(lane: SecurityRead): string {
  const denial = securityDenials.value[lane];
  if (!denial) return "";
  // Shown once, at the top of the page (securityPageDenial) beside 联系客服, so it is the short sentence (no 请联系客服).
  if (denial === "unknown") return t.value.rewards.readDeniedShort;
  return t.value.geoPolicyShort[denial];
}
const securityPageDenial = computed(() => securityDenialLabel("overview") || securityDenialLabel("deletion") || securityDenialLabel("phone-policy"));
const securityReadsInFlight = new Map<SecurityRead, Promise<boolean>>();
let securityEnvironmentInvalidated = false;
watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => { securityEnvironmentInvalidated = true; clearRestrictedFeatures(); clearSecurityAccountState(); }, { flush: 'sync' });
// Account locale hydration only affects presentation. Keep the existing reset for a deliberate language change.
watch([() => securityLocale.code, () => securityLocale.explicitRevision], ([code, revision], [oldCode, oldRevision]) => {
  if (code === oldCode || revision === oldRevision) return;
  clearSecurityAccountState();
  refreshSecurityForCurrentAccount();
});
// Unknown (null) until there is a session: after an H5 reload it is restored after the page shows, then the
// account watch below reads it again. Neither the binding prompt nor the change-phone entry shows while unknown.
const phoneBound = ref<boolean | null>(null);
function readPhoneBinding() {
  const session = remoteApiEnabled ? sessionVault.read() : null;
  phoneBound.value = session ? !!session.user.phone : null;
}
readPhoneBinding();
const phonePolicy = ref<PhoneNumberChangePolicy | null>(null);
const phonePolicyLoading = ref(false);
const phonePolicyReadFailed = ref(false);
const phonePolicyCurrent = ref(false);
const phoneChangeAllowed = computed(() => phonePolicyCurrent.value && !!phonePolicy.value && phonePolicy.value.remainingChanges > 0);
const phoneEditing = ref(false);
function togglePhoneEditing() {
  if (canShowPhoneChange.value && !securityDenials.value["phone-policy"]) phoneEditing.value = !phoneEditing.value;
}
const showPhoneCountries = ref(false);
function selectPhoneCountry(value: string) { phoneCountry.value = value.slice(1); }
const phoneCountry = ref(dialCodeForLocale(useLocaleStore().code).slice(1));
const phoneNext = ref("");
const phonePassword = ref("");
const phoneOldCode = ref("");
const phoneNewCode = ref("");
const phoneChallenge = ref<PhoneNumberChangeChallenge | null>(null);
const phoneError = ref("");
const phonePolicyBlocksSend = computed(() => !phoneChallenge.value && phonePolicyReadFailed.value && phonePolicy.value?.remainingChanges !== 0);
const deletionStatus = ref<AccountDeletionStatus | null>(null);
const deletionStatusCurrent = ref(false);
const deletionStatusLoading = ref(false);
const deletionStatusReadFailed = ref(false);
const deletionPending = computed(() => {
  const status = deletionStatus.value?.status;
  return status === "REQUESTED" || status === "IN_REVIEW" || status === "BLOCKED";
});
const pendingDeletionReason = computed(() => {
  const request = deletionStatus.value;
  return deletionPending.value && request && request.status !== "NONE" ? request.originalReason ?? "" : null;
});
const deletionBlockedReason = computed(() => {
  const request = deletionStatus.value;
  if (request?.status !== "BLOCKED") return "";
  const reason = request.blockReason ?? request.reason;
  switch (reason) {
    case "UNSETTLED_FUNDS_OR_ORDERS": return t.value.security.deleteAccountPendingReason;
    case "UNSETTLED_STATE_UNAVAILABLE": return t.value.security.deleteAccountStateUnavailableReason;
    default: return !reason || /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(reason)
      ? t.value.security.deleteAccountUnknownReason : reason;
  }
});
const oauthBusy = ref(false);
const localSecurityBusy = ref(false);
const securityBusy = computed({ get: () => localSecurityBusy.value || oauthBusy.value, set: (value: boolean) => { localSecurityBusy.value = value; } });
const twoFactorPassword = ref("");
const twoFactorPasswordError = ref("");
const twoFactorPasswordFocus = ref(false);
const twoFactorCode = ref("");
const twoFactorChallengeNo = ref("");
const twoFactorPhoneMasked = ref("");
const twoFactorTarget = ref<boolean | null>(null);
const twoFactorCodeError = ref("");
const twoFactorResendLeft = ref(0);
const twoFactorResent = ref(false);
// Two separate deadlines. Resend opens after a short cooldown: the challenge API gives none, so a user whose SMS never
// arrived waits 60s, not the code's validity. The code itself stays valid for expiresInSeconds; when that passes the
// field says so. A new code replaces the old one on the server, and the line under the field says that.
const TWO_FACTOR_RESEND_COOLDOWN_MS = 60_000;
let twoFactorResendAt = 0;
let twoFactorValidUntil = 0;
let twoFactorTimer: ReturnType<typeof setInterval> | undefined;
const twoFactorCodeExpired = () => twoFactorValidUntil > 0 && Date.now() >= twoFactorValidUntil;
function stopTwoFactorTimers() {
  if (twoFactorTimer) clearInterval(twoFactorTimer);
  twoFactorTimer = undefined;
  twoFactorResendLeft.value = 0;
  twoFactorResendAt = 0;
  twoFactorValidUntil = 0;
}
function tickTwoFactorTimers() {
  const now = Date.now();
  twoFactorResendLeft.value = Math.max(0, Math.ceil((twoFactorResendAt - now) / 1000));
  if (now < twoFactorValidUntil) return;
  twoFactorCodeError.value = t.value.addrRebind.otpExpired;
  if (twoFactorTimer) clearInterval(twoFactorTimer);
  twoFactorTimer = undefined;
  twoFactorResendLeft.value = 0;
}
function startTwoFactorTimers(validSeconds: number) {
  stopTwoFactorTimers();
  const now = Date.now();
  twoFactorResendAt = now + TWO_FACTOR_RESEND_COOLDOWN_MS;
  twoFactorValidUntil = now + validSeconds * 1000;
  tickTwoFactorTimers();
  twoFactorTimer = setInterval(tickTwoFactorTimers, 1000);
}
const deletionBalanceBlock = computed(() => {
  if (app.user.usdtBalance < 0) return "debt";
  if (app.user.usdtBalance > 0 || app.user.nexBalance > 0) return "balance";
  return null;
});
const deletionDebtOpen = ref(false);
async function leaveForDebt(url: string) {
  deletionDebtOpen.value = false;
  if (!(await navTo(url))) toast.error(t.value.ui.navigationFailed);
}
const deletionPassword = ref("");
const deletionReason = ref("");
const deletionReasonValidation = computed(() => validateAccountDeletionReason(deletionReason.value));
const deletionSubmittedReason = ref<string | null>(null);

function syncDeletionSubmittedReason(accountKey: string) {
  const row = readAccountRow<AccountCommandRow>(SECURITY_COMMAND_TABLE, accountKey);
  const key = row?.commands?.[DELETION_REQUEST_INTENT];
  deletionSubmittedReason.value = typeof key === "string" && key.trim()
    ? row?.payloads?.[DELETION_REQUEST_INTENT] ?? ""
    : null;
}

const remoteSecurityLoading = ref(false);
const remoteSecurityReadFailed = ref(false);
type ConfirmedSecurityReadback = {
  message: () => string;
  releaseReceipt?: () => void;
  tone?: "warn";
  cancelledRequestNo?: string;
};
const overviewReadback = shallowRef<ConfirmedSecurityReadback | null>(null);
const deletionReadback = shallowRef<ConfirmedSecurityReadback | null>(null);
let securityCommandToastId: string | undefined;
const restoredPasswordReceipt = shallowRef<{ key: string; state: "checking" | "failed" | "confirmed" } | null>(null);
const passwordSubmitDisabled = computed(() => securityBusy.value || !!overviewReadback.value || !!restoredPasswordReceipt.value);
// OAuth reads its own linked providers. A foreground overview refresh can clear remoteSecurity
// between pointerdown and click, so use the retained overview for this account's initial-read guard.
const oauthOverviewReadBlocksLinking = computed(() => remoteSecurityReadFailed.value
  && (!securityPresentation.value || !securityRetryable.value.overview));
const oauthOverviewUnavailableReason = computed(() => securityDenialLabel("overview")
  || (oauthOverviewReadBlocksLinking.value ? t.value.wallet.syncFailedTitle : undefined));
const oauthLinkDisabled = computed(() => localSecurityBusy.value || !hasCurrentSecuritySession()
  || !securityPresentation.value || oauthOverviewReadBlocksLinking.value);
const sessionWriteUnavailableReason = computed(() => remoteApiEnabled && !remoteSecurity.value ? "overview-unavailable" : undefined);
const sessionWriteDisabled = computed(() => securityBusy.value || !!sessionWriteUnavailableReason.value || !!overviewReadback.value);
const deletionWriteUnavailableReason = computed(() => {
  if (sessionWriteUnavailableReason.value) return sessionWriteUnavailableReason.value;
  if (remoteApiEnabled && !deletionStatusCurrent.value) return "deletion-status-unavailable";
  return undefined;
});
const deletionCancelDisabled = computed(() => securityBusy.value || !!deletionWriteUnavailableReason.value || !!deletionReadback.value);
// Dimming shows a real block (failed read, pending readback, running command). A healthy refresh in flight keeps the
// retained controls' look, so a pull does not flash them grey (03 §3.4); they stay inert through the disabled guards.
const sessionWriteDimmed = computed(() => sessionWriteDisabled.value
  && (securityBusy.value || !!overviewReadback.value || !remoteSecurityLoading.value || remoteSecurityReadFailed.value));
const deletionCancelDimmed = computed(() => deletionCancelDisabled.value
  && (securityBusy.value || !!deletionReadback.value || remoteSecurityReadFailed.value || deletionStatusReadFailed.value
    || !(remoteSecurityLoading.value || deletionStatusLoading.value)));
// A write control greyed by a failed read names the reason for screen readers (03 §3.4); the page itself stays quiet.
// An unread value shows "…" while its first read is pending and "—" once that read has failed (03 §3.4).
function unknownMark(readFailed: boolean) {
  return readFailed ? "—" : "…";
}
function withReadReason(label: string, readFailed: boolean) {
  return readFailed ? `${label} · ${t.value.wallet.syncFailedTitle}` : label;
}
const sessionPageLoading = ref(false);
const twoFactorEnabled = computed<boolean | null>(() => remoteApiEnabled
  ? remoteSecurity.value?.twoFactorEnabled ?? null
  : security.twoFactorEnabled);
const displayTwoFactorEnabled = computed(() => remoteApiEnabled ? securityPresentation.value?.twoFactorEnabled ?? null : security.twoFactorEnabled);
const modeLabel = computed(() => apiEnvironmentBadgeLabel(apiRuntimeConfig, t.value.security.developmentModeLabel));
const sessions = computed<SessionListItem[]>(() => remoteApiEnabled
  ? (remoteSecurity.value?.sessions ?? []).map((item) => ({
      id: item.id,
      deviceName: item.deviceName,
      device: item.deviceName,
      location: item.ipMasked,
      ip: item.ipMasked,
      // 🔴 zentao #228:`lastActiveAt` 是 Java `LocalDateTime` 序列化出来的**无时区**串,
      //   后端按业务时区 Asia/Shanghai 写入。直接 `Date.parse` 会把它当成**本机时区**
      //   (此处 +09:00),于是刚注册账号的当前设备显示成「59 分钟前」—— 差的就是那 1 小时。
      //   统一走 `parseServerTimestamp`(无时区默认 +08:00),与提现/兑换等面同源。
      lastActiveMs: parseServerTimestamp(item.lastActiveAt),
      current: item.current,
      entrySurface: "h5",
    }))
  : session.activeSessions);
const displaySessions = computed<SessionListItem[]>(() => remoteApiEnabled
  ? (securityPresentation.value?.sessions ?? []).map((item) => ({
      id: item.id,
      deviceName: item.deviceName,
      device: item.deviceName,
      location: item.ipMasked,
      ip: item.ipMasked,
      // 🔴 zentao #228:`lastActiveAt` 是 Java `LocalDateTime` 序列化出来的**无时区**串,
      //   后端按业务时区 Asia/Shanghai 写入。直接 `Date.parse` 会把它当成**本机时区**
      //   (此处 +09:00),于是刚注册账号的当前设备显示成「59 分钟前」—— 差的就是那 1 小时。
      //   统一走 `parseServerTimestamp`(无时区默认 +08:00),与提现/兑换等面同源。
      lastActiveMs: parseServerTimestamp(item.lastActiveAt),
      current: item.current,
      entrySurface: "h5",
    }))
  : session.activeSessions);
const hasOtherSessions = computed(() => sessions.value.some((s) => !s.current));

const editingPwd = ref(false);
const deletionSheetOpen = ref(false);
const requestedTwoFactor = ref(false);
const twoFactorSheetOpen = ref(false);
const current = ref("");
const next = ref("");
const confirmPwd = ref("");
const err = ref("");
// 哪个字段是这条错误的归属(zentao #216)。错误文本经 aria-describedby 关联到该输入框,
// 并给它挂 aria-invalid=true —— 否则读屏只知道「提交失败」,不知道改哪一格。
// 服务端/传输层错误不属于任何单格,留空。
//
// 🔴 三个错误 id 与三个字段码都提成常量:门的 aria-describedby 判据会把绑定表达式里的
// **所有**单引号字面量当成 id 引用,写进模板的 'current'/'next'/'confirm' 会被判成悬空 id;
// 而 id 本身必须是模板里的**字面量** id="..."。两条合起来 = developer.vue(BUG 105)同形。
const PWD_FIELD_CURRENT = "current";
const PWD_FIELD_NEXT = "next";
const PWD_FIELD_CONFIRM = "confirm";
const pwdErrorField = ref<"" | "current" | "next" | "confirm">("");
// 焦点移到首个错误字段(zentao #216)。uni-app 的 :focus 是「置真即聚焦」的边沿信号,
// 字段被再次编辑时释放,否则焦点会一直钉在该格、用户无法手动移开。
const pwdFocusField = ref<"" | "current" | "next" | "confirm">("");
function focusPwdField(field: "current" | "next" | "confirm") {
  pwdFocusField.value = field;
}

function securityErrorMessage(cause: unknown): string {
  const labels = t.value.security as typeof t.value.security & Record<
    "currentPasswordInvalid" | "securityVerificationRateLimited" | "accountDeletionVersionConflict" | "sessionUnavailable", string
  >;
  switch (accountErrorMessageKey(cause)) {
    case "currentPasswordInvalid": return labels.currentPasswordInvalid;
    case "securityVerificationRateLimited": return labels.securityVerificationRateLimited;
    case "accountDeletionVersionConflict": return labels.accountDeletionVersionConflict;
    case "sessionUnavailable": return labels.sessionUnavailable;
    default: return t.value.security.opFailed;
  }
}

function notifySecurityReadUnavailable() {
  toast.info(t.value.wallet.syncFailedTitle);
}

function isCurrentSecurityRequest(
  pageScope: P318AccountPageScope,
  accountScope = captureAccountScope(),
  accountKey = auth.accountId,
): boolean {
  return !securityEnvironmentInvalidated && securityPageVisible.value
    && securityPageFence.isCurrent(pageScope)
    && isCurrentAccountScope(accountScope)
    && auth.accountId === accountKey;
}

function hasCurrentSecuritySession(): boolean {
  if (!remoteApiEnabled || securityEnvironmentInvalidated || !auth.isAuthenticated) return false;
  const currentSession = sessionVault.read();
  return !!currentSession?.accessToken && auth.accountId === `user:${currentSession.user.userId}`
    && app.accountKey === auth.accountId;
}

function canReadRemoteSecurity(): boolean {
  return securityPageVisible.value && hasCurrentSecuritySession();
}

function readCachedRestrictedFeatures(): ReadonlySet<SecurityRestrictedFeature> | null {
  if (!hasCurrentSecuritySession()) return null;
  const entry = restrictedFeaturesByAccount.get(app.accountKey);
  if (!entry || entry.epoch !== app.accountBindingEpoch) {
    restrictedFeaturesByAccount.clear();
    return null;
  }
  return entry.features;
}
resolvedRestrictedFeatures.value = readCachedRestrictedFeatures();

function isRestricted(feature: SecurityRestrictedFeature): boolean {
  return remoteApiEnabled && (resolvedRestrictedFeatures.value?.has(feature) ?? false);
}
const awaitingInitialOverview = computed(() =>
  remoteApiEnabled && resolvedRestrictedFeatures.value === null && !remoteSecurityReadFailed.value,
);
const canShowThirdPartyLink = computed(() =>
  remoteApiEnabled && !awaitingInitialOverview.value && !isRestricted("THIRD_PARTY_LINK"),
);
const canShowPhoneChange = computed(() =>
  phoneBound.value === true && !awaitingInitialOverview.value && !isRestricted("PHONE_CHANGE"),
);
const canShowAccountDeletion = computed(() =>
  !awaitingInitialOverview.value && !isRestricted("ACCOUNT_DELETION"),
);
function isLaneAllowed(lane: SecurityRead): boolean {
  if (lane === "overview") return true;
  if (awaitingInitialOverview.value) return false;
  if (lane === "phone-policy") return !isRestricted("PHONE_CHANGE");
  if (lane === "deletion") return !isRestricted("ACCOUNT_DELETION");
  return true;
}

function applyRestrictedFeatures(accountKey: string, features: readonly SecurityRestrictedFeature[]) {
  const next = new Set<SecurityRestrictedFeature>(features);
  restrictedFeaturesByAccount.clear();
  restrictedFeaturesByAccount.set(accountKey, { epoch: app.accountBindingEpoch, features: next });
  resolvedRestrictedFeatures.value = next;
  if (next.has("THIRD_PARTY_LINK")) {
    oauthBusy.value = false;
  }
  if (next.has("PHONE_CHANGE")) {
    phoneEditing.value = false;
    showPhoneCountries.value = false;
    phonePolicy.value = null;
    phonePolicyCurrent.value = false;
    phonePolicyReadFailed.value = false;
    delete securityDenials.value["phone-policy"];
    securityRetryable.value["phone-policy"] = false;
  }
  if (next.has("ACCOUNT_DELETION")) {
    deletionSheetOpen.value = false;
    deletionDebtOpen.value = false;
    deletionStatus.value = null;
    deletionStatusCurrent.value = false;
    deletionStatusReadFailed.value = false;
    delete securityDenials.value.deletion;
    securityRetryable.value.deletion = false;
  }
}

function clearRestrictedFeatures() {
  restrictedFeaturesByAccount.clear();
  resolvedRestrictedFeatures.value = null;
}

function createSecurityRead(lane: SecurityRead, read: (isCurrent: () => boolean, accountKey: string) => Promise<boolean>) {
  return (recoverDenied = false) => {
    if (!canReadRemoteSecurity() || !foregroundReadAllowed() || !isLaneAllowed(lane)
      || (securityDenials.value[lane] && !recoverDenied)
      || Date.now() < securityRetryNotBefore(lane)) return Promise.resolve(false);
    const existing = securityReadsInFlight.get(lane);
    if (existing) return existing;
    const pageScope = securityPageFence.capture(lane);
    const accountScope = captureAccountScope();
    const accountKey = auth.accountId;
    const isCurrent = (): boolean => securityReadsInFlight.get(lane) === request
      && isCurrentSecurityRequest(pageScope, accountScope, accountKey);
    const request = Promise.resolve().then(async () => {
      const ok = isCurrent() && canReadRemoteSecurity() && isLaneAllowed(lane) && await read(isCurrent, accountKey);
      // A conflict may retire this read while a pull refresh awaits it. Only the current read can fail the pull.
      return !isCurrent() || ok;
    }).finally(() => {
      if (securityReadsInFlight.get(lane) === request) securityReadsInFlight.delete(lane);
    });
    securityReadsInFlight.set(lane, request);
    return request;
  };
}

function rejectSecurityRead(lane: SecurityRead, cause: unknown) {
  if (isReadAuthorizationDenial(cause)) {
    securityDenials.value[lane] = geoPolicyErrorKind(cause) ?? "unknown";
    if (lane === "overview") {
      remoteSecurity.value = null;
      securityPresentation.value = null;
      twoFactorSheetOpen.value = false;
      deletionSheetOpen.value = false;
      deletionDebtOpen.value = false;
      ui.clearConfirmsBy(securityConfirmOwner);
    } else if (lane === "deletion") {
      deletionStatus.value = null;
      deletionSheetOpen.value = false;
      deletionDebtOpen.value = false;
    } else {
      phonePolicy.value = null;
      phoneEditing.value = false;
      showPhoneCountries.value = false;
    }
  }
  securityRetryable.value[lane] = !securityDenials.value[lane] && isTransientReadFailure(cause);
}

function clearSecurityAccountState(keepPresentation = false) {
  if (!securityPageVisible.value && securityCommandToastId) {
    ui.dismissToast(securityCommandToastId);
    securityCommandToastId = undefined;
  }
  if (!keepPresentation) {
    securityDenials.value = {};
    securityRetryable.value = {};
    securityPresentation.value = null;
    remoteSecurityReadFailed.value = false;
    deletionStatus.value = null;
    phonePolicy.value = null;
    overviewReadback.value = null;
    deletionReadback.value = null;
  }
  twoFactorSheetOpen.value = false;
  deletionSheetOpen.value = false;
  deletionDebtOpen.value = false;
  securityPageFence.invalidate();
  securityReadsInFlight.clear();
  ui.clearConfirmsBy(securityConfirmOwner);
  securityBusy.value = false;
  remoteSecurityLoading.value = false;
  sessionPageLoading.value = false;
  remoteSecurity.value = null;
  restoredPasswordReceipt.value = null;
  deletionStatusCurrent.value = false;
  deletionStatusLoading.value = false;
  deletionStatusReadFailed.value = false;
  phonePolicyCurrent.value = false;
  phonePolicyLoading.value = false;
  phonePolicyReadFailed.value = false;
  phoneEditing.value = false;
  phoneNext.value = "";
  phonePassword.value = "";
  phoneOldCode.value = "";
  phoneNewCode.value = "";
  phoneChallenge.value = null;
  phoneError.value = "";
  editingPwd.value = false;
  current.value = "";
  next.value = "";
  confirmPwd.value = "";
  twoFactorPassword.value = "";
  twoFactorPasswordError.value = "";
  twoFactorPasswordFocus.value = false;
  twoFactorCode.value = "";
  twoFactorChallengeNo.value = "";
  twoFactorPhoneMasked.value = "";
  twoFactorTarget.value = null;
  deletionPassword.value = "";
  deletionReason.value = "";
  deletionSubmittedReason.value = null;
  err.value = "";
}

function dispatchAllowedSecondaryReads(recoverDenied = true) {
  if (!canReadRemoteSecurity() || awaitingInitialOverview.value) return;
  if (isLaneAllowed("deletion")) void loadRemoteDeletionStatus(recoverDenied);
  if (isLaneAllowed("phone-policy")) void loadPhonePolicy(recoverDenied);
  if (canShowThirdPartyLink.value) void linkedProviders.value?.refreshLinked(recoverDenied);
}

function dispatchPendingAllowedSecondaryReads() {
  if (!canReadRemoteSecurity() || awaitingInitialOverview.value) return;
  if (isLaneAllowed("deletion") && !deletionStatusCurrent.value && !deletionStatusLoading.value
    && !deletionStatusReadFailed.value && !securityDenials.value.deletion) {
    void loadRemoteDeletionStatus(true);
  }
  if (isLaneAllowed("phone-policy") && !phonePolicyCurrent.value && !phonePolicyLoading.value
    && !phonePolicyReadFailed.value && !securityDenials.value["phone-policy"]) {
    void loadPhonePolicy(true);
  }
}

function refreshSecurityForCurrentAccount() {
  if (canReadRemoteSecurity()) {
    void loadRemoteSecurity(true);
    dispatchAllowedSecondaryReads(true);
    if (!securityDenials.value.overview && !overviewReadback.value && !restoredPasswordReceipt.value) {
      const key = readAccountRow<AccountCommandRow>(SECURITY_COMMAND_TABLE, auth.accountId)?.commands?.[PASSWORD_CHANGE_INTENT];
      if (key) void checkRestoredPasswordReceipt(key);
    }
  }
}

async function refreshVisibleSecurity() {
  if (!canReadRemoteSecurity()) return;
  if (awaitingInitialOverview.value) {
    const overviewOk = securityRetryable.value.overview ? true : await loadRemoteSecurity(true);
    if (!overviewOk) throw new Error("SECURITY_READ_UNAVAILABLE");
    return;
  }
  // The shared recovery registry already handles any failed sections on this pull.
  const results = await Promise.all([
    securityRetryable.value.overview ? true : loadRemoteSecurity(true),
    !isLaneAllowed("deletion") || securityRetryable.value.deletion ? true : loadRemoteDeletionStatus(true),
    !isLaneAllowed("phone-policy") || securityRetryable.value["phone-policy"] ? true : loadPhonePolicy(true),
    canShowThirdPartyLink.value ? linkedProviders.value?.refreshLinked() : true,
  ]);
  if (results.includes(false)) throw new Error("SECURITY_READ_UNAVAILABLE");
}

const loadPhonePolicy = createSecurityRead("phone-policy", async (isCurrent) => {
  phonePolicyCurrent.value = false;
  phonePolicyLoading.value = true;
  try {
    const policy = await accountApi.phoneNumberPolicy();
    if (!isCurrent() || !isLaneAllowed("phone-policy")) return false;
    phonePolicy.value = policy;
    phonePolicyCurrent.value = true;
    phonePolicyReadFailed.value = false;
    delete securityDenials.value["phone-policy"];
    securityRetryable.value["phone-policy"] = false;
    return true;
  } catch (cause) {
    if (!isCurrent() || !isLaneAllowed("phone-policy")) return false;
    rejectSecurityRead("phone-policy", cause);
    phonePolicyReadFailed.value = true;
    return false;
  } finally {
    if (isCurrent()) phonePolicyLoading.value = false;
  }
});

const { retry: retryPhonePolicy } = useAutoRecovery({
  active: () => isLaneAllowed("phone-policy"),
  failed: () => remoteApiEnabled && isLaneAllowed("phone-policy") && !!securityRetryable.value["phone-policy"] && !phonePolicyLoading.value,
  retry: loadPhonePolicy,
  retryNotBefore: () => securityRetryNotBefore("phone-policy"),
  repeatMs: 30_000,
  repeatWhile: () => phoneEditing.value,
});

function phoneChangeMessage(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.message === "USER_PHONE_CHANGE_LIMIT_REACHED") return t.value.security.phoneChangeLimit;
    if (cause.message === "USER_PHONE_ALREADY_IN_USE") return t.value.security.phoneChangeInUse;
    if (cause.message === "USER_PHONE_CHANGE_CODE_INVALID") return t.value.security.phoneChangeInvalidCode;
    if (cause.message === "USER_PHONE_CHANGE_EXPIRED") return t.value.security.phoneChangeExpired;
    if (cause.message === "USER_PHONE_CHANGE_CHALLENGE_RATE_LIMITED") return t.value.security.phoneChangeRateLimited;
    if (cause.message === "USER_OTP_DELIVERY_UNAVAILABLE") return t.value.security.phoneChangeDeliveryUnavailable;
    if (cause.message === "USER_PHONE_INVALID" || cause.message === "USER_PHONE_UNCHANGED") return t.value.security.phoneChangeInvalidNumber;
  }
  return securityErrorMessage(cause);
}

function resetPhoneChallenge() {
  if (securityBusy.value) return;
  phoneChallenge.value = null;
  phoneOldCode.value = "";
  phoneNewCode.value = "";
  phoneError.value = "";
}

async function startPhoneChange() {
  if (securityBusy.value || !phoneChangeAllowed.value || !canShowPhoneChange.value) return;
  phoneError.value = "";
  if (!phonePassword.value || !validateNationalPhone("+" + phoneCountry.value, phoneNext.value)) {
    phoneError.value = t.value.security.phoneChangeCheckInput;
    return;
  }
  const pageScope = securityPageFence.capture("phone-change");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  securityBusy.value = true;
  try {
    const challenge = await accountApi.startPhoneNumberChange(phonePassword.value, phoneCountry.value, phoneNext.value);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    phoneChallenge.value = challenge;
    phonePassword.value = "";
  } catch (cause) {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) {
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSecurityAccountState();
      phoneError.value = phoneChangeMessage(cause);
    }
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

async function confirmPhoneChange() {
  if (securityBusy.value || !phoneChallenge.value || !phonePolicyCurrent.value || !canShowPhoneChange.value || securityDenials.value["phone-policy"]) return;
  phoneError.value = "";
  if (!/^[0-9]{6}$/.test(phoneOldCode.value) || !/^[0-9]{6}$/.test(phoneNewCode.value)) {
    phoneError.value = t.value.security.phoneChangeInvalidCode;
    return;
  }
  const pageScope = securityPageFence.capture("phone-change");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  const changeNo = phoneChallenge.value.changeNo;
  securityBusy.value = true;
  try {
    await accountApi.confirmPhoneNumberChange(changeNo, phoneOldCode.value, phoneNewCode.value);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    try { await authApi.logout(); } catch { /* The local session must still be cleared. */ }
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    toast.success(t.value.security.phoneChangeDone);
    session.signOutSession();
    auth.signOut();
    app.bindAccount("default");
    rebindAccountScopedStores("default");
    navReset({ url: "/pages/login/login", fail: () => {} });
  } catch (cause) {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) {
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSecurityAccountState();
      phoneError.value = phoneChangeMessage(cause);
    }
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

onShow(() => {
  securityPageVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(refreshVisibleSecurity, "pages/me/security");
  readPhoneBinding();
});
onHide(() => {
  securityPageVisible.value = false;
  releaseActiveRefresh();
  clearSecurityAccountState(true);
});
onUnmounted(() => {
  stopTwoFactorTimers();
  securityPageVisible.value = false;
  releaseActiveRefresh();
  clearSecurityAccountState();
});
const securityAccountSources = [() => app.accountKey, () => app.accountBindingEpoch, () => auth.accountId, () => auth.isAuthenticated] as const;
watch(securityAccountSources, () => {
  readPhoneBinding();
  clearRestrictedFeatures();
  clearSecurityAccountState();
}, { flush: "sync" });
// Page entry and sign-in share one trigger, after the synchronous account rebind.
watch([securityPageVisible, ...securityAccountSources], refreshSecurityForCurrentAccount);
watch(foregroundReadAllowed, allowed => {
  if (allowed && canReadRemoteSecurity()) void refreshVisibleSecurity().catch(() => {});
});

const passwordHintLine = computed(() => {
  if (remoteApiEnabled && !securityPresentation.value) return unknownMark(remoteSecurityReadFailed.value);
  return t.value.security.passwordHint.replace("{when}", formatDisplayDateTime(
    remoteApiEnabled ? securityPresentation.value?.passwordChangedAt : security.passwordChangedAt, dateLocale(),
  ));
});

async function readBackConfirmedSecurityCommand(
  section: keyof typeof securityReadbacks,
  confirmation: ConfirmedSecurityReadback,
) {
  const { pending, read, restartBackoff } = securityReadbacks[section];
  pending.value = confirmation;
  securityCommandToastId = confirmation.tone === "warn" ? toast.warn(confirmation.message()) : toast.success(confirmation.message());
  // A read started before the command was confirmed cannot confirm its result.
  const previousRead = securityReadsInFlight.get(section);
  if (previousRead) {
    await previousRead;
    if (pending.value !== confirmation) return;
  }
  if (!(await read()) && pending.value === confirmation && securityPageVisible.value) {
    restartBackoff();
  }
}

function settleSecurityReadback(pending: ShallowRef<ConfirmedSecurityReadback | null>) {
  const confirmation = pending.value;
  if (!confirmation) return;
  pending.value = null;
  confirmation.releaseReceipt?.();
}

function settleRestoredPasswordReceipt(accountKey: string) {
  const receipt = restoredPasswordReceipt.value;
  if (receipt?.state !== "confirmed" || !remoteSecurity.value) return;
  const released = releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, PASSWORD_CHANGE_INTENT, receipt.key);
  if (released || readAccountRow<AccountCommandRow>(SECURITY_COMMAND_TABLE, accountKey)?.commands?.[PASSWORD_CHANGE_INTENT] !== receipt.key) {
    restoredPasswordReceipt.value = null;
  }
}

async function checkRestoredPasswordReceipt(key = restoredPasswordReceipt.value?.key) {
  if (!key) return;
  const pageScope = securityPageFence.capture("password-receipt");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  restoredPasswordReceipt.value = { key, state: "checking" };
  try {
    const receipt = await accountApi.passwordCommandReceipt(key);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    // A missing receipt leaves the original key available for an explicit command retry.
    restoredPasswordReceipt.value = receipt ? { key, state: "confirmed" } : null;
    settleRestoredPasswordReceipt(accountKey);
  } catch {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) restoredPasswordReceipt.value = { key, state: "failed" };
  }
}

useAutoRecovery({
  failed: () => remoteApiEnabled && restoredPasswordReceipt.value?.state === "failed",
  retry: checkRestoredPasswordReceipt,
});

const loadRemoteSecurity = createSecurityRead("overview", async (isCurrent, accountKey) => {
  const readback = overviewReadback.value;
  remoteSecurityLoading.value = true;
  sessionPageLoading.value = false;
  remoteSecurity.value = null;
  try {
    const securityState = await accountApi.securityOverview();
    if (!isCurrent()) return false;
    remoteSecurity.value = securityState;
    securityPresentation.value = { ...securityState, sessions: [...securityState.sessions] };
    remoteSecurityReadFailed.value = false;
    delete securityDenials.value.overview;
    securityRetryable.value.overview = false;
    applyRestrictedFeatures(accountKey, securityState.restrictedFeatures);
    dispatchPendingAllowedSecondaryReads();
    if (overviewReadback.value === readback) settleSecurityReadback(overviewReadback);
    settleRestoredPasswordReceipt(accountKey);
    return true;
  } catch (cause) {
    if (!isCurrent()) return false;
    rejectSecurityRead("overview", cause);
    remoteSecurityReadFailed.value = true;
    if (resolvedRestrictedFeatures.value === null) {
      dispatchPendingAllowedSecondaryReads();
    }
    console.warn("[security] overview load failed:", cause);
    return false;
  } finally {
    if (isCurrent()) remoteSecurityLoading.value = false;
  }
});

const loadRemoteDeletionStatus = createSecurityRead("deletion", async (isCurrent) => {
  const readback = deletionReadback.value;
  deletionStatusCurrent.value = false;
  deletionStatusLoading.value = true;
  try {
    const status = await accountApi.accountDeletionStatus();
    if (!isCurrent() || !isLaneAllowed("deletion")) return false;
    deletionStatus.value = status;
    deletionStatusCurrent.value = true;
    deletionStatusReadFailed.value = false;
    delete securityDenials.value.deletion;
    securityRetryable.value.deletion = false;
    // The acknowledged request reads back CANCELLED, or a newer application has replaced it (one active
    // application at a time, PRD §4.5.3): either way the old cancellation is over and its own keys are released.
    const cancelledRequestNo = readback?.cancelledRequestNo;
    if (deletionReadback.value === readback && cancelledRequestNo && ((status.status === "CANCELLED" && status.requestNo === cancelledRequestNo)
        || (status.status !== "NONE" && status.requestNo !== cancelledRequestNo))) {
      settleSecurityReadback(deletionReadback);
    }
    return true;
  } catch (cause) {
    if (!isCurrent() || !isLaneAllowed("deletion")) return false;
    rejectSecurityRead("deletion", cause);
    deletionStatusReadFailed.value = true;
    return false;
  } finally {
    if (isCurrent()) deletionStatusLoading.value = false;
  }
});

// The deletion sheet blocks pull-to-refresh, so a failed read that blocks its submit keeps an in-place retry (03 §3.5.2).
const deletionReadBlocked = computed(() => remoteApiEnabled && !!deletionWriteUnavailableReason.value
  && (remoteSecurityReadFailed.value || deletionStatusReadFailed.value));
const deletionReadsLoading = computed(() => remoteSecurityLoading.value || deletionStatusLoading.value);
const deletionPrerequisitesLoading = computed(() => !!deletionWriteUnavailableReason.value && deletionReadsLoading.value);
const deletionSubmitDisabled = computed(() => !!deletionWriteUnavailableReason.value || deletionPending.value
  || (deletionSubmittedReason.value === null && !deletionReasonValidation.value.ok));
const repeatBlockedDeletionReads = () => deletionSheetOpen.value && deletionReadBlocked.value;
const overviewRecovery = useAutoRecovery({
  failed: () => remoteApiEnabled && !!securityRetryable.value.overview && !remoteSecurityLoading.value,
  retry: loadRemoteSecurity,
  retryNotBefore: () => securityRetryNotBefore("overview"),
  repeatMs: 30_000,
  repeatWhile: repeatBlockedDeletionReads,
});
const deletionRecovery = useAutoRecovery({
  active: () => isLaneAllowed("deletion"),
  failed: () => remoteApiEnabled && isLaneAllowed("deletion") && !!securityRetryable.value.deletion && !deletionStatusLoading.value,
  retry: loadRemoteDeletionStatus,
  retryNotBefore: () => securityRetryNotBefore("deletion"),
  repeatMs: 30_000,
  repeatWhile: repeatBlockedDeletionReads,
});

function retryDeletionReads() {
  if (deletionReadsLoading.value) return;
  if (remoteSecurityReadFailed.value) void overviewRecovery.retry();
  if (deletionStatusReadFailed.value) void deletionRecovery.retry();
}

const securityReadbacks = {
  overview: { pending: overviewReadback, read: loadRemoteSecurity, restartBackoff: overviewRecovery.restartBackoff },
  deletion: { pending: deletionReadback, read: loadRemoteDeletionStatus, restartBackoff: deletionRecovery.restartBackoff },
};

async function loadMoreSessions(): Promise<void> {
  const snapshot = remoteSecurity.value;
  if (!snapshot?.nextCursor || sessionPageLoading.value || remoteSecurityLoading.value) return;
  const path = `${securityReadPaths.overview}?cursor=${encodeURIComponent(snapshot.nextCursor)}`;
  if (Date.now() < (apiClient.readCooldownUntil?.(path) ?? 0)) {
    toast.error(t.value.empty.errorTitle);
    return;
  }
  const pageScope = securityPageFence.capture("security-sessions-page");
  const scope = captureAccountScope();
  const accountKey = auth.accountId;
  sessionPageLoading.value = true;
  try {
    const nextPage = await accountApi.securityOverview(snapshot.nextCursor);
    if (!isCurrentSecurityRequest(pageScope, scope, accountKey) || remoteSecurity.value !== snapshot) return;
    if (nextPage.nextCursor === snapshot.nextCursor) throw new Error("SECURITY_CURSOR_NOT_ADVANCING");
    const existing = new Set(snapshot.sessions.map((row) => row.id));
    remoteSecurity.value = { ...snapshot, nextCursor: nextPage.nextCursor,
      sessions: [...snapshot.sessions, ...nextPage.sessions.filter((row) => !existing.has(row.id))] };
    securityPresentation.value = { ...remoteSecurity.value, sessions: [...remoteSecurity.value.sessions] };
  } catch (cause) {
    if (!isCurrentSecurityRequest(pageScope, scope, accountKey) || remoteSecurity.value !== snapshot) return;
    if (isReadAuthorizationDenial(cause)) {
      rejectSecurityRead("overview", cause);
      remoteSecurityReadFailed.value = true;
    } else toast.error(t.value.empty.errorTitle);
  } finally {
    if (isCurrentSecurityRequest(pageScope, scope, accountKey)) sessionPageLoading.value = false;
  }
}

function detailVal(e: Event): string {
  return (e as unknown as { detail: { value: string } }).detail.value;
}
function onCurrent(e: Event) {
  current.value = detailVal(e);
  if (pwdFocusField.value === PWD_FIELD_CURRENT) pwdFocusField.value = "";
  if (pwdErrorField.value === PWD_FIELD_CURRENT) { err.value = ""; pwdErrorField.value = ""; }
}
function onNext(e: Event) {
  next.value = detailVal(e);
  if (pwdFocusField.value === PWD_FIELD_NEXT) pwdFocusField.value = "";
  if (pwdErrorField.value === PWD_FIELD_NEXT) { err.value = ""; pwdErrorField.value = ""; }
}
function onConfirmPwd(e: Event) {
  confirmPwd.value = detailVal(e);
  if (pwdFocusField.value === PWD_FIELD_CONFIRM) pwdFocusField.value = "";
  if (pwdErrorField.value === PWD_FIELD_CONFIRM) { err.value = ""; pwdErrorField.value = ""; }
}
function onTwoFactorPassword(e: Event) {
  twoFactorPassword.value = detailVal(e);
  twoFactorPasswordError.value = "";
  twoFactorPasswordFocus.value = false;
}
function onTwoFactorCode(e: Event) {
  twoFactorCode.value = detailVal(e).replace(/\D/g, "").slice(0, 6);
  if (!twoFactorCodeExpired()) twoFactorCodeError.value = "";
}
function onDeletionPassword(e: Event) {
  deletionPassword.value = detailVal(e);
}

function deviceIconKind(label: string): "phone" | "tablet" | "monitor" {
  if (/iPhone|Android|Phone/i.test(label)) return "phone";
  if (/iPad|Tablet/i.test(label)) return "tablet";
  return "monitor";
}

function surfaceLabel(s: SessionListItem): string {
  if (s.entrySurface === "signed-app") return t.value.security.sessionSurfaceSigned;
  if (s.entrySurface === "white-app") return t.value.security.sessionSurfaceWhite;
  return t.value.security.sessionSurfaceH5;
}

function sessionDeviceLabel(s: SessionListItem): string {
  return remoteApiEnabled ? s.deviceName : `${s.deviceName} · ${surfaceLabel(s)}`;
}

// Display only: a device name reads 「品牌 型号 · 系统」 or 「浏览器 · 系统」, and its parts wrap as units (03 §3.6.1).
// A model code such as SM-A5760 never breaks at its hyphen (non-breaking hyphen U+2011, also in the confirm).
function deviceNameParts(s: SessionListItem): string[] {
  return sessionDeviceLabel(s).replace(/-/g, "\u2011").split(" · ");
}

// Where and when, wrapped as units like the name.
function sessionSecondaryParts(s: SessionListItem): [string, string] {
  const location = remoteApiEnabled ? s.ip : t.value.security.sessionLocation;
  return [location, lastActiveLabel(s.lastActiveMs)];
}

function lastActiveLabel(ms: number | null): string {
  if (ms === null || displayTimestamp(ms) === null) return "—";
  const diff = Date.now() - ms;
  if (diff < 5 * 60 * 1000) return t.value.security.timeJustNow;
  if (diff < 3600 * 1000) return fmt(t.value.security.timeMinutesAgo, { n: Math.floor(diff / 60000) });
  if (diff < 24 * 3600 * 1000) return fmt(t.value.security.timeHoursAgo, { n: Math.floor(diff / 3600000) });
  return fmt(t.value.security.timeDaysAgo, { n: Math.floor(diff / (24 * 3600 * 1000)) });
}

function clearPasswordForm() {
  editingPwd.value = false;
  err.value = "";
  pwdErrorField.value = "";
  current.value = "";
  next.value = "";
  confirmPwd.value = "";
}

function cancelPwd() {
  if (!securityBusy.value) clearPasswordForm();
}

async function submitPasswordChange() {
  if (passwordSubmitDisabled.value) return;
  const pageScope = securityPageFence.capture(PASSWORD_CHANGE_INTENT);
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  err.value = "";
  pwdErrorField.value = "";
  if (!current.value) {
    err.value = t.value.login.errorInvalidPassword;
    pwdErrorField.value = PWD_FIELD_CURRENT;
    focusPwdField(PWD_FIELD_CURRENT);
    return;
  }
  if (!isPasswordOk(next.value)) {
    err.value = t.value.security.passwordShort;
    pwdErrorField.value = PWD_FIELD_NEXT;
    focusPwdField(PWD_FIELD_NEXT);
    return;
  }
  if (next.value !== confirmPwd.value) {
    err.value = t.value.security.passwordMismatch;
    pwdErrorField.value = PWD_FIELD_CONFIRM;
    focusPwdField(PWD_FIELD_CONFIRM);
    return;
  }
  const currentPassword = current.value;
  const newPassword = next.value;
  securityBusy.value = true;
  try {
    if (remoteApiEnabled) {
      const commandKey = acquireAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, PASSWORD_CHANGE_INTENT, "password");
      const priorReceipt = await accountApi.passwordCommandReceipt(commandKey);
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (!priorReceipt) await accountApi.changePassword(currentPassword, newPassword, commandKey);
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      clearPasswordForm();
      await readBackConfirmedSecurityCommand("overview", {
        message: () => priorReceipt ? t.value.security.passwordRecovered : t.value.security.passwordSaved,
        releaseReceipt: () => { releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, PASSWORD_CHANGE_INTENT, commandKey); },
      });
    } else {
      security.changePassword(currentPassword, newPassword);
      clearPasswordForm();
      toast.success(t.value.security.passwordSaved);
    }
  } catch (cause) {
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    if (isApiRefusal(cause, 401, "CURRENT_PASSWORD_INVALID")) {
      pwdErrorField.value = PWD_FIELD_CURRENT;
    } else if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      clearSecurityAccountState();
    }
    // Keep the operation number until a committed receipt is confirmed; never store passwords.
    err.value = securityErrorMessage(cause);
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

async function toggleTwoFactor(value: boolean, resend = false) {
  if (securityBusy.value || overviewReadback.value) return;
  if (!requireAccountPhone()) return;
  const pageScope = securityPageFence.capture("two-factor");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  if (sessionWriteUnavailableReason.value) {
    notifySecurityReadUnavailable();
    return;
  }
  if (!twoFactorPassword.value) {
    twoFactorPasswordError.value = t.value.security.twoFactorPasswordRequired;
    twoFactorPasswordFocus.value = true;
    toast.error(t.value.login.errorInvalidPassword);
    return;
  }
  if (value === twoFactorEnabled.value) return;
  if (!value && !resend) {
    const ok = await uiConfirm({
      title: t.value.security.twoFactorDisable,
      message: t.value.security.twoFactorConfirmDisable,
      danger: true,
      confirmLabel: t.value.security.twoFactorDisable,
      owner: securityConfirmOwner,
    });
    if (!ok || !isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  }
  if (!remoteApiEnabled) {
    security.setTwoFactor(value, twoFactorPassword.value);
    twoFactorPassword.value = "";
    value ? toast.success(t.value.security.twoFactorEnabledToast) : toast.warn(t.value.security.twoFactorDisabledToast);
    return;
  }
  if (sessionWriteUnavailableReason.value) {
    notifySecurityReadUnavailable();
    return;
  }
  securityBusy.value = true;
  try {
    const challenge = await accountApi.sendTwoFactorChallenge(value, twoFactorPassword.value);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    twoFactorTarget.value = value;
    twoFactorChallengeNo.value = challenge.challengeNo;
    twoFactorPhoneMasked.value = challenge.phoneMasked;
    twoFactorCode.value = "";
    twoFactorCodeError.value = "";
    twoFactorPasswordError.value = "";
    twoFactorResent.value = resend;
    // The code field and its 「验证码已发送至…」 line are the result; no toast repeats it (03 §3.5.1, review I02).
    startTwoFactorTimers(challenge.expiresInSeconds);
  } catch (cause) {
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    // Only a real session loss (the client's auth kind) ends the account state. A 401 CURRENT_PASSWORD_INVALID is the
    // server answering this form: the sheet stays open and the answer goes on the password field (03 §3.3).
    if (cause instanceof ApiError && cause.kind === "auth") clearSecurityAccountState();
    console.warn("[security] 2FA challenge failed:", cause);
    if (isApiRefusal(cause, 401, "CURRENT_PASSWORD_INVALID")) {
      twoFactorPasswordError.value = securityErrorMessage(cause);
      twoFactorPasswordFocus.value = true;
    // Any other failed send is an operation failure: one toast above the sheet (03 §3.5.1). The sheet stays open with
    // the password kept, so 确认 sends the code again.
    } else {
      // A failed resend may already have retired the earlier code on the server (it is invalidated before the new one
      // goes out), so the field stops treating it as valid: it reads expired and resend stays open.
      if (resend && twoFactorChallengeNo.value) {
        twoFactorValidUntil = Date.now();
        tickTwoFactorTimers();
      }
      toast.error(securityErrorMessage(cause));
    }
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

async function confirmTwoFactorChallenge() {
  if (securityBusy.value || overviewReadback.value || sessionWriteUnavailableReason.value
    || twoFactorTarget.value === null || !twoFactorChallengeNo.value) return;
  // A sheet reopened on a kept challenge starts with an empty password, as the send step does.
  if (!twoFactorPassword.value) {
    twoFactorPasswordError.value = t.value.security.twoFactorPasswordRequired;
    twoFactorPasswordFocus.value = true;
    toast.error(t.value.login.errorInvalidPassword);
    return;
  }
  if (!/^\d{6}$/.test(twoFactorCode.value)) {
    twoFactorCodeError.value = t.value.login.errorInvalidCode;
    return;
  }
  const pageScope = securityPageFence.capture("two-factor-confirm");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  const target = twoFactorTarget.value;
  securityBusy.value = true;
  try {
    await accountApi.updateTwoFactor(target, twoFactorPassword.value, twoFactorChallengeNo.value, twoFactorCode.value);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    clearTwoFactorSheet();
    await readBackConfirmedSecurityCommand("overview", {
      message: () => target ? t.value.security.twoFactorEnabledToast : t.value.security.twoFactorDisabledToast,
      tone: target ? undefined : "warn",
    });
  } catch (cause) {
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    // As on send: only the client's auth kind is a session loss; business 401s keep the sheet and its inputs.
    if (cause instanceof ApiError && cause.kind === "auth") clearSecurityAccountState();
    console.warn("[security] 2FA update failed:", cause);
    // A code problem belongs to the field. The server answers wrong and expired alike; a wrong code leaves the challenge
    // open, so while the code is still valid the field says the code is wrong, after that that it expired. Neither
    // touches the resend cooldown. A wrong current password goes on its field; other failures stay a toast (03 §3.5.1).
    if (isApiRefusal(cause, 401, "USER_TWO_FACTOR_OTP_INVALID_OR_EXPIRED") || isApiRefusal(cause, 422, "USER_TWO_FACTOR_OTP_REQUIRED")) {
      twoFactorCodeError.value = twoFactorCodeExpired() ? t.value.addrRebind.otpExpired : t.value.security.twoFactorCodeWrong;
    } else if (isApiRefusal(cause, 401, "CURRENT_PASSWORD_INVALID")) {
      twoFactorPasswordError.value = securityErrorMessage(cause);
      twoFactorPasswordFocus.value = true;
    } else toast.error(securityErrorMessage(cause));
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

async function handleRevoke(s: SessionListItem) {
  if (sessionWriteDisabled.value) return;
  const pageScope = securityPageFence.capture("session-revoke");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  // Name the row the user tapped and what ends (03 §3.5): two installs can share a name, network and relative time, so
  // the exact last-active time tells them apart. The 「·」 never ends a line and the date and time stay together.
  const ok = await uiConfirm({
    title: t.value.security.sessionRevokeConfirm,
    message: fmt(t.value.security.sessionRevokeConfirmBody, {
      device: sessionDeviceLabel(s).replace(/-/g, "\u2011").replace(/ · /g, "\u00A0·\u00A0"),
      time: formatDisplayDateTime(s.lastActiveMs, dateLocale()).replace(/ /g, "\u00A0"),
    }),
    danger: true,
    confirmLabel: t.value.security.sessionRevoke,
    owner: securityConfirmOwner,
  });
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey) || sessionWriteDisabled.value) return;
  if (ok) {
    securityBusy.value = true;
    try {
      if (remoteApiEnabled) {
        await accountApi.revokeSession(s.id);
        if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
        await readBackConfirmedSecurityCommand("overview", {
          message: () => t.value.security.sessionRevoked,
        });
      } else {
        session.revokeSession(s.id);
        toast.success(t.value.security.sessionRevoked);
      }
    } catch (cause) {
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSecurityAccountState();
      toast.error(securityErrorMessage(cause));
    } finally {
      if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
    }
  }
}

async function handleRevokeAll() {
  if (sessionWriteDisabled.value || !hasOtherSessions.value) return;
  const pageScope = securityPageFence.capture("session-revoke-all");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  const ok = await uiConfirm({
    title: t.value.security.revokeAll,
    message: t.value.security.revokeAllConfirm,
    danger: true,
    confirmLabel: t.value.security.revokeAll,
    owner: securityConfirmOwner,
  });
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey) || sessionWriteDisabled.value) return;
  if (ok) {
    securityBusy.value = true;
    try {
      if (remoteApiEnabled) {
        await accountApi.revokeOtherSessions();
        if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
        await readBackConfirmedSecurityCommand("overview", {
          message: () => t.value.security.revokeAllDone,
        });
      } else {
        session.revokeAllOtherSessions();
        toast.success(t.value.security.revokeAllDone);
      }
    } catch (cause) {
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSecurityAccountState();
      toast.error(securityErrorMessage(cause));
    } finally {
      if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
    }
  }
}

async function handleDeleteAccount() {
  // 🔴 重入闸(审计 P2):本函数在「刷新权威面」处有一次真网络往返 —— 没有这道闸,
  //   双击会各推一个确认弹窗进队列(confirm 是队列不是单例),确认完第一个立刻露出
  //   第二个一模一样的,极易连着点两次。同文件另外两个操作(改密 / 2FA)都有同款闸。
  if (securityBusy.value || !canShowAccountDeletion.value || deletionSubmitDisabled.value) return;
  const pageScope = securityPageFence.capture("account-deletion");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  if (remoteApiEnabled && !deletionPassword.value) {
    toast.error(t.value.login.errorInvalidPassword);
    return;
  }
  // 🔴 重入闸的另一半:入口挡掉的是「busy 期间再点」,这里保证 busy 覆盖**整个**流程
  //   (含刷新等待与确认弹窗停留),所有出口统一由 finally 放闸 —— 不靠每条 return 记得复位。
  securityBusy.value = true;
  try {
    // 余额、提现列表和质押均须读取成功，未知状态不能按已结清放行。
    if (remoteApiEnabled) {
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      const [fleet, withdrawals, stake] = await Promise.allSettled([
        app.refreshRemoteFleet(), app.refreshRemoteWithdrawalList(), staking.syncRemote(),
      ]);
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      const fleetOk = fleet.status === "fulfilled" && fleet.value === true;
      const withdrawalsOk = withdrawals.status === "fulfilled" && withdrawals.value === true;
      const stakeOk = stake.status === "fulfilled" && stake.value === true;
      if (!fleetOk || !withdrawalsOk || !stakeOk) {
        toast.error(t.value.security.deleteAccountVerifyFailed);
        return;
      }
    }
    // 沿用提现记录的在途判据和处理入口。
    if (app.inFlightWithdrawals.length > 0) {
      const view = await uiConfirm({
        title: t.value.security.deleteAccountBlockedTitle,
        message: t.value.security.deleteAccountBlockedByWithdrawal,
        confirmLabel: t.value.security.deleteAccountViewWithdrawals,
        owner: securityConfirmOwner,
      });
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (view && !(await navTo("/pages/me/wallet-withdraw-tracking"))
        && isCurrentSecurityRequest(pageScope, accountScope, accountKey)) toast.error(t.value.ui.navigationFailed);
      return;
    }
    // 本金尚未回到可用余额的质押，包括已到期但未领取的部分。
    const lockedPrincipal = staking.positions
      .filter((p) => p.status === "pending-lock" || p.status === "active" || p.status === "matured")
      .reduce((s, p) => s + p.amountUSDT, 0);
    if (lockedPrincipal > 0) {
      const stakingVisible = config.isEnabled("stakingVisible");
      const view = await uiConfirm({
        title: t.value.security.deleteAccountBlockedTitle,
        message: fmt(stakingVisible ? t.value.security.deleteAccountBlockedByPrincipal : t.value.security.deleteAccountBlockedByHiddenStaking, { principal: formatAmount(lockedPrincipal, "full") }),
        confirmLabel: stakingVisible ? t.value.security.deleteAccountViewStaking : t.value.help.contactSupport,
        owner: securityConfirmOwner,
      });
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (view && !(await navTo(stakingVisible ? "/pages/staking/staking" : "/pages/support/chat?start=support"))
        && isCurrentSecurityRequest(pageScope, accountScope, accountKey)) toast.error(t.value.ui.navigationFailed);
      return;
    }
    if (deletionBalanceBlock.value === "debt") {
      deletionDebtOpen.value = true;
      return;
    }
    if (deletionBalanceBlock.value) {
      const hasNex = app.user.nexBalance > 0;
      const view = await uiConfirm({
        title: t.value.security.deleteAccountBlockedTitle,
        message: fmt(t.value.security.deleteAccountBlockedByBalance, {
          usdt: formatAmount(app.user.usdtBalance, "full"), nex: formatAmount(app.user.nexBalance, "full"),
        }),
        confirmLabel: hasNex ? t.value.security.deleteAccountViewExchange : t.value.security.deleteAccountWithdrawBalance,
        owner: securityConfirmOwner,
      });
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (view && !(await navTo(hasNex ? "/pages/me/wallet-exchange" : "/pages/me/wallet-withdraw-method"))
        && isCurrentSecurityRequest(pageScope, accountScope, accountKey)) toast.error(t.value.ui.navigationFailed);
      return;
    }
    // Title says the result, one sentence adds the next step; the primary is the solid primary type (03 §3.1, §3.5).
    const ok = await uiConfirm({
      title: t.value.security.deleteAccountConfirmTitle,
      message: t.value.security.deleteAccountConfirm,
      confirmLabel: t.value.security.deleteAccount,
      owner: securityConfirmOwner,
    });
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    if (ok) {
      if (remoteApiEnabled) {
        if (deletionSubmitDisabled.value) return;
        let command: ReturnType<typeof acquireAccountCommand> | undefined;
        try {
          const retainedKey = readAccountRow<AccountCommandRow>(SECURITY_COMMAND_TABLE, accountKey, true)
            ?.commands?.[DELETION_REQUEST_INTENT];
          if (!retainedKey && !deletionReasonValidation.value.ok) return;
          command = acquireAccountCommand(
            SECURITY_COMMAND_TABLE, accountKey, DELETION_REQUEST_INTENT, "app-security:account-deletion", deletionReason.value,
          );
          // An older stored key was created without a reason field.
          const request = await accountApi.requestAccountDeletion(deletionPassword.value, command.key, command.payload);
          if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
          releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, DELETION_REQUEST_INTENT, command.key);
          syncDeletionSubmittedReason(accountKey);
          if (request.status === "CANCELLED") {
            deletionStatus.value = request;
            deletionStatusCurrent.value = true;
            toast.info(t.value.security.deleteAccountCancelledReplay);
            return;
          }
          useConversations().discardHumanOutbox();
          toast.success(t.value.security.deleteAccountToast, request.requestNo);
          const logoutRevision = sessionVault.revision();
          app.interruptAllTasks("logged-out");
          await app.pauseLocalPhoneRuntimeBeforeSignOut();
          if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)
              || (sessionVault.revision() !== logoutRevision && !sessionVault.isRefreshContinuation(logoutRevision))) return;
          try {
            await authApi.logout();
          } catch {
            if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
            // Remote deletion is already accepted. Clear this shell even when
            // native cleanup needs another startup, while reporting failure.
            toast.warn(t.value.session.nativeStorageFailure);
          }
          if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
          if (sessionVault.read()) return; // A newer login won the logout CAS.
        } catch (cause) {
          if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
          if (command && !command.reused && (isApiRefusal(cause, 401, "CURRENT_PASSWORD_INVALID")
            || isApiRefusal(cause, 429, "USER_SECURITY_VERIFICATION_RATE_LIMITED"))) {
            releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, DELETION_REQUEST_INTENT, command.key);
          }
          if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) clearSecurityAccountState();
          syncDeletionSubmittedReason(accountKey);
          toast.error(securityErrorMessage(cause));
          return;
        }
      } else {
        if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
        if (!deleteMockAuthAccount(auth.accountId)) {
          toast.error(t.value.security.opFailed);
          return;
        }
        toast.success(t.value.security.deleteAccountToast);
      }
      if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
      if (!remoteApiEnabled) app.interruptAllTasks("logged-out");
      if (!remoteApiEnabled) useConversations().discardHumanOutbox();
      session.signOutSession();
      auth.signOut();
      // 删除账号即登出兜底:清全部账号级数据内存残留(P2-8 纵深防御)。app + 28 store 归 default。
      app.bindAccount("default");
      rebindAccountScopedStores("default");
      navReset({ url: "/pages/login/login", fail: () => {} });
    }
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

async function handleCancelAccountDeletion() {
  if (!remoteApiEnabled || !canShowAccountDeletion.value || !deletionPending.value || deletionCancelDisabled.value) return;
  const pageScope = securityPageFence.capture("account-deletion-cancel");
  const accountScope = captureAccountScope();
  const accountKey = auth.accountId;
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  const ok = await uiConfirm({
    title: t.value.security.cancelDeletionRequest,
    message: t.value.security.cancelDeletionMessage,
    confirmLabel: t.value.security.cancelDeletionRequest,
    cancelLabel: t.value.security.keepDeletionRequest,
    owner: securityConfirmOwner,
  });
  if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
  if (!ok || !deletionPending.value || deletionCancelDisabled.value) return;
  securityBusy.value = true;
  try {
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    const current = deletionStatus.value;
    if (!current || current.status === "NONE") return;
    const requestKey = readAccountRow<AccountCommandRow>(SECURITY_COMMAND_TABLE, accountKey)?.commands?.[DELETION_REQUEST_INTENT];
    const intent = `account-deletion-cancel:${current.requestNo}:${current.version}`;
    const key = acquireAccountCommandKey(
      SECURITY_COMMAND_TABLE,
      accountKey,
      intent,
      "app-security:account-deletion-cancel",
    );
    const cancelled = await accountApi.cancelAccountDeletion(current.version, key);
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    if (cancelled.status !== "CANCELLED" || cancelled.requestNo !== current.requestNo) {
      throw new Error("ACCOUNT_DELETION_CANCEL_RESPONSE_INVALID");
    }
    await readBackConfirmedSecurityCommand("deletion", {
      cancelledRequestNo: cancelled.requestNo,
      message: () => t.value.security.cancelDeletionSuccess,
      releaseReceipt: () => {
        releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, intent, key);
        if (requestKey) releaseAccountCommandKey(SECURITY_COMMAND_TABLE, accountKey, DELETION_REQUEST_INTENT, requestKey);
        syncDeletionSubmittedReason(accountKey);
      },
    });
  } catch (cause) {
    if (!isCurrentSecurityRequest(pageScope, accountScope, accountKey)) return;
    const unauthorized = cause instanceof ApiError && (cause.status === 401 || cause.status === 403);
    if (unauthorized) clearSecurityAccountState();
    if (isApiRefusal(cause, 409, "ACCOUNT_DELETION_VERSION_CONFLICT", "ACCOUNT_DELETION_CONCURRENT_UPDATE")) {
      // Only a GET started after the conflict can make the cancellation actionable again.
      securityReadsInFlight.delete("deletion");
      deletionStatusCurrent.value = false;
      deletionStatusLoading.value = false;
    }
    toast.error(securityErrorMessage(cause));
    if (!unauthorized) await loadRemoteDeletionStatus();
  } finally {
    if (isCurrentSecurityRequest(pageScope, accountScope, accountKey)) securityBusy.value = false;
  }
}

// UI carriers only: the existing security commands retain their validation and request fences.
function openTwoFactorSheet() {
  if (sessionWriteDisabled.value) return;
  requestedTwoFactor.value = !twoFactorEnabled.value;
  // A code sent before the sheet was closed still counts while it is valid and for the same switch: the sheet reopens
  // on its code step and the resend cooldown runs on. Expired, or for the other direction, it starts over.
  if (twoFactorChallengeNo.value && (twoFactorCodeExpired() || twoFactorTarget.value !== requestedTwoFactor.value)) clearTwoFactorSheet();
  twoFactorSheetOpen.value = true;
}
function resendTwoFactorCode() {
  if (twoFactorTarget.value === null || twoFactorResendLeft.value > 0) return;
  void toggleTwoFactor(twoFactorTarget.value, true);
}
function clearTwoFactorSheet() {
  stopTwoFactorTimers();
  twoFactorResent.value = false;
  twoFactorCodeError.value = "";
  twoFactorSheetOpen.value = false;
  twoFactorCode.value = "";
  twoFactorChallengeNo.value = "";
  twoFactorPhoneMasked.value = "";
  twoFactorTarget.value = null;
  twoFactorPassword.value = "";
  twoFactorPasswordError.value = "";
}
function closeTwoFactorSheet() {
  if (securityBusy.value) return;
  // Closing keeps a still-valid challenge (number, phone, resend deadline) for this page and account, so closing and
  // reopening the sheet cannot skip the 60s resend wait; the password and the typed code are cleared as before.
  if (twoFactorChallengeNo.value && !twoFactorCodeExpired()) {
    twoFactorSheetOpen.value = false;
    twoFactorPassword.value = "";
    twoFactorPasswordError.value = "";
    twoFactorCode.value = "";
    twoFactorCodeError.value = "";
    return;
  }
  clearTwoFactorSheet();
}
function closeDeletionSheet() {
  if (securityBusy.value) return;
  deletionSheetOpen.value = false;
  deletionDebtOpen.value = false;
  deletionPassword.value = "";
  deletionReason.value = "";
}
function openDeletionSheet() {
  if (securityBusy.value || !canShowAccountDeletion.value || deletionPending.value || securityDenials.value.overview || securityDenials.value.deletion) return;
  if (remoteApiEnabled) syncDeletionSubmittedReason(auth.accountId);
  deletionSheetOpen.value = true;
}
// Display only: the rows show the guards of togglePhoneEditing and openDeletionSheet above.
const phoneRowRefused = computed(() => !!securityDenials.value["phone-policy"]);
const deletionRowBlocked = computed(() => securityBusy.value || deletionPending.value || !!securityDenials.value.overview || !!securityDenials.value.deletion);
watch(twoFactorEnabled, (value) => { if (value === requestedTwoFactor.value) twoFactorSheetOpen.value = false; });

// ── styles ──

// De-carded settings group (form b): filled surface, no border. The first group
// sits at the global 24px header gap (no top margin); groupGap spaces the rest.
const cardStyle: CSSProperties = { boxShadow: "none",
  padding: "0 16px",
  background: "var(--v5-surface)",
  borderRadius: "var(--ui-radius-surface)",
};
const groupGap: CSSProperties = { marginTop: "var(--v5-space-3)" };
const rowStyle: CSSProperties = {
  boxSizing: "border-box",
  gap: "var(--v5-space-3)",
  minHeight: "64px",
  padding: "10px 0",
};
const rowBorderedStyle: CSSProperties = {
  boxSizing: "border-box",
  gap: "var(--v5-space-3)",
  minHeight: "64px",
  padding: "9.5px 0",
  borderTop: "1px solid var(--v5-border)",
};
// Settings rows (password, 2FA, phone) are menu rows: list-title role at 400 (03 §3.5, 10.1).
const rowLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-title)",
  lineHeight: "var(--ui-type-list-title-lh)",
  fontWeight: 400,
  color: "var(--v5-ink)",
};
const rowSubStyle: CSSProperties = {
  marginTop: "2px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "var(--ui-type-list-subtitle-lh)",
  color: "var(--v5-ink-3)",
};
// A device row is a content row, its name over a subtitle: list-title role at 500, the list-subtitle role 4px under it
// (03 §3.5, 01 §1.3, 10.1). The settings rows above stay menu rows at 400.
const sessionLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-title)",
  lineHeight: "var(--ui-type-list-title-lh)",
  fontWeight: "var(--ui-type-list-title-weight)",
  color: "var(--v5-ink)",
};
const sessionMetaStyle: CSSProperties = {
  marginTop: "4px",
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "var(--ui-type-list-subtitle-lh)",
  color: "var(--v5-ink-3)",
};
const passwordHintStyle: CSSProperties = { ...rowSubStyle, whiteSpace: "normal", overflowWrap: "break-word" };
const chevronStyle: CSSProperties = { flexShrink: 0 };
const footerStyle: CSSProperties = {
  marginTop: "var(--v5-space-2)",
  marginLeft: "var(--v5-space-5)",
  marginRight: "var(--v5-space-5)",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-note)",
  color: "var(--v5-ink-3)",
  lineHeight: "var(--ui-type-note-lh)",
};
const mockModeBannerStyle: CSSProperties = {
  marginTop: "10px",
  padding: "8px 10px",
  borderRadius: "8px",
  background: "var(--v5-warning-soft)",
};
const mockModeBannerTextStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-chip)",
  lineHeight: "var(--ui-type-chip-lh)",
  fontWeight: "var(--ui-type-chip-weight)" as CSSProperties["fontWeight"],
  color: "var(--v5-warning)",
};
// An unread value at the row's end (two-factor switch, sessions): the right-summary role, muted ink, as the shared switch's
// unknown 「—」 (03 §3.3, §3.5; 10.1 辅助数值／右侧摘要; 01 §1.1.1: unknown is information, not disabled ink).
const unavailableValueStyle: CSSProperties = {
  marginLeft: "auto",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-meta)",
  lineHeight: "var(--ui-type-meta-lh)",
  fontWeight: "var(--ui-type-meta-weight)",
  color: "var(--v5-ink-3)",
};
// Section title role (03 §3.9, 10.1); its tracking is in .security-section-head (01 §1.2).
const sectionHeadStyle: CSSProperties = {
  marginLeft: "var(--v5-space-5)",
  marginRight: "var(--v5-space-5)",
  marginTop: "var(--v5-space-8)",
  marginBottom: "var(--v5-space-3)",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-section)",
  lineHeight: "var(--ui-type-section-lh)",
  fontWeight: "var(--ui-type-section-weight)",
  color: "var(--v5-ink)",
};
const pwdFormStyle: CSSProperties = {
  borderTop: "1px solid var(--v5-border)",
  padding: "12px 0",
  display: "flex",
  flexDirection: "column",
  gap: "var(--v5-space-2)",
};
const pwdInputStyle: CSSProperties = {
  height: "44px",
  background: "var(--v5-surface-2)",
  borderRadius: "8px",
  padding: "0 12px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-input)",
  lineHeight: "var(--ui-type-input-lh)",
  color: "var(--v5-ink)",
};
const errStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-list-subtitle)",
  color: "var(--v5-danger)",
};
const pwdCancelStyle: CSSProperties = {
  height: "44px",
  borderRadius: "8px",
  background: "var(--v5-surface-2)",
};
const pwdCancelLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "15px",
  color: "var(--v5-ink-2)",
};
const pwdSaveStyle: CSSProperties = {
  height: "44px",
  borderRadius: "8px",
  background: "var(--v5-brand)",
};
const pwdSaveLabelStyle: CSSProperties = {
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-button)",
  fontWeight: "var(--ui-type-button-weight)",
  color: "var(--v5-on-brand)",
};
const revokeBtnStyle: CSSProperties = {
  width: "44px",
  height: "44px",
  marginRight: "-8px",
  flexShrink: 0,
};
const revokeAllRowStyle: CSSProperties = {
  minHeight: "52px",
  borderTop: "1px solid var(--v5-border)",
};
const loadMoreRowStyle: CSSProperties = { minHeight: "44px", marginTop: "var(--v5-space-1)" };
const loadMoreLabelStyle: CSSProperties = {
  font: "var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5)",
  color: "var(--v5-brand)",
};
// Account deletion is a reverse action (user): the page's last row in neutral text and icon; the sheet and its
// confirm dialog carry the consequence.
const dangerLabelStyle: CSSProperties = rowLabelStyle;


</script>

<style scoped>
.security-providers { margin-top:18px; margin-bottom:var(--v5-space-6); }
.security-denied { display:flex; flex-wrap:wrap; align-items:flex-start; gap:4px 8px; margin-top:12px; }
.security-denied__icon { flex:none; margin-top:2px; color:var(--v5-warning-ink); }
.security-denied__title { flex:1 1 160px; min-width:0; color:var(--v5-ink); font:500 var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); overflow-wrap:break-word; }
.security-denied__link { flex:none; margin-left:auto; }
.security-providers :deep(.oauth-title) { font:var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5); margin:0 4px 12px; color:var(--v5-ink); }
.security-providers :deep(.auth-provider) { position:relative; height:88px; min-height:88px; border-radius:18px; background:var(--v5-surface); gap:6px; }
.security-providers :deep(.auth-provider--linked) { box-shadow:none; }
:global([data-theme="light"] .security-providers .auth-provider--linked) { box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--v5-success) 55%,transparent); }
.security-providers :deep(.auth-provider--linked)::after { content:""; position:absolute; top:8px; right:8px; width:18px; height:18px; display:grid; place-items:center; border-radius:50%; background:var(--v5-success); color:var(--v5-on-brand); font-size:12px; }
.security-phone { margin-top:0!important; border-radius:0 0 22px 22px!important; }
.security-phone > view:first-child { margin-inline:-16px; padding-inline:16px!important; border-top:1px solid var(--v5-border); }
.security-session-meta { font-family:var(--font-metric)!important; }
/* 17–23px titles track -0.01em; the 16px tier below 375 and Chinese take none (01 §1.2). */
@media (min-width: 375px) { .security-section-head { letter-spacing:-.01em; } }
.security-section-head:lang(zh) { letter-spacing:0; }
/* A device row opens nothing, so its name and its IP and time line are never cut (03 §3.6.1): their parts (model,
   system; IP, time) wrap as units, a part longer than the line wraps between words, and the "·" travels with the part
   after it. When that part starts a new line, the separator (--sep wide) and its 4px gap fall into the space the line
   is shifted left by and clipped at, as on the home feed. The revoke button keeps its 44px target beside the wrapped
   text. The monospaced IP and time line gives its "·" a monospaced cell. */
.security-session-parts { --sep:4px; display:flex; flex-wrap:wrap; column-gap:var(--v5-space-1); margin-left:calc(-4px - var(--sep)); clip-path:inset(-4px -4px -4px calc(4px + var(--sep))); }
.security-session-parts > :first-child { margin-left:calc(4px + var(--sep)); }
.security-session-parts__lead { min-width:0; overflow-wrap:break-word; }
.security-session-parts__tail { display:inline-flex; gap:var(--v5-space-1); min-width:0; }
.security-session-parts__tail > :first-child { flex:none; width:var(--sep); text-align:center; }
.security-session-parts__tail > :last-child { min-width:0; overflow-wrap:break-word; }
.security-session-parts.security-session-meta { --sep:.6em; }
.security-providers :deep([data-provider="Google"] .auth-provider__icon) { width:22px; height:22px; flex-basis:22px; }
.security-providers :deep([data-provider="Google"] svg) { width:22px; height:22px; flex-shrink:0; }
.security-providers :deep([data-provider="Apple"] .auth-provider__icon) { color:var(--v5-ink); }
.security-providers :deep([data-provider="Telegram"] .auth-provider__icon) { width:22px; height:22px; flex-basis:22px; }
.security-providers :deep([data-provider="Telegram"] svg) { width:22px; height:22px; flex-shrink:0; transform:translateY(-1px); }
.security-providers :deep([data-provider="Telegram"] path) { fill:var(--ui-telegram-brand); }
.security-providers :deep(.auth-provider--linked)::before { content:""; position:absolute; z-index:1; top:11.5px; right:11.5px; width:11px; height:11px; background:var(--v5-on-brand); mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12.5 5 4.5 9-9.5'/%3E%3C/svg%3E") center/contain no-repeat; }
/* Square bottom corners only while the phone card is joined underneath; hidden phone change keeps the card fully rounded. */
.security-credentials--joined { border-radius:22px 22px 0 0!important; }
.security-danger { margin-top:var(--v5-space-8)!important; }
/* While a request is pending the entry row is not tappable, so its label is muted and it has no chevron. */
.security-danger-label--pending { color:var(--v5-ink-3)!important; }
/* In the card the submitted reason is a divided row, not a filled box (the box stays for the retry form in the sheet). */
.security-danger .security-danger-reason { padding:12px 0 14px; border-radius:0; background:transparent; border-top:1px solid var(--v5-border); }
/* The M button's 44px hit area adds 2px above and below its 40px surface, so 14px here leaves the card's 16px inset. */
.security-danger-actions { display:flex; justify-content:flex-end; padding-bottom:14px; }
.security-sheet-form { display:flex; flex-direction:column; gap:var(--v5-space-3); }
.security-sheet-form input { box-sizing:border-box; min-width:0; }
/* In-sheet text buttons (restart, retry) sit on the fields' left line; their 44px hit area stays (03 §3.1). */
.security-sheet-form > .security-sheet-text-action { align-self:flex-start; margin-left:-8px; }
/* Field name above its input: 4px apart, field-name role in ink-3 (01 §1.1.1, §1.3; 03 §3.3). */
.security-field { display:flex; flex-direction:column; gap:4px; min-width:0; }
.security-2fa-resend { display:flex; justify-content:flex-end; }
.security-field__label { min-width:0; color:var(--v5-ink-3); font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
/* Sheet body copy uses the short-body role (10 §10.1: 弹层正文). */
.security-sheet-note { font:var(--ui-type-body-weight) var(--ui-type-body)/var(--ui-type-body-lh) var(--font-v5); color:var(--v5-ink-2); }
/* A failed policy read that blocks sending: reason under the send button in 辅助色, retry as a text button on the right (03 §3.1, §3.5.2). */
.security-policy-blocked { display:flex; align-items:center; gap:12px; margin-top:-4px; }
.security-deletion-blocked { margin:0 0 8px; }
.security-policy-blocked__copy { flex:1; min-width:0; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color:var(--v5-ink-3); overflow-wrap:break-word; }
.security-reason-field { display:flex; flex-direction:column; gap:6px; min-width:0; }
.security-reason-head { display:flex; align-items:baseline; justify-content:space-between; gap:12px; min-width:0; }
.security-reason-label { min-width:0; font:var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color:var(--v5-ink-3); }
.security-reason-count { flex:none; font:var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-jet-mono); color:var(--v5-ink-3); }
.security-reason-count--over { color:var(--v5-danger); }
.security-reason-input { display:block; box-sizing:border-box; width:100%; height:88px; padding:10px 12px; border-radius:8px; background:var(--v5-surface-2); font-family:var(--font-v5); font-size:var(--ui-type-input); line-height:20px; color:var(--v5-ink); overflow-wrap:break-word; }
.security-reason-input[aria-invalid="true"] { box-shadow:inset 0 0 0 1px var(--v5-danger); }
.security-reason-input:focus-within { outline:2px solid var(--v5-brand); outline-offset:2px; }
.security-reason-ph { color:var(--v5-ink-4); }
/* uni's textarea placeholder breaks anywhere; keep whole words (decision 8). */
.security-reason-input :deep(.uni-textarea-placeholder) { word-break:normal; overflow-wrap:break-word; }
/* 联系客服 opens the next layer: the shared text link with › (03 §3.1), as on orders and order detail; its 44px hit area sits where the old 44px row was. */
.security-debt-support { display:flex; width:max-content; margin:21px auto 13px; }
</style>

<style scoped>
.security-providers :deep(.third-party-auth) { margin-top:19px; }
.security-providers :deep(.auth-provider-grid) { gap:var(--v5-space-2); }
.security-providers :deep(.auth-provider__label) { font-size:var(--ui-type-list-title); line-height:var(--ui-type-list-title-lh); color:var(--v5-ink); }
.security-providers :deep(.auth-provider--linked .auth-provider__status) { color:var(--v5-success-ink); line-height:16px; }
</style>


<style scoped>
.security-credentials > view:nth-child(2) { margin-inline:calc(-1 * var(--v5-space-4)); padding-inline:var(--v5-space-4)!important; }
</style>

<style scoped>
.security-half-sheet :deep(.nx-sheet) { min-height:50vh; }
.security-half-sheet :deep(.nx-sheet__body) { flex:1; }
.security-half-sheet :deep(.nx-sheet__footer) > .nx-button { width:100%; }
</style>
