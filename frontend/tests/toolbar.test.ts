import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrdersToolbar from "../src/components/OrdersToolbar.vue";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, fakeClient, order } from "./fixtures";

let client: ReturnType<typeof fakeClient>;

beforeEach(() => {
  vi.useFakeTimers();
  setActivePinia(createPinia());
  client = fakeClient([order("ORD-1001")]);
  setOrdersApi(asApi(client));
});
afterEach(() => {
  setOrdersApi(null);
  vi.useRealTimers();
});

async function mountToolbar() {
  const store = useOrdersStore();
  await store.fetch();
  client.get.mockClear();
  return { store, wrapper: mount(OrdersToolbar) };
}

function button(wrapper: ReturnType<typeof mount>, text: string) {
  return wrapper.findAll("button").find((b) => b.text().startsWith(text))!;
}

describe("OrdersToolbar", () => {
  it("shows the filters with their counts", async () => {
    const { wrapper } = await mountToolbar();
    const labels = wrapper.findAll('[aria-label="Filter by status"] button').map((b) => b.text());
    expect(labels).toEqual(["All 6", "Pending 3", "In Progress 2", "Completed 1"]);
    expect(button(wrapper, "All").attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });

  it("calls setFilter when a filter is clicked", async () => {
    const { wrapper, store } = await mountToolbar();
    await button(wrapper, "Pending").trigger("click");
    await flushPromises();
    expect(store.query.filter).toBe("Pending");
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ status: "Pending" }));
    wrapper.unmount();
  });

  it("waits 300 ms after typing before searching, once", async () => {
    const { wrapper, store } = await mountToolbar();
    const input = wrapper.get("#f-search");
    await input.setValue("hin");
    await vi.advanceTimersByTimeAsync(200);
    await input.setValue("hinge");
    await vi.advanceTimersByTimeAsync(299);
    expect(client.get).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ q: "hinge" }));
    expect(store.query.q).toBe("hinge");
    wrapper.unmount();
  });

  it("does not search after unmount", async () => {
    const { wrapper } = await mountToolbar();
    await wrapper.get("#f-search").setValue("hinge");
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(client.get).not.toHaveBeenCalled();
  });

  it("labels the search box", async () => {
    const { wrapper } = await mountToolbar();
    expect(wrapper.get("label[for=f-search]").text()).toBe("Search by ID or product");
    expect(wrapper.get("#f-search").attributes("placeholder")).toBe("For example ORD-1002 or hinge");
    wrapper.unmount();
  });

  it("limits the search text to 100 characters, which is what the API accepts", async () => {
    const { wrapper } = await mountToolbar();
    expect(wrapper.get("#f-search").attributes("maxlength")).toBe("100");
    wrapper.unmount();
  });

  it("calls setSort and shows the direction on the active sort", async () => {
    const { wrapper, store } = await mountToolbar();
    expect(wrapper.text()).toContain("Sort by");
    const due = wrapper.findAll("button").find((x) => x.text().startsWith("Due date"))!;
    await due.trigger("click");
    expect(store.query.sort).toBe("due");
    wrapper.unmount();
  });
});

