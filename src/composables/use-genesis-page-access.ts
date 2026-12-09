import { computed, onUnmounted, ref, watch } from "vue";
import { onHide } from "@dcloudio/uni-app";
import { navReset } from "@/lib/route";
import { useGenesisConfig } from "@/store/genesis-config";

export function useGenesisPageAccess() {
  const config = useGenesisConfig();
  const checked = ref(false);
  let visit = 0;
  const open = computed(() => checked.value && config.showcaseState === "open");

  function leaveIfUnavailable() {
    if (!checked.value || open.value) return;
    checked.value = false;
    void navReset("/pages/index/index");
  }

  async function check(refresh: Promise<unknown>) {
    const current = ++visit;
    await refresh;
    if (current !== visit) return false;
    checked.value = true;
    leaveIfUnavailable();
    return open.value;
  }

  function hide() {
    visit += 1;
    checked.value = false;
  }

  watch(() => config.showcaseState, leaveIfUnavailable);
  onHide(hide);
  onUnmounted(hide);
  return { open, check };
}
