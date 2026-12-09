import { onScopeDispose, shallowRef, watch } from "vue";
import { remoteApiEnabled, supportApi } from "@/api/runtime";
import type { ConvMessage } from "@/domain/support";
import { createAbortController } from "@/lib/abort-controller-compat";
import { foregroundReadAllowed } from "@/lib/foreground-read";
import { remoteAccountScope } from "@/lib/remote-account-epoch";
import { useApp } from "@/store/app";

export type AdvisorAvatar = { adminId: number; revision?: ConvMessage["senderAvatar"] };

function avatarKey(avatar: AdvisorAvatar): string {
  const { adminId, revision } = avatar;
  return revision ? `${adminId}:${revision.assetId}:${revision.version}` : String(adminId);
}

function revoke(source: string) {
  if (source.startsWith("blob:") && typeof URL !== "undefined") URL.revokeObjectURL(source);
}

export function useAdvisorAvatars(avatars: () => (AdvisorAvatar | null)[], active: () => boolean) {
  const app = useApp();
  const sources = shallowRef(new Map<string, string>());
  const failed = new Set<string>();
  const pending = new Map<string, AbortController>();

  function clear() {
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    failed.clear();
    for (const source of sources.value.values()) revoke(source);
    sources.value = new Map();
  }

  function forget(key: string) {
    const source = sources.value.get(key);
    if (!source) return;
    const next = new Map(sources.value);
    next.delete(key);
    sources.value = next;
    revoke(source);
  }

  function update() {
    const requested = new Map(avatars().flatMap(avatar => avatar ? [[avatarKey(avatar), avatar] as const] : []));
    for (const [key, controller] of pending) {
      if (requested.has(key)) continue;
      pending.delete(key);
      controller.abort();
    }
    for (const key of failed) if (!requested.has(key)) failed.delete(key);
    for (const key of sources.value.keys()) if (!requested.has(key)) forget(key);
    if (!remoteApiEnabled || !active() || !foregroundReadAllowed()) return;
    const account = remoteAccountScope.snapshot();
    for (const [key, avatar] of requested) {
      if (pending.has(key) || failed.has(key) || sources.value.has(key)) continue;
      const controller = createAbortController();
      pending.set(key, controller);
      const current = () => pending.get(key) === controller && remoteAccountScope.isCurrent(account);
      void supportApi.authorAvatarContent(avatar.adminId, controller.signal).then(source => {
        if (current()) sources.value = new Map(sources.value).set(key, source);
        else revoke(source);
      }).catch(() => {
        if (current()) failed.add(key);
      }).finally(() => {
        if (pending.get(key) === controller) pending.delete(key);
      });
    }
  }

  watch(() => app.accountBindingEpoch, clear, { flush: "sync" });
  watch([avatars, active, foregroundReadAllowed, () => app.accountBindingEpoch], update, { immediate: true });
  onScopeDispose(clear);

  return {
    source: (avatar: AdvisorAvatar | null) => avatar ? sources.value.get(avatarKey(avatar)) ?? null : null,
    reject: (avatar: AdvisorAvatar | null) => {
      if (!avatar) return;
      const key = avatarKey(avatar);
      failed.add(key);
      forget(key);
    },
  };
}
