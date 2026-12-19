<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import type { SortKey, StatusFilter } from "../stores/orders";
import { useOrdersStore } from "../stores/orders";

const SEARCH_DELAY_MS = 300;

const orders = useOrdersStore();

const filters: StatusFilter[] = ["All", "Pending", "In Progress", "Completed"];

const search = ref(orders.query.q);
let timer: ReturnType<typeof setTimeout> | undefined;

function countOf(filter: StatusFilter): number {
  return filter === "All" ? orders.counts.all : orders.counts[filter];
}

// Typing waits 300 ms for a pause, then asks the store once.
watch(search, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    if (search.value !== orders.query.q) void orders.setSearch(search.value);
  }, SEARCH_DELAY_MS);
});

// The store can reset the search itself (for example after an order is created).
watch(
  () => orders.query.q,
  (q) => {
    if (q !== search.value) {
      clearTimeout(timer);
      timer = undefined;
      search.value = q;
    }
  },
);

function clearSearch(): void {
  search.value = "";
}

const sorts: { key: SortKey; label: string }[] = [
  { key: "priority", label: "Priority" },
  { key: "due", label: "Due date" },
  { key: "newest", label: "Newest" },
];

function sortLabel(key: SortKey, label: string): string {
  if (orders.query.sort !== key) return label;
  return orders.query.reverse ? `${label} ↑` : `${label} ↓`;
}

onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="toolbar">
    <div class="row">
      <div role="group" aria-label="Filter by status" class="chips">
        <button
          v-for="f in filters"
          :key="f"
          type="button"
          class="chip"
          :class="{ on: orders.query.filter === f }"
          :aria-pressed="orders.query.filter === f"
          @click="orders.setFilter(f)"
        >
          {{ f }} {{ countOf(f) }}
        </button>
      </div>
      <div role="group" aria-label="Sort orders" class="chips">
          <span class="sort-title">Sort by</span>
          <button v-for="srt in sorts" :key="srt.key" type="button" class="chip" :class="{ on: orders.query.sort === srt.key }" :aria-pressed="orders.query.sort === srt.key" @click="orders.setSort(srt.key)">{{ sortLabel(srt.key, srt.label) }}</button>
        </div>
        <div class="search">
        <label for="f-search">Search by ID or product</label>
        <input
          id="f-search"
          v-model="search"
          type="search"
          maxlength="100"
          placeholder="For example ORD-1002 or hinge"
          @keydown.esc="clearSearch"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  margin: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px 16px;
}

.chips {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.chip {
  min-height: var(--target-min);
  padding: 0 14px;
  border-radius: var(--radius-md);
  font-size: 13px;
  border: 1px solid var(--color-border-input);
  background: #fff;
  color: var(--color-ink);
}

.chip.on {
  border-color: var(--color-ink);
  background: var(--color-ink);
  color: #fff;
}

.chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.range {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.range-title {
  font-size: 12px;
  color: var(--color-muted);
}

.range-button {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 170px;
}

.range-button.bad {
  border-color: var(--color-error);
}

.caret {
  font-size: 11px;
}

.range-panel {
  position: absolute;
  top: 100%;
  left: 0;
  z-index: 10;
  margin-top: 4px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 220px;
  background: #fff;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  box-shadow: 0 6px 20px rgba(16, 24, 40, 0.12);
}

.range-help {
  margin: 0;
  font-size: 12px;
  color: var(--color-muted);
}

.range-actions {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field label {
  font-size: 12px;
  color: var(--color-muted);
}

.field input {
  min-height: var(--target-min);
  padding: 0 10px;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  font-size: 14px;
  background: #fff;
  color: var(--color-ink);
}

.field input[aria-invalid="true"] {
  border-color: var(--color-error);
}

.range-error {
  flex: 1 1 100%;
  margin: 0;
  font-size: 13px;
  color: var(--color-error);
}

.search {
  margin-left: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 0 1 260px;
  min-width: 180px;
}

.search label {
  font-size: 12px;
  color: var(--color-muted);
}

.search input {
  min-height: var(--target-min);
  padding: 0 12px;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  font-size: 14px;
  background: #fff;
  color: var(--color-ink);
  width: 100%;
}
</style>
