<script setup lang="ts">
import AppDialog from "./AppDialog.vue";

defineProps<{ id: string; returnFocus?: string }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
</script>

<template>
  <AppDialog title-id="complete-h" initial-focus="#dlg-complete-cancel" :return-focus="returnFocus" @close="emit('close')">
    <h2 id="complete-h">Complete {{ id }}?</h2>
    <p>Once an order is completed it cannot be changed back.</p>
    <div class="footer">
      <button id="dlg-complete-cancel" type="button" class="btn-outline" @click="emit('close')">Cancel</button>
      <button type="button" class="btn-dark" @click="emit('confirm')">Complete order</button>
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
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.btn-outline,
.btn-dark {
  min-height: 48px;
  border-radius: var(--radius-md);
  font-size: 15px;
}

.btn-outline {
  padding: 0 18px;
  border: 1px solid var(--color-border-input);
  background: #fff;
  color: var(--color-ink);
}

.btn-dark {
  padding: 0 22px;
  border: 0;
  background: var(--color-ink);
  color: #fff;
  font-weight: 500;
}
</style>
