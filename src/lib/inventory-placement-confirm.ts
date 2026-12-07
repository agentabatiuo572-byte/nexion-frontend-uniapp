import type { Messages } from "@/i18n/messages/en";
import { fmt } from "@/i18n/format";
import { useApp } from "@/store/app";
import { confirm } from "@/store/ui";

/** Devices a purchase is expected to deliver to Device Inventory instead of activating, at the current free slots (PRD §7.3). */
export type InventoryPlacement = { count: number; full: boolean };

/** Inline checkout/bundle notice for purchases delivering devices to Device Inventory. */
export function inventoryPlacementNotice(t: Messages, placement: InventoryPlacement, restricted = useApp().deviceControlRestricted): string {
  const copy = t.tradein;
  if (placement.full) {
    return restricted ? copy.fullSlotsInventoryNoticeNoReplace : copy.fullSlotsInventoryNotice;
  }
  return fmt(
    restricted ? copy.partialSlotsInventoryNoticeNoReplace : copy.partialSlotsInventoryNotice,
    { count: placement.count },
  );
}

/** Asks before a new order, or before checkout from a bundle, when devices would go to inventory (03 §3.5 决定级). */
export function confirmInventoryPlacement(t: Messages, placement: InventoryPlacement, action: "order" | "checkout", owner?: string, restricted = useApp().deviceControlRestricted): Promise<boolean> {
  const copy = t.tradein;
  return confirm({
    title: placement.full ? copy.inventoryConfirmTitle : fmt(copy.inventoryConfirmPartialTitle, { count: placement.count }),
    message: placement.full
      ? (restricted ? copy.inventoryConfirmBodyNoReplace : copy.inventoryConfirmBody)
      : (restricted ? copy.inventoryConfirmPartialBodyNoReplace : copy.inventoryConfirmPartialBody),
    confirmLabel: action === "order" ? copy.inventoryConfirmOrder : copy.inventoryConfirmCheckout,
    cancelLabel: t.store.coCancel,
    icon: "warn",
    owner,
  });
}
