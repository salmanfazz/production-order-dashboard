import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAppRouter } from "../src/router";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import DashboardView from "../src/views/DashboardView.vue";
import { asApi, fakeClient, order } from "./fixtures";

const ITEMS = [order("ORD-1002", "Pending", { product: "Steel brackets (M8)" }), order("ORD-1001", "In Progress")];

let wrapper: Awaited<ReturnType<typeof mountView>>["wrapper"];

async function mountView(client = fakeClient(ITEMS)) {
  setOrdersApi(asApi(client));
  const router = createAppRouter(createMemoryHistory());
  await router.push("/login");
  const wrapper = mount(DashboardView, { global: { plugins: [router] }, attachTo: document.body });
  await flushPromises();
  return { wrapper, client };
}

beforeEach(() => {
  sessionStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  wrapper?.unmount();
  setOrdersApi(null);
});

describe("DashboardView detail panel", () => {
  it("opens the panel for a clicked row, and closes it when the same row is clicked again", async () => {
    ({ wrapper } = await mountView());
    expect(wrapper.find("#act-h").exists()).toBe(false);
    await wrapper.get("#pick-ORD-1001").trigger("click");
    await flushPromises();
    expect(wrapper.get("#act-h").text()).toContain("ORD-1001");
    expect(document.activeElement?.id).toBe("act-h");
    await wrapper.get("#pick-ORD-1001").trigger("click");
    await flushPromises();
    expect(wrapper.find("#act-h").exists()).toBe(false);
    expect(document.activeElement?.id).toBe("pick-ORD-1001");
  });

  it("switches to another order when a different row is clicked", async () => {
    ({ wrapper } = await mountView());
    await wrapper.get("#pick-ORD-1001").trigger("click");
    await flushPromises();
    await wrapper.get("#pick-ORD-1002").trigger("click");
    await flushPromises();
    expect(wrapper.get("#act-h").text()).toContain("ORD-1002");
  });

  it("closes with the Close button and returns focus to the row's select button", async () => {
    ({ wrapper } = await mountView());
    await wrapper.get("#pick-ORD-1002").trigger("click");
    await flushPromises();
    await wrapper.get("section.detail .close").trigger("click");
    await flushPromises();
    expect(wrapper.find("#act-h").exists()).toBe(false);
    expect(document.activeElement?.id).toBe("pick-ORD-1002");
  });
});

describe("DashboardView dialogs", () => {
  it.each([
    ["btn-score-top", "the Work on these first"],
    ["btn-score-col", "the Priority column"],
  ])("opens the score dialog from %s (%s) and Close returns focus to it", async (id) => {
    ({ wrapper } = await mountView());
    const opener = wrapper.get(`#${id}`);
    (opener.element as HTMLElement).focus();
    await opener.trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="dialog"]').text()).toContain("How the score is built");
    expect(document.activeElement?.id).toBe("dlg-close-score");
    await wrapper.get("#dlg-close-score").trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement?.id).toBe(id);
  });

  it("returns focus to the right '?' even when the click did not focus it", async () => {
    ({ wrapper } = await mountView());
    (document.activeElement as HTMLElement).blur();
    await wrapper.get("#btn-score-col").trigger("click");
    await flushPromises();
    await wrapper.get("#dlg-close-score").trigger("click");
    await flushPromises();
    expect(document.activeElement?.id).toBe("btn-score-col");
  });

  it("opens the New order dialog from the header and returns focus to the button on Cancel", async () => {
    ({ wrapper } = await mountView());
    (wrapper.get("#btn-new").element as HTMLElement).focus();
    await wrapper.get("#btn-new").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="dialog"]').text()).toContain("New order");
    expect(document.activeElement?.id).toBe("f-product");
    const cancel = wrapper.findAll('[role="dialog"] button').find((b) => b.text() === "Cancel")!;
    await cancel.trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement?.id).toBe("btn-new");
  });

  it("creates an order, closes the dialog and leaves focus on the revealed row", async () => {
    const created = order("ORD-1007", "Pending", { product: "Gear" });
    const rows = [created, ...ITEMS];
    const client = fakeClient(ITEMS);
    client.post.mockImplementation(async () => {
      client.get.mockImplementation(async (path: string, params?: { pageSize?: number }) => {
        if (path === "/api/orders") return { items: params?.pageSize === 3 ? rows.slice(0, 3) : rows, page: 1, pageSize: 20, total: 3, counts: { all: 3, Pending: 2, "In Progress": 1, Completed: 0 } };
        return { events: [], total: 0 };
      });
      return created;
    });
    ({ wrapper } = await mountView(client));
    (wrapper.get("#btn-new").element as HTMLElement).focus();
    await wrapper.get("#btn-new").trigger("click");
    await flushPromises();
    await wrapper.get("#f-product").setValue("Gear");
    await wrapper.get("#f-qty").setValue("5");
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await wrapper.get("#f-due").setValue(day);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(client.post).toHaveBeenCalledWith("/api/orders", { product: "Gear", quantity: 5, dueDate: day });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement?.id).toBe("pick-ORD-1007");
  });

  it("does not reveal the earlier created row again when New order is opened and cancelled", async () => {
    const created = order("ORD-1007", "Pending", { product: "Gear" });
    const rows = [created, ...ITEMS];
    const client = fakeClient(rows);
    client.post.mockResolvedValue(created);
    ({ wrapper } = await mountView(client));
    const store = useOrdersStore();
    store.revealId = "ORD-1007";
    await flushPromises();
    (wrapper.get("#btn-new").element as HTMLElement).focus();
    await wrapper.get("#btn-new").trigger("click");
    await flushPromises();
    const cancel = wrapper.findAll('[role="dialog"] button').find((b) => b.text() === "Cancel")!;
    await cancel.trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement?.id).toBe("btn-new");
  });
});
