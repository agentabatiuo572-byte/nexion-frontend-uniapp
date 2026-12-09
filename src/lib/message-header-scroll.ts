const TOP_ALWAYS_EXPANDED = 20;
const COLLAPSE_TRAVEL = 36;
const EXPAND_TRAVEL = 28;
const SETTLE_MS = 220;

export type MessagePrimaryHeaderState = { top: number; anchor: number; direction: number; primary: boolean; settledAt: number };
export const createMessagePrimaryHeaderState = (): MessagePrimaryHeaderState => ({ top: 0, anchor: 0, direction: 0, primary: true, settledAt: 0 });

export function advanceMessagePrimaryHeader(state: MessagePrimaryHeaderState, scrollTop: number, focused = false,
  now = Date.now(), userInitiated = false): MessagePrimaryHeaderState {
  const top = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  if (top <= TOP_ALWAYS_EXPANDED) return { ...createMessagePrimaryHeaderState(), top };
  if (focused || (!userInitiated && now < state.settledAt)) return { ...state, top, anchor: top, direction: 0 };
  const direction = Math.sign(top - state.top);
  if (direction === 0) return state;
  const anchor = direction === state.direction ? state.anchor : state.top;
  let primary = state.primary;
  if (direction > 0 && top - Math.max(TOP_ALWAYS_EXPANDED, anchor) >= COLLAPSE_TRAVEL) primary = false;
  if (direction < 0 && anchor - top >= EXPAND_TRAVEL) primary = true;
  const changed = primary !== state.primary;
  return { top, anchor: changed ? top : anchor, direction, primary, settledAt: changed ? now + SETTLE_MS : state.settledAt };
}

// Legacy two-part header for the current page. Remove these exports when the page switches to the primary-only header.
export type MessageHeaderState = { top: number; anchor: number; direction: number; title: boolean; primary: boolean; settledAt: number };
export const createMessageHeaderState = (): MessageHeaderState => ({ top: 0, anchor: 0, direction: 0, title: true, primary: true, settledAt: 0 });
/** Accumulated travel, rather than a single scroll delta, prevents touch jitter. */
export function advanceMessageHeader(state: MessageHeaderState, scrollTop: number, focused = false, now = Date.now(), userInitiated = false, maxTop = Infinity): MessageHeaderState {
  const top = Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0);
  // A list without end compensation grows taller as the header collapses, and the browser clamps scrollTop into the new
  // range. maxTop is the largest position the header's current layout allows: the previous position is bounded by it
  // first, so a clamp alone is no travel and only the user's own movement counts toward a back-swipe.
  if (state.top > maxTop) {
    const bound = Math.max(0, maxTop);
    state = { ...state, top: bound, anchor: bound };
  }
  if (top <= 20) return { ...createMessageHeaderState(), top };
  if (focused) return { ...state, top, anchor: top, direction: 0 };
  // Resizing the list after collapsing the header may clamp its scroll position.
  // Real wheel/touch/keyboard input can reverse an in-flight transition. Only
  // layout-generated scroll events are suppressed during compensation.
  if (!userInitiated && now < state.settledAt) return { ...state, top, anchor: top, direction: 0 };
  const direction = Math.sign(top - state.top);
  const anchor = direction && direction !== state.direction ? state.top : state.anchor;
  let title = state.title, primary = state.primary;
  if (direction > 0 && top >= 120 && top - anchor >= 36) { title = false; primary = false; }
  else if (direction < 0 && anchor - top >= 28) primary = true;
  const changed = title !== state.title || primary !== state.primary;
  return { top, anchor: changed ? top : anchor, direction, title, primary, settledAt: changed ? now + 220 : state.settledAt };
}
