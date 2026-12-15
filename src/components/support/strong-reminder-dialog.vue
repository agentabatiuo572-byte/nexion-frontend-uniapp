<!--
  StrongReminderDialog — the service reminder a dedicated advisor's strong reminder opens on its own (DS 03 §3.5
  服务提醒弹窗). NxNoticeDialog's panel material, width, radius, padding and fallbacks, with a left-aligned header in
  place of the centred icon and title: 48px avatar, the advisor's name, then 「专属客服 · 时间」. 「稍后」, the mask,
  Esc and back are one exit (collapse to the top bar); 「去查看」 opens the conversation. State and both actions belong
  to the strongReminder store; this component only renders them.
-->
<template>
  <view v-if="view" class="srd-mask" :class="{ 'srd-mask--leaving': leaving }" @click="maskTap">
    <view :id="id" class="nx-glass-sheet srd" :class="{ 'srd--leaving': leaving }" role="dialog" aria-modal="true" aria-labelledby="nx-strong-reminder-name nx-strong-reminder-meta" @click="sheetTap = true">
      <view class="srd__hd">
        <image v-if="photo" class="srd__photo" :src="photo" mode="aspectFill" aria-hidden="true" @error="photoFailed" />
        <SupportAvatar v-else :size="48" :appearance="theme.resolved" aria-hidden="true" />
        <view class="srd__id">
          <text id="nx-strong-reminder-name" class="srd__name" tabindex="-1">{{ view.senderName ?? role }}</text>
          <!-- One line 「角色 · 时间」; where it does not fit, the time moves under the role, both left-aligned and whole.
               Each item carries its separator in a leading slot that the row clips at the start of every line, so a
               wrapped line shows no dot (03 §3.5). -->
          <view id="nx-strong-reminder-meta" class="srd__meta">
            <view class="srd__meta-row">
              <text v-if="view.senderName" class="srd__meta-item">{{ role }}</text>
              <text v-if="timeLabel" class="srd__meta-item">{{ timeLabel }}</text>
            </view>
          </view>
        </view>
      </view>
      <view class="srd__msg"><text class="srd__body">{{ view.content }}</text></view>
      <view class="srd__acts">
        <NxButton :label="copy.go" variant="primary" icon="arrow-right" class="srd__go" @click="store.openConversation()" />
        <NxButton :label="copy.later" variant="text" @click="store.collapse()" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, watchEffect, getCurrentInstance, onScopeDispose, ref, watch } from "vue";
import NxButton from "@/components/ui/nx-button.vue";
import SupportAvatar from "@/components/support/support-avatar.vue";
import { formatConversationTime } from "@/components/support/conversation-time";
import { useModalExit } from "@/composables/use-visible-modal";
import { useDialogA11y } from "@/composables/use-dialog-a11y";
import { parseServerTimestamp } from "@/api/server-time";
import { uiLocale } from "@/i18n";
import { strongReminderCopy } from "@/i18n/strong-reminder";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { useStrongReminder, type StrongReminderView } from "@/store/strong-reminder";
import { usePopupArbiter } from "@/store/popup-arbiter";
import { useTheme } from "@/store/theme";

// active: this chassis is the visible page (a retained page or tab must not stack a second mask or back handler).
const props = defineProps<{ active: boolean }>();
const store = useStrongReminder();
const arbiter = usePopupArbiter();
const theme = useTheme();
const t = useT();
const localeStore = useLocaleStore();
const locale = computed(() => uiLocale(localeStore.code));
const copy = computed(() => strongReminderCopy[locale.value]);
const role = computed(() => t.value.conversations.typeAdvisor);
const id = `nx-strong-reminder-${getCurrentInstance()?.uid}`;

const open = computed(() => props.active && store.surface === "dialog" && store.reminder !== null);
// The panel keeps its last reminder through the 240ms exit, after the store has moved on.
const view = ref<StrongReminderView | null>(null);
const leaving = ref(false);
const LEAVE_MS = 240;
useModalExit(open, LEAVE_MS);
let leaveTimer: ReturnType<typeof setTimeout> | undefined;
watch(open, (isOpen) => {
  clearTimeout(leaveTimer);
  if (isOpen) {
    leaving.value = false;
    view.value = store.reminder;
  } else if (view.value) {
    leaving.value = true;
    leaveTimer = setTimeout(() => { view.value = null; leaving.value = false; }, LEAVE_MS);
  }
}, { immediate: true });
watch(() => store.reminder, (reminder) => { if (open.value && reminder) view.value = reminder; });
watch(() => store.presentationEpoch, () => {
  clearTimeout(leaveTimer);
  view.value = null;
  leaving.value = false;
}, { flush: "sync" });
watchEffect(() => {
  if (open.value && view.value) arbiter.claimStrongReminderVisit();
}, { flush: "post" });
onScopeDispose(() => clearTimeout(leaveTimer));

// A photo that fails to load falls back to the brand cartoon at the same size; another reminder or photo tries again.
const photoFailedFor = ref("");
const photoKey = (reminder: StrongReminderView) => `${reminder.messageId}\n${reminder.avatarSrc}`;
const photo = computed(() => (view.value?.avatarSrc && photoKey(view.value) !== photoFailedFor.value ? view.value.avatarSrc : null));
function photoFailed() { if (view.value) photoFailedFor.value = photoKey(view.value); }

// The conversation page's grouped time label (今天 14:32 / 昨天 21:05 / 星期三 09:15 / full date).
const timeLabel = computed(() => {
  const timestamp = view.value ? parseServerTimestamp(view.value.createdAt) : null;
  return timestamp === null ? "" : formatConversationTime(timestamp, { locale: locale.value, now: Date.now() })?.group ?? "";
});

let sheetTap = false;
function maskTap() {
  const inside = sheetTap;
  sheetTap = false;
  if (!inside && open.value) store.collapse();
}
// Esc, Android back and H5 back take the same exit; focus opens on the name (03 §3.5), Tab stays in the layer.
// The name and role line carry fixed ids so the static a11y gate can resolve aria-labelledby; only the visible page renders
// the dialog, and the first focus is looked up inside this instance.
useDialogA11y(open, `#${id}`, () => store.collapse(), true, 6, () => document.querySelector(`#${id} .srd__name`), "strong-reminder");
</script>

<style scoped>
.srd-mask { position: fixed; inset: 0; z-index: 960; display: flex; align-items: center; justify-content: center; padding: var(--v5-space-6) 23px; box-sizing: border-box; background: var(--v5-bg-color-mask); animation: srd-fade-in 240ms cubic-bezier(.32, .72, 0, 1) backwards; }
.srd { width: 100%; max-width: 344px; max-height: 100%; overflow-y: auto; box-sizing: border-box; display: flex; flex-direction: column; padding: 28px 24px 20px; border-radius: var(--v5-radius-2xl); color: var(--v5-ink); animation: srd-pop-in 260ms cubic-bezier(.32, .72, 0, 1) both; }
.srd-mask--leaving { pointer-events: none; animation: srd-fade-out 200ms cubic-bezier(.32, .72, 0, 1) forwards; }
.srd--leaving { animation: srd-collapse 240ms cubic-bezier(.32, .72, 0, 1) forwards; }
@keyframes srd-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes srd-fade-out { from { opacity: 1; } to { opacity: 0; } }
@keyframes srd-pop-in { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: scale(1); } }
/* Collapse toward the top bar: up, down to 92%, out. */
@keyframes srd-collapse { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-96px) scale(.92); } }
@media (prefers-reduced-motion: reduce) {
  .srd-mask { animation: srd-fade-in 200ms ease backwards; }
  .srd { animation: srd-fade-in 200ms ease both; }
  .srd-mask--leaving { animation: srd-fade-out 200ms ease forwards; }
  .srd--leaving { animation: srd-fade-out 200ms ease forwards; }
}

/* Header: avatar left, two lines beside it, the block centred on the avatar and left-aligned with the message. */
.srd__hd { display: flex; align-items: center; gap: var(--v5-space-3); }
.srd__photo { flex: none; display: block; width: 48px; height: 48px; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .12), 0 4px 10px rgba(0, 0, 0, .35); }
:global([data-theme="light"] .srd__photo) { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--v5-ink) 8%, transparent), 0 4px 10px rgba(0, 0, 0, .12); }
.srd__id { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
.srd__name { display: block; max-width: 100%; font: var(--ui-type-hero-title-weight) var(--ui-type-hero-title)/var(--ui-type-hero-title-lh) var(--font-v5); letter-spacing: -.01em; color: var(--v5-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.srd__name:lang(zh) { letter-spacing: 0; }
.srd__name:focus { outline: none; }
.srd__meta { align-self: stretch; margin-top: var(--v5-space-1); overflow: hidden; }
.srd__meta-row { display: flex; flex-wrap: wrap; margin-left: -16px; }
.srd__meta-item { display: block; font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5); color: var(--v5-ink-3); white-space: nowrap; }
.srd__meta-item::before { content: "·"; content: "·" / ""; display: inline-block; width: 16px; text-align: center; color: var(--v5-ink-4); }

/* Message: an inset block in the card, at most three lines, line breaks kept, long words break. */
.srd__msg { margin-top: var(--v5-space-4); padding: var(--v5-space-3) var(--v5-space-4); border-radius: var(--v5-radius-s); background: var(--v5-surface-2); }
.srd__body { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; font: var(--ui-type-body-weight, 400) var(--ui-type-body)/var(--ui-type-body-lh) var(--font-v5); color: var(--v5-ink-2); white-space: pre-line; overflow-wrap: break-word; text-align: left; }

/* 「去查看」 full width with a 20px arrow; 「稍后」 centred below as a text button (03 §3.5 actions). */
.srd__acts { display: grid; gap: var(--v5-space-3); margin-top: var(--v5-space-6); justify-items: stretch; }
.srd__acts > :last-child { justify-self: center; }
.srd__go :deep(.nx-icon) { width: 20px; height: 20px; }
@media (forced-colors: active) { .srd__msg { border: 1px solid CanvasText; } }
</style>