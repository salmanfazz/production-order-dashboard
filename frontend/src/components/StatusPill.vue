<script setup lang="ts">
import type { Status } from "../api/types";

defineProps<{ status: Status }>();
</script>

<template>
  <span class="pill" :class="{ pending: status === 'Pending', progress: status === 'In Progress', done: status === 'Completed' }">{{ status }}</span>
</template>

<style scoped>
.pill {
  display: inline-block;
  padding: 2px 10px;
  border-radius: var(--radius-pill);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}

.pending {
  background: var(--color-skeleton);
  color: var(--color-ink-soft);
}

.progress {
  background: var(--color-accent-soft);
  color: var(--color-accent-ink);
}

.done {
  background: var(--color-ok-soft);
  color: var(--color-ok-ink);
}
</style>
