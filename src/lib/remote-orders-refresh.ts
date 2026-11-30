export type RemoteOrdersRefreshState = "loading" | "confirmed" | "skipped" | "failed";

/**
 * Run one account-scoped order projection refresh and expose only states the
 * Me page can safely render. The store owns account/epoch fencing; this small
 * adapter owns the user-visible loading/error contract.
 */
export async function runRemoteOrdersRefresh(
  refresh: () => Promise<boolean>,
  publish: (state: RemoteOrdersRefreshState) => void,
): Promise<void> {
  publish("loading");
  let confirmed: boolean;
  try {
    confirmed = await refresh();
  } catch {
    publish("failed");
    return;
  }
  publish(confirmed ? "confirmed" : "skipped");
}
