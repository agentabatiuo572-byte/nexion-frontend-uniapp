<!--
  SupportBubble — the floating shortcut to the dedicated advisor.

  The chassis mounts one shortcut on home/earn/team, above its navigation pill.
  Human support stays available with or without unread replies; the badge counts
  unread advisor / support replies only, and only then does the button glow and
  beat (amber, the unread colour shared with the header message badge). Route gating lives in the chassis; its
  measured navigation height includes the safe area.
-->
<template>
    <view class="nx-support-bubble" :class="{ 'nx-support-bubble--dimmed': dimmed, 'nx-support-bubble--light': theme.resolved === 'light', 'nx-support-bubble--unread': showUnreadBadge }" :style="lift ? { transform: `translateY(-${lift}px)` } : undefined" role="button" :tabindex="dimmed ? -1 : 0" :aria-hidden="dimmed || undefined" :aria-label="t.coreReview.supportHelp" @click="open" @keydown.enter.prevent="!dimmed && open()" @keydown.space.prevent="!dimmed && open()">
      <view class="nx-support-motion">
        <view v-if="showUnreadBadge" class="nx-support-beat" aria-hidden="true" />
        <view class="nx-support-btn">
          <SupportAvatar :size="36" :appearance="theme.resolved" class="nx-support-avatar" />
          <view v-if="showUnreadBadge" :key="totalUnread" class="nx-support-badge"><text class="nx-support-badge-t">{{ unreadLabel }}</text></view>
        </view>
      </view>
    </view>
</template>

<script setup lang="ts">
import { runPassiveTabRead } from "@/lib/passive-tab-read";
import { computed, onMounted, watch } from "vue";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { useApp } from "@/store/app";
import { useConversations } from "@/store/conversations";
import { remoteApiEnabled } from "@/api/runtime";
import { useMessageDrawer } from "@/store/message-drawer";
import { useT } from "@/i18n/use-t";
import SupportAvatar from "./support-avatar.vue";
import { formatUnreadBadge } from "@/lib/unread-badge";
import { useTheme } from "@/store/theme";

// lift: how far the shortcut moves up while the floating payment bar sits under it (bar height + 12, set by the chassis).
const props = defineProps<{ active: boolean; dimmed?: boolean; lift?: number }>();

const t = useT();
const theme = useTheme();
const app = useApp();
const conversations = useConversations();
const messageCenter = useMessageDrawer();

// The floating shortcut retains only unread human advisor/support replies.
// Notification and ticket counts belong to the unified message center.
// Same count as the message entries (the inbox's authoritative rows); no unread signal while that count is unknown (01 §1.2).
const totalUnread = computed(() => messageCenter.humanUnread);
const showUnreadBadge = computed(() => conversations.unreadAvailable && totalUnread.value > 0);
const unreadLabel = computed(() => formatUnreadBadge(totalUnread.value));

// Human support uses the same full-page center as the bell, opening Service.
function open() {
  messageCenter.show("service");
}

let readBinding: number | undefined;
function prefetchInbox() {
  const binding = app.accountBindingEpoch;
  if (!props.active || !foregroundReadAllowed() || !remoteApiEnabled || readBinding === binding || !conversations.readReady()) return;
  readBinding = binding;
  void runPassiveTabRead(
    "conversations",
    () => conversations.refresh(),
    { owner: conversations.scopeInvalidated },
    () => conversations.inboxRead && !conversations.loading && !conversations.error,
  ).catch(() => undefined);
}
onMounted(prefetchInbox);
watch([() => props.active, () => app.accountBindingEpoch, foregroundReadAllowed], prefetchInbox);
</script>

<style scoped>
.nx-support-bubble {
  position: absolute;
  right: 16px;
  bottom: calc(100% + 12px);
  z-index: 1;
  color: var(--v5-ink);
  transition: opacity 150ms, transform 280ms cubic-bezier(.2,.8,.2,1);
  /* Rounded hit area returns transparent corners to the underlying content. */
  border-radius: 999px;
}
.nx-support-bubble--dimmed { opacity: 0; pointer-events: none; }
.nx-support-bubble--dimmed .nx-support-motion,
.nx-support-bubble--dimmed .nx-support-beat { animation-play-state: paused; }
.nx-support-bubble--light .nx-support-btn {
  box-shadow: 0 3px 12px rgba(42, 53, 24, .14), inset 0 0 0 1px #dde4d3;
}
/* Unread: a steady amber glow on the button plus an outward ring every 2s. */
.nx-support-bubble--unread .nx-support-btn {
  box-shadow: 0 0 24px color-mix(in srgb, var(--ui-unread-badge) 30%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--ui-unread-badge) 50%, transparent);
}
.nx-support-bubble--light.nx-support-bubble--unread .nx-support-btn {
  box-shadow: 0 3px 12px rgba(42, 53, 24, .14), 0 0 20px rgba(245, 170, 30, .45), inset 0 0 0 1px color-mix(in srgb, var(--v5-warning) 45%, transparent);
}
.nx-support-bubble--light { --nx-support-beat-from: .6; }
/* The ring scales and fades (transform + opacity only) behind the button. */
.nx-support-beat {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: 999px;
  background: var(--ui-unread-badge);
  opacity: 0;
  pointer-events: none;
  animation: nx-support-beat 2s cubic-bezier(.2, .6, .35, 1) infinite;
}
@keyframes nx-support-beat {
  0% { transform: scale(1); opacity: var(--nx-support-beat-from, .45); }
  70%, 100% { transform: scale(1.58); opacity: 0; }
}
/* The outer hit target's transform is the lift above the payment bar, so the press scales the button inside it;
   idle float belongs to the motion layer between them. */
.nx-support-btn { transition: transform 120ms cubic-bezier(.2,.8,.2,1); }
.nx-support-bubble:active .nx-support-btn {
  transform: scale(.94);
}
.nx-support-btn {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  width: 48px;
  height: 48px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  background: var(--v5-surface);
}
/* Float the avatar and badge together while keeping the outer hit target stationary. */
.nx-support-motion { position: relative; z-index: 1; width: 48px; height: 48px; animation: nx-support-float 3.4s ease-in-out infinite; }
@keyframes nx-support-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
.nx-support-badge {
  position: absolute;
  z-index: 2;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--ui-unread-badge);
  display: grid;
  place-items: center;
  border: 1px solid var(--v5-bg);
  animation: nx-support-unread 420ms cubic-bezier(.2,1.5,.3,1) both;
}
@keyframes nx-support-unread { from { transform: scale(.65); } to { transform: scale(1); } }
.nx-support-badge-t {
  font-size: 12px;
  font-weight: 600;
  font-family: var(--font-v5);
  color: var(--ui-unread-badge-ink);
  line-height: 1;
}
.nx-support-avatar { position: relative; z-index: 1; }
.nx-support-bubble:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) {
  .nx-support-bubble, .nx-support-btn { transition: none; }
  .nx-support-bubble:active .nx-support-btn { transform: none; }
  .nx-support-motion, .nx-support-badge, .nx-support-beat { animation: none; }
}
</style>
