<script setup lang="ts">
withDefaults(
  defineProps<{ page: number; pages: number; total: number; from: number; to: number; filtered?: boolean }>(),
  { filtered: false },
);

const emit = defineEmits<{ page: [n: number] }>();
</script>

<template>
  <div v-if="total > 0" class="bar">
    <span class="range">Showing {{ from }} to {{ to }} of {{ total }} {{ total === 1 ? "order" : "orders" }}{{ filtered ? (total === 1 ? " that matches" : " that match") : "" }}</span>
    <nav aria-label="Pagination" class="nav">
      <button type="button" class="btn" :disabled="page <= 1" @click="emit('page', page - 1)">Previous</button>
      <span class="count">Page {{ page }} of {{ pages }}</span>
      <button type="button" class="btn" :disabled="page >= pages" @click="emit('page', page + 1)">Next</button>
    </nav>
  </div>
</template>

<style scoped>
.bar {
  margin: 0 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

.range {
  font-size: 13px;
  color: var(--color-muted);
}

.nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.count {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.btn {
  min-height: var(--target-min);
  padding: 0 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-ink);
  background: #fff;
  color: var(--color-ink);
  font-size: 13px;
  font-weight: 500;
}

.btn:disabled {
  border-color: #c3ccd5;
  background: #f3f6f9;
  color: var(--color-muted-weak);
  font-weight: 400;
}
</style>
