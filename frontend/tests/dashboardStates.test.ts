import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client";
import type { ListResponse } from "../src/api/types";
import { createAppRouter } from "../src/router";
import { setOrdersApi } from "../src/stores/orders";
import DashboardView from "../src/views/DashboardView.vue";
import { asApi, fakeClient, list, order } from "./fixtures";
import type { FakeClient } from "./fixtures";

const NONE = { all: 0, Pending: 0, "In Progress": 0, Completed: 0 };

let wrapper: ReturnType<typeof mount> | undefined;

async function mountView(client: FakeClient, settle = true) {
  setOrdersApi(asApi(client));
  const router = createAppRouter(createMemoryHistory());
  await router.push("/login");
  wrapper = mount(DashboardView, { global: { plugins: [router] }, attachTo: document.body });
  if (settle) await flushPromises();
  return wrapper;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  sessionStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  setOrdersApi(null);
});

describe("DashboardView screen states", () => {
  it("shows the skeleton while loading, then the table", async () => {
    const gate = deferred<ListResponse>();
    const client = fakeClient([]);
    client.get.mockImplementation((path: string) => (path === "/api/orders" ? gate.promise : Promise.resolve({})));
    const w = await mountView(client, false);
    await flushPromises();
    expect(w.find('[data-panel="loading"]').exists()).toBe(true);
    expect(w.find("table").exists()).toBe(false);
    expect(w.text()).toContain("Loading orders...");
    gate.resolve(list([order("ORD-1001"), order("ORD-1002")]));
    await flushPromises();
    expect(w.find("[data-panel]").exists()).toBe(false);
    expect(w.find("table").exists()).toBe(true);
    expect(w.text()).toContain("Showing 1 to 2 of 2 orders");
  });

  it("tells narrow-screen users that the table slides sideways (the hint is hidden by CSS on wide screens)", async () => {
    const w = await mountView(fakeClient([order("ORD-1001")]));
    expect(w.get(".swipe").text()).toContain("Slide the table sideways");
  });

  it("an empty database shows the empty panel, no toolbar and no pagination, and New order opens the dialog", async () => {
    const client = fakeClient([]);
    client.get.mockImplementation(async () => list([], 0, NONE));
    const w = await mountView(client);
    expect(w.text()).toContain("No production orders yet");
    expect(w.find(".toolbar").exists()).toBe(false);
    expect(w.find("table").exists()).toBe(false);
    expect(w.text()).not.toContain("Showing");
    await w.get('[data-panel="empty"] button').trigger("click");
    await flushPromises();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("a search with no hits shows no-match, and Clear filters brings the table back", async () => {
    const rows = [order("ORD-1001"), order("ORD-1002")];
    const client = fakeClient(rows);
    client.get.mockImplementation(async (path: string, params?: Record<string, string | number | undefined>) => {
      if (path !== "/api/orders") return {};
      if (params?.pageSize === 3) return list(rows);
      return params?.q ? list([], 0) : list(rows);
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const w = await mountView(client);
      await w.get("#f-search").setValue("zzz");
      vi.advanceTimersByTime(300);
    } finally {
      vi.useRealTimers();
    }
    await flushPromises();
    const w = wrapper!;
    expect(w.text()).toContain("No orders match");
    expect(w.find(".toolbar").exists()).toBe(true);
    expect(w.find("table").exists()).toBe(false);
    expect(w.text()).not.toContain("Showing");
    await w.get('[data-panel="noMatch"] button').trigger("click");
    await flushPromises();
    expect(w.find("table").exists()).toBe(true);
    expect((w.get("#f-search").element as HTMLInputElement).value).toBe("");
  });

  it("a failed first load shows the waking-up message and Try again recovers", async () => {
    const rows = [order("ORD-1001")];
    const client = fakeClient(rows);
    let failing = true;
    client.get.mockImplementation(async (path: string, params?: Record<string, string | number | undefined>) => {
      if (path !== "/api/orders") return {};
      if (failing) throw new ApiError(0, "Could not reach the server.");
      return params?.pageSize === 3 ? list(rows) : list(rows);
    });
    const w = await mountView(client);
    const panel = w.get('[data-panel="error"]');
    expect(panel.text()).toContain("Orders could not be loaded");
    expect(panel.text()).toContain("The server is waking up or unreachable.");
    expect(w.find("table").exists()).toBe(false);
    failing = false;
    await panel.get("button").trigger("click");
    await flushPromises();
    expect(w.find('[data-panel="error"]').exists()).toBe(false);
    expect(w.find("table").exists()).toBe(true);
  });

  it("a failed refresh with rows on screen keeps the table and shows an inline error", async () => {
    const rows = [order("ORD-1001")];
    const client = fakeClient(rows);
    const w = await mountView(client);
    expect(w.find("table").exists()).toBe(true);
    client.get.mockRejectedValueOnce(new ApiError(500, "Something went wrong."));
    await w.findAll(".chip").find((b) => b.text().startsWith("Pending"))?.trigger("click");
    await flushPromises();
    expect(w.find("table").exists()).toBe(true);
    expect(w.get('[data-panel="inline-error"]').text()).toContain("Something went wrong.");
  });

  it("keeps the table (no skeleton flash) while a refetch is in flight", async () => {
    const rows = [order("ORD-1001")];
    const client = fakeClient(rows);
    const w = await mountView(client);
    const gate = deferred<ListResponse>();
    client.get.mockImplementationOnce(() => gate.promise);
    await w.findAll(".chip").find((b) => b.text().startsWith("Pending"))?.trigger("click");
    await flushPromises();
    expect(w.find("table").exists()).toBe(true);
    expect(w.find('[data-panel="loading"]').exists()).toBe(false);
    gate.resolve(list(rows));
  });

  it("renders the notice bar's live regions on the page", async () => {
    const w = await mountView(fakeClient([order("ORD-1001")]));
    expect(w.find('[role="status"].sr-only').exists()).toBe(true);
    expect(w.find('[role="alert"].sr-only').exists()).toBe(true);
  });
});
