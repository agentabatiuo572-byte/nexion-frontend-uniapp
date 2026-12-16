<template>
  <view class="auth-provider-grid" :class="{ 'auth-provider-grid--linked': linked.length, 'auth-provider-grid--stable': preserveAppearance }" :aria-label="t.authOtp.alternativeSignInMethods" :aria-busy="placeholders ? 'true' : undefined">
    <!-- placeholders: static tiles of the final size while the provider list is first read (03 §3.4 初始加载). -->
    <view v-for="n in placeholders" :key="'placeholder-' + n" class="auth-provider auth-provider--placeholder" aria-hidden="true" />
    <view v-if="providers.includes('Passkey')" class="auth-provider" data-provider="Passkey" :class="{ 'auth-provider--linked': linked.includes('Passkey') }" role="button" :tabindex="linked.includes('Passkey') ? -1 : 0" :aria-label="ariaLabel('Passkey')" :aria-disabled="busy || linked.includes('Passkey')" @click="activate('Passkey')" @keydown.enter.prevent="activate('Passkey')" @keydown.space.prevent="activate('Passkey')">
      <view class="auth-provider__icon auth-provider__icon--ink">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="10" r="5" /><path d="M13 10h8M17 10v4M20 10v3" /></svg>
      </view>
      <text class="auth-provider__label">Passkey</text>
      <NxTag v-if="linked.includes('Passkey')" class="auth-provider__status" tone="success" :label="t.thirdParty.linked" />
    </view>

    <view v-if="providers.includes('Google')" class="auth-provider" data-provider="Google" :class="{ 'auth-provider--linked': linked.includes('Google') }" role="button" :tabindex="linked.includes('Google') ? -1 : 0" :aria-label="ariaLabel('Google')" :aria-disabled="busy || linked.includes('Google')" @click="activate('Google')" @keydown.enter.prevent="activate('Google')" @keydown.space.prevent="activate('Google')">
      <view class="auth-provider__icon">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.41Z" /><path fill="#34A853" d="M12 22c2.7 0 4.98-.9 6.63-2.36l-3.24-2.54c-.9.6-2.05.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.62A10 10 0 0 0 12 22Z" /><path fill="#FBBC05" d="M6.39 13.93A6 6 0 0 1 6.08 12c0-.67.11-1.32.31-1.93V7.45H3.04A10 10 0 0 0 2 12c0 1.62.39 3.15 1.04 4.55l3.35-2.62Z" /><path fill="#EA4335" d="M12 5.94c1.47 0 2.79.5 3.82 1.5l2.87-2.87A9.63 9.63 0 0 0 12 2a10 10 0 0 0-8.96 5.45l3.35 2.62C7.18 7.7 9.39 5.94 12 5.94Z" /></svg>
      </view>
      <text class="auth-provider__label">Google</text>
      <NxTag v-if="linked.includes('Google')" class="auth-provider__status" tone="success" :label="t.thirdParty.linked" />
    </view>

    <view v-if="providers.includes('Apple')" class="auth-provider" data-provider="Apple" :class="{ 'auth-provider--linked': linked.includes('Apple') }" role="button" :tabindex="linked.includes('Apple') ? -1 : 0" :aria-label="ariaLabel('Apple')" :aria-disabled="busy || linked.includes('Apple')" @click="activate('Apple')" @keydown.enter.prevent="activate('Apple')" @keydown.space.prevent="activate('Apple')">
      <view class="auth-provider__icon auth-provider__icon--ink">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M17.06 12.43c0-2.6 2.13-3.85 2.23-3.91-1.22-1.78-3.11-2.02-3.78-2.04-1.61-.16-3.14.95-3.96.95-.82 0-2.08-.93-3.42-.9-1.76.02-3.38 1.02-4.29 2.6-1.83 3.18-.47 7.88 1.31 10.46.87 1.27 1.91 2.69 3.27 2.64 1.32-.05 1.81-.85 3.41-.85 1.59 0 2.04.85 3.42.82 1.41-.02 2.31-1.29 3.18-2.56 1-1.47 1.41-2.9 1.43-2.97-.03-.02-2.75-1.06-2.79-4.24ZM14.5 4.74c.73-.88 1.21-2.11 1.08-3.33-1.04.04-2.31.69-3.06 1.57-.67.77-1.26 2.02-1.1 3.22 1.16.09 2.34-.59 3.08-1.46Z" /></svg>
      </view>
      <text class="auth-provider__label">Apple</text>
      <NxTag v-if="linked.includes('Apple')" class="auth-provider__status" tone="success" :label="t.thirdParty.linked" />
    </view>

    <view v-if="providers.includes('Telegram')" class="auth-provider" data-provider="Telegram" :class="{ 'auth-provider--linked': linked.includes('Telegram') }" role="button" :tabindex="linked.includes('Telegram') ? -1 : 0" :aria-label="ariaLabel('Telegram')" :aria-disabled="busy || linked.includes('Telegram')" @click="activate('Telegram')" @keydown.enter.prevent="activate('Telegram')" @keydown.space.prevent="activate('Telegram')">
      <view class="auth-provider__icon">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#229ED9" d="m9.78 16.32-.33 3.68c.48 0 .69-.2.94-.45l2.27-2.17 4.7 3.44c.86.48 1.48.23 1.7-.79l3.08-14.43c.3-1.34-.48-1.87-1.32-1.56L1.6 9.5c-1.3.5-1.29 1.24-.22 1.57L6 12.51l10.73-6.77c.5-.31.97-.14.59.21L9.78 16.32Z" /></svg>
      </view>
      <text class="auth-provider__label">Telegram</text>
      <NxTag v-if="linked.includes('Telegram')" class="auth-provider__status" tone="success" :label="t.thirdParty.linked" />
    </view>
  </view>
</template>

<script setup lang="ts">
import NxTag from "@/components/ui/nx-tag.vue";
import { fmt } from "@/i18n/format";
import { useT } from "@/i18n/use-t";

type AuthProviderLabel = "Passkey" | "Google" | "Apple" | "Telegram";

const t = useT();
const props = withDefaults(defineProps<{ busy?: boolean; preserveAppearance?: boolean; development?: boolean; providers?: AuthProviderLabel[]; linked?: AuthProviderLabel[]; unavailableReason?: string; placeholders?: number }>(), {
  busy: false, preserveAppearance: false, placeholders: 0,
  linked: () => [],
  providers: () => ["Passkey", "Google", "Apple", "Telegram"],
  development: false,
});
const emit = defineEmits<{ (event: "select", provider: AuthProviderLabel): void }>();

function ariaLabel(provider: AuthProviderLabel): string {
  if (props.linked.includes(provider)) return `${provider} · ${t.value.thirdParty.linked}`;
  const name = props.development ? fmt(t.value.authOtp.developmentProviderLabel, { provider }) : provider;
  return props.unavailableReason ? `${name} · ${props.unavailableReason}` : name;
}

function activate(provider: AuthProviderLabel) {
  if (!props.busy && !props.linked.includes(provider)) emit("select", provider);
}
</script>

<style scoped>
.auth-provider-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(70px, 1fr)); gap: 10px; }
.auth-provider { min-width: 0; height: 64px; border-radius: var(--v5-radius-m); background: var(--v5-surface); color: var(--v5-ink-2); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; box-sizing: border-box; transition: transform 0.15s, opacity 0.15s, background-color 0.2s; }
.auth-provider:not([aria-disabled="true"]):active { transform: scale(0.98); opacity: 0.8; }
.auth-provider:focus-visible { outline: 2px solid var(--v5-brand); outline-offset: 2px; }
.auth-provider[aria-disabled="true"] { opacity: 0.5; }
.auth-provider-grid--stable .auth-provider[aria-disabled="true"] { opacity: 1; }
.auth-provider-grid--linked .auth-provider { height: 82px; }
.auth-provider--linked[aria-disabled="true"] { opacity: 1; }
.auth-provider--placeholder { pointer-events: none; }
/* 已绑定 is a status: the shared success NxTag (03 §3.8); the tile grows to hold it. */
.auth-provider__icon { width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; flex: 0 0 20px; }
.auth-provider__icon--ink { color: var(--v5-ink-2); }
/* Entry name under the icon: the list-subtitle role (10 §10.1; 04 §4.4 entry grids). */
.auth-provider__label { max-width: 100%; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: var(--ui-type-list-subtitle-weight) var(--ui-type-list-subtitle)/var(--ui-type-list-subtitle-lh) var(--font-v5); color: var(--v5-ink-3); }
</style>
