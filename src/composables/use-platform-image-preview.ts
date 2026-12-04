import { onScopeDispose } from "vue";
import { onShow, onUnload } from "./use-tab-page-lifecycle";
import { holdPlatformModal } from "./use-visible-modal";

export function usePlatformImagePreview() {
  let close: (() => void) | undefined;
  const release = () => {
    close?.();
    close = undefined;
  };
  // #ifdef APP-PLUS
  // The native viewer's launch callback precedes dismissal. Use the same page
  // return hook as the conversation viewer's reading-position restoration.
  onShow(release);
  // #endif
  onUnload(release);
  onScopeDispose(release);

  return (options: UniApp.PreviewImageOptions) => {
    release();
    const unlock = holdPlatformModal();
    let observer: MutationObserver | undefined;
    const end = () => {
      observer?.disconnect();
      unlock();
      if (close === end) close = undefined;
    };
    close = end;
    // #ifdef H5
    // Uni's H5 viewer mounts its own root and unmounts it on dismissal. Its
    // success callback precedes the mount, so observe that root's lifetime.
    let mounted = false;
    let root: HTMLElement | null = null;
    const observe = () => {
      const viewer = document.getElementById("u-a-p");
      if (viewer && viewer !== root) {
        root = viewer;
        observer?.disconnect();
        observer?.observe(root, { childList: true });
      }
      if (root?.childElementCount) mounted = true;
      else if (mounted) end();
    };
    observer = new MutationObserver(observe);
    observer.observe(document.body, { childList: true });
    observe();
    // #endif
    try {
      uni.previewImage({ ...options, fail: cause => { end(); options.fail?.(cause); } });
    } catch (cause) {
      end();
      throw cause;
    }
  };
}
