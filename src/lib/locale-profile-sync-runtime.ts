import { apiRuntimeClientOrigin, profileApi, remoteApiEnabled, sessionVault } from "@/api/runtime";
import { useApp } from "@/store/app";
import { useConfig } from "@/store/config";
import { useProfile } from "@/store/profile";
import { useLocaleStore } from "@/store/locale";
import type { LocaleCode } from "@/i18n";
import { ref } from "vue";
import { canHydrateProfileLocale, trackProfileLocaleHydration } from "./locale-profile-hydration";
import { createLocaleProfileSync, type LocaleProfileScope } from "./locale-profile-sync";

function sessionAccountId(): string | null {
  if (!remoteApiEnabled) return null;
  const session = sessionVault.read();
  return session ? `user:${session.user.userId}` : null;
}

function currentScope(): LocaleProfileScope | null {
  const accountId = sessionAccountId();
  if (!accountId) return null;
  const app = useApp();
  if (String(app.accountKey) !== accountId) return null;
  return { accountId, revision: sessionVault.revision() };
}

function isEnabled(language: string): boolean {
  return useConfig().offeredLocales.some((entry) => entry.code === language);
}

export const profileLocaleSyncState = ref<"idle" | "syncing" | "failed">("idle");
const anonymous = "anonymous";
const pendingPrefix = `nexgrid-pending-profile-language-v1:${JSON.stringify(apiRuntimeClientOrigin)}:`;
type PendingSelection = { language: string; id: string };
const volatileSelections = new Map<string, PendingSelection | null>();
let hydrationFailed = false;

function usesTabStorage(owner: string): boolean {
  // #ifdef H5
  if (owner === anonymous) return true;
  // #endif
  return false;
}

function pendingSelection(owner: string): PendingSelection | null {
  if (volatileSelections.has(owner)) return volatileSelections.get(owner) ?? null;
  try {
    const key = pendingPrefix + owner;
    const value = usesTabStorage(owner)
      ? JSON.parse(sessionStorage.getItem(key) ?? "null")
      : uni.getStorageSync(key);
    const saved = value as Partial<PendingSelection> | null;
    return typeof saved?.language === "string" && typeof saved.id === "string"
      ? { language: saved.language, id: saved.id }
      : null;
  } catch {
    return null;
  }
}

function rememberSelection(owner: string, selection: PendingSelection | null): void {
  try {
    const key = pendingPrefix + owner;
    if (usesTabStorage(owner)) {
      if (selection === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(selection));
    } else if (selection === null) uni.removeStorageSync(key);
    else uni.setStorageSync(key, selection);
    volatileSelections.delete(owner);
  } catch {
    volatileSelections.set(owner, selection);
  }
}

function newSelection(language: string): PendingSelection {
  return { language, id: `${Date.now()}-${Math.random().toString(36).slice(2)}` };
}

function clearSelection(owner: string, selectionId: string): void {
  // Another H5 tab can have already stored a newer choice for this owner.
  if (pendingSelection(owner)?.id === selectionId) rememberSelection(owner, null);
}

function eligibleSelection(owner: string): PendingSelection | null {
  const selection = pendingSelection(owner);
  if (selection && isEnabled(selection.language)) return selection;
  if (selection && useConfig().interfaceLanguages !== null) clearSelection(owner, selection.id);
  return null;
}

const sync = createLocaleProfileSync({
  currentScope,
  isEnabled,
  write: (language) => profileApi.updateLanguage(language),
  onSaved: (language, scope, selectionId) => {
    clearSelection(scope.accountId, selectionId);
    useLocaleStore().applyAccountLocale(language, scope.accountId);
  },
  onState: (state) => { profileLocaleSyncState.value = state; },
});

function requestProfileLocale(selection: PendingSelection, scope: LocaleProfileScope): void {
  rememberSelection(scope.accountId, selection);
  sync.request(selection.language, selection.id);
  trackProfileLocaleHydration(scope, sync.flush().then(() => {
    const pending = sync.pending();
    if (pending?.scope.accountId === scope.accountId) {
      throw new Error("PROFILE_LANGUAGE_SYNC_FAILED");
    }
  }));
}

/** The server subject is derived by the bearer transport; account ids are never sent. */
export function syncExplicitProfileLocale(language: string): void {
  if (!remoteApiEnabled || !isEnabled(language)) return;
  const scope = currentScope();
  const selection = newSelection(language);
  if (!scope) {
    rememberSelection(sessionAccountId() ?? anonymous, selection);
    hydrationFailed = false;
    profileLocaleSyncState.value = "idle";
    return;
  }
  const earlierChoice = pendingSelection(anonymous);
  hydrationFailed = false;
  requestProfileLocale(selection, scope);
  if (earlierChoice) clearSelection(anonymous, earlierChoice.id);
}

export function resetProfileLocaleSyncScope(): void {
  sync.discardInactive();
  hydrationFailed = false;
  profileLocaleSyncState.value = "idle";
}

/** Retire only disabled pending writes; a real profile read replaces their failed barrier. */
export function reconcileProfileLocaleAvailability(): void {
  const discarded = sync.discardDisabled();
  const scope = currentScope();
  if (!scope) return;
  const accountSelection = eligibleSelection(scope.accountId);
  if (discarded || (profileLocaleSyncState.value === "idle" && accountSelection)) {
    hydrateCurrentProfileLocale(undefined, false);
  }
}

/** A completed sign-in reads the account language unless it has an eligible choice to save. */
export function hydrateCurrentProfileLocale(initialOAuthLocale?: LocaleCode, acceptAnonymousChoice = true): void {
  const scope = currentScope();
  if (!scope) {
    profileLocaleSyncState.value = "idle";
    return;
  }
  resetProfileLocaleSyncScope();
  const locale = useLocaleStore();
  const explicitRevision = locale.explicitRevision;
  let accountSelection = eligibleSelection(scope.accountId);
  const anonymousSelection = acceptAnonymousChoice ? pendingSelection(anonymous) : null;
  if (anonymousSelection) {
    if (isEnabled(anonymousSelection.language)) {
      accountSelection = anonymousSelection;
      rememberSelection(scope.accountId, anonymousSelection);
    } else if (!accountSelection && useConfig().interfaceLanguages === null) {
      rememberSelection(scope.accountId, anonymousSelection);
    }
    clearSelection(anonymous, anonymousSelection.id);
  }
  const selection = initialOAuthLocale && isEnabled(initialOAuthLocale)
    ? newSelection(initialOAuthLocale)
    : accountSelection;
  if (selection) {
    requestProfileLocale(selection, scope);
    return;
  }
  // A disabled anonymous preference is still stored locally, but never skips the account GET.
  const hydration = useProfile().ensureRemoteProfile().then((profile) => {
    if (!profile) throw new Error("PROFILE_LANGUAGE_LOAD_FAILED");
    if (!canHydrateProfileLocale(scope, currentScope(), explicitRevision, locale.explicitRevision)) return;
    locale.applyAccountLocale(profile.language, scope.accountId);
    hydrationFailed = false;
  }).catch(() => {
    if (canHydrateProfileLocale(scope, currentScope(), explicitRevision, locale.explicitRevision)) {
      hydrationFailed = true;
      profileLocaleSyncState.value = "failed";
      throw new Error("PROFILE_LANGUAGE_LOAD_FAILED");
    }
  });
  trackProfileLocaleHydration(scope, hydration);
}

export function retryCurrentProfileLocale(): void {
  sync.discardInactive();
  const pending = sync.pending();
  if (pending && !isEnabled(pending.language)) {
    sync.discardDisabled();
    hydrateCurrentProfileLocale(undefined, false);
    return;
  }
  if (hydrationFailed) {
    hydrateCurrentProfileLocale(undefined, false);
    return;
  }
  const scope = currentScope();
  if (pending && scope && pending.scope.accountId === scope.accountId) {
    const selection = eligibleSelection(scope.accountId);
    if (selection) requestProfileLocale(selection, scope);
    else hydrateCurrentProfileLocale(undefined, false);
  }
}
