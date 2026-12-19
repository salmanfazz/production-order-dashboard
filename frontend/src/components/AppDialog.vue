<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

const props = withDefaults(
  defineProps<{
    titleId: string;
    /** A selector (searched inside the dialog) or an element to focus on open. Default: the first control. */
    initialFocus?: string | HTMLElement;
    /** Selector of the element to focus on close when none had focus at open (a click does not focus a button in every browser). */
    returnFocus?: string;
    maxWidth?: string;
  }>(),
  { initialFocus: undefined, returnFocus: undefined, maxWidth: "440px" },
);

const emit = defineEmits<{ close: [] }>();

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const panel = ref<HTMLElement | null>(null);
let opener: HTMLElement | null = null;
// A press that starts inside the panel (a text selection dragged out to the backdrop) is not a backdrop click.
let pressedInside = false;

function focusables(): HTMLElement[] {
  return panel.value ? Array.from(panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
}

function resolveInitial(): HTMLElement | null {
  const wanted = props.initialFocus;
  if (wanted instanceof HTMLElement) return wanted;
  if (typeof wanted === "string") return panel.value?.querySelector<HTMLElement>(wanted) ?? null;
  return null;
}

onMounted(() => {
  const active = document.activeElement;
  opener = active instanceof HTMLElement && active !== document.body ? active : null;
  (resolveInitial() ?? focusables()[0] ?? panel.value)?.focus();
});

onBeforeUnmount(() => {
  const active = document.activeElement;
  // Focus that has moved elsewhere on purpose (for instance to a newly revealed table row) is left alone.
  const lost = !active || active === document.body || (panel.value?.contains(active) ?? false);
  if (!lost) return;
  const target =
    opener && opener.isConnected
      ? opener
      : props.returnFocus
        ? document.querySelector<HTMLElement>(props.returnFocus)
        : null;
  target?.focus();
});

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
    return;
  }
  if (event.key !== "Tab" || !panel.value) return;
  const items = focusables();
  if (items.length === 0) {
    event.preventDefault();
    panel.value.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement;
  const inside = active instanceof HTMLElement && active !== panel.value && panel.value.contains(active);
  if (event.shiftKey) {
    if (!inside || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!inside || active === last) {
    event.preventDefault();
    first.focus();
  }
}

function onPress(event: Event): void {
  pressedInside = event.target !== event.currentTarget;
}

function onBackdropClick(event: MouseEvent): void {
  const inside = pressedInside;
  pressedInside = false;
  if (event.target === event.currentTarget && !inside) emit("close");
}
</script>

<template>
  <div class="backdrop" @mousedown="onPress" @click="onBackdropClick" @keydown="onKeydown">
    <div
      ref="panel"
      class="panel"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      :style="{ maxWidth }"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(20, 32, 43, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  overflow-y: auto;
}

.panel {
  background: #fff;
  border-radius: var(--radius-xl);
  padding: 20px 24px;
  width: 100%;
  max-height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: var(--shadow-modal);
}

.panel:focus {
  outline: none;
}
</style>
