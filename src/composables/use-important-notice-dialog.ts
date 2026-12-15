import { computed, shallowRef, watch, type InjectionKey, type Ref } from "vue";
import { useAdvisorAvatars, type AdvisorAvatar } from "./use-advisor-avatars";
import { useConversations } from "@/store/conversations";
import { useImportantNotice } from "@/store/important-notice";
import { useLocaleStore } from "@/store/locale";

export const importantNoticeVisibleKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol("important-notice-visible");

/** Only the visible chassis renders and acknowledges a notice. Retained pages own no avatar requests. */
export function useImportantNoticeDialog(active: () => boolean) {
  const store = useImportantNotice();
  const locale = useLocaleStore();
  const notice = computed(() => active() ? store.notice : null);
  const snapshot = computed(() => store.notice);
  const level = computed(() => notice.value?.eventKey.match(/^VRANK_(V[1-8])$/)?.[1] ?? null);
  const card = shallowRef<{ name: string; nameless: boolean; avatar: AdvisorAvatar } | null>(null);
  const avatars = useAdvisorAvatars(() => [card.value?.avatar ?? null], active);
  const advisor = computed(() => card.value && { name: card.value.name, nameless: card.value.nameless, avatarSrc: avatars.source(card.value.avatar) });
  const avatarFailed = () => avatars.reject(card.value?.avatar ?? null);

  watch(notice, async value => {
    card.value = null;
    if (!value?.advisorId) return;
    const assignment = await useConversations().refreshAdvisor();
    if (value !== notice.value || assignment?.assignmentState !== "ASSIGNED" || assignment.currentAdvisorId !== value.advisorId) return;
    const name = assignment.currentAdvisorName?.trim();
    const named = !!name && (locale.code === "zh" || !/\p{Script=Han}/u.test(name));
    card.value = {
      name: named ? name : store.copy.advisor,
      nameless: !named,
      avatar: { adminId: value.advisorId, revision: assignment.currentAdvisorAvatar },
    };
  }, { immediate: true, flush: "post" });

  return { snapshot, notice, shown: store.shown, level, advisor, avatarFailed, copy: computed(() => store.copy), busy: computed(() => store.busy),
    act: store.act, dismiss: store.dismiss };
}
