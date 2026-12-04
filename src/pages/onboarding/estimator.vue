<template>
  <PhoneOnboardingFlow v-if="options" ref="flow" entry="estimator" :options="options" :visible="visible" />
</template>

<script setup lang="ts">
import { onBackPress, onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { ref } from "vue";
import PhoneOnboardingFlow from "@/components/onboarding/phone-onboarding-flow.vue";
import { navReset } from "@/lib/route";
// #ifndef H5
import { clearNativeRegistrationGiftNotice } from "@/auth/registration-welcome-gift";
// #endif

const options = ref<Record<string, string> | null>(null);
const flow = ref<{ handleBack(event: object): void } | null>(null);
const visible = ref(true);
onLoad((query) => {
  // #ifdef H5
  navReset({ url: "/pages/register/success?download=1", fail: () => {} });
  return;
  // #endif
  options.value = query ?? {};
});
onShow(() => { visible.value = true; });
onHide(() => {
  visible.value = false;
  // #ifndef H5
  clearNativeRegistrationGiftNotice();
  // #endif
});
// #ifndef H5
onUnload(clearNativeRegistrationGiftNotice);
// #endif
onBackPress((event) => {
  flow.value?.handleBack(event);
  return true;
});
</script>
