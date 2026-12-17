import { tick } from "svelte";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableElements(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
}

export function trapTabKey(event: KeyboardEvent, root: HTMLElement): void {
  if (event.key !== "Tab") return;
  const items = focusableElements(root);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export interface ModalSheetOptions {
  close: () => void;
  /** Return true to ignore an Escape keydown (e.g. a layered card above the sheet). */
  escapeGuard?: (event: KeyboardEvent) => boolean;
}

/**
 * Shared modal sheet behavior for panels rendered inside `{#if open}` blocks,
 * so mount/destroy coincide with open/close: remember the focused element,
 * move focus to the close button, close on Escape, trap Tab inside the panel,
 * and restore focus when the panel leaves the DOM.
 */
export function modalSheet(node: HTMLElement, options: ModalSheetOptions) {
  let current = options;
  const returnFocusEl = document.activeElement as HTMLElement | null;

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      if (current.escapeGuard?.(event)) return;
      event.preventDefault();
      current.close();
      return;
    }
    trapTabKey(event, node);
  };

  window.addEventListener("keydown", onKeydown);
  void tick().then(() => {
    node.querySelector<HTMLElement>("button.close-btn")?.focus();
  });

  return {
    update(next: ModalSheetOptions) {
      current = next;
    },
    destroy() {
      window.removeEventListener("keydown", onKeydown);
      returnFocusEl?.focus?.();
    },
  };
}
