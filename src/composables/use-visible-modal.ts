import { computed, inject, onScopeDispose, provide, shallowReactive, shallowRef, watch, type InjectionKey, type Ref } from "vue";

export type ModalKind = "modal" | "strong-reminder";
type Page = ReturnType<typeof getCurrentPages>[number];
type ModalHost = { route: Ref<string>; page: Ref<Page | undefined>; layers: Map<object, ModalKind>; exits: Set<object> };
const registerExitKey: InjectionKey<() => () => void> = Symbol("visible-modal-exit");
const registerLayerKey: InjectionKey<(kind: ModalKind) => () => void> = Symbol("visible-modal-layer");
const hosts = shallowReactive(new Set<ModalHost>());
const platformLayers = shallowReactive(new Set<{ page: Page }>());
export const visibleModalHost = computed(() => Array.from(hosts)[hosts.size - 1]);
const platformOccupied = computed(() => {
  const page = visibleModalHost.value?.page.value;
  return Array.from(platformLayers).some(layer => layer.page === page);
});
export const visibleModalOccupied = computed(() => !!visibleModalHost.value?.layers.size || platformOccupied.value);
/** Automatic dialogs wait for the previous mask to finish leaving. */
export const visibleModalExiting = computed(() => !!visibleModalHost.value?.exits.size);
export const otherVisibleModalOccupied = computed(() => platformOccupied.value
  || Array.from(visibleModalHost.value?.layers.values() ?? []).includes("modal"));

/** Retained page trees keep their own registrations without occupying the visible page. */
export function useVisibleModalHost(active: () => boolean, chassisRoute: Ref<string>) {
  const route = computed(() => chassisRoute.value.split("?")[0]);
  const page = shallowRef<Page>();
  const layers = shallowReactive(new Map<object, ModalKind>());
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
    page.value = getCurrentPages().slice(-1)[0];
    hosts.add(host);
    onCleanup(() => { hosts.delete(host); });
  }, { immediate: true, flush: "sync" });
}

/** A dialog opened by the page component itself sits above its own chassis and has no host to inject, so it holds the
 *  visible page instead. */
export function useModalRegistration(): (kind: ModalKind) => () => void {
  return inject(registerLayerKey, () => holdPlatformModal(), false);
}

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

/** Uni's image viewer renders outside the chassis. */
export function holdPlatformModal() {
  const page = getCurrentPages().slice(-1)[0];
  if (!page) return () => {};
  const layer = { page };
  platformLayers.add(layer);
  return () => { platformLayers.delete(layer); };
}
