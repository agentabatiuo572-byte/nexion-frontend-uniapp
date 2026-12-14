import type { DeviceKind } from "@/store/types";
import { GIFT_TRIAL_SOURCE } from "@/api/device-e3-api";

type SlotDevice = {
  source?: string;
  kind: DeviceKind;
  activatedAt: number | null;
  activationUnconfirmed?: boolean;
  pendingDeactivate?: boolean;
};

export function isGiftTrialDevice(device: { source?: string }): boolean {
  return device.source === GIFT_TRIAL_SOURCE;
}

/** Every activated instance keeps its slot until actual deactivation, including while waiting for its task. */
export function isActiveSlotDevice(device: SlotDevice): boolean {
  return isGiftTrialDevice(device) || device.activatedAt !== null;
}

/** Immediate, irreversible trial termination is never a slot swap or ordinary deactivation. */
export function isOrdinaryActiveDevice(device: SlotDevice): boolean {
  return !isGiftTrialDevice(device) && device.activatedAt !== null;
}

/** A remote lifecycle row without its activation timestamp must be reconciled before activation. */
export function requiresActivationConfirmation(device: Pick<SlotDevice, "activationUnconfirmed">): boolean {
  return device.activationUnconfirmed === true;
}

/** Phones activate through current-installation calibration, never as purchased inventory. */
export function isActivatableInventoryDevice(device: SlotDevice): boolean {
  return !isGiftTrialDevice(device) && device.kind !== "phone" && device.activatedAt === null && !requiresActivationConfirmation(device);
}
