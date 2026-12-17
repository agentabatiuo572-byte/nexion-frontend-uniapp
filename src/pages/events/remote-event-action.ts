import type { CommandOutcome } from "@/api/errors";
import type { createRemotePageCommandFence } from "@/lib/remote-page-command-fence";

type RemoteEventCommandFence = ReturnType<typeof createRemotePageCommandFence>;

export interface RemoteEventActionOptions {
  fence: RemoteEventCommandFence;
  command(): Promise<CommandOutcome>;
  refresh(): Promise<void> | void;
  onSuccess(): void;
  onFailure(): void;
  /** No answer yet: the list's own read recovery shows the result. */
  onUnknown(): void;
}

/** Applies a remote event mutation without surfacing another account's result. */
export async function runRemoteEventAction({
  fence,
  command,
  refresh,
  onSuccess,
  onFailure,
  onUnknown,
}: RemoteEventActionOptions): Promise<void> {
  const scope = fence.capture();
  if (!fence.isCurrent(scope)) return;

  const outcome = await command();
  if (!fence.isCurrent(scope)) return;
  if (outcome === "refused") {
    onFailure();
    return;
  }

  if (outcome === "done") onSuccess(); else onUnknown();
  try { await refresh(); } catch { /* The result told above stands; refresh owns its recovery UI. */ }
}
