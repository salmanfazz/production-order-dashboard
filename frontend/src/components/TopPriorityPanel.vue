<script setup lang="ts">
import { useOrdersStore } from "../stores/orders";
import { dueWord } from "../lib/dates";
import OverdueBadge from "./OverdueBadge.vue";
import StatusPill from "./StatusPill.vue";

const emit = defineEmits<{ info: [] }>();

const orders = useOrdersStore();
</script>

<template>
  <section v-if="orders.top.length > 0" class="panel" aria-labelledby="top-h">
    <div class="head">
      <div class="title">
        <h2 id="top-h">Work on these first</h2>
        <button id="btn-score-top" type="button" class="info" aria-label="How the score is built" @click="emit('info')">
          <span aria-hidden="true" class="mark">?</span>
        </button>
      </div>
      <div class="hint">The three open orders with the highest priority score.</div>
    </div>
    <article v-for="o in orders.top" :key="o.id" class="card">
      <div
        class="badge"
        :class="{ high: o.priorityLevel === 'High', medium: o.priorityLevel === 'Medium', low: o.priorityLevel === 'Low' }"
      >
        <span class="score">{{ o.priorityScore }}</span>
        <span class="level">{{ o.priorityLevel }}</span>
      </div>
      <div class="body">
        <div class="line">
          <span class="id">{{ o.id }}</span>
          <strong class="product">{{ o.product }}</strong>
          <StatusPill :status="o.status" />
          <OverdueBadge v-if="o.overdue" />
        </div>
        <div class="reason">{{ o.priorityReason ?? dueWord(o.daysUntilDue) }}</div>
      </div>
    </article>
  </section>
</template>

<style scoped>
.panel {
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 16px;
}

.title {
  display: flex;
  align-items: center;
  gap: 2px;
}

h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}

.info {
  min-width: var(--target-min);
  min-height: var(--target-min);
  margin: -8px 0;
  border: 0;
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  color: var(--color-ink-soft);
}

.mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1.5px solid var(--color-muted);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
}

.hint {
  font-size: 13px;
  color: var(--color-muted);
}

.card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 12px 0 6px;
  border-top: 1px solid var(--color-border-soft);
}

.badge {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: var(--radius-lg);
}

.badge.high {
  background: var(--color-error-soft);
  color: var(--color-error);
}

.badge.medium {
  background: var(--color-warn-soft);
  color: var(--color-warn-ink);
}

.badge.low {
  background: var(--color-skeleton);
  color: var(--color-ink-soft);
}

.score {
  font-size: 22px;
  font-weight: 600;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.level {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.body {
  flex: 1 1 260px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.id {
  font-family: var(--font-mono);
  font-size: 13px;
  color: var(--color-muted);
}

.product {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.reason {
  font-size: 13px;
  color: var(--color-muted);
}
</style>
