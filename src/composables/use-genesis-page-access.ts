import { computed, onUnmounted, ref, watch } from "vue";
import { onHide } from "@dcloudio/uni-app";
import { navReset } from "@/lib/route";
import { currentBoundAccountScope } from "@/lib/account-scope";
import { protectedReadReady } from "@/lib/protected-read-ready";
import { useGenesisConfig } from "@/store/genesis-config";

export function useGenesisPageAccess() {
  const config = useGenesisConfig();
  const checked = ref(false);
  let visit = 0;
  const pending = computed(() => !checked.value || config.readStatus === "idle"
    || !protectedReadReady(currentBoundAccountScope().accountKey));
  const open = computed(() => !pending.value && config.showcaseState === "open");

  function leaveIfUnavailable() {
    if (pending.value || open.value) return;
    void navReset("/pages/index/index");
  }

  async function check(refresh: Promise<unknown>) {
    const current = ++visit;
    await refresh;
    if (current !== visit) return false;
    checked.value = true;
    return open.value;
  }

  function hide() {
    visit += 1;
    checked.value = false;
  }

  watch([pending, open], leaveIfUnavailable);
  onHide(hide);
  onUnmounted(hide);
  return { open, pending, check };
}
