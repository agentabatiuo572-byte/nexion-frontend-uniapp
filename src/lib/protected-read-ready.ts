import { remoteApiEnabled, sessionVault } from "@/api/runtime";
import { remoteAccountScope } from "./remote-account-epoch";

/**
 * A protected display read may start only once the restored session's user is
 * the globally bound account and, when the reading owner passes the account it
 * is bound to, that owner has been rebound too (the global scope moves before
 * the stores rebind). Until then the read is skipped, not failed: no loading,
 * error, snapshot clear, pager step or passive-window entry. Binding clears and
 * rebinds account-scoped stores; visible consumers start or re-run their
 * on-demand reads once the account binding finishes.
 */
export function protectedReadReady(ownerAccountKey?: string): boolean {
  if (!remoteApiEnabled) return true;
  const session = sessionVault.read();
  if (!session?.accessToken) return false;
  const accountKey = `user:${session.user.userId}`;
  return remoteAccountScope.accountKey() === accountKey
    && (ownerAccountKey === undefined || ownerAccountKey === accountKey);
}
