<script lang="ts">
  import type { Snippet } from "svelte";
  import { modalSheet } from "./modalSheet";

  interface Props {
    open: boolean;
    title: string;
    titleId: string;
    closeLabel: string;
    width: string;
    maxHeight: string;
    mobileMaxHeight: string;
    bodyFontSize: string;
    panelEl?: HTMLDivElement;
    onClose: () => void;
    children: Snippet;
  }

  let {
    open,
    title,
    titleId,
    closeLabel,
    width,
    maxHeight,
    mobileMaxHeight,
    bodyFontSize,
    panelEl = $bindable(),
    onClose,
    children,
  }: Props = $props();
</script>

{#if open}
  <button type="button" class="backdrop" aria-label={closeLabel} onclick={onClose}></button>
  <div
    bind:this={panelEl}
    use:modalSheet={{ close: onClose }}
    class="sheet bos-panel bos-scroll"
    style={`--modal-sheet-width: ${width}; --modal-sheet-max-height: ${maxHeight}; --modal-sheet-mobile-max-height: ${mobileMaxHeight}; --modal-sheet-body-font-size: ${bodyFontSize}`}
    role="dialog"
    aria-modal="true"
    aria-labelledby={titleId}
  >
    <header class="sheet-head">
      <h2 id={titleId} class="bos-display">{title}</h2>
      <button type="button" class="close-btn bos-btn" onclick={onClose} aria-label={closeLabel}>
        ✕
      </button>
    </header>
    <div class="sheet-body bos-scroll-body">
      {@render children()}
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 28;
    border: none;
    padding: 0;
    margin: 0;
    background: rgba(4, 8, 16, 0.55);
    cursor: default;
  }
  .sheet {
    position: fixed;
    z-index: 29;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(var(--modal-sheet-width), calc(100vw - 1.25rem));
    max-height: var(--modal-sheet-max-height);
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 0.75rem 0.5rem;
    border-bottom: 1px solid var(--bos-border);
  }
  .sheet-head h2 {
    margin: 0;
    font-size: 1rem;
  }
  .close-btn {
    min-width: 2.25rem;
    min-height: 2.25rem;
    padding: 0;
    line-height: 1;
    flex-shrink: 0;
  }
  .sheet-body {
    padding: 0.65rem 0.85rem 0.85rem;
    font-size: var(--modal-sheet-body-font-size);
    line-height: 1.45;
  }
  @media (max-width: 40rem) {
    .sheet {
      left: 0;
      right: 0;
      top: auto;
      bottom: 0;
      transform: none;
      width: auto;
      max-height: var(--modal-sheet-mobile-max-height);
      border-radius: var(--bos-radius-lg) var(--bos-radius-lg) 0 0;
    }
  }
</style>
