<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import AppHeader from "../components/AppHeader.vue";
import NewOrderDialog from "../components/NewOrderDialog.vue";
import OrderDetailPanel from "../components/OrderDetailPanel.vue";
import OrdersTable from "../components/OrdersTable.vue";
import NoticeBar from "../components/NoticeBar.vue";
import OrdersToolbar from "../components/OrdersToolbar.vue";
import PaginationBar from "../components/PaginationBar.vue";
import ScoreInfoDialog from "../components/ScoreInfoDialog.vue";
import StatePanels from "../components/StatePanels.vue";
import TopPriorityPanel from "../components/TopPriorityPanel.vue";
import { pageRange } from "../lib/paging";
import { useScreenState } from "../lib/useScreenState";
import { useOrdersStore } from "../stores/orders";

const orders = useOrdersStore();

const newOrderOpen = ref(false);
// While the New order dialog is open the table keeps seeing the reveal id it had when the dialog opened, so a
// create reveals its row only after the dialog has closed, and opening then cancelling reveals nothing again.
const heldReveal = ref<string | null>(null);

function openNewOrder(): void {
  heldReveal.value = orders.revealId;
  newOrderOpen.value = true;
}
// The "?" button that opened the score dialog, so focus can go back to it even where a click does not focus a button.
const scoreInfoFrom = ref<string | undefined>(undefined);
const scoreInfoOpen = ref(false);

function openScoreInfo(from: string): void {
  scoreInfoFrom.value = from;
  scoreInfoOpen.value = true;
}

/** Clicking the selected row again closes its panel, as the Close button does. */
function toggleSelect(id: string): void {
  if (id === orders.selectedId) closeDetail();
  else void orders.select(id);
}

async function closeDetail(): Promise<void> {
  const id = orders.selectedId;
  orders.closeSelection();
  await nextTick();
  if (id) document.getElementById(`pick-${id}`)?.focus();
}

const range = computed(() => pageRange(orders.query.page, orders.query.pageSize, orders.total));
const screen = useScreenState();
const filtered = computed(() => orders.query.filter !== "All" || orders.query.q.trim() !== "" || orders.rangeActive);

onMounted(() => {
  void orders.fetch();
  void orders.fetchTop();
});
</script>

<template>
  <div class="dashboard">
    <AppHeader @new-order="openNewOrder" />

    <main class="main">
      <TopPriorityPanel @info="openScoreInfo('#btn-score-top')" />

      <section class="orders" aria-labelledby="ord-h">
        <div class="heading">
          <h2 id="ord-h">All orders</h2>
          <span>Click a row to see its score breakdown and history. Click a column heading to sort by it, and again to reverse.</span>
          <span class="swipe">Slide the table sideways to see quantity, status, due date, priority and actions.</span>
        </div>

        <OrdersToolbar v-if="screen.toolbar" />

        <StatePanels @new-order="openNewOrder" />

        <OrdersTable
          v-if="screen.panel === 'table'"
          :items="orders.items"
          :selected-id="orders.selectedId"
          :reveal-id="newOrderOpen ? heldReveal : orders.revealId"
          :sort="orders.query.sort"
          :reverse="orders.query.reverse"
          @sort="orders.setSort"
          @select="toggleSelect"
          @status-change="orders.changeStatus"
          @info="openScoreInfo('#btn-score-col')"
        />
        <PaginationBar
          v-if="screen.pagination"
          :page="orders.query.page"
          :pages="range.pages"
          :total="orders.total"
          :from="range.from"
          :to="range.to"
          :filtered="filtered"
          @page="orders.setPage"
        />
      </section>

      <OrderDetailPanel v-if="orders.selectedId" @close="closeDetail" />
    </main>

    <NoticeBar />

    <NewOrderDialog v-if="newOrderOpen" return-focus="#btn-new" @close="newOrderOpen = false" />
    <ScoreInfoDialog v-if="scoreInfoOpen" :return-focus="scoreInfoFrom" @close="scoreInfoOpen = false" />
  </div>
</template>

<style scoped>
.dashboard {
  min-height: 100%;
  padding: 20px 24px 40px;
  max-width: 1360px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

@media (max-width: 760px) {
  /* Room under the last row and the page buttons for the floating New order button. */
  .dashboard {
    padding-left: 12px;
    padding-right: 12px;
    padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));
  }
}

.main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.orders {
  background: #fff;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 16px 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 12px;
}

h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}

.heading span {
  font-size: 12px;
  color: var(--color-muted);
}

/*
 * The table is wider than a tablet, so it slides sideways inside its box (Action stays pinned on the right).
 * Say so at those widths only. On a phone each order is a card, and on a wide screen nothing slides.
 */
.heading .swipe {
  display: none;
}

@media (min-width: 761px) and (max-width: 1200px) {
  .heading .swipe {
    display: block;
  }
}
</style>
