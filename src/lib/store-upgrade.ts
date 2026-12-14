import type { Product, ProductSeriesCode } from "@/mock/products";
import type { Device, DeviceKind } from "@/store/types";
import { isOrdinaryActiveDevice } from "@/lib/device-slot-policy";
import { getLifecycleSummary } from "@/store/device-lifecycle";

const HARDWARE: readonly DeviceKind[] = ["stellarbox-s1", "stellarbox-pro", "stellarbox-pro-v2", "stellarrack-p1", "stellarrack-p2"];
/** `kind` stays the stable DeviceKind (never a stored display string) so callers
 *  can resolve the localized name at render time — see lib/device-copy.ts. */
type OwnedDevice = Device;
type OfferedProduct = Pick<Product, "id" | "name" | "dailyEarn" | "dailyEarnNEX" | "seriesCode" | "seriesRepresentative">;
const UPGRADE_SERIES: Partial<Record<DeviceKind, ProductSeriesCode>> = {
  "stellarbox-s1": "S1",
  "stellarbox-pro": "PRO",
  "stellarbox-pro-v2": "PRO_V2",
  "stellarrack-p1": "RACK_P1",
  "stellarrack-p2": "RACK_P2",
};
export function activePhoneDailyRate(devices: readonly OwnedDevice[]): number {
  const phone = devices.find((device) => device.kind === "phone" && isOrdinaryActiveDevice(device));
  return phone && Number.isFinite(phone.baseRate) && phone.baseRate > 0 ? phone.baseRate : 0;
}
export function storeYieldMultiplier(targetDaily: number, baseDaily: number): number {
  return Number.isFinite(targetDaily) && Number.isFinite(baseDaily) && baseDaily > 0
    ? Math.floor(targetDaily / baseDaily * 10) / 10 : 0;
}
export function highestOwnedHardware(devices: readonly OwnedDevice[]): OwnedDevice | null {
  return devices.filter((d) => isOrdinaryActiveDevice(d) && HARDWARE.includes(d.kind))
    .reduce<OwnedDevice | null>((best, d) => !best || HARDWARE.indexOf(d.kind) > HARDWARE.indexOf(best.kind) ? d : best, null);
}
export function storeUpgrade<T extends OfferedProduct>(products: readonly T[], devices: readonly OwnedDevice[]) {
  const base = highestOwnedHardware(devices);
  if (!base) return null;
  const baseDaily = getLifecycleSummary(base).dailyRateNow;
  if (baseDaily <= 0) return null;
  const target = HARDWARE.slice(HARDWARE.indexOf(base.kind) + 1)
    .map((kind) => products.find((p) => p.seriesCode === UPGRADE_SERIES[kind] && p.seriesRepresentative)).find((p) => p && Number.isFinite(p.dailyEarn)
      && p.dailyEarn > baseDaily && Number.isFinite(p.dailyEarnNEX) && p.dailyEarnNEX >= 0);
  if (!target) return null;
  return { base, target, multiplier: storeYieldMultiplier(target.dailyEarn, baseDaily) };
}
export type StoreUpgrade = NonNullable<ReturnType<typeof storeUpgrade>>;
