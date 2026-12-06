export const SUPPORT_EMAILS = {
  support: "support@cs.uvel.ai",
  billing: "billing@pay.uvel.ai",
  official: "service@uvel.ai",
} as const;

export type SupportEmailKind = keyof typeof SUPPORT_EMAILS;

export function openSupportEmail(kind: SupportEmailKind): boolean {
  const target = `mailto:${SUPPORT_EMAILS[kind]}`;
  const runtime = globalThis as typeof globalThis & {
    plus?: { runtime?: { openURL?: (target: string) => void } };
    window?: Window;
  };
  if (typeof runtime.plus?.runtime?.openURL === "function") {
    runtime.plus.runtime.openURL(target);
    return true;
  }
  if (runtime.window) {
    runtime.window.location.href = target;
    return true;
  }
  return false;
}
