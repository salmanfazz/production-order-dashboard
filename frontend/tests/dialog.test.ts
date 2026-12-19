import { mount } from "@vue/test-utils";
import { defineComponent, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import AppDialog from "../src/components/AppDialog.vue";

const Host = defineComponent({
  props: { initialFocus: { type: String, default: undefined }, returnFocus: { type: String, default: undefined } },
  setup(props) {
    const open = ref(false);
    return () =>
      h("div", [
        h("button", { id: "opener", onClick: () => (open.value = true) }, "Open"),
        open.value
          ? h(
              AppDialog,
              { titleId: "t", initialFocus: props.initialFocus, returnFocus: props.returnFocus, onClose: () => (open.value = false) },
              () => [
                h("h2", { id: "t" }, "Title"),
                h("button", { id: "first" }, "First"),
                h("input", { id: "middle" }),
                h("button", { id: "last" }, "Last"),
              ],
            )
          : null,
      ]);
  },
});

let wrapper: ReturnType<typeof mountHost>;

function mountHost(props: Record<string, unknown> = {}) {
  return mount(Host, { props, attachTo: document.body });
}

async function openDialog(props: Record<string, unknown> = {}) {
  wrapper = mountHost(props);
  const opener = wrapper.get("#opener").element as HTMLElement;
  opener.focus();
  await wrapper.get("#opener").trigger("click");
  await nextTick();
  return opener;
}

function key(target: Element, init: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => wrapper?.unmount());

describe("AppDialog", () => {
  it("has the dialog role, aria-modal and its label", async () => {
    await openDialog();
    const dialog = wrapper.get('[role="dialog"]');
    expect(dialog.attributes("aria-modal")).toBe("true");
    expect(dialog.attributes("aria-labelledby")).toBe("t");
    expect(wrapper.get("#t").text()).toBe("Title");
  });

  it("focuses the first control when no initial focus is given", async () => {
    await openDialog();
    expect(document.activeElement?.id).toBe("first");
  });

  it("focuses the element named by the initial focus selector", async () => {
    await openDialog({ initialFocus: "#last" });
    expect(document.activeElement?.id).toBe("last");
  });

  it("closes on Escape", async () => {
    await openDialog();
    key(document.activeElement!, { key: "Escape" });
    await nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("closes on a click on the backdrop but not on one inside the panel", async () => {
    await openDialog();
    await wrapper.get("#first").trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    await wrapper.get(".backdrop").trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("does not close when a press starts inside the panel and ends on the backdrop", async () => {
    await openDialog();
    await wrapper.get("#middle").trigger("mousedown");
    await wrapper.get(".backdrop").trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
  });

  it("wraps Tab from the last control to the first", async () => {
    await openDialog();
    (wrapper.get("#last").element as HTMLElement).focus();
    const event = key(document.activeElement!, { key: "Tab" });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("first");
  });

  it("wraps Shift+Tab from the first control to the last", async () => {
    await openDialog();
    const event = key(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("last");
  });

  it("leaves Tab alone on a control in the middle", async () => {
    await openDialog();
    (wrapper.get("#middle").element as HTMLElement).focus();
    expect(key(document.activeElement!, { key: "Tab" }).defaultPrevented).toBe(false);
    expect(key(document.activeElement!, { key: "Tab", shiftKey: true }).defaultPrevented).toBe(false);
  });

  it("pulls Tab back in when focus is on the panel itself", async () => {
    await openDialog();
    const panel = wrapper.get('[role="dialog"]').element as HTMLElement;
    panel.focus();
    expect(key(panel, { key: "Tab", shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement?.id).toBe("last");
  });

  it("returns focus to the element that opened it", async () => {
    const opener = await openDialog();
    key(document.activeElement!, { key: "Escape" });
    await nextTick();
    expect(document.activeElement).toBe(opener);
  });

  it("falls back to the return-focus selector when nothing had focus at open", async () => {
    wrapper = mountHost({ returnFocus: "#opener" });
    (document.activeElement as HTMLElement | null)?.blur();
    await wrapper.get("#opener").trigger("click");
    await nextTick();
    key(document.activeElement!, { key: "Escape" });
    await nextTick();
    expect(document.activeElement?.id).toBe("opener");
  });

  it("does not pull focus back when it has been moved outside on purpose", async () => {
    await openDialog();
    const elsewhere = document.createElement("button");
    document.body.appendChild(elsewhere);
    elsewhere.focus();
    key(wrapper.get(".backdrop").element, { key: "Escape" });
    await nextTick();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });
});
