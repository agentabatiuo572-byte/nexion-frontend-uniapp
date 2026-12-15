import { computed, inject, onScopeDispose, provide, shallowReactive, shallowRef, watch, type InjectionKey, type Ref } from "vue";
import { useVisiblePageRoute } from "./use-visible-page-route";

type LayerKind = "modal" | "strong-reminder";
type Page = ReturnType<typeof getCurrentPages>[number];
type ModalHost = { route: Ref<string>; page: Ref<Page | undefined>; layers: Map<object, LayerKind>; exits: Set<object> };

const registerLayerKey: InjectionKey<(kind: LayerKind) => () => void> = Symbol("visible-modal-layer");
const registerExitKey: InjectionKey<() => () => void> = Symbol("visible-modal-exit");
const hosts = shallowReactive(new Set<ModalHost>());
const platformLayers = shallowReactive(new Set<{ page?: Page }>());

export const visibleModalHost = computed(() => Array.from(hosts)[hosts.size - 1]);
const platformOccupied = computed(() => {
  const page = visibleModalHost.value?.page.value;
  return Array.from(platformLayers).some(layer => !layer.page || layer.page === page);
});
export const visibleModalOccupied = computed(() => !!visibleModalHost.value?.layers.size || platformOccupied.value);
/** The visible page's mask is still animating out after its layer closed. Kept apart from visibleModalOccupied, so scroll
 *  locks, popups and the support bubble still release on close; only the iOS 26+ native shell chrome waits for it. */
export const visibleModalExiting = computed(() => !!visibleModalHost.value?.exits.size);
export const otherVisibleModalOccupied = computed(() => platformOccupied.value
  || Array.from(visibleModalHost.value?.layers.values() ?? []).includes("modal"));

/** The retained page tree can register its layers without claiming the visible screen. */
export function useVisibleModalHost(active: () => boolean, chassisRoute: Ref<string>) {
  const visiblePage = useVisiblePageRoute();
  const route = computed(() => visiblePage.route.value || chassisRoute.value);
  const shownPage = shallowRef<Page>();
  const page = computed(() => visiblePage.page.value ?? shownPage.value);
  const layers = shallowReactive(new Map<object, LayerKind>());
  const exits = shallowReactive(new Set<object>());
  const host = { route, page, layers, exits };
  provide(registerExitKey, () => {
    const exit = {};
    exits.add(exit);
    return () => { exits.delete(exit); };
  });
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

/** A dialog opened by the page component itself sits above its own chassis and has no host to inject, so it holds the
 *  visible page instead. */
export function useModalRegistration(): (kind: LayerKind) => () => void {
  return inject(registerLayerKey, () => holdPlatformModal(), false);
}

/** A layer whose mask animates out for `ms` after `open` turns false. Registered in the same synchronous step as the modal
 *  layer's release (both watchers are sync), so no watcher ever sees the page uncovered in between. */
export function useModalExit(open: Ref<boolean>, ms: number) {
  const register = inject(registerExitKey, null);
  if (!register) return;
  let release: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = () => { clearTimeout(timer); release?.(); release = null; };
  watch(open, (isOpen, wasOpen) => {
    end();
    if (isOpen || !wasOpen) return;
    release = register();
    timer = setTimeout(end, ms);
  }, { flush: "sync" });
  onScopeDispose(end);
}

/** Platform overlays are outside the Vue/chassis tree. The caller owns their actual close callback. */
export function holdPlatformModal(scope: "page" | "app" = "page"): () => void {
  const page = scope === "page" ? getCurrentPages().slice(-1)[0] : undefined;
  if (scope === "page" && !page) return () => {};
  const layer = { page };
  platformLayers.add(layer);
  return () => { platformLayers.delete(layer); };
}
