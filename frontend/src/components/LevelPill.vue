<script setup lang="ts">
import type { Level } from "../api/types";

defineProps<{ level: Level }>();
</script>

<template>
  <span class="pill" :class="{ high: level === 'High', medium: level === 'Medium', low: level === 'Low' }">{{ level }}</span>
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

.high {
  background: var(--color-error-soft);
  color: var(--color-error);
}

.medium {
  background: var(--color-warn-soft);
  color: var(--color-warn-ink);
}

.low {
  background: var(--color-skeleton);
  color: var(--color-ink-soft);
}
</style>
