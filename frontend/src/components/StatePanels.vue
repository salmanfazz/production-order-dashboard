<script setup lang="ts">
import { computed } from "vue";
import { WAKING_MESSAGE, useOrdersStore } from "../stores/orders";
import { formatDate } from "../lib/dates";
import { useScreenState } from "../lib/useScreenState";

const emit = defineEmits<{ "new-order": [] }>();

const orders = useOrdersStore();
const state = useScreenState();

const q = computed(() => orders.query.q.trim());
const noMatchText = computed(() => {
  const { filter } = orders.query;
  const subject = q.value ? `"${q.value}"` : "this filter";
  const among = filter !== "All" ? ` among ${filter.toLowerCase()} orders` : "";
  const { from: dueFrom, to: dueTo } = orders.appliedRange;
  let dates = "";
  if (orders.rangeActive) {
    if (dueFrom && dueTo) dates = ` due from ${formatDate(dueFrom, true)} to ${formatDate(dueTo, true)}`;
    else if (dueFrom) dates = ` due on or after ${formatDate(dueFrom, true)}`;
    else dates = ` due on or before ${formatDate(dueTo, true)}`;
  }
  return `Nothing matches ${subject}${among}${dates}.`;
});
const reassure = computed(() => orders.error !== WAKING_MESSAGE);
</script>

<template>
  <div v-if="state.panel === 'loading'" data-panel="loading" class="skeleton" aria-busy="true">
    <div role="status" class="loading-text">Loading orders...</div>
    <div class="bone head"></div>
    <div v-for="k in 5" :key="k" class="bone row"></div>
  </div>

  <div v-else-if="state.panel === 'error'" data-panel="error" role="alert" class="panel error">
    <strong class="error-title">Orders could not be loaded</strong>
    <span class="body">{{ orders.error }}<template v-if="reassure"> Nothing was lost. Check your connection and try again.</template></span>
    <button type="button" class="btn error-btn" @click="orders.fetch()">Try again</button>
  </div>

  <div v-else-if="state.panel === 'empty'" data-panel="empty" class="panel center">
    <strong>No production orders yet</strong>
    <span class="body">Create the first order. It will be ranked here by priority.</span>
    <button id="btn-new-empty" type="button" class="btn dark" @click="emit('new-order')">New order</button>
  </div>

  <div v-else-if="state.panel === 'noMatch'" data-panel="noMatch" role="status" class="panel center">
    <strong>No orders match</strong>
    <span class="body">{{ noMatchText }}</span>
    <button type="button" class="btn outline" @click="orders.clearFilters()">Clear filters</button>
  </div>

  <div v-else-if="state.inlineError" data-panel="inline-error" role="alert" class="inline">
    <span class="inline-text">{{ orders.error }} The list may be out of date.</span>
    <button type="button" class="btn error-btn" @click="orders.fetch()">Try again</button>
  </div>
</template>

<style scoped>
.skeleton {
  margin: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.loading-text {
  font-size: 13px;
  color: var(--color-muted);
}

.bone {
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg, var(--color-skeleton) 0%, #f3f5f7 50%, var(--color-skeleton) 100%);
  background-size: 200% 100%;
  animation: shimmer 1.4s ease-in-out infinite;
}

.bone.head {
  height: 36px;
}

.bone.row {
  height: 52px;
}

@keyframes shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bone {
    animation: none;
    background: var(--color-skeleton);
  }
}

.panel {
  margin: 0 12px;
  padding: 24px 16px;
  background: #f3f6f9;
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  text-align: center;
}

.panel strong {
  font-weight: 600;
}

.panel.error {
  padding: 16px;
  background: var(--color-error-soft);
  align-items: flex-start;
  text-align: left;
}

.error-title {
  color: var(--color-error);
}

.body {
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-muted);
}

.error .body {
  color: var(--color-ink-soft);
}

.btn {
  min-height: var(--target-min);
  padding: 0 16px;
  border-radius: var(--radius-md);
  font-size: 14px;
  font-weight: 500;
}

.btn.dark {
  border: 0;
  background: var(--color-ink);
  color: #fff;
  padding: 0 18px;
}

.btn.outline {
  border: 1px solid var(--color-ink);
  background: #fff;
  color: var(--color-ink);
}

.btn.error-btn {
  border: 1px solid var(--color-error);
  background: #fff;
  color: var(--color-error);
}

.inline {
  margin: 0 12px;
  padding: 4px 4px 4px 14px;
  background: var(--color-error-soft);
  border-radius: var(--radius-md);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
}

.inline-text {
  font-size: 13px;
  color: var(--color-error);
}
</style>
