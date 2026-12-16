<!--
  WalletAddressRebind — 提现地址管理。
  每网络一个当前地址,用户直填自管:
  · 未设置 → 添加流:地址输入 → 短信 OTP → 服务端落库 → 24h 安全冻结。
  · 已设置 → 展示当前地址(掩码中段 + 来源标记 + 生效时间)+ 冻结横幅(hh:mm:ss 真倒计时)
    + 频控绝对时刻 + 历史地址展开区;更换流 = 拦截判定(在途单 > 频控,store 单一判据)→
    表单 → OTP → 二次确认(明示旧址停用 + 24h 冻结 + 频控)→ 原子替换 → 成功态。
  状态 server-canonical:判定与事务在 payout-address store(PROD 由服务端 payout-addresses 接口族替换,TBD)。
  壳与 wallet 子页同款:<AppChassis active="me"> + <SubPageHeader>。
-->
<template>
  <AppChassis active="me">
    <view style="color: var(--v5-ink)">
      <SubPageHeader :back="withdrawReturnUrl" :title="t.addrRebind.title" :subtitle="t.addrRebind.subtitle" />

      <!-- ── 网络:上下排列的单选行(选中 = 品牌描边 + 实心点),与充值页同语汇 ── -->
      <view v-if="!(step === 'unknown' && readFailureShown)" class="mx-4 rb-nets-wrap">
        <text class="rb-k">{{ t.addrRebind.networkLabel }}</text>
        <!-- While a save is pending the network cannot change (03 §3.5 单选行, 整组暂时不能改选): every row at 50%, the reason
             in one line under the group title, the original network kept. -->
        <text v-if="networkLocked" id="rebind-network-lock" class="rb-nets-lock">{{ copy.networkLocked }}</text>
        <view class="rb-nets" :class="{ 'rb-nets--locked': networkLocked }" role="radiogroup" :aria-label="t.addrRebind.networkLabel" :aria-describedby="networkLocked ? 'rebind-network-lock' : undefined">
          <view
            v-for="nw in NETWORKS"
            :key="nw.id"
            :class="['nx-rebind-network-radio', `nx-rebind-net-${nw.label.toLowerCase()}`, 'rb-net', { 'rb-net--on': selectedNetwork === nw.id }]"
            role="radio" :tabindex="networkTabStop === nw.id ? 0 : -1"
            :aria-checked="selectedNetwork === nw.id"
            :aria-disabled="!selectableNetworks.includes(nw)"
            @click="switchNetwork(nw.id)"
            @keydown.enter.prevent="switchNetwork(nw.id)" @keydown.space.prevent="switchNetwork(nw.id)" @keydown.left.prevent="moveNetwork(-1)" @keydown.right.prevent="moveNetwork(1)" @keydown.up.prevent="moveNetwork(-1)" @keydown.down.prevent="moveNetwork(1)"
          >
            <view class="rb-net__nm"><text class="rb-net__name">{{ nw.label }}</text></view>
            <view class="rb-net__ck" aria-hidden="true" />
          </view>
          <!-- First read (03 §3.4 初始加载, §3.5 单选行 读取中): still rows of the same size until the network policy lands. -->
          <template v-if="!NETWORKS.length && networkPolicyStatus !== 'ready'">
            <view v-for="n in 2" :key="n" class="rb-net rb-net--skel" aria-hidden="true"><view class="rb-net__nm"><view class="rb-skel-bar rb-skel-bar--net" /></view><view class="rb-net__ck" /></view>
          </template>
        </view>
      </view>

      <!-- Nothing to show yet (03 §3.4, §3.5.2): a failed read is the page's one centred result and its one 重新加载, while
           auto-recovery keeps reading; a running read is a still placeholder where the address card lands, its loading line
           kept for screen readers. A refused save stays readable under either. -->
      <view v-if="step === 'unknown'" class="mx-4 nx-rebind-read-status" role="status" aria-live="polite" :aria-busy="remoteRefreshPending">
        <text v-if="networkPolicyStatus === 'ready' && usdtWithdrawalClosed(networkPolicy)" class="block" :style="stateBodyStyle" style="padding-top: 16px">{{ t.wallet.withdrawalChannelsClosed }}</text>
        <EmptyState v-else-if="readFailureShown" kind="recoverable-error" page :title="payout.remoteReadDenied ? t.rewards.readDenied : cooldownRefused ? t.addrRebind.cooldownActive : t.pageLoad.unknown" :cta-label="t.ui.reload" :cta-busy="remoteRefreshPending" @cta="retryRemoteSnapshot" />
        <text v-else-if="cooldownRefused" class="block" :style="stateBodyStyle" style="padding-top: 16px">{{ t.addrRebind.cooldownActive }}</text>
        <view v-else class="rb-skel">
          <text class="nx-sr-only">{{ copy.addressLoading }}</text>
          <view class="rb-skel-bar rb-skel-bar--label" aria-hidden="true" />
          <view class="rb-current" aria-hidden="true"><view class="rb-skel-bar rb-skel-bar--addr" /><view class="rb-skel-bar rb-skel-bar--meta" /></view>
        </view>
        <text v-if="otpError && !cooldownRefused" class="block nx-rebind-refusal" :style="errorTextStyle">{{ otpError }}</text>
      </view>
      <!-- ── 成功态 ── -->
      <view v-else-if="step === 'success'" class="mx-4 nx-step-in" :data-effective-at="currentEffectiveAt" :data-address-effective="addressEffective">
        <view class="flex flex-col items-center" style="padding: 32px 0 0">
          <view class="grid place-items-center" :style="successIconBoxStyle">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--v5-success)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.801 10A10 10 0 1 1 17 3.335" /><path d="m9 11 3 3L22 4" /></svg>
          </view>
          <view><text class="block text-center nx-rebind-success-title" tabindex="-1" :style="stateTitleStyle">{{ successTitleText }}</text></view>
          <view v-if="successBodyText"><text class="block text-center" :style="stateBodyStyle">{{ successBodyText }}</text></view>
          <view style="margin-top: 14px" class="w-full">
            <view class="flex items-center justify-between" :style="successRowStyle">
              <text :style="successRowLabelStyle">{{ t.addrRebind.successNewAddr }}</text>
              <text class="font-mono tabular-nums" :style="successRowValStyle">{{ current?.address ? maskAddressMid(current.address) : '—' }}</text>
            </view>
          </view>
        </view>
        <view class="rb-bar-space" />
      </view>

      <!-- ── OTP 确认(添加/更换共用;走既有发码冷却 / 次数上限 / 失效重取)── -->
      <view v-else-if="step === 'otp'" class="mx-4 nx-step-in">
        <view style="margin-top: 18px"><text class="block" :style="stateTitleStyle">{{ t.addrRebind.otpTitle }}</text></view>
        <view><text class="block" style="margin-top: 6px; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3)">{{ otpBodyText }}</text></view>
        <input
          class="nx-rebind-otp-input mt-3 w-full font-mono-tabular"
          :style="addressInputStyle"
          type="text"
          inputmode="numeric"
          maxlength="6"
          :value="otpCode"
          :disabled="!!pendingAddressSave"
          :placeholder="t.addrRebind.otpPlaceholder"
          :aria-label="t.addrRebind.otpPlaceholder"
          @input="onOtpInput"
        />
        <view v-if="otpFeedback"><text class="block" :style="errorTextStyle">{{ otpFeedback }}</text></view>
        <!-- A save whose result is not known (03 §3.5.2 提交结果未知): a neutral line while it is checked, then 未确认 with the
             retry as the bottom bar's main action. Never worded as a failure; nothing is resent on its own. -->
        <view role="status" aria-live="polite">
          <view v-if="saveOutcomeText" class="rb-save-status" :class="{ 'rb-save-status--unconfirmed': saveUnconfirmed }">
            <svg v-if="saveUnconfirmed" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
            <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
            <text>{{ saveOutcomeText }}</text>
          </view>
        </view>
        <view class="flex items-center" style="margin-top: 10px; gap: 12px">
          <view class="inline-flex items-center" :class="{ 'active:opacity-70': !resendBlocked }" style="min-height: 44px" role="button" tabindex="0" :aria-disabled="resendBlocked ? 'true' : 'false'" @click="resendCode">
            <view class="nx-rebind-resend-label" :class="{ 'nx-rebind-resend-label--off': resendBlocked }">
              <view v-if="resendLeft > 0" class="flex items-center">
                <text class="rb-resend__part">{{ resendLabelParts[0] }}</text>
                <text class="nx-rebind-resend-seconds" :style="{ width: `${resendDigits}ch` }">{{ resendLeft }}</text>
                <text class="rb-resend__part">{{ resendLabelParts[1] }}</text>
              </view>
              <text v-else>{{ t.addrRebind.otpResendCta }}</text>
            </view>
          </view>
        </view>
        <view class="rb-bar-space" />
      </view>

      <!-- ── 表单(添加 / 更换共用:标题说明 + 地址井(可粘贴)+ 安全提示;主操作在底部栏)── -->
      <view v-else-if="step === 'form'" class="mx-4 rb-form">
        <text class="rb-title" tabindex="-1">{{ mode === 'add' ? t.addrRebind.emptyGuideTitle : t.addrRebind.newAddressLabel }}</text>
        <text v-if="mode === 'add'" class="rb-desc">{{ t.addrRebind.emptyGuideBody }}</text>
        <view class="rb-field">
          <input
            class="nx-rebind-address-input rb-field__input"
            type="text"
            :value="newAddress"
            :placeholder="addressPlaceholder"
            :aria-label="t.addrRebind.newAddressLabel"
            aria-required="true"
            :aria-invalid="addrError ? 'true' : 'false'"
            :aria-describedby="addrError ? 'rebind-address-error' : undefined"
            @input="onAddressInput"
          />
          <view class="rb-paste nx-frosted-button" role="button" tabindex="0" :aria-label="t.addrRebind.pasteCta" @click="pasteAddress" @keydown.enter.prevent="pasteAddress" @keydown.space.prevent="pasteAddress"><text>{{ t.addrRebind.pasteCta }}</text></view>
        </view>
        <view v-if="addrError"><text id="rebind-address-error" class="block" :style="errorTextStyle">{{ addrError }}</text></view>

        <!-- 安全提示:添加/更换均冻结 24h;每 7 天最多设置一次(纯文字,不加底色)。 -->
        <view class="rb-lock">
          <svg v-if="mode === 'change'" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
          <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
          <text>{{ mode === 'change' ? safetyNoteText : holdNoteText }}</text>
        </view>
        <view class="rb-bar-space" />
      </view>

      <!-- ── 默认态:当前地址 + 更换入口 + 历史(规格 ⑤)── -->
      <view v-else class="mx-4">
        <!-- 冻结横幅(hh:mm:ss 真倒计时) -->
        <view v-if="frozenNow" class="nx-rebind-freeze-banner mt-3 flex items-start" :style="freezeBannerStyle">
          <view class="grid place-items-center shrink-0" :style="freezeIconStyle">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-danger)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
          </view>
          <view class="flex-1 min-w-0" style="margin-left: 10px">
            <text class="block" style="font-size: 12px; color: var(--v5-danger); font-weight: 500; line-height: 1.4">{{ freezeBannerText }}</text>
          </view>
        </view>

        <text class="rb-k" style="margin-top: 16px">{{ t.addrRebind.currentLabel }}</text>
        <view class="rb-current">
          <view class="flex items-center" style="gap: 8px">
            <text class="font-mono flex-1 min-w-0" style="font-size: 13px; color: var(--v5-ink); white-space: nowrap">{{ maskAddressMid(current?.address ?? '') }}</text>
            <view v-if="current?.source === 'migrated'" class="shrink-0 grid place-items-center" :style="migratedBadgeStyle">
              <text style="font-size: 12px; font-weight: 500; color: var(--v5-ink-3)">{{ t.addrRebind.sourceMigrated }}</text>
            </view>
          </view>
          <text class="block" style="margin-top: 6px; font-size: 12px; color: var(--v5-ink-3)">{{ effectiveLabel }} · {{ fmtStamp(currentEffectiveAt ?? 0) }}</text>
          <!-- 新地址保护期标记(user 来源且未满 hold 时长;migrated 不产生保护期)。
               冻结期不叠挂:冻结横幅说「禁提」时再说「可能需复核」= 同屏两种结论
               (审计 P1;与 wallet-withdraw 的 !frozenNow 反冗余门同型)。 -->
          <text v-if="holdActive && !frozenNow" class="block" style="margin-top: 4px; font-size: 12px; color: var(--v5-warning); line-height: 1.4">{{ holdNoteText }}</text>
        </view>

        <!-- 更换入口 / 拦截态(在途单 > 频控,原因 + 下一步;规格 ② 异常2/3) -->
        <view v-if="changeBlock === 'withdrawal-in-flight'" class="mt-3 flex" :style="blockBoxStyle">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0" style="margin-top: 3px"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          <view class="flex-1 min-w-0">
            <text class="block" :style="warnTextStyle">{{ t.addrRebind.inFlightBlocked }}</text>
            <view class="nx-rebind-goto-tracking inline-flex items-center active:opacity-70" style="min-height: 44px" role="button" tabindex="0" @click="goTracking">
              <text class="nx-after-arrow" style="font-size: 12px; font-weight: 500; color: var(--v5-brand)">{{ t.addrRebind.inFlightGoCta }}</text>
            </view>
          </view>
        </view>
        <view v-else-if="changeBlock === 'cooldown'" class="mt-3 flex" :style="blockBoxStyle">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0" style="margin-top: 3px"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>
          <view class="flex-1 min-w-0"><text :style="warnTextStyle">{{ cooldownUntilText }}</text></view>
        </view>
        <view v-else-if="changeBlock === 'time-unknown'" class="mt-3 flex" :style="blockBoxStyle">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="shrink-0" style="margin-top: 3px"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          <view class="flex-1 min-w-0">
            <text class="block" :style="warnTextStyle">{{ t.addrRebind.timeStatusUnavailable }}</text>
            <!-- The read blocks the change, so its in-place entry stays (03 §3.5.2): the shared recovery text button, 13/18 (10.2).
                 While its read runs (03 §3.1 处理中) the label keeps its place, transparent, so the width holds, with a ring in
                 the button ink on it. -->
            <view
              class="nx-rebind-refresh-time nx-card-recovery-action nx-card-recovery-action--inline"
              role="button" :tabindex="remoteRefreshPending ? -1 : 0"
              :aria-disabled="remoteRefreshPending ? 'true' : 'false'"
              :aria-busy="remoteRefreshPending ? 'true' : 'false'"
              @click="retryRemoteSnapshot"
              @keydown.enter.prevent="retryRemoteSnapshot" @keydown.space.prevent="retryRemoteSnapshot"
            ><text class="rb-refresh__label">{{ t.addrRebind.refreshTimeStatusCta }}</text><view v-if="remoteRefreshPending" class="rb-refresh__spinner" aria-hidden="true" /></view>
          </view>
        </view>

        <!-- 历史地址(只读,含来源与停用时间;规格 ⑥「查看历史地址」展开区) -->
        <view v-if="history.length > 0" style="margin-top: 20px">
          <view class="nx-rebind-history-toggle inline-flex items-center active:opacity-70" style="min-height: 44px" role="button" tabindex="0" :aria-expanded="historyOpen ? 'true' : 'false'" @click="historyOpen = !historyOpen">
            <text style="font-size: 12px; font-weight: 500; color: var(--v5-ink-3)">{{ historyOpen ? t.addrRebind.historyTitle : t.addrRebind.historyToggle }}</text>
            <view :style="{ display: 'grid', marginLeft: '4px', transform: historyOpen ? 'rotate(180deg)' : 'none', transition: 'transform 160ms ease' }"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6" /></svg></view>
          </view>
          <view v-if="historyOpen" class="space-y-2" style="margin-top: 4px">
            <view v-for="(h, i) in historyDesc" :key="i" :style="historyRowStyle">
              <view class="flex items-center" style="gap: 8px">
                <text class="font-mono flex-1 min-w-0" style="font-size: 12px; color: var(--v5-ink-2); white-space: nowrap">{{ maskAddressMid(h.address) }}</text>
                <text v-if="h.source === 'migrated'" class="shrink-0" style="font-size: 12px; color: var(--v5-ink-4)">{{ t.addrRebind.sourceMigrated }}</text>
              </view>
              <text class="block" style="margin-top: 4px; font-size: 12px; color: var(--v5-ink-4)">{{ fmt(t.addrRebind.historyReplacedAt, { time: fmtStamp(h.replacedAt) }) }}</text>
            </view>
          </view>
        </view>
        <view v-if="changeAvailable || changeReadBlocked" class="rb-bar-space" :style="changeReadBlocked && noteTrayHeight ? { height: noteTrayHeight + 38 + 'px' } : undefined" />
      </view>
    </view>
    <CaptchaSlider v-if="showCaptcha" :phone="otpPhone" @success="onCaptchaOk" @close="showCaptcha = false" />
    <template #pageFixed>
      <!-- 页面主操作在底部操作栏(04 DS-30):能更换时一个主要按钮 -->
      <view v-if="changeAvailable" class="rb-bar nx-glass-bar"><NxButton class="rb-bar__single nx-rebind-change-cta" variant="primary" :label="t.addrRebind.changeCta" @click="startChange" /></view>
      <!-- A change cannot start while the address on screen is a snapshot whose re-read has not landed (03 §3.1 bottom bar,
           §3.4 禁用态与原因一致): the shared grey primary, its reason one line above it in the tray, no other button. -->
      <view v-else-if="changeReadBlocked" ref="noteTray" class="rb-bar rb-bar--note nx-glass-bar">
        <text class="nx-tray-note" role="status">{{ changeReadBlockedText }}</text>
        <NxButton class="rb-bar__single nx-rebind-change-cta" variant="primary" :label="t.addrRebind.changeCta" disabled />
      </view>
      <!-- 表单、验证码、成功页的主操作也在底部操作栏,用共享按钮(03 §3.1):次要为托盘里的文字按钮 -->
      <view v-if="step === 'form'" class="rb-bar nx-glass-bar">
        <NxButton class="nx-rebind-cancel-link" variant="secondary" :label="t.addrRebind.cancelCta" @click="cancelForm" />
        <NxButton class="rb-bar__main nx-rebind-start-cta" variant="primary" :label="t.addrRebind.otpSendCta" :disabled="!canProceed" :busy="otpSending" @click="proceedToOtp" />
      </view>
      <!-- Result unknown: the way out reads 返回 (nothing is cancelled), and once 未确认 the main action is the explicit retry of
           the original request (03 §3.1 提交动作重试: the page's own main action, already in the bottom bar). -->
      <view v-else-if="step === 'otp'" class="rb-bar nx-glass-bar">
        <NxButton class="nx-rebind-otp-cancel" variant="secondary" :label="pendingAddressSave ? t.profile.back : t.addrRebind.cancelCta" @click="returnToView" />
        <NxButton class="rb-bar__main nx-rebind-otp-confirm" variant="primary" :label="saveUnconfirmed ? copy.addressRetryOriginal : t.addrRebind.otpConfirmCta" :disabled="!saveUnconfirmed && !otpReady" :busy="otpVerifying" @click="saveUnconfirmed ? confirmOtp(true) : confirmOtp()" />
      </view>
      <view v-else-if="step === 'success'" class="rb-bar nx-glass-bar"><NxButton class="rb-bar__single nx-rebind-done-cta" variant="primary" :label="successCtaLabel" @click="finish" /></view>
    </template>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { useBoundAccountRead } from "@/composables/use-bound-account-read";
import { useTrayHeight } from "@/composables/use-tray-height";
import { formatDisplayDateTime } from "@/lib/display-date";
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, shallowRef, watch, type CSSProperties } from "vue";
import { onHide, onLoad, onShow } from "@dcloudio/uni-app";
import { subscribeRuntimeRevision } from "@/api/order-api";
import { ApiError, asApiError, isApiRefusal } from "@/api/errors";
import { apiRuntimeConfig, payoutAddressServerEnabled, withdrawalApi } from "@/api/runtime";
import { canStartUsdtWithdrawal, usdtWithdrawalClosed, usdtWithdrawalReadIncomplete, withdrawalNetworkState, type WithdrawalPolicy } from "@/api/withdrawal-api";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import CaptchaSlider from "@/components/captcha-slider.vue";
import NxButton from "@/components/ui/nx-button.vue";
import EmptyState from "@/components/empty-state.vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { navBack, navTo, takeNavigationQuery } from "@/lib/route";
import { requireAccountPhone } from "@/lib/require-account-phone";
import { confirm as uiConfirm, toast, useUI } from "@/store/ui";
import { useApp } from "@/store/app";
import { useConfig } from "@/store/config";
import { usePayoutAddress } from "@/store/payout-address";
import { productCatalogState } from "@/store/product-catalog";
import { mockServerNow } from "@/store/server-time";
import { otpSend, otpVerify } from "@/store/auth-otp";
import { CHAIN_TO_WITHDRAW_NETWORK, formatClock, isChainAddressValid, maskAddressMid } from "@/store/payout-address-core";
import { advanceMonotonicHighWater, deadlineRemainingMs, projectServerNow, readTrustedMonotonicNowMs } from "@/lib/server-deadline-clock";
import type { ChainDepositChannel } from "@/store/types";
import { canSelectNewUsdtNetwork } from "@/lib/usdt-network-options";
import { useFinanceReviewCopy } from "@/lib/finance-review-copy";

const t = useT();
const copy = useFinanceReviewCopy();
const app = useApp();
const payout = usePayoutAddress();
const cfg = useConfig();
const ui = useUI();
const confirmationOwner = `payout-address-${getCurrentInstance()?.uid}`;

// ── 网络选择(标签为链名专有名词,非文案)──
const ALL_NETWORKS: { id: ChainDepositChannel; label: string }[] = [
  { id: "usdt-trc20", label: "TRC20" },
  { id: "usdt-bep20", label: "BEP20" },
  { id: "usdt-erc20", label: "ERC20" },
];
const networkPolicy = ref<WithdrawalPolicy | null>(null);
const networkPolicyRetryNotBefore = () => withdrawalApi.policyRetryNotBefore?.() ?? 0;
const networkPolicyStatus = ref<"idle" | "loading" | "ready" | "error">("idle");
const NETWORKS = computed(() => ALL_NETWORKS.filter((nw) => {
  const chain = CHAIN_TO_WITHDRAW_NETWORK[nw.id];
  return canSelectNewUsdtNetwork(nw.id)
    && (!payoutAddressServerEnabled || chain !== "BANK-VND" && canStartUsdtWithdrawal(networkPolicy.value, chain));
}));
const network = ref<ChainDepositChannel>("usdt-bep20");
const selectedNetworkClosed = computed(() => {
  const chain = CHAIN_TO_WITHDRAW_NETWORK[network.value];
  return chain !== "BANK-VND" && withdrawalNetworkState(networkPolicy.value, chain) === "UNAVAILABLE";
});
const withdrawReturnUrl = computed(() => `/pages/me/wallet-withdraw?network=${CHAIN_TO_WITHDRAW_NETWORK[network.value]}`);
const networkDisplayable = computed(() => NETWORKS.value.some((nw) => nw.id === network.value));
const networkAvailable = computed(() => (!payoutAddressServerEnabled || networkPolicyStatus.value === "ready")
  && networkDisplayable.value);

// The success action names where finish()'s navBack lands: the page this one was opened from, else the withdraw page.
const backTarget = ref<string | null>(null);
onLoad(() => {
  const pages = typeof getCurrentPages === "function" ? getCurrentPages() : [];
  backTarget.value = pages.length > 1 ? pages[pages.length - 2]?.route ?? null : null;
});
const successCtaLabel = computed(() => backTarget.value === "pages/me/profile" ? t.value.addrRebind.backToProfileCta
  : backTarget.value === null || backTarget.value === "pages/me/wallet-withdraw" ? t.value.addrRebind.backToWithdrawCta : t.value.profile.back);
onLoad((options) => {
  const q = options?.network ?? new URLSearchParams(takeNavigationQuery("/pages/me/wallet-address-rebind")).get("network");
  if (q === "usdt-erc20" || q === "usdt-bep20") network.value = q;
});

// ── 视图状态机 ──
// base(无 current → form/add;有 current → view)+ 显式步骤(form/otp/success)。
type Step = "base" | "form" | "otp" | "success";
const explicitStep = ref<Step>("base");
const mode = ref<"add" | "change">("add");
const successIsChange = ref(false);
type AddressSave = { input: Parameters<typeof payout.saveRemoteAddress>[0]; isChange: boolean };
const pendingAddressSave = shallowRef<(AddressSave & { phase: "saving" | "checking" | "unconfirmed" }) | null>(null);
const cooldownRefused = ref(false);
const networkLocked = computed(() => !!pendingAddressSave.value);
const selectedNetwork = computed(() => !networkLocked.value && networkAvailable.value ? network.value : null);
const selectableNetworks = computed(() => networkLocked.value || payoutAddressServerEnabled && networkPolicyStatus.value !== "ready" ? [] : NETWORKS.value);
const networkTabStop = computed(() => selectedNetwork.value ?? selectableNetworks.value[0]?.id ?? null);
watch(networkTabStop, () => {
  if (typeof document === "undefined") return;
  const held = document.activeElement?.closest(".nx-rebind-network-radio");
  if (!held) return;
  void nextTick(() => {
    if ((document.activeElement === held || document.activeElement === document.body)
        && (!held.isConnected || held.getAttribute("aria-disabled") === "true")) {
      document.querySelector<HTMLElement>('.nx-rebind-network-radio[tabindex="0"]')?.focus();
    }
  });
});
const saveUnconfirmed = computed(() => pendingAddressSave.value?.phase === "unconfirmed");
const saveOutcomeText = computed(() => pendingAddressSave.value?.phase === "checking" ? copy.value.addressSaveChecking
  : saveUnconfirmed.value ? copy.value.addressSaveUnconfirmed : "");
const current = computed(() => payout.currentFor(network.value));
const hasDisplayableAddress = computed(() => !!payout.displayCurrentFor(app.accountKey, network.value));
const remoteReadStatus = computed(() => payout.readStatusFor(app.accountKey));
const addressReadReady = computed(() => !payoutAddressServerEnabled
  || (remoteReadStatus.value === "ready" && !!payout.provenance));
const history = computed(() => payout.stateFor(network.value).history);
const historyDesc = computed(() => [...history.value].reverse());
const historyOpen = ref(false);
const step = computed<"unknown" | "view" | "form" | "otp" | "success">(() => {
  if (explicitStep.value === "success") return "success";
  if (pendingAddressSave.value) return "otp";
  if (!addressReadReady.value || !networkAvailable.value) {
    return hasDisplayableAddress.value ? "view" : "unknown";
  }
  if (explicitStep.value === "otp") return "otp";
  if (explicitStep.value === "form") return "form";
  return current.value ? "view" : "form"; // base:空槽直接落添加表单(内联引导语)
});
// base 态推导 mode:空槽 = add;显式进入更换 = change。
function switchNetwork(id: ChainDepositChannel) {
  if (pendingAddressSave.value || network.value === id || !selectableNetworks.value.some((nw) => nw.id === id)) return;
  invalidatePageCommand();
  network.value = id;
  explicitStep.value = "base";
  mode.value = "add";
  resetOtp();
  newAddress.value = "";
  addrError.value = "";
  historyOpen.value = false;
}
function moveNetwork(delta: number) {
  const options = selectableNetworks.value;
  const focused = typeof document === "undefined" ? null : document.activeElement;
  const index = options.findIndex((item) => focused?.classList.contains(`nx-rebind-net-${item.label.toLowerCase()}`));
  const next = index < 0 ? options[0] : options[(index + delta + options.length) % options.length];
  if (!next) return;
  switchNetwork(next.id);
  void nextTick(() => {
    if (typeof document !== "undefined") document.querySelector<HTMLElement>(".nx-rebind-network-radio[tabindex=\"0\"]")?.focus();
  });
}

// ── 表单 ──
const newAddress = ref("");
const addrError = ref("");
const addressPlaceholder = "0x...";
const canProceed = computed(() => networkAvailable.value && newAddress.value.trim().length > 0);
function detailVal(e: Event): string {
  return (e as unknown as { detail: { value: string } }).detail.value;
}
// Paste from the clipboard into the address well; validation runs on proceed exactly as for typed input.
function pasteAddress() {
  uni.getClipboardData({ success: (result) => { newAddress.value = String(result.data ?? "").trim(); addrError.value = ""; clearOtpError(); }, fail: () => {} });
}
// Cancel in the fixed bar: back to the current address when changing, otherwise leave the page.
function cancelForm() { if (mode.value === "change") returnToView(); else leave(); }
function onAddressInput(e: Event) {
  newAddress.value = detailVal(e);
  addrError.value = "";
  clearOtpError();
}
const effectiveMode = computed<"add" | "change">(() => (current.value ? mode.value : "add"));

// ── 拦截判定(store 单一判据:在途单 > 频控;页面不自算)──
const changeBlock = computed(() => {
  const reason = payout.changeBlockReason(network.value, projectedServerNow.value);
  return cooldownRefused.value && reason !== "withdrawal-in-flight" ? null : reason;
});
// A change starts from current reads only: the address and, with the server, the network policy (03 §3.4).
const changeBlockedByRead = computed(() => cooldownRefused.value || hasDisplayableAddress.value && (remoteReadStatus.value !== "ready"
  || (payoutAddressServerEnabled && !networkAvailable.value)));
const changeAvailable = computed(() => step.value === "view" && !changeBlock.value && networkAvailable.value && !changeBlockedByRead.value);
const changeReadBlocked = computed(() => step.value === "view" && !changeBlock.value && changeBlockedByRead.value);
// The note tray's height follows its wrap (04 §4.0: content clears the tray's height + 38).
const noteTray = ref<unknown>(null);
// The reason names the read that is not current: the address first, then the withdrawal rules.
const changeReadBlockedText = computed(() => cooldownRefused.value ? t.value.addrRebind.cooldownActive
  : remoteReadStatus.value === "loading" ? copy.value.addressLoading
  : remoteReadStatus.value !== "ready" ? copy.value.addressUnavailable
  : networkPolicyStatus.value === "loading" ? t.value.addrRebind.refreshingStatus
  : selectedNetworkClosed.value ? t.value.wallet.withdrawalChannelsClosed : t.value.walletV3.withdrawReadRetrying);
const noteTrayHeight = useTrayHeight(noteTray, ".rb-bar--note", () => [changeReadBlocked.value, changeReadBlockedText.value, t.value.addrRebind.changeCta]);
function startChange() {
  // 双门:入口判一次,store.changeAddress 落库前再判一次(与提交同款纪律)。
  if (!changeAvailable.value) return;
  mode.value = "change";
  explicitStep.value = "form";
  focusSoon([".rb-form .rb-title"]);
}
function goTracking() {
  navTo("/pages/me/wallet-withdraw-tracking");
}

// ── OTP(走既有生命周期:冷却 / 24h 限频滑块 / TTL / 次数上限)──
const otpPhone = computed(() => app.accountKey);
// 🔴 只有账号键长得像手机号才显示掩码;种子/邮箱形态一律用通用句 ——
// 否则内部账号键(如 "default")会被当成手机号直接亮给用户(实景走查抓到)。
const otpPhoneMasked = computed(() => {
  const p = otpPhone.value;
  const digits = p.replace(/[^0-9]/g, "");
  if (digits.length < 7 || /[@a-zA-Z]/.test(p)) return "";
  return `${p.slice(0, 3)}****${p.slice(-2)}`;
});
const otpBodyText = computed(() =>
  otpPhoneMasked.value
    ? fmt(t.value.addrRebind.otpBody, { phone: otpPhoneMasked.value })
    : t.value.addrRebind.otpBodyGeneric,
);
const otpRequestId = ref<string | null>(null);
const otpCode = ref("");
const otpError = ref("");
const otpFeedback = computed(() => cooldownRefused.value ? t.value.addrRebind.cooldownActive : otpError.value);
const otpSending = ref(false);
const otpVerifying = ref(false);
// 码已核验但事务未落(用户取消了二次确认弹窗)→ 再次点确认不重复消费验证码。
const otpVerifiedOnce = ref(false);
const otpCommandKey = ref<string | null>(null);
const resendLeft = ref(0);
// Keep the translated prefix/suffix in place across digit boundaries.
const resendLabelParts = computed(() => t.value.addrRebind.otpResendIn.split("{s}"));
const resendDigits = ref(2);
const showCaptcha = ref(false);
let resendTimer: ReturnType<typeof setInterval> | undefined;
const otpReady = computed(() => networkAvailable.value && !pendingAddressSave.value && !cooldownRefused.value
  && (!payoutAddressServerEnabled || remoteReadStatus.value === "ready")
  && otpCode.value.trim().length === 6 && !!otpRequestId.value);
const resendBlocked = computed(() => resendLeft.value > 0 || otpSending.value || !!pendingAddressSave.value);
function clearOtpError() {
  otpError.value = "";
}
function onOtpInput(e: Event) {
  if (pendingAddressSave.value) return;
  otpCode.value = detailVal(e).replace(/[^0-9]/g, "").slice(0, 6);
  clearOtpError();
}
function startResendCountdown(sec: number) {
  resendDigits.value = Math.max(2, String(Math.ceil(sec)).length);
  resendLeft.value = sec;
  if (resendTimer) clearInterval(resendTimer);
  resendTimer = setInterval(() => {
    resendLeft.value -= 1;
    if (resendLeft.value <= 0 && resendTimer) clearInterval(resendTimer);
  }, 1000);
}
function resetOtp() {
  pendingAddressSave.value = null;
  otpRequestId.value = null;
  otpCode.value = "";
  clearOtpError();
  cooldownRefused.value = false;
  otpVerifiedOnce.value = false;
  otpCommandKey.value = null;
  resendLeft.value = 0;
  if (resendTimer) clearInterval(resendTimer);
}
async function sendCode(captchaTicket?: string) {
  if (otpSending.value || pendingAddressSave.value) return;
  if (changeBlock.value === "withdrawal-in-flight") {
    if (step.value === "otp") otpError.value = t.value.addrRebind.inFlightBlocked;
    else addrError.value = t.value.addrRebind.inFlightBlocked;
    return;
  }
  if (!requireAccountPhone()) return;
  const scope = captureCommandScope();
  if (!commandIsCurrent(scope)) return;
  otpSending.value = true;
  try {
    if (payoutAddressServerEnabled) {
      try {
        const challenge = await payout.sendRemoteOtp();
        if (!commandIsCurrent(scope)) return;
        otpRequestId.value = challenge.challengeNo;
        otpCommandKey.value = `payout-address:${globalThis.crypto?.randomUUID?.()
          ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
        startResendCountdown(60);
        explicitStep.value = "otp";
      } catch (cause) {
        if (!commandIsCurrent(scope)) return;
        const error = asApiError(cause);
        if (error.message === "PAYOUT_ADDRESS_OTP_COOLDOWN" || error.message === "PAYOUT_ADDRESS_OTP_DAILY_LIMIT") {
          addrError.value = fmt(t.value.addrRebind.otpRateLimited, { s: 60 });
        } else {
          toast.error(t.value.addrRebind.otpSendFailed);
        }
      }
      return;
    }
    const res = await otpSend(scope.accountKey, "payout-address", captchaTicket);
    if (!commandIsCurrent(scope)) return;
    if (res.ok) {
      otpRequestId.value = res.requestId;
      startResendCountdown(res.resendAfterSec);
      explicitStep.value = "otp";
      return;
    }
    if (res.error === "captcha_required") {
      showCaptcha.value = true;
      return;
    }
    if (res.error === "rate_limited") {
      // 冷却期不重发也不失效现有码:已有 requestId 时直接进码输入,倒计时接管
      if (otpRequestId.value) {
        startResendCountdown(res.retryAfterSec);
        explicitStep.value = "otp";
      } else {
        // 新页面实例撞上账号级发码冷却(如添加后立刻更换):toast 转瞬即逝,
        // 表单区再落一条常驻提示,按钮才不像失灵(审计 P2)。
        addrError.value = fmt(t.value.addrRebind.otpRateLimited, { s: res.retryAfterSec });
        toast.error(fmt(t.value.addrRebind.otpRateLimited, { s: res.retryAfterSec }));
      }
      return;
    }
    toast.error(t.value.addrRebind.otpSendFailed);
  } finally {
    otpSending.value = false;
  }
}
function onCaptchaOk(ticket: string) {
  showCaptcha.value = false;
  void sendCode(ticket);
}
function resendCode() {
  if (resendBlocked.value) return;
  void sendCode();
}
function payoutAddressesMatch(network: ChainDepositChannel, current: string | undefined, draft: string): boolean {
  if (!current) return false;
  return network === "usdt-trc20" ? current === draft.trim() : current.toLowerCase() === draft.trim().toLowerCase();
}
function proceedToOtp() {
  if (!canProceed.value || otpSending.value) return;
  const addr = newAddress.value;
  if (!isChainAddressValid(network.value, addr)) {
    addrError.value = t.value.addrRebind.invalidAddress; // 字段级红字,永不静默截断/自动纠正
    return;
  }
  if (effectiveMode.value === "change" && payoutAddressesMatch(network.value, current.value?.address, addr)) {
    addrError.value = t.value.addrRebind.sameAddress;
    return;
  }
  void sendCode();
}
async function confirmOtp(retryOriginal = false) {
  const pending = pendingAddressSave.value;
  if (otpVerifying.value || (retryOriginal ? pending?.phase !== "unconfirmed" : !otpReady.value)) return;
  const scope = captureCommandScope();
  if (!commandIsCurrent(scope)) return;
  otpVerifying.value = true;
  try {
    // Only an explicit retry action can replay the pending command.
    if (retryOriginal && pending) {
      await submitRemoteAddress(pending);
      return;
    }
    if (payoutAddressServerEnabled) {
      await applyAfterOtp(scope);
      return;
    }
    if (!otpVerifiedOnce.value) {
      const res = await otpVerify(otpPhone.value, "payout-address", otpRequestId.value!, otpCode.value.trim());
      if (!commandIsCurrent(scope)) return;
      if (!res.ok) {
        if (res.error === "otp_invalid") otpError.value = fmt(t.value.addrRebind.otpInvalid, { n: res.attemptsLeft });
        else if (res.error === "otp_expired") otpError.value = t.value.addrRebind.otpExpired;
        else if (res.error === "otp_attempts_exceeded") otpError.value = t.value.addrRebind.otpExhausted;
        else otpError.value = t.value.addrRebind.startFailed;
        return;
      }
      otpVerifiedOnce.value = true;
    }
    await applyAfterOtp(scope);
  } finally {
    otpVerifying.value = false;
  }
}
async function applyAfterOtp(scope = captureCommandScope()) {
  if (!commandIsCurrent(scope)) return;
  const isChange = effectiveMode.value === "change";
  const input = {
    network: network.value,
    address: newAddress.value,
    challengeNo: otpRequestId.value!,
    code: otpCode.value.trim(),
    idempotencyKey: otpCommandKey.value!,
  };
  const draftIsCurrent = () => commandIsCurrent(scope) && input.network === network.value
    && input.address === newAddress.value && input.challengeNo === otpRequestId.value
    && input.code === otpCode.value.trim() && input.idempotencyKey === otpCommandKey.value;
  if (isChange) {
    // 二次确认发生在远端 OTP 被消费之前;取消不会制造半完成事务。
    const ok = await uiConfirm({
      title: t.value.addrRebind.changeConfirmTitle,
      message: changeConfirmMessage.value,
      icon: "warn",
      confirmLabel: t.value.addrRebind.changeConfirmYes,
      owner: confirmationOwner,
    });
    if (!ok) return;
  }
  if (!draftIsCurrent()) return;
  // Reads that went stale while the confirmation was open send nothing; the page already shows its grey bar.
  if (!addressReadReady.value || !networkAvailable.value) return;

  if (payoutAddressServerEnabled) {
    await submitRemoteAddress({ input, isChange });
    return;
  }

  if (effectiveMode.value === "add") {
    const res = payout.addAddress(network.value, newAddress.value);
    if (!res.ok) {
      // already-set = 并发竞态(另一端刚添加),回落展示态;其余给通用失败(不静默)。
      if (res.reason === "invalid-address") addrError.value = t.value.addrRebind.invalidAddress;
      else toast.error(t.value.addrRebind.startFailed);
      explicitStep.value = "base";
      resetOtp();
      return;
    }
    successIsChange.value = false;
    explicitStep.value = "success";
    resetOtp();
    return;
  }
  // Mock-only 更换:本地 OTP 已消费;取消确认后可再次使用本次已验证状态。
  const res = payout.changeAddress(network.value, newAddress.value);
  if (!res.ok) {
    if (res.reason === "withdrawal-in-flight") toast.error(t.value.addrRebind.inFlightBlocked);
    else if (res.reason === "cooldown") toast.error(cooldownUntilText.value);
    else if (res.reason === "invalid-address") addrError.value = t.value.addrRebind.invalidAddress;
    else if (res.reason === "same-address") addrError.value = t.value.addrRebind.sameAddress;
    else toast.error(t.value.addrRebind.startFailed);
    explicitStep.value = res.reason === "invalid-address" || res.reason === "same-address" ? "form" : "base";
    resetOtp();
    return;
  }
  successIsChange.value = true;
  explicitStep.value = "success";
  resetOtp();
}

function finishRemoteAddressSave(save: AddressSave) {
  successIsChange.value = save.isChange;
  explicitStep.value = "success";
  resetOtp();
}

function finishAddressSaveFromRead(save: AddressSave): boolean {
  const { network: targetNetwork, address } = save.input;
  if (!pageVisible || !foregroundReadAllowed() || !addressReadReady.value || targetNetwork !== network.value
    || !payoutAddressesMatch(targetNetwork, payout.currentFor(targetNetwork)?.address, address)) return false;
  finishRemoteAddressSave(save);
  return true;
}

async function submitRemoteAddress(save: AddressSave) {
  const attempt = { ...save, phase: "saving" as const };
  pendingAddressSave.value = attempt;
  clearOtpError();
  try {
    await payout.saveRemoteAddress(attempt.input);
    if (pendingAddressSave.value === attempt) finishRemoteAddressSave(attempt);
  } catch (cause) {
    if (pendingAddressSave.value !== attempt) return;
    const error = asApiError(cause);
    const status = error.kind === "business" ? error.code : error.status;
    if (cause instanceof ApiError && (error.kind === "network" || status === 408 || (status ?? 0) >= 500)) {
      const checking = { ...save, phase: "checking" as const };
      pendingAddressSave.value = checking;
      const read = pageVisible && foregroundReadAllowed() && await payout.refreshRemoteAfterSave();
      if (pendingAddressSave.value !== checking) return;
      if (!read || !finishAddressSaveFromRead(checking)) {
        pendingAddressSave.value = { ...save, phase: "unconfirmed" };
      }
      return;
    }
    pendingAddressSave.value = null;
    if (isApiRefusal(cause, 409, "PAYOUT_ADDRESS_CHANGE_COOLDOWN")) {
      cooldownRefused.value = true;
      await payout.refreshRemoteAfterSave();
    } else if (error.message === "PAYOUT_ADDRESS_CHANGE_BLOCKED_BY_WITHDRAWAL") {
      otpError.value = t.value.addrRebind.inFlightBlocked;
    } else if (error.message === "PAYOUT_ADDRESS_FORMAT_INVALID") {
      otpError.value = t.value.addrRebind.invalidAddress;
    } else if (error.message === "PAYOUT_ADDRESS_NETWORK_INVALID" || error.message === "WITHDRAWAL_NETWORK_DISABLED") {
      otpError.value = t.value.bankWithdrawal.networkUnavailable;
    } else {
      otpError.value = t.value.addrRebind.startFailed;
    }
  }
}
// A step's own control unmounts when it is used: keep keyboard focus on the page (the new step's title or the way back in).
function focusSoon(selectors: string[]) {
  void nextTick(() => {
    if (typeof document === "undefined") return;
    for (const selector of selectors) {
      const target = document.querySelector<HTMLElement>(selector);
      if (target) { target.focus(); return; }
    }
  });
}
function returnToView() {
  backToBase();
  focusSoon([".nx-rebind-change-cta", ".rb-form .rb-title", '.nx-rebind-network-radio[tabindex="0"]']);
}function backToBase() {
  invalidatePageCommand();
  explicitStep.value = "base";
  mode.value = "add";
  resetOtp();
  addrError.value = "";
}

// ── 冻结 / 频控展示(server snapshot + monotonic elapsed)──
// Remote time never uses the device wall clock. A legacy response without its
// anchor leaves time gates closed and shows a retry state instead of a fake clock.
const mockNow = ref(mockServerNow());
const monotonicNow = ref<number | null>(readTrustedMonotonicNowMs());
const clockFault = ref(false);
const readApiOrigin = ref({ ...apiRuntimeConfig });
const remoteRefreshPending = computed(() => remoteReadStatus.value === "loading" || networkPolicyStatus.value === "loading");
const remoteReadFailed = computed(() => remoteReadStatus.value === "error" || networkPolicyStatus.value === "error");
watch(() => [networkPolicyStatus.value, remoteReadStatus.value] as const, ([policyStatus, addressStatus]) => {
  if (payoutAddressServerEnabled
    ? policyStatus !== "ready" || addressStatus !== "ready" || !selectedNetworkClosed.value
    : networkAvailable.value) return;
  const withAddress = NETWORKS.value.find((nw) => payout.currentFor(nw.id));
  const fallback = withAddress ?? NETWORKS.value[0];
  if (fallback) switchNetwork(fallback.id);
});
let tickTimer: ReturnType<typeof setInterval> | undefined;
let pageVisible = true;
const addressVisible = ref(true);
let commandGeneration = 0;
let policyGeneration = 0;

function captureCommandScope() {
  return { accountKey: app.accountKey, bindingEpoch: app.accountBindingEpoch,
    generation: commandGeneration, apiOrigin: { ...apiRuntimeConfig } };
}
function commandIsCurrent(scope: ReturnType<typeof captureCommandScope>) {
  return pageVisible && networkAvailable.value && scope.generation === commandGeneration
    && scope.accountKey === app.accountKey && scope.bindingEpoch === app.accountBindingEpoch
    && scope.apiOrigin.environment === apiRuntimeConfig.environment
    && scope.apiOrigin.baseUrl === apiRuntimeConfig.baseUrl;
}
function invalidatePageCommand() {
  commandGeneration += 1;
  ui.clearConfirmsBy(confirmationOwner);
}

// A fresh server anchor is the recovery boundary after losing the clock. Reset
// the high-water mark too: an old clock origin must not advance a new snapshot.
watch(() => payout.serverClock, (anchor) => {
  const now = readTrustedMonotonicNowMs();
  monotonicNow.value = now;
  clockFault.value = now === null || !anchor || now < anchor.receivedMonotonicAt;
}, { immediate: true, flush: "sync" });

// Provenance is published only when the store accepts a fresh authoritative list for its current scope.
watch(() => payout.provenance, () => {
  const pending = pendingAddressSave.value;
  if (pending?.phase === "unconfirmed") finishAddressSaveFromRead(pending);
});
useAutoRecovery({
  failed: () => payoutAddressServerEnabled && !payout.remoteReadDenied
    && (remoteReadStatus.value === "error" || pendingAddressSave.value?.phase === "unconfirmed"),
  retry: () => payout.refreshRemote(), retryNotBefore: payout.retryNotBefore, repeatMs: 30_000,
});
useAutoRecovery({
  failed: () => payoutAddressServerEnabled && (networkPolicyStatus.value === "error"
    || networkPolicyStatus.value === "ready" && usdtWithdrawalReadIncomplete(networkPolicy.value)),
  retry: refreshNetworkPolicy, retryNotBefore: networkPolicyRetryNotBefore, repeatMs: 30_000,
});
let withdrawalListEntryPending = true;
function refreshWithdrawalListOnEntry() {
  // Keep one read per entry after the existing cold-session catalogue read.
  if (!payoutAddressServerEnabled || !pageVisible || !withdrawalListEntryPending
    || productCatalogState.status === "loading") return;
  withdrawalListEntryPending = false;
  void app.refreshRemoteWithdrawalList(app.accountKey);
}
watch(() => productCatalogState.status, refreshWithdrawalListOnEntry, { flush: "post" });
async function retryRemoteSnapshot() {
  if (!payoutAddressServerEnabled || !pageVisible) return;
  // Account binding clears list state synchronously. Dispatch after that batch
  // so entry hooks share one read; a slow/failed read never holds the form.
  void nextTick(refreshWithdrawalListOnEntry);
  // Store-owned account/API-origin/version guards decide the final read status,
  // including reads started by account hydration rather than by this page.
  await Promise.all([
    remoteReadStatus.value === "loading" ? Promise.resolve() : payout.refreshRemote(true),
    networkPolicyStatus.value === "loading" ? Promise.resolve() : refreshNetworkPolicy(),
  ]);
}
async function refreshNetworkPolicy() {
  if (Date.now() < networkPolicyRetryNotBefore()) {
    networkPolicyStatus.value = "error";
    return;
  }
  const generation = ++policyGeneration;
  const accountKey = app.accountKey;
  const bindingEpoch = app.accountBindingEpoch;
  const apiOrigin = { ...apiRuntimeConfig };
  const isCurrent = () => generation === policyGeneration && pageVisible
    && accountKey === app.accountKey && bindingEpoch === app.accountBindingEpoch
    && apiOrigin.environment === apiRuntimeConfig.environment && apiOrigin.baseUrl === apiRuntimeConfig.baseUrl;
  networkPolicyStatus.value = "loading";
  try {
    const policy = await withdrawalApi.policy();
    if (!isCurrent()) return;
    networkPolicy.value = policy;
    networkPolicyStatus.value = !NETWORKS.value.length && usdtWithdrawalReadIncomplete(policy) ? "error" : "ready";
  } catch {
    if (!isCurrent()) return;
    networkPolicyStatus.value = "error";
  }
}
function clearNetworkPolicy() {
  policyGeneration++;
  networkPolicy.value = null;
  networkPolicyStatus.value = "idle";
}
const stopRuntimeRead = subscribeRuntimeRevision(() => {
  // This channel also reports API-origin changes. Catalog events leave the
  // address/policy/command scope intact, including a pending OTP or save.
  if (readApiOrigin.value.environment === apiRuntimeConfig.environment
      && readApiOrigin.value.baseUrl === apiRuntimeConfig.baseUrl) return;
  readApiOrigin.value = { ...apiRuntimeConfig };
});
useBoundAccountRead({
  visible: addressVisible,
  enabled: () => payoutAddressServerEnabled,
  scopeKey: () => `${readApiOrigin.value.environment}:${readApiOrigin.value.baseUrl}`,
  perVisit: true,
  read: () => retryRemoteSnapshot(),
});
onShow(() => {
  pageVisible = true;
  withdrawalListEntryPending = true;
  addressVisible.value = true;
});
onHide(() => {
  pageVisible = false;
  addressVisible.value = false;
  if (otpError.value) backToBase();
  invalidatePageCommand();
  policyGeneration++;
  networkPolicyStatus.value = "idle";
});
watch(() => [app.accountKey, app.accountBindingEpoch, readApiOrigin.value] as const, () => {
  withdrawalListEntryPending = true;
  invalidatePageCommand();
  clearNetworkPolicy();
  explicitStep.value = "base";
  mode.value = "add";
  newAddress.value = "";
  addrError.value = "";
  resetOtp();
}, { flush: "sync" });
onMounted(() => {
  tickTimer = setInterval(() => {
    mockNow.value = mockServerNow();
    const now = readTrustedMonotonicNowMs();
    if (now === null || (payout.serverClock && now < payout.serverClock.receivedMonotonicAt)) {
      clockFault.value = true;
      monotonicNow.value = null;
    } else if (!clockFault.value) {
      monotonicNow.value = advanceMonotonicHighWater(monotonicNow.value ?? now, now);
    }
  }, 1000);
});
onUnmounted(() => {
  pageVisible = false;
  addressVisible.value = false;
  pendingAddressSave.value = null;
  invalidatePageCommand();
  clearNetworkPolicy();
  stopRuntimeRead();
  if (tickTimer) clearInterval(tickTimer);
  if (resendTimer) clearInterval(resendTimer);
});
const projectedServerNow = computed<number | null>(() => {
  if (!payoutAddressServerEnabled) return mockNow.value;
  if (clockFault.value || monotonicNow.value === null) return null;
  const anchor = payout.serverClock;
  return anchor
    ? projectServerNow(anchor.serverNowEpochMs, anchor.receivedMonotonicAt, monotonicNow.value)
    : null;
});
watch([
  () => addressReadReady.value && networkAvailable.value,
  () => payout.stateFor(network.value).nextChangeAt,
  () => projectedServerNow.value !== null,
], ([readsReady, at, clockReady]) => {
  if (readsReady && at !== null && clockReady && cooldownRefused.value) backToBase();
}, { flush: "sync" });
const currentEffectiveAt = computed<number | null>(() => {
  const address = current.value;
  if (!address) return null;
  const legacyEffectiveAt = address.source === "user" ? payout.stateFor(network.value).freezeUntil : null;
  return address.effectiveAt ?? legacyEffectiveAt ?? address.addedAt;
});
const addressEffective = computed<boolean | null>(() => {
  const now = projectedServerNow.value;
  const effectiveAt = currentEffectiveAt.value;
  return now === null || effectiveAt === null ? null : now >= effectiveAt;
});
const freezeLeftMs = computed<number | null>(() => {
  const now = projectedServerNow.value;
  return now === null ? null : deadlineRemainingMs(payout.stateFor(network.value).freezeUntil ?? now, now);
});
const freezeTimeUnknown = computed(() => projectedServerNow.value === null
  && payout.stateFor(network.value).freezeUntil !== null);
const frozenNow = computed(() => freezeTimeUnknown.value || (freezeLeftMs.value ?? 0) > 0);
const freezeBannerText = computed(() =>
  freezeTimeUnknown.value
    ? t.value.addrRebind.timeStatusUnavailable
    : fmt(t.value.addrRebind.freezeBanner, { t: formatClock(freezeLeftMs.value ?? 0, { hours: true }) }),
);
const cooldownDays = computed(() => payout.changeCooldownDays ?? cfg.config.withdrawRules.rebindCooldownDays);
const changeConfirmMessage = computed(() => fmt(t.value.addrRebind.changeConfirmBody, { days: cooldownDays.value }));
watch(changeConfirmMessage, message => {
  const dialog = ui.confirmQueue.find(item => item.owner === confirmationOwner);
  if (dialog) dialog.message = message;
});
function fmtStamp(ts: number): string {
  return formatDisplayDateTime(ts, dateLocale());
}
// Effective-time wording follows the snapshot: pending, in effect, or unknown while the server clock is unavailable.
const effectiveLabel = computed(() => addressEffective.value === true ? t.value.addrRebind.addedAtLabel
  : addressEffective.value === false ? t.value.addrRebind.effectivePendingLabel : t.value.addrRebind.effectiveUnknownLabel);
const successTitleText = computed(() => addressEffective.value === true
  ? fmt(t.value.addrRebind.successEffectiveTitle, { network: ALL_NETWORKS.find((nw) => nw.id === network.value)?.label ?? "" })
  : successIsChange.value ? t.value.addrRebind.successTitle : t.value.addrRebind.addSuccessTitle);
const successBodyText = computed(() => addressEffective.value === null || currentEffectiveAt.value === null ? ""
  : fmt(addressEffective.value ? t.value.addrRebind.successEffectiveBody : t.value.addrRebind.successPendingBody, { time: fmtStamp(currentEffectiveAt.value) }));
// 频控拦截给绝对时刻(平台口径,不说「明天」;规格 ② 异常3)
const cooldownUntilText = computed(() => {
  const at = payout.stateFor(network.value).nextChangeAt;
  return at === null ? t.value.addrRebind.cooldownActive
    : fmt(t.value.addrRebind.cooldownUntil, { time: fmtStamp(at) });
});
const safetyNoteText = computed(() => fmt(t.value.addrRebind.safetyNote, { days: cooldownDays.value }));
// 新地址保护期标记:时长取后台配置(newAddressHoldHours),判定输入与风控信号同源
const holdHours = computed(() => payout.effectiveDelayHours ?? cfg.config.withdrawRules.newAddressHoldHours);
const holdNoteText = computed(() => fmt(t.value.addrRebind.holdNote, { h: holdHours.value }));
const holdActive = computed(() => {
  const c = current.value;
  if (!c || c.source !== "user") return false;
  const now = projectedServerNow.value;
  return now !== null && now - c.addedAt < holdHours.value * 3600 * 1000;
});

// ── 动作 ──
function leave() {
  invalidatePageCommand();
  navBack(withdrawReturnUrl.value);
}
function finish() {
  invalidatePageCommand();
  navBack(withdrawReturnUrl.value); // 无页面栈时保留当前网络,地址由响应式 store 即时回填
}
// The centred read result holds while its re-read runs (the button shows it is working) and leaves once the page has content.
const readFailureShown = ref(false);
watch([remoteReadFailed, step, () => addressReadReady.value && NETWORKS.value.length > 0], ([failed, currentStep, hasNetwork]) => {
  if (currentStep !== "unknown" || hasNetwork) readFailureShown.value = false;
  else if (failed) readFailureShown.value = true;
});
// Registered after every value `step` reads, so its first evaluation sees them initialised.
// The code step and the result replace the control that opened them: focus the code input, then the result title.
watch(() => step.value, (next, previous) => {
  if (next === previous) return;
  if (next === "otp") focusSoon([".nx-rebind-otp-input input", ".nx-rebind-otp-input"]);
  else if (next === "success") focusSoon([".nx-rebind-success-title"]);
});

// ── styles ──
// 输入框零描边,贴页面底(容器无底色 → surface L1,与既有子页同型)。
const addressInputStyle: CSSProperties = {
  width: "100%",
  minHeight: "48px",
  background: "var(--v5-surface)",
  borderRadius: "12px",
  padding: "12px",
  boxSizing: "border-box",
  fontSize: "var(--ui-type-input)",
  lineHeight: "var(--ui-type-input-lh)",
  color: "var(--v5-ink)",
};
// Field errors and the blocking blocks' lines use the description role (10.1); a blocking block's line is a warning
// line beside its warning icon, in main ink (10.2 提示行).
const errorTextStyle: CSSProperties = {
  marginTop: "6px",
  fontSize: "var(--ui-type-description)",
  lineHeight: "var(--ui-type-description-lh)",
  fontWeight: "var(--ui-type-description-weight)",
  color: "var(--v5-danger)",
};
const warnTextStyle: CSSProperties = {
  fontSize: "var(--ui-type-description)",
  lineHeight: "var(--ui-type-description-lh)",
  fontWeight: "var(--ui-type-description-weight)",
  color: "var(--v5-ink)",
};
const blockBoxStyle: CSSProperties = {
  padding: "12px",
  borderRadius: "12px",
  background: "color-mix(in srgb, var(--v5-warning) 8%, transparent)",
  gap: "8px",
};
const migratedBadgeStyle: CSSProperties = {
  padding: "3px 8px",
  borderRadius: "999px",
  background: "var(--v5-surface-2)",
};
const historyRowStyle: CSSProperties = {
  padding: "10px 12px",
  borderRadius: "12px",
  background: "var(--v5-surface)",
};
const freezeBannerStyle: CSSProperties = {
  background: "color-mix(in srgb, var(--v5-danger) 8%, transparent)",
  borderRadius: "12px",
  padding: "10px 12px",
};
const freezeIconStyle: CSSProperties = {
  width: "28px",
  height: "28px",
  borderRadius: "8px",
  background: "color-mix(in srgb, var(--v5-danger) 16%, transparent)",
};
const successIconBoxStyle: CSSProperties = {
  width: "52px",
  height: "52px",
  borderRadius: "999px",
  background: "color-mix(in srgb, var(--v5-success) 14%, transparent)",
};
// Step and result titles use the overview-title role, their descriptions the description role (10.1).
const stateTitleStyle: CSSProperties = {
  marginTop: "14px",
  fontSize: "var(--ui-type-hero-title)",
  lineHeight: "var(--ui-type-hero-title-lh)",
  fontWeight: "var(--ui-type-hero-title-weight)",
  color: "var(--v5-ink)",
};
const stateBodyStyle: CSSProperties = {
  marginTop: "8px",
  fontSize: "var(--ui-type-description)",
  lineHeight: "var(--ui-type-description-lh)",
  fontWeight: "var(--ui-type-description-weight)",
  color: "var(--v5-ink-3)",
  maxWidth: "300px",
  // Short centred results wrap into even lines, never one character alone on the last line.
  textWrap: "balance",
};
const successRowStyle: CSSProperties = {
  padding: "12px",
  borderRadius: "12px",
  background: "var(--v5-surface)",
  gap: "8px",
};
// The success row is a label and value pair in the list-subtitle role (10.1): label auxiliary, value main ink.
const successRowLabelStyle: CSSProperties = {
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "var(--ui-type-list-subtitle-lh)",
  color: "var(--v5-ink-3)",
};
const successRowValStyle: CSSProperties = {
  fontSize: "var(--ui-type-list-subtitle)",
  lineHeight: "var(--ui-type-list-subtitle-lh)",
  color: "var(--v5-ink)",
};


</script>

<style scoped>
/* P-45 address: network radio rows, address well with paste, plain safety note, fixed actions. */
.rb-nets-wrap { margin-top: 15px; }
/* The current address is a content card: solid surface, the light theme's soft shadow (01 §1.1.2 纯色). */
.rb-current { padding: 12px; border-radius: var(--ui-radius-surface); background: var(--v5-surface); }
[data-theme="light"] .rb-current { box-shadow: var(--v5-glass-shadow); }
.rb-k { display: block; margin: 0 4px 8px; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
.rb-nets { display: flex; flex-direction: column; gap: 8px; }
.rb-net { position: relative; display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 0 16px; box-sizing: border-box; border-radius: var(--v5-radius-m); background: var(--v5-surface); box-shadow: inset 0 0 0 1px var(--v5-border); cursor: pointer; transition: transform 120ms cubic-bezier(.2,.8,.2,1); }
.rb-net:active { transform: scale(.97); }
.rb-net:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.rb-net--on { background: color-mix(in srgb, var(--v5-brand) 10%, var(--v5-surface)); box-shadow: inset 0 0 0 1.5px var(--v5-brand); }
.rb-net__nm { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 10px; }
.rb-net__name { color: var(--v5-ink); font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.rb-net--on .rb-net__name { color: var(--v5-brand); }
.rb-net__ck { position: relative; flex: none; width: 22px; height: 22px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px var(--v5-ink-3); }
.rb-net--on .rb-net__ck { box-shadow: inset 0 0 0 2px var(--v5-brand); }
.rb-net--on .rb-net__ck::after { content: ""; position: absolute; inset: 5px; border-radius: 50%; background: var(--v5-brand); }
/* Row height 64, 56 on compact widths (10.3). */
@media (max-width: 374px) { .rb-net { min-height: 56px; } }
/* The whole group cannot change for now (03 §3.5 单选行): rows at 50%, no press feedback; the reason 4px under the title. */
.rb-nets-lock { display: block; margin: -4px 4px 8px; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.rb-nets--locked > .rb-net { opacity: .5; cursor: default; }
.rb-nets--locked > .rb-net:active { transform: none; }
/* First-read placeholder (03 §3.4): still bars on the lines they stand for, as the exchange guide's placeholder. */
.rb-skel-bar { height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.rb-net--skel { cursor: default; }
.rb-net--skel:active { transform: none; }
.rb-net--skel .rb-net__ck { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.rb-skel-bar--net { width: 64px; }
.rb-skel { padding-top: 16px; }
.rb-skel-bar--label { width: 72px; margin: 3px 4px 11px; }
.rb-skel-bar--addr { width: 78%; margin: 4px 0; }
.rb-skel-bar--meta { width: 52%; margin: 9px 0 3px; }
/* Save result unknown (03 §3.5.2): a status line under the code, neutral while checking, warning ink once 未确认. */
.rb-save-status { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; color: var(--v5-ink-3); font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); }
.rb-save-status > svg, .rb-save-status > .nx-native-svg { flex: none; margin-top: 2px; }
.rb-save-status--unconfirmed { color: var(--v5-warning-ink); }
/* Refresh-time busy (03 §3.1 处理中). */
.nx-rebind-refresh-time[aria-busy="true"] > .rb-refresh__label { opacity: 0; }
.rb-refresh__spinner { position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin 800ms linear infinite; }
@media (prefers-reduced-motion: reduce) { .rb-refresh__spinner { animation: none; } }
.rb-form { margin-top: 24px; }
.rb-title:focus, .nx-rebind-success-title:focus { outline: none; }
.rb-title { display: block; padding: 0 4px; color: var(--v5-ink); font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5); }
.rb-desc { display: block; margin-top: 4px; padding: 0 4px; color: var(--v5-ink-3); font: 400 13px/20px var(--font-v5); }
.rb-field { display: flex; align-items: center; gap: 10px; min-height: 56px; margin-top: 8px; padding: 8px 8px 8px 14px; box-sizing: border-box; border-radius: 14px; background: color-mix(in srgb, var(--v5-ink) 4%, transparent); box-shadow: inset 0 2px 8px rgba(0,0,0,.45), inset 0 0 0 1px var(--v5-border); }
[data-theme="light"] .rb-field { box-shadow: inset 0 1px 4px rgba(20,16,8,.10), inset 0 0 0 1px var(--v5-border); }
.rb-field__input { flex: 1; min-width: 0; height: 40px; min-height: 40px; color: var(--v5-ink); font: 500 14px/20px var(--font-metric); }
.rb-paste { position: relative; flex: none; display: inline-flex; align-items: center; height: 32px; padding: 0 12px; border-radius: var(--v5-radius-full); color: var(--v5-ink); font: 500 13px/18px var(--font-v5); cursor: pointer; }
.rb-paste::after { content: ""; position: absolute; inset: -6px -2px; }
.rb-lock { display: flex; align-items: center; gap: 8px; margin: 12px 4px 0; color: var(--v5-warning-ink); font: 400 12px/18px var(--font-v5); }
.rb-lock > svg, .rb-lock > .nx-native-svg { flex: none; }
.rb-bar-space { height: 110px; }
.rb-bar__single { display: flex; flex: 1 1 0; }
.rb-bar { position: absolute; z-index: 36; display: flex; }
.rb-bar--note { flex-direction: column; }
.rb-bar__main { display: flex; flex: 1 1 0; }
@media (prefers-reduced-motion: reduce) { .rb-net { transition: none; } .rb-net:active { transform: none; } }
/* Resend is a retained in-place text button (10.2: 13/18, 500, brand); while counting down it is disabled at 50% (03 §3.1).
   Each part keeps its own spaces: uni-text collapses a trailing space at the end of its box otherwise. */
.nx-rebind-resend-label { display: flex; align-items: center; white-space: pre; color: var(--v5-brand); font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5); }
.nx-rebind-resend-label--off { opacity: .5; }
.rb-resend__part { white-space: pre; }
.nx-rebind-resend-seconds { display: inline-block; flex-shrink: 0; text-align: center; font-variant-numeric: tabular-nums; }

:deep(.nx-rebind-address-input .uni-input-input),
:deep(.nx-rebind-otp-input .uni-input-input) {
  min-height: var(--ui-type-input-lh);
  height: var(--ui-type-input-lh);
  line-height: var(--ui-type-input-lh);
}
</style>
