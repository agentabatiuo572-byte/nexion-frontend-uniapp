<!--
  StreakPowerUps — check-in streak badge cabinet (DS 04「签到页连签徽章」).
  All tiers sit on one continuous streak progress rail inside a single solid
  card. Unlock state derives from current streak vs threshold (or the server
  status); the "activated" decision is durable in the daily-powerup store.
  Activation plays a 1600ms CSS-keyframe ignition in place (300ms crossfade
  under reduced motion) while keeping column geometry frozen until ignitingId
  clears.
-->
<template>
  <view class="spu" :aria-label="w.label" :aria-busy="isLoading ? 'true' : undefined">
    <view class="spu-sh">
      <text class="spu-sh__h">{{ w.label }}</text>
      <text class="spu-meta"><template v-if="factsVisible">{{ streakStatParts.before }}<text class="spu-meta__b">{{ streak }}</text>{{ streakStatParts.after }}</template><template v-else>—</template></text>
    </view>

    <!-- Loading / Error cabinet -->
    <view v-if="!factsVisible" class="spu-cab">
      <view v-if="isLoading" class="spu-cab-h" aria-hidden="true">
        <view class="spu-bone spu-bone--h" />
      </view>
      <view class="spu-shelfbox" aria-hidden="true">
        <view class="spu-shelf spu-shelf--placeholder" :class="isLoading ? 'spu-shelf--load' : 'spu-shelf--err'">
          <view v-for="n in 3" :key="n" class="spu-col spu-col--side">
            <view class="spu-bd"><view class="spu-ghost" :class="{ 'spu-ghost--on': isLoading }" /></view>
            <template v-if="isError">
              <text class="spu-th">—</text>
              <text class="spu-nm spu-nm--muted">—</text>
              <view class="spu-st"><text>—</text></view>
            </template>
            <template v-else>
              <view class="spu-bone spu-bone--th" />
              <view class="spu-bone spu-bone--nm" />
              <view class="spu-st"><view class="spu-bone spu-bone--st" /></view>
            </template>
          </view>
          <view class="spu-edge" />
        </view>
      </view>
      <view class="spu-cab-nolines" />
    </view>

    <!-- Active cabinet (1 or more tiers) -->
    <view v-else-if="powerUps.length > 0" class="spu-cab">
      <view class="spu-cab-h" :class="{ 'spu-cab-h--igniting': ignitingId !== null }">
        <text class="spu-ha" :aria-hidden="ignitingId !== null ? 'true' : undefined">{{ headlineText }}</text>
        <text v-if="ignitedHeadlineText" class="spu-hb" :aria-hidden="ignitingId === null ? 'true' : undefined">{{ ignitedHeadlineText }}</text>
      </view>

      <!-- Single-tier layout: badge on the left, copy + CTA on the right, rail below -->
      <view v-if="soloItem" class="spu-shelfbox">
        <view class="spu-solo" :class="soloItem.colClass" :style="soloItem.colStyle">
          <view class="spu-bd" aria-hidden="true">
            <view v-if="soloItem.showRays" class="spu-rb">
              <svg class="spu-rays" viewBox="-100 -100 200 200" aria-hidden="true">
                <defs>
                  <radialGradient :id="`spu-ray-${soloItem.p.id}`" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
                    <stop offset="0.2" class="spu-ray-stop-1" />
                    <stop offset="0.6" class="spu-ray-stop-2" />
                    <stop offset="1" class="spu-ray-stop-3" />
                  </radialGradient>
                </defs>
                <path :d="RAYS_PATH" :fill="`url(#spu-ray-${soloItem.p.id})`" />
              </svg>
            </view>
            <view class="spu-art" :style="soloItem.artStyle">
              <view v-if="!soloItem.held" class="spu-halo" :class="{ 'spu-breathe': soloItem.live }" />
              <view class="spu-floor" />
              <svg v-if="soloItem.ringed" class="spu-dial" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  v-for="seg in soloItem.dial"
                  :key="seg.i"
                  :class="seg.lit ? 'spu-dial__l' : 'spu-dial__t'"
                  cx="100"
                  cy="100"
                  r="95"
                  :stroke-linecap="seg.cap"
                  :stroke-dasharray="seg.dash"
                  :transform="`rotate(${seg.rotate} 100 100)`"
                />
              </svg>
              <template v-if="soloItem.live">
                <image class="spu-img spu-img-rd" :src="soloItem.readyImg" mode="aspectFit" aria-hidden="true" />
                <image class="spu-img spu-img-on" :src="soloItem.activatedImg" mode="aspectFit" aria-hidden="true" />
                <view class="spu-flash" />
                <view class="spu-ringx spu-ringx--1" />
                <view class="spu-ringx spu-ringx--2" />
                <view
                  v-for="sp in SPARKLES"
                  :key="sp.i"
                  class="spu-sp"
                  :class="[`spu-sp--g${sp.group}`, { 'spu-sp--s': sp.slim }]"
                  :style="sp.style"
                />
                <svg class="spu-charge" viewBox="0 0 200 200" aria-hidden="true">
                  <circle cx="100" cy="100" r="97" fill="none" stroke="var(--spu-hue)" stroke-width="5" stroke-linecap="round" stroke-dasharray="150 460" />
                </svg>
              </template>
              <image v-else class="spu-img" :src="soloItem.staticImg" mode="aspectFit" aria-hidden="true" />
              <view v-if="soloItem.held" class="spu-hold" :class="soloItem.st === 'suspended' ? 'spu-hold--warn' : 'spu-hold--muted'">
                <svg v-if="soloItem.st === 'suspended'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6v12" /><path d="M15 6v12" /></svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              </view>
            </view>
          </view>

          <view class="spu-sx">
            <text class="spu-nm">{{ soloItem.nameText }}</text>
            <text class="spu-th">{{ thresholdText(soloItem.p.threshold) }}</text>
            <view class="spu-st">
              <NxTag v-if="soloItem.st === 'activated'" tone="success" wrap :icon="showActivatedCheck ? 'check' : undefined" :label="w.activated" :aria-label="statusAriaLabel(soloItem.p, w.activated)" />
              <NxTag v-else-if="soloItem.st === 'suspended'" tone="warning" wrap :label="w.suspended" :aria-label="statusAriaLabel(soloItem.p, w.suspended)" />
              <NxTag v-else-if="soloItem.st === 'pending'" tone="unavailable" wrap :label="w.pending" :aria-label="statusAriaLabel(soloItem.p, w.pending)" />
              <view v-else-if="soloItem.live" class="spu-stk2">
                <view class="spu-actw">
                  <view
                    class="spu-actb nx-frosted-button"
                    :class="{ 'spu-actb--busy': soloItem.isBusy }"
                    role="button"
                    tabindex="0"
                    :aria-label="activateAriaLabel(soloItem.p, soloItem.isBusy)"
                    :aria-disabled="soloItem.btnDisabled ? 'true' : 'false'"
                    :aria-busy="soloItem.st === 'claiming' ? 'true' : undefined"
                    @click="handleClaim(soloItem.p)"
                    @keydown.enter.prevent="handleClaim(soloItem.p)"
                    @keydown.space.prevent="handleClaim(soloItem.p)"
                  >
                    <svg v-if="soloItem.isBusy" class="spu-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56" /></svg>
                    <text v-if="!soloItem.isBusy" class="spu-actb__la">{{ w.activate }}</text>
                    <text v-else-if="showBusyLabel" class="spu-actb__lb">{{ w.activating }}</text>
                  </view>
                </view>
                <view class="spu-done" :aria-hidden="soloItem.st !== 'igniting' ? 'true' : undefined">
                  <NxTag tone="success" wrap :icon="showActivatedCheck ? 'check' : undefined" :label="w.activated" :aria-label="statusAriaLabel(soloItem.p, w.activated)" />
                </view>
              </view>
              <view v-else class="spu-left" :class="{ 'spu-left--nx': soloItem.isNext }">
                <svg v-if="!soloItem.isNext" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <text class="spu-left__tx">{{ soloItem.leftParts.before }}<text class="spu-left__n">{{ soloItem.leftParts.n }}</text>{{ soloItem.leftParts.after }}</text>
              </view>
            </view>
          </view>
        </view>

        <view class="spu-solo-edge" aria-hidden="true">
          <view v-viz-inview class="spu-edge spu-edge--solo">
            <view class="spu-lit nx-viz-grow" :style="{ width: railState.litWidth }" />
            <view class="spu-nd" :class="{ 'spu-nd--hit': streak >= soloItem.p.threshold, 'spu-nd--igniting': ignitingId === soloItem.p.id }" :style="{ left: railState.nodes[0] }" />
            <view class="spu-me" :class="{ 'spu-me--zero': streak === 0 }" :style="{ left: railState.markerLeft }">
              <svg class="spu-me__ic" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="FLAME_PATH" /></svg>
              <text class="spu-me__n">{{ streak }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- Multi-tier layout (2–3 fit width, 4+ scroll horizontally) -->
      <scroll-view v-else class="spu-shelfscroll" :scroll-x="layout.isScroll" :scroll-into-view="shelfAnchor" :show-scrollbar="false">
        <view
          class="spu-shelf"
          :class="{ 'spu-shelf--duo': layout.duo, 'spu-shelf--allon': layout.allOn, 'spu-shelf--scroll': layout.isScroll }"
          :style="shelfStyle"
        >
          <view
            v-for="item in tierItems"
            :id="`spu-col-${item.p.id}`"
            :key="item.p.id"
            class="spu-col"
            :class="item.colClass"
            :style="item.colStyle"
          >
            <view class="spu-bd" aria-hidden="true">
              <view v-if="item.showRays" class="spu-rb">
                <svg class="spu-rays" viewBox="-100 -100 200 200" aria-hidden="true">
                  <defs>
                    <radialGradient :id="`spu-ray-${item.p.id}`" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
                      <stop offset="0.2" class="spu-ray-stop-1" />
                      <stop offset="0.6" class="spu-ray-stop-2" />
                      <stop offset="1" class="spu-ray-stop-3" />
                    </radialGradient>
                  </defs>
                  <path :d="RAYS_PATH" :fill="`url(#spu-ray-${item.p.id})`" />
                </svg>
              </view>
              <view class="spu-art" :style="item.artStyle">
                <view v-if="!item.held" class="spu-halo" :class="{ 'spu-breathe': item.live }" />
                <view class="spu-floor" />
                <svg v-if="item.ringed" class="spu-dial" viewBox="0 0 200 200" aria-hidden="true">
                  <circle
                    v-for="seg in item.dial"
                    :key="seg.i"
                    :class="seg.lit ? 'spu-dial__l' : 'spu-dial__t'"
                    cx="100"
                    cy="100"
                    r="95"
                    :stroke-linecap="seg.cap"
                    :stroke-dasharray="seg.dash"
                    :transform="`rotate(${seg.rotate} 100 100)`"
                  />
                </svg>
                <template v-if="item.live">
                  <image class="spu-img spu-img-rd" :src="item.readyImg" mode="aspectFit" aria-hidden="true" />
                  <image class="spu-img spu-img-on" :src="item.activatedImg" mode="aspectFit" aria-hidden="true" />
                  <view class="spu-flash" />
                  <view class="spu-ringx spu-ringx--1" />
                  <view class="spu-ringx spu-ringx--2" />
                  <view
                    v-for="sp in SPARKLES"
                    :key="sp.i"
                    class="spu-sp"
                    :class="[`spu-sp--g${sp.group}`, { 'spu-sp--s': sp.slim }]"
                    :style="sp.style"
                  />
                  <svg class="spu-charge" viewBox="0 0 200 200" aria-hidden="true">
                    <circle cx="100" cy="100" r="97" fill="none" stroke="var(--spu-hue)" stroke-width="5" stroke-linecap="round" stroke-dasharray="150 460" />
                  </svg>
                </template>
                <image v-else class="spu-img" :src="item.staticImg" mode="aspectFit" aria-hidden="true" />
                <view v-if="item.held" class="spu-hold" :class="item.st === 'suspended' ? 'spu-hold--warn' : 'spu-hold--muted'">
                  <svg v-if="item.st === 'suspended'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6v12" /><path d="M15 6v12" /></svg>
                  <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                </view>
              </view>
            </view>

            <text class="spu-th">{{ thresholdText(item.p.threshold) }}</text>
            <text class="spu-nm">{{ item.nameText }}</text>
            <view class="spu-st">
              <NxTag v-if="item.st === 'activated'" tone="success" wrap :icon="showActivatedCheck ? 'check' : undefined" :label="w.activated" :aria-label="statusAriaLabel(item.p, w.activated)" />
              <NxTag v-else-if="item.st === 'suspended'" tone="warning" wrap :label="w.suspended" :aria-label="statusAriaLabel(item.p, w.suspended)" />
              <NxTag v-else-if="item.st === 'pending'" tone="unavailable" wrap :label="w.pending" :aria-label="statusAriaLabel(item.p, w.pending)" />
              <view v-else-if="item.live" class="spu-stk2">
                <view class="spu-actw">
                  <view
                    class="spu-actb nx-frosted-button"
                    :class="{ 'spu-actb--busy': item.isBusy }"
                    role="button"
                    tabindex="0"
                    :aria-label="activateAriaLabel(item.p, item.isBusy)"
                    :aria-disabled="item.btnDisabled ? 'true' : 'false'"
                    :aria-busy="item.st === 'claiming' ? 'true' : undefined"
                    @click="handleClaim(item.p)"
                    @keydown.enter.prevent="handleClaim(item.p)"
                    @keydown.space.prevent="handleClaim(item.p)"
                  >
                    <svg v-if="item.isBusy" class="spu-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56" /></svg>
                    <text v-if="!item.isBusy" class="spu-actb__la">{{ w.activate }}</text>
                    <text v-else-if="showBusyLabel" class="spu-actb__lb">{{ w.activating }}</text>
                  </view>
                </view>
                <view class="spu-done" :aria-hidden="item.st !== 'igniting' ? 'true' : undefined">
                  <NxTag tone="success" wrap :icon="showActivatedCheck ? 'check' : undefined" :label="w.activated" :aria-label="statusAriaLabel(item.p, w.activated)" />
                </view>
              </view>
              <view v-else class="spu-left" :class="{ 'spu-left--nx': item.isNext }">
                <svg v-if="!item.isNext" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <text class="spu-left__tx">{{ item.leftParts.before }}<text class="spu-left__n">{{ item.leftParts.n }}</text>{{ item.leftParts.after }}</text>
              </view>
            </view>
          </view>

          <view v-viz-inview class="spu-edge" aria-hidden="true">
            <view class="spu-lit nx-viz-grow" :style="{ width: railState.litWidth }" />
            <view
              v-for="(item, j) in tierItems"
              :key="`nd-${item.p.id}`"
              class="spu-nd"
              :class="{ 'spu-nd--hit': item.p.threshold <= streak, 'spu-nd--igniting': ignitingId === item.p.id }"
              :style="{ left: railState.nodes[j] }"
            />
            <view class="spu-me" :class="{ 'spu-me--zero': streak === 0 }" :style="{ left: railState.markerLeft }">
              <svg class="spu-me__ic" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="FLAME_PATH" /></svg>
              <text class="spu-me__n">{{ streak }}</text>
            </view>
          </view>
        </view>
      </scroll-view>

      <!-- Bottom explanation lines -->
      <view v-if="infoLines.length > 0" class="spu-lines">
        <view v-for="line in infoLines" :key="line.key" class="spu-ln" :class="`spu-ln--${line.tone}`">
          <svg v-if="line.icon === 'pause'" class="spu-ln__ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6v12" /><path d="M15 6v12" /></svg>
          <svg v-else-if="line.icon === 'clock'" class="spu-ln__ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <svg v-else class="spu-ln__ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" /></svg>
          <text class="spu-ln__tx"><text class="spu-ln__b">{{ line.name }}</text>{{ line.desc }}</text>
        </view>
      </view>
      <view v-else class="spu-cab-nolines" />
    </view>

    <text class="spu-note">{{ w.footer }}</text>
  </view>
</template>

<script setup lang="ts">
import { genesisShowcaseRouteUnavailable, isStakingVisibilityRoute, navTo } from "@/lib/route";
import NxTag from "@/components/ui/nx-tag.vue";
import { computed, nextTick, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import { useT } from "@/i18n/use-t";
import { fmt } from "@/i18n/format";
import { useNexFaucet, type DailyCommand } from "@/store/nex-faucet";
import { useConfig } from "@/store/config";
import { useDailyPowerUp, type StreakPowerUpId } from "@/store/daily-powerup";
import { toast, toastResults } from "@/store/ui";
import { remoteApiEnabled } from "@/api/runtime";
import { canonicalPowerUpTarget } from "@/lib/remote-powerup-target";
import { useQuestTargetAvailability } from "@/composables/use-quest-target-availability";
import { questActionDomain } from "@/lib/quest-business-availability";
import { useGenesisSaleGate } from "@/composables/use-genesis-sale-gate";
import { genesisBlockIsKnownUnavailable } from "@/store/genesis-config";
import { useTheme } from "@/store/theme";
import { useLocaleStore } from "@/store/locale";
import { powerUpEffectText, powerUpNameText } from "@/lib/power-up-copy";
import { streakBadgeImage, type StreakBadgeKind, type StreakBadgeLook } from "@/lib/streak-badge-art";

interface PowerUp {
  id: StreakPowerUpId;
  remoteId?: number;
  threshold: number;
  code: string;
  effectType: string;
  href: string;
  labelText: string;
  descText: string;
  status?: "LOCKED" | "AVAILABLE" | "ACTIVATED";
  /** 服务端下发的可用性;null = 不适用,undefined = 旧服务端未声明。 */
  serverBusinessAvailable?: boolean | null;
}

const props = defineProps<{ factsVisible?: boolean }>();
const t = useT();
const locale = useLocaleStore();
const theme = useTheme();
const resolvedTheme = computed(() => theme.resolved);
// `w` also feeds powerUpNameText, which looks names up by key → type as a string record.
const w = computed(() => t.value.daily.powerUps as unknown as Record<string, string>);
const faucet = useNexFaucet();
const config = useConfig();
const powerUp = useDailyPowerUp();
// The perk waiting for its activation result (in the store, so it outlives this page; a result that never came back
// keeps it waiting until a read shows it), then the same perk while its badge lights up.
const claimingId = computed(() => powerUp.claimingId
  ?? powerUps.value.find((p) => faucet.unresolved.has(`powerUp:${p.remoteId}`))?.id
  ?? null);
const ignitingId = ref<StreakPowerUpId | null>(null);
// Length of the badge-lighting animation; the toast and the jump wait for it.
const IGNITE_MS = 1600;
let pageVisit = 0;
let shown = true;
function leavePage() {
  shown = false;
  pageVisit += 1;
  // A badge that is lighting up is already confirmed, so its lock goes with the animation.
  if (ignitingId.value !== null) powerUp.claimingId = null;
  ignitingId.value = null;
}
onShow(() => { shown = true; tellSettled(); });
onHide(leavePage);
onUnmounted(leavePage);
watch(() => faucet.remotePowerUps, (rows) => {
  if (remoteApiEnabled && rows.length) powerUp.reconcileRemotePowerUps(rows);
}, { immediate: true });
// The page supplies scoped display availability; it never authorizes a claim.
const factsVisible = computed(() => props.factsVisible ?? (!remoteApiEnabled || faucet.remoteReadState === "ready"));
const isError = computed(() => !factsVisible.value && faucet.remoteReadState === "error");
const isLoading = computed(() => !factsVisible.value && faucet.remoteReadState !== "error");

// Local (mock) catalogue mirrors the server seeds: two route badges, the check-in boost, the Genesis entry.
const localPowerUps = computed<PowerUp[]>(() => [
  { id: "royalty_boost", threshold: 7, code: "ROYALTY_BOOST", effectType: "ROUTE_BADGE", href: "/pages/team/team", labelText: w.value.teamGrowthBadge, descText: "" },
  { id: "streak_badge", threshold: 14, code: "STREAK_BADGE", effectType: "ROUTE_BADGE", href: "/pages/me/rewards", labelText: w.value.checkInStreakBadge, descText: "" },
  { id: "checkin_boost", threshold: 30, code: "CHECKIN_BOOST", effectType: "CHECKIN_MULTIPLIER", href: "", labelText: w.value.checkInBoost, descText: powerUpEffectText("CHECKIN_MULTIPLIER", "1.5", locale.code) },
  { id: "genesis_whitelist", threshold: 60, code: "GENESIS_ALLOWLIST", effectType: "ROUTE_BADGE", href: "/pages/genesis/genesis", labelText: w.value.genesisEligibilityEntry, descText: "" },
]);

// Hidden staking also hides perks whose target is a staking page (e.g. STAKING_APY → /wallet/staking).
const powerUps = computed<PowerUp[]>(() => (remoteApiEnabled
  ? (factsVisible.value ? faucet.remotePowerUps : []).map((item) => ({
      id: item.powerUpCode.toLowerCase() as StreakPowerUpId,
      remoteId: item.powerUpId,
      threshold: item.unlockStreakDays,
      code: item.powerUpCode, effectType: item.effectType, href: item.targetPath,
      labelText: powerUpNameText(item.powerUpCode, item.effectType, item.name, w.value), descText: powerUpEffectText(item.effectType, item.effectValue, locale.code),
      status: item.status,
      // 服务端的可用性判定是权威:它读的是各域自己的读模型,比客户端本地推断更准。
      serverBusinessAvailable: item.businessAvailable,
    }))
  : localPowerUps.value).filter((item) => config.isEnabled("stakingVisible")
    || (item.id !== "staking_boost" && !isStakingVisibilityRoute(canonicalPowerUpTarget(item.href) ?? item.href)))
  // The progress rail runs left to right by days, whatever order the console lists the tiers in.
  .sort((a, b) => a.threshold - b.threshold));

const streak = computed(() => faucet.signInStreak);

function isUnlocked(p: PowerUp): boolean {
  return remoteApiEnabled
    ? p.status === "AVAILABLE" || p.status === "ACTIVATED"
    : streak.value >= p.threshold;
}

function isClaimed(id: StreakPowerUpId): boolean {
  if (remoteApiEnabled) return powerUps.value.find((p) => p.id === id)?.status === "ACTIVATED" || powerUp.hasClaimed(id);
  return powerUp.hasClaimed(id);
}

// BUG 195:连签增益指向的业务整体停用时,不再承诺「激活后可用」。
// 判据复用任务面那套**唯一读数入口**(与周任务报警器同源):质押走 useStaking 的远程
// 方案快照,Genesis 走销售闸 —— 不在这里另写一份开关判断。
// 🔴 与任务面同一原则:「还不知道」不算停用(false),不能把一次网络抖动说成业务关闭。
const availability = useQuestTargetAvailability();
const genesisGate = useGenesisSaleGate();
// 主售与二级在闸上不是同一档:二级卖的是别人手里的存量,主售售罄不妨碍转让。
// 所以两档各用各的判据,而不是共用「创世关了」这一个结论。
const genesisPrimaryClosed = computed(() => genesisBlockIsKnownUnavailable(genesisGate.block.value));
const genesisSecondaryClosed = computed(() => genesisBlockIsKnownUnavailable(genesisGate.secondaryBlock.value));
function isBusinessSuspended(p: PowerUp): boolean {
  if (genesisShowcaseRouteUnavailable(canonicalPowerUpTarget(p.href) ?? p.href)) return true;
  // 服务端三态字段优先：null 是未知，只有旧服务端未返回字段时才回退本地判据。
  if (p.serverBusinessAvailable !== undefined) return p.serverBusinessAvailable === false;
  // 未声明(旧服务端)时才退回客户端判据,且同样遵守「不知道就别说」。
  switch (questActionDomain(p.href)) {
    case "staking": return availability.value.stakingClosed;
    case "genesis-primary": return genesisPrimaryClosed.value;
    case "genesis-secondary": return genesisSecondaryClosed.value;
    default: return false;
  }
}
function isManagedBusiness(p: PowerUp): boolean {
  return remoteApiEnabled && (p.href === "/wallet/staking" || p.href === "/market/genesis");
}
function isBusinessPending(p: PowerUp): boolean {
  return isManagedBusiness(p) && p.serverBusinessAvailable == null;
}
function isBusinessReady(p: PowerUp): boolean {
  return !isBusinessSuspended(p) && !isBusinessPending(p);
}

const streakStatParts = computed(() => {
  const [before, after = ""] = w.value.streakStat.split("{n}");
  return { before, after };
});
function thresholdText(n: number): string {
  return fmt(w.value.threshold, { n });
}
function daysLeftParts(threshold: number): { before: string; n: number; after: string } {
  const n = Math.max(0, threshold - streak.value);
  const [before, after = ""] = w.value.daysToUnlock.split("{n}");
  return { before, n, after };
}

type PerkState = "locked" | "ready" | "claiming" | "igniting" | "activated" | "suspended" | "pending";
// The stores flip to ACTIVATED as soon as the receipt arrives, so the two transient states come first.
function perkState(p: PowerUp): PerkState {
  if (ignitingId.value === p.id) return "igniting";
  if (claimingId.value === p.id) return "claiming";
  if (isClaimed(p.id)) return "activated";
  if (isBusinessSuspended(p)) return "suspended";
  if (isBusinessPending(p)) return "pending";
  return isUnlocked(p) ? "ready" : "locked";
}

async function handleClaim(p: PowerUp) {
  if (remoteApiEnabled && faucet.remoteReadState !== "ready") return;
  if (!isBusinessReady(p) || claimingId.value || isClaimed(p.id)) return;
  const accountScope = captureAccountScope();
  const visit = pageVisit;
  powerUp.claimingId = p.id;
  try {
    if (remoteApiEnabled) {
      const result = await powerUp.claimRemote(p.id, p.remoteId);
      if (!isCurrentAccountScope(accountScope)) return;
      if (result.outcome === "activated") {
        // Apply the authoritative activation receipt immediately so a transient
        // points/state failure never reverts the UI back to "Activate".
        faucet.applyActivatedPowerUp(result.powerUpId, result.powerUpCode);
        // The receipt is the result: the toast and the jump do not wait for this read.
        void faucet.refreshRemote();
      } else {
        // Unknown receipt: keep the original idempotency key and pending-verification
        // state, then read back; if that fails too, the page's read recovery settles it.
        const outcome = result.outcome === "unknown"
          ? await faucet.readBackCommand({ kind: "powerUp", id: result.powerUpId }, result.cause) : "refused";
        if (visit !== pageVisit || !isCurrentAccountScope(accountScope)) return;
        if (outcome !== "done") {
          // Unknown: the badge stays 激活中 until a read shows the result.
          if (outcome === "refused") toast.error(w.value.activateFailed);
          return;
        }
      }
    } else if (!powerUp.claim(p.id).ok) {
      // 这一档增益在别处已经激活过,store 已把最新领取态刷回来 —— 说清楚,别让用户点了没反应。
      toast.warn(t.value.errors.staleTitle, t.value.errors.staleMsg);
      return;
    }
    if (visit !== pageVisit) return;
    ignitingId.value = p.id;
    await new Promise<void>((resolve) => { setTimeout(resolve, IGNITE_MS); });
    // Leaving the page or switching accounts cancels the toast and the jump.
    if (visit !== pageVisit || !isCurrentAccountScope(accountScope)) return;
    toast.success(fmt(w.value.toastTitle, { name: p.labelText }));
    // The check-in boost has no destination and stays on this page.
    const target = remoteApiEnabled ? canonicalPowerUpTarget(p.href) : p.href;
    if (target) navTo(target);
  } finally {
    // Only this activation's own marks: after leaving and coming back another one may be running.
    if (isCurrentAccountScope(accountScope) && powerUp.claimingId === p.id) powerUp.claimingId = null;
    if (ignitingId.value === p.id) ignitingId.value = null;
  }
}
// A later read showed the result (perhaps while this page was away): tell it once, without the animation or the jump.
function tellSettled() {
  if (!shown) return;
  const perkOf = (command: DailyCommand) => command.kind === "powerUp" ? powerUps.value.find((p) => p.remoteId === command.id) : undefined;
  toastResults(faucet.takeSettled((command) => !!perkOf(command)).map(({ command, done }) => ({ done,
    title: done ? fmt(w.value.toastTitle, { name: perkOf(command)!.labelText }) : w.value.activateFailed })));
}
watch(() => [faucet.settledCommands, powerUps.value], tellSettled, { immediate: true });

// Icon and artwork kind follow the server code: team / streak badge / check-in boost / Genesis; anything else is generic.
function perkKind(p: PowerUp): StreakBadgeKind {
  const code = p.code.toUpperCase();
  if (code === "ROYALTY_BOOST") return "team";
  if (code === "STREAK_BADGE") return "streak";
  if (p.effectType === "CHECKIN_MULTIPLIER" || code.includes("CHECKIN")) return "boost";
  if (code === "GENESIS_ALLOWLIST") return "genesis";
  return "other";
}

// Per-badge artwork palette and baseline ratios (DS 04「签到页连签徽章」 + approved prototype).
const BADGE_HUE: Record<StreakBadgeKind, string> = {
  team: "#4FA8FF",
  streak: "#FF7A3D",
  boost: "#FFC93A",
  genesis: "#FF6FAE",
  other: "#2DD4BF",
};
const BADGE_HOT: Record<StreakBadgeKind, string> = {
  team: "#E6F3FF",
  streak: "#FFF0DC",
  boost: "#FFFBE4",
  genesis: "#FFE9F3",
  other: "#E2FFFA",
};
const BADGE_BASE_ON: Record<StreakBadgeKind, number> = {
  team: 0.87,
  streak: 0.935,
  boost: 0.907,
  genesis: 0.898,
  other: 0.87,
};
const BADGE_BASE_READY: Record<StreakBadgeKind, number> = {
  team: 0.862,
  streak: 0.91,
  boost: 0.925,
  genesis: 0.92,
  other: 0.885,
};
const FLAME_PATH = "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z";
const RAYS_PATH = (() => {
  let d = "";
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.08;
    const hw = i % 2 ? 0.05 : 0.105;
    d += `M0 0L${(Math.cos(a - hw) * 100).toFixed(1)} ${(Math.sin(a - hw) * 100).toFixed(1)}L${(Math.cos(a + hw) * 100).toFixed(1)} ${(Math.sin(a + hw) * 100).toFixed(1)}Z`;
  }
  return d;
})();
const SPARKLE_COLORS = ["var(--spu-hue)", "var(--v5-warning)", "var(--spu-hot)"] as const;
const SPARKLES = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2 + 0.2 + (i % 3) * 0.12;
  const dist = [104, 126, 88, 140][i % 4];
  const x = Math.round(Math.cos(a) * dist);
  const y = Math.round(Math.sin(a) * dist * 0.86 - 8);
  const rot = (i * 47) % 180;
  return {
    i,
    slim: i % 3 === 1,
    group: i % 4,
    style: {
      "--sx": `${x}px`,
      "--sy": `${y}px`,
      "--sr": `${rot}deg`,
      "--sc": SPARKLE_COLORS[i % 3],
    } as CSSProperties,
  };
});

interface DialSegment {
  i: number;
  lit: boolean;
  dash: string;
  cap: "round" | "butt";
  rotate: string;
}
function dialSegments(threshold: number, currentStreak: number): DialSegment[] {
  const n = Math.max(1, threshold);
  const lit = Math.min(Math.max(0, currentStreak), n);
  const r = 95;
  const c = 2 * Math.PI * r;
  const step = 360 / n;
  const gapMax = n <= 7 ? 11 : 9;
  const gap = n <= 14 ? gapMax : step * 0.3;
  const arc = ((step - gap) / 360) * c;
  const cap: "round" | "butt" = n <= 14 ? "round" : "butt";
  const dash = `${arc.toFixed(2)} ${(c - arc).toFixed(2)}`;
  const out: DialSegment[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      i,
      lit: i < lit,
      dash,
      cap,
      rotate: (-90 + gap / 2 + i * step).toFixed(2),
    });
  }
  return out;
}

function isLiveState(st: PerkState): boolean {
  return st === "ready" || st === "claiming" || st === "igniting";
}

// Pure presentation layout derived from perkState(); claiming & igniting stay in the live bucket
// so column sizes, order and rail positions stay frozen until ignitingId clears.
const layout = computed(() => {
  const list = powerUps.value;
  const entries = list.map((p) => ({ p, st: perkState(p), kind: perkKind(p) }));
  const firstLive = entries.find((e) => isLiveState(e.st));
  const firstLocked = entries.find((e) => e.st === "locked");
  const allOn = entries.length > 0 && entries.every((e) => e.st === "activated");
  const liveCount = entries.filter((e) => isLiveState(e.st)).length;
  const duo = liveCount > 1;
  const focusId = firstLive ? firstLive.p.id : firstLocked ? firstLocked.p.id : null;
  const crownIndex = (entries.length - 1) >> 1;
  const crownId = allOn && entries.length > 0 ? entries[crownIndex].p.id : null;
  const isScroll = entries.length > 3;
  // A scrolling shelf gives the focus column a little less, so the next tier still peeks in at 360.
  const focusWeight = isScroll ? 1.3 : 1.4;
  const weights = entries.map((e) => (allOn ? 1 : duo ? (isLiveState(e.st) ? 1.3 : 0.9) : e.p.id === focusId ? focusWeight : 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const hScale = allOn ? 0.8 : firstLive ? 1 : firstLocked ? 0.9 : 0.72;
  const centerFractions: number[] = [];
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    centerFractions.push((acc + weights[i] / 2) / totalWeight);
    acc += weights[i];
  }
  return { entries, firstLive, firstLocked, allOn, duo, focusId, crownId, weights, totalWeight, hScale, isScroll, centerFractions };
});

const showActivatedCheck = computed(() => w.value.activated.length <= 4);
// The busy button keeps its width, so a long label gives way to the spinner alone (the spoken name stays).
const showBusyLabel = computed(() => w.value.activating.length <= 4);

const headlineText = computed(() => {
  const { entries, firstLocked, allOn } = layout.value;
  const activeId = claimingId.value ?? ignitingId.value;
  if (activeId) {
    const active = entries.find((e) => e.p.id === activeId);
    if (active) return fmt(w.value.activatingName, { name: active.p.labelText });
  }
  const readyEntries = entries.filter((e) => e.st === "ready");
  if (readyEntries.length >= 2) return fmt(w.value.readyMany, { n: readyEntries.length });
  if (readyEntries.length === 1) return fmt(w.value.footerReady, { name: readyEntries[0].p.labelText });
  if (firstLocked) {
    const days = Math.max(0, firstLocked.p.threshold - streak.value);
    return days === 1
      ? fmt(w.value.footerNextOne, { name: firstLocked.p.labelText })
      : fmt(w.value.footerNext, { days, name: firstLocked.p.labelText });
  }
  if (allOn && entries.length === 1) return fmt(w.value.toastTitle, { name: entries[0].p.labelText });
  if (allOn) return fmt(w.value.footerAll, { n: entries.length });
  return w.value.footerWait;
});

const ignitedHeadlineText = computed(() => {
  if (!ignitingId.value) return "";
  const active = powerUps.value.find((p) => p.id === ignitingId.value);
  return active ? fmt(w.value.toastTitle, { name: active.labelText }) : "";
});

const shelfStyle = computed<CSSProperties>(() => {
  const { weights, totalWeight, hScale, isScroll } = layout.value;
  const style: CSSProperties = {
    "--spu-h-scale": String(hScale),
    gridTemplateColumns: weights.map((v) => `${v}fr`).join(" "),
  };
  if (isScroll) {
    // The next tier peeks in from the edge; a side column never gets narrower than a six-character name.
    style.width = `max(calc(${((totalWeight / 3.64) * 100).toFixed(2)}% + 30px), ${(totalWeight * 91 + 30).toFixed(1)}px)`;
  }
  return style;
});

// A tier that can be activated past the third column starts off screen: bring it in, its left neighbour first.
const shelfAnchor = ref("");
watch(() => {
  const live = layout.value.entries.findIndex((e) => isLiveState(e.st));
  return live > 2 ? layout.value.entries[live - 1].p.id : "";
}, (id) => { if (id) void nextTick(() => { shelfAnchor.value = `spu-col-${id}`; }); }, { immediate: true });

const tierItems = computed(() => {
  const { entries, firstLive, firstLocked, allOn, duo, focusId, crownId } = layout.value;
  const th = resolvedTheme.value;
  const s = streak.value;
  const anyClaiming = claimingId.value !== null;
  const remoteNotReady = remoteApiEnabled && faucet.remoteReadState !== "ready";
  return entries.map(({ p, st, kind }) => {
    const live = isLiveState(st);
    const held = st === "suspended" || st === "pending";
    const big = duo ? live : p.id === focusId || allOn;
    const focus = !allOn && big;
    const lockFocus = !duo && big && !allOn && !firstLive;
    const crown = p.id === crownId;
    const isNext = !!firstLocked && p.id === firstLocked.p.id;
    const reach = s >= p.threshold;
    const pic: StreakBadgeLook = st === "activated" ? "activated" : live || (held && reach) ? "ready" : "locked";
    const ringed = focus && pic === "locked" && !held;
    const base = ringed ? 1.0 : (pic === "ready" ? BADGE_BASE_READY[kind] : BADGE_BASE_ON[kind]);
    const sz = allOn
      ? "calc(var(--spu-foc) * 0.7)"
      : lockFocus
        ? "calc(var(--spu-foc) * 0.79)"
        : duo
          ? live
            ? "calc(var(--spu-foc) * 0.86)"
            : "calc(var(--spu-side) * 0.94)"
          : big
            ? "var(--spu-foc)"
            : "var(--spu-side)";
    const isBusy = st === "claiming" || st === "igniting";
    const btnDisabled = anyClaiming || remoteNotReady;
    const isIgniting = st === "igniting";
    const isPeerIgniting = ignitingId.value !== null && ignitingId.value !== p.id && entries.length > 1;
    return {
      p,
      // A non-breaking hyphen keeps "check-in" on one line in a narrow column.
      nameText: p.labelText.replace(/-/g, "\u2011"),
      st,
      kind,
      live,
      held,
      ringed,
      isNext,
      isBusy,
      btnDisabled,
      showRays: (live && focus) || crown,
      dial: ringed ? dialSegments(p.threshold, s) : [],
      readyImg: live ? streakBadgeImage(kind, "ready", th) : "",
      activatedImg: live ? streakBadgeImage(kind, "activated", th) : "",
      staticImg: live ? "" : streakBadgeImage(kind, pic, th),
      leftParts: daysLeftParts(p.threshold),
      colClass: {
        "spu-col--focus": focus,
        "spu-col--side": !focus,
        "spu-col--locked": st === "locked",
        "spu-col--held": held,
        "spu-col--claiming": st === "claiming",
        "spu-col--igniting": isIgniting,
        "spu-col--peer-igniting": isPeerIgniting,
      },
      colStyle: {
        "--spu-sz": sz,
        "--spu-hue": BADGE_HUE[kind],
        "--spu-hot": BADGE_HOT[kind],
      } as CSSProperties,
      artStyle: {
        "--spu-b": String(base),
        "--spu-bo": String(BADGE_BASE_ON[kind]),
      } as CSSProperties,
    };
  });
});

const soloItem = computed(() => (tierItems.value.length === 1 ? tierItems.value[0] : null));

// Pure CSS percentage + calc/min/max rail geometry (no DOM measurement).
const railState = computed(() => {
  const { entries, isScroll, centerFractions } = layout.value;
  const s = streak.value;
  if (entries.length === 0) return { nodes: [] as string[], markerLeft: "23px", litWidth: "0px" };
  if (entries.length === 1) {
    const th = entries[0].p.threshold;
    const reached = s >= th;
    const pct = th > 0 ? Math.max(0, Math.min(1, s / th)) * 72 : 0;
    const markerLeft = reached
      ? "min(calc(100% - 28px), calc(72% + 34px))"
      : `max(26px, ${pct.toFixed(3)}%)`;
    return {
      nodes: ["72%"],
      markerLeft,
      litWidth: s > 0 ? markerLeft : "0px",
    };
  }
  const pos = (f: number) =>
    isScroll
      ? `calc(6px + (100% - 30px) * ${f.toFixed(5)})`
      : `${(f * 100).toFixed(3)}%`;
  const nodes = centerFractions.map((f) => pos(f));
  const nextIdx = entries.findIndex((e) => e.p.threshold > s);
  let markerLeft: string;
  if (nextIdx < 0) {
    const lastPos = nodes[nodes.length - 1];
    const maxEdge = isScroll ? "calc(100% - 52px)" : "calc(100% - 28px)";
    markerLeft = `min(${maxEdge}, calc(${lastPos} + 36px))`;
  } else if (nextIdx === 0) {
    const fB = centerFractions[0];
    const d1 = entries[0].p.threshold;
    const ratio = d1 > 0 ? Math.max(0, Math.min(1, s / d1)) : 0;
    const fX = fB * ratio;
    markerLeft = `max(23px, min(${pos(fX)}, calc(${pos(fB)} - 33px)))`;
  } else {
    const fA = centerFractions[nextIdx - 1];
    const fB = centerFractions[nextIdx];
    const d0 = entries[nextIdx - 1].p.threshold;
    const d1 = entries[nextIdx].p.threshold;
    const ratio = d1 > d0 ? Math.max(0, Math.min(1, (s - d0) / (d1 - d0))) : 0;
    const fX = fA + (fB - fA) * ratio;
    const minFromA = s === d0 ? pos(fA) : `calc(${pos(fA)} + 35px)`;
    markerLeft = `max(23px, ${minFromA}, min(${pos(fX)}, calc(${pos(fB)} - 33px)))`;
  }
  return {
    nodes,
    markerLeft,
    litWidth: s > 0 ? markerLeft : "0px",
  };
});

interface InfoLine {
  key: string;
  icon: "pause" | "clock" | "bolt";
  tone: "warn" | "muted";
  name: string;
  desc: string;
}
const infoLines = computed<InfoLine[]>(() => {
  const out: InfoLine[] = [];
  for (const { p, st } of layout.value.entries) {
    if (st === "suspended") {
      out.push({ key: `${p.id}:susp`, icon: "pause", tone: "warn", name: p.labelText, desc: w.value.suspendedDesc });
    } else if (st === "pending") {
      out.push({ key: `${p.id}:pend`, icon: "clock", tone: "muted", name: p.labelText, desc: w.value.pendingDesc });
    } else if (p.descText) {
      out.push({ key: `${p.id}:desc`, icon: "bolt", tone: "warn", name: p.labelText, desc: p.descText });
    }
  }
  return out;
});

function activateAriaLabel(p: PowerUp, busy: boolean): string {
  return busy ? fmt(w.value.activatingName, { name: p.labelText }) : `${w.value.activate} ${p.labelText}`;
}
function statusAriaLabel(p: PowerUp, statusText: string): string {
  return `${p.labelText} ${statusText}`;
}
</script>

<style scoped>
.spu {
  --spu-dash: color-mix(in srgb, var(--v5-ink) 16%, transparent);
  --spu-hl: 44%;
  --spu-hl-side: 26%;
  --spu-hl-locked: 16%;
  --spu-ray-op: 0.5;
  --spu-H-base: 190px;
  --spu-foc: 188px;
  --spu-side: 118px;
  --spu-solo-foc: 188px;
  display: block;
}
[data-theme="light"] .spu {
  --spu-dash: var(--v5-border-strong);
  --spu-hl: 30%;
  --spu-hl-side: 18%;
  --spu-hl-locked: 12%;
  --spu-ray-op: 0.42;
}

.spu-sh {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--v5-space-3);
  min-height: 28px;
  margin-inline: calc(var(--v5-space-4) + 2px);
  margin-block-end: var(--v5-space-3);
}
.spu-sh__h {
  min-width: 0;
  font: var(--ui-type-section-weight) var(--ui-type-section)/var(--ui-type-section-lh) var(--font-v5);
  color: var(--v5-ink);
}
.spu-meta {
  flex: none;
  font: 400 13px/18px var(--font-v5);
  color: var(--v5-ink-3);
  white-space: nowrap;
}
.spu-meta__b {
  font: 500 13px/18px var(--font-metric);
  color: var(--v5-ink);
  font-variant-numeric: tabular-nums;
}

/* Cabinet card */
.spu-cab {
  position: relative;
  margin-inline: var(--ui-space-inset);
  padding-block-start: calc(var(--v5-space-4) + 2px);
  border-radius: var(--ui-radius-surface);
  background: var(--v5-surface);
  box-shadow: inset 0 0 0 1px var(--v5-border);
  overflow: hidden;
}
[data-theme="light"] .spu-cab {
  box-shadow: inset 0 0 0 1px var(--v5-border), var(--v5-glass-shadow);
}

.spu-cab-h {
  position: relative;
  z-index: 3;
  display: grid;
  justify-items: center;
  margin-inline: var(--ui-space-inset);
  text-align: center;
  font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5);
  color: var(--v5-ink);
  overflow-wrap: break-word;
}
.spu-ha, .spu-hb {
  grid-area: 1 / 1;
}
.spu-hb {
  opacity: 0;
  pointer-events: none;
}

/* Shelf container */
.spu-shelfbox {
  position: relative;
  z-index: 1;
  margin-block: -64px -2px;
  padding-block: 64px 2px;
  overflow: hidden;
}
/* The tiers may scroll sideways; the headroom for the rays sits inside, since the scroller clips at its own edge. */
.spu-shelfscroll {
  position: relative;
  z-index: 1;
  margin-block: -64px -2px;
}
.spu-shelfscroll .spu-shelf {
  margin-block: 64px 2px;
}

.spu-shelf {
  --spu-h-scale: 1;
  --spu-H: calc(var(--spu-H-base) * var(--spu-h-scale));
  position: relative;
  display: grid;
  align-items: stretch;
}
.spu-shelf--scroll {
  padding-inline-start: 6px;
  padding-inline-end: var(--v5-space-6);
  box-sizing: border-box;
  /* The last badge's rays must not lengthen the scroll. */
  overflow-x: clip;
}
.spu-shelf--placeholder {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.spu-shelf--load {
  --spu-H: 120px;
}
.spu-shelf--err {
  --spu-H: 104px;
}

.spu-col {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  text-align: center;
}
.spu-bd {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  width: 100%;
  height: var(--spu-H);
}
.spu-art, .spu-th, .spu-nm, .spu-st {
  position: relative;
  z-index: 2;
}
.spu-col--side .spu-art {
  z-index: 3;
}
.spu-art {
  flex: none;
  width: var(--spu-sz);
  height: var(--spu-sz);
  margin-block-end: calc(var(--spu-sz) * (var(--spu-b) - 1) + var(--v5-space-2));
}
.spu-img {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}
.spu-img-rd, .spu-img-on {
  transform-origin: 50% 78%;
}
.spu-img-on {
  opacity: 0;
  top: calc(var(--spu-sz) * (var(--spu-b) - var(--spu-bo)));
}

/* Halo, rays, floor shadow, segmented dial, held overlay */
.spu-halo {
  --spu-hw: 150%;
  --spu-halo-str: var(--spu-hl);
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--spu-hw);
  height: var(--spu-hw);
  margin-block-start: calc(var(--spu-hw) * -0.5);
  margin-inline-start: calc(var(--spu-hw) * -0.5);
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--spu-hue) var(--spu-halo-str), transparent),
    color-mix(in srgb, var(--spu-hue) calc(var(--spu-halo-str) * 0.34), transparent) 52%,
    transparent
  );
  pointer-events: none;
}
.spu-col--side .spu-halo {
  --spu-halo-str: var(--spu-hl-side);
}
.spu-col--locked .spu-halo {
  --spu-halo-str: var(--spu-hl-locked);
  --spu-hw: 118%;
}
.spu-col--locked.spu-col--side .spu-halo {
  display: none;
}
.spu-shelf--allon .spu-halo {
  --spu-hw: 112%;
}

.spu-rb {
  position: absolute;
  z-index: 0;
  left: -60%;
  right: -60%;
  top: -72px;
  bottom: -72px;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(transparent, #000 56px, #000 calc(100% - 84px), rgba(0, 0, 0, 0.28) calc(100% - 66px), transparent);
  mask-image: linear-gradient(transparent, #000 56px, #000 calc(100% - 84px), rgba(0, 0, 0, 0.28) calc(100% - 66px), transparent);
}
.spu-col--side .spu-rb {
  left: -88%;
  right: -88%;
}
.spu-rays {
  --spu-rs: calc(var(--spu-sz) * 1.72);
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--spu-rs);
  height: var(--spu-rs);
  margin-block-start: calc(var(--spu-rs) * -0.5);
  margin-inline-start: calc(var(--spu-rs) * -0.5);
  opacity: var(--spu-ray-op);
}
.spu-col--side .spu-rays {
  --spu-hue: var(--v5-warning);
  --spu-rs: calc(var(--spu-sz) * 2.5);
  opacity: 0.34;
}
.spu-ray-stop-1 { stop-color: var(--spu-hue); stop-opacity: 0.75; }
.spu-ray-stop-2 { stop-color: var(--spu-hue); stop-opacity: 0.22; }
.spu-ray-stop-3 { stop-color: var(--spu-hue); stop-opacity: 0; }

.spu-floor {
  position: absolute;
  left: 50%;
  bottom: -5px;
  width: calc(var(--spu-sz) * 0.66);
  height: 16px;
  margin-inline-start: calc(var(--spu-sz) * -0.33);
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--spu-hue) 55%, transparent), transparent);
  pointer-events: none;
}
.spu-col--locked .spu-floor,
.spu-col--held .spu-floor {
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.55), transparent);
}
[data-theme="light"] .spu-col--locked .spu-floor,
[data-theme="light"] .spu-col--held .spu-floor {
  background: radial-gradient(closest-side, rgba(60, 48, 24, 0.22), transparent);
}

.spu-dial {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 90%;
  height: 90%;
  transform: translate(-50%, -50%);
  overflow: visible;
  pointer-events: none;
}
.spu-dial circle {
  fill: none;
  stroke-width: 4;
}
.spu-dial__t {
  stroke: color-mix(in srgb, var(--v5-ink) 13%, transparent);
}
.spu-dial__l {
  stroke: var(--spu-hue);
}
[data-theme="light"] .spu-dial__l {
  stroke: color-mix(in srgb, var(--spu-hue) 82%, #000);
}

.spu-col--held .spu-img {
  opacity: 0.42;
}
.spu-hold {
  position: absolute;
  left: 50%;
  top: calc(var(--spu-sz) * (var(--spu-b) - 0.1));
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-block-start: -14px;
  margin-inline-start: -14px;
  border-radius: 50%;
  background: var(--v5-surface);
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--spu-hc) 60%, transparent);
  color: var(--spu-hc);
}
.spu-hold--warn { --spu-hc: var(--v5-warning-ink); }
.spu-hold--muted { --spu-hc: var(--v5-ink-3); }

/* Continuous streak progress rail */
.spu-edge {
  position: absolute;
  z-index: 3;
  left: 0;
  right: 0;
  top: var(--spu-H);
  height: 6px;
  background: color-mix(in srgb, var(--v5-ink) 11%, var(--v5-surface));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--v5-ink) 12%, transparent);
}
.spu-edge--solo {
  top: 10px;
}
/* The rail is the mark watched for coming into view: its lit part starts at zero width, off screen when the shelf opens scrolled. */
.spu-edge[data-viz-wait] > .spu-lit {
  animation-play-state: paused;
}
.spu-lit {
  position: absolute;
  left: 0;
  top: 0;
  height: 6px;
  background: linear-gradient(90deg, var(--v5-warning), var(--v5-brand-2));
  border-top-right-radius: 3px;
  border-bottom-right-radius: 3px;
  transform-origin: 0 50%;
}
.spu-lit::before {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 2px;
  background: rgba(255, 255, 255, 0.5);
}
.spu-lit::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 6px;
  height: 30px;
  background: linear-gradient(color-mix(in srgb, var(--v5-warning) 26%, transparent), transparent);
  -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 56px), transparent);
  mask-image: linear-gradient(90deg, #000 calc(100% - 56px), transparent);
}
[data-theme="light"] .spu-lit::after {
  background: linear-gradient(color-mix(in srgb, var(--v5-warning) 20%, transparent), transparent);
}

.spu-nd {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 14px;
  margin-block-start: -7px;
  margin-inline-start: -7px;
  border-radius: 50%;
  background: var(--v5-surface);
  box-shadow: inset 0 0 0 2.5px color-mix(in srgb, var(--v5-ink) 26%, var(--v5-surface)), 0 0 0 3px var(--v5-surface);
}
.spu-nd--hit {
  background: var(--v5-brand-2);
  box-shadow: inset 0 0 0 2.5px var(--v5-warning), 0 0 0 3px var(--v5-surface);
}

.spu-me {
  position: absolute;
  top: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--v5-space-1) / 2);
  height: 24px;
  min-width: 42px;
  margin-block-start: -12px;
  padding-inline: 5px var(--v5-space-2);
  box-sizing: border-box;
  border-radius: var(--v5-radius-full);
  transform: translateX(-50%);
  background: color-mix(in srgb, var(--v5-warning) 22%, var(--v5-surface));
  box-shadow: inset 0 0 0 1.5px var(--v5-warning), 0 0 0 3px var(--v5-surface);
  font: var(--ui-type-inline-figure-weight) var(--ui-type-inline-figure)/var(--ui-type-inline-figure-lh) var(--font-metric);
  font-variant-numeric: tabular-nums;
  color: var(--v5-ink);
}
.spu-me--zero {
  background: var(--v5-surface);
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--v5-ink) 26%, var(--v5-surface)), 0 0 0 3px var(--v5-surface);
}
.spu-me__ic {
  flex: none;
  color: var(--v5-brand-2);
}
.spu-me--zero .spu-me__ic {
  color: var(--v5-ink-3);
}

/* Column metadata below the rail */
.spu-th {
  display: block;
  margin-block-start: var(--v5-space-5);
  word-spacing: -0.28em;
  font: var(--ui-type-chip-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric);
  font-variant-numeric: tabular-nums;
  color: var(--v5-ink-3);
}
.spu-nm {
  display: block;
  max-width: 100%;
  margin-block-start: var(--v5-space-1);
  padding-inline: 2px;
  font: var(--ui-type-list-title-weight) var(--ui-type-list-title)/var(--ui-type-list-title-lh) var(--font-v5);
  color: var(--v5-ink);
  word-break: keep-all;
  overflow-wrap: break-word;
}
.spu-shelf--scroll .spu-nm {
  padding-inline: 0;
}
.spu-nm--muted {
  color: var(--v5-ink-3);
}
.spu-st {
  display: flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  min-height: 48px;
  margin-block-start: auto;
  padding-block-start: var(--v5-space-1);
  padding-inline: 2px;
  font: var(--ui-type-meta-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-v5);
  color: var(--v5-ink-3);
}

.spu-stk2 {
  display: grid;
  place-items: center;
  max-width: 100%;
}
.spu-actw, .spu-done {
  grid-area: 1 / 1;
  max-width: 100%;
}
.spu-done {
  opacity: 0;
  pointer-events: none;
}

.spu-left {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--v5-space-1);
  max-width: 100%;
}
.spu-left svg {
  flex: none;
}
.spu-shelf--scroll .spu-st {
  padding-inline: 0;
}
.spu-shelf--scroll .spu-left {
  gap: 2px;
}
.spu-left__tx {
  min-width: 0;
  overflow-wrap: break-word;
}
.spu-left__n {
  font: var(--ui-type-chip-weight) var(--ui-type-meta)/var(--ui-type-meta-lh) var(--font-metric);
  font-variant-numeric: tabular-nums;
  color: inherit;
}
.spu-left--nx {
  color: var(--v5-warning-ink);
  font-weight: 500;
}
.spu-col--focus .spu-left--nx {
  font: var(--ui-type-compact-button-weight) var(--ui-type-compact-button)/var(--ui-type-compact-button-lh) var(--font-v5);
}
.spu-col--focus .spu-left--nx .spu-left__n {
  font: var(--ui-type-metric-value-weight) var(--ui-type-metric-value)/var(--ui-type-metric-value-lh) var(--font-metric);
}

/* Brand glass M activate button (40px visible, 44px hit target) */
.spu-actb {
  --ui-button-fill: color-mix(in srgb, var(--v5-brand) 14%, transparent);
  --ui-button-ink: var(--v5-brand);
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--v5-space-1) + 2px);
  min-width: 124px;
  max-width: 100%;
  height: 40px;
  padding-inline: calc(var(--v5-space-4) + 2px);
  box-sizing: border-box;
  border-radius: var(--v5-radius-full);
  font: var(--ui-type-button-weight) var(--ui-type-button)/var(--ui-type-button-lh) var(--font-v5);
  white-space: nowrap;
  cursor: pointer;
}
.spu-actb::after {
  content: "";
  position: absolute;
  inset: -2px 0;
}
.spu-shelf--duo .spu-actb {
  min-width: 104px;
  padding-inline: var(--v5-space-3);
}
.spu-actb[aria-disabled="true"]:not(.spu-actb--busy) {
  opacity: 0.5;
  cursor: default;
}
.spu-actb:active {
  opacity: 0.85;
}
.spu-actb:focus-visible {
  outline: 2px solid var(--v5-brand);
  outline-offset: 2px;
}
.spu-spin {
  flex: none;
  width: 16px;
  height: 16px;
  animation: spu-spin 900ms linear infinite;
}

/* Solo layout (1 tier) */
.spu-solo {
  --spu-foc: var(--spu-solo-foc);
  display: grid;
  grid-template-columns: 54% 1fr;
  align-items: center;
}
.spu-solo .spu-bd {
  height: 196px;
}
.spu-sx {
  position: relative;
  z-index: 2;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--v5-space-1);
  padding-inline-end: var(--v5-space-4);
}
.spu-solo .spu-nm {
  margin-block-start: 0;
  padding-inline: 0;
  text-align: left;
  font: var(--ui-type-card-title-weight) var(--ui-type-card-title)/var(--ui-type-card-title-lh) var(--font-v5);
}
.spu-solo .spu-th {
  margin-block-start: 0;
}
.spu-solo .spu-st {
  justify-content: flex-start;
  min-height: 44px;
  margin-block-start: var(--v5-space-2);
  padding-inline: 0;
  padding-block-start: 0;
}
.spu-solo-edge {
  position: relative;
  height: 44px;
}

/* Explanation lines & footnote */
.spu-lines {
  position: relative;
  z-index: 2;
  margin-inline: var(--ui-space-inset);
  margin-block-start: calc(var(--v5-space-3) + 2px);
  padding-block: var(--v5-space-3) calc(var(--v5-space-3) + 2px);
  border-top: 1px solid var(--v5-border);
  display: flex;
  flex-direction: column;
  gap: var(--v5-space-2);
}
.spu-ln {
  display: flex;
  align-items: flex-start;
  gap: var(--v5-space-2);
  font: var(--ui-type-description-weight) var(--ui-type-description)/var(--ui-type-description-lh) var(--font-v5);
  color: var(--v5-ink-3);
}
.spu-ln__ic {
  flex: none;
  margin-block-start: 2px;
}
.spu-ln--warn .spu-ln__ic {
  color: var(--v5-warning-ink);
}
.spu-ln--muted .spu-ln__ic {
  color: var(--v5-ink-3);
}
.spu-ln__tx {
  min-width: 0;
  overflow-wrap: break-word;
}
.spu-ln__b {
  margin-inline-end: calc(var(--v5-space-1) + 2px);
  font-weight: 500;
  color: var(--v5-ink);
}
.spu-cab-nolines {
  height: 16px;
}
.spu-note {
  display: block;
  margin-inline: calc(var(--v5-space-4) + 2px);
  margin-block-start: calc(var(--v5-space-2) + 2px);
  font: var(--ui-type-note-weight) var(--ui-type-note)/var(--ui-type-note-lh) var(--font-v5);
  color: var(--v5-ink-3);
}

/* Loading & error placeholders */
.spu-bone {
  display: block;
  border-radius: var(--v5-radius-full);
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.spu-bone--h {
  width: 176px;
  height: 16px;
  margin-block: 3px;
}
.spu-bone--th {
  width: 32px;
  height: 10px;
  margin-block-start: 23px;
}
.spu-bone--nm {
  width: 72px;
  height: 14px;
  margin-block-start: var(--v5-space-2);
}
.spu-bone--st {
  width: 56px;
  height: 20px;
}
.spu-ghost {
  flex: none;
  width: calc(var(--spu-side) * 0.62);
  height: calc(var(--spu-side) * 0.62);
  margin-block-end: var(--v5-space-4);
  border-radius: 50%;
  box-sizing: border-box;
  border: 1.5px dashed var(--spu-dash);
}
.spu-ghost--on {
  border: 0;
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
}

/* Ignition layers (transform & opacity only) */
.spu-flash, .spu-ringx, .spu-sp, .spu-charge {
  position: absolute;
  left: 50%;
  top: 50%;
  pointer-events: none;
  opacity: 0;
}
.spu-flash {
  width: 120%;
  height: 120%;
  margin-block-start: -60%;
  margin-inline-start: -60%;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    #fff,
    color-mix(in srgb, var(--spu-hot) 70%, transparent) 38%,
    color-mix(in srgb, var(--spu-hue) 40%, transparent) 62%,
    transparent
  );
}
.spu-ringx {
  width: 100%;
  height: 100%;
  margin-block-start: -50%;
  margin-inline-start: -50%;
  border-radius: 50%;
  box-shadow: inset 0 0 0 4px var(--spu-hue);
}
.spu-sp {
  width: 8px;
  height: 8px;
  margin-block-start: -4px;
  margin-inline-start: -4px;
  border-radius: 50%;
  background: var(--sc);
}
.spu-sp--s {
  border-radius: 1.5px;
  width: 6px;
  height: 10px;
}
.spu-charge {
  width: 78%;
  height: 78%;
  margin-block-start: -39%;
  margin-inline-start: -39%;
  overflow: visible;
}
.spu-col--claiming .spu-charge {
  opacity: 1;
  animation: spu-spin 1100ms linear infinite;
}
.spu-breathe {
  animation: spu-glow 2.4s ease-in-out 3;
}

/* 1600ms CSS ignition choreography matching proto/flow.js */
.spu-col--igniting .spu-img-rd { animation: spu-ig-rd 1600ms linear both; }
.spu-col--igniting .spu-img-on { animation: spu-ig-on 1600ms linear both; }
.spu-col--igniting .spu-flash { animation: spu-ig-flash 1600ms linear both; }
.spu-col--igniting .spu-rays { animation: spu-ig-rays 1600ms linear both; }
.spu-col--igniting .spu-halo { animation: spu-ig-halo 1600ms linear both; }
.spu-col--igniting .spu-ringx--1 { animation: spu-ig-r1 1600ms linear both; }
.spu-col--igniting .spu-ringx--2 { animation: spu-ig-r2 1600ms linear both; }
.spu-col--igniting .spu-sp--g0 { animation: spu-ig-sp0 1600ms linear both; }
.spu-col--igniting .spu-sp--g1 { animation: spu-ig-sp1 1600ms linear both; }
.spu-col--igniting .spu-sp--g2 { animation: spu-ig-sp2 1600ms linear both; }
.spu-col--igniting .spu-sp--g3 { animation: spu-ig-sp3 1600ms linear both; }
.spu-col--igniting .spu-actw { animation: spu-ig-actw 1600ms linear both; pointer-events: none; }
.spu-col--igniting .spu-done { animation: spu-ig-done 1600ms linear both; }
.spu-col--peer-igniting .spu-art { animation: spu-ig-peer 1600ms linear both; }
.spu-nd--igniting { animation: spu-ig-nd 1600ms linear both; }
.spu-cab-h--igniting .spu-ha { animation: spu-ig-ha 1600ms linear both; }
.spu-cab-h--igniting .spu-hb { animation: spu-ig-hb 1600ms linear both; }

@keyframes spu-spin { to { transform: rotate(360deg); } }
@keyframes spu-glow { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
@keyframes spu-ig-rd {
  0% { opacity: 1; transform: scale(1); }
  7.5% { opacity: 1; transform: scale(0.93); }
  15.625% { opacity: 1; transform: scale(0.86); animation-timing-function: ease-in; }
  20.625%, 100% { opacity: 0; transform: scale(1.02); }
}
@keyframes spu-ig-on {
  0% { opacity: 0; transform: scale(0.7); }
  15% { opacity: 0; transform: scale(0.72); }
  20.625% { opacity: 1; transform: scale(1.02); }
  29.375% { opacity: 1; transform: scale(1.17); animation-timing-function: ease-in-out; }
  42.5% { opacity: 1; transform: scale(0.96); animation-timing-function: ease-in-out; }
  55%, 100% { opacity: 1; transform: scale(1); }
}
@keyframes spu-ig-flash {
  0% { opacity: 0; transform: scale(0.25); }
  12.5% { opacity: 0.35; transform: scale(0.35); }
  19.375% { opacity: 1; transform: scale(0.95); }
  35%, 100% { opacity: 0; transform: scale(1.35); }
}
@keyframes spu-ig-rays {
  0% { opacity: 0.5; transform: scale(1) rotate(0deg); }
  15% { opacity: 0.15; transform: scale(0.5) rotate(-6deg); }
  26.875% { opacity: 1; transform: scale(1.12) rotate(8deg); }
  56.25% { opacity: 0.9; transform: scale(1.06) rotate(14deg); }
  100% { opacity: 0.55; transform: scale(1) rotate(20deg); }
}
@keyframes spu-ig-halo {
  0% { opacity: 1; }
  13.75% { opacity: 0.4; }
  26.875%, 100% { opacity: 1; }
}
@keyframes spu-ig-r1 {
  0%, 17.5% { opacity: 0; transform: scale(0.4); }
  21.25% { opacity: 1; transform: scale(0.62); animation-timing-function: ease-out; }
  56.25%, 100% { opacity: 0; transform: scale(1.7); }
}
@keyframes spu-ig-r2 {
  0%, 26.25% { opacity: 0; transform: scale(0.4); }
  30% { opacity: 0.7; transform: scale(0.6); }
  71.875%, 100% { opacity: 0; transform: scale(1.45); }
}
@keyframes spu-ig-sp0 {
  0% { opacity: 0; transform: translate(0, 0) scale(0.4); }
  18.125% { opacity: 0; transform: translate(calc(var(--sx) * 0.3), calc(var(--sy) * 0.3)) scale(0.6); }
  21.875% { opacity: 1; transform: translate(calc(var(--sx) * 0.55), calc(var(--sy) * 0.55)) rotate(calc(var(--sr) * 0.5)) scale(1.2); }
  47.5% { opacity: 1; transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) scale(1); animation-timing-function: ease-in; }
  78.125%, 100% { opacity: 0; transform: translate(calc(var(--sx) * 1.08), calc(var(--sy) + 34px)) rotate(calc(var(--sr) * 1.4)) scale(0.5); }
}
@keyframes spu-ig-sp1 {
  0% { opacity: 0; transform: translate(0, 0) scale(0.4); }
  19.75% { opacity: 0; transform: translate(calc(var(--sx) * 0.3), calc(var(--sy) * 0.3)) scale(0.6); }
  23.5% { opacity: 1; transform: translate(calc(var(--sx) * 0.55), calc(var(--sy) * 0.55)) rotate(calc(var(--sr) * 0.5)) scale(1.2); }
  47.5% { opacity: 1; transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) scale(1); animation-timing-function: ease-in; }
  78.125%, 100% { opacity: 0; transform: translate(calc(var(--sx) * 1.08), calc(var(--sy) + 34px)) rotate(calc(var(--sr) * 1.4)) scale(0.5); }
}
@keyframes spu-ig-sp2 {
  0% { opacity: 0; transform: translate(0, 0) scale(0.4); }
  21.375% { opacity: 0; transform: translate(calc(var(--sx) * 0.3), calc(var(--sy) * 0.3)) scale(0.6); }
  25.125% { opacity: 1; transform: translate(calc(var(--sx) * 0.55), calc(var(--sy) * 0.55)) rotate(calc(var(--sr) * 0.5)) scale(1.2); }
  47.5% { opacity: 1; transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) scale(1); animation-timing-function: ease-in; }
  78.125%, 100% { opacity: 0; transform: translate(calc(var(--sx) * 1.08), calc(var(--sy) + 34px)) rotate(calc(var(--sr) * 1.4)) scale(0.5); }
}
@keyframes spu-ig-sp3 {
  0% { opacity: 0; transform: translate(0, 0) scale(0.4); }
  23% { opacity: 0; transform: translate(calc(var(--sx) * 0.3), calc(var(--sy) * 0.3)) scale(0.6); }
  26.75% { opacity: 1; transform: translate(calc(var(--sx) * 0.55), calc(var(--sy) * 0.55)) rotate(calc(var(--sr) * 0.5)) scale(1.2); }
  47.5% { opacity: 1; transform: translate(var(--sx), var(--sy)) rotate(var(--sr)) scale(1); animation-timing-function: ease-in; }
  78.125%, 100% { opacity: 0; transform: translate(calc(var(--sx) * 1.08), calc(var(--sy) + 34px)) rotate(calc(var(--sr) * 1.4)) scale(0.5); }
}
@keyframes spu-ig-actw {
  0% { opacity: 1; transform: scale(1); }
  7.5%, 18.75% { opacity: 1; transform: scale(0.95); }
  27.5%, 100% { opacity: 0; transform: scale(0.8); }
}
@keyframes spu-ig-done {
  0%, 27.5% { opacity: 0; transform: scale(0.6); }
  37.5% { opacity: 1; transform: scale(1.08); }
  46.25%, 100% { opacity: 1; transform: scale(1); }
}
@keyframes spu-ig-peer {
  0%, 25% { transform: translateY(0); }
  31.25% { transform: translateY(-5px); }
  43.75%, 100% { transform: translateY(0); }
}
@keyframes spu-ig-nd {
  0%, 26.25% { transform: scale(1); }
  35% { transform: scale(1.7); }
  53.75%, 100% { transform: scale(1); }
}
@keyframes spu-ig-ha {
  0%, 20% { opacity: 1; }
  27.5%, 100% { opacity: 0; }
}
@keyframes spu-ig-hb {
  0%, 27.5% { opacity: 0; transform: translateY(8px); }
  40%, 100% { opacity: 1; transform: translateY(0); }
}
@keyframes spu-fade-out {
  from { opacity: 1; }
  to { opacity: 0; }
}
@keyframes spu-fade-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (max-width: 374px) {
  .spu {
    --spu-H-base: 174px;
    --spu-foc: 172px;
    --spu-side: 108px;
    --spu-solo-foc: 164px;
  }
  .spu-ln__ic {
    margin-block-start: 1px;
  }
  .spu-actb {
    min-width: 112px;
    padding-inline: var(--v5-space-4);
  }
  .spu-shelf--duo .spu-actb {
    min-width: 96px;
    padding-inline: var(--v5-space-2);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spu-spin,
  .spu-breathe,
  .spu-col--claiming .spu-charge,
  .spu-col--igniting .spu-rays,
  .spu-col--igniting .spu-halo,
  .spu-col--peer-igniting .spu-art,
  .spu-nd--igniting {
    animation: none !important;
  }
  .spu-flash,
  .spu-ringx,
  .spu-sp {
    display: none;
  }
  /* 300ms crossfade in place (overrides the global reduced-motion 0.01ms catch-all). */
  .spu-col--igniting .spu-img-rd,
  .spu-col--igniting .spu-actw,
  .spu-cab-h--igniting .spu-ha {
    animation: spu-fade-out 300ms ease both !important;
    animation-delay: 0s !important;
  }
  .spu-col--igniting .spu-img-on,
  .spu-col--igniting .spu-done,
  .spu-cab-h--igniting .spu-hb {
    animation: spu-fade-in 300ms ease both !important;
    animation-delay: 0s !important;
  }
}
</style>
