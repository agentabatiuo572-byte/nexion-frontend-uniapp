<!--
  Support hub (ported from Nexion-prototype/app/(main)/me/support/page.tsx).
  Live chat opens the advisor thread directly; the official mailboxes open
  the mail app. Wrapped in <AppChassis active="me">.
-->
<template>
  <AppChassis active="me">
    <view style="padding-bottom: 24px">
      <SubPageHeader back="/pages/me/me" />

      <!-- Channels -->
      <view class="mx-4" :style="cardStyle">
        <view
          v-for="(c, i) in channels"
          :key="c.id"
          class="w-full flex items-center active:opacity-90"
          :style="channelRowStyle(i !== channels.length - 1)"
          role="button"
          tabindex="0"
          :aria-label="c.label"
          @click="onChannel(c)"
          @keydown.enter.prevent="onChannel(c)"
          @keydown.space.prevent="onChannel(c)"
        >
          <NxIconTile :tone="c.tone" size="m"><view style="display: grid" v-html="c.icon" /></NxIconTile>
          <view class="min-w-0" style="flex: 1">
            <text class="block" :style="channelLabelStyle">{{ c.label }}</text>
            <text class="block truncate" :style="channelHintStyle">{{ c.hint }}</text>
          </view>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
        </view>
      </view>

      <!-- Official mailboxes: full address on its own line, never truncated (03 §3.6.1). -->
      <NxSection class="mx-4" :title="w.emailTitle">
        <view :style="cardStyle">
          <view
            v-for="(e, i) in emails"
            :key="e.kind"
            class="w-full flex items-center active:opacity-90"
            :style="channelRowStyle(i !== emails.length - 1)"
            role="link"
            tabindex="0"
            :aria-label="e.label + ' ' + e.address"
            @click="onEmail(e)"
            @keydown.enter.prevent="onEmail(e)"
            @keydown.space.prevent="onEmail(e)"
          >
            <NxIconTile tone="amber" size="m"><view style="display: grid" v-html="MAIL_SVG" /></NxIconTile>
            <view class="min-w-0" style="flex: 1">
              <text class="block" :style="channelLabelStyle">{{ e.label }}</text>
              <text class="block" :style="channelHintStyle">{{ e.address }}</text>
            </view>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--v5-ink-4)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6" /></svg>
          </view>
        </view>
      </NxSection>

      <!-- Pinned -->
      <view class="mx-4" :style="pinnedCardStyle">
        <view class="flex items-center" style="gap: 8px; margin-bottom: 12px">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--v5-warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" /><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></svg>
          <text :style="pinnedTitleStyle">{{ w.pinnedTitle }}</text>
        </view>
        <view style="display: flex; flex-direction: column; gap: 10px">
          <view v-for="(p, i) in pinned" :key="i" class="flex items-start" style="gap: 10px">
            <view :style="pinDotStyle" />
            <text :style="pinTextStyle">{{ p }}</text>
          </view>
        </view>
      </view>
    </view>
  </AppChassis>
</template>

<script setup lang="ts">
import { computed, ref, type CSSProperties } from "vue";
import AppChassis from "@/components/app-chassis.vue";
import SubPageHeader from "@/components/sub-page-header.vue";
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import NxSection from "@/components/ui/nx-section.vue";
import { useT } from "@/i18n/use-t";
import { toast } from "@/store/ui";
import { navTo } from "@/lib/route";
import { useConversations } from "@/store/conversations";
import { advisorChatRoute } from "@/lib/advisor-chat-route";
import { SUPPORT_EMAILS, openSupportEmail, type SupportEmailKind } from "@/lib/external-support-channel";

const t = useT();
const convStore = useConversations();
const w = computed(() => t.value.support);

interface Channel {
  id: string;
  label: string;
  hint: string;
  icon: string;
  tone: "muted" | "teal" | "coral" | "amber";
}

interface EmailRow {
  kind: SupportEmailKind;
  label: string;
  address: string;
}

const CHAT_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z" /></svg>`;
const MAIL_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></svg>`;

const channels = computed<Channel[]>(() => [
  { id: "lc", label: w.value.chLiveChat, hint: w.value.chLiveChatHint, icon: CHAT_SVG, tone: "muted" },
]);
const emails = computed<EmailRow[]>(() => [
  { kind: "support", label: w.value.emailSupport, address: SUPPORT_EMAILS.support },
  { kind: "billing", label: w.value.emailBilling, address: SUPPORT_EMAILS.billing },
  { kind: "official", label: w.value.emailOfficial, address: SUPPORT_EMAILS.official },
]);

const pinned = computed(() => [w.value.pinnedItem1, w.value.pinnedItem2, w.value.pinnedItem3, w.value.pinnedItem4]);

const openingChat = ref(false);
async function openLiveChat() {
  if (openingChat.value) return;
  openingChat.value = true;
  try {
    navTo(await advisorChatRoute(convStore));
  } finally {
    openingChat.value = false;
  }
}

function onChannel(c: Channel) {
  if (c.id === "lc") void openLiveChat();
}

function onEmail(e: EmailRow) {
  if (!openSupportEmail(e.kind)) toast.info(e.label, e.address);
}

// Channels — transparent hairline nav list on the floor (2px optical indent,
// border-top opens the group; per-row hairlines below). No card chrome.
const cardStyle: CSSProperties = {
  marginBottom: "20px",
  padding: "0 2px",
  borderTop: "1px solid var(--v5-border)",
};
function channelRowStyle(notLast: boolean): CSSProperties {
  return {
    gap: "12px",
    padding: "14px 0",
    borderBottom: notLast ? "1px solid color-mix(in srgb, var(--v5-border) 70%, transparent)" : "none",
  };
}
const channelLabelStyle: CSSProperties = {
  fontSize: "13px",
  fontWeight: 600,
  color: "color-mix(in srgb, var(--v5-ink) 90%, transparent)",
};
const channelHintStyle: CSSProperties = { fontSize: "12px", color: "var(--v5-ink-3)", marginTop: "2px" };
// Pinned notes — block on the page floor; the pin-icon header stands in for a
// section label, whitespace above separates it from the channels group.
const pinnedCardStyle: CSSProperties = {
  padding: "0 2px",
};
const pinnedTitleStyle: CSSProperties = {
  fontSize: "13px",
  fontWeight: 600,
  color: "color-mix(in srgb, var(--v5-ink) 90%, transparent)",
};
const pinDotStyle: CSSProperties = {
  marginTop: "5px",
  width: "6px",
  height: "6px",
  borderRadius: "999px",
  background: "var(--v5-warning)",
  flexShrink: 0,
};
const pinTextStyle: CSSProperties = { fontSize: "var(--ui-type-list-subtitle)", color: "var(--v5-ink-2)", lineHeight: 1.6 };
</script>
