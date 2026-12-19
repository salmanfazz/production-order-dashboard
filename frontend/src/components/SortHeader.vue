<script setup lang="ts">
import { computed } from "vue";
import { SORTS, sortAria, type SortKey } from "../lib/sorting";

const props = defineProps<{ sortKey: SortKey; active: boolean; reverse: boolean }>();
const emit = defineEmits<{ sort: [key: SortKey] }>();

const info = computed(() => SORTS[props.sortKey]);
const arrow = computed(() => info.value.arrows[props.reverse ? 1 : 0]);
</script>

<template>
  <button
    type="button"
    class="sort"
    :class="{ on: active }"
    :aria-label="sortAria(sortKey, active, reverse)"
    @click="emit('sort', sortKey)"
  >
    <span>{{ info.label }}</span>
    <span class="arrow" aria-hidden="true">{{ active ? arrow : "↕" }}</span>
  </button>
</template>

<style scoped>
.sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: var(--target-min);
  margin: -8px 0;
  padding: 0 4px;
  border: 0;
  background: transparent;
  font: inherit;
  font-weight: 600;
  color: var(--color-muted);
  white-space: nowrap;
}

.sort.on {
  color: var(--color-ink);
}

.arrow {
  width: 1em;
  text-align: center;
  font-weight: 400;
  opacity: 0.55;
}

.sort.on .arrow {
  opacity: 1;
}
</style>
