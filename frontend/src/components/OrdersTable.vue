<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import type { OrderDto, Status } from "../api/types";
import { formatDue } from "../lib/dates";
import { scrollBehavior } from "../lib/motion";
import { ariaSortOf, type SortKey } from "../lib/sorting";
import CompleteDialog from "./CompleteDialog.vue";
import LevelPill from "./LevelPill.vue";
import OverdueBadge from "./OverdueBadge.vue";
import SortHeader from "./SortHeader.vue";
import StatusPill from "./StatusPill.vue";

const props = defineProps<{
  items: OrderDto[];
  selectedId: string | null;
  revealId: string | null;
  /** The active sort and its direction. Left out, no column shows as sorted. */
  sort?: SortKey | null;
  reverse?: boolean;
}>();

const emit = defineEmits<{ select: [id: string]; "status-change": [id: string, to: Status]; info: []; sort: [key: SortKey] }>();

interface Action {
  label: string;
  aria: string;
  to: Status;
  primary: boolean;
}

const COLUMNS: { key: SortKey; cls: string }[] = [
  { key: "id", cls: "w-id" },
  { key: "product", cls: "w-product" },
  { key: "quantity", cls: "w-qty num" },
  { key: "status", cls: "w-status" },
  { key: "due", cls: "w-due" },
];

function isActive(key: SortKey): boolean {
  return props.sort === key;
}

function ariaSort(key: SortKey) {
  return ariaSortOf(key, isActive(key), props.reverse ?? false);
}

function actionsFor(o: OrderDto): Action[] {
  if (o.status === "Pending") {
    return [{ label: "Start", aria: `Start ${o.id}`, to: "In Progress", primary: false }];
  }
  if (o.status === "In Progress") {
    return [
      { label: "Set to pending", aria: `Set to pending: ${o.id}`, to: "Pending", primary: false },
      { label: "Complete", aria: `Complete ${o.id}`, to: "Completed", primary: true },
    ];
  }
  // Completed is final: there is nothing to do with the order.
  return [];
}

function idAria(o: OrderDto): string {
  const lead =
    o.priorityScore === null ? "Completed, no priority score. " : `Priority ${o.priorityScore}, ${o.priorityLevel}. `;
  return `${lead}Select ${o.id} to see its score breakdown and history`;
}

function levelColor(level: OrderDto["priorityLevel"]): string {
  if (level === "High") return "#b42318";
  if (level === "Medium") return "#a5670f";
  return "#5b6b7a";
}

function quantityText(n: number): string {
  return n.toLocaleString("en-US");
}

function onRowClick(event: MouseEvent, id: string): void {
  if (event.target instanceof Element && event.target.closest("button, a, input")) return;
  emit("select", id);
}

// A status action replaces the button that was clicked, which would drop keyboard focus to the page.
// For a few seconds after an action, if focus is lost, it goes back to that row's select button, or to
// the first row's when the row has left the list.
const FOCUS_WINDOW_MS = 5000;
const scroller = ref<HTMLElement | null>(null);
let actedRow: string | null = null;
let actedUntil = 0;

function restoreFocus(): void {
  if (actedRow === null || Date.now() > actedUntil) return;
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return;
  const target =
    document.getElementById(`pick-${actedRow}`) ?? scroller.value?.querySelector<HTMLElement>("button.pick") ?? scroller.value;
  target?.focus({ preventScroll: true });
}

// Complete cannot be undone, so it asks first. Nothing is emitted until the user confirms.
const completing = ref<string | null>(null);

function onAction(id: string, to: Status): void {
  if (to === "Completed") {
    completing.value = id;
    return;
  }
  void sendChange(id, to);
}

function confirmComplete(): void {
  const id = completing.value;
  completing.value = null;
  if (id !== null) void sendChange(id, "Completed");
}

async function sendChange(id: string, to: Status): Promise<void> {
  actedRow = id;
  actedUntil = Date.now() + FOCUS_WINDOW_MS;
  emit("status-change", id, to);
  await nextTick();
  restoreFocus();
}

watch(() => props.items, restoreFocus, { flush: "post" });

// A newly created order is scrolled into view and focused once, as soon as its row exists.
const revealed = ref<string | null>(null);

watch(
  () => [props.revealId, props.items] as const,
  async ([id]) => {
    if (id === null) {
      revealed.value = null;
      return;
    }
    if (revealed.value === id || !props.items.some((o) => o.id === id)) return;
    revealed.value = id;
    await nextTick();
    const button = document.getElementById(`pick-${id}`);
    if (!button) return;
    if (typeof button.scrollIntoView === "function") {
      button.scrollIntoView({ block: "center", behavior: scrollBehavior() });
    }
    button.focus({ preventScroll: true });
  },
  { immediate: true },
);
</script>

<template>
  <div ref="scroller" class="scroll" tabindex="-1">
    <!-- The explicit roles keep this a table for assistive technology when the CSS turns each row into a card on a phone. -->
    <table role="table">
      <caption class="sr-only">
        Production orders with priority score, status and due date
      </caption>
      <thead role="rowgroup">
        <tr role="row">
          <th v-for="c in COLUMNS" :key="c.key" role="columnheader" scope="col" :class="c.cls" :aria-sort="ariaSort(c.key)">
            <SortHeader :sort-key="c.key" :active="isActive(c.key)" :reverse="reverse ?? false" @sort="emit('sort', $event)" />
          </th>
          <th role="columnheader" scope="col" class="w-priority" :aria-sort="ariaSort('priority')">
            <span class="head-info">
              <SortHeader sort-key="priority" :active="isActive('priority')" :reverse="reverse ?? false" @sort="emit('sort', $event)" />
              <button id="btn-score-col" type="button" class="info" aria-label="How the score is built" @click="emit('info')">
                <span aria-hidden="true" class="mark">?</span>
              </button>
            </span>
          </th>
          <th role="columnheader" scope="col" class="w-action">Action</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <tr
          v-for="o in items"
          :key="o.id"
          role="row"
          :data-id="o.id"
          class="row"
          :class="{ selected: o.id === selectedId, 'is-new': o.id === revealId }"
          @click="onRowClick($event, o.id)"
        >
          <td role="cell" class="nowrap cell-id">
            <button
              :id="`pick-${o.id}`"
              type="button"
              class="pick"
              :aria-label="idAria(o)"
              :aria-pressed="o.id === selectedId"
              @click.stop="emit('select', o.id)"
            >
              {{ o.id }}
            </button>
          </td>
          <td role="cell" class="nowrap cell-product">
            <span>{{ o.product }}</span
            ><span v-if="o.id === revealId" class="new">New</span>
          </td>
          <td role="cell" class="num" data-label="Quantity">{{ quantityText(o.quantity) }}</td>
          <td role="cell" class="cell-status"><StatusPill :status="o.status" /></td>
          <td role="cell" class="nowrap" :class="{ late: o.overdue }" data-label="Due date">
            <span>{{ formatDue(o.dueDate, o.daysUntilDue, o.overdue) }}</span>
            <OverdueBadge v-if="o.overdue && o.status !== 'Completed'" class="late-badge" />
          </td>
          <td role="cell" data-label="Priority">
            <div v-if="o.priorityScore !== null && o.priorityLevel !== null" class="priority">
              <span class="score-line">
                <strong class="score">{{ o.priorityScore }}</strong>
                <LevelPill :level="o.priorityLevel" />
              </span>
              <span class="bar"
                ><span class="fill" :style="{ width: `${o.priorityScore}%`, background: levelColor(o.priorityLevel) }"></span
              ></span>
            </div>
            <div v-else class="priority">
              <span class="score-line">
                <strong class="score muted">—</strong>
                <span class="done-text">Done</span>
              </span>
            </div>
          </td>
          <td role="cell" class="act-cell">
            <div v-if="actionsFor(o).length > 0" class="actions">
              <button
                v-for="a in actionsFor(o)"
                :key="a.to"
                type="button"
                class="act"
                :class="{ primary: a.primary }"
                :aria-label="a.aria"
                @click.stop="onAction(o.id, a.to)"
              >
                {{ a.label }}
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
    <CompleteDialog
      v-if="completing !== null"
      :id="completing"
      :return-focus="`button[aria-label='Complete ${completing}']`"
      @close="completing = null"
      @confirm="confirmComplete"
    />
  </div>
</template>

<style scoped>
.scroll {
  overflow-x: auto;
}

table {
  border-collapse: collapse;
  width: 100%;
  min-width: 1110px;
}

th.num {
  text-align: right;
}

th {
  text-align: left;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-muted);
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border);
  white-space: nowrap;
}

td {
  padding: 6px 12px;
  border-bottom: 1px solid var(--color-border-soft);
  vertical-align: middle;
}

.w-id {
  width: 110px;
}

.w-product {
  min-width: 220px;
}

.w-qty {
  width: 80px;
}

.w-status {
  width: 110px;
}

.w-due {
  width: 190px;
}

.w-priority {
  width: 150px;
}

.w-action {
  width: 260px;
}

.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.nowrap {
  white-space: nowrap;
}

.row {
  cursor: pointer;
}

.row:hover {
  background: #f3f7fd;
}

.row.is-new {
  background: #eaf6ee;
}

.row.selected {
  background: #e1ecfa;
}

.late-badge {
  margin-left: 6px;
}

.late {
  color: var(--color-error);
  font-weight: 500;
}

.head-info {
  display: inline-flex;
  align-items: center;
  gap: 2px;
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

.pick {
  min-height: var(--target-min);
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--color-ink);
  font-family: var(--font-mono);
  font-size: 13px;
  text-decoration: none;
}

.new {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  font-size: 11px;
  font-weight: 600;
  background: var(--color-ok-soft);
  color: var(--color-ok-ink);
}

.priority {
  min-width: 120px;
  padding: 4px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  justify-content: center;
}

.score.muted,
.done-text {
  color: var(--color-muted-weak);
}

.done-text {
  font-size: 12px;
  font-weight: 400;
}

.score-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.score {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  min-width: 22px;
}

.bar {
  display: block;
  width: 100px;
  height: 6px;
  border-radius: 3px;
  background: var(--color-skeleton);
}

.fill {
  display: block;
  height: 6px;
  border-radius: 3px;
}

.actions {
  display: flex;
  gap: 8px;
  flex-wrap: nowrap;
}

.act {
  min-height: var(--target-min);
  padding: 0 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-ink);
  background: #fff;
  color: var(--color-ink);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

.act.primary {
  background: var(--color-ink);
  color: #fff;
}

/*
 * Tablet widths: the table is wider than the screen and slides sideways, so the Action column stays pinned to the
 * right edge. Its buttons are then always reachable, whatever the scroll position.
 */
@media (min-width: 761px) and (max-width: 1200px) {
  th.w-action,
  td.act-cell {
    position: sticky;
    right: 0;
    background: #fff;
    box-shadow: -8px 0 8px -8px rgba(20, 32, 43, 0.25);
  }

  .row:hover td.act-cell {
    background: #f3f7fd;
  }

  .row.is-new td.act-cell {
    background: #eaf6ee;
  }

  .row.selected td.act-cell {
    background: #e1ecfa;
  }
}

/*
 * Phone widths: no sideways sliding. The column headings become a row of sort buttons, and every order is a card
 * with its priority and actions in view. Nothing is clipped, and each button keeps its full touch size.
 */
@media (max-width: 760px) {
  .scroll {
    overflow-x: visible;
  }

  table,
  thead,
  tbody {
    display: block;
    min-width: 0;
    width: 100%;
  }

  thead tr {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 4px;
    padding: 0 4px 8px;
    border-bottom: 1px solid var(--color-border);
  }

  thead tr::before {
    content: "Sort by";
    font-size: 12px;
    font-weight: 600;
    color: var(--color-muted);
    padding-right: 4px;
  }

  /* The column width classes (.w-product and the rest) are for the wide table; the sort buttons just wrap. */
  thead th[scope] {
    display: block;
    padding: 0;
    border: 0;
    width: auto;
    min-width: 0;
    text-align: left;
  }

  /* Action has nothing to sort by; keep its heading for screen readers only. */
  thead th.w-action[scope] {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }

  tbody {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 4px 0;
  }

  tr.row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 6px 12px;
    padding: 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: #fff;
  }

  tr.row.selected {
    border-color: var(--color-accent);
  }

  td {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    padding: 0;
    border: 0;
    grid-column: 1 / -1;
  }

  td[data-label]::before {
    content: attr(data-label);
    font-size: 12px;
    font-weight: 500;
    color: var(--color-muted);
  }

  td.nowrap {
    white-space: normal;
  }

  td.cell-id {
    grid-column: 1;
    grid-row: 1;
  }

  td.cell-status {
    grid-column: 2;
    grid-row: 1;
    justify-content: flex-end;
  }

  td.cell-product {
    justify-content: flex-start;
    flex-wrap: wrap;
    font-weight: 500;
    overflow-wrap: anywhere;
  }

  .pick {
    padding-left: 0;
  }

  .priority {
    flex-direction: row;
    align-items: center;
    min-width: 0;
    padding: 0;
    gap: 10px;
  }

  .bar {
    width: 72px;
  }

  td.act-cell:empty {
    display: none;
  }

  .actions {
    width: 100%;
    flex-wrap: wrap;
  }

  .act {
    flex: 1 1 130px;
  }
}
</style>
