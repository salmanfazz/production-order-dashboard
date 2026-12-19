import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StatePanels from "../src/components/StatePanels.vue";
import { useOrdersStore } from "../src/stores/orders";
import { setOrdersApi } from "../src/stores/orders";
import { asApi, fakeClient, list, order } from "./fixtures";

let store: ReturnType<typeof useOrdersStore>;

function mountPanels() {
  return mount(StatePanels);
}

beforeEach(() => {
  setActivePinia(createPinia());
  store = useOrdersStore();
  // Panels act through these store methods; spies keep the tests off the network.
  vi.spyOn(store, "fetch").mockResolvedValue();
});
afterEach(() => {
  vi.restoreAllMocks();
  setOrdersApi(null);
});

describe("StatePanels", () => {
  it("shows the loading skeleton with aria-busy and the text 'Loading orders...'", () => {
    store.loading = true;
    const w = mountPanels();
    const busy = w.get('[aria-busy="true"]');
    expect(busy.text()).toContain("Loading orders...");
    expect(w.find("button").exists()).toBe(false);
  });

  it("shows the empty panel with a New order button that emits new-order", async () => {
    const w = mountPanels();
    expect(w.text()).toContain("No production orders yet");
    const btn = w.get("button");
    expect(btn.text()).toBe("New order");
    await btn.trigger("click");
    expect(w.emitted("new-order")).toHaveLength(1);
  });

  it("shows no-match with the search text and a Clear filters button", () => {
    store.counts = { all: 6, Pending: 3, "In Progress": 2, Completed: 1 };
    store.query.q = "zzz";
    store.query.filter = "Pending";
    const w = mountPanels();
    expect(w.text()).toContain("No orders match");
    expect(w.text()).toContain('Nothing matches "zzz" among pending orders.');
    expect(w.get("button").text()).toBe("Clear filters");
  });

  it("names the due-date range in the no-match text and clears it with Clear filters", async () => {
    vi.spyOn(store, "clearFilters").mockResolvedValue();
    store.counts.all = 6;
    store.appliedRange = { from: "2026-12-10", to: "2026-12-20" };
    const w = mountPanels();
    expect(w.text()).toContain("Nothing matches this filter due from Thu 10 Dec 2026 to Sun 20 Dec 2026.");
    store.appliedRange = { from: "", to: "2026-12-20" };
    await w.vm.$nextTick();
    expect(w.text()).toContain("due on or before Sun 20 Dec 2026.");
    await w.get("button").trigger("click");
    expect(store.clearFilters).toHaveBeenCalled();
  });

  it("shows the error panel as an alert with Try again, which refetches", async () => {
    store.error = "Something went wrong.";
    const w = mountPanels();
    const alert = w.get('[role="alert"]');
    expect(alert.text()).toContain("Orders could not be loaded");
    expect(alert.text()).toContain("Something went wrong.");
    await w.get("button").trigger("click");
    expect(w.get("button").text()).toBe("Try again");
    expect(store.fetch).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when the table is showing", () => {
    store.items = [order("ORD-1001")];
    store.total = 1;
    store.counts = { all: 1, Pending: 1, "In Progress": 0, Completed: 0 };
    const w = mountPanels();
    expect(w.find("button").exists()).toBe(false);
    expect(w.text()).toBe("");
  });

  it("with items and a failed refresh shows one inline error line with Try again", async () => {
    store.items = [order("ORD-1001")];
    store.total = 1;
    store.counts = { all: 1, Pending: 1, "In Progress": 0, Completed: 0 };
    store.error = "Could not reach the server.";
    const w = mountPanels();
    expect(w.text()).toContain("Could not reach the server.");
    expect(w.text()).not.toContain("Orders could not be loaded");
    await w.get("button").trigger("click");
    expect(store.fetch).toHaveBeenCalledTimes(1);
  });

  it("shows exactly one panel at a time", () => {
    store.error = "x";
    store.loading = true;
    const w = mountPanels();
    expect(w.findAll("[data-panel]")).toHaveLength(1);
    expect(w.get("[data-panel]").attributes("data-panel")).toBe("error");
  });
});

// These use the real store actions against a fake client, so a double request would be caught.
describe("StatePanels Clear filters", () => {
  const COUNTS = { all: 6, Pending: 3, "In Progress": 2, Completed: 1 };

  function listCalls(client: ReturnType<typeof fakeClient>) {
    return client.get.mock.calls.filter(([path]) => path === "/api/orders");
  }

  async function click(w: ReturnType<typeof mountPanels>) {
    await w.get("button").trigger("click");
    await flushPromises();
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    store.counts = COUNTS;
  });

  it("with a filter AND a search active, sends exactly one list request and resets the query", async () => {
    const client = fakeClient([order("ORD-1001")]);
    setOrdersApi(asApi(client));
    store.query.q = "zzz";
    store.query.filter = "Pending";
    store.query.page = 3;
    const w = mountPanels();
    await click(w);
    const calls = listCalls(client);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[1]).toEqual({ page: 1, pageSize: 20, sort: "priority" });
    expect(store.query).toMatchObject({ q: "", filter: "All", page: 1 });
  });

  it("with only a filter active, sends exactly one list request", async () => {
    const client = fakeClient([order("ORD-1001")]);
    setOrdersApi(asApi(client));
    store.query.filter = "Completed";
    const w = mountPanels();
    expect(w.text()).toContain("Nothing matches this filter among completed orders.");
    await click(w);
    expect(listCalls(client)).toHaveLength(1);
    expect(store.query).toMatchObject({ q: "", filter: "All", page: 1 });
  });

  it("with only a search active, sends exactly one list request", async () => {
    const client = fakeClient([order("ORD-1001")]);
    setOrdersApi(asApi(client));
    store.query.q = "zzz";
    const w = mountPanels();
    await click(w);
    expect(listCalls(client)).toHaveLength(1);
    expect(store.query).toMatchObject({ q: "", filter: "All", page: 1 });
  });

  it("with nothing active (orders exist but none listed) still refetches once, so the button is never dead", async () => {
    const client = fakeClient([order("ORD-1001")]);
    client.get.mockImplementation(async () => list([order("ORD-1001")]));
    setOrdersApi(asApi(client));
    const w = mountPanels();
    expect(w.get("button").text()).toBe("Clear filters");
    await click(w);
    expect(listCalls(client)).toHaveLength(1);
    expect(store.items).toHaveLength(1);
  });
});
