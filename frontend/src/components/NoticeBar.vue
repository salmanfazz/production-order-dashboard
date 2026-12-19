<script setup lang="ts">
import { computed } from "vue";
import { useOrdersStore } from "../stores/orders";

const orders = useOrdersStore();

const notice = computed(() => orders.notice);
// The two live regions are always in the page, so a screen reader hears text that is added to them.
// The visible bar is not a live region and its text is hidden from them, so nothing is read twice.
const okText = computed(() => (notice.value?.kind === "ok" ? notice.value.text : ""));
const errorText = computed(() => (notice.value?.kind === "error" ? notice.value.text : ""));
</script>

<template>
  <!-- The live regions are always mounted but out of flow (sr-only), so no space is reserved while there is no notice. -->
  <div class="sr-only" role="status" aria-live="polite">{{ okText }}</div>
  <div class="sr-only" role="alert">{{ errorText }}</div>

  <div v-if="notice" class="notice-wrap">
    <div class="bar" :class="notice.kind">
      <div class="text" aria-hidden="true">{{ notice.text }}</div>
      <button v-if="notice.undo" type="button" class="act" @click="notice.undo()">Undo</button>
      <button v-if="notice.retry" type="button" class="act retry" @click="notice.retry()">Try again</button>
      <button type="button" class="dismiss" @click="orders.dismissNotice()">Dismiss</button>
    </div>
  </div>
</template>

<style scoped>
.notice-wrap {
  position: sticky;
  bottom: 16px;
  z-index: 10;
  align-self: center;
  max-width: min(680px, 100%);
}

.bar {
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  color: #fff;
  border-radius: var(--radius-lg);
  padding: 8px 8px 8px 16px;
  display: flex;
  align-items: center;
  gap: 8px 12px;
  background: var(--color-ink);
  box-shadow: var(--shadow-popover);
  animation: slide-in 0.2s ease-out;
}

.bar.error {
  background: var(--color-error);
}

.text {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 14px;
  line-height: 1.45;
}

.act,
.dismiss {
  min-height: var(--target-min);
  padding: 0 14px;
  border-radius: var(--radius-md);
  font-size: 13px;
  white-space: nowrap;
}

.act {
  border: 1px solid #fff;
  background: #fff;
  color: var(--color-ink);
  font-weight: 600;
}

.act.retry {
  color: var(--color-error);
}

.dismiss {
  border: 1px solid var(--color-border-input);
  background: transparent;
  color: #fff;
}

@keyframes slide-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bar {
    animation: none;
  }
}

@media (max-width: 760px) {
  /* Sit above the floating New order button. */
  .notice-wrap {
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
}

@media (max-width: 520px) {
  .bar {
    flex-wrap: wrap;
  }
}
</style>
