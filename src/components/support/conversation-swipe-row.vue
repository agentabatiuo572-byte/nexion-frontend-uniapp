<template>
  <view
    class="conversation-swipe"
    @touchstart="startTouch"
    @touchmove="moveTouch"
    @touchend="end"
    @touchcancel="cancel"
    @mousedown="startMouse"
    @mousemove="moveMouse"
    @mouseup="end"
    @mouseleave="end"
    @keydown.left.prevent="reveal"
    @keydown.right.prevent="close"
    @keydown.esc.prevent="close"
    @keydown.delete.prevent="requestDeleteKey"
  >
    <view
      v-if="!isDisabled"
      class="conversation-swipe__actions"
      :class="{ 'conversation-swipe__actions--visible': open || dragging }"
    >
      <view
        v-for="action in effectiveActions"
        :key="action.key"
        class="conversation-swipe__action"
        :class="[
          `conversation-swipe__action--${action.tone}`,
          action.key === 'delete' ? 'conversation-swipe__delete' : '',
          (open || dragging) && action.key === 'delete' ? 'conversation-swipe__delete--visible' : '',
        ]"
        role="button"
        :tabindex="open && !busy && !action.disabled ? 0 : -1"
        :aria-hidden="!open"
        :aria-label="(action.ariaLabel ?? action.label) + ' · ' + label"
        :aria-disabled="busy || action.disabled"
        @click.stop="trigger(action)"
        @keydown.enter.stop.prevent="trigger(action)"
        @keydown.space.stop.prevent="trigger(action)"
      >
        <svg
          v-if="action.icon === 'check'"
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M4.5 12.5 9.5 17.5 19.5 7" />
        </svg>
        <svg
          v-else
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" />
        </svg>
        <text>{{ action.label }}</text>
      </view>
    </view>
    <view
      class="conversation-swipe__content"
      :class="{ 'conversation-swipe__content--dragging': dragging }"
      :style="{ transform: `translateX(${dragging ? offset : open && !isDisabled ? -revealWidth : 0}px)` }"
      @click.capture="captureClick"
    >
      <slot />
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

export interface SwipeAction {
  key: string;
  label: string;
  ariaLabel?: string;
  tone: 'brand' | 'danger';
  icon: 'check' | 'trash';
  disabled?: boolean;
}

const ACTION_WIDTH = 80;
const SNAP_THRESHOLD = 36;

const props = withDefaults(defineProps<{
  open: boolean;
  label: string;
  deleteLabel?: string;
  actions?: SwipeAction[];
  disabled?: boolean;
  busy?: boolean;
}>(), { deleteLabel: '', disabled: false, busy: false });

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void;
  (event: 'delete'): void;
  (event: 'action', key: string): void;
  (event: 'swipe-start'): void;
}>();

const effectiveActions = computed<SwipeAction[]>(() => {
  if (props.actions !== undefined) return props.actions;
  if (props.deleteLabel) return [{ key: 'delete', label: props.deleteLabel, tone: 'danger', icon: 'trash' }];
  return [];
});
const isDisabled = computed(() => props.disabled || effectiveActions.value.length === 0);
const revealWidth = computed(() => effectiveActions.value.length * ACTION_WIDTH);

const dragging = ref(false), offset = ref(0);
let start: { x: number; y: number; offset: number; wasOpen: boolean } | null = null;
let axis: 'pending' | 'horizontal' | 'vertical' = 'pending';
let suppressClickUntil = 0;

watch(isDisabled, disabled => {
  if (disabled && props.open) emit('update:open', false);
});

function begin(x: number, y: number) {
  if (isDisabled.value || props.busy) return;
  start = { x, y, offset: props.open ? -revealWidth.value : 0, wasOpen: props.open };
  offset.value = start.offset;
  axis = 'pending';
}
function move(x: number, y: number, event: Event) {
  if (!start) return;
  const dx = x - start.x, dy = y - start.y;
  if (axis === 'pending' && Math.max(Math.abs(dx), Math.abs(dy)) >= 10) {
    axis = Math.abs(dx) > Math.abs(dy) * 1.3 && (start.offset < 0 || dx < 0) ? 'horizontal' : 'vertical';
  }
  if (axis !== 'horizontal') return;
  event.preventDefault();
  if (!dragging.value) emit('swipe-start');
  dragging.value = true;
  offset.value = Math.max(-revealWidth.value, Math.min(0, start.offset + dx));
}
function startTouch(event: TouchEvent) { if (event.touches.length === 1) begin(event.touches[0].clientX, event.touches[0].clientY); }
function moveTouch(event: TouchEvent) { if (event.touches.length === 1) move(event.touches[0].clientX, event.touches[0].clientY, event); }
// uni-app normalizes mouse coordinates but omits button/buttons on H5.
function startMouse(event: MouseEvent) { if (event.button == null || event.button === 0) begin(event.clientX, event.clientY); }
function moveMouse(event: MouseEvent) { if (start && (event.buttons == null || event.buttons === 1)) move(event.clientX, event.clientY, event); }
function end() {
  if (axis === 'horizontal' && start) {
    const keepOpen = start.wasOpen
      ? offset.value <= -(revealWidth.value - SNAP_THRESHOLD)
      : offset.value <= -SNAP_THRESHOLD;
    emit('update:open', keepOpen);
    suppressClickUntil = Date.now() + 300;
  }
  start = null; dragging.value = false;
}
function cancel() { start = null; dragging.value = false; }
function reveal() { if (!isDisabled.value && !props.busy) emit('update:open', true); }
function close() { emit('update:open', false); }
function trigger(action: SwipeAction) {
  if (isDisabled.value || props.busy || action.disabled) return;
  emit('action', action.key);
  if (action.key === 'delete' && props.actions === undefined) emit('delete');
}
function requestDeleteKey() {
  const action = effectiveActions.value.find(item => item.key === 'delete');
  if (action) trigger(action);
}
function captureClick(event: Event) {
  if (Date.now() < suppressClickUntil || props.open) {
    event.preventDefault();
    event.stopPropagation();
    if (Date.now() >= suppressClickUntil) close();
  }
}
</script>

<style scoped>
.conversation-swipe { position: relative; overflow: hidden; touch-action: pan-y; }
.conversation-swipe__content { position: relative; background: var(--swipe-content-bg, var(--v5-bg)); transition: transform 180ms ease-out; }
.conversation-swipe__content--dragging { transition: none; user-select: none; }
.conversation-swipe__actions { position: absolute; inset: 0 0 0 auto; display: flex; visibility: hidden; }
.conversation-swipe__actions--visible { visibility: visible; }
/* Label on the chip role (12/16, 500: 01 §1.2 caps 14px and below at 500); brand/danger inks keep 4.5:1+ in both themes. */
.conversation-swipe__action { width: 80px; min-height: 44px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--v5-space-1); font: var(--ui-type-chip-weight) var(--ui-type-chip)/var(--ui-type-chip-lh) var(--font-v5); white-space: nowrap; cursor: pointer; }
.conversation-swipe__action--brand { background: var(--v5-brand); color: var(--v5-on-brand); }
.conversation-swipe__action--danger { background: var(--ui-danger-fill); color: var(--ui-on-danger-fill); }
.conversation-swipe__action:active { opacity: .8; }
.conversation-swipe__action:focus-visible { outline: 2px solid var(--v5-ink); outline-offset: -3px; }
.conversation-swipe__action[aria-disabled="true"] { opacity: .5; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .conversation-swipe__content { transition: none; } }
@media (forced-colors: active) { .conversation-swipe__action { border: 1px solid CanvasText; } }
</style>
