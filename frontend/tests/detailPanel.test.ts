import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../src/api/client";
import type { OrderDto, OrderEvent } from "../src/api/types";
import OrderDetailPanel from "../src/components/OrderDetailPanel.vue";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, COUNTS, fakeClient, list, order, type FakeClient } from "./fixtures";

const ORD_1003 = order("ORD-1003", "Pending", {
  product: "Aluminium hinge",
  quantity: 1200,
  dueDate: "2026-12-30",
  daysUntilDue: 14,
  priorityScore: 19,
  priorityLevel: "Low",
  priorityBreakdown: { dueDate: 0, quantity: 19 },
  priorityReason: "Due in 14 days, 1,200 units.",
});
const ORD_1005 = order("ORD-1005", "Completed", { product: "Brass fitting 1/2 in", quantity: 800 });

// No zone suffix, so these are the viewer's local time and the expected text does not depend on the machine's zone.
const EVENTS: OrderEvent[] = [
  { id: 1, orderId: "ORD-1003", type: "CREATED", from: null, to: "Pending", actor: "planner@example.com", at: "2026-12-10T08:40:00" },
  { id: 2, orderId: "ORD-1003", type: "STATUS_CHANGED", from: "Pending", to: "In Progress", actor: "manager@example.com", at: "2026-12-14T07:55:00" },
];

let client: FakeClient;
let wrapper: ReturnType<typeof mountPanel> | undefined;

function mountPanel() {
  return mount(OrderDetailPanel, { attachTo: document.body });
}

/** Serves `items` for the list and `history` (or a failure) for the history call. */
function serve(items: OrderDto[], history: OrderEvent[] | ApiError | Promise<unknown>) {
  client.get.mockImplementation(async (path: string) => {
    if (!path.endsWith("/history")) return list(items, items.length, COUNTS);
    if (history instanceof ApiError) throw history;
    if (history instanceof Promise) return history;
    return { events: history, total: history.length };
  });
}

/** Loads `items`, selects `id` and mounts the panel. */
async function open(id: string, items: OrderDto[] = [], history: OrderEvent[] | ApiError = EVENTS) {
  serve(items, history);
  const store = useOrdersStore();
  await store.fetch();
  await store.select(id);
  wrapper = mountPanel();
  await flushPromises();
  return store;
}

beforeEach(() => {
  setActivePinia(createPinia());
  client = fakeClient([]);
  setOrdersApi(asApi(client));
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  setOrdersApi(null);
});

describe("OrderDetailPanel", () => {
  it("shows the score breakdown for an open order", async () => {
    await open("ORD-1003", [ORD_1003]);
    const text = wrapper!.text();
    expect(text).toContain("ORD-1003 Aluminium hinge");
    expect(text).toContain("Due date: due in 14 days");
    expect(text).toContain("0 of 80");
    expect(text).toContain("Quantity: 1,200 units");
    expect(text).toContain("19 of 20");
    expect(wrapper!.get(".total-value").text()).toBe("19Low");
  });

  it("shows the short reason, and an Overdue badge only for an overdue order", async () => {
    await open("ORD-1003", [ORD_1003]);
    expect(wrapper!.get(".reason").text()).toBe("Due in 14 days, 1,200 units.");
    expect(wrapper!.find(".overdue").exists()).toBe(false);
    wrapper!.unmount();
    const late = order("ORD-1004", "In Progress", {
      quantity: 500,
      dueDate: "2026-12-14",
      daysUntilDue: -2,
      overdue: true,
      priorityScore: 96,
      priorityLevel: "High",
      priorityBreakdown: { dueDate: 80, quantity: 16 },
      priorityReason: "Overdue by 2 days, 500 units.",
    });
    await open("ORD-1004", [late]);
    expect(wrapper!.get(".reason").text()).toBe("OverdueOverdue by 2 days, 500 units.");
    expect(wrapper!.get(".overdue").text()).toBe("Overdue");
    expect(wrapper!.text()).toContain("80 of 80");
    expect(wrapper!.text()).toContain("16 of 20");
  });

  it("sizes the bars from the points", async () => {
    await open("ORD-1003", [ORD_1003]);
    expect(wrapper!.get(".fill.due").attributes("style")).toContain("width: 0%");
    expect(wrapper!.get(".fill.qty").attributes("style")).toContain("width: 95%");
  });

  it("says a Completed order has no score", async () => {
    await open("ORD-1005", [ORD_1005], []);
    expect(wrapper!.text()).toContain("This order is completed, so it has no priority score.");
    expect(wrapper!.text()).not.toContain("of 80");
  });

  it("lists history newest first with the actor, even if the server sends it oldest first", async () => {
    await open("ORD-1003", [ORD_1003]);
    const rows = wrapper!.findAll("ol li").map((li) => li.text());
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Mon 14 Dec, 07:55");
    expect(rows[0]).toContain("Changed status from Pending to In Progress.");
    expect(rows[0]).toContain("by manager@example.com");
    expect(rows[1]).toContain("Thu 10 Dec, 08:40");
    expect(rows[1]).toContain("Created the order as Pending.");
    expect(rows[1]).toContain("by planner@example.com");
  });

  it("still shows the id and the history when the order is not in the loaded lists", async () => {
    await open("ORD-1999");
    expect(wrapper!.get("#act-h").text()).toBe("ORD-1999");
    expect(wrapper!.findAll("ol li")).toHaveLength(2);
    expect(wrapper!.text()).not.toContain("of 80");
  });

  it("moves focus to the heading when an order is selected", async () => {
    await open("ORD-1003", [ORD_1003]);
    expect(document.activeElement?.id).toBe("act-h");
  });

  it("moves focus to the heading again when another order is selected", async () => {
    const store = await open("ORD-1003", [ORD_1003, ORD_1005]);
    (document.activeElement as HTMLElement).blur();
    await store.select("ORD-1005");
    await flushPromises();
    expect(document.activeElement?.id).toBe("act-h");
    expect(wrapper!.get("#act-h").text()).toContain("ORD-1005");
  });

  it("emits close from the Close button", async () => {
    await open("ORD-1003", [ORD_1003]);
    await wrapper!.findAll("button").find((b) => b.text() === "Close")!.trigger("click");
    expect(wrapper!.emitted("close")).toHaveLength(1);
  });

  it("shows a loading line, then the history", async () => {
    let finish: (v: unknown) => void = () => {};
    serve([ORD_1003], new Promise((resolve) => (finish = resolve)));
    const store = useOrdersStore();
    await store.fetch();
    const selecting = store.select("ORD-1003");
    wrapper = mountPanel();
    await flushPromises();
    expect(wrapper.text()).toContain("Loading history...");
    finish({ events: EVENTS, total: 2 });
    await selecting;
    await flushPromises();
    expect(wrapper.text()).not.toContain("Loading history...");
    expect(wrapper.findAll("ol li")).toHaveLength(2);
  });

  it("shows an alert when the history cannot be loaded", async () => {
    await open("ORD-1003", [ORD_1003], new ApiError(500, "The server had a problem."));
    const alert = wrapper!.get('[role="alert"]');
    expect(alert.text()).toContain("The server had a problem.");
    expect(wrapper!.find("ol").exists()).toBe(false);
    expect(wrapper!.text()).not.toContain("Loading history...");
  });
});
