<!--
  Conversation management — horizontal category selection followed by a flat
  list of existing conversations. Tapping a row opens the full-screen chat page.

  Advisor / Support rows come from the conversations store; the retired "ai"
  category the server may still report is never listed. Wrapped in
  <AppChassis active="me">. Bare text in <text> (P-026); stable nx-conv-* selectors.
-->
<template>
  <AppChassis active="me">
    <view class="message-family" style="padding-bottom: 32px">
      <SubPageHeader back="/pages/me/me" :title="t.conversations.title" />

      <view class="nx-conv-center">
        <GlassSegments v-if="typeOptions.length > 1" v-model="selectedType" :options="typeOptions" class="nx-conv-rail" :label="t.conversations.typeGroupLabel">
          <!-- 01 §1.1: a category's unread count is the same amber numbered badge as the rows; an untrusted count is a plain 「—」. -->
          <template #option="{ option }">
            <text class="nx-conv-rail-label">{{ option.label }}</text>
            <text v-if="option.count === '—'" class="nx-conv-unread-unknown">—</text>
            <view v-else-if="option.count !== undefined" class="nx-conv-unread"><text class="nx-conv-unread-t">{{ option.count }}</text></view>
          </template>
        </GlassSegments>

        <!-- Conversation list -->
        <view class="nx-conv-listcol">
          <!-- A new turn opens a composer first. The authenticated user's text is the
               first durable timeline entry; this surface never invents an opening. -->
          <view
            v-if="canStartConversation"
            class="nx-conv-contact family-control active:opacity-80"
            :class="{ 'nx-conv-contact--advisor': selectedType === 'advisor' }"
            role="button"
            tabindex="0"
            :aria-label="contactLabel"
            @click="onStartConversation()"

            @keydown.enter.prevent="onStartConversation()" @keydown.space.prevent="onStartConversation()"
          >
              <LiquidGlass :radius="24" />
            <view class="nx-conv-contact-ico" aria-hidden="true"><view v-html="ADVISOR_ICON" /></view>
            <text class="nx-conv-contact-t">{{ contactLabel }}</text>
          </view>

          <view v-if="showInboxLoading" class="nx-conv-category-loading" role="status" aria-live="polite">
            <text>{{ t.help.loadingMore }}</text>
          </view>
          <!-- The inbox's first read failed and nothing is on screen: the page's one result and its one 重新加载, centred in the
               page body (03 §3.4, §3.5.2, BUG-847 #20). Busy while a read runs; inside a 429 window it is dimmed with the reason
               under it. A refusal keeps its result with no cooldown line, and the title then describes the dimmed button
               (PLAN R4′, R5; 03 §3.1). -->
          <EmptyState
            v-else-if="inboxUnavailable"
            kind="recoverable-error"
            page
            title-id="support-inbox-result"
            :title="inboxFailureMessage"
            :cta-label="t.ui.reload"
            :cta-busy="reloadBusy"
            :cta-disabled="reloadCooling"
            :cta-note="reloadCooling && !inboxDenied ? t.ui.refreshFailed : undefined"
            @cta="retryConversations()"
          />
          <EmptyState
            v-else-if="convStore.categoryAvailabilityStatus === 'ready' && TYPES.length === 0"
            kind="empty-list"
            :title="t.conversations.categoryDisabled"
            compact
          />
          <EmptyState v-else-if="rows.length === 0" kind="empty-list" :title="t.empty.messagesTitle" :desc="emptyHint" compact />
          <ConversationSwipeRow
            v-for="r in rows"
            :key="r.id"
            class="nx-conv-rowgroup" :label="r.name" :delete-label="actions.copy.value.delete"
            :open="actions.openedId.value === r.id" :disabled="!convStore.deletionAvailable"
            :busy="actions.pending.value || convStore.deletingIds[r.id]"
            @update:open="actions.openedId.value = $event ? r.id : ''" @delete="actions.remove(r.id)"
          >
          <view
            class="nx-conv-row active:opacity-80"
            role="button"
            tabindex="0"
            :aria-label="r.name"
            @click="openRow(r)"

            @keydown.enter.prevent="openRow(r)" @keydown.space.prevent="openRow(r)"
          >
            <view class="nx-conv-ava" :style="avaStyle(r.tint)">
              <view v-html="r.avatarIcon" />
            </view>
            <view class="nx-conv-rowmeta">
              <view class="nx-conv-rowtop">
                <text class="nx-conv-rowname">{{ r.name }}</text>
                <text v-if="r.time" class="nx-conv-rowtime">{{ r.time }}</text>
              </view>
              <view class="nx-conv-rowbot">
                <text class="nx-conv-rowprev">{{ r.preview }}</text>
                <text v-if="unreadUnavailable(r)" class="nx-conv-unread-unknown">—</text>
                <view v-else-if="r.unread > 0" class="nx-conv-unread"><text class="nx-conv-unread-t">{{ formatUnreadBadge(r.unread) }}</text></view>
              </view>
            </view>
          </view>
          </ConversationSwipeRow>
        </view>
      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { computed, nextTick, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import AppChassis from "@/components/app-chassis.vue";
import EmptyState from "@/components/empty-state.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import LiquidGlass from "@/components/liquid-glass.vue";
import ConversationSwipeRow from '@/components/support/conversation-swipe-row.vue';
import { useConversationDelete } from '@/composables/use-conversation-delete';
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { localizedIdleClose } from "@/lib/support-idle-message";
import { isDefaultLinkBody, linkActionLabel } from "@/lib/support-link-body";
import { navTo } from "@/lib/route";
import { useConversations } from "@/store/conversations";
import type { Conversation, ConversationType, ConvMessage } from "@/domain/support";
import { remoteApiEnabled } from "@/api/runtime";
import { useApp } from "@/store/app";
import { registerActivePageRefresh } from "@/lib/active-page-refresh";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { formatUnreadBadge } from "@/lib/unread-badge";
import { useNow } from "@/composables/use-now";
import { landFocusOnPage } from "@/composables/use-dialog-a11y";

const t = useT();
const convStore = useConversations();
const app = useApp();
const actions = useConversationDelete();

const selectedType = ref<ConversationType>("advisor");
const inboxVisible = ref(false);
const retrying = ref(false);
let retryGeneration = 0;
function cancelRetry() { retryGeneration++; retrying.value = false; }
watch(() => [app.accountKey, app.accountBindingEpoch], () => {
  cancelRetry();
  // Account binding invalidates in-flight store reads. A visible page must start
  // replacements after the synchronous account-scoped stores have been rebound.
  if (inboxVisible.value && foregroundReadAllowed()) void refreshInbox();
});

// Entering the inbox is a lazy timeout checkpoint (chat entry and session start
// sweep too): stale-active support sessions flip to closed here (real backend
// closes server-side and pushes the status).
async function refreshInbox(): Promise<boolean> {
  if (!inboxVisible.value || !foregroundReadAllowed() || !convStore.readReady()) return true;
  const active = () => inboxVisible.value;
  const tasks: Promise<unknown>[] = [convStore.refresh(active, false, true), convStore.refreshCategories(active, true)];
  if (remoteApiEnabled) tasks.push(convStore.refreshAdvisor());
  await Promise.allSettled(tasks);
  return convStore.recheckDeniedInboxDetails(active);
}

let releaseActiveRefresh = () => {};
onShow(() => {
  inboxVisible.value = true;
  releaseActiveRefresh();
  releaseActiveRefresh = registerActivePageRefresh(async () => {
    const detailsReady = await retryConversations();
    if (detailsReady === false || humanReadFailed.value || convStore.managementDenial) throw new Error("SUPPORT_INBOX_UNAVAILABLE");
  });
});
watch(() => inboxVisible.value && foregroundReadAllowed(), (allowed) => { if (allowed) void refreshInbox(); });
function leaveInbox() {
  inboxVisible.value = false;
  cancelRetry();
  releaseActiveRefresh();
}
onHide(leaveInbox);
onUnmounted(leaveInbox);

async function retryConversations(event?: Event) {
  if (!inboxVisible.value || retrying.value || (event as KeyboardEvent)?.repeat || convStore.loading || convStore.categoryLoading) return;
  const generation = retryGeneration;
  retrying.value = true;
  try {
    return await refreshInbox();
  } finally { if (generation === retryGeneration) retrying.value = false; }
}

const humanConversations = computed(() => convStore.humanThreads);
const humanReadFailed = computed(() => !!(convStore.error || convStore.categoryAvailabilityStatus === "failed"));
const inboxUnavailable = computed(() => humanReadFailed.value && !rows.value.length && !convStore.inboxRead);
const inboxFailureMessage = computed(() => {
  const denial = convStore.inboxDenial || convStore.categoryDenial;
  if (denial === "unknown") return t.value.rewards.readDeniedShort;
  return denial ? t.value.geoPolicyShort[denial] : t.value.conversations.loadUnavailable;
});
const inboxDenied = computed(() => !!(convStore.inboxDenial || convStore.categoryDenial));
const reloadBusy = computed(() => retrying.value || convStore.loading || convStore.categoryLoading);
// Neither deadline is reactive, so the clock re-reads them each second. Only a source that failed counts; 重新加载 is dimmed
// while every failed source is still inside its window (as the orders page's whole-page reload).
const now = useNow();
const reloadCooling = computed(() => {
  void now.value;
  const deadlines = [convStore.error && !convStore.inboxRead ? convStore.inboxRetryNotBefore() : Infinity,
    convStore.categoryAvailabilityStatus === "failed" ? convStore.categoryRetryNotBefore() : Infinity];
  return Math.min(...deadlines) > Date.now();
});
// A refusal that empties the inbox turns the page into its result (R4): focus that sat on a removed row or entry, or on the
// page root, moves to that result instead of being lost (03 §3.5); focus on a control that is still there stays.
watch(inboxDenied, (denied, was) => {
  if (!denied || was || typeof document === "undefined") return;
  const focused = document.activeElement;
  if (focused !== document.body && !(focused instanceof HTMLElement && focused.closest(".nx-conv-listcol"))) return;
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== focused) return;
    if (focused !== document.body && focused?.isConnected && active === focused) { if (++tries < 20) setTimeout(land, 50); return; }
    const result = document.getElementById("support-inbox-result");
    if (result) result.focus({ preventScroll: true }); else if (focused !== document.body) landFocusOnPage();
  };
  void nextTick(land);
}, { flush: "sync" });
const showInboxLoading = computed(() => {
  if (humanReadFailed.value) return false;
  if (convStore.categoryAvailabilityStatus === "ready" && TYPES.value.length === 0) return false;
  return (convStore.categoryAvailabilityStatus === "loading" && TYPES.value.length === 0)
    || (remoteApiEnabled && !convStore.inboxRead && rows.value.length === 0);
});
const currentAdvisorThread = computed(() => convStore.advisor?.currentAdvisorId
  ? humanConversations.value.find(row => row.ownerAgentId === String(convStore.advisor!.currentAdvisorId))
  : undefined);
// A confirmed inbox, empty included, is a snapshot: a later failed refresh keeps the entry, and the retained category
// availability keeps it when only the category read failed (as the message center's service list does, BUG-833 #17).
const canStartConversation = computed(() =>
  !currentAdvisorThread.value
    && (!convStore.error || convStore.inboxRead)
    && (convStore.categoryEnabled("advisor")
      || (convStore.categoryAvailabilityStatus === "failed" && convStore.categoryAvailability.advisor === true)),
);

function onStartConversation() {
  const target = "advisor";
  const ongoing = currentAdvisorThread.value;
  if (ongoing) { navTo("/pages/support/chat?cid=" + encodeURIComponent(ongoing.id)); return; }
  // Same condition as the entry's rendering; the chat page reads the categories again and answers a failure.
  if (!canStartConversation.value) return;
  navTo("/pages/support/chat?start=" + target);
}

// Inline category icons (stroke=currentColor → tinted via container `color`).
const ADVISOR_ICON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4" /><path d="M6 21a6 6 0 0 1 12 0" /></svg>`;

const TYPES = computed<{ key: ConversationType; tint: string; icon: string }[]>(() => {
  const available: { key: ConversationType; tint: string; icon: string }[] = [
    { key: "advisor", tint: "var(--v5-brand)", icon: ADVISOR_ICON },
  ];
  return available.filter(() => convStore.categoryReadable("advisor") || convStore.categoryReadable("support"));
});

watch(TYPES, (available) => {
  if (!available.some((row) => row.key === selectedType.value) && available[0]) selectedType.value = available[0].key;
}, { immediate: true });

interface Row {
  id: string;
  name: string;
  preview: string;
  time: string;
  unread: number;
  /** Agent is typing right now → preview swaps to the live "typing…" hint. */
  typing: boolean;
  tint: string;
  avatarIcon: string;
}
// Unknown only when the store has lost unread authority or the count is malformed; a transient read failure keeps the
// confirmed counts (03 §3.4), as in the message center's service list.
function unreadUnavailable(row: Row) { return !convStore.unreadAvailable || !Number.isSafeInteger(row.unread) || row.unread < 0; }

function typeLabel(key: ConversationType): string {
  const c = t.value.conversations;
  return key === "advisor" ? c.typeAdvisor : c.typeSupport;
}

function typeUnread(key: ConversationType): number {
  return humanConversations.value.reduce((sum, c) => sum + c.unread, 0);
}
function typeUnreadBadge(key: ConversationType) { const count = typeUnread(key); return !convStore.unreadAvailable || !Number.isSafeInteger(count) || count < 0 ? "—" : formatUnreadBadge(count) || undefined; }

// Rail tabs are one roving-tabindex group: arrows move the selection and carry the
// focus ring with it (same idiom as team/leaderboard.vue and team/unilevel.vue).
function selectType(key: ConversationType) {
  selectedType.value = key;
}
function moveType(delta: -1 | 1) {
  const keys = TYPES.value.map((row) => row.key);
  const currentIndex = keys.indexOf(selectedType.value);
  if (currentIndex < 0) return;
  selectedType.value = keys[(currentIndex + delta + keys.length) % keys.length];
  void nextTick(() => {
    if (typeof document === "undefined") return;
    document.querySelector<HTMLElement>(".nx-conv-rail-tab[tabindex='0']")?.focus();
  });
}

function cleanPreview(s: string): string {
  return s.replace(/\*\*/g, "").replace(/\s*\n+\s*/g, " ").trim();
}

function msgText(m: ConvMessage, c: Conversation): string {
  if (m.kind === "IMAGE" && !m.text) return t.value.conversations.image.message;
  if (m.kind === "LINK" && m.linkTarget && isDefaultLinkBody(m.text)) {
    return m.targetAvailability === "AVAILABLE" ? linkActionLabel(m.linkTarget.type, t.value.conversations.recommendation) : "";
  }
  return m.sender === "system" && c.lastMessageKind === "IDLE_TIMEOUT_CLOSE"
    ? localizedIdleClose(m.text, t.value.conversations) ?? m.text : m.text;
}

function isWaitingForAgent(name: string): boolean {
  const normalized = name.trim();
  return !normalized || normalized.toLowerCase() === "unassigned" || normalized === "备勤池" || normalized === "待分配";
}

// The server's waiting names (待分配, 备勤池) are never shown, whatever the status (BUG-864).
function displayAgentName(name: string, status: Conversation["status"]): string {
  if (!isWaitingForAgent(name)) return name.trim();
  return status === "closed" ? t.value.conversations.sessionEnded : t.value.conversations.unassignedAgent;
}

function relTime(ts: number): string {
  const ms = Date.now() - ts;
  const c = t.value.conversations;
  if (ms < 60_000) return c.tJustNow;
  if (ms < 3_600_000) return fmt(c.tMinAgo, { n: Math.floor(ms / 60_000) });
  if (ms < 86_400_000) return fmt(c.tHrAgo, { n: Math.floor(ms / 3_600_000) });
  return fmt(c.tDayAgo, { n: Math.floor(ms / 86_400_000) });
}

const rows = computed<Row[]>(() => {
  const avatarIcon = ADVISOR_ICON;
  return humanConversations.value.map((c) => {
    const last = c.messages.length ? c.messages[c.messages.length - 1] : null;
    const typing = c.conversationIds.some(id => convStore.typingIds[id]);
    // The server excludes SYSTEM rows from detail history, so the closed header
    // can be newer than the last loaded user/agent message.
    const idleClose = c.status === "closed" && c.lastMessageKind === "IDLE_TIMEOUT_CLOSE" && (!last || c.lastTs > last.ts)
      ? localizedIdleClose(c.lastMessage, t.value.conversations) : null;
    // A header alone has no kind: a LINK sent without text shows like an empty preview (BUG-864).
    const latestText = idleClose ?? (last && last.ts >= c.lastTs ? msgText(last, c) : isDefaultLinkBody(c.lastMessage) ? "" : c.lastMessage);
    return {
      id: c.id,
      name: c.ownerAgentId && !isWaitingForAgent(c.agentName) ? c.agentName : remoteApiEnabled && c.type === "advisor" && (c.status === "open" || c.status === "resolved")
        ? convStore.advisorLoading ? t.value.conversations.image.loadingAdvisor
          : convStore.advisorError || !convStore.advisor ? t.value.conversations.image.advisorUnavailable
            : convStore.advisor.assignmentState === "UNBOUND" ? t.value.conversations.image.unassigned
              : convStore.advisor.currentAdvisorName ?? t.value.conversations.image.advisorUnavailable
        : displayAgentName(c.agentName, c.status),
      preview: typing ? t.value.conversations.agentTyping : cleanPreview(latestText) || t.value.conversations[c.roleKey],
      time: relTime(c.lastTs),
      unread: c.unread,
      typing,
      tint: c.avatarTint,
      avatarIcon,
    };
  });
});

const emptyHint = computed(() =>
  convStore.advisor?.assignmentState === "UNBOUND"
    ? t.value.conversations.image.unassignedHint
    :
  t.value.conversations.listEmptyAdvisor,
);
const contactLabel = computed(() => t.value.conversations.contactAdvisor);

function openRow(r: Row) {
  navTo("/pages/support/chat?cid=" + r.id);
}

// ── styles ──
function railItemStyle(key: ConversationType, tint: string): CSSProperties {
  const on = selectedType.value === key;
  return {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "5px",
    minHeight: "64px",
    padding: "10px 4px",
    borderRadius: "14px",
    background: on ? `color-mix(in srgb, ${tint} 12%, transparent)` : "transparent",
  };
}
function avaStyle(tint: string): CSSProperties {
  return {
    width: "44px",
    height: "44px",
    borderRadius: "999px",
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    color: "var(--v5-ink-2)",
    background: "var(--v5-surface-2)",
  };
}

import GlassSegments from "@/components/glass-segments.vue";
const typeOptions = computed(() => TYPES.value.map(type => ({ value: type.key, label: typeLabel(type.key), icon: type.icon, tint: type.tint, count: typeUnreadBadge(type.key), className: "nx-conv-rail-item" })));
useAutoRecovery({
  failed: () => convStore.inboxRetryable && !convStore.loading,
  retry: () => convStore.refresh(() => inboxVisible.value),
  retryNotBefore: convStore.inboxRetryNotBefore,
  pullManagedByPage: true,
});
useAutoRecovery({
  failed: () => convStore.categoryRetryable && !convStore.categoryLoading,
  retry: () => convStore.refreshCategories(() => inboxVisible.value),
  retryNotBefore: convStore.categoryRetryNotBefore,
  pullManagedByPage: true,
});
useAutoRecovery({
  failed: () => convStore.advisorRetryable && !convStore.advisorLoading,
  retry: convStore.refreshAdvisor,
  retryNotBefore: convStore.advisorRetryNotBefore,
  pullManagedByPage: true,
});
</script>

<style scoped>
.nx-conv-rowactions { display: flex; justify-content: flex-end; padding: 0 16px 4px; }
.nx-conv-center {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 16px;
}
.nx-conv-rail { width: 100%; flex-shrink: 0; box-sizing: border-box; }
.nx-conv-rail :deep(.nx-conv-rail-item) { min-height: 44px; }
.nx-conv-rail-ico {
  position: relative;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
}
.nx-conv-rail-dot {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--v5-brand-2);
  border: 1.5px solid var(--v5-bg);
}
/* Same type role as the shared filter labels (10.1 segment); 14px and below stay at 500 or less (01 §1.2). */
.nx-conv-rail-label {
  font-family: var(--font-v5);
  font-size: var(--ui-type-segment);
  font-weight: var(--ui-type-segment-weight);
  line-height: var(--ui-type-segment-lh);
  white-space: nowrap;
}
.nx-conv-listcol {
  flex: 1;
  min-width: 0;
  padding: 4px 0;
}
.nx-conv-contact {
  --contact-tint: var(--v5-tech-cyan);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  margin: 4px 0 12px;
  border-radius: 14px;
  background: transparent;
  color: var(--v5-ink-2);
  width: 100%;
}
.nx-conv-contact--advisor {
  --contact-tint: var(--v5-brand);
}
.nx-conv-contact-ico {
  display: grid;
  place-items: center;
}
.nx-conv-contact-t {
  font-family: var(--font-v5);
  font-size: 13px;
  font-weight: 600;
  color: inherit;
}

.nx-conv-category-loading {
  min-height: 144px;
  display: grid;
  place-items: center;
  font-size: 13px;
  color: var(--v5-ink-3);
}
.nx-conv-refresh-warning {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  margin: 8px 0;
  padding: 0;
  background: transparent;
}
.nx-conv-refresh-warning__text {
  min-width: 0;
  overflow-wrap: break-word;
  font-size: 12px;
  line-height: 1.45;
  color: var(--v5-ink-3);
}
.nx-conv-refresh-warning__retry {
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  white-space: nowrap;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: transparent;
  color: var(--v5-ink-2);
  font: 600 13px/20px var(--font-v5);
}
.nx-conv-listempty {
  padding: 40px 20px;
  text-align: center;
}
.nx-conv-listempty-t {
  font-size: 13px;
  color: var(--v5-ink-3);
  line-height: 1.6;
}
.nx-conv-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 20px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--v5-border) 70%, transparent);
}
.nx-conv-row:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -3px; }
.nx-conv-ava {
  /* supplied inline (tint) */
}
.nx-conv-rowmeta {
  flex: 1;
  min-width: 0;
}
.nx-conv-rowtop {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.nx-conv-rowname {
  font-family: var(--font-v5);
  font-size: var(--ui-type-message-title);
  line-height: var(--ui-type-message-title-lh);
  font-weight: 500;
  color: var(--v5-ink);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nx-conv-rowtime {
  flex-shrink: 0;
  font-size: var(--ui-type-message-meta);
  line-height: var(--ui-type-message-meta-lh);
  color: var(--v5-ink-3);
}
.nx-conv-rowbot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 3px;
}
.nx-conv-rowprev {
  flex: 1;
  min-width: 0;
  font-size: var(--ui-type-message-preview);
  color: var(--v5-ink-3);
  line-height: var(--ui-type-message-preview-lh);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nx-conv-unread {
  flex-shrink: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--ui-unread-badge);
  display: grid;
  place-items: center;
}
/* Unknown unread count: a plain auxiliary — in the badge's place, no badge fill (01 §1.2), as in service-message-list. */
.nx-conv-unread-unknown { flex-shrink: 0; color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* Numbered unread badge: amber with its own ink in both themes (01 §1.1); 600 only at 11px (10.2 未读角标数字). */
.nx-conv-unread-t {
  font-size: 11px;
  font-weight: 600;
  font-family: var(--font-v5);
  color: var(--ui-unread-badge-ink);
  line-height: 1;
}
.nx-conv-retry-state { text-align: center; padding-bottom: 16px; }
.nx-conv-rowtop { flex-wrap: wrap; }
.nx-conv-rowname { overflow-wrap: break-word; white-space: normal; }
</style>

<style src="@/styles/message-family.css"></style>
