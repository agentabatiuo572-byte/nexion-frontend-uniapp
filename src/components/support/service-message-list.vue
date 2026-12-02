<template>
  <view class="service-messages" :class="{ 'notification-feed--failed': failureShown && !rows.length }" :aria-busy="loading">
    <!-- First read with nothing to show yet (03 §3.4): still rows at a loaded row's size where the rows land, so the list does
         not jump when they arrive; no shimmer. Screen readers still hear 加载中. -->
    <view v-if="firstReadDue && !rows.length && !failureShown && !conversations.inboxRead" class="service-skeleton" role="status" aria-live="polite" data-placeholder="service"><text class="nx-sr-only">{{ t.help.loadingMore }}</text>
      <view v-for="n in 3" :key="n" class="service-rowgroup" aria-hidden="true"><view class="service-row"><view class="service-skeleton__avatar" /><view class="service-content"><view class="service-skeleton__line service-skeleton__line--title" /><view class="service-skeleton__line service-skeleton__line--preview" /><view class="service-skeleton__line service-skeleton__line--time" /></view></view></view>
    </view>
    <!-- Same centred shared empty state as the notifications tab; 联系客服 is its neutral glass M entry (03 §3.1). -->
    <EmptyState v-if="!rows.length && !failureShown && (conversations.inboxRead || (!firstReadDue && !failed))" kind="empty-list" :title="t.notifs.serviceEmpty" :desc="t.notifs.serviceEmptyHint"
      :cta-label="advisorEntry ? actions.copy.value.contact : undefined" @cta="go('/pages/support/chat?start=advisor')" />
    <ConversationSwipeRow v-for="row in rows" :key="row.key" class="service-rowgroup" :label="row.title"
      :delete-label="actions.copy.value.delete" :open="actions.openedId.value === row.key"
      :disabled="!conversations.deletionAvailable" :busy="actions.pending.value || conversations.deletingIds[row.id]"
      @update:open="actions.openedId.value = $event ? row.key : ''" @delete="actions.remove(row.id)">
      <view class="service-row" role="button" tabindex="0" :aria-label="row.title + (!unreadUnavailable(row) && row.unread ? ' · ' + fmt(t.notifs.unreadCount, { n: row.unread }) : '')" @click="openRow(row)">
        <view class="service-avatar" :class="'service-avatar--' + row.kind" aria-hidden="true">
          <LiquidGlass :radius="22" />
          <svg v-if="row.kind === 'advisor'" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></svg>
          <svg v-else-if="row.kind === 'support'" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 14v-2a9 9 0 0 1 18 0v2" /><path d="M21 16a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM3 16a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2z" /></svg>
          <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>
        </view>
        <view class="service-content">
          <text class="service-title">{{ row.title }}</text>
          <text class="service-preview">{{ row.preview }}</text>
          <text class="service-time">{{ activityTime(row.ts) }}</text>
        </view>
        <view class="service-meta"><text v-if="unreadUnavailable(row)" class="service-unread-unknown">—</text><view v-else-if="row.unread > 0" class="service-unread"><text>{{ formatUnreadBadge(row.unread) }}</text></view></view>
      </view>
    </ConversationSwipeRow>
    <!-- Nothing to show after a failed first read: one result and the one 重新加载, placed and styled like the
         notifications tab's cold failure (03 §3.4, §3.5.2). A failed refresh with rows stays quiet. -->
    <view v-if="failureShown && !rows.length" class="message-state" role="alert"><text id="service-result" tabindex="-1">{{ readFailureMessage }}</text><view class="nx-card-recovery-action nx-card-recovery-action--quiet" role="button" :tabindex="loading || reloadCooling ? -1 : 0" :aria-disabled="loading || reloadCooling" :aria-busy="loading" :aria-label="t.ui.reload" :aria-describedby="reloadCooling ? (denied ? 'service-result' : 'service-cooling') : undefined" @click="reload" @keydown.enter.prevent="reload" @keydown.space.prevent="reload"><text class="message-state__label">{{ t.ui.reload }}</text><view v-if="loading" class="message-state__spinner" aria-hidden="true" /></view><!-- Inside a 429 window 重新加载 is dimmed with the reason under it; a refusal keeps its result alone (PLAN R4′, R5). --><text v-if="reloadCooling && !denied" id="service-cooling" class="message-state__note">{{ t.ui.refreshFailed }}</text></view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useNow } from "@/composables/use-now";
import LiquidGlass from "@/components/liquid-glass.vue";
import EmptyState from "@/components/empty-state.vue";
import ConversationSwipeRow from './conversation-swipe-row.vue';
import { useConversationDelete } from '@/composables/use-conversation-delete';
import { useConversations } from "@/store/conversations";
import { remoteApiEnabled } from "@/api/runtime";

import { useT } from "@/i18n/use-t";
import { fmt, dateLocale } from "@/i18n/format";
import { formatDisplayDateTime } from "@/lib/display-date";
import { navTo } from "@/lib/route";
import { localizedIdleClose } from "@/lib/support-idle-message";
import { isDefaultLinkBody, linkActionLabel } from "@/lib/support-link-body";
import { formatUnreadBadge } from "@/lib/unread-badge";

const props = defineProps<{ retry: () => Promise<unknown> }>();
const emit = defineEmits<{ (event: "navigate"): void }>();
const conversations = useConversations();
const t = useT();
const actions = useConversationDelete();
type ServiceKind = "advisor" | "support";
type Row = { key: string; id: string; kind: ServiceKind; title: string; preview: string; ts: number; unread: number };
// A count is unknown only when the store has lost unread authority or the row's count is malformed; a transient refresh
// failure keeps the confirmed counts (03 §3.4), like the header and the 服务 tab, which read the same snapshot.
function unreadUnavailable(row: Row) { return !conversations.unreadAvailable || !Number.isSafeInteger(row.unread) || row.unread < 0; }
const loading = computed(() => conversations.loading || conversations.categoryLoading);
// This account's inbox was never read: its first read is running, about to start or waits for the session to be restored,
// so the list holds the first-load placeholder; only a read inbox can be empty (03 §3.4). A failed read shows the failure.
const firstReadDue = computed(() => remoteApiEnabled ? !conversations.inboxRead : loading.value);
const failed = computed(() => !!(conversations.error || conversations.categoryAvailabilityStatus === "failed"));
const readFailureMessage = computed(() => {
  const denial = conversations.inboxDenial || conversations.categoryDenial;
  if (denial === "unknown") return t.value.rewards.readDeniedShort;
  return denial ? t.value.geoPolicyShort[denial] : t.value.conversations.loadUnavailable;
});
// View only: the store clears its error when a re-read starts, so the shown failure is held until a read
// succeeds or rows arrive; while that re-read runs the button is disabled instead of the state flashing away.
const failureShown = ref(false);
// The retained availability is kept when a category refresh fails and is reset to false on account change; starting the
// chat re-reads categories before it creates anything (chat.vue), so the entry stays as long as the snapshot says so.
const advisorEntry = computed(() => !conversations.inboxDenial && !conversations.categoryDenial
  && (conversations.categoryEnabled("advisor")
    || (conversations.categoryAvailabilityStatus === "failed" && conversations.categoryAvailability.advisor === true)));
const denied = computed(() => !!(conversations.inboxDenial || conversations.categoryDenial));
// Neither deadline is reactive, so the clock re-reads them; only a failed source counts, as on the conversation center.
const clock = useNow();
const reloadCooling = computed(() => {
  void clock.value;
  const deadlines = [conversations.error && !conversations.inboxRead ? conversations.inboxRetryNotBefore() : Infinity,
    conversations.categoryAvailabilityStatus === "failed" ? conversations.categoryRetryNotBefore() : Infinity];
  return Math.min(...deadlines) > Date.now();
});
function reload() { if (!loading.value && !reloadCooling.value) void props.retry(); }
// A refusal that empties the list turns it into its result (R4): focus that sat on a removed row or on the page root moves
// to that result instead of being lost (03 §3.5), as on the conversation center; focus on a control still there stays.
watch(denied, (isDenied, was) => {
  if (!isDenied || was || typeof document === "undefined") return;
  const focused = document.activeElement;
  if (focused !== document.body && !(focused instanceof HTMLElement && focused.closest(".service-messages"))) return;
  let tries = 0;
  const land = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== focused) return;
    if (focused !== document.body && focused?.isConnected && active === focused) { if (++tries < 20) setTimeout(land, 50); return; }
    document.getElementById("service-result")?.focus({ preventScroll: true });
  };
  void nextTick(land);
}, { flush: "sync" });
const clean = (text: string) => text.replace(/\*\*/g, "").replace(/\s*\n+\s*/g, " ").trim();
const rows = computed<Row[]>(() => {
  return conversations.humanThreads.map<Row>(c => {
    const last = c.messages[c.messages.length - 1];
    const useLoaded = !!last && last.ts >= c.lastTs;
    // A LINK without text previews as its action; a header alone has no kind and shows like an empty preview (BUG-864).
    const text = useLoaded
      ? last.kind === "IMAGE" && !last.text ? t.value.conversations.image.message
        : last.kind === "LINK" && last.linkTarget && isDefaultLinkBody(last.text)
          ? last.targetAvailability === "AVAILABLE" ? linkActionLabel(last.linkTarget.type, t.value.conversations.recommendation) : ""
          : last.text
      : isDefaultLinkBody(c.lastMessage) ? "" : c.lastMessage;
    const preview = c.lastMessageKind === "IDLE_TIMEOUT_CLOSE" && (!useLoaded || last.sender === "system")
      ? localizedIdleClose(text, t.value.conversations) ?? text : text;
    return { key: c.peerKey, id: c.id, kind: "advisor",
      // A transfer returned to the standby pool keeps owner id standby-pool with the pool's Chinese name (BUG-864).
      title: c.ownerAgentId && c.ownerAgentId !== "standby-pool" ? c.agentName : t.value.conversations.typeAdvisor,
      preview: c.conversationIds.some(id => conversations.typingIds[id]) ? t.value.conversations.agentTyping : clean(preview) || t.value.conversations[c.roleKey],
      ts: Math.max(c.lastTs, last?.ts ?? 0), unread: c.unread };
  }).sort((a, b) => b.ts - a.ts || a.key.localeCompare(b.key));
});
// A confirmed inbox, empty included, is a snapshot: a later failed refresh keeps it on screen (03 §3.4). Only an
// account that has never read its inbox gets the cold failure; reset() on account change clears inboxRead.
watch([failed, loading, () => rows.value.length, () => conversations.inboxRead], ([isFailed, isLoading, count, read]) => {
  if (count || read) failureShown.value = false;
  else if (isFailed) failureShown.value = true;
  else if (!isLoading) failureShown.value = false;
}, { immediate: true });
function activityTime(ts: number) {
  return formatDisplayDateTime(ts, dateLocale());
}
function go(route: string) { emit("navigate"); navTo(route); }
function openRow(row: Row) {
  go(`/pages/support/chat?cid=${encodeURIComponent(row.id)}`);
}
</script>

<style scoped>
.service-messages { padding: 0 16px 16px; font-family: var(--font-v5); }
.service-note { padding: 12px 0; color: var(--v5-ink-3); font-size: var(--ui-type-list-subtitle); line-height: 1.5; }
.service-rowgroup { border-bottom: 1px solid color-mix(in srgb, var(--v5-border) 55%, transparent); }
.service-row { display: flex; align-items: center; gap: 12px; min-height: 88px; box-sizing: border-box; padding: 16px 0; cursor: pointer; }
.service-row:active { opacity: .78; }
.service-row:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: -3px; }
.service-avatar { position: relative; width: 44px; height: 44px; flex-shrink: 0; border-radius: 50%; display: grid; place-items: center; color: var(--v5-ink-2); }
.service-avatar > svg, .service-avatar > .nx-native-svg { position: relative; }
.service-content { flex: 1; min-width: 0; }
.service-title { display: block; color: var(--v5-ink); font-size: var(--ui-type-message-title); line-height: var(--ui-type-message-title-lh); font-weight: 500; overflow-wrap: break-word; }
.service-time { display: block; margin-top: 5px; font-size: var(--ui-type-message-meta); line-height: var(--ui-type-message-meta-lh); color: var(--v5-ink-3); white-space: normal; overflow-wrap: break-word; }
.service-preview { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: break-word; margin-top: 5px; color: var(--v5-ink-3); font-size: var(--ui-type-message-preview); line-height: var(--ui-type-message-preview-lh); }
.service-meta { flex-shrink: 0; align-self: stretch; display: flex; flex-direction: column; align-items: flex-end; justify-content: center; gap: 8px; }
/* Numbered unread badge: one size on every message surface, 18px as in support rows, the support shortcut and order filters (BUG-834). */
.service-unread { flex-shrink: 0; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: var(--v5-radius-full); display: grid; place-items: center; background: var(--ui-unread-badge); color: var(--ui-unread-badge-ink); font-size: 11px; font-weight: 600; line-height: 1; }
/* Unknown unread count: a plain auxiliary — in the badge's place, no amber fill or badge shape (01 §1.2, §1.1). */
.service-unread-unknown { color: var(--v5-ink-3); font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5); }
/* First-read placeholder rows: the loaded row's box (.service-row, 44px avatar) with each text line on its role's line height,
   so a row is as tall as a loaded two-line-preview row in every tier; still neutral bars (03 §3.4, 07). */
.service-skeleton { pointer-events: none; }
.service-skeleton .service-row { cursor: default; }
.service-skeleton__avatar { flex-shrink: 0; width: 44px; height: 44px; border-radius: 50%; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.service-skeleton__line { display: flex; align-items: center; }
.service-skeleton__line::before { content: ""; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.service-skeleton__line--title { height: var(--ui-type-message-title-lh); }
.service-skeleton__line--title::before { width: 40%; }
/* The preview holds two lines (10.1 摘要最多两行), as a sentence-long last message does at 360 and 390. */
.service-skeleton__line--preview { flex-direction: column; justify-content: space-around; align-items: flex-start; height: calc(var(--ui-type-message-preview-lh) * 2); margin-top: 5px; }
.service-skeleton__line--preview::before { width: 72%; }
.service-skeleton__line--preview::after { content: ""; width: 48%; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--v5-ink) 8%, transparent); }
.service-skeleton__line--time { height: var(--ui-type-message-meta-lh); margin-top: 5px; }
.service-skeleton__line--time::before { width: 88px; }
.service-avatar { --v5-liquid-shadow: inset 0 1px 0 var(--v5-border); }
.service-retry { align-self: center; padding: 0; border: 0; background: none; box-shadow: none; }
</style>
