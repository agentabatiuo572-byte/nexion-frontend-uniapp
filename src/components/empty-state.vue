<!--
  EmptyState —《06 缺省页规范》的唯一实现。7 种状态共用一个组件:
  插画 + 一句话标题 + 说明 + 可选 CTA,垂直居中。

  🔵 规范铁律:禁白屏 / 空容器 / 通用转圈兜底 —— 任何空数据都给 composed 引导态。
  插画是共享的立体物件 NxEmptyArt(01 §1.3),深浅主题由它自己的样式跟随 data-theme。

  加载态**不用**这个组件(规范 §3:加载走 skeleton,要匹配真实布局形状)。
  表单字段校验错误也不用(规范 §4:inline 就地提示,不升整页缺省页)。
-->
<template>
  <view class="nx-empty" :class="{ 'nx-empty--page': page }" :style="rootStyle">
    <view class="nx-empty__art" :style="artStyle"><NxEmptyArt :kind="kind" /></view>
    <text class="nx-empty__title" :id="titleId" :tabindex="titleId ? -1 : undefined" :style="titleStyle">{{ title }}</text>
    <text v-if="desc" class="nx-empty__desc" :style="descStyle">{{ desc }}</text>
    <!-- 03 §3.1: a return is neutral glass L at full width, any other entry neutral glass M (the shared NxButton). -->
    <NxButton
      v-if="ctaLabel && !isReadRetry"
      class="nx-empty__cta"
      variant="secondary"
      :size="ctaSize"
      :label="ctaLabel"
      :disabled="ctaDisabled"
      :busy="ctaBusy"
      :style="ctaStyle"
      :aria-describedby="ctaDescribedBy"
      @click="emit('cta')"
    />
    <view
      v-else-if="ctaLabel"
      class="nx-empty__cta nx-card-recovery-action active:opacity-90 transition-opacity"
      :class="{ 'nx-empty__cta--busy': ctaBusy }"
      :style="ctaStyle"
      role="button"
      :tabindex="ctaDisabled || ctaBusy ? -1 : 0"
      :aria-label="ctaLabel"
      :aria-disabled="ctaDisabled || ctaBusy ? 'true' : 'false'"
      :aria-busy="ctaBusy ? 'true' : 'false'"
      :aria-describedby="ctaDescribedBy"
      @click="activateCta()"
      @keydown.enter.prevent="activateCta($event)"
      @keydown.space.prevent="activateCta($event)"
    >
      <text class="nx-empty__cta-label">{{ ctaLabel }}</text>
      <view v-if="ctaBusy" class="nx-empty__spinner" aria-hidden="true" />
    </view>
    <!-- Why the button is disabled, one auxiliary line under it (03 §3.1 禁用). -->
    <text v-if="ctaLabel && ctaNote" :id="noteId" class="nx-empty__cta-note">{{ ctaNote }}</text>
    <!-- The result's own next step when it has no CTA, e.g. 联系客服 after a refusal (03 §3.4 无权限). -->
    <slot />
  </view>
</template>

<script lang="ts">
// Module scope, shared by every EmptyState: each note gets its own id.
let noteSeq = 0;
</script>

<script setup lang="ts">
import { computed, type CSSProperties } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import NxEmptyArt from "@/components/ui/nx-empty-art.vue";

// 每种状态一张 NxEmptyArt 插画
export type EmptyKind =
  | "empty-list"
  | "no-search-results"
  | "no-filter-results"
  | "no-owned-asset"
  | "locked-or-no-permission"
  | "network-offline"
  | "recoverable-error";

const props = withDefaults(
  defineProps<{
    kind: EmptyKind;
    title: string;
    desc?: string;
    ctaLabel?: string;
    ctaDisabled?: boolean;
    ctaBusy?: boolean;
    /** The reason a disabled CTA cannot be used, shown under it. */
    ctaNote?: string;
    /** No visual effect: every caller passing it is a read retry, which is the shared text button (03 §3.1). */
    emphasis?: boolean;
    /** Non-retry CTA size: large for a return (full width), medium for any other entry (03 §3.1). */
    ctaSize?: "large" | "medium";
    /** 嵌在卡片/小容器里时收窄纵向留白 */
    compact?: boolean;
    /** The page has nothing else to show: the result sits in the middle of the page body below the header (03 §3.5.2). */
    page?: boolean;
    /** The title is the page's result: it takes this id and can take focus when the control that held it goes away
     *  (03 §3.5), and it describes a disabled CTA that has no note of its own, the reason right above it (03 §3.1). */
    titleId?: string;
  }>(),
  { emphasis: false, compact: false, ctaDisabled: false, ctaBusy: false, page: false, ctaSize: "medium" },
);

const emit = defineEmits<{ (e: "cta"): void }>();
// The disabled CTA's screen-reader description points at its note (03 §3.1).
const noteId = `nx-empty-note-${++noteSeq}`;
const ctaDescribedBy = computed(() => props.ctaNote ? noteId : props.ctaDisabled && props.titleId ? props.titleId : undefined);

function activateCta(event?: KeyboardEvent) {
  if (event?.repeat || props.ctaDisabled || props.ctaBusy) return;
  emit("cta");
}

// The one 重新加载 of a page whose read failed is a text button: brand 13/18 at 500 from the shared
// recovery action (03 §3.1 table, 10.2), centred under the title. Other kinds use the shared neutral glass button.
const isReadRetry = computed(() => props.kind === "recoverable-error");

const rootStyle = computed<CSSProperties>(() => ({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  // Busy and disabled belong to the button (03 §3.1): the result above it keeps full contrast.
  textAlign: "center",
  padding: props.compact ? "24px 24px" : "40px 24px",
}));
// 插画盒 144px,嵌在卡片里 112px
const artStyle = computed<CSSProperties>(() => ({
  width: props.compact ? "112px" : "144px",
  height: props.compact ? "112px" : "144px",
}));
// Overview-title role (10.1), so 360 gets its own step; tracking lives in the class below.
const titleStyle: CSSProperties = {
  marginTop: "12px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-hero-title)",
  lineHeight: "var(--ui-type-hero-title-lh)",
  fontWeight: "var(--ui-type-hero-title-weight)" as CSSProperties["fontWeight"],
  color: "var(--v5-ink)",
  // A two-line title splits evenly instead of leaving one word alone (06 §6.3).
  textWrap: "balance",
};
// 空态说明 is 13/18, 400, auxiliary colour at every width (10.1 正文类角色的边界, 01 §1.1.1).
const descStyle: CSSProperties = {
  marginTop: "6px",
  fontFamily: "var(--font-v5)",
  fontSize: "var(--ui-type-empty-note)",
  lineHeight: "var(--ui-type-empty-note-lh)",
  fontWeight: "var(--ui-type-empty-note-weight)" as CSSProperties["fontWeight"],
  color: "var(--v5-ink-3)",
  maxWidth: "260px",
  textWrap: "pretty",
};
const ctaStyle = computed<CSSProperties>(() => isReadRetry.value
  ? { margin: "12px auto 0", alignSelf: "center", opacity: props.ctaDisabled ? 0.5 : 1 }
  : { marginTop: "16px", alignSelf: props.ctaSize === "large" ? "stretch" : "center" });
</script>

<style scoped>
/* 重新加载 while its read runs (03 §3.1 处理中): the label stays in place, transparent, so the width is locked; a spinner in
   the button ink sits on it, the same ring as the shared NxButton at the compact size. Reduced motion keeps a still ring. */
.nx-empty__cta--busy { cursor: default; }
.nx-empty__cta-note { display: block; margin-top: 4px; max-width: 260px; font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5); color: var(--v5-ink-3); }
.nx-empty__cta--busy .nx-empty__cta-label { opacity: 0; }
.nx-empty__spinner { position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; box-sizing: border-box; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: nx-empty-spin 800ms linear infinite; }
@keyframes nx-empty-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .nx-empty__spinner { animation: none; }
}
</style>
