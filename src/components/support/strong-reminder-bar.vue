<!--
  StrongReminderBar — the top bar a collapsed strong reminder leaves until the customer opens it (DS 04 §4.5 顶部悬浮条).
  The bottom pending-payment bar's flat amber family (purchase-payment-dialog .purchase-payment-resume): 56 high, 28
  radius, 16 from each edge, unread-badge fill and ink, the light shadow, system colours in forced-colours mode. The
  32px avatar takes that bar's icon circle; one line 「名字：正文第一行」; 「查看 ›」 in its 「查看进度」 link ink; no close.
  The whole bar is one button (= 「去查看」); its words are hidden from screen readers, which read one sentence instead.
  The chassis places it 8 below the page's own navigation row and gives the content the same 72 (8 + 56 + 8).
-->
<template>
  <view v-if="view" class="srb-outer" :class="{ 'srb-outer--entering': entering, 'srb-outer--leaving': leaving }" :style="{ top: top + 'px' }">
    <view :id="id" class="srb" role="button" tabindex="0" :aria-label="ariaLabel" @click="openConversation" @keydown.enter.prevent="onKey" @keydown.space.prevent="onKey">
      <view :key="`a${swapRun}`" class="srb__avatar" :class="{ 'srb--swap': swapping }" aria-hidden="true">
        <image v-if="photo" class="srb__photo" :src="photo" mode="aspectFill" @error="photoFailed" />
        <SupportAvatar v-else :size="32" :appearance="theme.resolved" />
      </view>
      <view :key="`l${swapRun}`" class="srb__line" :class="{ 'srb--swap': swapping }" aria-hidden="true">
        <text class="srb__name" :class="{ 'srb__name--fallback': !view.senderName }">{{ name }}</text>
        <text class="srb__colon">{{ copy.colon }}</text>
        <text class="srb__text">{{ firstLine }}</text>
      </view>
      <view class="srb__link" aria-hidden="true"><text class="srb__link-t">{{ copy.view }}</text><NxIcon name="chevron-right" /></view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onScopeDispose, ref, watch } from "vue";
import NxIcon from "@/components/ui/nx-icon.vue";
import SupportAvatar from "@/components/support/support-avatar.vue";
import { fmt } from "@/i18n/format";
import { uiLocale } from "@/i18n";
import { strongReminderCopy } from "@/i18n/strong-reminder";
import { useT } from "@/i18n/use-t";
import { useLocaleStore } from "@/store/locale";
import { useStrongReminder, type StrongReminderView } from "@/store/strong-reminder";
import { useTheme } from "@/store/theme";

// show: the chassis' one predicate for the bar and its inset. active: this chassis is the visible page, the only one
// that animates and takes focus.
const props = defineProps<{ show: boolean; top: number; active: boolean }>();
const store = useStrongReminder();
const theme = useTheme();
const t = useT();
const localeStore = useLocaleStore();
const copy = computed(() => strongReminderCopy[uiLocale(localeStore.code)]);
const id = `nx-strong-reminder-bar-${getCurrentInstance()?.uid}`;

const view = ref<StrongReminderView | null>(props.show ? store.reminder : null);
const entering = ref(false);
const leaving = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
let focusTimer: ReturnType<typeof setTimeout> | undefined;
// Focus follows a collapse to the bar (03 §3.5), after the dialog's own focus return.
function focusBar() {
  clearTimeout(focusTimer);
  focusTimer = setTimeout(() => { if (typeof document !== "undefined") document.getElementById(id)?.focus(); }, 120);
}

// Another reminder replaces the avatar and line in place on the visible page: 200ms, out then in, nothing moves (04 §4.5).
// A change that lands mid-swap is shown when the swap ends.
const swapping = ref(false);
const swapRun = ref(0);
let swapTimer: ReturnType<typeof setTimeout> | undefined;
let incoming: StrongReminderView | null = null;
function present(next: StrongReminderView) {
  if (swapping.value) { incoming = next; return; }
  if (!view.value || view.value.messageId === next.messageId || !props.active) { view.value = next; return; }
  incoming = next;
  swapRun.value += 1;
  swapping.value = true;
  swapTimer = setTimeout(() => {
    if (incoming) view.value = incoming;
    incoming = null;
    swapTimer = setTimeout(() => {
      swapping.value = false;
      const late = incoming;
      incoming = null;
      if (late) present(late);
    }, 100);
  }, 100);
}
let collapseTimer: ReturnType<typeof setTimeout> | undefined;
function stopSwap() { clearTimeout(swapTimer); clearTimeout(collapseTimer); swapping.value = false; incoming = null; }

// Drops in only when the dialog collapses into it on the visible page (120ms after, 240ms); a page that opens with the
// bar already there shows it still. A newer reminder's dialog opens over the bar, which keeps its message under the mask
// and swaps to the new one once the dialog collapses. Leaves with a 240ms rise while the page is visible, at once otherwise.
watch(() => [props.show, store.surface] as const, ([show, surface], [wasShown, previousSurface]) => {
  clearTimeout(timer);
  if (show && store.reminder) {
    leaving.value = false;
    if (!wasShown) {
      stopSwap();
      view.value = store.reminder;
      if (previousSurface === "dialog" && props.active) {
        entering.value = true;
        timer = setTimeout(() => { entering.value = false; }, 360);
        focusBar();
      }
    } else if (surface === "bar" && previousSurface === "dialog") {
      // The swap starts with the drop-in's 120ms, once the dialog is on its way into the bar.
      clearTimeout(collapseTimer);
      collapseTimer = setTimeout(() => { if (props.show && store.reminder && store.surface === "bar") present(store.reminder); }, props.active ? 120 : 0);
      if (props.active) focusBar();
    }
  } else if (view.value && props.active) {
    stopSwap();
    entering.value = false;
    leaving.value = true;
    timer = setTimeout(() => { view.value = null; leaving.value = false; }, 240);
  } else {
    stopSwap();
    view.value = null;
  }
});
// A newer reminder while the bar shows on its own (no dialog over it).
watch(() => store.reminder, (reminder) => {
  if (props.show && reminder && store.surface === "bar") present(reminder);
});
watch(() => store.presentationEpoch, () => {
  clearTimeout(timer);
  clearTimeout(focusTimer);
  stopSwap();
  view.value = null;
  entering.value = false;
  leaving.value = false;
}, { flush: "sync" });
onScopeDispose(() => { clearTimeout(timer); clearTimeout(focusTimer); clearTimeout(swapTimer); clearTimeout(collapseTimer); });

// A photo that fails to load falls back to the brand cartoon at the same size; another reminder or photo tries again.
const photoFailedFor = ref("");
const photoKey = (reminder: StrongReminderView) => `${reminder.messageId}\n${reminder.avatarSrc}`;
const photo = computed(() => (view.value?.avatarSrc && photoKey(view.value) !== photoFailedFor.value ? view.value.avatarSrc : null));
function photoFailed() { if (view.value) photoFailedFor.value = photoKey(view.value); }

const name = computed(() => view.value?.senderName ?? t.value.conversations.typeAdvisor);
const firstLine = computed(() => (view.value?.content ?? "").split(/\r?\n/).find(line => line.trim())?.trim() ?? "");
// 「{name}发来的提醒：{first line}。点按打开会话」: zh puts a space after a name ending in a Latin letter or digit; a first
// line already ending in sentence punctuation gets no second full stop, and a trailing colon gives way to the full stop.
const ariaLabel = computed(() => {
  const c = copy.value;
  const zh = c.colon === "：";
  const sender = view.value?.senderName;
  const text = firstLine.value.replace(/\s*[:：]$/, "");
  const end = /[.!?。！？…]$/.test(text) ? "" : zh ? "。" : ".";
  const nameText = sender && zh && /[A-Za-z0-9]$/.test(sender) ? `${sender} ` : sender ?? "";
  return fmt(sender ? c.a11yBar : c.a11yBarNoName, { name: nameText, text, end });
});

function openConversation() {
  if (leaving.value || swapping.value || view.value?.messageId !== store.reminder?.messageId) return;
  store.openConversation();
}
function onKey(event: KeyboardEvent) {
  if (!event.repeat) openConversation();
}
</script>

<style scoped>
.srb-outer { position: absolute; left: 16px; right: 16px; z-index: 60; /* over sticky sub-page headers (50); under headers (100) and every mask */ }
.srb { box-sizing: border-box; height: 56px; display: flex; align-items: center; padding: 0 16px 0 12px; border-radius: var(--v5-radius-2xl); background: var(--ui-unread-badge); color: var(--ui-unread-badge-ink); box-shadow: var(--v5-glass-shadow); cursor: pointer; transition: opacity 100ms; }
.srb:active { opacity: .8; }
.srb:focus-visible { outline: 2px solid var(--ui-unread-badge-ink); outline-offset: 2px; }
.srb__avatar { flex: none; width: 32px; height: 32px; margin-right: 10px; border-radius: 50%; }
/* Same ring as the dialog photo and SupportAvatar (03 §3.5), by theme. */
.srb__photo { display: block; width: 32px; height: 32px; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255, 255, 255, .12), 0 4px 10px rgba(0, 0, 0, .35); }
:global([data-theme="light"] .srb__photo) { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--v5-ink) 8%, transparent), 0 4px 10px rgba(0, 0, 0, .12); }
/* One line: the name takes at most 45% and truncates first; the 「专属客服」 fallback is never cut. */
.srb__line { flex: 1 1 auto; min-width: 0; display: flex; align-items: baseline; margin-right: var(--v5-space-2); font: var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5); }
.srb__name { flex: 0 1 auto; max-width: 45%; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.srb__name--fallback { flex: none; max-width: none; }
.srb__colon { flex: none; font-weight: 400; white-space: pre; }
.srb__text { flex: 1 1 0; min-width: 0; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* The pending-payment bar's 「查看进度」 link: text-link role in the bar ink mixed 68% into the fill, chevron after. */
.srb__link { flex: none; display: flex; align-items: center; gap: 6px; color: color-mix(in srgb, var(--ui-unread-badge-ink) 68%, var(--ui-unread-badge)); font: var(--ui-type-text-link-weight) var(--ui-type-text-link)/var(--ui-type-text-link-lh) var(--font-v5); }
.srb__link-t { white-space: nowrap; }

.srb-outer--entering { animation: srb-drop-in 240ms cubic-bezier(.32, .72, 0, 1) 120ms backwards; }
.srb-outer--leaving { pointer-events: none; animation: srb-rise-out 240ms cubic-bezier(.32, .72, 0, 1) forwards; }
.srb--swap { animation: srb-swap 200ms ease; }
@keyframes srb-drop-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
@keyframes srb-rise-out { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-8px); } }
@keyframes srb-swap { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .srb-outer--entering { animation: srb-fade-in 200ms ease 120ms backwards; }
  .srb-outer--leaving { animation: srb-fade-out 200ms ease forwards; }
  @keyframes srb-fade-in { from { opacity: 0; } to { opacity: 1; } }
  @keyframes srb-fade-out { from { opacity: 1; } to { opacity: 0; } }
}
@media (forced-colors: active) { .srb { background: Canvas; color: CanvasText; outline: 1px solid CanvasText; box-shadow: none; } .srb__link { color: CanvasText; } }
</style>