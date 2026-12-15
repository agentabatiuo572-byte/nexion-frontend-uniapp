import { computed, ref, shallowRef, watch } from "vue";
import { useT } from "@/i18n/use-t";
import { dateLocale, fmt } from "@/i18n/format";
import { formatGiftTrialEndedAt } from "@/components/earn/gift-trial-display";
import { deviceName } from "@/lib/device-copy";
import { canControlDevice } from "@/lib/device-control-platform";
import { isGiftTrialDevice } from "@/lib/device-slot-policy";
import type { OwnedGiftTrial } from "@/api/device-e3-api";
import { useApp } from "@/store/app";
import type { Device } from "@/store/types";
import { confirm as uiConfirm, toast } from "@/store/ui";
import { deviceE3Api, remoteApiEnabled, taskAssignmentApi } from "@/api/runtime";
import { getDeviceId } from "@/lib/device-id";
import { useComputeV2Copy } from "@/i18n/compute-v2";
import { isSettledRejection } from "@/api/errors";
import { captureAccountScope, isCurrentAccountScope } from "@/lib/account-scope";
import type { RemoteAccountRequest } from "@/lib/remote-account-epoch";
import { acquireDeviceCommandKey, finishDeviceCommand } from "@/lib/device-command-key";

/**
 * 取消激活(及仓库激活)的单一实现:设备仓库行与赚取页设备操作面板共用。
 * 确认无任务 → 二次确认；作业状态未知 → 提示重试；有任务 → `sheetDevice` 驱动 DeviceDeactivateSheet
 * (等任务完成 / 强制停用 / 返回),由调用方就地挂载该弹层。
 */
export function useDeviceDeactivation() {
  const t = useT();
  const computeCopy = useComputeV2Copy();
  const app = useApp();
  const deferredCommandInFlight = ref<Set<string>>(new Set());
  const sheetDevice = ref<Device | null>(null);
  const giftTrialConfirmation = shallowRef<{ target: Device | OwnedGiftTrial; account: RemoteAccountRequest } | null>(null);
  const giftTrialTarget = computed(() => giftTrialConfirmation.value?.target ?? null);
  const giftTrialSubmitting = computed(() => {
    const target = giftTrialTarget.value;
    return !!target && app.giftTrialStopState("deviceId" in target ? target.deviceId : target.id) === "submitting";
  });
  watch(() => app.accountBindingEpoch, () => { giftTrialConfirmation.value = null; }, { flush: "sync" });

  function cancelGiftTrialStop() {
    if (!giftTrialSubmitting.value) giftTrialConfirmation.value = null;
  }

  /** Only a confirmation from the gift trial dialog can dispatch this command. */
  async function confirmGiftTrialStop() {
    const confirmation = giftTrialConfirmation.value;
    if (!confirmation || giftTrialSubmitting.value) return;
    try {
      await app.stopGiftTrial(confirmation.target, confirmation.account, (result, endedAt) => {
        const copy = t.value.giftTrial;
        if (result === "not-applied") toast.warn(copy.stopNotApplied, copy.stillRunning);
        else if (result === "changed") toast.warn(copy.stopChanged);
        else if (result === "rejected") toast.warn(copy.stopFailed);
        else if (result === "expired") toast.success(copy.endedTitle, formatGiftTrialEndedAt("EXPIRED", endedAt, copy, dateLocale()));
        else toast.success(copy.endedTitle);
      });
    } finally {
      if (giftTrialConfirmation.value === confirmation) giftTrialConfirmation.value = null;
    }
  }

  function deferredCommandSlot(device: Device, accountKey: string, version: number): string {
    return `${accountKey.trim().toLowerCase()}:deactivate-after-task:${device.id}:${version}`;
  }

  function deferredCommandBusy(device: Device): boolean {
    if (!Number.isSafeInteger(device.rowVersion) || Number(device.rowVersion) < 0) return false;
    return deferredCommandInFlight.value.has(deferredCommandSlot(device, app.accountKey, Number(device.rowVersion)));
  }

  function usesSimulatedStop(device: Device): boolean {
    return device.currentTask ? device.currentTask.executionMode === "SIMULATED"
      : app.remoteComputeProtocolVersion === 3 && !device.recoveryPending;
  }

  async function handleDeactivate(d: Device | OwnedGiftTrial) {
    if ("deviceId" in d || isGiftTrialDevice(d)) {
      if (!giftTrialSubmitting.value && app.canStopGiftTrial(d)) {
        // Owner reads can update the fleet row in place while confirmation is open.
        giftTrialConfirmation.value = { target: { ...d }, account: app.captureRemoteAccountRequest() };
      }
      return;
    }
    if (!canControlDevice(d)) return;
    if (remoteApiEnabled && deferredCommandBusy(d)) return;
    if (remoteApiEnabled && d.pendingDeactivate && !usesSimulatedStop(d)) {
      toast.info(fmt(t.value.deactivateSheet.toastScheduled, { name: deviceName(t.value, d) }));
      return;
    }
    // Running task → dedicated sheet offering wait / force / cancel.
    if (d.currentTask) {
      sheetDevice.value = d;
      return;
    }
    const tasksConfirmed = !remoteApiEnabled || app.remoteAssignmentStatus === "ready"
      || (app.remoteAssignmentStatus === "loading" && app.remoteAssignmentHasSnapshot);
    if (!tasksConfirmed) {
      toast.error(t.value.myDevices.inventoryRemoteMutationFailed);
      return;
    }
    const ok = await uiConfirm({
      title: fmt(t.value.myDevices.inventoryConfirmDeactivateTitle, { deviceName: deviceName(t.value, d) }),
      message: t.value.myDevices.inventoryConfirmDeactivateMsg,
      confirmLabel: t.value.myDevices.inventoryConfirmDeactivateOk,
      cancelLabel: t.value.myDevices.inventoryConfirmDeactivateCancel,
    });
    if (ok && remoteApiEnabled) await runRemoteDeviceCommand(d, "deactivate");
    else if (ok) {
      if (app.deactivateDevice(d.id)) toast.success(fmt(t.value.myDevices.inventoryToastDeactivated, { deviceName: deviceName(t.value, d) }));
      else toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg); // 没落盘 = 没停用,设备还在跑,别宣布已停用
    }
  }

  function onSheetWait() {
    const d = sheetDevice.value;
    if (!d || isGiftTrialDevice(d) || !canControlDevice(d)) return;
    if (remoteApiEnabled) {
      void runRemoteDeferredCommand(d);
      return;
    }
    app.scheduleDeactivation(d.id);
    toast.success(fmt(t.value.deactivateSheet.toastScheduled, { name: deviceName(t.value, d) }));
    sheetDevice.value = null;
  }

  async function runRemoteDeferredCommand(d: Device): Promise<boolean> {
    if (!canControlDevice(d)) return false;
    if (!Number.isSafeInteger(d.rowVersion) || Number(d.rowVersion) < 0) {
      toast.error(t.value.myDevices.inventoryRemoteMutationFailed);
      return false;
    }
    const accountKey = app.accountKey;
    const scope = captureAccountScope();
    const version = Number(d.rowVersion);
    const slot = deferredCommandSlot(d, accountKey, version);
    if (deferredCommandInFlight.value.has(slot)) return false;
    deferredCommandInFlight.value.add(slot);
    sheetDevice.value = null;
    const key = acquireDeviceCommandKey(accountKey, "deactivate-after-task", d.id, version);
    const current = () => isCurrentAccountScope(scope) && accountKey === app.accountKey;
    const confirmed = (status: "PENDING_DEACTIVATE" | "DEACTIVATED") => {
      if (!current()) return false;
      const row = app.devices.find((entry) => entry.id === d.id);
      if (!row) return status === "DEACTIVATED";
      return status === "DEACTIVATED" ? row.activatedAt === null : row.activatedAt !== null;
    };
    const finish = (status: "PENDING_DEACTIVATE" | "DEACTIVATED") => {
      finishDeviceCommand(accountKey, "deactivate-after-task", d.id, version);
      toast.success(status === "PENDING_DEACTIVATE"
        ? fmt(t.value.deactivateSheet.toastScheduled, { name: deviceName(t.value, d) })
        : fmt(t.value.myDevices.inventoryToastDeactivated, { deviceName: deviceName(t.value, d) }));
    };
    try {
      const result = await deviceE3Api.deactivateAfterTask(Number(d.id), version, key);
      if (result.status === "ACTIVE") throw new Error("DEVICE_DEFERRED_RESPONSE_INVALID");
      if (!current()) return false;
      app.invalidateRemoteTaskAssignments();
      if (!await app.refreshRemoteFleet() || !confirmed(result.status)) {
        throw new Error("DEVICE_DEFERRED_DEACTIVATION_NOT_CONFIRMED");
      }
      finish(result.status);
      return true;
    } catch (cause) {
      if (!current()) return false;
      app.invalidateRemoteTaskAssignments();
      // A lost response or 409 is retried with the same durable key first. A
      // successful replay proves the command was accepted without a duplicate.
      try {
        const replay = await deviceE3Api.deactivateAfterTask(Number(d.id), version, key);
        if (replay.status === "ACTIVE") throw new Error("DEVICE_DEFERRED_RESPONSE_INVALID");
        if (current() && await app.refreshRemoteFleet() && confirmed(replay.status)) {
          finish(replay.status);
          return true;
        }
      } catch {
        // Continue to the authoritative fleet readback below.
      }
      try {
        if (current() && await app.refreshRemoteFleet()) {
          const row = app.devices.find((entry) => entry.id === d.id);
          if (current() && row?.activatedAt === null) {
            finish("DEACTIVATED");
            return true;
          }
        }
      } catch {
        // Keep the stable key while command and readback remain uncertain.
      }
      if (isSettledRejection(cause)) finishDeviceCommand(accountKey, "deactivate-after-task", d.id, version);
      if (current()) toast.error(t.value.myDevices.inventoryRemoteMutationFailed);
      return false;
    } finally {
      deferredCommandInFlight.value.delete(slot);
    }
  }

  async function onSheetForce() {
    const d = sheetDevice.value;
    if (!d || isGiftTrialDevice(d) || !canControlDevice(d)) return;
    if (remoteApiEnabled) await runRemoteDeviceCommand(d, "deactivate");
    else if (app.deactivateDevice(d.id)) {
      toast.warn(fmt(t.value.deactivateSheet.toastForced, { name: deviceName(t.value, d) }));
    } else {
      toast.error(t.value.errors.txNotSavedTitle, t.value.errors.txNotSavedMsg);
    }
    sheetDevice.value = null;
  }

  async function runRemoteDeviceCommand(d: Device, operation: "activate" | "deactivate"): Promise<boolean> {
    if (isGiftTrialDevice(d) || !canControlDevice(d)) return false;
    if (!Number.isSafeInteger(d.rowVersion) || Number(d.rowVersion) < 0) {
      toast.error(t.value.myDevices.inventoryRemoteMutationFailed);
      return false;
    }
    const accountKey = app.accountKey;
    const scope = captureAccountScope();
    const version = Number(d.rowVersion);
    const key = acquireDeviceCommandKey(accountKey, operation, d.id, version);
    const expectedActive = operation === "activate";
    const confirmed = () => {
      if (!isCurrentAccountScope(scope) || accountKey !== app.accountKey) return null;
      const current = app.devices.find((entry) => entry.id === d.id);
      if (!current) return null;
      if (expectedActive) return current.activatedAt !== null ? "ACTIVE" : null;
      if (current.activatedAt === null) return "DEACTIVATED";
      return current.pendingDeactivate ? "PENDING_DEACTIVATE" : null;
    };
    const finish = (status: "ACTIVE" | "PENDING_DEACTIVATE" | "DEACTIVATED") => {
      finishDeviceCommand(accountKey, operation, d.id, version);
      const message = status === "ACTIVE"
        ? fmt(t.value.myDevices.inventoryToastActivated, { deviceName: deviceName(t.value, d) })
        : status === "PENDING_DEACTIVATE"
          ? fmt(t.value.deactivateSheet.toastScheduled, { name: deviceName(t.value, d) })
          : fmt(t.value.myDevices.inventoryToastDeactivated, { deviceName: deviceName(t.value, d) });
      toast.success(message);
    };
    let simulatedClosing = false;
    try {
      if (operation === "activate") {
        await deviceE3Api.activate(Number(d.id), version, app.slotCap, key);
      } else if (usesSimulatedStop(d)) {
        const result = await taskAssignmentApi.stopSimulatedTask(Number(d.id), false, d.kind === "phone" ? getDeviceId() : undefined);
        simulatedClosing = result.simulationState === "CLOSING";
      } else {
        await deviceE3Api.deactivate(Number(d.id), version, key);
      }
      if (!isCurrentAccountScope(scope) || accountKey !== app.accountKey) return false;
      app.invalidateRemoteTaskAssignments();
      await app.refreshRemoteFleet();
      if (simulatedClosing) {
        finishDeviceCommand(accountKey, operation, d.id, version);
        if (isCurrentAccountScope(scope)) toast.info(computeCopy.value.stopping);
        return true;
      }
      const status = confirmed();
      if (!status) throw new Error(operation === "activate"
        ? "DEVICE_ACTIVATION_NOT_CONFIRMED"
        : "DEVICE_DEACTIVATION_NOT_CONFIRMED");
      finish(status);
      return true;
    } catch (cause) {
      if (!isCurrentAccountScope(scope) || accountKey !== app.accountKey) return false;
      app.invalidateRemoteTaskAssignments();
      try {
        await app.refreshRemoteFleet();
        const status = confirmed();
        if (status) {
          finish(status);
          return true;
        }
      } catch {
        // Preserve the original command key while both command and readback remain uncertain.
      }
      if (isSettledRejection(cause)) finishDeviceCommand(accountKey, operation, d.id, version);
      toast.error(t.value.myDevices.inventoryRemoteMutationFailed);
      return false;
    }
  }

  return { sheetDevice, deferredCommandBusy, handleDeactivate, onSheetWait, onSheetForce, runRemoteDeviceCommand,
    giftTrialTarget, giftTrialSubmitting, cancelGiftTrialStop, confirmGiftTrialStop,
    canStopGiftTrial: app.canStopGiftTrial, giftTrialStopState: app.giftTrialStopState };
}
