<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { ApiError } from "../api/client";
import { useAuthStore } from "../stores/auth";

const auth = useAuthStore();
const router = useRouter();

const email = ref("");
const password = ref("");
const error = ref("");
const submitting = ref(false);

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  error.value = "";
  submitting.value = true;
  try {
    await auth.login(email.value.trim(), password.value);
    await router.push("/");
  } catch (e) {
    if (e instanceof ApiError && e.code === 401) error.value = "Invalid email or password.";
    else if (e instanceof ApiError) error.value = e.message;
    else error.value = "Something went wrong. Please try again.";
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <main class="login-page">
    <form class="card" novalidate @submit.prevent="onSubmit">
      <h1>Production orders</h1>
      <p class="lead">Sign in to continue.</p>

      <div class="field">
        <label for="login-email">Email</label>
        <input
          id="login-email"
          v-model="email"
          type="email"
          name="email"
          autocomplete="username"
          required
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? 'login-error' : undefined"
        />
      </div>

      <div class="field">
        <label for="login-password">Password</label>
        <input
          id="login-password"
          v-model="password"
          type="password"
          name="password"
          autocomplete="current-password"
          required
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="error ? 'login-error' : undefined"
        />
      </div>

      <p v-if="error" id="login-error" class="error" role="alert">{{ error }}</p>

      <button type="submit" class="submit" :disabled="submitting">
        {{ submitting ? "Signing in..." : "Sign in" }}
      </button>
    </form>
  </main>
</template>

<style scoped>
.login-page {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.card {
  width: 100%;
  max-width: 400px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 28px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

h1 {
  margin: 0;
  font-size: 24px;
  font-weight: 600;
}

.lead {
  margin: -10px 0 0;
  font-size: 13px;
  color: var(--color-muted);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

label {
  font-size: 12px;
  color: var(--color-muted);
}

input {
  min-height: var(--target-min);
  padding: 0 12px;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  font-size: 14px;
  background: var(--color-surface);
  color: var(--color-ink);
  width: 100%;
}

.error {
  margin: 0;
  font-size: 13px;
  color: var(--color-error);
}

.submit {
  min-height: var(--target-min);
  width: 100%;
  padding: 0 18px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: #fff;
  font-size: 15px;
  font-weight: 500;
}

.submit:disabled {
  opacity: 0.7;
}
</style>
