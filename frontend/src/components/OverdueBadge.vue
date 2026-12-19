<script setup lang="ts"></script>

<template>
  <span class="overdue">Overdue</span>
</template>

<style scoped>
.overdue {
  display: inline-block;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: 11px;
  font-weight: 600;
  background: var(--color-error-soft);
  color: var(--color-error);
  white-space: nowrap;
}
</style>
