import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import OrdersTable from "../src/components/OrdersTable.vue";
import { createAppRouter } from "../src/router";
import { setOrdersApi } from "../src/stores/orders";
import DashboardView from "../src/views/DashboardView.vue";
import { asApi, COUNTS, fakeClient, order, statefulClient } from "./fixtures";

const ITEMS = [
  order("ORD-1002", "Pending", { product: "Steel brackets (M8)", quantity: 500 }),
  order("ORD-1001", "In Progress"),
  order("ORD-1005", "Completed", { dueDate: "2026-12-12", daysUntilDue: -4 }),
  order("ORD-1004", "In Progress", { dueDate: "2026-12-14", daysUntilDue: -2, overdue: true }),
];

function mountTable(props: Partial<{ selectedId: string | null; revealId: string | null }> = {}) {
  return mount(OrdersTable, { props: { items: ITEMS, selectedId: null, revealId: null, ...props }, attachTo: document.body });
}

function row(wrapper: ReturnType<typeof mountTable>, id: string) {
  return wrapper.findAll("tbody tr").find((tr) => tr.text().includes(id))!;
}

describe("OrdersTable", () => {
  it("has the seven headers in order", () => {
    const wrapper = mountTable();
    const heads = wrapper.findAll("th").map((th) => th.text().replace("?", "").trim());
    expect(heads).toEqual(["Order ID", "Product", "Quantity", "Status", "Due date", "Priority", "Action"]);
    wrapper.unmount();
  });

  it("shows the order ID as plain text with no link or underline", () => {
    const wrapper = mountTable();
    const cell = row(wrapper, "ORD-1002").findAll("td")[0]!;
    expect(cell.find("a").exists()).toBe(false);
    expect(cell.html()).not.toMatch(/link|underline/i);
    expect(cell.text()).toBe("ORD-1002");
    wrapper.unmount();
  });

  it("keeps the product on one line", () => {
    const wrapper = mountTable();
    expect(row(wrapper, "ORD-1002").findAll("td")[1]!.classes()).toContain("nowrap");
    wrapper.unmount();
  });

  it("shows only Start on a Pending row", () => {
    const wrapper = mountTable();
    const labels = row(wrapper, "ORD-1002").findAll("td")[6]!.findAll("button").map((b) => b.text());
    expect(labels).toEqual(["Start"]);
    wrapper.unmount();
  });

  it("shows Set to pending and Complete on an In Progress row", () => {
    const wrapper = mountTable();
    const labels = row(wrapper, "ORD-1001").findAll("td")[6]!.findAll("button").map((b) => b.text());
    expect(labels).toEqual(["Set to pending", "Complete"]);
    wrapper.unmount();
  });

  it("gives every action button an accessible name that starts with its visible text (label in name)", () => {
    const wrapper = mountTable();
    for (const id of ["ORD-1002", "ORD-1001", "ORD-1005"]) {
      for (const b of row(wrapper, id).findAll("td")[6]!.findAll("button")) {
        const aria = b.attributes("aria-label") ?? "";
        expect(aria.startsWith(b.text()), `${aria} should start with ${b.text()}`).toBe(true);
        expect(aria).toContain(id);
      }
    }
    expect(row(wrapper, "ORD-1001").find('button[aria-label="Set to pending: ORD-1001"]').exists()).toBe(true);
    wrapper.unmount();
  });

  it("shows Reopen on a Completed row and a dash for its priority", () => {
    const wrapper = mountTable();
    const tr = row(wrapper, "ORD-1005");
    expect(tr.findAll("td")[6]!.findAll("button").map((b) => b.text())).toEqual(["Reopen"]);
    const priority = tr.findAll("td")[5]!.text();
    expect(priority).toContain("—");
    expect(priority).toContain("Done");
    wrapper.unmount();
  });

  it("emits status-change from an action button without selecting the row", async () => {
    const wrapper = mountTable();
    await wrapper.get('button[aria-label="Start ORD-1002"]').trigger("click");
    expect(wrapper.emitted("status-change")).toEqual([["ORD-1002", "In Progress"]]);
    expect(wrapper.emitted("select")).toBeUndefined();
    await wrapper.get('button[aria-label="Complete ORD-1001"]').trigger("click");
    expect(wrapper.emitted("status-change")?.[1]).toEqual(["ORD-1001", "Completed"]);
    wrapper.unmount();
  });

  it("emits select once when a row or its ID button is clicked", async () => {
    const wrapper = mountTable();
    await row(wrapper, "ORD-1002").trigger("click");
    expect(wrapper.emitted("select")).toEqual([["ORD-1002"]]);
    await wrapper.get("#pick-ORD-1001").trigger("click");
    expect(wrapper.emitted("select")).toEqual([["ORD-1002"], ["ORD-1001"]]);
    wrapper.unmount();
  });

  it("shows an overdue date with the days late", () => {
    const wrapper = mountTable();
    expect(row(wrapper, "ORD-1004").findAll("td")[4]!.text()).toBe("Mon 14 Dec (2 days late)");
    expect(row(wrapper, "ORD-1002").findAll("td")[4]!.text()).toBe("Sun 20 Dec");
    wrapper.unmount();
  });

  it("marks the selected row", () => {
    const wrapper = mountTable({ selectedId: "ORD-1001" });
    expect(row(wrapper, "ORD-1001").classes()).toContain("selected");
    expect(wrapper.get("#pick-ORD-1001").attributes("aria-pressed")).toBe("true");
    expect(wrapper.get("#pick-ORD-1002").attributes("aria-pressed")).toBe("false");
    wrapper.unmount();
  });

  it("shows the New pill and focuses the revealed row once", async () => {
    const wrapper = mountTable({ revealId: "ORD-1002" });
    await flushPromises();
    expect(row(wrapper, "ORD-1002").find(".new").text()).toBe("New");
    expect(row(wrapper, "ORD-1002").classes()).toContain("is-new");
    expect(document.activeElement?.id).toBe("pick-ORD-1002");
    wrapper.unmount();
  });

  it("emits info from the Priority header button", async () => {
    const wrapper = mountTable();
    await wrapper.get("#btn-score-col").trigger("click");
    expect(wrapper.emitted("info")).toHaveLength(1);
    wrapper.unmount();
  });
});

describe("keyboard focus after a status action", () => {
  beforeEach(() => {
    sessionStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => setOrdersApi(null));

  async function mountView(client = statefulClient(ITEMS.map((o) => ({ ...o })))) {
    setOrdersApi(asApi(client));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login");
    const wrapper = mount(DashboardView, { global: { plugins: [router] }, attachTo: document.body });
    await flushPromises();
    return { wrapper, client };
  }

  it("moves focus to the row's select button when the clicked action button is replaced", async () => {
    const { wrapper } = await mountView();
    const start = wrapper.get('button[aria-label="Start ORD-1002"]');
    (start.element as HTMLElement).focus();
    expect(document.activeElement).toBe(start.element);
    await start.trigger("click");
    await nextTick();
    expect(wrapper.find('button[aria-label="Start ORD-1002"]').exists()).toBe(false);
    expect(document.activeElement?.id).toBe("pick-ORD-1002");
    wrapper.unmount();
  });

  it("keeps focus on the row after the refresh swaps the data", async () => {
    const { wrapper } = await mountView();
    (wrapper.get('button[aria-label="Complete ORD-1001"]').element as HTMLElement).focus();
    await wrapper.get('button[aria-label="Complete ORD-1001"]').trigger("click");
    await flushPromises();
    expect(document.activeElement?.id).toBe("pick-ORD-1001");
    wrapper.unmount();
  });

  it("falls back to the first row's select button when the row has left the list", async () => {
    const client = statefulClient(ITEMS.map((o) => ({ ...o })));
    const { wrapper } = await mountView(client);
    const start = wrapper.get('button[aria-label="Start ORD-1002"]');
    (start.element as HTMLElement).focus();
    // After the change the server no longer lists ORD-1002 (for example under a status filter).
    client.get.mockImplementation(async (path: string) => {
      if (path === "/api/orders") return { items: ITEMS.filter((o) => o.id !== "ORD-1002"), page: 1, pageSize: 20, total: 3, counts: COUNTS };
      return { events: [], total: 0 };
    });
    await start.trigger("click");
    await flushPromises();
    expect(wrapper.find("#pick-ORD-1002").exists()).toBe(false);
    expect(document.activeElement?.id).toBe("pick-ORD-1001");
    wrapper.unmount();
  });
});

describe("DashboardView table wiring", () => {
  beforeEach(() => {
    sessionStorage.clear();
    setActivePinia(createPinia());
  });
  afterEach(() => setOrdersApi(null));

  async function mountView(client = fakeClient(ITEMS)) {
    setOrdersApi(asApi(client));
    const router = createAppRouter(createMemoryHistory());
    await router.push("/login");
    const wrapper = mount(DashboardView, { global: { plugins: [router] } });
    await flushPromises();
    return { wrapper, client };
  }

  it("changes status through the store when Start is clicked", async () => {
    const { wrapper, client } = await mountView();
    await wrapper.get('button[aria-label="Start ORD-1002"]').trigger("click");
    await flushPromises();
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1002", { status: "In Progress" });
    wrapper.unmount();
  });


  it("selects an order through the store when its row is clicked", async () => {
    const { wrapper, client } = await mountView();
    await wrapper.get("#pick-ORD-1001").trigger("click");
    await flushPromises();
    expect(client.get).toHaveBeenCalledWith("/api/orders/ORD-1001/history");
    expect(wrapper.get("#pick-ORD-1001").attributes("aria-pressed")).toBe("true");
    wrapper.unmount();
  });
});
