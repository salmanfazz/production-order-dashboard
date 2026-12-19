import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import TopPriorityPanel from "../src/components/TopPriorityPanel.vue";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, fakeClient, order } from "./fixtures";

const TOP = [
  order("ORD-1004", "In Progress", { product: "CNC spindle housing", overdue: true, priorityScore: 94, priorityReason: "Overdue by 2 days, 20 units." }),
  order("ORD-1002", "Pending", { product: "Steel brackets (M8)", priorityScore: 88, priorityReason: "Due today, 500 units." }),
  order("ORD-1006", "Pending", { product: "Control panel enclosure", priorityScore: 55, priorityLevel: "Medium", priorityReason: "Due tomorrow, 60 units." }),
];

beforeEach(() => {
  setActivePinia(createPinia());
  setOrdersApi(asApi(fakeClient(TOP)));
});
afterEach(() => setOrdersApi(null));

async function mountPanel() {
  const store = useOrdersStore();
  await store.fetchTop();
  const wrapper = mount(TopPriorityPanel);
  await flushPromises();
  return wrapper;
}

describe("TopPriorityPanel", () => {
  it("shows three cards with score, level, ID, product, status and reason", async () => {
    const wrapper = await mountPanel();
    const cards = wrapper.findAll("article");
    expect(cards).toHaveLength(3);
    const first = cards[0]!.text();
    for (const part of ["94", "High", "ORD-1004", "CNC spindle housing", "In Progress", "Overdue by 2 days, 20 units."]) {
      expect(first).toContain(part);
    }
    expect(cards[0]!.text()).toContain("Overdue");
    expect(cards[1]!.text()).not.toContain("Overdue");
    expect(cards[2]!.text()).toContain("Medium");
    expect(cards[2]!.text()).toContain("Pending");
    wrapper.unmount();
  });

  it("has the info button as its only button, and it emits info", async () => {
    const wrapper = await mountPanel();
    const buttons = wrapper.findAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.attributes("aria-label")).toBe("How the score is built");
    await buttons[0]!.trigger("click");
    expect(wrapper.emitted("info")).toHaveLength(1);
    wrapper.unmount();
  });

  it("renders nothing when there are no open orders", () => {
    const wrapper = mount(TopPriorityPanel);
    expect(wrapper.find("section").exists()).toBe(false);
    wrapper.unmount();
  });
});
