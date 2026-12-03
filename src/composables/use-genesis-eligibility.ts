import { computed, onMounted, onUnmounted, watch, type ComputedRef } from "vue";
import {
  useGenesis,
  GENESIS_ELIGIBILITY_POLICY,
  evaluateGenesisSalePolicy,
  type GenesisGateResult,
} from "@/store/genesis";
import { remoteApiEnabled } from "@/api/runtime";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { registerPageRecovery } from "@/lib/active-page-refresh";
import { useAutoRecovery } from "@/composables/use-auto-recovery";
import { onHide, onShow } from "@/composables/use-tab-page-lifecycle";

/**
 * 创世资格统一投影。生产环境只消费服务端新策略；5174 使用相同字段的离线镜像。
 */

export interface UseGenesisEligibilityResult {
  gate: ComputedRef<GenesisGateResult>;
  eligible: ComputedRef<boolean>;
  /** 新策略固定覆盖一级认购与二级承接。 */
  gatesSecondary: ComputedRef<boolean>;
}

export function useGenesisEligibility(): UseGenesisEligibilityResult {
  const genesis = useGenesis();

  const localGate = computed<GenesisGateResult>(() => evaluateGenesisSalePolicy(GENESIS_ELIGIBILITY_POLICY, {
      accountAgeDays: 0,
      myOwned: genesis.myOwned,
    }));
  const gate = computed<GenesisGateResult>(() => {
    if (!remoteApiEnabled) return localGate.value;
    const remote = genesis.remoteEligibility;
    const capRemaining = remote?.remainingCap ?? 0;
    const eligible = genesis.remoteEligibilityAuthorized && remote?.eligible === true && genesis.remoteHalted !== true;
    return {
      eligible,
      reasons: genesis.remoteEligibilityError ? [genesis.remoteEligibilityError]
        : remote?.reasons ?? ["GENESIS_ELIGIBILITY_UNAVAILABLE"],
      capReached: capRemaining <= 0,
      capRemaining,
    };
  });

  const eligible = computed(() => gate.value.eligible);
  const gatesSecondary = computed(() => true);

  return { gate, eligible, gatesSecondary };
}

export function useGenesisEligibilityRecovery(pullBlocked?: () => boolean) {
  const genesis = useGenesis();
  const denied = () => !!genesis.remoteEligibilityDenial;
  const recover = () => genesis.refreshEligibility(true);
  useAutoRecovery({
    failed: () => genesis.remoteEligibilityReadFailed,
    retry: () => genesis.refreshEligibility(),
    retryNotBefore: genesis.eligibilityRetryNotBefore,
    eventRead: true,
    repeatMs: pullBlocked ? 30_000 : undefined,
    repeatWhile: pullBlocked,
  });
  let visible = false;
  let release = () => {};
  function show() {
    if (visible || !remoteApiEnabled) return;
    visible = true;
    release = registerPageRecovery({
      failed: denied, pending: () => false, retry: recover, quiet: () => false,
    });
    if (denied()) void recover();
  }
  function hide() {
    visible = false;
    release();
  }
  onMounted(show);
  onShow(show);
  onHide(hide);
  onUnmounted(hide);
  watch(foregroundReadAllowed, allowed => {
    if (allowed && visible && denied()) void recover();
  });
}
