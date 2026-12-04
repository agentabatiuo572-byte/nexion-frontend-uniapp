<template>
  <view class="nx-home-indicator" aria-hidden="true" />
</template>

<style scoped>
/* Reserve the bottom gesture / safe-area spacer (--nx-tray-bottom) without drawing a
   home-indicator pill: the OS renders its own indicator on App, and H5 leaves it blank. */
.nx-home-indicator {
  height: var(--nx-tray-bottom, 22px);
  box-sizing: border-box;
  pointer-events: none;
}
</style>
