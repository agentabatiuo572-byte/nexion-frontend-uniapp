import { computed, getCurrentInstance, inject, onUnmounted, ref, watch, type ComponentInternalInstance, type ComponentPublicInstance, type InjectionKey, type Ref } from "vue";
import { onHide as pageHide, onShow as pageShow, onUnload as pageUnload } from "@dcloudio/uni-app";
import { onHide, onShow, TAB_LIFECYCLE } from "./use-tab-page-lifecycle";
import { useScrollGrowProgress } from "./use-scroll-grow-progress";

/** The chassis's own scrolling state, for one-shot motion that must not start mid-scroll (NxTickNumber). */
export const CHASSIS_SCROLLING: InjectionKey<Readonly<Ref<boolean>>> = Symbol("chassis-scrolling");
/** True while the important-notice dialog covers this chassis: loops under its blurred scrim stand still (03 §3.5). */
export const importantNoticeVisibleKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol("important-notice-visible");
/** The page's own chassis, to scope uni.createSelectorQuery().in(...) to it: without a scope uni searches the page it
 *  takes as current, which after a browser back on H5 can be the page just left, so nothing on screen is found. */
export const CHASSIS_QUERY_SCOPE: InjectionKey<ComponentPublicInstance> = Symbol("chassis-query-scope");

// uni-app stores a child component's page hooks on the page instance and never removes them. Outside a tab host,
// children share one visibility flag per page, so remounting stage components cannot pile up callbacks.
const pageVisibility = new WeakMap<object, Ref<boolean>>();
export function usePageVisible(): Ref<boolean> {
  if (inject(TAB_LIFECYCLE, null)) {
    // The tab host drops these hooks when the child unmounts.
    const visible = ref(false);
    onShow(() => { visible.value = true; });
    onHide(() => { visible.value = false; });
    return visible;
  }
  const instance = getCurrentInstance();
  // H5 exposes the page as $pageInstance; the App runtime keeps it at instance.root.
  const page = (instance as (ComponentInternalInstance & { $pageInstance?: ComponentInternalInstance }) | null)?.$pageInstance ?? instance?.root ?? instance;
  if (!page) return ref(true);
  let visible = pageVisibility.get(page);
  if (!visible) {
    const shared = ref(true);
    pageShow(() => { shared.value = true; }, page);
    pageHide(() => { shared.value = false; }, page);
    pageUnload(() => { shared.value = false; }, page);
    pageVisibility.set(page, shared);
    visible = shared;
  }
  return visible;
}

/**
 * Continuous decorative loops (online dots, job equalizer, provisioning spinner, gauge ripple, rocket) run only while
 * their element is on screen and the page is shown. Bind `elRef` to the owning element and add a paused class when
 * `running` is false. H5 observes the DOM node (clipping by scroll containers counts as off-screen); the App logic
 * layer has no IntersectionObserver, so it observes `selector` on this instance through uni.createIntersectionObserver.
 */
export function useLoopsInView(selector: string) {
  const { elRef, inView } = useScrollGrowProgress({ threshold: 0, fallbackInView: false });
  const domObserver = typeof IntersectionObserver !== "undefined";
  const nativeInView = ref(false);
  let nativeObserver: UniNamespace.IntersectionObserver | null = null;
  const instance = getCurrentInstance();
  if (!domObserver) watch(elRef, (element) => {
    nativeObserver?.disconnect();
    nativeObserver = null;
    nativeInView.value = false;
    if (!element || !instance) return;
    // Entering along the edge can report ratio 0; the second threshold fires once the element moves further in.
    nativeObserver = uni.createIntersectionObserver(instance.proxy, { thresholds: [0, 0.01] }).relativeToViewport();
    nativeObserver.observe(selector, (result) => { nativeInView.value = result.intersectionRatio > 0; });
  }, { flush: "post" });
  onUnmounted(() => { nativeObserver?.disconnect(); nativeObserver = null; });
  const pageVisible = usePageVisible();
  const covered = inject(importantNoticeVisibleKey, null);
  const running = computed(() => pageVisible.value && !covered?.value && (domObserver ? inView.value : nativeInView.value));
  return { elRef, running };
}
