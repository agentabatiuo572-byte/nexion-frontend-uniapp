import { runPassiveTabRead, invalidatePassiveTabRead, passiveTabReadScope } from '@/lib/passive-tab-read';
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { onHide, onShow } from '@/composables/use-tab-page-lifecycle';
import { promotionApi, remoteApiEnabled, sessionVault, apiRuntimeConfig } from '@/api/runtime';
import type { PublicPromotion } from '@/api/promotion-contracts';
import { useApp } from '@/store/app';
import { useLocaleStore } from '@/store/locale';
import { canPreviewPromotion, createPromotionReadFence, isPromotionActive } from '@/lib/promotion-entry';
import { litePromotion } from '@/lib/promotion-landing';
import { isReadAuthorizationDenial, isTransientReadFailure, readRateLimitDeadline } from '@/lib/remote-read-failure';

/** Shared by the existing catalog/detail/bundle surfaces; no qualification calculation. */
export function usePromotionContext(activityId: Ref<string>, retainPresentation = false) {
  const app = useApp();
  const locale = useLocaleStore();
  const activity = ref<PublicPromotion | null>(null);
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const fence = createPromotionReadFence();
  const denial = ref<unknown>();
  let retryAt = 0;
  let reading = false;
  const retryNotBefore = () => retryAt;
  let visible = true;
  let environmentInvalidated = false;
  watch(() => [apiRuntimeConfig.environment, apiRuntimeConfig.baseUrl], () => {
    environmentInvalidated = true; fence.invalidate(); reading = false; denial.value = undefined; retryAt = 0; activity.value = null; status.value = 'error';
  }, { flush: 'sync' });
  async function refresh(passive: unknown = false, allowDenied = false) {
    if (environmentInvalidated || reading || Date.now() < retryAt || denial.value && !allowDenied) return;
    const ticket = fence.next();
    const id = activityId.value;
    if (!visible || !id) { if (!id) activity.value = null; status.value = 'idle'; return; }
    if (status.value !== 'error') status.value = 'loading';
    if (!remoteApiEnabled) { status.value = 'error'; return; }
    const identity = passiveTabReadScope(false);
    reading = true;
    try {
      const read = () => promotionApi.get(id, !!sessionVault.read());
      const result = await (passive === true ? runPassiveTabRead('promotion-detail', read, { id, authenticated: !!sessionVault.read() }) : (invalidatePassiveTabRead('promotion-detail'), read()));
      if (!visible || !fence.current(ticket) || id !== activityId.value || identity !== passiveTabReadScope(false)) return;
      // Lite: phone rules are dropped; a campaign left with nothing for the web is treated as absent.
      activity.value = isPromotionActive(result) ? litePromotion(result) : null;
      denial.value = undefined; retryAt = 0;
      status.value = 'ready';
    } catch (cause) {
      if (!visible || !fence.current(ticket) || id !== activityId.value || identity !== passiveTabReadScope(false)) return;
      if (isReadAuthorizationDenial(cause)) denial.value = cause;
      if (denial.value || !isTransientReadFailure(cause)) activity.value = null;
      retryAt = readRateLimitDeadline(cause);
      status.value = 'error';
    } finally { if (fence.current(ticket)) reading = false; }
  }
  function reset() {
    fence.invalidate(); reading = false; activity.value = null; status.value = 'idle'; denial.value = undefined; retryAt = 0;
    if (visible) void refresh(true);
  }
  const recoverDenied = () => refresh(false, true);
  watch(activityId, reset);
  watch([() => app.accountKey, () => app.accountBindingEpoch, () => locale.code], reset, { flush: 'sync' });
  onMounted(() => { void refresh(true); });
  onShow(() => { visible = true; void refresh(!denial.value, true); });
  onHide(() => { visible = false; fence.invalidate(); reading = false; if (!retainPresentation && !denial.value) activity.value = null; });
  onBeforeUnmount(() => { visible = false; fence.invalidate(); activity.value = null; });
  const available = computed(() => !environmentInvalidated && status.value === 'ready' && canPreviewPromotion(activity.value));
  return { activity, status, available, refresh, denial, recoverDenied, retryNotBefore };
}
