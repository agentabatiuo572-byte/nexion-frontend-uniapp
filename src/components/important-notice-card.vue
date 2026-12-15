<!--
  ImportantNoticeCard — single native <view> root owning the noticeView renderjs module
  (orbital canvas engine, title single-line scaling, foil wrap separator, copy scroll cue).
  Keeping renderjs on a native-rooted child component satisfies App-Plus view-layer ownership
  and renderjs-root-gate.
-->
<template>
  <view
    :id="hostId"
    class="ind-card"
    :notice-view="viewConfig"
    :change:notice-view="noticeView.update"
    @click="onCardTap"
  >
    <view class="ind-rim" aria-hidden="true" />

    <!-- Chamber 1: Optical Crest Chamber or Restrained Funds Header -->
    <view class="ind-chamber" :class="{ 'ind-chamber--funds': isFunds }">
      <template v-if="isFunds">
        <view class="ind-topbar" aria-hidden="true">
          <text class="ind-topbar-left">{{ visual.topLeft }}</text>
          <view class="ind-live-tag ind-live-tag--neutral">
            <view class="ind-dot" />
            <text>{{ visual.topRight }}</text>
          </view>
        </view>

        <view class="ind-funds-stage" aria-hidden="true">
          <view class="ind-funds-disc">
            <view class="ind-funds-core">
              <svg v-if="visual.fundsEmblem === 'paused'" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="6.5" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
                <rect x="13.7" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
              </svg>
              <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" stroke-opacity="0.9" />
                <path d="M12 7.5V12l3.2 2" />
              </svg>
            </view>
          </view>
        </view>

        <view class="ind-lockup">
          <view class="ind-lockup-left">
            <text class="ind-kicker ind-kicker--neutral" aria-hidden="true">{{ visual.kicker }}</text>
            <text :id="titleId" class="ind-title" role="heading" aria-level="1" tabindex="-1">{{ notice.title }}</text>
          </view>
        </view>
      </template>

      <template v-else>
        <view class="ind-crest-stage" aria-hidden="true">
          <view class="ind-orbit-slot ind-orbit-slot--back" data-orbit-back />
          <view class="ind-crest-wrap">
            <image
              v-if="badgeSrc && !badgeFailed"
              class="ind-crest-img"
              :src="badgeSrc"
              mode="aspectFit"
              aria-hidden="true"
              @load="onBadgeLoad"
              @error="onBadgeError"
            />
          </view>
          <view class="ind-orbit-slot ind-orbit-slot--front" data-orbit-front />
        </view>
        <view class="ind-glare" aria-hidden="true" />

        <view class="ind-topbar" aria-hidden="true">
          <text class="ind-topbar-left">{{ visual.topLeft }}</text>
          <view class="ind-live-tag">
            <view class="ind-dot" />
            <text>{{ visual.topRight }}</text>
          </view>
        </view>

        <view class="ind-lockup">
          <view class="ind-lockup-left">
            <text class="ind-kicker" aria-hidden="true">{{ visual.kicker }}</text>
            <text :id="titleId" class="ind-title" role="heading" aria-level="1" tabindex="-1">{{ notice.title }}</text>
          </view>
          <view
            v-if="visual.bigGlyph"
            class="ind-glyph"
            :class="{ 'ind-glyph--ord': visual.bigGlyphOrdinal }"
            aria-hidden="true"
          >
            <template v-if="visual.bigGlyphOrdinal">
              <text>{{ DECORATIVE_LABELS.ordinalNum }}</text>
              <text class="ind-glyph-sfx">{{ DECORATIVE_LABELS.ordinalSuffix }}</text>
            </template>
            <text v-else>{{ visual.bigGlyph }}</text>
          </view>
        </view>
      </template>
    </view>

    <!-- Chamber 2: Static Pure-Foil Reward Waist Band (omitted when reward is empty) -->
    <view v-if="notice.reward" class="ind-foil">
      <view class="ind-foil-row">
        <view class="ind-gift" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <defs>
              <linearGradient :id="`indGpTop-${uid}`" x1="5" y1="6" x2="23" y2="15" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFF5D6" />
                <stop offset="100%" stop-color="#D9B76C" />
              </linearGradient>
              <linearGradient :id="`indGpLeft-${uid}`" x1="5" y1="12" x2="14" y2="24" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#CFA959" />
                <stop offset="100%" stop-color="#7D6229" />
              </linearGradient>
              <linearGradient :id="`indGpRight-${uid}`" x1="14" y1="12" x2="23" y2="24" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#F2D998" />
                <stop offset="100%" stop-color="#9A7B38" />
              </linearGradient>
            </defs>
            <path d="M14 2.2 L15 5 L17.8 6 L15 7 L14 9.8 L13 7 L10.2 6 L13 5 Z" :fill="giftStarColor" />
            <path d="M5.5 12.2 L14 16.6 L14 24.8 L5.5 20.2 Z" :fill="`url(#indGpLeft-${uid})`" />
            <path d="M22.5 12.2 L14 16.6 L14 24.8 L22.5 20.2 Z" :fill="`url(#indGpRight-${uid})`" />
            <path d="M14 8.2 L22.8 12.2 L14 16.4 L5.2 12.2 Z" :fill="`url(#indGpTop-${uid})`" />
            <path d="M9.6 10.2 L18.4 14.3 M18.4 10.2 L9.6 14.3" :stroke="giftRibbonColor" stroke-width="1.4" stroke-linecap="round" />
            <path d="M14 16.5 L14 24.7" stroke="#FFF9E6" stroke-width="1.2" stroke-opacity="0.8" />
          </svg>
        </view>
        <view class="ind-foil-text">
          <text class="ind-foil-label">{{ notice.reward }}</text>
          <view v-if="rewardNote" class="ind-foil-sep" aria-hidden="true" />
          <text v-if="rewardNote" class="ind-foil-note">{{ rewardNote }}</text>
        </view>
      </view>
    </view>

    <!-- Chamber 3: Concierge Deck (advisor row + scrollable body/note + primary CTA) -->
    <view
      class="ind-deck"
      :class="{
        'ind-deck--no-foil': !notice.reward,
        'ind-deck--no-advisor': !advisor,
      }"
    >
      <view
        class="ind-advisor-slot"
        :class="{ 'ind-advisor-slot--shown': advisorRevealed && !!advisor }"
        :aria-hidden="!advisor ? 'true' : undefined"
      >
        <view class="ind-advisor-slot__inner">
          <view v-if="advisor" class="ind-advisor">
            <view class="ind-advisor-id">
              <view class="ind-portrait" aria-hidden="true">
                <view class="ind-portrait-ring">
                  <image
                    v-if="advisor.avatarSrc"
                    class="ind-portrait-img"
                    :src="advisor.avatarSrc"
                    mode="aspectFill"
                    aria-hidden="true"
                    @error="onAvatarError"
                  />
                  <image
                    v-else-if="advisor.nameless"
                    class="ind-portrait-img"
                    :src="cartoonAvatarSrc"
                    mode="aspectFill"
                    aria-hidden="true"
                  />
                  <view v-else class="ind-monogram">
                    <view class="ind-monogram-rings">
                      <svg viewBox="0 0 144 144" fill="none" aria-hidden="true">
                        <circle cx="72" cy="72" r="60.5" :stroke="visual.palette.foil" stroke-opacity="0.28" stroke-width="1.2" />
                        <circle cx="72" cy="72" r="52.5" stroke="#FFFFFF" stroke-opacity="0.10" stroke-width="0.9" stroke-dasharray="2 5" />
                        <circle cx="132.5" cy="72" r="1.9" :fill="visual.palette.foil" fill-opacity="0.78" />
                        <circle cx="72" cy="132.5" r="1.9" :fill="visual.palette.foil" fill-opacity="0.78" />
                        <circle cx="11.5" cy="72" r="1.9" :fill="visual.palette.foil" fill-opacity="0.78" />
                        <circle cx="72" cy="11.5" r="1.9" :fill="visual.palette.foil" fill-opacity="0.78" />
                      </svg>
                    </view>
                    <text class="ind-monogram-text">{{ monogramText }}</text>
                  </view>
                </view>
                <view class="ind-live-dot" />
              </view>

              <view class="ind-advisor-text">
                <view class="ind-advisor-name-line" :class="{ 'ind-advisor-name-line--role': !advisor.nameless }">
                  <text class="ind-advisor-name">{{ advisor.name }}</text>
                  <view class="ind-verified" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <circle cx="10" cy="10" r="8.5" fill="currentColor" :fill-opacity="theme === 'light' ? '0.14' : '0.18'" />
                      <path d="M6.6 10.2 L8.9 12.5 L13.6 7.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </view>
                </view>
                <text v-if="!advisor.nameless" class="ind-advisor-role">{{ advisorRoleLabel }}</text>
              </view>
            </view>

            <view class="ind-online" aria-hidden="true">
              <text>{{ DECORATIVE_LABELS.online }}</text>
            </view>
          </view>
        </view>
      </view>

      <view class="ind-copy-wrap" data-scroll-wrap>
        <view class="ind-copy-scroll" data-scroll-body>
          <text class="ind-body" :class="{ 'ind-body--alone': !notice.note }">{{ notice.body }}</text>
          <text v-if="notice.note" class="ind-note">{{ notice.note }}</text>
        </view>
        <view class="ind-copy-fade" aria-hidden="true" />
        <view class="ind-copy-rail" data-scroll-rail aria-hidden="true" />
      </view>

      <!-- Primary button binds directly to act() without awaiting in front -->
      <view
        class="ind-cta"
        :class="{ 'ind-cta--busy': busy }"
        role="button"
        tabindex="0"
        :aria-busy="busy"
        :aria-disabled="busy"
        @click="act"
      >
        <view v-if="!isFunds" class="ind-cta-sheen" aria-hidden="true" />

        <view v-if="busy" class="ind-cta-spinner" aria-hidden="true" />
        <view v-else-if="isImAction" class="ind-cta-ico" aria-hidden="true">
          <svg v-if="imTool === 'WHATSAPP'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.5 11.7a8.5 8.5 0 0 1-12.5 7.5L3.5 20.5l1.4-4.3A8.5 8.5 0 1 1 20.5 11.7Z" />
            <path d="M9.3 8.9c-.2-.5-.5-.5-.8-.5h-.6c-.2 0-.6.1-.9.4-.3.4-1.1 1.1-1.1 2.6s1.1 3 1.3 3.2c.2.2 2.2 3.5 5.4 4.7 2.6 1 3.2.8 3.8.7.6-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.1-.3-.2-.7-.4l-2.1-1c-.3-.1-.5-.2-.8.2-.2.3-.9 1-1.1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.4 0-.6l-.9-2.2Z" stroke-width="1.45" />
          </svg>
          <svg v-else-if="imTool === 'OTHER'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.6 8.6 0 0 1-3.9-.9L3.5 20.5l1.4-4.4A8.4 8.4 0 1 1 21 11.5Z" />
            <path d="M8.5 10.5h7" />
            <path d="M8.5 14h4.5" />
          </svg>
          <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21.2 4.4L2.9 11.4c-.9.35-.86 1.62.06 1.92l4.74 1.54 1.82 5.45c.28.83 1.38.98 1.88.26l2.68-3.82 4.72 3.45c.72.53 1.74.12 1.92-.76l2.58-13.28c.18-.94-.74-1.7-1.6-1.36z" />
            <path d="M7.7 14.86L19.5 6.4" />
          </svg>
        </view>

        <text class="ind-cta-label">{{ notice.buttonLabel }}</text>

        <view v-if="!busy && !isImAction" class="ind-cta-ico" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onScopeDispose, ref, watch } from "vue";
import type { ImportantNotice } from "@/api/important-notice-api";
import {
  advisorCartoonSrc,
  advisorInitials,
  DECORATIVE_LABELS,
  noticeBadgeSrc,
  resolveNoticeVisual,
} from "@/lib/important-notice-theme";
import type { NoticeViewConfig } from "@/lib/important-notice-view";

export interface NoticeAdvisorCard {
  name: string;
  nameless: boolean;
  avatarSrc: string | null;
}

const props = defineProps<{
  notice: ImportantNotice;
  advisor: NoticeAdvisorCard | null;
  theme: "dark" | "light";
  rewardNote: string;
  advisorRoleLabel: string;
  busy: boolean;
  active: boolean;
  ready: boolean;
  session: number;
  backgrounded: boolean;
  titleId: string;
  act: () => void;
  avatarFailed: () => void;
}>();

const emit = defineEmits<{
  (event: "card-tap"): void;
  (event: "badge-ready", session: number): void;
}>();

const uid = getCurrentInstance()!.uid;
const hostId = `ind-card-host-${uid}`;

const visual = computed(() => resolveNoticeVisual(props.notice.eventKey));
const isFunds = computed(() => visual.value.category === "funds");
const isImAction = computed(() => props.notice.action.type === "IM");
const imTool = computed(() => (props.notice.action.type === "IM" ? props.notice.action.imTool : null));

const badgeSrc = computed(() =>
  visual.value.badgeKey ? noticeBadgeSrc(visual.value.badgeKey, props.theme) : "",
);
const cartoonAvatarSrc = computed(() => advisorCartoonSrc(props.theme));
const monogramText = computed(() => (props.advisor ? advisorInitials(props.advisor.name) : ""));

const giftStarColor = computed(() => {
  if (visual.value.tier > 0) {
    return props.theme === "light" ? visual.value.palette.accentLight : visual.value.palette.accent;
  }
  return props.theme === "light" ? "#C29A45" : "#F2D998";
});
const giftRibbonColor = computed(() => (props.theme === "light" ? "#6B4E16" : "#2A2110"));

// Track badge decode / error per session so orbits never appear before the badge, and failed loads never hang.
const badgeFailed = ref(false);
let readyEmittedFor = -1;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

function clearFallbackTimer() {
  if (fallbackTimer !== null) {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
}

function reportReady(session: number) {
  if (session !== props.session || readyEmittedFor === session) return;
  readyEmittedFor = session;
  clearFallbackTimer();
  emit("badge-ready", session);
}

watch(
  () => [props.session, props.notice.eventKey] as const,
  ([session]) => {
    badgeFailed.value = false;
    clearFallbackTimer();
    if (!visual.value.badgeKey) {
      reportReady(session);
      return;
    }
    // Safety ceiling: if an image stalls or silently fails to fire load/error, show dialog anyway.
    fallbackTimer = setTimeout(() => reportReady(session), 1500);
  },
  { immediate: true },
);

watch(
  () => props.theme,
  () => {
    badgeFailed.value = false;
  },
);

function onBadgeLoad() {
  const session = props.session;
  // On H5/WebView, wait one micro-decode when possible so the bitmap is decoded before entrance.
  if (typeof document !== "undefined") {
    const img = document.getElementById(hostId)?.querySelector<HTMLImageElement>(".ind-crest-img img")
      ?? document.getElementById(hostId)?.querySelector<HTMLImageElement>("img.ind-crest-img");
    if (img && typeof img.decode === "function" && img.naturalWidth > 0) {
      void img.decode().catch(() => undefined).finally(() => reportReady(session));
      return;
    }
  }
  reportReady(session);
}

function onBadgeError() {
  badgeFailed.value = true;
  reportReady(props.session);
}

function receiveBadgeReady(session: number) {
  reportReady(session);
}

// Smooth height expansion when advisor info arrives after the card is already visible.
const advisorRevealed = ref(!!props.advisor);
let advisorFrame: number | null = null;
watch(
  () => !!props.advisor,
  (hasAdvisor) => {
    if (advisorFrame !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(advisorFrame);
      advisorFrame = null;
    }
    if (!hasAdvisor) {
      advisorRevealed.value = false;
      return;
    }
    if (!props.ready) {
      advisorRevealed.value = true;
      return;
    }
    advisorRevealed.value = false;
    void nextTick(() => {
      if (typeof requestAnimationFrame === "function") {
        advisorFrame = requestAnimationFrame(() => {
          advisorFrame = null;
          advisorRevealed.value = true;
        });
      } else {
        advisorRevealed.value = true;
      }
    });
  },
  { immediate: true },
);

onScopeDispose(() => {
  clearFallbackTimer();
  if (advisorFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(advisorFrame);
  }
});

function onCardTap() {
  emit("card-tap");
}

function onAvatarError() {
  props.avatarFailed();
}

const viewConfig = computed<NoticeViewConfig>(() => ({
  hostId,
  eventKey: props.notice.eventKey,
  theme: props.theme,
  title: props.notice.title,
  reward: props.notice.reward,
  rewardNote: props.rewardNote,
  body: props.notice.body,
  note: props.notice.note,
  hasAdvisor: !!props.advisor,
  active: props.active,
  ready: props.ready,
  session: props.session,
  backgrounded: props.backgrounded,
}));

// App-Plus resolves renderjs owner.callMethod on the component proxy.
defineOptions({
  methods: {
    onViewBadgeReady(
      this: { $: { exposed: { receiveBadgeReady(session: number): void } | null } },
      session: number,
    ) {
      this.$.exposed?.receiveBadgeReady(session);
    },
  },
});

defineExpose({ receiveBadgeReady });

// uni injects the renderjs module into template scope; vue-tsc does not know it.
declare const noticeView: { update(value: NoticeViewConfig): void };
</script>

<script module="noticeView" lang="renderjs">
import { importantNoticeView } from "@/lib/important-notice-view";
// @ts-expect-error vue-tsc 1.x treats uni's renderjs custom block as a second normal script.
export default importantNoticeView;
</script>
