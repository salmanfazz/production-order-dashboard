import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client";
import NoticeBar from "../src/components/NoticeBar.vue";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, fakeClient, order } from "./fixtures";

let store: ReturnType<typeof useOrdersStore>;

beforeEach(() => {
  setActivePinia(createPinia());
  store = useOrdersStore();
});
afterEach(() => {
  setOrdersApi(null);
  vi.useRealTimers();
});

describe("NoticeBar", () => {
  it("renders both live regions even with no notice, and no visible bar", () => {
    const w = mount(NoticeBar);
    const status = w.get('[role="status"]');
    const alert = w.get('[role="alert"]');
    expect(status.attributes("aria-live")).toBe("polite");
    expect(status.text()).toBe("");
    expect(alert.text()).toBe("");
    expect(w.find(".bar").exists()).toBe(false);
    expect(w.findAll("button")).toHaveLength(0);
  });

  it("reserves no layout space without a notice: only out-of-flow live regions are rendered", () => {
    const w = mount(NoticeBar);
    expect(w.find(".notice-wrap").exists()).toBe(false);
    const regions = w.findAll("div");
    expect(regions).toHaveLength(2);
    expect(regions.every((r) => r.classes().includes("sr-only"))).toBe(true);
  });

  it("an ok notice goes to the status region only, with Undo and Dismiss", async () => {
    const undo = vi.fn();
    store.notice = { kind: "ok", text: "ORD-1002 is now In Progress.", undo };
    const w = mount(NoticeBar);
    expect(w.get('[role="status"]').text()).toBe("ORD-1002 is now In Progress.");
    expect(w.get('[role="alert"]').text()).toBe("");
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Undo", "Dismiss"]);
    await w.findAll("button")[0]?.trigger("click");
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("the visible bar is not itself a live region (no double announcement)", () => {
    store.notice = { kind: "ok", text: "ORD-1002 is now In Progress." };
    const w = mount(NoticeBar);
    const bar = w.get(".bar");
    expect(bar.attributes("role")).toBeUndefined();
    expect(bar.attributes("aria-live")).toBeUndefined();
    expect(bar.get(".text").attributes("aria-hidden")).toBe("true");
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Dismiss"]);
  });

  it("an error notice goes to the alert region only, with Try again and Dismiss", async () => {
    const retry = vi.fn();
    store.notice = { kind: "error", text: "Could not change ORD-1002 to In Progress. The server did not respond. It is still Pending.", retry };
    const w = mount(NoticeBar);
    expect(w.get('[role="alert"]').text()).toContain("Could not change ORD-1002");
    expect(w.get('[role="status"]').text()).toBe("");
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Try again", "Dismiss"]);
    await w.findAll("button")[0]?.trigger("click");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("an error notice without retry shows only Dismiss", () => {
    store.notice = { kind: "error", text: "Nope." };
    const w = mount(NoticeBar);
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Dismiss"]);
  });

  it("Dismiss clears the notice and empties the live regions", async () => {
    store.notice = { kind: "error", text: "Nope." };
    const w = mount(NoticeBar);
    await w.get("button").trigger("click");
    expect(store.notice).toBeNull();
    expect(w.find(".bar").exists()).toBe(false);
    expect(w.get('[role="alert"]').text()).toBe("");
  });

  it("an ok notice from a real status change clears itself after 8000 ms; Undo is offered until then", async () => {
    vi.useFakeTimers();
    const client = fakeClient([order("ORD-1002", "Pending")]);
    setOrdersApi(asApi(client));
    await store.fetch();
    const w = mount(NoticeBar);
    await store.changeStatus("ORD-1002", "In Progress");
    await nextTick();
    expect(w.get('[role="status"]').text()).toBe("ORD-1002 is now In Progress.");
    expect(w.findAll("button").map((b) => b.text())).toContain("Undo");
    vi.advanceTimersByTime(7999);
    await nextTick();
    expect(w.find(".bar").exists()).toBe(true);
    vi.advanceTimersByTime(1);
    await nextTick();
    expect(w.find(".bar").exists()).toBe(false);
    expect(w.get('[role="status"]').text()).toBe("");
  });

  it("Undo on a real notice sends the reverse change", async () => {
    const client = fakeClient([order("ORD-1002", "Pending")]);
    setOrdersApi(asApi(client));
    await store.fetch();
    const w = mount(NoticeBar);
    await store.changeStatus("ORD-1002", "In Progress");
    await nextTick();
    await w.findAll("button")[0]?.trigger("click");
    await vi.waitFor(() => expect(client.patch).toHaveBeenLastCalledWith("/api/orders/ORD-1002", { status: "Pending" }));
  });

  it("a Completed notice has Dismiss and no Undo", async () => {
    const client = fakeClient([order("ORD-1001", "In Progress")]);
    setOrdersApi(asApi(client));
    await store.fetch();
    const w = mount(NoticeBar);
    await store.changeStatus("ORD-1001", "Completed");
    await nextTick();
    expect(w.get('[role="status"]').text()).toBe("ORD-1001 is now Completed.");
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Dismiss"]);
  });

  it("a failed status change stays until dismissed, and Try again repeats it", async () => {
    vi.useFakeTimers();
    const client = fakeClient([order("ORD-1002", "Pending")]);
    client.patch.mockRejectedValueOnce(new ApiError(0, "Could not reach the server."));
    setOrdersApi(asApi(client));
    await store.fetch();
    const w = mount(NoticeBar);
    await store.changeStatus("ORD-1002", "In Progress");
    await nextTick();
    expect(w.get('[role="alert"]').text()).toBe(
      "Could not change ORD-1002 to In Progress. The server did not respond. It is still Pending.",
    );
    vi.advanceTimersByTime(60_000);
    await nextTick();
    expect(w.find(".bar").exists()).toBe(true);
    client.patch.mockResolvedValue({});
    const tryAgain = w.findAll("button").find((b) => b.text() === "Try again");
    await tryAgain?.trigger("click");
    await vi.waitFor(() => expect(client.patch).toHaveBeenCalledTimes(2));
  });
});
