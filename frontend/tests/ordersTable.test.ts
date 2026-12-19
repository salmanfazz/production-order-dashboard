import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import OrdersTable from "../src/components/OrdersTable.vue";
import type { SortKey } from "../src/lib/sorting";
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

function mountTable(props: Partial<{ selectedId: string | null; revealId: string | null; sort: SortKey | null; reverse: boolean }> = {}) {
  return mount(OrdersTable, { props: { items: ITEMS, selectedId: null, revealId: null, ...props }, attachTo: document.body });
}

function row(wrapper: ReturnType<typeof mountTable>, id: string) {
  return wrapper.findAll("tbody tr").find((tr) => tr.text().includes(id))!;
}

describe("OrdersTable", () => {
  it("has the seven headers in order", () => {
    const wrapper = mountTable();
    const heads = wrapper.findAll("th").map((th) => th.text().replace(/[?↕↑↓]/g, "").trim());
    expect(heads).toEqual(["Order ID", "Product", "Quantity", "Status", "Due date", "Priority", "Action"]);
    wrapper.unmount();
  });

  it("makes every column but Action a sort button and marks none as sorted by default", () => {
    const wrapper = mountTable();
    const sorts = wrapper.findAll("th button.sort");
    expect(sorts.map((b) => b.attributes("aria-label"))).toEqual([
      "Sort by Order ID, lowest first",
      "Sort by Product, A to Z",
      "Sort by Quantity, largest first",
      "Sort by Status, Pending first",
      "Sort by Due date, soonest first",
      "Sort by Priority, highest first",
    ]);
    expect(wrapper.findAll("th").map((th) => th.attributes("aria-sort"))).toEqual([
      "none", "none", "none", "none", "none", "none", undefined,
    ]);
    wrapper.unmount();
  });

  it("emits the column's key when a heading is clicked", async () => {
    const wrapper = mountTable();
    for (const label of ["Order ID", "Product", "Quantity", "Status", "Due date", "Priority"]) {
      await wrapper.findAll("th button.sort").find((b) => b.text().startsWith(label))!.trigger("click");
    }
    expect(wrapper.emitted("sort")!.map((e) => e[0])).toEqual(["id", "product", "quantity", "status", "due", "priority"]);
    wrapper.unmount();
  });

  it("shows the active column with its arrow, aria-sort and the reverse wording", async () => {
    const wrapper = mountTable({ sort: "due", reverse: false });
    const due = () => wrapper.findAll("th").find((th) => th.text().startsWith("Due date"))!;
    expect(due().attributes("aria-sort")).toBe("ascending");
    expect(due().text()).toBe("Due date↑");
    expect(due().get("button").attributes("aria-label")).toBe("Sort by Due date, soonest first. Select again to reverse.");
    await wrapper.setProps({ reverse: true });
    expect(due().attributes("aria-sort")).toBe("descending");
    expect(due().text()).toBe("Due date↓");
    expect(due().get("button").attributes("aria-label")).toBe("Sort by Due date, latest first. Select again to reverse.");
    await wrapper.setProps({ sort: "priority", reverse: false });
    const prio = wrapper.findAll("th").find((th) => th.text().startsWith("Priority"))!;
    expect(prio.attributes("aria-sort")).toBe("descending");
    expect(due().attributes("aria-sort")).toBe("none");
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

  it("shows no action button on a Completed row, only a dash and Done in its priority cell", () => {
    const wrapper = mountTable();
    const tr = row(wrapper, "ORD-1005");
    const action = tr.findAll("td")[6]!;
    expect(action.findAll("button")).toHaveLength(0);
    expect(action.text()).toBe("");
    const priority = tr.findAll("td")[5]!.text();
    expect(priority).toContain("—");
    expect(priority).toContain("Done");
    expect(wrapper.text()).not.toMatch(/reopen/i);
    wrapper.unmount();
  });

  it("emits status-change from an action button without selecting the row", async () => {
    const wrapper = mountTable();
    await wrapper.get('button[aria-label="Start ORD-1002"]').trigger("click");
    expect(wrapper.emitted("status-change")).toEqual([["ORD-1002", "In Progress"]]);
    expect(wrapper.emitted("select")).toBeUndefined();
    await wrapper.get('button[aria-label="Set to pending: ORD-1001"]').trigger("click");
    expect(wrapper.emitted("status-change")?.[1]).toEqual(["ORD-1001", "Pending"]);
    wrapper.unmount();
  });

  describe("Complete confirmation", () => {
    function dialog(wrapper: ReturnType<typeof mountTable>) {
      return wrapper.find('[role="dialog"]');
    }

    async function openConfirm(wrapper: ReturnType<typeof mountTable>, id = "ORD-1001") {
      const button = wrapper.get(`button[aria-label="Complete ${id}"]`);
      (button.element as HTMLElement).focus();
      await button.trigger("click");
      await flushPromises();
      return button;
    }

    it("opens a dialog instead of emitting a status change, and moves focus into it", async () => {
      const wrapper = mountTable();
      await openConfirm(wrapper);
      expect(wrapper.emitted("status-change")).toBeUndefined();
      expect(dialog(wrapper).exists()).toBe(true);
      expect(dialog(wrapper).get("h2").text()).toBe("Complete ORD-1001?");
      expect(dialog(wrapper).text()).toContain("Once an order is completed it cannot be changed back.");
      expect(dialog(wrapper).findAll("button").map((b) => b.text())).toEqual(["Cancel", "Complete order"]);
      expect(dialog(wrapper).attributes("aria-labelledby")).toBe(dialog(wrapper).get("h2").attributes("id"));
      expect(dialog(wrapper).element.contains(document.activeElement)).toBe(true);
      wrapper.unmount();
    });

    it("Cancel closes it, changes nothing and returns focus to the Complete button", async () => {
      const wrapper = mountTable();
      const button = await openConfirm(wrapper);
      await dialog(wrapper).findAll("button").find((b) => b.text() === "Cancel")!.trigger("click");
      await flushPromises();
      expect(dialog(wrapper).exists()).toBe(false);
      expect(wrapper.emitted("status-change")).toBeUndefined();
      expect(document.activeElement).toBe(button.element);
      wrapper.unmount();
    });

    it("Escape closes it, changes nothing and returns focus to the Complete button", async () => {
      const wrapper = mountTable();
      const button = await openConfirm(wrapper);
      await dialog(wrapper).trigger("keydown", { key: "Escape" });
      await flushPromises();
      expect(dialog(wrapper).exists()).toBe(false);
      expect(wrapper.emitted("status-change")).toBeUndefined();
      expect(document.activeElement).toBe(button.element);
      wrapper.unmount();
    });

    it("returns focus to the Complete button even when the click did not focus it", async () => {
      const wrapper = mountTable();
      (document.activeElement as HTMLElement).blur();
      const button = wrapper.get('button[aria-label="Complete ORD-1001"]');
      await button.trigger("click");
      await flushPromises();
      await dialog(wrapper).findAll("button").find((b) => b.text() === "Cancel")!.trigger("click");
      await flushPromises();
      expect(document.activeElement).toBe(button.element);
      wrapper.unmount();
    });

    it("Complete order emits one status change to Completed and closes the dialog", async () => {
      const wrapper = mountTable();
      await openConfirm(wrapper);
      await dialog(wrapper).findAll("button").find((b) => b.text() === "Complete order")!.trigger("click");
      await flushPromises();
      expect(wrapper.emitted("status-change")).toEqual([["ORD-1001", "Completed"]]);
      expect(dialog(wrapper).exists()).toBe(false);
      wrapper.unmount();
    });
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
    expect(row(wrapper, "ORD-1004").findAll("td")[4]!.text()).toBe("Mon 14 Dec (2 days late)Overdue");
    expect(row(wrapper, "ORD-1002").findAll("td")[4]!.text()).toBe("Sun 20 Dec");
    wrapper.unmount();
  });

  it("shows the Overdue badge only on an overdue open order", () => {
    const wrapper = mountTable();
    expect(row(wrapper, "ORD-1004").find(".late-badge").text()).toBe("Overdue");
    expect(row(wrapper, "ORD-1002").find(".late-badge").exists()).toBe(false);
    expect(row(wrapper, "ORD-1005").find(".late-badge").exists()).toBe(false);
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
    await wrapper.findAll('[role="dialog"] button').find((b) => b.text() === "Complete order")!.trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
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

  const stateNotice = (wrapper: Awaited<ReturnType<typeof mountView>>["wrapper"]) => wrapper.get(".notice-wrap .bar").text();

  it("does not call the API when Complete is clicked, only when it is confirmed", async () => {
    const { wrapper, client } = await mountView();
    await wrapper.get('button[aria-label="Complete ORD-1001"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="dialog"]').text()).toContain("Complete ORD-1001?");
    expect(client.patch).not.toHaveBeenCalled();
    await wrapper.findAll('[role="dialog"] button').find((b) => b.text() === "Cancel")!.trigger("click");
    await flushPromises();
    expect(client.patch).not.toHaveBeenCalled();
    expect(wrapper.find(".notice-wrap .bar").exists()).toBe(false);
    wrapper.unmount();
  });

  it("confirming Complete calls the API once and the notice has Dismiss but no Undo", async () => {
    const { wrapper, client } = await mountView(statefulClient(ITEMS.map((o) => ({ ...o }))));
    await wrapper.get('button[aria-label="Complete ORD-1001"]').trigger("click");
    await flushPromises();
    await wrapper.findAll('[role="dialog"] button').find((b) => b.text() === "Complete order")!.trigger("click");
    await flushPromises();
    expect(client.patch).toHaveBeenCalledTimes(1);
    expect(client.patch).toHaveBeenCalledWith("/api/orders/ORD-1001", { status: "Completed" });
    expect(stateNotice(wrapper)).toContain("ORD-1001 is now Completed.");
    expect(wrapper.findAll(".notice-wrap .bar button").map((b) => b.text())).toEqual(["Dismiss"]);
    wrapper.unmount();
  });

  it.each([
    ["Start ORD-1002", "ORD-1002 is now In Progress."],
    ["Set to pending: ORD-1001", "ORD-1001 is now Pending."],
  ])("%s still shows an Undo in its notice", async (label, text) => {
    const { wrapper } = await mountView(statefulClient(ITEMS.map((o) => ({ ...o }))));
    await wrapper.get(`button[aria-label="${label}"]`).trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(stateNotice(wrapper)).toContain(text);
    expect(wrapper.findAll(".notice-wrap .bar button").map((b) => b.text())).toEqual(["Undo", "Dismiss"]);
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

describe("OrdersTable aria-sort", () => {
  // What each column's first click gives, and what the reversed click gives (the wording on the sort button).
  const EXPECTED: [SortKey, string, "ascending" | "descending", "ascending" | "descending"][] = [
    ["id", "Order ID", "ascending", "descending"], // lowest first, then highest first
    ["product", "Product", "ascending", "descending"], // A to Z, then Z to A
    ["quantity", "Quantity", "descending", "ascending"], // largest first, then smallest first
    ["status", "Status", "ascending", "descending"], // Pending first, then Completed first
    ["due", "Due date", "ascending", "descending"], // soonest first, then latest first
    ["priority", "Priority", "descending", "ascending"], // highest first, then lowest first
  ];

  it.each(EXPECTED)("%s: %s reads %s, then %s once reversed, and no other column is marked", (key, label, first, second) => {
    const sortedHeads = (reverse: boolean) => {
      const wrapper = mountTable({ sort: key, reverse });
      const heads = wrapper.findAll("th").map((th) => [th.text().replace(/[?↕↑↓]/g, "").trim(), th.attributes("aria-sort")]);
      wrapper.unmount();
      return heads;
    };
    for (const [reverse, want] of [[false, first], [true, second]] as const) {
      const heads = sortedHeads(reverse);
      expect(heads.find(([name]) => name === label)?.[1]).toBe(want);
      const others = heads.filter(([name]) => name !== label && name !== "Action");
      expect(others.every(([, value]) => value === "none")).toBe(true);
      expect(heads.find(([name]) => name === "Action")?.[1]).toBeUndefined();
    }
  });

  it("puts aria-sort on the column header cell only, never on a row or a button", () => {
    const wrapper = mountTable({ sort: "priority", reverse: false });
    expect(wrapper.findAll("[aria-sort]").every((el) => el.element.tagName === "TH")).toBe(true);
    expect(wrapper.findAll("[aria-sort]")).toHaveLength(6);
    wrapper.unmount();
  });

  it("changes when the sort changes, matching the arrow and the button wording", async () => {
    const wrapper = mountTable({ sort: "priority", reverse: false });
    const prio = () => wrapper.findAll("th").find((th) => th.text().startsWith("Priority"))!;
    expect(prio().attributes("aria-sort")).toBe("descending");
    expect(prio().text()).toContain("↓");
    expect(prio().get("button").attributes("aria-label")).toContain("highest first");
    await wrapper.setProps({ reverse: true });
    expect(prio().attributes("aria-sort")).toBe("ascending");
    expect(prio().text()).toContain("↑");
    expect(prio().get("button").attributes("aria-label")).toContain("lowest first");
    wrapper.unmount();
  });
});

describe("OrdersTable on a narrow screen", () => {
  // On a phone the CSS shows each row as a card. The table roles keep it a table for assistive technology,
  // and the data-label on each cell is what the card shows next to the value.
  it("keeps explicit table roles so the card layout is still a table to a screen reader", () => {
    const wrapper = mountTable();
    expect(wrapper.get("table").attributes("role")).toBe("table");
    expect(wrapper.get("thead").attributes("role")).toBe("rowgroup");
    expect(wrapper.get("tbody").attributes("role")).toBe("rowgroup");
    expect(wrapper.findAll("tr").every((tr) => tr.attributes("role") === "row")).toBe(true);
    expect(wrapper.findAll("th").every((th) => th.attributes("role") === "columnheader")).toBe(true);
    expect(wrapper.findAll("td").every((td) => td.attributes("role") === "cell")).toBe(true);
    wrapper.unmount();
  });

  it("labels the quantity, due date, priority and action cells for the card layout", () => {
    const wrapper = mountTable();
    const cells = row(wrapper, "ORD-1002").findAll("td");
    expect(cells.map((td) => td.attributes("data-label"))).toEqual([
      undefined, undefined, "Quantity", undefined, "Due date", "Priority", undefined,
    ]);
    wrapper.unmount();
  });

  it("marks the action cell so an order with no actions leaves no empty block in the card", () => {
    const wrapper = mountTable();
    const done = row(wrapper, "ORD-1005").findAll("td").at(-1)!;
    const open = row(wrapper, "ORD-1002").findAll("td").at(-1)!;
    expect(done.classes()).toContain("act-cell");
    expect(done.find("button").exists()).toBe(false);
    expect(open.classes()).toContain("act-cell");
    expect(open.findAll("button").length).toBeGreaterThan(0);
    wrapper.unmount();
  });
});
