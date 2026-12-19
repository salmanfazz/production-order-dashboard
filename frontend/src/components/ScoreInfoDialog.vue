<script setup lang="ts">
import { PRIORITY } from "../lib/priorityPreview";
import AppDialog from "./AppDialog.vue";

defineProps<{ returnFocus?: string }>();
const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <AppDialog title-id="calc-h" initial-focus="#dlg-close-score" :return-focus="returnFocus" max-width="480px" @close="emit('close')">
    <h2 id="calc-h">How the score is built</h2>
    <p>
      Score from 0 to 100. The due date is the main signal: it adds up to {{ PRIORITY.dueWeight }} points, and a larger quantity
      adds up to {{ PRIORITY.quantityWeight }}. Orders due more than {{ PRIORITY.horizonDays }} days out get no due-date points.
      Orders due today or overdue get all {{ PRIORITY.dueWeight }}. A score of 100 means maximum urgency plus maximum
      workload (due today or overdue, and {{ PRIORITY.quantityCap.toLocaleString("en-US") }} units or more), not overdue alone.
      Completed orders have no score.
    </p>
    <p>High is {{ PRIORITY.high }} and above. Medium is {{ PRIORITY.medium }} to {{ PRIORITY.high - 1 }}. Low is below {{ PRIORITY.medium }}.</p>
    <p>Select an order in the table to see how its own score is built.</p>
    <div class="footer">
      <button id="dlg-close-score" type="button" class="btn-dark" @click="emit('close')">Close</button>
    </div>
  </AppDialog>
</template>

<style scoped>
h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

p {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--color-ink-soft);
}

.footer {
  display: flex;
  justify-content: flex-end;
}

.btn-dark {
  min-height: 48px;
  padding: 0 22px;
  border-radius: var(--radius-md);
  border: 0;
  background: var(--color-ink);
  color: #fff;
  font-size: 15px;
  font-weight: 500;
}
</style>
