export type NativeAppPlatform = "ios" | "android";

export function readNativeAppPlatform(): NativeAppPlatform | undefined {
  // #ifdef APP-PLUS
  const name = typeof plus === "undefined" ? undefined : plus.os?.name;
  if (name === "iOS") return "ios";
  if (name === "Android") return "android";
  // #endif
  return undefined;
}

export function readNativePackageVersion(): { build: number; name: string } | undefined {
  // #ifdef APP-PLUS
  const runtime = typeof plus === "undefined" ? undefined : plus.runtime;
  const build = Number(runtime?.versionCode);
  if (Number.isSafeInteger(build) && build > 0) {
    return { build, name: runtime?.version || String(build) };
  }
  // #endif
  return undefined;
}
