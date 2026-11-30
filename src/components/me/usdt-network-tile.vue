<!-- The USDT network's icon tile (04 §4.4): BEP20 amber hexagon, ERC20 teal diamond. 40px in rows and dialogs, 28px beside
     the network name on the address ticket. Decorative; the network name next to it carries the meaning. -->
<template>
  <NxIconTile :class="{ 'usdt-net-tile--xs': size === 'xs' }" :tone="network === 'BEP20' ? 'amber' : 'teal'" :size="size === 'xs' ? 's' : 'm'">
    <svg v-if="network === 'BEP20'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4z" /><path d="M12 8.2 15.3 10v4L12 15.8 8.7 14v-4z" /></svg>
    <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 18.5 12 12 15.6 5.5 12z" /><path d="M5.5 13.6 12 21.5l6.5-7.9L12 17.2z" /></svg>
  </NxIconTile>
</template>
<script setup lang="ts">
import NxIconTile from "@/components/ui/nx-icon-tile.vue";
import type { UsdtDepositNetwork } from "@/lib/usdt-deposit-display";
withDefaults(defineProps<{ network: UsdtDepositNetwork; size?: "m" | "xs" }>(), { size: "m" });
</script>
<style scoped>
.usdt-net-tile--xs { width: 28px; height: 28px; border-radius: 9px; }
</style>
