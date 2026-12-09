import { defineStore } from "pinia";
import { ref, type InjectionKey, type Ref } from "vue";
import { useApp } from "./app";
import { trialReservesSlotNow } from "./free-trial";
import { tickOrders } from "./orders";
import { useExchange } from "./exchange";
import { useConfig } from "./config";
import { useGenesisConfig } from "./genesis-config";
import { refreshActivePage, refreshFailedPageSections, hasFailedPageSections } from "@/lib/active-page-refresh";
import { invalidatePassiveTabReads } from "@/lib/passive-read-window";
import { getT } from "@/i18n/use-t";
import { toast } from "./ui";

/**
 * Pull-to-refresh store. Ported from Nexion-prototype/lib/store/refresh.ts
 * (zustand → Pinia). The prototype drove a custom document-touch gesture +
 * pullY/dragging tracking because it ran in a plain web H5; on uni the
 * `<scroll-view refresher-enabled>` owns the gesture + indicator natively on
 * BOTH H5 and App, so this store only needs `isRefreshing` + `refresh()`.
 *
 * `refresh()` advances the same mock simulators the prototype ticked: the app
 * earnings/devices sim, order incubation, and the $NEX exchange rate. A
 * synthetic ~900ms latency gives the native spinner time to feel like a real
 * network fetch. Safe to call concurrently — a second call while one is in
 * flight is a no-op.
 */

const REFRESH_LATENCY_MS = 900;

/**
 * A sub-page header row that lives inside the scrolled content (SubPageHeader) stays put
 * while the chassis pulls the content down: it cancels the pull offset and reports its
 * height, so the gap and the spinner open below it, as on pages with a chassis header.
 */
export interface PullHeaderHold {
  /** Current pull translate, or null when the content carries no transform. */
  pull: Ref<{ y: number; transition: string } | null>;
  /** Height of the in-content header row including its bottom spacing; 0 when none. */
  headerHeight: Ref<number>;
  /** Bumped when a pull may start, so the row re-measures: pages restyle it after data loads. */
  measureRequest: Ref<number>;
}
export const PULL_HEADER_HOLD_KEY: InjectionKey<PullHeaderHold> = Symbol("nx-pull-header-hold");

export const useRefresh = defineStore("refresh", () => {
  const isRefreshing = ref(false);

  async function refresh(): Promise<void> {
    if (isRefreshing.value) return;
    isRefreshing.value = true;
    const app = useApp();
    const epoch = app.accountBindingEpoch;
    try {
      await new Promise<void>((r) => setTimeout(r, REFRESH_LATENCY_MS));
      if (epoch !== app.accountBindingEpoch) return;
      invalidatePassiveTabReads();
      useApp().tick(3500);
      tickOrders(trialReservesSlotNow() ? 1 : 0);
      useExchange().refreshRate();
      // 🔴 下拉刷新在用户心智里就是「重新拉数据」,创世配置(市场开关 / 文案变体)必须一并重读
      //   —— 否则运营已关市场,用户下拉了也纠正不过来,而这正是他会做的第一个自救动作
      //   (独立验收 P1)。config 是共享 store,一处刷新全消费者的 computed 同步更新。
      const genesisConfig = useGenesisConfig();
      // 🔴 平台展示配置同理(2026-08-06 审计 P2 同型):脉搏三格 / 页脚 $/sec 的失败态,
      //   用户第一自救动作就是下拉 —— 等可见页面和失败区块读完再结束刷新。
      // Capture failed sections before healthy page reads enter loading. A
      // healthy read that fails during this pull is not dispatched a second time.
      const [results] = await Promise.all([
        Promise.allSettled([
          refreshFailedPageSections(() => epoch === app.accountBindingEpoch),
          useConfig().refresh(),
          refreshActivePage(),
        ]),
        genesisConfig.refresh().catch(() => {}),
      ]);
      if (epoch !== app.accountBindingEpoch) return;
      // The active route owns remote page data that cannot be inferred from
      // global stores (events, missions, globe, etc.). Await its registered
      // refresh so the spinner only closes after the visible facts are new.
      if (hasFailedPageSections() || (results[0].status === "fulfilled" && results[0].value === true)
        || useConfig().configStatus === "failed"
        || results.some(result => result.status === "rejected")) {
        toast.error(getT().ui.refreshFailed);
      }
    } finally {
      isRefreshing.value = false;
    }
  }

  return { isRefreshing, refresh };
});
