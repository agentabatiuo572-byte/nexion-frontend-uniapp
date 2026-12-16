<!--
  VoucherClaimSheet — chassis-level bottom sheet for claiming 代金券. Surfaced by
  Home auto-push (voucher-claim-sheet store) + manual entry from VoucherBanner.
  Lists claimable + already-claimed-unused vouchers; each card's CTA flips from
  「领取」(claim) to「马上去使用」(use → routes to the SKU detail for a single-SKU
  voucher, else the mall). Mirrors trial-claim-sheet.vue's backdrop + slide-up.
  Zero card chrome on the protected tab pages — this is a chassis overlay.
-->
<template>
  <view v-if="sheet.open" class="vcs-root" role="dialog" aria-modal="true" :aria-label="t.voucher.popupTitle">
    <view class="vcs-backdrop" @click="hide" />

    <view class="nx-glass-sheet vcs-panel" @click.stop>
      <!-- header -->
      <view class="vcs-head">
        <view class="vcs-head-l">
          <view class="vcs-tk-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--v5-brand)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z" /><path d="M13 5v2" /><path d="M13 17v2" /><path d="M13 11v2" /></svg>
          </view>
          <view class="vcs-head-meta">
            <text class="vcs-cap">{{ t.voucher.popupCap }}</text>
            <text class="vcs-title">{{ t.voucher.popupTitle }}</text>
          </view>
        </view>
        <!-- The shared sheet close (as NxSheet): neutral glass M, round (03 §3.1 圆形关闭, 全站玻璃控件边缘). -->
        <NxButton class="vcs-close" :label="t.voucher.closeAria" size="medium" round @click="hide"><NxIcon name="close" :size="18" /></NxButton>
      </view>

      <text class="vcs-sub">{{ t.voucher.popupSubtitle }}</text>

      <!-- voucher cards -->
      <view class="vcs-list">
        <view v-for="v in vouchers" :key="v.id" class="vcs-card">
          <view class="vcs-card-l">
            <text class="vcs-val">{{ valueText(v) }}</text>
            <text v-if="condText(v)" class="vcs-cond">{{ condText(v) }}</text>
          </view>
          <view class="vcs-card-r">
            <text class="vcs-name">{{ v.name }}</text>
            <text class="vcs-scope">{{ scopeText(v) }}</text>
            <text class="vcs-expiry">{{ expiryText(v) }}</text>
            <!-- A claim whose result is unknown (03 §3.5.2 提交结果未知): a neutral state line, never a failure, until the read-back
                 settles it; once the read-back cannot see it, the line says so and the action below retries the same claim. It comes first:
                 while a claim is pending, the pending state is what the user needs to read. -->
            <text v-if="!voucher.isClaimed(v.id) && voucher.claimState(v.id)" :id="`vcs-state-${v.id}`" class="vcs-reason">{{ voucher.claimState(v.id) === 'unconfirmed' ? t.voucher.claimUnconfirmed : t.voucher.claimChecking }}</text>
            <!-- The product is no longer in the catalog: the reason sits right above the greyed 「马上去使用」, which points to it (03 §3.1 禁用). -->
            <text v-else-if="voucherTargetRestriction(v)" :id="`vcs-target-${v.id}`" class="vcs-reason">{{ voucherTargetRestriction(v) === 'appOnly' ? t.home.dayOneAppOnlyTag : t.voucher.targetUnavailable }}</text>
            <!-- Why 领取 is grey while the voucher read is on its way or failing (review P04, 03 §3.1): the same place, described by it. -->
            <text v-else-if="!voucher.isClaimed(v.id) && claimWaitText" :id="`vcs-wait-${v.id}`" class="vcs-reason">{{ claimWaitText }}</text>
            <!-- One control whose role follows the voucher (03 §3.1, 3.9; ticket-material voucher cards keep brand glass for 领取,
                 04 §4.1 福利与代金券): 领取 repeated down a list is brand glass M; once claimed, 「去使用」 is an inline brand
                 text action with a trailing arrow into the next page. The same node stays, and the slot keeps the 44px row.
                 From the claim request to its read-back the tapped 领取 shows the shared busy spinner at a locked width (03 §3.1);
                 the other cards' 领取 keep their normal look, and onClaim's single in-flight guard stops a second request.
                 An unconfirmed claim turns the same node into the retry text button (03 §3.1 提交动作重试, 10 §10.2: 13/18 500). -->
            <view class="vcs-cta">
              <NxButton :class="{ 'vcs-text-action': ctaMode(v) !== 'claim' }" :disabled="ctaMode(v) === 'use' ? !!voucherTargetRestriction(v) : ctaMode(v) === 'retry' ? voucher.claimingVoucherId !== null && voucher.claimingVoucherId !== v.id : claimReadBlocked || !!voucher.claimState(v.id)" :aria-describedby="!voucher.isClaimed(v.id) && voucher.claimState(v.id) ? `vcs-state-${v.id}` : voucherTargetRestriction(v) ? `vcs-target-${v.id}` : !voucher.isClaimed(v.id) && claimWaitText ? `vcs-wait-${v.id}` : undefined" :variant="ctaMode(v) === 'claim' ? 'brand' : 'text'" :size="ctaMode(v) === 'retry' ? 'small' : 'medium'" :label="ctaMode(v) === 'use' ? t.voucher.useCta : ctaMode(v) === 'retry' ? t.voucher.claimRetry : t.voucher.claimCta" :icon="ctaMode(v) === 'use' ? 'arrow-right' : undefined" :busy="voucher.claimingVoucherId === v.id" @click="ctaMode(v) === 'use' ? onUse(v) : ctaMode(v) === 'retry' ? onRetry(v) : onClaim(v)" />
            </view>
          </view>
        </view>
      </view>

      <!-- Text button (03 §3.1). Once every listed voucher is claimed there is nothing left to decline, so it closes (06.1). -->
      <view class="vcs-dismiss" role="button" tabindex="0" :aria-label="dismissLabel" @click="hide" @keydown.enter.stop.prevent="hide" @keydown.space.stop.prevent="hide">
        <text class="vcs-dismiss-t">{{ dismissLabel }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { formatDisplayDate } from "@/lib/display-date";
import { formatAmount } from "@/lib/amount-display";
import { computed, watch } from "vue";
import { useVoucherClaimSheet } from "@/store/voucher-claim-sheet";
import { useVoucher } from "@/store/voucher";
import { isSingleSkuVoucher, listVouchers, type VoucherDef } from "@/mock/vouchers";
import { visibleVoucherCatalog, voucherScopeText } from "@/lib/voucher-sheet-authority";
import { toast } from "@/store/ui";
import { useT } from "@/i18n/use-t";
import { remoteApiEnabled } from "@/api/runtime";
import { dateLocale, fmt } from "@/i18n/format";
import { navTo } from "@/lib/route";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { voucherTargetRestriction } from "@/composables/use-voucher-target-availability";
import NxButton from "@/components/ui/nx-button.vue";
import NxIcon from "@/components/ui/nx-icon.vue";

const sheet = useVoucherClaimSheet();
const voucher = useVoucher();
const t = useT();
const claimReadBlocked = computed(() => remoteApiEnabled && (voucher.remoteStatus !== "ready" || !!voucher.remoteDenial));
const claimReadStatus = computed(() => voucher.remoteStatus);
const claimReadError = computed(() => voucher.remoteError);
defineExpose({ claimReadBlocked, claimReadStatus, claimReadError, claimRetryNotBefore: voucher.retryNotBefore });
// The words for a blocked 领取: a failing or cooling read retries by itself (no time is promised, copy rules); a read on its
// way says so. A refusal closes the sheet, so it has no line here.
const claimWaitText = computed(() => !claimReadBlocked.value || voucher.remoteDenial ? ""
  : claimReadStatus.value === "error" ? t.value.voucher.loadRetrying : t.value.help.loadingMore);
watch(() => voucher.remoteDenial, denial => {
  if (!denial || !sheet.open) return;
  sheet.hide();
  if (voucher.claimingVoucherId === null) toast.error(t.value.rewards.readDenied);
}, { immediate: true, flush: 'sync' });

// Showable = claimable (unclaimed) ∪ claimed-unused (ready to use), in stable
// catalog order so a card never jumps position when its CTA flips claim→use.
const vouchers = computed<VoucherDef[]>(() => {
  return visibleVoucherCatalog(
    remoteApiEnabled ? voucher.catalog : listVouchers(),
    voucher.claimableVouchers,
    voucher.claimedUnused,
    sheet.surface,
  );
});

// A background catalogue read can remove the last offer without any click in this sheet.
watch([() => sheet.open, claimReadStatus, vouchers], ([open, status, offers]) => {
  if (!remoteApiEnabled || !open || offers.length) return;
  if (status === "error" && voucher.nonTransientCatalogFailure) {
    hide();
    if (voucher.claimingVoucherId === null) toast.error(t.value.ui.refreshFailed);
    return;
  }
  if (status !== "ready") return;
  hide();
  // A claim's own read-back has its own receipt/refusal feedback.
  if (voucher.claimingVoucherId === null && !voucher.needsClaimRead) toast.error(t.value.voucher.claimUnavailable);
});

const dismissLabel = computed(() => vouchers.value.length > 0 && vouchers.value.every(v => voucher.isClaimed(v.id))
  ? t.value.voucher.closeAria : t.value.voucher.dismissCta);

function formatDate(ms: number): string {
  return formatDisplayDate(ms, dateLocale());
}

function valueText(v: VoucherDef): string {
  return v.type === "fixed"
    ? fmt(t.value.voucher.offFixed, { amount: formatAmount(v.amountUSD ?? 0) })
    : fmt(t.value.voucher.offPercent, { percent: v.percent ?? 0 });
}
function condText(v: VoucherDef): string {
  if (v.type === "fixed" && (v.minPurchaseUSD ?? 0) > 0) {
    return fmt(t.value.voucher.condMin, { min: formatAmount(v.minPurchaseUSD ?? 0) });
  }
  if (v.type === "percent" && (v.maxDiscountUSD ?? 0) > 0) {
    return fmt(t.value.voucher.condCap, { cap: formatAmount(v.maxDiscountUSD ?? 0) });
  }
  return "";
}
function scopeText(v: VoucherDef): string {
  return voucherScopeText(v, t.value.voucher);
}
function expiryText(v: VoucherDef): string {
  return v.endAt === 0 ? t.value.voucher.noExpiry : fmt(t.value.voucher.expiryLabel, { date: formatDate(v.endAt) });
}

function hide() {
  sheet.hide();
}
// The card's one control: 去使用 once claimed; the retry of the original claim while its result is unconfirmed (and while
// that retry runs, so the busy spinner stays on the same button); otherwise 领取.
function ctaMode(v: VoucherDef): "use" | "retry" | "claim" {
  if (voucher.isClaimed(v.id)) return "use";
  const state = voucher.claimState(v.id);
  return state === "unconfirmed" || (state === "checking" && voucher.claimingVoucherId === v.id) ? "retry" : "claim";
}
function claimFeedback(outcome: Awaited<ReturnType<typeof voucher.claimFromSheet>>) {
  if (outcome === "already-claimed") hide();
  if (outcome === "claimed" || outcome === "already-claimed") toast.success(t.value.voucher.claimedToast);
  if (outcome === "rejected") {
    // A refusal the server settled is told once, in a toast (03 §3.5.1, 3.5.2), whether or not the read-back after it
    // succeeded: a sold-out voucher says so, any other settled refusal is one neutral line (copy rules: not how it was
    // judged). A failure with no settled refusal keeps the general wording. When the read-back leaves no voucher to claim
    // or use, the sheet closes instead of staying as a title over a blank (03 §3.5).
    const refusal = voucher.lastClaimRefusal();
    if (vouchers.value.length === 0) hide();
    toast.error(refusal === "H7_VOUCHER_INVENTORY_EXHAUSTED" ? t.value.voucher.claimExhausted
      : refusal ? t.value.voucher.claimUnavailable
      : voucher.remoteStatus === 'ready' ? t.value.promotion.eventVoucherUnavailable : t.value.authOtp.errorServiceUnavailable);
  }
  if (outcome === "cooldown") toast.info(t.value.voucher.claimChecking);
}
async function onClaim(v: VoucherDef) {
  if (remoteApiEnabled) {
    if (claimReadBlocked.value || voucher.claimingVoucherId !== null || voucher.claimState(v.id)) return;
    claimFeedback(await voucher.claimFromSheet(v.id, sheet.surface));
    return;
  }
  const r = voucher.claim(v.id);
  if (r.ok) {
    toast.success(t.value.voucher.claimedToast);
  } else if (r.conflict) {
    // 这张券在别处(另一标签页 / 另一端)已经领过,store 已把最新券包刷回来 —— 说清楚,
    // 不能让用户点了没反应。
    toast.warn(t.value.errors.staleTitle, t.value.errors.staleMsg);
  }
}
// 按原操作重试 (03 §3.5.2): the same claim, key and surface; its result uses the claim feedback above.
async function onRetry(v: VoucherDef) {
  if (voucher.claimingVoucherId !== null) return;
  claimFeedback(await voucher.retryClaimFromSheet(v.id));
}
function onUse(v: VoucherDef) {
  if (voucher.remoteDenial || voucherTargetRestriction(v)) return;
  sheet.hide();
  if (isSingleSkuVoucher(v)) {
    // navTo() per project convention (maps /store/detail → /pages/store/detail).
    navTo(`/store/detail?id=${v.applicableSkus[0]}`);
  } else {
    navTo("/store");
  }
}

// 遮罩只拦指针不拦键盘:不接这一层,弹层打开后 Tab 会直接走到背景(那里有花钱的按钮)。
useDialogA11y(computed(() => sheet.open), ".vcs-root", hide);


</script>

<style scoped>
.vcs-root {
  position: fixed;
  inset: 0;
  z-index: 790;
}
.vcs-backdrop {
  position: absolute;
  inset: 0;
  background: var(--v5-bg-color-mask);
  backdrop-filter: blur(8px) saturate(150%);
  -webkit-backdrop-filter: blur(8px) saturate(150%);
  animation: vcs-fade 0.24s ease-out;
}
.vcs-panel { border-radius: var(--nx-glass-radius) var(--nx-glass-radius) 0 0; box-shadow: var(--nx-glass-edge);
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 800;
  box-sizing: border-box;
  max-height: calc(100% - var(--nx-overlay-top));
  overflow-y: auto;


  background: var(--nx-glass-fill);
  border: none;
  padding: 20px 16px;
  padding-bottom: var(--nx-overlay-bottom);
  animation: vcs-slide-up 0.36s cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes vcs-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes vcs-slide-up {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
.vcs-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.vcs-head-l {
  display: flex;
  align-items: center;
  gap: 10px;
}
.vcs-tk-box {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--v5-brand) 14%, transparent);
}
.vcs-head-meta {
  display: flex;
  flex-direction: column;
}
/* Eyebrow: interface font, label role 12/16 500, no tracking or capitals (01 §1.2 字距, 06 §6.3 no monospace for style);
   auxiliary colour, the brand hue stays with the sheet's action (01 §1.1.1). */
.vcs-cap {
  font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5);
  color: var(--v5-ink-3);
}
/* Sheet title: overview-title role (03 §3.9). */
.vcs-title {
  font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5);
  letter-spacing: -0.01em;
  color: var(--v5-ink);
  margin-top: 2px;
}
.vcs-title:lang(zh) {
  letter-spacing: 0;
}
.vcs-close {
  flex: none;
}
.vcs-sub {
  display: block;
  margin-top: 8px;
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  color: var(--v5-ink-3);
}
.vcs-list {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* Card rhythm (01 §1.3): 16px inset, 12px between the stub and the details. */
.vcs-card {
  display: flex;
  align-items: stretch;
  gap: 12px;
  border-radius: 16px;
  padding: 16px;
  /* In-card info block on the sheet: plain secondary surface, no brand tint (01 §1.1.2 纯色, 01 §1.3 卡内信息块). */
  background: var(--v5-surface-2);
}
/* The stub is as wide as its face value (at least 104px): the value stays whole on one line, the condition wraps under it. */
.vcs-card-l {
  flex-shrink: 0;
  width: min-content;
  min-width: 104px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 4px;
  border-right: 1px dashed color-mix(in srgb, var(--v5-brand) 32%, transparent);
  padding-right: 12px;
}
/* Face value: the card's own main figure under 30px, Montserrat 500 (10 §10.1 卡内主数值, 01 §1.2 金额不另设 600). */
.vcs-val {
  font: var(--ui-type-card-figure-weight) var(--ui-type-card-figure)/var(--ui-type-card-figure-lh) var(--font-amount);
  color: var(--v5-brand);
  text-align: center;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
/* Conditions and expiry carry information: auxiliary ink, never the disabled ink (01 §1.1.1). */
.vcs-cond {
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
  color: var(--v5-ink-3);
  text-align: center;
}
.vcs-card-r {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
/* Voucher name and its lines: list title 500 and list subtitle (10 §10.1; same as the voucher list, rewards-list). */
.vcs-name {
  font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
  color: var(--v5-ink);
  overflow-wrap: break-word;
}
.vcs-scope {
  margin-top: 4px;
  font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5);
  color: var(--v5-ink-3);
  overflow-wrap: break-word;
}
.vcs-expiry {
  margin-top: 2px;
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
  font-variant-numeric: tabular-nums;
  color: var(--v5-ink-3);
}
/* The disabled 「马上去使用」's reason: auxiliary-description role (10 §10.1, 390 13/20) in secondary ink (03 §3.1 禁用). */
.vcs-reason {
  margin-top: 2px;
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  color: var(--v5-ink-3);
  overflow-wrap: break-word;
}
.vcs-cta {
  /* 主人 2026-08-16:CTA 落卡片右下角,与上方文字块拉开,不挤在一起 */
  margin-top: 12px;
  align-self: flex-end;
  min-height: 44px;
  display: flex;
  align-items: center;
}
/* Text actions in the card (去使用, 按原操作重试) press like the card action: 60% opacity, no scale; → is 16px (03 §3.1 P-67). */
.vcs-cta .vcs-text-action:not(.nx-button--disabled):active {
  transform: none;
  opacity: 0.6;
}
.vcs-cta .vcs-text-action :deep(.nx-icon) {
  width: 16px;
  height: 16px;
}
.vcs-dismiss {
  margin-top: 16px;
  width: 100%;
  /* tap≥44;弱化靠 ghost 文字(无填充 + 400 + ink-3),不靠缩小热区 */
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.12s ease;
}
.vcs-dismiss:active {
  opacity: 0.7;
}
/* Text button (03 §3.1): no container, brand ink, button role. */
.vcs-dismiss-t {
  font: var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5);
  color: var(--v5-brand);
  text-align: center;
}
.vcs-dismiss:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 3px;
}
</style>
