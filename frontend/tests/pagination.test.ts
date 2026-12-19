import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PaginationBar from "../src/components/PaginationBar.vue";

function bar(props: Partial<InstanceType<typeof PaginationBar>["$props"]> = {}) {
  return mount(PaginationBar, { props: { page: 1, pages: 7, total: 134, from: 1, to: 20, ...props } });
}

describe("PaginationBar", () => {
  it("shows the range text and the page", () => {
    const wrapper = bar();
    expect(wrapper.text()).toContain("Showing 1 to 20 of 134 orders");
    expect(wrapper.text()).toContain("Page 1 of 7");
  });

  it("adds 'that match' when filtered", () => {
    expect(bar({ filtered: true }).text()).toContain("Showing 1 to 20 of 134 orders that match");
  });

  it("says 'order' for a single order", () => {
    expect(bar({ pages: 1, total: 1, from: 1, to: 1 }).text()).toContain("Showing 1 to 1 of 1 order");
    expect(bar({ pages: 1, total: 1, from: 1, to: 1 }).text()).not.toContain("1 orders");
    expect(bar({ pages: 1, total: 1, from: 1, to: 1, filtered: true }).text()).toContain("of 1 order that matches");
  });

  it("disables Previous on the first page and Next on the last", () => {
    const first = bar();
    expect(first.findAll("button")[0]!.attributes("disabled")).toBeDefined();
    expect(first.findAll("button")[1]!.attributes("disabled")).toBeUndefined();
    const last = bar({ page: 7, from: 121, to: 134 });
    expect(last.findAll("button")[0]!.attributes("disabled")).toBeUndefined();
    expect(last.findAll("button")[1]!.attributes("disabled")).toBeDefined();
  });

  it("emits the next and previous page numbers", async () => {
    const wrapper = bar({ page: 3, from: 41, to: 60 });
    await wrapper.findAll("button")[1]!.trigger("click");
    await wrapper.findAll("button")[0]!.trigger("click");
    expect(wrapper.emitted("page")).toEqual([[4], [2]]);
  });

  it("is hidden when there are no orders", () => {
    expect(bar({ total: 0, from: 0, to: 0, pages: 1 }).find("nav").exists()).toBe(false);
  });
});
