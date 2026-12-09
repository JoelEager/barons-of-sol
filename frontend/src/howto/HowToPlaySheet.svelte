<script lang="ts">
  import { tick } from "svelte";
  import { trapTabKey } from "../deeds/deedCardA11y";
  import {
    buildHowToSections,
    parseHowToText,
    type HowToSectionId,
  } from "./howToSections";

  interface Props {
    open: boolean;
    scrollTo?: HowToSectionId;
    onClose: () => void;
  }

  let { open, scrollTo, onClose }: Props = $props();

  let panelEl: HTMLDivElement | undefined = $state();
  let returnFocusEl: HTMLElement | null = null;

  const sections = buildHowToSections();

  function scrollSection(id: HowToSectionId) {
    const el = panelEl?.querySelector<HTMLElement>(`#howto-${id}`);
    el?.scrollIntoView?.({ block: "start" });
  }

  function onKeydown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (panelEl) trapTabKey(event, panelEl);
  }

  $effect(() => {
    if (!open) return;
    returnFocusEl = document.activeElement as HTMLElement | null;
    void tick().then(() => {
      panelEl?.querySelector<HTMLElement>("button.close-btn")?.focus();
      if (scrollTo) scrollSection(scrollTo);
    });
    return () => {
      returnFocusEl?.focus?.();
      returnFocusEl = null;
    };
  });

  $effect(() => {
    if (open && scrollTo) void tick().then(() => scrollSection(scrollTo));
  });
</script>

<svelte:window onkeydown={open ? onKeydown : undefined} />

{#snippet richText(text: string)}
  {#each parseHowToText(text) as seg, i (i)}{#if seg.em}<em>{seg.text}</em>{:else}{seg.text}{/if}{/each}
{/snippet}

{#if open}
  <button
    type="button"
    class="backdrop"
    aria-label="Close how to play"
    onclick={onClose}
  ></button>
  <div
    bind:this={panelEl}
    class="sheet bos-panel"
    role="dialog"
    aria-modal="true"
    aria-labelledby="howto-title"
  >
    <header class="sheet-head">
      <h2 id="howto-title" class="bos-display">How to Play</h2>
      <button type="button" class="close-btn bos-btn" onclick={onClose} aria-label="Close how to play">
        ✕
      </button>
    </header>
    <div class="sheet-body">
      {#each sections as section (section.id)}
        <section id="howto-{section.id}" class="block" aria-labelledby={section.title ? `howto-h-${section.id}` : undefined}>
          {#if section.title}
            <h3 id="howto-h-{section.id}">{section.title}</h3>
          {/if}
          {#each section.body ?? [] as paragraph, i (i)}
            <p>{@render richText(paragraph)}</p>
          {/each}
          {#if section.bullets}
            <ul>
              {#each section.bullets as item, i (i)}
                <li>{@render richText(item)}</li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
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
    width: min(26rem, calc(100vw - 1.25rem));
    max-height: min(85dvh, 36rem);
    display: flex;
    flex-direction: column;
    padding: 0;
    overflow: hidden;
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
    overflow-y: auto;
    padding: 0.65rem 0.85rem 0.85rem;
    font-size: 0.88rem;
    line-height: 1.45;
  }
  .block + .block {
    margin-top: 1rem;
    padding-top: 1rem;
    border-top: 1px solid var(--bos-border);
  }
  .block h3 {
    margin: 0 0 0.4rem;
    font-size: 0.92rem;
    color: var(--bos-neon-cyan);
  }
  .block p {
    margin: 0;
  }
  .block p + p {
    margin-top: 0.35rem;
  }
  .block ul {
    margin: 0.35rem 0 0;
    padding-left: 1.15rem;
  }
  .block li + li {
    margin-top: 0.35rem;
  }
  @media (max-width: 40rem) {
    .sheet {
      left: 0;
      right: 0;
      top: auto;
      bottom: 0;
      transform: none;
      width: auto;
      max-height: min(88dvh, 40rem);
      border-radius: var(--bos-radius-lg) var(--bos-radius-lg) 0 0;
    }
  }
</style>