import { defineStore } from "pinia";
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from "vue";
import type { ImportantNotice } from "@/api/important-notice-api";
import { importantNoticeApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { navigateFromOpenDialog } from "@/composables/use-dialog-a11y";
import { visibleModalExiting, visibleModalHost, visibleModalOccupied } from "@/composables/use-visible-modal";
import { serverLanguage, uiLocale } from "@/i18n";
import { importantNoticeCopy } from "@/i18n/important-notice";
import { createAbortController } from "@/lib/abort-controller-compat";
import { advisorChatRoute } from "@/lib/advisor-chat-route";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { openExternalUrl } from "@/lib/open-external";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { navTo } from "@/lib/route";
import { readAccountRow, writeAccountRow } from "./account-scoped-storage";
import { useConversations } from "./conversations";
import { useLocaleStore } from "./locale";
import { reminderDialogAllowed, useStrongReminder } from "./strong-reminder";
import { toast } from "./ui";

const actedKey = "uvel-important-notice-acted-accounts-v1";
const shownKey = "uvel-important-notice-shown:";

// #ifdef H5
// An opener clones sessionStorage into a new tab. A reload of that tab is still the same round.
if (typeof window !== "undefined" && window.opener && window.history.length === 1) {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (navigation?.type === "navigate") {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith(shownKey)) sessionStorage.removeItem(key);
      }
    } catch { /* Storage unavailable: the in-memory round still works. */ }
  }
}
// #endif

export const useImportantNotice = defineStore("importantNotice", () => {
  const reminder = useStrongReminder();
  const locale = useLocaleStore();
  const notice = shallowRef<ImportantNotice | null>(null);
  const manual = ref(false);
  const presented = ref(false);
  const busy = ref(false);
  const active = ref(false);
  const used = ref(false);
  const reading = ref(false);
  const replaying = ref(false);
  const copy = computed(() => importantNoticeCopy(uiLocale(locale.code)));
  let account = "default";
  let requests = createAbortController();
  let readVersion = 0;
  let visit = 0;
  let nativeAttempt: { notice: ImportantNotice; deadline: number; timer: ReturnType<typeof setTimeout> } | null = null;
  const current = () => remoteApiEnabled && protectedReadReady(account);

  // Save before dispatch: the app may be suspended immediately after an external handoff.
  // Keep any unsaved row in memory if this device temporarily refuses storage.
  const unsaved = new Map<string, string[]>();
  function unreported() {
    const stored = unsaved.get(account) ?? readAccountRow<string[]>(actedKey, account);
    return new Set(Array.isArray(stored) ? stored.filter(no => typeof no === "string" && no.trim()) : []);
  }
  function remember(no: string, pending: boolean) {
    const numbers = unreported();
    if (pending) numbers.add(no);
    else numbers.delete(no);
    const row = [...numbers];
    if (writeAccountRow(actedKey, account, row)) unsaved.delete(account);
    else unsaved.set(account, row);
  }
  async function reportActed(no: string) {
    const { signal } = requests;
    try {
      await importantNoticeApi.report(no, "acted", signal);
      if (!signal.aborted && current()) remember(no, false);
    } catch { /* Only this account's next foreground/start retries the acknowledgement. */ }
  }

  // No host during a page handoff is not itself a blocked page. Keep the current read
  // alive, but never present (or keep a candidate) without a visible destination.
  const availability = computed(() => {
    if (!active.value || !foregroundReadAllowed() || manual.value || used.value) return "blocked";
    const route = visibleModalHost.value?.route.value;
    if (!route) return "between";
    return reminderDialogAllowed(route) && !visibleModalOccupied.value && !visibleModalExiting.value
      && reminder.surface !== "dialog" && !reminder.opening ? "ready" : "blocked";
  });
  const canPresent = computed(() => availability.value === "ready");
  const waiting = computed(() => canPresent.value && (!reminder.initialReadSettled || replaying.value));
  const blocksMilestone = computed(() => waiting.value || reading.value || !!notice.value);
  const canRead = computed(() => canPresent.value && !waiting.value && !notice.value);

  // An automatic notice waiting for its badge reserves only the milestone slot.
  function discardPreload() {
    if (notice.value && !manual.value && !used.value) notice.value = null;
  }
  watch(() => locale.code, discardPreload, { flush: "sync" });

  let readDue = true;
  function blockedPageShown() {
    readDue = true;
    readVersion++;
    reading.value = false;
    discardPreload();
  }
  async function refresh() {
    if (reading.value || !current()) return;
    if (!canRead.value) { readDue = true; return; }
    readDue = false;
    const version = ++readVersion;
    reading.value = true;
    try {
      // Let the new visible page register any masks before issuing the GET.
      await nextTick();
      if (version !== readVersion || !current()) return;
      if (!canRead.value) { readDue = true; return; }
      const language = locale.code;
      const result = await importantNoticeApi.pending(serverLanguage(language), requests.signal);
      if (version !== readVersion || language !== locale.code || !current()
          || !result || unreported().has(result.noticeNo)) return;
      if (!canRead.value) { readDue = true; return; }
      manual.value = false;
      notice.value = result;
    } catch { /* No cached candidate or recovery prompt. Wait for the next eligible trigger. */ }
    finally { if (version === readVersion) reading.value = false; }
  }
  watch([availability, canRead], ([state, allowed]) => {
    if (state === "blocked") blockedPageShown();
    else if (state === "between" && notice.value) blockedPageShown();
    else if (allowed && readDue) void refresh();
  }, { flush: "sync" });

  function shown(value: ImportantNotice) {
    if (value !== notice.value || !current()) return false;
    if (presented.value) return true;
    if (!manual.value && !canPresent.value) return false;
    presented.value = true;
    if (manual.value) return true;
    used.value = true;
    // #ifdef H5
    try { sessionStorage.setItem(shownKey + account, "1"); } catch { /* In-memory round remains in force. */ }
    // #endif
    void importantNoticeApi.report(value.noticeNo, "shown", requests.signal).catch(() => { /* shown is best effort */ });
    return true;
  }

  async function openFromNotification(no: string, stillHere: () => boolean) {
    const { signal } = requests;
    const language = locale.code;
    if (!current() || !stillHere()) return false;
    const result = await importantNoticeApi.detail(no, serverLanguage(language), signal).catch(() => null);
    // A tapped row takes over an automatic notice still waiting for its badge; one already on screen stays.
    if (signal.aborted || !current() || language !== locale.code || !stillHere() || !result
        || (notice.value && (manual.value || used.value))) return false;
    manual.value = true;
    notice.value = result;
    return true;
  }

  function endAttempt() {
    if (nativeAttempt) clearTimeout(nativeAttempt.timer);
    nativeAttempt = null;
    busy.value = false;
  }
  function dismiss() {
    endAttempt();
    notice.value = null;
    presented.value = false;
    manual.value = false;
  }
  function cancelManualPreload() {
    if (manual.value && !presented.value) dismiss();
  }
  function finish(value: ImportantNotice, opened: boolean) {
    if (value !== notice.value || !current()) return;
    busy.value = false;
    if (!opened) {
      toast.error(copy.value.openFailed);
      return;
    }
    remember(value.noticeNo, true);
    dismiss();
    void reportActed(value.noticeNo);
  }
  function openIm(value: ImportantNotice, url: string) {
    // #ifdef APP-PLUS
    // openURL has no success callback. Only a background transition within five seconds counts.
    const attempt = { notice: value, deadline: Date.now() + 5_000, timer: setTimeout(endAttempt, 5_000) };
    nativeAttempt = attempt;
    busy.value = true;
    const failed = () => {
      if (nativeAttempt !== attempt) return;
      endAttempt();
      if (Date.now() <= attempt.deadline) finish(value, false);
    };
    try { plus.runtime.openURL(url, failed); } catch { failed(); }
    // #endif
    // #ifdef H5
    let opened = false;
    try { opened = openExternalUrl(url); } catch { /* Popup blocked or unavailable. */ }
    finish(value, opened);
    // #endif
  }
  function appHidden() {
    if (!nativeAttempt) return;
    const { notice: value, deadline } = nativeAttempt;
    endAttempt();
    if (Date.now() <= deadline) finish(value, true);
  }
  async function noticeChatRoute(valid: () => boolean) {
    const conversations = useConversations();
    const route = await advisorChatRoute(conversations);
    if (!valid() || route !== "/pages/support/chat?start=advisor") return route;
    // Match chat.vue: recovering an unresolved send does not create a new conversation.
    const saved = conversations.composer("start:advisor").failedSend;
    if (saved && !saved.settled && await conversations.hasPendingHumanCreate("advisor", saved.text, saved.attachmentId)) return route;
    const outcome = await conversations.refreshCategories(valid, true);
    return outcome === "applied" && conversations.categoryEnabled("advisor") ? route : null;
  }
  async function act() {
    const value = notice.value;
    if (!value || (!manual.value && !used.value) || busy.value || !current()) return;
    const { action } = value;
    if (action.type === "IM") return openIm(value, action.url);
    busy.value = true;
    const valid = () => value === notice.value && current();
    let opened = false;
    try {
      const route = action.type === "PAGE" ? action.route : await noticeChatRoute(valid);
      if (!valid()) return;
      if (!route) return finish(value, false);
      opened = await navigateFromOpenDialog(() => valid() ? navTo(route, { quiet: true }) : Promise.resolve(false));
    } catch { /* Unavailable routes and rejected navigations share one failure message. */ }
    finish(value, opened);
  }

  async function start() {
    if (active.value || !current() || !foregroundReadAllowed()) return;
    const round = ++visit;
    const pending = unreported();
    replaying.value = pending.size > 0;
    active.value = true;
    if (pending.size) {
      await Promise.all([...pending].map(reportActed));
      if (round === visit) replaying.value = false;
    }
  }
  function stop() {
    visit++;
    active.value = false;
  }
  function clearAccount() {
    stop();
    requests.abort();
    requests = createAbortController();
    dismiss();
  }
  function bindAccount(next: string, reason: "resume" | "new-login" = "resume") {
    if (next === account && reason === "resume") return;
    clearAccount();
    account = next;
    used.value = false;
    // #ifdef H5
    try {
      if (reason === "new-login") sessionStorage.removeItem(shownKey + account);
      else used.value = sessionStorage.getItem(shownKey + account) === "1";
    } catch { /* Storage unavailable: the in-memory round still works. */ }
    // #endif
  }
  const unsubscribe = sessionVault.subscribe?.((_previous, next, continuation) => {
    if (!continuation && (!next || account !== `user:${next.user.userId}`)) clearAccount();
  });
  onScopeDispose(() => { unsubscribe?.(); clearAccount(); });

  return { notice, manual, presented, copy, busy, blocksMilestone, shown, dismiss, act, openFromNotification, cancelManualPreload,
    bindAccount, start, stop, appHidden, refresh, blockedPageShown };
});
