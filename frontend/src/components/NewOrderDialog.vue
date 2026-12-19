<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref } from "vue";
import { ApiError } from "../api/client";
import { daysBetween, isRealDate, utcToday } from "../lib/dates";
import { PRIORITY, previewPriority } from "../lib/priorityPreview";
import { useOrdersStore } from "../stores/orders";
import AppDialog from "./AppDialog.vue";

const props = defineProps<{ today?: string; returnFocus?: string }>();
const emit = defineEmits<{ close: [] }>();

// The messages are the server's own, so a rule the form and the server both check reads the same.
const MSG = {
  product: "Enter a product name.",
  productLength: "Use 80 characters or fewer.",
  quantity: "Enter a whole number greater than zero.",
  dueDate: "Pick a due date.",
  dueDatePast: "The due date is in the past. Pick today or later.",
} as const;
const MAX_PRODUCT = 80;
const GENERIC_ERROR = "Something went wrong. Please try again.";

type Field = "product" | "quantity" | "dueDate";
const FIELD_IDS: Record<Field, string> = { product: "f-product", quantity: "f-qty", dueDate: "f-due" };
const ERROR_IDS: Record<Field, string> = { product: "e-product", quantity: "e-qty", dueDate: "e-due" };
const FIELD_ORDER: Field[] = ["product", "quantity", "dueDate"];
const SERVER_FIELD: Record<string, Field> = {
  [MSG.product]: "product",
  [MSG.productLength]: "product",
  [MSG.quantity]: "quantity",
  [MSG.dueDate]: "dueDate",
  [MSG.dueDatePast]: "dueDate",
};

const orders = useOrdersStore();

const today = computed(() => props.today ?? utcToday());
const product = ref("");
// v-model on a number input hands back a number once it parses, so the value is read as text.
const quantity = ref<string | number>("");
const dueDate = ref("");
const errors = reactive<Record<Field, string>>({ product: "", quantity: "", dueDate: "" });
const serverError = ref("");
const pending = ref(false);
const formEl = ref<HTMLFormElement | null>(null);
let gone = false;

onBeforeUnmount(() => {
  gone = true;
});

/** The quantity as a number, or null unless it is a whole number from 1 to 1,000,000. */
function parseQuantity(value: string | number): number | null {
  const trimmed = String(value).trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return n >= 1 && n <= PRIORITY.maxQuantity ? n : null;
}

function dueDateError(value: string): string {
  if (!isRealDate(value)) return MSG.dueDate;
  return daysBetween(today.value, value) < 0 ? MSG.dueDatePast : "";
}

const previewText = computed(() => {
  const n = parseQuantity(quantity.value);
  if (n !== null && isRealDate(dueDate.value) && dueDateError(dueDate.value) === "") {
    const result = previewPriority(n, dueDate.value, today.value);
    if (result) return `Priority if created now: ${result.score} (${result.level}). ${result.reason}`;
  }
  if (n !== null && isRealDate(dueDate.value) && dueDateError(dueDate.value) !== "") return "Pick a due date of today or later to see the priority this order would get.";
  return "Enter a quantity and due date to see the priority this order would get.";
});

function describedBy(field: Field, hint?: string): string | undefined {
  const ids = [errors[field] ? ERROR_IDS[field] : "", hint ?? ""].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

function clearError(field: Field): void {
  errors[field] = "";
}

async function focusField(field: Field): Promise<void> {
  await nextTick();
  document.getElementById(FIELD_IDS[field])?.focus();
}

function validate(): Field | null {
  errors.product = "";
  errors.quantity = "";
  errors.dueDate = "";
  const name = product.value.trim();
  if (name === "") errors.product = MSG.product;
  else if (name.length > MAX_PRODUCT) errors.product = MSG.productLength;
  if (parseQuantity(quantity.value) === null) errors.quantity = MSG.quantity;
  errors.dueDate = dueDateError(dueDate.value);
  return FIELD_ORDER.find((f) => errors[f] !== "") ?? null;
}

/** While the request runs the Create button is disabled and would drop focus; park it on the dialog so Tab stays trapped. */
async function keepFocusInDialog(): Promise<void> {
  await nextTick();
  const active = document.activeElement;
  if (!active || active === document.body || (active instanceof HTMLButtonElement && active.disabled)) {
    formEl.value?.closest<HTMLElement>("[role=dialog]")?.focus();
  }
}

/** Closing is refused while the request runs, so a failure always has a dialog to show itself in. */
function requestClose(): void {
  if (!pending.value) emit("close");
}

async function onSubmit(): Promise<void> {
  if (pending.value) return;
  serverError.value = "";
  const invalid = validate();
  if (invalid) {
    await focusField(invalid);
    return;
  }
  pending.value = true;
  void keepFocusInDialog();
  try {
    await orders.createOrder({
      product: product.value.trim(),
      quantity: parseQuantity(quantity.value) as number,
      dueDate: dueDate.value,
    });
    if (!gone) emit("close");
  } catch (e) {
    if (gone) return;
    if (e instanceof ApiError && e.code === 401) {
      // The session ended; the app is already moving to the login screen.
      emit("close");
      return;
    }
    const message = e instanceof ApiError ? e.message : GENERIC_ERROR;
    const field = e instanceof ApiError && e.code === 400 ? SERVER_FIELD[message] : undefined;
    if (field) {
      errors[field] = message;
      await focusField(field);
    } else {
      serverError.value = message;
    }
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AppDialog title-id="new-h" initial-focus="#f-product" :return-focus="returnFocus" @close="requestClose">
    <h2 id="new-h">New order</h2>
    <form ref="formEl" novalidate @submit.prevent="onSubmit">
      <div class="field">
        <label for="f-product">Product name</label>
        <input
          id="f-product"
          v-model="product"
          type="text"
          maxlength="80"
          autocomplete="off"
          :aria-invalid="errors.product ? 'true' : 'false'"
          :aria-describedby="describedBy('product')"
          @input="clearError('product')"
        />
        <div v-if="errors.product" id="e-product" class="error" role="alert">{{ errors.product }}</div>
      </div>

      <div class="field">
        <label for="f-qty">Quantity</label>
        <input
          id="f-qty"
          v-model="quantity"
          type="number"
          min="1"
          max="1000000"
          step="1"
          inputmode="numeric"
          :aria-invalid="errors.quantity ? 'true' : 'false'"
          :aria-describedby="describedBy('quantity', 'h-qty')"
          @input="clearError('quantity')"
        />
        <div id="h-qty" class="hint">Whole units, 1 to 1,000,000</div>
        <div v-if="errors.quantity" id="e-qty" class="error" role="alert">{{ errors.quantity }}</div>
      </div>

      <div class="field">
        <label for="f-due">Due date</label>
        <input
          id="f-due"
          v-model="dueDate"
          type="date"
          :min="today"
          :aria-invalid="errors.dueDate ? 'true' : 'false'"
          :aria-describedby="describedBy('dueDate')"
          @input="clearError('dueDate')"
        />
        <div v-if="errors.dueDate" id="e-due" class="error" role="alert">{{ errors.dueDate }}</div>
      </div>

      <div class="preview" role="status">{{ previewText }}</div>

      <div v-if="serverError" class="server-error" role="alert">{{ serverError }}</div>

      <div class="footer">
        <button type="button" class="btn-outline" :disabled="pending" @click="requestClose">Cancel</button>
        <button type="submit" class="btn-dark" :disabled="pending">{{ pending ? "Creating..." : "Create order" }}</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}

form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

label {
  font-weight: 500;
}

input {
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  font-size: 14px;
  background: #fff;
  color: var(--color-ink);
  width: 100%;
}

input[aria-invalid="true"] {
  border-color: var(--color-error);
}

.hint {
  font-size: 12px;
  color: var(--color-muted);
}

.error {
  font-size: 13px;
  color: var(--color-error);
}

.server-error {
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-error);
  background: var(--color-error-soft);
  border-radius: var(--radius-md);
  padding: 10px 12px;
}

.preview {
  font-size: 13px;
  line-height: 1.5;
  background: #f3f6f9;
  border-radius: var(--radius-md);
  padding: 10px 12px;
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

.btn-dark:disabled {
  background: var(--color-muted);
}

.btn-outline:disabled {
  color: var(--color-muted);
  background: #f3f6f9;
}
</style>
