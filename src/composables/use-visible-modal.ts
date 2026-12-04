import { computed, inject, provide, shallowReactive, shallowRef, watch, type InjectionKey, type Ref } from "vue";
import { useVisiblePageRoute } from "./use-visible-page-route";

type LayerKind = "modal" | "strong-reminder";
type Page = ReturnType<typeof getCurrentPages>[number];
type ModalHost = { route: Ref<string>; page: Ref<Page | undefined>; layers: Map<object, LayerKind> };

const registerLayerKey: InjectionKey<(kind: LayerKind) => () => void> = Symbol("visible-modal-layer");
const hosts = shallowReactive(new Set<ModalHost>());
const platformLayers = shallowReactive(new Set<{ page?: Page }>());

export const visibleModalHost = computed(() => Array.from(hosts)[hosts.size - 1]);
const platformOccupied = computed(() => {
  const page = visibleModalHost.value?.page.value;
  return Array.from(platformLayers).some(layer => !layer.page || layer.page === page);
});
export const visibleModalOccupied = computed(() => !!visibleModalHost.value?.layers.size || platformOccupied.value);
export const otherVisibleModalOccupied = computed(() => platformOccupied.value
  || Array.from(visibleModalHost.value?.layers.values() ?? []).includes("modal"));

/** The retained page tree can register its layers without claiming the visible screen. */
export function useVisibleModalHost(active: () => boolean, chassisRoute: Ref<string>) {
  const visiblePage = useVisiblePageRoute();
  const route = computed(() => visiblePage.route.value || chassisRoute.value);
  const shownPage = shallowRef<Page>();
  const page = computed(() => visiblePage.page.value ?? shownPage.value);
  const layers = shallowReactive(new Map<object, LayerKind>());
  const host = { route, page, layers };
  provide(registerLayerKey, kind => {
    const layer = {};
    layers.set(layer, kind);
    return () => { layers.delete(layer); };
  });
  watch(active, (shown, _previous, onCleanup) => {
    if (!shown) return;
    shownPage.value = getCurrentPages().slice(-1)[0];
    hosts.add(host);
    onCleanup(() => { hosts.delete(host); });
  }, { immediate: true, flush: "sync" });
}

export function useModalRegistration() {
  return inject(registerLayerKey, null);
}

/** Platform overlays are outside the Vue/chassis tree. The caller owns their actual close callback. */
export function holdPlatformModal(scope: "page" | "app" = "page"): () => void {
  const page = scope === "page" ? getCurrentPages().slice(-1)[0] : undefined;
  if (scope === "page" && !page) return () => {};
  const layer = { page };
  platformLayers.add(layer);
  return () => { platformLayers.delete(layer); };
}
