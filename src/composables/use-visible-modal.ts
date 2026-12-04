import { computed, inject, provide, shallowReactive, shallowRef, watch, type InjectionKey, type Ref } from "vue";

export type ModalKind = "modal" | "strong-reminder";
type Page = ReturnType<typeof getCurrentPages>[number];
type ModalHost = { route: Ref<string>; page: Ref<Page | undefined>; layers: Map<object, ModalKind> };
const registerLayerKey: InjectionKey<(kind: ModalKind) => () => void> = Symbol("visible-modal-layer");
const hosts = shallowReactive(new Set<ModalHost>());
const platformLayers = shallowReactive(new Set<Page>());
export const visibleModalHost = computed(() => Array.from(hosts)[hosts.size - 1]);
const platformOccupied = computed(() => {
  const page = visibleModalHost.value?.page.value;
  return !!page && platformLayers.has(page);
});
export const visibleModalOccupied = computed(() => !!visibleModalHost.value?.layers.size || platformOccupied.value);
export const otherVisibleModalOccupied = computed(() => platformOccupied.value
  || Array.from(visibleModalHost.value?.layers.values() ?? []).includes("modal"));

/** Retained page trees keep their own registrations without occupying the visible page. */
export function useVisibleModalHost(active: () => boolean, chassisRoute: Ref<string>) {
  const route = computed(() => chassisRoute.value.split("?")[0]);
  const page = shallowRef<Page>();
  const layers = shallowReactive(new Map<object, ModalKind>());
  const host = { route, page, layers };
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

export function useModalRegistration() {
  return inject(registerLayerKey, null);
}

/** Uni's image viewer renders outside the chassis. */
export function holdPlatformModal() {
  const page = getCurrentPages().slice(-1)[0];
  if (!page) return () => {};
  platformLayers.add(page);
  return () => { platformLayers.delete(page); };
}
