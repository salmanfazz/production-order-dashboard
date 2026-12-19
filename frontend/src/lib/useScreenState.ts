import { computed } from "vue";
import { useOrdersStore } from "../stores/orders";
import { screenState } from "./screenState";

/** The screen state for the orders store, shared by the dashboard and the state panels. */
export function useScreenState() {
  const orders = useOrdersStore();
  return computed(() =>
    screenState({
      error: orders.error !== null,
      itemCount: orders.items.length,
      total: orders.total,
      loading: orders.loading,
      countAll: orders.counts.all,
      filtered: orders.query.filter !== "All" || orders.query.q.trim() !== "" || orders.rangeActive,
    }),
  );
}
