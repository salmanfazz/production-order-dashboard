<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import { formatDate } from "../lib/dates";
import { useAuthStore } from "../stores/auth";
import { useOrdersStore } from "../stores/orders";

const emit = defineEmits<{ "new-order": [] }>();

const auth = useAuthStore();
const orders = useOrdersStore();
const router = useRouter();

const today = formatDate(new Date().toISOString().slice(0, 10), true);

const countLine = computed(() => {
  if (orders.error && orders.counts.all === 0) return "Orders unavailable";
  if (orders.loading && orders.counts.all === 0) return "Loading orders...";
  const n = orders.counts.all;
  return `${n} ${n === 1 ? "order" : "orders"}, ${orders.counts.Completed} completed`;
});

const userLine = computed(() => {
  const user = auth.user;
  if (!user) return "";
  const role = user.role.charAt(0).toUpperCase() + user.role.slice(1);
  return `${user.email} (${role})`;
});

async function signOut(): Promise<void> {
  auth.logout();
  orders.reset();
  await router.push("/login");
}
</script>

<template>
  <header class="header">
    <div class="title">
      <h1>Production orders</h1>
      <div class="sub">Today is {{ today }} · {{ countLine }}</div>
    </div>
    <div class="actions">
      <span class="who">Signed in as <strong>{{ userLine }}</strong></span>
      <button id="btn-sign-out" type="button" class="btn-outline" @click="signOut">Sign out</button>
      <button id="btn-new" type="button" class="btn-dark" @click="emit('new-order')">New order</button>
    </div>
  </header>
</template>

<style scoped>
.header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
}

.title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
}

.sub {
  color: var(--color-muted);
  font-size: 13px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.who {
  font-size: 13px;
  color: var(--color-muted);
}

.who strong {
  font-weight: 500;
  color: var(--color-ink);
}

.btn-dark,
.btn-outline {
  min-height: var(--target-min);
  padding: 0 18px;
  border-radius: var(--radius-md);
  font-size: 14px;
  font-weight: 500;
}

.btn-dark {
  border: 0;
  background: var(--color-ink);
  color: #fff;
}

.btn-outline {
  border: 1px solid var(--color-border-input);
  background: #fff;
  color: var(--color-ink);
}

/*
 * On a phone the main action floats at the bottom right, so it is in reach without scrolling back up.
 * The page keeps room under its content for it (DashboardView), and dialogs (z-index 50) cover it.
 */
@media (max-width: 760px) {
  .btn-dark {
    position: fixed;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    z-index: 20;
    min-height: 52px;
    padding: 0 24px;
    border-radius: var(--radius-pill);
    font-size: 15px;
    box-shadow: var(--shadow-popover);
  }
}
</style>
