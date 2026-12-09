<template>
  <view
    class="nx-refresher"
    style="transform: translate(-50%, -18px); opacity: 0; transition: transform .28s cubic-bezier(.16,1,.3,1), opacity .2s"
  >
    <view class="nx-refresher-icon">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M21 12a9 9 0 1 1-6.2-8.5" stroke="var(--v5-brand)" stroke-width="2.4" stroke-linecap="round" /><path d="M21 3v6h-6" stroke="var(--v5-brand)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </view>
  </view>
</template>

<style scoped>
/* themed pull-to-refresh indicator — dark chip + brand spinner */
.nx-refresher {
  position: absolute;
  top: 0;
  left: 50%;
  z-index: 5;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  background: var(--v5-surface);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  display: grid;
  place-items: center;
  pointer-events: none;
}
.nx-refresher-icon {
  display: grid;
  place-items: center;
  transition: transform 0.15s;
}
.nx-spinning {
  animation: nx-spin 0.8s linear infinite;
}
@keyframes nx-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
