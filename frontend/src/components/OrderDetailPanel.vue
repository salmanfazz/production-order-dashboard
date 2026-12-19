<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { OrderEvent } from "../api/types";
import { dueWord, formatDateTime } from "../lib/dates";
import { scrollBehavior } from "../lib/motion";
import { PRIORITY } from "../lib/priorityPreview";
import { useOrdersStore } from "../stores/orders";
import LevelPill from "./LevelPill.vue";
import OverdueBadge from "./OverdueBadge.vue";

const emit = defineEmits<{ close: [] }>();

const orders = useOrdersStore();
const heading = ref<HTMLElement | null>(null);

const id = computed(() => orders.selectedId ?? "");
const order = computed(
  () => orders.items.find((o) => o.id === id.value) ?? orders.top.find((o) => o.id === id.value) ?? null,
);

const title = computed(() => (order.value ? `${order.value.id} ${order.value.product}` : id.value));

const breakdown = computed(() => {
  const o = order.value;
  if (!o || o.status === "Completed" || !o.priorityBreakdown || o.priorityScore === null || o.priorityLevel === null) {
    return null;
  }
  return {
    dueText: `Due date: ${dueWord(o.daysUntilDue)}`,
    duePoints: o.priorityBreakdown.dueDate,
    quantityText: `Quantity: ${o.quantity.toLocaleString("en-US")} unit${o.quantity === 1 ? "" : "s"}`,
    quantityPoints: o.priorityBreakdown.quantity,
    score: o.priorityScore,
    level: o.priorityLevel,
    overdue: o.overdue,
    reason: o.priorityReason,
  };
});

function percent(points: number, weight: number): string {
  return `${Math.round(Math.min(1, Math.max(0, points / weight)) * 100)}%`;
}

/** Newest first, whatever order the server sent them in. */
const feed = computed(() =>
  [...orders.history]
    .sort((a: OrderEvent, b: OrderEvent) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id)
    .map((e) => ({
      key: e.id,
      when: formatDateTime(e.at),
      text: e.type === "CREATED" ? `Created the order as ${e.to}.` : `Changed status from ${e.from ?? "unknown"} to ${e.to}.`,
      actor: e.actor,
    })),
);

// Choosing an order moves focus to the heading and brings the panel into view.
watch(
  () => orders.selectedId,
  async (selected) => {
    if (!selected) return;
    await nextTick();
    const h = heading.value;
    if (!h) return;
    if (typeof h.scrollIntoView === "function") h.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    h.focus({ preventScroll: true });
  },
  { immediate: true, flush: "post" },
);
</script>

<template>
  <section class="detail" aria-labelledby="act-h">
    <div class="top">
      <h2 id="act-h" ref="heading" tabindex="-1">{{ title }}</h2>
      <button type="button" class="close" @click="emit('close')">Close</button>
    </div>

    <div class="columns">
      <div class="score-col">
        <h3>Priority score</h3>
        <div v-if="breakdown" class="breakdown">
          <p v-if="breakdown.reason" class="reason">
            <OverdueBadge v-if="breakdown.overdue" />
            <span>{{ breakdown.reason }}</span>
          </p>
          <div class="part">
            <div class="part-line">
              <span>{{ breakdown.dueText }}</span>
              <strong>{{ breakdown.duePoints }} of {{ PRIORITY.dueWeight }}</strong>
            </div>
            <span class="track"><span class="fill due" :style="{ width: percent(breakdown.duePoints, PRIORITY.dueWeight) }"></span></span>
          </div>
          <div class="part">
            <div class="part-line">
              <span>{{ breakdown.quantityText }}</span>
              <strong>{{ breakdown.quantityPoints }} of {{ PRIORITY.quantityWeight }}</strong>
            </div>
            <span class="track"
              ><span class="fill qty" :style="{ width: percent(breakdown.quantityPoints, PRIORITY.quantityWeight) }"></span
            ></span>
          </div>
          <div class="total">
            <span class="total-label">Priority score</span>
            <span class="total-value">
              <strong>{{ breakdown.score }}</strong>
              <LevelPill :level="breakdown.level" />
            </span>
          </div>
        </div>
        <div v-else-if="order && order.status === 'Completed'" class="muted">
          This order is completed, so it has no priority score.
        </div>
        <div v-else class="muted">The score is not available for this order right now.</div>
      </div>

      <div class="history-col">
        <h3>Activity history</h3>
        <div class="help">
          Every change to {{ id }}, newest first. Each change is recorded automatically with the user who made it.
        </div>
        <p v-if="orders.historyError" class="history-error" role="alert">
          Could not load the history. {{ orders.historyError }}
        </p>
        <p v-else-if="orders.historyLoading" class="muted" role="status">Loading history...</p>
        <p v-else-if="feed.length === 0" class="muted">No changes recorded yet.</p>
        <ol v-else class="feed">
          <li v-for="f in feed" :key="f.key">
            <span class="when">{{ f.when }}</span>
            <div class="what">
              <span class="text">{{ f.text }}</span>
              <span class="actor">by {{ f.actor }}</span>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.detail {
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}

h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  overflow-wrap: anywhere;
}

h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.close {
  min-height: var(--target-min);
  padding: 0 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border-input);
  background: #fff;
  color: var(--color-ink);
  font-size: 13px;
}

.columns {
  display: flex;
  flex-wrap: wrap;
  gap: 20px 40px;
  align-items: flex-start;
}

.score-col {
  flex: 1 1 300px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.history-col {
  flex: 2 1 360px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.breakdown {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.reason {
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: 14px;
  font-weight: 500;
}

.part {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.part-line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}

.part-line strong,
.total-value strong {
  font-variant-numeric: tabular-nums;
}

.track {
  display: block;
  height: 8px;
  border-radius: 4px;
  background: #dce3ea;
}

.fill {
  display: block;
  height: 8px;
  border-radius: 4px;
}

.fill.due {
  background: var(--color-accent);
}

.fill.qty {
  background: #0b5a52;
}

.total {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid var(--color-border);
  padding-top: 8px;
}

.total-label {
  font-weight: 500;
}

.total-value {
  display: flex;
  align-items: center;
  gap: 8px;
}

.total-value strong {
  font-size: 20px;
}

.muted {
  margin: 0;
  font-size: 13px;
  color: var(--color-muted);
}

.history-error {
  margin: 0;
  font-size: 13px;
  color: var(--color-error);
}

.help {
  font-size: 13px;
  line-height: 1.55;
  color: var(--color-ink-soft);
}

.feed {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.feed li {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  padding: 10px 0;
  border-top: 1px solid var(--color-border-soft);
}

.when {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--color-muted);
  width: 132px;
  flex: 0 0 auto;
  padding-top: 2px;
}

.what {
  flex: 1 1 240px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.text {
  line-height: 1.5;
}

.actor {
  font-size: 12px;
  color: var(--color-muted);
}
</style>
