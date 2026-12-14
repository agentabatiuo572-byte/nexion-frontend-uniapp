<!--
  GiftTrialDetailLoading — static two-card structural skeleton for device-detail first read
  (trial-device.html `detail-loading`, DS 03 §3.4).
-->
<template>
  <view class="gift-detail-loading">
    <view class="gift-detail-loading__hero nx-soft-glass" role="status" aria-live="polite" :aria-label="t.earn.deviceLoading">
      <view class="gift-detail-loading__top" aria-hidden="true">
        <view class="gift-detail-loading__sk gift-detail-loading__sk--tag" />
        <view class="gift-detail-loading__sk gift-detail-loading__sk--online" />
      </view>
      <view class="gift-detail-loading__art" aria-hidden="true">
        <view class="gift-detail-loading__sk gift-detail-loading__sk--art" />
      </view>
      <view class="gift-detail-loading__sk gift-detail-loading__sk--exp" aria-hidden="true" />
      <view class="gift-detail-loading__stats" aria-hidden="true">
        <view class="gift-detail-loading__stat">
          <view class="gift-detail-loading__sk gift-detail-loading__sk--v1" />
          <view class="gift-detail-loading__sk gift-detail-loading__sk--l1" />
        </view>
        <view class="gift-detail-loading__stat">
          <view class="gift-detail-loading__sk gift-detail-loading__sk--v2" />
          <view class="gift-detail-loading__sk gift-detail-loading__sk--l2" />
        </view>
        <view class="gift-detail-loading__stat">
          <view class="gift-detail-loading__sk gift-detail-loading__sk--v3" />
          <view class="gift-detail-loading__sk gift-detail-loading__sk--l3" />
        </view>
      </view>
      <text class="gift-detail-loading__label">{{ t.earn.deviceLoading }}</text>
    </view>

    <view class="gift-detail-loading__card" aria-hidden="true">
      <view class="gift-detail-loading__sk gift-detail-loading__sk--title" />
      <view class="gift-detail-loading__job">
        <view class="gift-detail-loading__sk gift-detail-loading__sk--job-name" />
        <view class="gift-detail-loading__sk gift-detail-loading__sk--job-bar" />
      </view>
      <view class="gift-detail-loading__sk gift-detail-loading__sk--sub" />
      <view class="gift-detail-loading__sk gift-detail-loading__sk--row" />
      <view class="gift-detail-loading__sk gift-detail-loading__sk--row" />
    </view>
  </view>
</template>

<script setup lang="ts">
import { useT } from "@/i18n/use-t";

const t = useT();
</script>

<style scoped>
.gift-detail-loading {
  display: flex;
  flex-direction: column;
  gap: var(--ui-space-card-gap);
}
.gift-detail-loading__hero {
  border-radius: var(--ui-radius-surface);
  padding: var(--ui-space-inset-hero);
}
.gift-detail-loading__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--v5-space-2);
}
.gift-detail-loading__art {
  height: 176px;
  display: grid;
  place-items: center;
  margin-top: calc(var(--v5-space-1) * -1);
}
.gift-detail-loading__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: var(--v5-space-4);
  padding-top: var(--v5-space-4);
  border-top: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.gift-detail-loading__stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--v5-space-1);
}
.gift-detail-loading__stat + .gift-detail-loading__stat {
  border-left: 1px solid color-mix(in srgb, var(--v5-ink) 8%, transparent);
}
.gift-detail-loading__label {
  display: block;
  margin-top: var(--v5-space-4);
  text-align: center;
  color: var(--v5-ink-3);
  font: var(--ui-type-empty-note-weight) var(--ui-type-empty-note)/var(--ui-type-empty-note-lh) var(--font-v5);
}
.gift-detail-loading__card {
  border-radius: var(--ui-radius-surface);
  background: var(--v5-surface);
  padding: var(--ui-space-inset);
}
[data-theme="light"] .gift-detail-loading__card {
  box-shadow: var(--v5-glass-shadow);
}
.gift-detail-loading__job {
  margin-top: var(--v5-space-2);
  padding: var(--v5-space-3);
  border-radius: var(--v5-radius-s);
  background: var(--v5-surface-2);
}
.gift-detail-loading__sk {
  background: color-mix(in srgb, var(--v5-ink) 8%, transparent);
  border-radius: var(--v5-space-2);
}
.gift-detail-loading__sk--tag { width: 96px; height: 24px; border-radius: var(--v5-radius-full); }
.gift-detail-loading__sk--online { width: 56px; height: 16px; }
.gift-detail-loading__sk--art { width: 150px; height: 110px; border-radius: var(--v5-radius-l); }
.gift-detail-loading__sk--exp { width: 60%; height: 22px; margin-top: var(--v5-space-2); }
.gift-detail-loading__sk--v1 { width: 56px; height: 20px; }
.gift-detail-loading__sk--l1 { width: 48px; height: 12px; }
.gift-detail-loading__sk--v2 { width: 40px; height: 20px; }
.gift-detail-loading__sk--l2 { width: 52px; height: 12px; }
.gift-detail-loading__sk--v3 { width: 48px; height: 20px; }
.gift-detail-loading__sk--l3 { width: 36px; height: 12px; }
.gift-detail-loading__sk--title { width: 34%; height: 22px; }
.gift-detail-loading__sk--job-name { width: 70%; height: 14px; }
.gift-detail-loading__sk--job-bar { width: 100%; height: 3px; margin-top: var(--v5-space-3); }
.gift-detail-loading__sk--sub { width: 46%; height: 14px; margin-top: var(--v5-space-4); }
.gift-detail-loading__sk--row { width: 100%; height: 14px; margin-top: 14px; }
</style>
