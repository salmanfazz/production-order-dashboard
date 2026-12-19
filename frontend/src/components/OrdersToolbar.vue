<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { PICKER_MAX_YEAR, PICKER_MIN_YEAR, formatDate, isPlausibleDate } from "../lib/dates";
import type { StatusFilter } from "../stores/orders";
import { useOrdersStore } from "../stores/orders";

const SEARCH_DELAY_MS = 300;
const RANGE_DELAY_MS = 300;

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

// The two date pickers. A date is applied only when it is complete and has a year a person would pick, 300 ms
// after the last change (typing a year passes through 0002, 0020 and 0202 on the way to 2026). A half-typed
// date is not an empty one, so the last valid range stays applied until the field is finished or cleared.
const dueFrom = ref(orders.query.dueFrom);
const dueTo = ref(orders.query.dueTo);
let rangeTimer: ReturnType<typeof setTimeout> | undefined;

type Which = "from" | "to";
const INCOMPLETE_NOTE = "Finish the date (day, month and year) or clear it. The list still shows the last valid range.";
const YEAR_NOTE = `Check the year: use ${PICKER_MIN_YEAR} to ${PICKER_MAX_YEAR}. The list still shows the last valid range.`;
// What is wrong with each picker right now, and the note shown once the person leaves the field.
const trouble = reactive<Record<Which, "" | "incomplete" | "year">>({ from: "", to: "" });
const notes = reactive<Record<Which, string>>({ from: "", to: "" });
const dateNote = computed(() => notes.from || notes.to);

// The inputs get their starting value once, when they appear. They are not bound to a value: Vue would write the
// bound value back on every re-render, which would wipe a date that is half typed.
const pickers: Record<Which, HTMLInputElement | null> = { from: null, to: null };
const seeded = new WeakSet<HTMLInputElement>();

function bindPicker(which: Which, el: unknown): void {
  if (!(el instanceof HTMLInputElement)) {
    pickers[which] = null;
    return;
  }
  pickers[which] = el;
  if (seeded.has(el)) return;
  seeded.add(el);
  el.value = which === "from" ? dueFrom.value : dueTo.value;
}
const bindFrom = (el: unknown) => bindPicker("from", el);
const bindTo = (el: unknown) => bindPicker("to", el);

function commitRange(): void {
  clearTimeout(rangeTimer);
  rangeTimer = setTimeout(() => {
    rangeTimer = undefined;
    void orders.setDueRange(dueFrom.value, dueTo.value);
  }, RANGE_DELAY_MS);
}

function onDateInput(which: Which, event: Event): void {
  const el = event.target as HTMLInputElement;
  trouble[which] = "";
  notes[which] = "";
  if (el.validity.badInput) {
    trouble[which] = "incomplete"; // half typed: wait, and do not read the empty value as "cleared"
    return;
  }
  if (el.value !== "" && !isPlausibleDate(el.value)) {
    trouble[which] = "year";
    return;
  }
  (which === "from" ? dueFrom : dueTo).value = el.value;
  commitRange();
}

function onDateBlur(which: Which): void {
  if (trouble[which] === "incomplete") notes[which] = INCOMPLETE_NOTE;
  else if (trouble[which] === "year") notes[which] = YEAR_NOTE;
}

/** Puts both pickers, and everything typed into them, back to the given dates. */
function setPickers(from: string, to: string): void {
  clearTimeout(rangeTimer);
  rangeTimer = undefined;
  dueFrom.value = from;
  dueTo.value = to;
  trouble.from = trouble.to = "";
  notes.from = notes.to = "";
  if (pickers.from) pickers.from.value = from;
  if (pickers.to) pickers.to.value = to;
}

// The store can reset the range itself (Clear filters).
watch(
  () => [orders.query.dueFrom, orders.query.dueTo] as const,
  ([from, to]) => {
    if (from === dueFrom.value && to === dueTo.value) return;
    setPickers(from, to);
  },
);

const rangeSet = computed(() => dueFrom.value !== "" || dueTo.value !== "");
// Clear range is also offered for a half-typed date that is not part of the range yet.
const canClear = computed(() => rangeSet.value || trouble.from !== "" || trouble.to !== "");

function clearRange(): void {
  setPickers("", "");
  void orders.clearDueRange();
}

// Reset: the default view again. Status back to All, no search text, no due-date range, priority sort.
const viewChanged = computed(
  () =>
    orders.query.filter !== "All" ||
    search.value !== "" ||
    rangeSet.value ||
    orders.query.sort !== "priority" ||
    orders.query.reverse,
);

function resetView(): void {
  clearTimeout(timer);
  timer = undefined;
  setPickers("", "");
  search.value = "";
  rangeOpen.value = false;
  void orders.resetView();
}

function clearSearch(): void {
  search.value = "";
}

// The due-date control is one button. It opens a small panel with the two date pickers; fill in one or both.
const rangeOpen = ref(false);
const rangeBox = ref<HTMLElement | null>(null);
const rangeButton = ref<HTMLButtonElement | null>(null);

const rangeLabel = computed(() => {
  const { from, to } = orders.appliedRange;
  if (from && to) return `${formatDate(from)} to ${formatDate(to)}`;
  if (from) return `From ${formatDate(from)}`;
  if (to) return `Until ${formatDate(to)}`;
  return "Any date";
});

function closeRange(returnFocus: boolean): void {
  rangeOpen.value = false;
  if (returnFocus) void nextTick(() => rangeButton.value?.focus());
}

function toggleRange(): void {
  if (rangeOpen.value) closeRange(false);
  else rangeOpen.value = true;
}

function onDocumentClick(event: MouseEvent): void {
  if (rangeOpen.value && event.target instanceof Node && !rangeBox.value?.contains(event.target)) closeRange(false);
}

onMounted(() => document.addEventListener("click", onDocumentClick));

onBeforeUnmount(() => {
  document.removeEventListener("click", onDocumentClick);
  clearTimeout(timer);
  clearTimeout(rangeTimer);
});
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
      <div ref="rangeBox" class="range" @keydown.esc="closeRange(true)">
        <span id="f-range-label" class="range-title">Due date</span>
        <button
          ref="rangeButton"
          type="button"
          class="chip range-button"
          :class="{ on: orders.rangeActive, bad: orders.rangeError !== null }"
          :aria-expanded="rangeOpen"
          aria-controls="f-range-panel"
          aria-labelledby="f-range-label f-range-value"
          :aria-invalid="orders.rangeError !== null"
          :aria-describedby="orders.rangeError ? 'f-range-error' : dateNote ? 'f-range-note' : undefined"
          @click="toggleRange"
        >
          <span id="f-range-value">{{ rangeLabel }}</span>
          <span aria-hidden="true" class="caret">▾</span>
        </button>
        <div v-if="rangeOpen" id="f-range-panel" class="range-panel" role="group" aria-label="Filter by due date">
          <div class="field">
            <label for="f-due-from">From</label>
            <input
              id="f-due-from"
              :ref="bindFrom"
              type="date"
              :aria-invalid="orders.rangeError !== null || notes.from !== ''"
              @input="onDateInput('from', $event)"
              @change="onDateInput('from', $event)"
              @blur="onDateBlur('from')"
            />
          </div>
          <div class="field">
            <label for="f-due-to">To</label>
            <input
              id="f-due-to"
              :ref="bindTo"
              type="date"
              :aria-invalid="orders.rangeError !== null || notes.to !== ''"
              @input="onDateInput('to', $event)"
              @change="onDateInput('to', $event)"
              @blur="onDateBlur('to')"
            />
          </div>
          <p class="range-help">Fill in one date or both.</p>
          <div class="range-actions">
            <button type="button" class="chip" :disabled="!canClear" @click="clearRange">Clear range</button>
            <button type="button" class="chip on" @click="closeRange(true)">Done</button>
          </div>
        </div>
      </div>
      <button v-if="viewChanged" id="btn-reset-filters" type="button" class="chip reset" @click="resetView">Reset filters and sort</button>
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
    <p v-if="orders.rangeError" id="f-range-error" class="range-error" role="alert">{{ orders.rangeError }}</p>
    <p v-if="dateNote" id="f-range-note" class="range-error" role="alert">{{ dateNote }}</p>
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

.chip.reset {
  border-style: dashed;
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

/* On a phone the search takes the full width of its own row, instead of a narrow box pushed to the right. */
@media (max-width: 760px) {
  .search {
    margin-left: 0;
    flex: 1 1 100%;
    min-width: 0;
  }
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
