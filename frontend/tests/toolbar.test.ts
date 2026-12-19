import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrdersToolbar from "../src/components/OrdersToolbar.vue";
import { RANGE_MESSAGE, setOrdersApi, useOrdersStore } from "../src/stores/orders";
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
  return { store, wrapper: mount(OrdersToolbar, { attachTo: document.body }) };
}

async function openRange(wrapper: ReturnType<typeof mount>) {
  await wrapper.get("button.range-button").trigger("click");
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

  it("no longer has sort buttons: sorting lives in the table headings", async () => {
    const { wrapper } = await mountToolbar();
    expect(wrapper.find('[aria-label="Sort orders"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Sort by");
    wrapper.unmount();
  });
});

describe("OrdersToolbar due-date range", () => {
  it("is one Due date button that shows Any date, and opens the two pickers only when clicked", async () => {
    const { wrapper } = await mountToolbar();
    const toggle = wrapper.get("button.range-button");
    expect(toggle.text()).toContain("Any date");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.find("#f-due-from").exists()).toBe(false);
    expect(wrapper.find("#f-due-to").exists()).toBe(false);
    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(wrapper.find("#f-due-from").exists()).toBe(true);
    expect(wrapper.find("#f-due-to").exists()).toBe(true);
    wrapper.unmount();
  });

  it("closes on Escape (focus returns to the button), on Done and on a click outside", async () => {
    const { wrapper } = await mountToolbar();
    const toggle = wrapper.get("button.range-button");
    await openRange(wrapper);
    await wrapper.get("#f-due-from").trigger("keydown", { key: "Escape" });
    expect(wrapper.find("#f-range-panel").exists()).toBe(false);
    await wrapper.vm.$nextTick();
    expect(document.activeElement).toBe(toggle.element);
    await openRange(wrapper);
    await button(wrapper, "Done").trigger("click");
    expect(wrapper.find("#f-range-panel").exists()).toBe(false);
    await openRange(wrapper);
    document.body.click();
    await wrapper.vm.$nextTick();
    expect(wrapper.find("#f-range-panel").exists()).toBe(false);
    wrapper.unmount();
  });

  it("summarises the applied range on the button", async () => {
    const { wrapper, store } = await mountToolbar();
    await store.setDueRange("2026-12-10", "");
    expect(wrapper.get("button.range-button").text()).toContain("From Thu 10 Dec");
    await store.setDueRange("", "2026-12-20");
    expect(wrapper.get("button.range-button").text()).toContain("Until Sun 20 Dec");
    await store.setDueRange("2026-12-10", "2026-12-20");
    expect(wrapper.get("button.range-button").text()).toContain("Thu 10 Dec to Sun 20 Dec");
    wrapper.unmount();
  });

  it("has labelled From and To date pickers and a Clear range button that starts disabled", async () => {
    const { wrapper } = await mountToolbar();
    await openRange(wrapper);
    expect(wrapper.get("label[for=f-due-from]").text()).toBe("From");
    expect(wrapper.get("label[for=f-due-to]").text()).toBe("To");
    expect(wrapper.get("#f-due-from").attributes("type")).toBe("date");
    expect(wrapper.get("#f-due-to").attributes("type")).toBe("date");
    expect(button(wrapper, "Clear range").attributes("disabled")).toBeDefined();
    wrapper.unmount();
  });

  it("filters once, 300 ms after a date is picked, together with the other filters", async () => {
    const { wrapper, store } = await mountToolbar();
    await openRange(wrapper);
    await store.setFilter("Pending");
    client.get.mockClear();
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    await wrapper.get("#f-due-to").setValue("2026-12-20");
    await vi.advanceTimersByTimeAsync(299);
    expect(client.get).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith(
      "/api/orders",
      expect.objectContaining({ status: "Pending", dueFrom: "2026-12-10", dueTo: "2026-12-20" }),
    );
    expect(button(wrapper, "Clear range").attributes("disabled")).toBeUndefined();
    wrapper.unmount();
  });

  it("shows a clear message and sends nothing when From is after To, then recovers", async () => {
    const { wrapper, store } = await mountToolbar();
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-20");
    await wrapper.get("#f-due-to").setValue("2026-12-10");
    await vi.advanceTimersByTimeAsync(300);
    expect(client.get).not.toHaveBeenCalled();
    expect(wrapper.get("[role=alert]").text()).toBe(RANGE_MESSAGE);
    expect(wrapper.get("#f-due-from").attributes("aria-invalid")).toBe("true");
    expect(wrapper.get("button.range-button").attributes("aria-describedby")).toBe("f-range-error");
    expect(store.error).toBeNull();
    await wrapper.get("#f-due-from").setValue("2026-12-05");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.find("[role=alert]").exists()).toBe(false);
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ dueFrom: "2026-12-05", dueTo: "2026-12-10" }));
    wrapper.unmount();
  });

  it("Clear range empties both pickers, removes the message and refetches without dates", async () => {
    const { wrapper, store } = await mountToolbar();
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    await wrapper.get("#f-due-to").setValue("2026-12-20");
    await vi.advanceTimersByTimeAsync(300);
    await wrapper.get("#f-due-from").setValue("2026-12-25");
    await vi.advanceTimersByTimeAsync(300);
    expect(wrapper.find("[role=alert]").exists()).toBe(true);
    client.get.mockClear();
    await button(wrapper, "Clear range").trigger("click");
    await flushPromises();
    expect((wrapper.get("#f-due-from").element as HTMLInputElement).value).toBe("");
    expect((wrapper.get("#f-due-to").element as HTMLInputElement).value).toBe("");
    expect(wrapper.find("[role=alert]").exists()).toBe(false);
    expect(store.query).toMatchObject({ dueFrom: "", dueTo: "" });
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get.mock.calls[0]![1]).not.toHaveProperty("dueFrom");
    wrapper.unmount();
  });

  it("empties the pickers when the store clears the range itself", async () => {
    const { wrapper, store } = await mountToolbar();
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    await vi.advanceTimersByTimeAsync(300);
    await store.clearFilters();
    await flushPromises();
    expect((wrapper.get("#f-due-from").element as HTMLInputElement).value).toBe("");
    wrapper.unmount();
  });

  it("does not filter after unmount", async () => {
    const { wrapper } = await mountToolbar();
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(client.get).not.toHaveBeenCalled();
  });
});

describe("OrdersToolbar reset filters", () => {
  it("is hidden until a filter is active", async () => {
    const { wrapper } = await mountToolbar();
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(false);
    await button(wrapper, "Pending").trigger("click");
    await flushPromises();
    expect(wrapper.get("#btn-reset-filters").text()).toBe("Reset filters and sort");
    wrapper.unmount();
  });

  it("shows when the table is sorted away from the default, and a reset puts the sort back", async () => {
    const { wrapper, store } = await mountToolbar();
    await store.setSort("due");
    await flushPromises();
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(true);
    client.get.mockClear();
    await wrapper.get("#btn-reset-filters").trigger("click");
    await flushPromises();
    expect(store.query).toMatchObject({ sort: "priority", reverse: false });
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(false);
    expect(client.get).toHaveBeenCalledTimes(1);
    await store.setSort("priority");
    await flushPromises();
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(true);
    wrapper.unmount();
  });

  it("shows for a search text or a date range too", async () => {
    const { wrapper } = await mountToolbar();
    await wrapper.get("#f-search").setValue("hinge");
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(true);
    await wrapper.get("#f-search").setValue("");
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(false);
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(true);
    wrapper.unmount();
  });

  it("clears status, search, the date range and the sort with one refetch", async () => {
    const { wrapper, store } = await mountToolbar();
    await store.setSort("quantity");
    await button(wrapper, "Pending").trigger("click");
    await wrapper.get("#f-search").setValue("hinge");
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-10");
    await wrapper.get("#f-due-to").setValue("2026-12-20");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    client.get.mockClear();
    await wrapper.get("#btn-reset-filters").trigger("click");
    await vi.advanceTimersByTimeAsync(500);
    await flushPromises();
    expect(store.query).toMatchObject({ filter: "All", q: "", dueFrom: "", dueTo: "", sort: "priority", reverse: false });
    expect((wrapper.get("#f-search").element as HTMLInputElement).value).toBe("");
    expect(wrapper.find("#btn-reset-filters").exists()).toBe(false);
    expect(wrapper.find("#f-range-panel").exists()).toBe(false);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
    wrapper.unmount();
  });

  it("also drops a typed search that has not been sent yet, and an invalid range", async () => {
    const { wrapper, store } = await mountToolbar();
    await wrapper.get("#f-search").setValue("hin");
    await openRange(wrapper);
    await wrapper.get("#f-due-from").setValue("2026-12-20");
    await wrapper.get("#f-due-to").setValue("2026-12-10");
    await vi.advanceTimersByTimeAsync(300);
    client.get.mockClear();
    await wrapper.get("#btn-reset-filters").trigger("click");
    await vi.advanceTimersByTimeAsync(600);
    await flushPromises();
    expect(store.rangeError).toBeNull();
    expect(store.query).toMatchObject({ q: "", dueFrom: "", dueTo: "" });
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", { page: 1, pageSize: 20, sort: "priority" });
    wrapper.unmount();
  });
});

/** What a browser reports while a date is only half typed: no value, and `badInput`. */
function typePartial(input: HTMLInputElement) {
  Object.defineProperty(input, "validity", { value: { badInput: true }, configurable: true });
  input.value = "";
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function endPartial(input: HTMLInputElement) {
  Object.defineProperty(input, "validity", { value: { badInput: false }, configurable: true });
}

const INCOMPLETE = "Finish the date (day, month and year) or clear it. The list still shows the last valid range.";
const BAD_YEAR = "Check the year: use 1900 to 2200. The list still shows the last valid range.";

describe("OrdersToolbar due-date typing", () => {
  async function withRange() {
    const ctx = await mountToolbar();
    await openRange(ctx.wrapper);
    await ctx.wrapper.get("#f-due-from").setValue("2026-12-10");
    await ctx.wrapper.get("#f-due-to").setValue("2026-12-20");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    client.get.mockClear();
    return ctx;
  }

  it("never applies the in-between years that show up while a year is typed", async () => {
    const { wrapper, store } = await withRange();
    for (const typed of ["0002-12-12", "0020-12-12", "0202-12-12"]) {
      await wrapper.get("#f-due-from").setValue(typed);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(client.get).not.toHaveBeenCalled();
    expect(store.appliedRange).toEqual({ from: "2026-12-10", to: "2026-12-20" });
    await wrapper.get("#f-due-from").setValue("2026-12-12");
    await vi.advanceTimersByTimeAsync(300);
    expect(client.get).toHaveBeenCalledTimes(1);
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ dueFrom: "2026-12-12", dueTo: "2026-12-20" }));
    wrapper.unmount();
  });

  it("says what is wrong with the year when the field is left, and keeps the last valid range", async () => {
    const { wrapper, store } = await withRange();
    await wrapper.get("#f-due-from").setValue("0202-12-12");
    await wrapper.get("#f-due-from").trigger("blur");
    expect(wrapper.get("#f-range-note").text()).toBe(BAD_YEAR);
    expect(wrapper.get("#f-range-note").attributes("role")).toBe("alert");
    expect(wrapper.get("#f-due-from").attributes("aria-invalid")).toBe("true");
    expect(store.appliedRange).toEqual({ from: "2026-12-10", to: "2026-12-20" });
    await wrapper.get("#f-due-from").setValue("2026-12-12");
    expect(wrapper.find("#f-range-note").exists()).toBe(false);
    wrapper.unmount();
  });

  it("does not treat a half-typed date as cleared", async () => {
    const { wrapper, store } = await withRange();
    typePartial(wrapper.get("#f-due-from").element as HTMLInputElement);
    await vi.advanceTimersByTimeAsync(2000);
    expect(client.get).not.toHaveBeenCalled();
    expect(store.appliedRange).toEqual({ from: "2026-12-10", to: "2026-12-20" });
    expect(store.query).toMatchObject({ dueFrom: "2026-12-10", dueTo: "2026-12-20" });
    expect(wrapper.find("#f-range-note").exists()).toBe(false); // still typing: no nagging yet
    wrapper.unmount();
  });

  it("asks to finish or clear a half-typed date when the field is left, then recovers", async () => {
    const { wrapper } = await withRange();
    const from = wrapper.get("#f-due-from");
    typePartial(from.element as HTMLInputElement);
    await from.trigger("blur");
    expect(wrapper.get("#f-range-note").text()).toBe(INCOMPLETE);
    endPartial(from.element as HTMLInputElement);
    await from.setValue("2026-12-11");
    expect(wrapper.find("#f-range-note").exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(client.get).toHaveBeenCalledWith("/api/orders", expect.objectContaining({ dueFrom: "2026-12-11" }));
    wrapper.unmount();
  });

  it("still clears that end of the range when the field is emptied on purpose", async () => {
    const { wrapper, store } = await withRange();
    await wrapper.get("#f-due-from").setValue("");
    await vi.advanceTimersByTimeAsync(300);
    expect(store.appliedRange).toEqual({ from: "", to: "2026-12-20" });
    expect(client.get).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("Clear range also empties a half-typed field and removes the note", async () => {
    const { wrapper } = await withRange();
    const from = wrapper.get("#f-due-from");
    typePartial(from.element as HTMLInputElement);
    await from.trigger("blur");
    expect(wrapper.find("#f-range-note").exists()).toBe(true);
    endPartial(from.element as HTMLInputElement);
    await button(wrapper, "Clear range").trigger("click");
    await flushPromises();
    expect(wrapper.find("#f-range-note").exists()).toBe(false);
    expect((wrapper.get("#f-due-from").element as HTMLInputElement).value).toBe("");
    wrapper.unmount();
  });

  it("keeps the committed dates when the panel is closed and opened again", async () => {
    const { wrapper } = await withRange();
    await button(wrapper, "Done").trigger("click");
    await openRange(wrapper);
    expect((wrapper.get("#f-due-from").element as HTMLInputElement).value).toBe("2026-12-10");
    expect((wrapper.get("#f-due-to").element as HTMLInputElement).value).toBe("2026-12-20");
    wrapper.unmount();
  });
});
