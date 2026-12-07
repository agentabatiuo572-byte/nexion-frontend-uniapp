import { useApp } from "@/store/app";
import type { Device } from "@/store/types";

/** H5 observes phone lifecycle; purchased devices keep their shared controls unless restricted. */
export function canControlDevice(device: Pick<Device, "kind">): boolean {
  if (device.kind === "unknown") return false;
  // #ifdef H5
  if (device.kind === "phone") return false;
  // #endif
  if (useApp().deviceControlRestricted) return false;
  return true;
}
