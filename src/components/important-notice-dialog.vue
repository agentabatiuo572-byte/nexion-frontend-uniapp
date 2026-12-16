<!--
  ImportantNoticeDialog — system event modal (DS 03 §3.5 重要消息弹窗; neon3 approved board).
  Data, triggers, reporting, and navigation live in useImportantNoticeDialog / useImportantNotice;
  this component renders the V1–V8, milestone, and funds presentations, badge-decoded entrance,
  detached dismiss, focus trapping/restoration, and smooth exit.
-->
<template>
  <view
    v-if="view"
    class="ind-scrim"
    :class="{
      'ind-scrim--light': resolvedTheme === 'light',
      'ind-scrim--funds': visual.category === 'funds',
      'ind-scrim--ready': ready && !leaving,
      'ind-scrim--leaving': leaving,
      'ind-scrim--hidden': !ready || !active,
    }"
    :data-tier="visual.tier || undefined"
    :data-level="viewLevel || undefined"
    :data-category="visual.category"
    :style="paletteStyle"
    @click="onScrimTap"
  >
    <view
      :id="dialogId"
      class="ind-stage"
      role="dialog"
      aria-modal="true"
      :aria-label="view.title"
    >
      <ImportantNoticeCard
        :key="session"
        :notice="view"
        :advisor="viewAdvisor"
        :theme="resolvedTheme"
        :reward-note="copy.rewardNote"
        :advisor-role-label="copy.advisor"
        :busy="busy"
        :active="!leaving"
        :ready="ready"
        :session="session"
        :backgrounded="backgrounded"
        :title-id="titleId"
        :act="onAct"
        :avatar-failed="avatarFailed"
        @card-tap="onCardTap"
        @badge-ready="onBadgeReady"
      />
      <view
        class="ind-dismiss"
        role="button"
        tabindex="0"
        @click.stop="onDismiss"
      >
        <text class="ind-dismiss__label">{{ copy.later }}</text>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onScopeDispose, ref, shallowRef, watch } from "vue";
import type { ImportantNotice } from "@/api/important-notice-api";
import ImportantNoticeCard, { type NoticeAdvisorCard } from "@/components/important-notice-card.vue";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { useImportantNoticeDialog } from "@/composables/use-important-notice-dialog";
import { onHide } from "@/composables/use-tab-page-lifecycle";
import { useModalExit } from "@/composables/use-visible-modal";
import { noticeCssVars, resolveNoticeVisual } from "@/lib/important-notice-theme";
import { useTheme } from "@/store/theme";

const props = defineProps<{ active: boolean }>();
const emit = defineEmits<{ (event: "visibility-change", visible: boolean): void }>();
const { snapshot, notice, presented, shown, level, advisor, avatarFailed, copy, busy, act, dismiss } = useImportantNoticeDialog(() => props.active);
const theme = useTheme();
const resolvedTheme = computed(() => theme.resolved);

const uid = getCurrentInstance()?.uid;
const dialogId = `ind-dialog-${uid}`;
const titleId = `ind-title-${uid}`;

const LEAVE_MS = 200;
const view = shallowRef<ImportantNotice | null>(null);
const viewLevel = ref<string | null>(null);
const viewAdvisor = shallowRef<NoticeAdvisorCard | null>(null);
const leaving = ref(false);
const ready = ref(false);
const session = ref(0);
const backgrounded = ref(false);

let leaveTimer: ReturnType<typeof setTimeout> | undefined;
let readyFrame: number | null = null;

function cancelReadyFrame() {
  if (readyFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(readyFrame);
    readyFrame = null;
  }
}

const open = computed(() => ready.value && !!notice.value && notice.value === view.value);

watch(open, (visible, _, onCleanup) => {
  if (!visible) return;
  emit("visibility-change", true);
  onCleanup(() => emit("visibility-change", false));
});

watch([notice, snapshot], ([next, current]) => {
  // A hidden host keeps the mounted snapshot and its frozen frame until actual dismissal.
  if (current && current === view.value && ready.value) {
    if (!next) markBackgrounded();
    return;
  }
  clearTimeout(leaveTimer);
  cancelReadyFrame();
  if (next) {
    leaving.value = false;
    // A new route may take over an already displayed notice. Mount directly at rest.
    backgrounded.value = presented.value;
    ready.value = presented.value;
    session.value += 1;
    view.value = next;
    viewLevel.value = level.value;
    viewAdvisor.value = advisor.value;
  } else if (view.value && ready.value && props.active) {
    leaving.value = true;
    leaveTimer = setTimeout(() => {
      view.value = null;
      viewLevel.value = null;
      viewAdvisor.value = null;
      leaving.value = false;
      ready.value = false;
    }, LEAVE_MS);
  } else {
    view.value = null;
    viewAdvisor.value = null;
    ready.value = false;
  }
}, { immediate: true });

watch(advisor, (next) => {
  if (notice.value) viewAdvisor.value = next;
});

function markBackgrounded() {
  if (ready.value) backgrounded.value = true;
}

onHide(markBackgrounded);
const hasAppHide = typeof uni !== "undefined" && typeof uni.onAppHide === "function";
if (hasAppHide) uni.onAppHide(markBackgrounded);

onScopeDispose(() => {
  clearTimeout(leaveTimer);
  cancelReadyFrame();
  if (hasAppHide && typeof uni.offAppHide === "function") uni.offAppHide(markBackgrounded);
});

function onBadgeReady(forSession: number) {
  const enter = () => {
    readyFrame = null;
    const value = notice.value;
    if (forSession === session.value && value && value === view.value && !ready.value) {
      ready.value = shown(value);
    }
  };
  if (typeof requestAnimationFrame === "function") readyFrame = requestAnimationFrame(enter);
  else enter();
}

const visual = computed(() => resolveNoticeVisual(view.value?.eventKey ?? "FIRST_PURCHASE"));
const paletteStyle = computed(() => noticeCssVars(visual.value.palette));

function onAct() {
  if (open.value) void act();
}
function onDismiss() {
  if (open.value) dismiss();
}

let insideTap = false;
function onCardTap() {
  insideTap = true;
}
function onScrimTap() {
  const inside = insideTap;
  insideTap = false;
  if (!inside && open.value) dismiss();
}

useModalExit(open, LEAVE_MS);
useDialogA11y(open, `#${dialogId}`, () => dismiss(), true, 6, () => document.getElementById(titleId), "modal",
  () => snapshot.value);
</script>

<style src="@/styles/important-notice.css"></style>
