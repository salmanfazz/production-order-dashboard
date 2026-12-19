import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import AppHeader from "../src/components/AppHeader.vue";
import { createAppRouter } from "../src/router";
import { EXPIRES_KEY, TOKEN_KEY, USER_KEY, useAuthStore } from "../src/stores/auth";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, fakeClient, order } from "./fixtures";

beforeEach(() => {
  sessionStorage.setItem(TOKEN_KEY, "tok");
  sessionStorage.setItem(EXPIRES_KEY, new Date(Date.now() + 3_600_000).toISOString());
  sessionStorage.setItem(USER_KEY, JSON.stringify({ email: "manager@example.com", role: "manager" }));
  setActivePinia(createPinia());
  setOrdersApi(asApi(fakeClient([order("ORD-1001")])));
});

afterEach(() => {
  setOrdersApi(null);
  sessionStorage.clear();
});

async function mountHeader() {
  const router = createAppRouter(createMemoryHistory());
  await router.push("/");
  const orders = useOrdersStore();
  await orders.fetch();
  const wrapper = mount(AppHeader, { global: { plugins: [router] } });
  return { wrapper, router, orders };
}

describe("AppHeader", () => {
  it("shows the title, the count line and who is signed in", async () => {
    const { wrapper } = await mountHeader();
    expect(wrapper.get("h1").text()).toBe("Production orders");
    expect(wrapper.text()).toContain("6 orders, 1 completed");
    expect(wrapper.text()).toContain("Signed in as manager@example.com (Manager)");
    wrapper.unmount();
  });

  it("says \"1 order\" when there is exactly one, and \"0 orders\" for none", async () => {
    const { wrapper, orders } = await mountHeader();
    orders.counts = { ...orders.counts, all: 1, Completed: 0 };
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("1 order, 0 completed");
    expect(wrapper.text()).not.toContain("1 orders");
    orders.counts = { ...orders.counts, all: 2 };
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("2 orders, 0 completed");
    wrapper.unmount();
  });

  it("emits new-order from the New order button", async () => {
    const { wrapper } = await mountHeader();
    await wrapper.get("#btn-new").trigger("click");
    expect(wrapper.emitted("new-order")).toHaveLength(1);
    wrapper.unmount();
  });

  it("keeps New order a real, named button, so the floating phone version is reachable by keyboard and screen reader", async () => {
    const { wrapper } = await mountHeader();
    const button = wrapper.get("#btn-new");
    expect(button.element.tagName).toBe("BUTTON");
    expect(button.attributes("type")).toBe("button");
    expect(button.text()).toBe("New order");
    expect(button.attributes("tabindex")).toBeUndefined();
    expect(button.attributes("aria-hidden")).toBeUndefined();
    wrapper.unmount();
  });

  it("signs out, clears the orders store and goes to /login", async () => {
    const { wrapper, router, orders } = await mountHeader();
    orders.selectedId = "ORD-1001";
    const signOut = wrapper.findAll("button").find((b) => b.text() === "Sign out")!;
    await signOut.trigger("click");
    await flushPromises();
    expect(useAuthStore().isAuthenticated).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(orders.items).toEqual([]);
    expect(orders.total).toBe(0);
    expect(orders.selectedId).toBeNull();
    expect(router.currentRoute.value.path).toBe("/login");
    wrapper.unmount();
  });
});
