import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client";
import NewOrderDialog from "../src/components/NewOrderDialog.vue";
import { setOrdersApi, useOrdersStore } from "../src/stores/orders";
import { asApi, fakeClient, order } from "./fixtures";

const TODAY = "2026-12-16";

let wrapper: ReturnType<typeof mountDialog>;

function mountDialog() {
  return mount(NewOrderDialog, { props: { today: TODAY }, attachTo: document.body });
}

beforeEach(() => {
  setActivePinia(createPinia());
  setOrdersApi(asApi(fakeClient([])));
});
afterEach(() => {
  wrapper?.unmount();
  setOrdersApi(null);
});

async function fill(product: string, quantity: string, due: string) {
  await wrapper.get("#f-product").setValue(product);
  await wrapper.get("#f-qty").setValue(quantity);
  await wrapper.get("#f-due").setValue(due);
}

async function submit() {
  await wrapper.get("form").trigger("submit");
  await flushPromises();
}

function spyCreate() {
  const store = useOrdersStore();
  return vi.spyOn(store, "createOrder");
}

describe("NewOrderDialog", () => {
  it("opens with focus on the product field and the field limits visible", () => {
    wrapper = mountDialog();
    expect(document.activeElement?.id).toBe("f-product");
    expect(wrapper.get("#f-product").attributes("maxlength")).toBe("80");
    expect(wrapper.get("#h-qty").text()).toBe("Whole units, 1 to 1,000,000");
    expect(wrapper.get("#f-due").attributes("min")).toBe(TODAY);
  });

  it("shows all three messages for an empty form and focuses the first invalid field", async () => {
    wrapper = mountDialog();
    const create = spyCreate();
    await submit();
    expect(wrapper.get("#e-product").text()).toBe("Enter a product name.");
    expect(wrapper.get("#e-qty").text()).toBe("Enter a whole number greater than zero.");
    expect(wrapper.get("#e-due").text()).toBe("Pick a due date.");
    expect(wrapper.get("#f-product").attributes("aria-invalid")).toBe("true");
    expect(wrapper.get("#f-product").attributes("aria-describedby")).toBe("e-product");
    expect(wrapper.get("#f-qty").attributes("aria-describedby")).toBe("e-qty h-qty");
    expect(wrapper.get("#f-due").attributes("aria-describedby")).toBe("e-due");
    expect(document.activeElement?.id).toBe("f-product");
    expect(create).not.toHaveBeenCalled();
  });

  it("focuses the first invalid field when only a later one is wrong", async () => {
    wrapper = mountDialog();
    await fill("Gear", "", "2026-12-20");
    await submit();
    expect(wrapper.find("#e-product").exists()).toBe(false);
    expect(wrapper.get("#f-product").attributes("aria-invalid")).toBe("false");
    expect(document.activeElement?.id).toBe("f-qty");
  });

  it("rejects a product of only spaces", async () => {
    wrapper = mountDialog();
    await fill("   ", "5", "2026-12-20");
    await submit();
    expect(wrapper.get("#e-product").text()).toBe("Enter a product name.");
  });

  it("rejects a product over 80 characters", async () => {
    wrapper = mountDialog();
    await fill("x".repeat(81), "5", "2026-12-20");
    await submit();
    expect(wrapper.get("#e-product").text()).toBe("Use 80 characters or fewer.");
  });

  it("rejects a due date in the past", async () => {
    wrapper = mountDialog();
    await fill("Gear", "5", "2026-12-15");
    await submit();
    expect(wrapper.get("#e-due").text()).toBe("The due date is in the past. Pick today or later.");
    expect(document.activeElement?.id).toBe("f-due");
  });

  it.each(["0", "-3", "2.5", "1000001"])("rejects a quantity of %s", async (qty) => {
    wrapper = mountDialog();
    await fill("Gear", qty, "2026-12-20");
    await submit();
    expect(wrapper.get("#e-qty").text()).toBe("Enter a whole number greater than zero.");
  });

  it("clears a field's message when that field is edited", async () => {
    wrapper = mountDialog();
    await submit();
    await wrapper.get("#f-product").setValue("Gear");
    expect(wrapper.find("#e-product").exists()).toBe(false);
    expect(wrapper.find("#e-qty").exists()).toBe(true);
  });

  it("creates the order with a trimmed product and closes on success", async () => {
    wrapper = mountDialog();
    const create = spyCreate().mockResolvedValue();
    await fill("  Steel brackets  ", "500", TODAY);
    await submit();
    expect(create).toHaveBeenCalledWith({ product: "Steel brackets", quantity: 500, dueDate: TODAY });
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("accepts 1,000,000 units", async () => {
    wrapper = mountDialog();
    const create = spyCreate().mockResolvedValue();
    await fill("Gear", "1000000", "2026-12-20");
    await submit();
    expect(create).toHaveBeenCalledWith({ product: "Gear", quantity: 1_000_000, dueDate: "2026-12-20" });
  });

  it("shows the preview only when the quantity and due date are valid", async () => {
    wrapper = mountDialog();
    const preview = () => wrapper.get('[role="status"]').text();
    expect(preview()).toBe("Enter a quantity and due date to see the priority this order would get.");
    await wrapper.get("#f-qty").setValue("500");
    expect(preview()).not.toContain("Priority if created now");
    await wrapper.get("#f-due").setValue("2026-12-17");
    expect(preview()).toBe("Priority if created now: 90 (High). Due tomorrow, 500 units.");
    await wrapper.get("#f-due").setValue("2026-12-10");
    expect(preview()).toBe("Pick a due date of today or later to see the priority this order would get.");
    await wrapper.get("#f-due").setValue("2026-12-17");
    await wrapper.get("#f-qty").setValue("1000001");
    expect(preview()).not.toContain("Priority if created now");
  });

  it("disables Create and says Creating... while the request runs", async () => {
    wrapper = mountDialog();
    let finish: () => void = () => {};
    const create = spyCreate().mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await fill("Gear", "5", "2026-12-20");
    const button = wrapper.get('button[type="submit"]');
    (button.element as HTMLElement).focus();
    await button.trigger("click");
    await flushPromises();
    expect(button.text()).toBe("Creating...");
    expect(button.attributes("disabled")).toBeDefined();
    await submit();
    expect(create).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.getAttribute("role")).toBe("dialog");
    finish();
    await flushPromises();
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("ignores Escape, the backdrop and Cancel while the request runs, then closes when it resolves", async () => {
    wrapper = mountDialog();
    let finish: () => void = () => {};
    spyCreate().mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    const cancel = wrapper.findAll("button").find((b) => b.text() === "Cancel")!;
    expect(cancel.attributes("disabled")).toBeDefined();
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await wrapper.get(".backdrop").trigger("click");
    await cancel.trigger("click");
    expect(wrapper.emitted("close")).toBeUndefined();
    finish();
    await flushPromises();
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("stays open after a failure and can then be cancelled", async () => {
    wrapper = mountDialog();
    spyCreate().mockRejectedValue(new ApiError(0, "Could not reach the server."));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    expect(wrapper.get(".server-error").text()).toBe("Could not reach the server.");
    await wrapper.findAll("button").find((b) => b.text() === "Cancel")!.trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("shows a server error in an alert and keeps the dialog open with the values intact", async () => {
    wrapper = mountDialog();
    spyCreate().mockRejectedValue(new ApiError(500, "Something went wrong on the server."));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    const alert = wrapper.get(".server-error");
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toBe("Something went wrong on the server.");
    expect(wrapper.emitted("close")).toBeUndefined();
    expect((wrapper.get("#f-product").element as HTMLInputElement).value).toBe("Gear");
    expect((wrapper.get("#f-qty").element as HTMLInputElement).value).toBe("5");
    expect((wrapper.get("#f-due").element as HTMLInputElement).value).toBe("2026-12-20");
    expect(wrapper.get('button[type="submit"]').attributes("disabled")).toBeUndefined();
  });

  it("shows a server 400 about a field next to that field", async () => {
    wrapper = mountDialog();
    spyCreate().mockRejectedValue(new ApiError(400, "The due date is in the past. Pick today or later."));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    expect(wrapper.get("#e-due").text()).toBe("The due date is in the past. Pick today or later.");
    expect(wrapper.find(".server-error").exists()).toBe(false);
    expect(document.activeElement?.id).toBe("f-due");
  });

  it("closes without an error when the session is reset while the request runs", async () => {
    wrapper = mountDialog();
    const store = useOrdersStore();
    let finish: () => void = () => {};
    const client = fakeClient([]);
    client.post.mockReturnValue(new Promise((resolve) => (finish = () => resolve(order("ORD-1007")))));
    setOrdersApi(asApi(client));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    store.reset();
    finish();
    await flushPromises();
    expect(wrapper.emitted("close")).toHaveLength(1);
    expect(wrapper.find(".server-error").exists()).toBe(false);
  });

  it("closes without an error when the request is rejected with 401", async () => {
    wrapper = mountDialog();
    spyCreate().mockRejectedValue(new ApiError(401, "Sign in again."));
    await fill("Gear", "5", "2026-12-20");
    await submit();
    expect(wrapper.emitted("close")).toHaveLength(1);
    expect(wrapper.find(".server-error").exists()).toBe(false);
  });
});
